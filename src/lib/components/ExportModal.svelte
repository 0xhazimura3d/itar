<script lang="ts">
  import { open } from "@tauri-apps/plugin-dialog";
  import {
    CheckCircle2,
    Cpu,
    Download,
    FolderOpen,
    Loader2,
    RotateCcw,
    X,
    XCircle,
    Zap
  } from "lucide-svelte";
  import {
    api,
    joinPath,
    mediaUrl,
    postExportFrame,
    postExportRepeat,
    videoFrameUrl,
    type ExportClipFrames,
    type HardwareEncoderInfo
  } from "../api";
  import {
    buildBgmEnvelope,
    DEFAULT_BGM_FADE_SEC,
    DEFAULT_BGM_VOLUME,
    hasAudibleBgm
  } from "../bgm";
  import { editor } from "../editor.svelte";
  import {
    clearRendererLayerCaches,
    getTransitionMediaAtTime,
    renderFrame,
    type RenderContextData
  } from "../renderer/canvasRenderer";
  import { isVideoFilename, MediaCache } from "../renderer/mediaCache";
  import { resolveThumbnailConfig, shouldRenderThumbnail } from "../renderer/thumbnailRenderer";
  import { buildTimedWords, formatHumanDuration } from "../srt";
  import type { BrandProfile, CaptionBeat, SceneItem, Storyboard } from "../types";

  const LAST_EXPORT_DIR_KEY = "itar:last-export-dir-v1";
  const HW_ENC_PREF_KEY = "itar:use-hw-encoder-v1";

  function loadSavedExportDir(): string {
    if (typeof window === "undefined") return "";
    try {
      return window.localStorage.getItem(LAST_EXPORT_DIR_KEY)?.trim() || "";
    } catch {
      return "";
    }
  }

  function persistExportDir(dir: string) {
    if (typeof window === "undefined") return;
    try {
      if (dir) window.localStorage.setItem(LAST_EXPORT_DIR_KEY, dir);
      else window.localStorage.removeItem(LAST_EXPORT_DIR_KEY);
    } catch {
      // ignore
    }
  }

  function loadHwPref(): boolean {
    if (typeof window === "undefined") return true;
    try {
      const val = window.localStorage.getItem(HW_ENC_PREF_KEY);
      return val === null ? true : val !== "false";
    } catch {
      return true;
    }
  }

  function persistHwPref(enabled: boolean) {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(HW_ENC_PREF_KEY, enabled ? "true" : "false");
    } catch {
      // ignore
    }
  }

  let quality = $state<"draft" | "looks" | "delivery">("looks");
  let useHardwareEncoder = $state<boolean>(loadHwPref());
  let hwInfo = $state<HardwareEncoderInfo | null>(null);
  let customFilename = $state("");
  let customOutputDir = $state(loadSavedExportDir());
  let cancelRequested = $state(false);
  let lastSizeMb = $state<number | null>(null);
  let lastElapsedSec = $state<number | null>(null);
  let liveElapsedSec = $state<number>(0);
  let prepStatus = $state<string>("");
  let repeatedFramesCount = $state<number>(0);
  let wasOpen = false;

  let defaultExportDir = $derived(
    editor.episode ? joinPath(editor.episode.episodeDir, "07_exports") : ""
  );
  let effectiveOutputDir = $derived(customOutputDir.trim() || defaultExportDir);

  $effect(() => {
    if (editor.exportModalOpen && !wasOpen && editor.storyboard && !editor.exportProgress.running) {
      customFilename = `${editor.storyboard.slug}_${editor.storyboard.format}_${quality}.mp4`;
      lastSizeMb = null;
      lastElapsedSec = null;
      liveElapsedSec = 0;
      prepStatus = "";
      repeatedFramesCount = 0;
      editor.exportProgress = {
        running: false,
        jobId: "",
        currentFrame: 0,
        totalFrames: Math.ceil(editor.duration * editor.canvasSize.fps),
        fps: 0,
        etaSec: 0
      };
      if (!hwInfo) {
        void api
          .detectHardwareEncoder()
          .then((info) => {
            hwInfo = info;
          })
          .catch(() => {});
      }
    }
    wasOpen = editor.exportModalOpen;
  });

  function selectQuality(next: "draft" | "looks" | "delivery") {
    quality = next;
    if (editor.storyboard && !editor.exportProgress.running) {
      customFilename = `${editor.storyboard.slug}_${editor.storyboard.format}_${next}.mp4`;
    }
  }

  async function pickOutputFolder() {
    if (editor.exportProgress.running) return;
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        defaultPath: effectiveOutputDir || undefined,
        title: "Choose Export Destination Folder"
      });
      if (typeof selected === "string" && selected) {
        customOutputDir = selected;
        persistExportDir(selected);
      }
    } catch (e) {
      editor.errorMessage = `Folder picker failed: ${e}`;
    }
  }

  function resetToProjectFolder() {
    customOutputDir = "";
    persistExportDir("");
  }

  /**
   * Resolves the cached full-resolution JPEG frame URL for a video clip prepared in one FFmpeg pass.
   */
  function clipFrameUrl(
    serverPort: number,
    clip: ExportClipFrames,
    videoTimeSec: number
  ): string {
    const rel = Math.max(0, videoTimeSec - clip.startSec);
    const span = Math.max(0.05, clip.endSec - clip.startSec);
    const wrapped = rel % span;
    const idx = Math.max(1, Math.min(clip.frameCount, Math.floor(wrapped * clip.fps) + 1));
    return mediaUrl(serverPort, joinPath(clip.dir, `f_${String(idx).padStart(5, "0")}.jpg`));
  }

  interface FrameStaticKey {
    repeatable: boolean;
    key: string;
  }

  function activeWordIndex(beat: CaptionBeat, timeSec: number): number {
    const tokens = beat.text.trim().split(/\s+/).filter(Boolean);
    const words =
      beat.words && beat.words.length === tokens.length && beat.words.length > 0
        ? beat.words
        : buildTimedWords(beat.text, beat.start, beat.end);
    let idx = 0;
    for (let i = 0; i < words.length; i++) {
      if (timeSec >= words[i].start) idx = i;
      else break;
    }
    return idx;
  }

  /**
   * Conservatively determines whether frame `t` is guaranteed pixel-identical to the
   * previous frame so Rust can repeat the already-buffered frame with 0 Canvas work and 0 HTTP bytes.
   */
  function computeStaticFrameKey(
    sb: Storyboard,
    prof: BrandProfile,
    renderData: RenderContextData,
    t: number,
    hasActiveVideo: boolean
  ): FrameStaticKey {
    if (t < 0.08 || shouldRenderThumbnail(renderData, t)) {
      return { repeatable: false, key: "" };
    }
    // Progress bar or 2D Evidence Wall virtual camera moves continuously
    if (
      prof.framing?.mode === "evidence-wall" ||
      prof.hud?.progressBar?.enabled ||
      (!prof.hud && prof.board?.showProgressBar)
    ) {
      return { repeatable: false, key: "" };
    }
    if (hasActiveVideo) {
      return { repeatable: false, key: "" };
    }

    const scenes = sb.scenes;
    const sceneIdx = scenes.findIndex((s) => t >= s.start && t < s.end);
    const scene: SceneItem | null =
      sceneIdx !== -1 ? scenes[sceneIdx] : scenes[scenes.length - 1] ?? null;
    if (!scene) return { repeatable: true, key: "empty" };

    // Animated scenes cannot be repeated
    if (scene.type === "brand-outro" || scene.type === "document-highlight") {
      return { repeatable: false, key: "" };
    }

    const localSec = t - scene.start;
    const sceneDur = Math.max(0.05, scene.end - scene.start);
    const transDur = Math.max(0.05, Math.min(scene.transitionDuration ?? 0.35, sceneDur * 0.85));
    if (scene.transition && scene.transition !== "none" && localSec < transDur + 0.04) {
      return { repeatable: false, key: "" };
    }
    // Corner badge entrance animation
    if (scene.props?.showBadge && localSec < 0.35) {
      return { repeatable: false, key: "" };
    }
    // Media slots / polaroids with Ken Burns motion move every frame
    if (scene.type === "media-slot" || scene.type === "pinned-photo") {
      const effectiveMotion = scene.motion || prof.motion?.defaultMotion || "zoom-in";
      if (effectiveMotion !== "static") {
        return { repeatable: false, key: "" };
      }
      if (scene.type === "pinned-photo" && localSec < 0.55) {
        return { repeatable: false, key: "" };
      }
    } else if (localSec < 0.6) {
      // Card entrance animation
      return { repeatable: false, key: "" };
    }

    // Check captions state
    let capKey = "nocap";
    if (sb.settings.enableCaptions && !scene.hideCaptions && sb.captions.length > 0) {
      const cap = sb.captions.find((c) => t >= c.start && t < c.end);
      if (cap) {
        const capLocal = t - cap.start;
        const capRem = cap.end - t;
        if (capLocal < 0.16 || capRem < 0.14) {
          return { repeatable: false, key: "" };
        }
        const style = scene.type === "pinned-photo" ? "torn-paper" : prof.captions.style;
        if (style === "torn-paper" || style === "karaoke-box") {
          const wIdx = activeWordIndex(cap, t);
          // Skip repeat right around active word pop animation (first 90ms of word)
          const tokens = cap.text.trim().split(/\s+/).filter(Boolean);
          const words =
            cap.words && cap.words.length === tokens.length && cap.words.length > 0
              ? cap.words
              : buildTimedWords(cap.text, cap.start, cap.end);
          const curWord = words[wIdx];
          if (curWord && t - curWord.start < 0.1) {
            return { repeatable: false, key: "" };
          }
          capKey = `${cap.id}:w${wIdx}`;
        } else {
          capKey = cap.id;
        }
      }
    }

    return { repeatable: true, key: `${scene.id}|${capKey}` };
  }

  async function startRender() {
    if (!editor.storyboard || !editor.episode || !editor.workspace) return;
    await editor.saveNow();

    editor.isPlaying = false;
    cancelRequested = false;
    lastSizeMb = null;
    lastElapsedSec = null;
    liveElapsedSec = 0;
    prepStatus = "";
    repeatedFramesCount = 0;

    const sb = $state.snapshot(editor.storyboard);
    const prof = $state.snapshot(editor.activeProfile);
    const baseSize = editor.canvasSize;
    const scaleRatio = quality === "draft" ? 0.5 : 1;
    // Ensure even dimensions for yuv420p / nv12 H.264
    const outW = Math.round((baseSize.width * scaleRatio) / 2) * 2;
    const outH = Math.round((baseSize.height * scaleRatio) / 2) * 2;
    const fps = baseSize.fps;
    const durationSec = editor.duration;
    const totalFrames = Math.max(1, Math.ceil(durationSec * fps));

    const safeName = (customFilename.trim() || `${sb.slug}_${sb.format}_${quality}.mp4`).replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );
    const finalName = safeName.endsWith(".mp4") ? safeName : `${safeName}.mp4`;
    const targetDir = effectiveOutputDir || joinPath(editor.episode.episodeDir, "07_exports");
    const outputPath = joinPath(targetDir, finalName);

    // Collect SFX cues for FFmpeg audio mixer
    const sfxCues: Array<{ path: string; startSec: number; volume: number }> = [];
    if (sb.settings.enableSfx) {
      const sfxVol = sb.settings.sfxVolume ?? prof.audio?.sfxVolume ?? 0.35;
      for (const scene of sb.scenes) {
        if (scene.start <= 0.01) continue;
        const p = editor.resolveSfxPath(scene.sfx || "auto");
        if (p) sfxCues.push({ path: p, startSec: scene.start, volume: sfxVol });
      }
    }

    const bgmEnvelope = buildBgmEnvelope(
      sb.scenes,
      durationSec,
      sb.settings.bgmVolume ?? DEFAULT_BGM_VOLUME,
      sb.settings.bgmFadeSec ?? DEFAULT_BGM_FADE_SEC
    );
    const resolvedBgmPath =
      sb.settings.enableBgm && sb.settings.bgmFile
        ? editor.resolveBgmPath(sb.settings.bgmFile)
        : null;
    const bgmPath = resolvedBgmPath && hasAudibleBgm(bgmEnvelope) ? resolvedBgmPath : null;

    let jobId = "";
    let elapsedTimer: ReturnType<typeof setInterval> | null = null;
    // Pre-downscale giant 4K static images once to export resolution & bound LRU video frames
    // so WebKitGTK never thrashes RAM/swap on long video exports.
    const exportCache = new MediaCache(undefined, {
      maxImageDim: Math.max(outW, outH),
      maxEntries: 64
    });
    const serverPort = editor.workspace.serverPort;

    try {
      const startedAt = performance.now();
      elapsedTimer = setInterval(() => {
        liveElapsedSec = (performance.now() - startedAt) / 1000;
      }, 500);

      editor.exportProgress = {
        running: true,
        jobId: "",
        currentFrame: 0,
        totalFrames,
        fps: 0,
        etaSec: 0
      };

      // --- PHASE 1: Batch-decode all used video clips in ONE FFmpeg call per unique clip range ---
      // Eliminates spawning thousands of per-frame FFmpeg processes (5x-10x faster on video scenes!)
      interface ClipSpec {
        key: string;
        absPath: string;
        startSec: number;
        endSec: number;
        fps: number;
      }
      const clipSpecs = new Map<string, ClipSpec>();
      const sceneClipKey = new Map<string, string>();
      const mediaDurations: Record<string, number> = {};
      for (const [k, p] of Object.entries(editor.mediaProbes)) {
        if (p?.duration > 0) mediaDurations[k] = p.duration;
      }

      for (const scene of sb.scenes) {
        if (!scene.mediaFile || !isVideoFilename(scene.mediaFile)) continue;
        const absPath = editor.resolveVisualPath(scene.mediaFile);
        if (!absPath) continue;
        const trimStart = Math.max(0, Number(scene.props?.trimStart) || 0);
        const trimEnd = Number(scene.props?.trimEnd) || 0;
        const rate = Math.max(0.25, Math.min(4, Number(scene.props?.playbackRate) || 1));
        const clipDur = mediaDurations[scene.mediaFile] || 0;
        const sceneSpan = Math.max(0.05, (scene.end - scene.start) * rate);
        // Only decode the window actually used by this scene (plus tiny safety pad)
        const desiredEnd =
          trimEnd > trimStart + 0.05
            ? trimEnd
            : clipDur > 0.05
              ? Math.min(clipDur, trimStart + sceneSpan + 0.25)
              : trimStart + sceneSpan + 0.25;
        const decodeFps = Math.min(60, Math.max(fps, Math.round(fps * rate)));
        const key = `${absPath}|${trimStart.toFixed(2)}|${desiredEnd.toFixed(2)}|${decodeFps}`;
        sceneClipKey.set(scene.id, key);
        if (!clipSpecs.has(key)) {
          clipSpecs.set(key, {
            key,
            absPath,
            startSec: trimStart,
            endSec: desiredEnd,
            fps: decodeFps
          });
        }
      }

      const preparedClips = new Map<string, ExportClipFrames>();
      const specList = Array.from(clipSpecs.values());
      if (specList.length > 0) {
        let doneClips = 0;
        prepStatus = `Preparing video clips (0/${specList.length})...`;
        const concurrency = Math.min(3, specList.length);
        let nextSpecIdx = 0;

        const worker = async () => {
          while (nextSpecIdx < specList.length) {
            if (cancelRequested) return;
            const spec = specList[nextSpecIdx++];
            try {
              const res = await api.prepareExportVideoFrames(
                spec.absPath,
                spec.startSec,
                spec.endSec,
                spec.fps,
                outW
              );
              preparedClips.set(spec.key, res);
            } catch (e) {
              console.warn("Clip batch extract fallback to single-frame:", e);
            }
            doneClips++;
            prepStatus = `Preparing video clips (${doneClips}/${specList.length})...`;
          }
        };
        await Promise.all(Array.from({ length: concurrency }, () => worker()));
      }

      if (cancelRequested) {
        editor.exportProgress = { ...editor.exportProgress, running: false, error: "Export cancelled" };
        return;
      }

      prepStatus = "Starting encoder...";

      jobId = await api.startExport({
        outputPath,
        width: outW,
        height: outH,
        fps,
        durationSec,
        quality,
        useHardwareEncoder: useHardwareEncoder && Boolean(hwInfo?.available),
        voPath: editor.episode.activeAudioPath || null,
        bgmPath,
        bgmVolume: sb.settings.bgmVolume ?? DEFAULT_BGM_VOLUME,
        bgmEnvelope,
        sfxCues
      });

      editor.exportProgress = {
        ...editor.exportProgress,
        running: true,
        jobId
      };
      prepStatus = "";

      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Failed creating 2D export canvas context");

      // Preload brand textures, custom logo, and all static scene images up-front
      const preloadUrls = new Set<string>();
      if (prof.background?.texture) {
        preloadUrls.add(editor.fileUrl(editor.resolveTexturePath(prof.background.texture)));
      }
      if (prof.background?.cleanTexture) {
        preloadUrls.add(editor.fileUrl(editor.resolveTexturePath(prof.background.cleanTexture)));
      }
      if (prof.framing?.mode === "evidence-wall") {
        const wallSurf = prof.framing.wall?.surface;
        if (wallSurf === "cork") {
          preloadUrls.add(editor.fileUrl(editor.resolveTexturePath("tex_corkboard_real.jpg")));
        } else if (wallSurf === "dark-slate") {
          preloadUrls.add(editor.fileUrl(editor.resolveTexturePath("tex_noir_concrete_slate.jpg")));
        }
      }
      const logoCfg = prof.hud?.logo ?? prof.logo;
      if (logoCfg?.mode === "custom-image" && logoCfg.file) {
        preloadUrls.add(editor.fileUrl(editor.resolveLogoPath(logoCfg.file)));
      }
      for (const s of sb.scenes) {
        if (s.mediaFile && !isVideoFilename(s.mediaFile)) {
          preloadUrls.add(editor.fileUrl(editor.resolveVisualPath(s.mediaFile)));
        }
      }
      const staticUrls = Array.from(preloadUrls).filter(Boolean);
      for (const u of staticUrls) {
        exportCache.pinUrl(u);
      }
      await Promise.all(staticUrls.map((u) => exportCache.ensureImageLoaded(u)));

      const renderData: RenderContextData = {
        storyboard: sb,
        profile: prof,
        width: baseSize.width,
        height: baseSize.height,
        fps,
        duration: durationSec,
        resolveVisualUrl: (mf) => editor.fileUrl(editor.resolveVisualPath(mf)),
        resolveVisualPath: (mf) => editor.resolveVisualPath(mf),
        resolveTextureUrl: (tx) => editor.fileUrl(editor.resolveTexturePath(tx)),
        resolveLogoUrl: (lg) => editor.fileUrl(editor.resolveLogoPath(lg)),
        mediaDurations,
        isPlaying: false,
        playbackRate: 1,
        showSafeZones: false,
        showSelectionGuides: false,
        showCoverFrame0: editor.showCoverFrame0,
        isExport: true
      };

      // Preload custom thumbnail media & poster-card image if Cover Frame 0 is enabled
      let preloadedThumbImg: HTMLImageElement | null = null;
      let preloadedThumbCardImg: HTMLImageElement | null = null;
      if (shouldRenderThumbnail(renderData, 0)) {
        const thumbCfg = resolveThumbnailConfig(sb, prof, Boolean(editor.showCoverFrame0));
        if (thumbCfg.bgMode === "image" && thumbCfg.bgImageFile) {
          const absThumb = editor.resolveVisualPath(thumbCfg.bgImageFile);
          if (absThumb) {
            preloadedThumbImg = await exportCache.ensureImageLoaded(editor.fileUrl(absThumb));
          }
        } else if (thumbCfg.bgMode === "media" && thumbCfg.bgMediaFile) {
          const absThumb = editor.resolveVisualPath(thumbCfg.bgMediaFile);
          if (absThumb && isVideoFilename(thumbCfg.bgMediaFile)) {
            const vfUrl = videoFrameUrl(serverPort, absThumb, thumbCfg.bgVideoTimeSec, outW);
            preloadedThumbImg = await exportCache.ensureImageLoaded(vfUrl);
          } else if (absThumb) {
            preloadedThumbImg = await exportCache.ensureImageLoaded(editor.fileUrl(absThumb));
          }
        }

        if (thumbCfg.layout === "poster-card") {
          const cardFile =
            thumbCfg.cardImageFile.trim() ||
            sb.scenes.find((s) => Boolean(s.mediaFile))?.mediaFile ||
            "";
          if (cardFile) {
            const absCard = editor.resolveVisualPath(cardFile);
            if (absCard && isVideoFilename(cardFile)) {
              const vfUrl = videoFrameUrl(serverPort, absCard, thumbCfg.bgVideoTimeSec, outW);
              preloadedThumbCardImg = await exportCache.ensureImageLoaded(vfUrl);
            } else if (absCard) {
              preloadedThumbCardImg = await exportCache.ensureImageLoaded(editor.fileUrl(absCard));
            }
          }
        }
      }

      const resolveMediaFrameUrl = (m: ReturnType<typeof getTransitionMediaAtTime>[number]): string | null => {
        if (!m.isVideo || !m.absPath) return null;
        const cKey = sceneClipKey.get(m.sceneId);
        const clip = cKey ? preparedClips.get(cKey) : undefined;
        if (clip && clip.frameCount > 0) {
          return clipFrameUrl(serverPort, clip, m.videoTimeSec);
        }
        return videoFrameUrl(serverPort, m.absPath, m.videoTimeSec, outW);
      };

      // --- PHASE 2: Pipelined Frame Render + HTTP Keep-Alive Upload + Static Frame Repeat ---
      const renderStartedAt = performance.now();
      let lastUiUpdateAt = renderStartedAt;
      let prevUpload: Promise<void> | null = null;
      let prevStaticKey = "";
      let pendingRepeats = 0;

      const flushRepeats = async () => {
        if (pendingRepeats <= 0) return;
        const count = pendingRepeats;
        pendingRepeats = 0;
        if (prevUpload) {
          await prevUpload;
          prevUpload = null;
        }
        prevUpload = postExportRepeat(serverPort, jobId, count);
      };

      for (let f = 0; f < totalFrames; f++) {
        if (cancelRequested) {
          if (prevUpload) await prevUpload.catch(() => {});
          await api.cancelExport(jobId);
          editor.exportProgress = {
            ...editor.exportProgress,
            running: false,
            error: "Export cancelled"
          };
          return;
        }

        const t = f / fps;
        const activeMedias = getTransitionMediaAtTime(renderData, t);
        const hasActiveVideo = activeMedias.some((m) => m.isVideo);

        // Zero-copy static frame repeat check
        const staticCheck = computeStaticFrameKey(sb, prof, renderData, t, hasActiveVideo);
        if (f > 0 && staticCheck.repeatable && staticCheck.key === prevStaticKey) {
          pendingRepeats++;
          repeatedFramesCount++;
        } else {
          if (pendingRepeats > 0) {
            await flushRepeats();
          }
          prevStaticKey = staticCheck.repeatable ? staticCheck.key : "";

          // Resolve video frames from pre-decoded local JPEG filmstrip (instant static file serve!)
          const perSceneFrames: Record<string, HTMLImageElement | null> = {};
          if (hasActiveVideo) {
            await Promise.all(
              activeMedias.map(async (m) => {
                if (m.isVideo && m.absPath) {
                  const frameUrl = resolveMediaFrameUrl(m);
                  if (frameUrl) {
                    perSceneFrames[m.sceneId] = await exportCache.ensureImageLoaded(frameUrl);
                  }
                }
              })
            );
            // Warm browser decode for next 2 frames asynchronously
            if (f + 1 < totalFrames) {
              for (const nm of getTransitionMediaAtTime(renderData, (f + 1) / fps)) {
                const nextUrl = resolveMediaFrameUrl(nm);
                if (nextUrl) void exportCache.ensureImageLoaded(nextUrl);
              }
            }
          }

          ctx.save();
          ctx.setTransform(scaleRatio, 0, 0, scaleRatio, 0, 0);
          renderData.overrideVideoImages = perSceneFrames;
          renderData.overrideVideoImage = null;
          renderData.overrideThumbnailImage = t < 0.04 ? preloadedThumbImg : null;
          renderData.overrideThumbnailCardImage = t < 0.04 ? preloadedThumbCardImg : null;
          renderFrame(ctx, renderData, t, exportCache);
          ctx.restore();

          const imgData = ctx.getImageData(0, 0, outW, outH);

          // Strict-order 1-deep pipeline: wait for frame f-1 upload right before launching frame f,
          // so frame f's Canvas rendering + getImageData ran 100% in parallel with frame f-1's upload!
          if (prevUpload) {
            await prevUpload;
          }
          prevUpload = postExportFrame(serverPort, jobId, imgData.data.buffer);
        }

        // Throttle progress updates & UI yield to ~100ms instead of every 2 frames
        const now = performance.now();
        if (now - lastUiUpdateAt >= 100 || f === totalFrames - 1) {
          lastUiUpdateAt = now;
          liveElapsedSec = (now - startedAt) / 1000;
          const elapsedSec = Math.max(0.05, (now - renderStartedAt) / 1000);
          const curFps = (f + 1) / elapsedSec;
          const remFrames = totalFrames - (f + 1);
          editor.exportProgress = {
            running: true,
            jobId,
            currentFrame: f + 1,
            totalFrames,
            fps: Math.round(curFps * 10) / 10,
            etaSec: Math.round(remFrames / Math.max(0.1, curFps))
          };
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      if (pendingRepeats > 0) {
        await flushRepeats();
      }
      if (prevUpload) {
        await prevUpload;
        prevUpload = null;
      }

      prepStatus = "Finalizing MP4...";
      const result = await api.finishExport(jobId);
      prepStatus = "";
      lastSizeMb = Math.round((result.sizeBytes / (1024 * 1024)) * 100) / 100;
      lastElapsedSec = Math.round(((performance.now() - startedAt) / 1000) * 10) / 10;
      liveElapsedSec = lastElapsedSec;
      const elapsedLabel = formatHumanDuration(lastElapsedSec);
      editor.exportProgress = {
        ...editor.exportProgress,
        running: false,
        outputPath: result.outputPath
      };
      await api
        .recordEpisodeExport(editor.episode.episodeId, result.outputPath)
        .catch(() => {});
      await editor.refreshEpisodeExports();
      editor.statusMessage = `Exported ${finalName} (${lastSizeMb} MB in ${elapsedLabel})`;
      void api
        .sendSystemNotification(
          "Export Complete — Itar",
          `${finalName} (${lastSizeMb} MB) finished in ${elapsedLabel}`,
          false
        )
        .catch(() => {});
    } catch (e) {
      prepStatus = "";
      if (jobId) {
        await api.cancelExport(jobId).catch(() => {});
      }
      const errText = String(e);
      editor.exportProgress = {
        ...editor.exportProgress,
        running: false,
        error: errText
      };
      if (!cancelRequested) {
        void api
          .sendSystemNotification(
            "Export Failed — Itar",
            errText.length > 140 ? `${errText.slice(0, 137)}...` : errText,
            true
          )
          .catch(() => {});
      }
    } finally {
      if (elapsedTimer) clearInterval(elapsedTimer);
      exportCache.clear();
      clearRendererLayerCaches();
    }
  }

  let pct = $derived(
    editor.exportProgress.totalFrames > 0
      ? Math.round((editor.exportProgress.currentFrame / editor.exportProgress.totalFrames) * 100)
      : 0
  );
</script>

{#if editor.exportModalOpen}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div
    class="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget && !editor.exportProgress.running) {
        editor.exportModalOpen = false;
      }
    }}
  >
    <div class="w-full max-w-lg bg-[#19191b] border border-[#ededed]/[0.12] rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.65)] overflow-hidden">
      <div class="px-6 py-4 bg-[#141415] border-b border-[#ededed]/[0.08] flex items-center justify-between">
        <div class="flex items-center gap-2">
          <Download class="w-4 h-4 text-[#a1a1a6]" strokeWidth={1.6} />
          <h2 class="text-sm font-medium text-[#ededed]">Export MP4</h2>
        </div>
        {#if !editor.exportProgress.running}
          <button
            class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#232325] text-[#85858b] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
            onclick={() => (editor.exportModalOpen = false)}
          >
            <X class="w-4 h-4" strokeWidth={1.6} />
          </button>
        {/if}
      </div>

      <div class="p-6 space-y-5 text-xs">
        <!-- Quality Selector -->
        <div class="space-y-2">
          <span class="text-[#a1a1a6] font-medium block">Quality preset</span>
          <div class="grid grid-cols-3 gap-2">
            {#each [
              { id: "draft", title: "Draft", desc: "50% · CRF 26" },
              { id: "looks", title: "Balanced", desc: "100% · CRF 21" },
              { id: "delivery", title: "Delivery", desc: "100% · CRF 17" }
            ] as q}
              <button
                disabled={editor.exportProgress.running}
                class="p-3 rounded-xl border text-left transition-colors duration-150 cursor-pointer disabled:opacity-50 {quality === q.id
                  ? 'bg-[#232325] border-[#f0be2e]/60 text-[#ededed]'
                  : 'bg-[#141415] border-[#ededed]/[0.08] text-[#a1a1a6] hover:border-[#ededed]/[0.18]'}"
                onclick={() => selectQuality(q.id as "draft" | "looks" | "delivery")}
              >
                <div class="font-medium text-xs text-[#ededed]">{q.title}</div>
                <div class="text-[11px] text-[#85858b] mono-num mt-0.5">{q.desc}</div>
              </button>
            {/each}
          </div>
        </div>

        <!-- Hardware Acceleration Toggle -->
        <div class="px-3 py-2.5 rounded-xl bg-[#141415] border border-[#ededed]/[0.08] flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 min-w-0">
            {#if hwInfo?.available && useHardwareEncoder}
              <Zap class="w-4 h-4 text-[#f0be2e] shrink-0" strokeWidth={1.6} />
            {:else}
              <Cpu class="w-4 h-4 text-[#85858b] shrink-0" strokeWidth={1.6} />
            {/if}
            <div class="min-w-0">
              <div class="text-[#ededed] font-medium flex items-center gap-2">
                <span>Hardware acceleration</span>
                {#if hwInfo?.available}
                  <span class="px-1.5 py-0.5 rounded bg-[#19191b] border border-[#ededed]/[0.1] text-[#4cc38a] text-[11px] mono-num">
                    {hwInfo.label}
                  </span>
                {:else if hwInfo}
                  <span class="px-1.5 py-0.5 rounded bg-[#19191b] border border-[#ededed]/[0.08] text-[#85858b] text-[11px] mono-num">
                    CPU libx264
                  </span>
                {/if}
              </div>
              <div class="text-[11px] text-[#85858b] truncate mt-0.5">
                {hwInfo?.available
                  ? "GPU H.264 encoding with pipelined frame transfer"
                  : "Multi-threaded CPU H.264 encoding"}
              </div>
            </div>
          </div>
          {#if hwInfo?.available}
            <input
              type="checkbox"
              disabled={editor.exportProgress.running}
              class="accent-[#f0be2e] cursor-pointer shrink-0"
              checked={useHardwareEncoder}
              onchange={(e) => {
                useHardwareEncoder = (e.currentTarget as HTMLInputElement).checked;
                persistHwPref(useHardwareEncoder);
              }}
            />
          {/if}
        </div>

        <!-- Save Location & Output Filename -->
        <div class="space-y-3">
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <span class="text-[#a1a1a6] font-medium">Save location</span>
              {#if customOutputDir}
                <button
                  type="button"
                  disabled={editor.exportProgress.running}
                  class="text-[11px] text-[#85858b] hover:text-[#ededed] flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors duration-150"
                  onclick={resetToProjectFolder}
                  title="Reset to project 07_exports/ folder"
                >
                  <RotateCcw class="w-3 h-3" strokeWidth={1.6} />
                  <span>Use project folder</span>
                </button>
              {/if}
            </div>
            <div class="flex items-center gap-2">
              <div
                class="flex-1 min-w-0 h-9 flex items-center bg-[#141415] border border-[#ededed]/[0.1] rounded-lg px-3 text-xs text-[#a1a1a6] mono-num truncate"
                title={effectiveOutputDir}
              >
                {effectiveOutputDir || "Default project folder"}
              </div>
              <button
                type="button"
                disabled={editor.exportProgress.running}
                class="h-9 px-3 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.1] text-[#ededed] text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors duration-150 disabled:opacity-40"
                onclick={pickOutputFolder}
              >
                <FolderOpen class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
                <span>Browse</span>
              </button>
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="text-[#a1a1a6] font-medium block" for="exp-name">Output filename</label>
            <input
              id="exp-name"
              type="text"
              disabled={editor.exportProgress.running}
              class="w-full h-9 bg-[#141415] border border-[#ededed]/[0.1] rounded-lg px-3 text-xs text-[#ededed] mono-num outline-none focus:border-[#f0be2e]/60 disabled:opacity-50"
              bind:value={customFilename}
            />
          </div>
        </div>

        <!-- Summary Specs -->
        <div class="grid grid-cols-3 gap-3 p-3 rounded-xl bg-[#141415] border border-[#ededed]/[0.08] mono-num text-xs">
          <div>
            <div class="text-[#85858b] text-[11px] font-sans">Resolution</div>
            <div class="text-[#ededed] mt-0.5">
              {quality === "draft"
                ? `${Math.round(editor.canvasSize.width / 2)}×${Math.round(editor.canvasSize.height / 2)}`
                : `${editor.canvasSize.width}×${editor.canvasSize.height}`}
            </div>
          </div>
          <div>
            <div class="text-[#85858b] text-[11px] font-sans">Duration</div>
            <div class="text-[#ededed] mt-0.5">
              {editor.duration >= 60 ? formatHumanDuration(editor.duration) : `${editor.duration.toFixed(1)}s`} · {editor.canvasSize.fps}fps
            </div>
          </div>
          <div>
            <div class="text-[#85858b] text-[11px] font-sans">Audio mix</div>
            <div class="text-[#ededed] mt-0.5">
              {[
                editor.episode?.activeAudioPath ? "VO" : "",
                editor.storyboard?.settings.enableBgm && editor.storyboard.settings.bgmFile ? "BGM" : "",
                editor.storyboard?.settings.enableSfx ? "SFX" : ""
              ]
                .filter(Boolean)
                .join(" + ") || "Silent"}
            </div>
          </div>
        </div>

        <!-- Progress UI -->
        {#if editor.exportProgress.running}
          <div class="space-y-2 p-3 rounded-xl bg-[#141415] border border-[#f0be2e]/35">
            <div class="flex items-center justify-between gap-2 text-[#ededed]">
              <span class="flex items-center gap-2 font-medium truncate">
                <Loader2 class="w-3.5 h-3.5 animate-spin text-[#f0be2e] shrink-0" />
                {#if prepStatus}
                  {prepStatus}
                {:else}
                  Rendering {editor.exportProgress.currentFrame} / {editor.exportProgress.totalFrames}
                {/if}
              </span>
              {#if prepStatus}
                <span class="mono-num shrink-0 text-[#a1a1a6]">
                  {formatHumanDuration(liveElapsedSec)}
                </span>
              {:else}
                <span class="mono-num shrink-0 text-[#a1a1a6]">
                  {pct}% · {editor.exportProgress.fps} fps · ETA {formatHumanDuration(editor.exportProgress.etaSec)}
                </span>
              {/if}
            </div>
            <div class="w-full h-1.5 rounded-full bg-[#ededed]/[0.08] overflow-hidden">
              <div
                class="h-full bg-[#f0be2e] transition-[width] duration-150"
                style:width={`${prepStatus ? 100 : pct}%`}
              ></div>
            </div>
          </div>
        {:else if editor.exportProgress.outputPath}
          <div class="p-3 rounded-xl bg-[#141c17] border border-[#4cc38a]/30 text-[#ededed] flex items-start justify-between gap-3">
            <div class="flex items-start gap-2.5 min-w-0">
              <CheckCircle2 class="w-4 h-4 text-[#4cc38a] shrink-0 mt-0.5" strokeWidth={1.6} />
              <div class="min-w-0 space-y-0.5">
                <div class="font-medium">
                  Render complete ({lastSizeMb ?? "?"} MB{#if lastElapsedSec !== null} in {formatHumanDuration(lastElapsedSec)}{/if})
                </div>
                <div class="text-[11px] text-[#a1a1a6] break-all mono-num">
                  {editor.exportProgress.outputPath}
                </div>
                {#if repeatedFramesCount > 0}
                  <div class="text-[11px] text-[#85858b]">
                    Reused {repeatedFramesCount} unchanged static frames
                  </div>
                {/if}
              </div>
            </div>
            <button
              type="button"
              class="h-7 px-2.5 rounded-md bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.1] text-[#ededed] text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors duration-150"
              onclick={() => {
                if (editor.exportProgress.outputPath) {
                  void api.openFolder(editor.exportProgress.outputPath).catch((e) => {
                    editor.errorMessage = String(e);
                  });
                }
              }}
            >
              <FolderOpen class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
              <span>Open folder</span>
            </button>
          </div>
        {:else if editor.exportProgress.error}
          <div class="p-3 rounded-xl bg-[#1f1516] border border-[#e5484d]/30 text-[#ededed] flex items-start gap-2.5">
            <XCircle class="w-4 h-4 text-[#e5484d] shrink-0 mt-0.5" strokeWidth={1.6} />
            <div class="text-[11px] text-[#a1a1a6] break-words">{editor.exportProgress.error}</div>
          </div>
        {/if}
      </div>

      <!-- Footer Actions -->
      <div class="px-6 py-4 bg-[#141415] border-t border-[#ededed]/[0.08] flex justify-end gap-2">
        {#if editor.exportProgress.running}
          <button
            class="h-9 px-4 rounded-lg bg-[#1f1516] hover:bg-[#e5484d]/20 border border-[#e5484d]/35 text-[#e5484d] font-medium text-xs transition-colors duration-150 cursor-pointer"
            onclick={() => (cancelRequested = true)}
          >
            Cancel render
          </button>
        {:else}
          <button
            class="h-9 px-3.5 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.08] text-xs text-[#ededed] transition-colors duration-150 cursor-pointer"
            onclick={() => (editor.exportModalOpen = false)}
          >
            Close
          </button>
          <button
            class="h-9 px-4 rounded-lg bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-semibold text-xs flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
            onclick={startRender}
          >
            <Download class="w-3.5 h-3.5" strokeWidth={1.8} />
            <span>Start render</span>
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}
