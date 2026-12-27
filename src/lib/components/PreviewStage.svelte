<script lang="ts">
  import { onDestroy, onMount, untrack } from "svelte";
  import {
    Camera,
    ChevronLeft,
    ChevronRight,
    EyeOff,
    FastForward,
    Move,
    Pause,
    Play,
    Rewind,
    SkipBack,
    SkipForward,
    Type,
    Volume2,
    VolumeX
  } from "lucide-svelte";
  import { api, videoFrameUrl } from "../api";
  import { editor } from "../editor.svelte";
  import {
    getVideoUnderlayState,
    renderFrame,
    type RenderContextData
  } from "../renderer/canvasRenderer";
  import { isVideoFilename, MediaCache } from "../renderer/mediaCache";
  import { resolveThumbnailConfig } from "../renderer/thumbnailRenderer";
  import { formatTimecodeMs, parseTimecodeMs, roundMs } from "../srt";

  let canvasEl: HTMLCanvasElement | undefined = $state();
  let stageWrapEl: HTMLDivElement | undefined = $state();
  let voAudioEl: HTMLAudioElement | undefined = $state();
  let bgmAudioEl: HTMLAudioElement | undefined = $state();

  let dragMode = $state<"media" | "caption">("media");
  let thumbDragTarget = $state<"text" | "bg">("text");
  let activeThumbDragMode = "text";
  let isDraggingCanvas = $state(false);
  let dragStartClientX = 0;
  let dragStartClientY = 0;
  let dragOrigX = 0;
  let dragOrigY = 0;
  let editingTimecode = $state(false);
  let timecodeInput = $state("");

  let rafId = 0;
  let lastWallTime = 0;
  let needsRedraw = true;

  const mediaCache = new MediaCache(
    () => {
      needsRedraw = true;
    },
    { maxImageDim: 1600, maxEntries: 120 }
  );

  function getMediaDurationMap(): Record<string, number> {
    const map: Record<string, number> = {};
    for (const [k, p] of Object.entries(editor.mediaProbes)) {
      if (p?.duration > 0) map[k] = p.duration;
    }
    return map;
  }

  function buildRenderData(
    overrideVideoImage?: HTMLImageElement | null,
    overrideThumbnailImage?: HTMLImageElement | null,
    forceThumb?: boolean
  ): RenderContextData | null {
    if (!editor.storyboard) return null;
    const { width, height, fps } = editor.canvasSize;
    return {
      storyboard: editor.storyboard,
      profile: editor.activeProfile,
      width,
      height,
      fps,
      duration: editor.duration,
      resolveVisualUrl: (mf) => editor.fileUrl(editor.resolveVisualPath(mf)),
      resolveVisualPath: (mf) => editor.resolveVisualPath(mf),
      resolveTextureUrl: (tx) => editor.fileUrl(editor.resolveTexturePath(tx)),
      resolveLogoUrl: (lg) => editor.fileUrl(editor.resolveLogoPath(lg)),
      resolveFileUrl: (absPath) => editor.fileUrl(absPath),
      mediaDurations: getMediaDurationMap(),
      videoPreviews: editor.videoPreviews,
      preparingVideos: editor.preparingVideos,
      isPlaying: editor.isPlaying,
      playbackRate: editor.playbackRate,
      showSafeZones: Boolean(editor.storyboard.settings.showSafeZones),
      showSelectionGuides: true,
      selectedSceneId: editor.selectedSceneId,
      selectedCaptionId: editor.selectedCaptionId,
      showCoverFrame0: editor.showCoverFrame0,
      forceThumbnailPreview: forceThumb ?? editor.previewingThumbnail,
      overrideThumbnailImage: overrideThumbnailImage ?? null,
      isExport: false,
      overrideVideoImage: overrideVideoImage ?? null
    };
  }

  // Ensure any active video scene (including custom thumbnail video) has its cached JPEG filmstrip ready
  $effect(() => {
    const thumbBgFile = editor.storyboard?.meta?.thumbnail?.bgMediaFile;
    if (thumbBgFile && isVideoFilename(thumbBgFile)) {
      void editor.ensureVideoPreview(thumbBgFile);
    }
    const activeScene = editor.activeSceneAtPlayhead;
    if (activeScene?.mediaFile && isVideoFilename(activeScene.mediaFile)) {
      void editor.ensureVideoPreview(activeScene.mediaFile);
    }
  });

  function drawNow(explicitTime?: number) {
    if (!canvasEl) return;
    const data = buildRenderData();
    if (!data) return;
    if (canvasEl.width !== data.width || canvasEl.height !== data.height) {
      canvasEl.width = data.width;
      canvasEl.height = data.height;
    }
    const ctx = canvasEl.getContext("2d");
    if (!ctx) return;
    renderFrame(ctx, data, explicitTime ?? editor.currentTime, mediaCache);
  }

  // Redraw on scrub/seek when paused (during playback, tick() drives 60fps rendering directly from audio clock)
  $effect(() => {
    const t = editor.currentTime;
    if (!untrack(() => editor.isPlaying)) {
      needsRedraw = true;
      drawNow(t);
    }
  });

  // Trigger redraw whenever structural visual state changes (scene splits, caption edits, brand changes, etc.)
  $effect(() => {
    void editor.storyboard?.format;
    void editor.storyboard?.profileId;
    void editor.storyboard?.settings.showSafeZones;
    void editor.storyboard?.settings.enableCaptions;
    void editor.storyboard?.meta?.seriesTitle;
    void editor.storyboard?.meta?.partBadge;
    void editor.storyboard?.meta?.brandTitle;
    void editor.storyboard?.meta?.brandSubtitle;
    void JSON.stringify(editor.storyboard?.meta?.thumbnail);
    void JSON.stringify(editor.storyboard?.scenes);
    void JSON.stringify(editor.storyboard?.captions);
    void JSON.stringify(editor.activeProfile);
    void editor.selectedSceneId;
    void editor.selectedCaptionId;
    void editor.fontsLoadedVersion;
    void editor.showCoverFrame0;
    void editor.previewingThumbnail;
    void editor.videoPreviews;
    void editor.preparingVideos;
    needsRedraw = true;
    drawNow(untrack(() => editor.currentTime));
  });

  // Exit thumbnail preview mode & stop audio audition automatically when starting playback
  $effect(() => {
    if (editor.isPlaying) {
      if (editor.previewingThumbnail) editor.previewingThumbnail = false;
      if (editor.previewAudioPlaying) editor.stopAudioPreview();
    }
  });

  let lastThumbExportVer = 0;
  $effect(() => {
    const ver = editor.exportThumbnailVersion;
    if (ver > lastThumbExportVer) {
      lastThumbExportVer = ver;
      void exportThumbnailPng();
    }
  });

  // Sync audio elements (VO + BGM + Transition SFX) with play/pause & seek
  let voAudioUrl = $derived(editor.fileUrl(editor.episode?.activeAudioPath));
  let bgmAudioUrl = $derived.by(() => {
    const bgmEnabled = Boolean(editor.storyboard?.settings.enableBgm);
    const bgmFile = editor.storyboard?.settings.bgmFile;
    return bgmEnabled && bgmFile ? editor.fileUrl(editor.resolveBgmPath(bgmFile)) : "";
  });

  // Preloaded SFX audio pool + active playback tracking for transition sounds
  const sfxPool = new Map<string, HTMLAudioElement[]>();
  const activeSfxAudios = new Set<HTMLAudioElement>();
  const triggeredSfxKeys = new Set<string>();
  let lastSfxCheckTime: number | null = null;

  function effectiveVoVolume(): number {
    const vol = editor.muted ? 0 : editor.volume;
    return Math.max(0, Math.min(1, vol));
  }

  function effectiveBgmVolume(t?: number): number {
    const vol = editor.muted ? 0 : editor.volume;
    const bgmVol = editor.bgmVolumeAt(t ?? untrack(() => editor.currentTime));
    return Math.max(0, Math.min(1, bgmVol * vol));
  }

  function effectiveSfxVolume(): number {
    const vol = editor.muted ? 0 : editor.volume;
    const sfxVol =
      editor.storyboard?.settings.sfxVolume ?? editor.activeProfile.audio?.sfxVolume ?? 0.35;
    return Math.max(0, Math.min(1, sfxVol * vol));
  }

  function setAudioElementSource(el: HTMLAudioElement | undefined, url: string) {
    if (!el) return;
    if ((el.dataset.src ?? "") === url) return;
    el.dataset.src = url;
    if (!url) {
      el.pause();
      el.removeAttribute("src");
      el.load();
      return;
    }
    el.src = url;
    el.load();
  }

  function syncVoToTime(t: number, force = false) {
    if (!voAudioEl || !voAudioEl.dataset.src || voAudioEl.readyState < 1) return;
    const dur = Number.isFinite(voAudioEl.duration) && voAudioEl.duration > 0 ? voAudioEl.duration : 0;
    if (dur <= 0) return;
    const target = Math.min(Math.max(0, t), Math.max(0, dur - 0.01));
    if (force || Math.abs(voAudioEl.currentTime - target) > 0.02) {
      voAudioEl.currentTime = target;
    }
  }

  function syncBgmToTime(t: number, force = false) {
    if (!bgmAudioEl || !bgmAudioEl.dataset.src || bgmAudioEl.readyState < 1) return;
    const dur = Number.isFinite(bgmAudioEl.duration) && bgmAudioEl.duration > 0 ? bgmAudioEl.duration : 0;
    if (dur <= 0) return;
    const target = ((t % dur) + dur) % dur;
    if (force || Math.abs(bgmAudioEl.currentTime - target) > 0.05) {
      bgmAudioEl.currentTime = target;
    }
  }

  function tryPlayVo(t: number) {
    if (!voAudioEl || !voAudioEl.dataset.src) return;
    const dur = Number.isFinite(voAudioEl.duration) && voAudioEl.duration > 0 ? voAudioEl.duration : 0;
    if (dur > 0 && t >= dur - 0.02) {
      voAudioEl.pause();
      return;
    }
    voAudioEl.volume = effectiveVoVolume();
    voAudioEl.playbackRate = editor.playbackRate;
    syncVoToTime(t);
    if (voAudioEl.paused) {
      voAudioEl.play().catch(() => {});
    }
  }

  function tryPlayBgm(t: number) {
    if (!bgmAudioEl || !bgmAudioEl.dataset.src) return;
    bgmAudioEl.volume = effectiveBgmVolume(t);
    bgmAudioEl.playbackRate = editor.playbackRate;
    syncBgmToTime(t);
    if (bgmAudioEl.paused) {
      bgmAudioEl.play().catch(() => {});
    }
  }

  function stopAllSfx() {
    for (const el of activeSfxAudios) {
      try {
        el.pause();
        el.currentTime = 0;
      } catch {
        // ignore audio reset errors
      }
    }
    activeSfxAudios.clear();
  }

  function playSfxUrl(url: string) {
    const pool = sfxPool.get(url) ?? [];
    let el = pool.find((a) => a.paused || a.ended);
    if (!el) {
      el = new Audio(url);
      el.preload = "auto";
      if (pool.length < 4) {
        pool.push(el);
        sfxPool.set(url, pool);
      }
    }
    try {
      el.currentTime = 0;
    } catch {
      // ignore if metadata not yet loaded
    }
    el.volume = effectiveSfxVolume();
    el.playbackRate = editor.playbackRate;
    activeSfxAudios.add(el);
    const cleanup = () => {
      activeSfxAudios.delete(el!);
    };
    el.addEventListener("ended", cleanup, { once: true });
    el.addEventListener("error", cleanup, { once: true });
    el.play().catch(() => {
      activeSfxAudios.delete(el!);
    });
  }

  function triggerSfxForRange(prevT: number, currT: number, includeStartEdge: boolean) {
    const sb = editor.storyboard;
    if (!sb || !sb.settings.enableSfx) return;
    if (currT < prevT) {
      triggeredSfxKeys.clear();
      return;
    }
    const windowStart = includeStartEdge
      ? Math.max(0, currT - 0.03)
      : Math.max(prevT, currT - 0.25);

    for (const scene of sb.scenes) {
      if (scene.start <= 0.01) continue;
      const inWindow = includeStartEdge
        ? scene.start >= windowStart && scene.start <= currT + 0.02
        : scene.start > windowStart && scene.start <= currT + 0.01;
      if (!inWindow) continue;

      const key = `${scene.id}@${scene.start}`;
      if (triggeredSfxKeys.has(key)) continue;

      const sfxPath = editor.resolveSfxPath(scene.sfx || "auto");
      if (!sfxPath) continue;
      const url = editor.fileUrl(sfxPath);
      if (!url) continue;

      triggeredSfxKeys.add(key);
      playSfxUrl(url);
    }
  }

  $effect(() => {
    const url = voAudioUrl;
    setAudioElementSource(voAudioEl, url);
    if (url && untrack(() => editor.isPlaying)) {
      tryPlayVo(untrack(() => editor.currentTime));
    }
  });

  $effect(() => {
    const url = bgmAudioUrl;
    setAudioElementSource(bgmAudioEl, url);
    if (url && untrack(() => editor.isPlaying)) {
      tryPlayBgm(untrack(() => editor.currentTime));
    }
  });

  // Preload SFX files used in the current storyboard so cues play with minimal latency
  $effect(() => {
    const sb = editor.storyboard;
    const enabled = Boolean(sb?.settings.enableSfx);
    void editor.workspace?.sfx;
    if (!sb || !enabled) {
      stopAllSfx();
      return;
    }
    const urls = new Set<string>();
    for (const scene of sb.scenes) {
      if (scene.start <= 0.01) continue;
      const p = editor.resolveSfxPath(scene.sfx || "auto");
      if (p) {
        const u = editor.fileUrl(p);
        if (u) urls.add(u);
      }
    }
    for (const u of urls) {
      if (!sfxPool.has(u)) {
        const el = new Audio(u);
        el.preload = "auto";
        sfxPool.set(u, [el]);
      }
    }
  });

  $effect(() => {
    void editor.bgmEnvelope;
    const voVol = effectiveVoVolume();
    const bgmVol = effectiveBgmVolume(untrack(() => editor.currentTime));
    const sfxVol = effectiveSfxVolume();
    const rate = editor.playbackRate;
    if (voAudioEl) {
      voAudioEl.volume = voVol;
      voAudioEl.playbackRate = rate;
    }
    if (bgmAudioEl) {
      bgmAudioEl.volume = bgmVol;
      bgmAudioEl.playbackRate = rate;
    }
    for (const el of activeSfxAudios) {
      el.volume = sfxVol;
      el.playbackRate = rate;
    }
  });

  // Sync explicit user seeks (jumpToScene, timeline scrub, SRT click, +/-ms) to audio elements immediately
  $effect(() => {
    void editor.seekVersion;
    const t = untrack(() => editor.currentTime);
    syncVoToTime(t, true);
    syncBgmToTime(t, true);
    if (bgmAudioEl) {
      bgmAudioEl.volume = effectiveBgmVolume(t);
    }
    triggeredSfxKeys.clear();
    lastSfxCheckTime = t;
    if (untrack(() => editor.isPlaying)) {
      tryPlayVo(t);
      tryPlayBgm(t);
    }
  });

  $effect(() => {
    if (editor.isPlaying) {
      const t = untrack(() => editor.currentTime);
      triggeredSfxKeys.clear();
      lastSfxCheckTime = t;
      tryPlayVo(t);
      tryPlayBgm(t);
      triggerSfxForRange(t, t, true);
    } else {
      voAudioEl?.pause();
      bgmAudioEl?.pause();
      stopAllSfx();
      triggeredSfxKeys.clear();
      lastSfxCheckTime = null;
      mediaCache.pauseAllVideos();
    }
  });

  function tick(now: number) {
    if (editor.isPlaying) {
      const dt = lastWallTime > 0 ? Math.min(0.1, (now - lastWallTime) / 1000) : 0;
      lastWallTime = now;
      const prevT = lastSfxCheckTime ?? editor.currentTime;

      // Prefer voiceover audio clock when actively playing (skip while seeking so GStreamer never snaps back!)
      const voDur = voAudioEl && Number.isFinite(voAudioEl.duration) ? voAudioEl.duration : 0;
      let frameTime = editor.currentTime;
      if (
        voAudioEl &&
        voAudioEl.dataset.src &&
        !voAudioEl.paused &&
        !voAudioEl.ended &&
        !voAudioEl.seeking &&
        voAudioEl.readyState >= 2 &&
        voDur > 0 &&
        editor.currentTime < voDur
      ) {
        frameTime = roundMs(voAudioEl.currentTime);
        editor.currentTime = frameTime;
      } else if (!voAudioEl?.seeking) {
        const next = editor.currentTime + dt * editor.playbackRate;
        if (next >= editor.duration) {
          frameTime = editor.duration;
          editor.currentTime = frameTime;
          editor.isPlaying = false;
        } else {
          frameTime = roundMs(next);
          editor.currentTime = frameTime;
        }
      }
      if (editor.isPlaying) {
        if (bgmAudioEl && bgmAudioEl.dataset.src) {
          const targetBgmVol = effectiveBgmVolume(frameTime);
          if (Math.abs(bgmAudioEl.volume - targetBgmVol) > 0.001) {
            bgmAudioEl.volume = targetBgmVol;
          }
        }
        triggerSfxForRange(prevT, frameTime, false);
        lastSfxCheckTime = frameTime;
      }
      drawNow(frameTime);
    } else {
      lastWallTime = 0;
      if (needsRedraw) {
        needsRedraw = false;
        drawNow();
      }
    }
    rafId = requestAnimationFrame(tick);
  }

  onMount(() => {
    rafId = requestAnimationFrame(tick);
  });

  onDestroy(() => {
    cancelAnimationFrame(rafId);
    stopAllSfx();
    sfxPool.clear();
    mediaCache.clear();
  });

  // --- Direct Canvas Manipulation (Drag media crop or caption offset, wheel zoom) ---

  function getCanvasCoordScale(): number {
    if (!canvasEl) return 1;
    const rect = canvasEl.getBoundingClientRect();
    if (rect.width <= 0) return 1;
    return editor.canvasSize.width / rect.width;
  }

  function handleCanvasPointerDown(e: PointerEvent) {
    if (e.button !== 0 || !editor.storyboard) return;
    isDraggingCanvas = true;
    dragStartClientX = e.clientX;
    dragStartClientY = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    editor.beginContinuousEdit();

    if (editor.previewingThumbnail) {
      const cfg = resolveThumbnailConfig(
        editor.storyboard,
        editor.activeProfile,
        editor.showCoverFrame0
      );
      activeThumbDragMode = e.shiftKey ? "bg" : thumbDragTarget;
      if (activeThumbDragMode === "bg" && cfg.bgMode === "media") {
        dragOrigX = cfg.bgCropX;
        dragOrigY = cfg.bgCropY;
      } else {
        activeThumbDragMode = "text";
        dragOrigX = cfg.offsetX;
        dragOrigY = cfg.offsetY;
      }
      return;
    }

    if (dragMode === "caption") {
      const cap = editor.selectedCaption || editor.activeCaptionAtPlayhead;
      if (cap) {
        editor.selectCaption(cap.id);
        dragOrigX = cap.offsetX || 0;
        dragOrigY = cap.offsetY || 0;
      } else {
        isDraggingCanvas = false;
        editor.statusMessage = "Move playhead onto a caption beat to drag it";
      }
    } else {
      const scene = editor.selectedScene || editor.activeSceneAtPlayhead;
      if (scene) {
        editor.selectScene(scene.id);
        dragOrigX = Number(scene.props?.cropX) || 0;
        dragOrigY = Number(scene.props?.cropY) || 0;
      }
    }
  }

  function handleCanvasPointerMove(e: PointerEvent) {
    if (!isDraggingCanvas) return;
    const scale = getCanvasCoordScale();
    const dx = Math.round((e.clientX - dragStartClientX) * scale);
    const dy = Math.round((e.clientY - dragStartClientY) * scale);

    if (editor.previewingThumbnail) {
      if (activeThumbDragMode === "bg") {
        editor.updateThumbnail(
          {
            bgCropX: Math.max(-500, Math.min(500, dragOrigX + dx)),
            bgCropY: Math.max(-500, Math.min(500, dragOrigY + dy))
          },
          false
        );
      } else {
        editor.updateThumbnail(
          {
            offsetX: Math.max(-450, Math.min(450, dragOrigX + dx)),
            offsetY: Math.max(-450, Math.min(450, dragOrigY + dy))
          },
          false
        );
      }
      return;
    }

    if (dragMode === "caption") {
      const cap = editor.selectedCaption || editor.activeCaptionAtPlayhead;
      if (cap) {
        editor.updateCaption(cap.id, { offsetX: dragOrigX + dx, offsetY: dragOrigY + dy }, false);
      }
    } else {
      const scene = editor.selectedScene || editor.activeSceneAtPlayhead;
      if (scene) {
        editor.updateSceneProps(scene.id, { cropX: dragOrigX + dx, cropY: dragOrigY + dy }, false);
      }
    }
  }

  function handleCanvasPointerUp() {
    isDraggingCanvas = false;
  }

  function handleCanvasWheel(e: WheelEvent) {
    if (editor.previewingThumbnail && editor.storyboard) {
      const cfg = resolveThumbnailConfig(
        editor.storyboard,
        editor.activeProfile,
        editor.showCoverFrame0
      );
      e.preventDefault();
      if (thumbDragTarget === "bg" && cfg.bgMode === "media") {
        const delta = e.deltaY < 0 ? 0.04 : -0.04;
        const next = Math.round(Math.max(0.5, Math.min(3.0, cfg.bgScale + delta)) * 100) / 100;
        editor.updateThumbnail({ bgScale: next }, false);
      } else {
        const delta = e.deltaY < 0 ? 2 : -2;
        const next = Math.max(24, Math.min(180, Math.round(cfg.titleSize + delta)));
        editor.updateThumbnail({ titleSize: next }, false);
      }
      return;
    }
    if (dragMode !== "media") return;
    const scene = editor.selectedScene || editor.activeSceneAtPlayhead;
    if (!scene) return;
    e.preventDefault();
    const cur = Number(scene.props?.cropScale) || 1;
    const delta = e.deltaY < 0 ? 0.04 : -0.04;
    const next = Math.round(Math.max(0.5, Math.min(3.0, cur + delta)) * 100) / 100;
    editor.updateSceneProps(scene.id, { cropScale: next }, false);
  }

  function handleCanvasDrop(e: DragEvent) {
    e.preventDefault();
    const internalMedia = e.dataTransfer?.getData("application/x-vidstudio-media");
    const targetScene = editor.selectedScene || editor.activeSceneAtPlayhead;
    if (internalMedia && targetScene) {
      editor.assignMediaToScene(targetScene.id, internalMedia);
      return;
    }
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      editor.saveDroppedVisual(files[0], targetScene?.id);
    }
  }

  function startEditTimecode() {
    timecodeInput = formatTimecodeMs(editor.currentTime);
    editingTimecode = true;
  }

  function commitTimecode() {
    const parsed = parseTimecodeMs(timecodeInput);
    if (parsed !== null) {
      editor.seek(parsed);
    }
    editingTimecode = false;
  }

  async function exportThumbnailPng() {
    if (!canvasEl || !editor.episode || !editor.storyboard) return;
    try {
      const baseData = buildRenderData(null, null, true);
      if (!baseData) return;
      const thumbCfg = resolveThumbnailConfig(
        editor.storyboard,
        editor.activeProfile,
        editor.showCoverFrame0
      );

      let overrideVidImg: HTMLImageElement | null = null;
      let overrideThumbImg: HTMLImageElement | null = null;

      if (thumbCfg.bgMode === "image" && thumbCfg.bgImageFile) {
        const absPath = editor.resolveVisualPath(thumbCfg.bgImageFile);
        if (absPath) {
          overrideThumbImg = await mediaCache.ensureImageLoaded(editor.fileUrl(absPath));
        }
      } else if (thumbCfg.bgMode === "media" && thumbCfg.bgMediaFile) {
        const absPath = editor.resolveVisualPath(thumbCfg.bgMediaFile);
        if (absPath && isVideoFilename(thumbCfg.bgMediaFile) && editor.workspace) {
          const frameUrl = videoFrameUrl(
            editor.workspace.serverPort,
            absPath,
            thumbCfg.bgVideoTimeSec,
            editor.canvasSize.width
          );
          overrideThumbImg = await mediaCache.ensureImageLoaded(frameUrl);
        } else if (absPath) {
          overrideThumbImg = await mediaCache.ensureImageLoaded(editor.fileUrl(absPath));
        }
      } else if (thumbCfg.bgMode === "frame0") {
        const activeVid = getVideoUnderlayState(baseData, 0);
        if (activeVid && activeVid.absPath && editor.workspace) {
          const frameUrl = videoFrameUrl(
            editor.workspace.serverPort,
            activeVid.absPath,
            activeVid.videoTimeSec,
            editor.canvasSize.width
          );
          overrideVidImg = await mediaCache.ensureImageLoaded(frameUrl);
        }
      }

      const data = buildRenderData(overrideVidImg, overrideThumbImg, true);
      if (!data) return;
      const off = document.createElement("canvas");
      off.width = data.width;
      off.height = data.height;
      const octx = off.getContext("2d");
      if (!octx) throw new Error("Failed creating thumbnail canvas");
      renderFrame(
        octx,
        { ...data, showSafeZones: false, showSelectionGuides: false, forceThumbnailPreview: true },
        0,
        mediaCache
      );

      const targetW = thumbCfg.exportWidth || 0;
      const targetH = thumbCfg.exportHeight || 0;
      const needsResize =
        targetW > 0 && targetH > 0 && (targetW !== off.width || targetH !== off.height);
      let outputCanvas: HTMLCanvasElement = off;
      if (needsResize) {
        const scaled = document.createElement("canvas");
        scaled.width = targetW;
        scaled.height = targetH;
        const sctx = scaled.getContext("2d");
        if (sctx) {
          sctx.imageSmoothingEnabled = true;
          sctx.imageSmoothingQuality = "high";
          // Cover-fit into the requested size (a no-op math when the aspect matches)
          const s = Math.max(targetW / off.width, targetH / off.height);
          const dw = off.width * s;
          const dh = off.height * s;
          sctx.drawImage(off, (targetW - dw) / 2, (targetH - dh) / 2, dw, dh);
          outputCanvas = scaled;
        }
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        outputCanvas.toBlob((b) => resolve(b), "image/png")
      );
      if (!blob) throw new Error("Failed capturing thumbnail PNG");
      const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
      const safeSlug = (editor.storyboard.slug || editor.episode.episodeId).replace(
        /[^a-zA-Z0-9._-]/g,
        "_"
      );
      const sizeSuffix = needsResize ? `_${targetW}x${targetH}` : "";
      const fileName = `thumbnail_${safeSlug}_${editor.storyboard.format}${sizeSuffix}.png`;
      const outPath = await api.saveSnapshotPng(editor.episode.episodeId, fileName, bytes);
      editor.updateThumbnail({ exportedFile: fileName }, false);
      await editor.saveNow();
      await editor.refreshEpisodeExports();
      editor.statusMessage = `Exported thumbnail -> ${outPath}`;
    } catch (e) {
      editor.errorMessage = `Thumbnail export failed: ${e}`;
    }
  }

  async function saveSnapshot() {
    if (!canvasEl || !editor.episode) return;
    try {
      const baseData = buildRenderData();
      if (!baseData) return;
      let overrideImg: HTMLImageElement | null = null;
      const activeVid = getVideoUnderlayState(baseData, editor.currentTime);
      if (activeVid && activeVid.absPath && editor.workspace) {
        const frameUrl = videoFrameUrl(
          editor.workspace.serverPort,
          activeVid.absPath,
          activeVid.videoTimeSec,
          editor.canvasSize.width
        );
        overrideImg = await mediaCache.ensureImageLoaded(frameUrl);
      }

      const data = buildRenderData(overrideImg);
      if (!data) return;
      const off = document.createElement("canvas");
      off.width = data.width;
      off.height = data.height;
      const octx = off.getContext("2d");
      if (!octx) throw new Error("Failed creating snapshot canvas");
      renderFrame(octx, { ...data, showSafeZones: false, showSelectionGuides: false }, editor.currentTime, mediaCache);

      const blob = await new Promise<Blob | null>((resolve) =>
        off.toBlob((b) => resolve(b), "image/png")
      );
      if (!blob) throw new Error("Failed capturing canvas PNG");
      const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
      const ts = formatTimecodeMs(editor.currentTime).replace(/[:.]/g, "-");
      const outPath = await api.saveSnapshotPng(
        editor.episode.episodeId,
        `still_${ts}.png`,
        bytes
      );
      await editor.refreshEpisodeExports();
      editor.statusMessage = `Saved frame snapshot -> ${outPath}`;
    } catch (e) {
      editor.errorMessage = `Snapshot failed: ${e}`;
    }
  }
</script>

<div class="flex flex-col h-full bg-[#0b0c0f] select-none overflow-hidden">
  <!-- Hidden synced audio engines -->
  <audio
    bind:this={voAudioEl}
    preload="auto"
    onloadedmetadata={() => {
      syncVoToTime(editor.currentTime, true);
      if (editor.isPlaying) tryPlayVo(editor.currentTime);
    }}
  ></audio>
  <audio
    bind:this={bgmAudioEl}
    preload="auto"
    loop
    onloadedmetadata={() => {
      syncBgmToTime(editor.currentTime, true);
      if (editor.isPlaying) tryPlayBgm(editor.currentTime);
    }}
  ></audio>

  <!-- Stage mini-toolbar -->
  <div class="flex items-center justify-between px-3 py-1.5 bg-[#12141a] border-b border-white/8 text-xs shrink-0">
    <div class="flex items-center gap-1.5">
      <button
        class="px-2 py-1 rounded flex items-center gap-1 transition cursor-pointer {dragMode === 'media'
          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
          : 'text-zinc-400 hover:bg-white/5 border border-transparent'}"
        onclick={() => (dragMode = "media")}
        title="Drag on canvas to pan media, scroll wheel to zoom"
      >
        <Move class="w-3.5 h-3.5" />
        <span>Frame Media</span>
      </button>
      <button
        class="px-2 py-1 rounded flex items-center gap-1 transition cursor-pointer {dragMode === 'caption'
          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
          : 'text-zinc-400 hover:bg-white/5 border border-transparent'}"
        onclick={() => (dragMode = "caption")}
        title="Drag on canvas to reposition active caption"
      >
        <Type class="w-3.5 h-3.5" />
        <span>Move Caption</span>
      </button>
      <span class="text-zinc-600 mx-1">|</span>
      <span class="text-zinc-400 mono-num">
        {editor.canvasSize.width}×{editor.canvasSize.height} @ {editor.canvasSize.fps}fps
      </span>
    </div>

    <div class="flex items-center gap-2">
      {#if editor.storyboard && !editor.storyboard.settings.enableCaptions && editor.storyboard.captions.length > 0}
        <button
          type="button"
          class="px-2 py-0.5 rounded bg-amber-500/18 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-[11px] flex items-center gap-1 cursor-pointer transition"
          onclick={() => editor.updateSettings({ enableCaptions: true })}
          title="Captions are currently disabled for this project — click to show them on preview & export"
        >
          <EyeOff class="w-3 h-3 text-amber-400" />
          <span>Captions Off</span>
        </button>
      {/if}
      <label class="flex items-center gap-1.5 text-zinc-400 cursor-pointer hover:text-zinc-200">
        <input
          type="checkbox"
          class="accent-amber-400"
          checked={editor.showCoverFrame0}
          onchange={(e) => editor.setCoverFrame0((e.currentTarget as HTMLInputElement).checked)}
        />
        <span>Cover Frame 0</span>
      </label>
      <button
        class="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-zinc-300 flex items-center gap-1 cursor-pointer"
        onclick={saveSnapshot}
        title="Save current frame as PNG into 07_exports/"
      >
        <Camera class="w-3.5 h-3.5" />
        <span>Still PNG</span>
      </button>
    </div>
  </div>

  <!-- Viewport -->
  <div
    bind:this={stageWrapEl}
    class="flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden relative"
    ondragover={(e) => e.preventDefault()}
    ondrop={handleCanvasDrop}
    role="region"
    aria-label="Video preview canvas"
  >
    {#if editor.previewingThumbnail}
      <div class="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#10121a]/90 border border-amber-400/45 text-amber-200 text-[11px] backdrop-blur-sm shadow-lg">
        <span class="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
        <span class="font-medium">Thumbnail</span>
        <span class="text-white/15">|</span>
        <span class="text-[10px] text-zinc-400">Drag:</span>
        <button
          type="button"
          class="px-1.5 py-0.5 rounded text-[10px] cursor-pointer transition {thumbDragTarget === 'text'
            ? 'bg-amber-400 text-zinc-950 font-semibold'
            : 'bg-white/6 text-zinc-300 hover:bg-white/12'}"
          onclick={() => (thumbDragTarget = "text")}
        >
          Title
        </button>
        <button
          type="button"
          class="px-1.5 py-0.5 rounded text-[10px] cursor-pointer transition {thumbDragTarget === 'bg'
            ? 'bg-amber-400 text-zinc-950 font-semibold'
            : 'bg-white/6 text-zinc-300 hover:bg-white/12'}"
          onclick={() => (thumbDragTarget = "bg")}
        >
          Bg Media
        </button>
        <button
          type="button"
          class="px-1.5 py-0.5 rounded bg-white/6 hover:bg-white/14 text-[10px] text-zinc-300 cursor-pointer"
          onclick={() => editor.updateThumbnail({ offsetX: 0, offsetY: 0 })}
          title="Center title position"
        >
          Reset Pos
        </button>
        <button
          type="button"
          class="px-1.5 py-0.5 rounded bg-black/45 hover:bg-black/75 text-[10px] text-amber-100 cursor-pointer"
          onclick={() => (editor.previewingThumbnail = false)}
        >
          Exit
        </button>
      </div>
    {/if}
    {#if editor.storyboard}
        <div
          class="relative shadow-2xl shadow-black/80 ring-1 ring-white/12 rounded overflow-hidden bg-black flex items-center justify-center"
          style:aspect-ratio={`${editor.canvasSize.width} / ${editor.canvasSize.height}`}
          style:height={editor.storyboard.format === "9x16" ? "100%" : "auto"}
          style:width={editor.storyboard.format === "16x9" ? "100%" : "auto"}
          style:max-width="100%"
          style:max-height="100%"
        >
          <canvas
            bind:this={canvasEl}
            class="w-full h-full block {isDraggingCanvas ? 'cursor-grabbing' : 'cursor-grab'}"
            onpointerdown={handleCanvasPointerDown}
            onpointermove={handleCanvasPointerMove}
            onpointerup={handleCanvasPointerUp}
            onpointercancel={handleCanvasPointerUp}
            onwheel={handleCanvasWheel}
          ></canvas>

          {#if editor.previewingThumbnail && editor.showThumbnailGuides}
            <div class="absolute inset-0 z-10 pointer-events-none overflow-hidden">
              <!-- Title-safe inset -->
              <div
                class="absolute border border-dashed border-white/45"
                style:inset="5%"
                title="Title safe area"
              ></div>
              <!-- Center crosshair -->
              <div class="absolute left-1/2 top-0 bottom-0 w-px bg-white/15"></div>
              <div class="absolute top-1/2 left-0 right-0 h-px bg-white/15"></div>

              {#if editor.storyboard.format === "9x16"}
                <!-- Shorts / Reels / TikTok UI zones -->
                <div
                  class="absolute left-0 right-0 top-0 h-[7%] bg-sky-400/10 border-b border-sky-300/50"
                  title="Platform top bar (search / status)"
                ></div>
                <div
                  class="absolute left-0 right-0 bottom-0 h-[15%] bg-rose-400/10 border-t border-rose-300/50"
                  title="Caption & handle area"
                ></div>
                <div
                  class="absolute right-0 top-[24%] bottom-[26%] w-[15%] bg-emerald-400/10 border-l border-emerald-300/50"
                  title="Action rail (like / comment / share)"
                ></div>
                <span
                  class="absolute right-1.5 top-[26%] text-[7px] uppercase tracking-wider text-emerald-200/80"
                  >rail</span
                >
                <span
                  class="absolute left-1.5 bottom-[15.5%] text-[7px] uppercase tracking-wider text-rose-200/80"
                  >caption</span
                >
              {:else}
                <!-- YouTube player overlay zones -->
                <div
                  class="absolute left-0 right-0 bottom-0 h-[16%] bg-sky-400/10 border-t border-sky-300/50"
                  title="Title / progress overlay"
                ></div>
                <div
                  class="absolute right-0 top-0 bottom-0 w-[11%] bg-rose-400/10 border-l border-rose-300/50"
                  title="Recommended videos rail"
                ></div>
                <div
                  class="absolute left-0 top-0 bottom-0 w-[7%] bg-emerald-400/10 border-r border-emerald-300/50"
                  title="Player controls"
                ></div>
                <span
                  class="absolute left-1.5 bottom-[16.5%] text-[7px] uppercase tracking-wider text-sky-200/80"
                  >title bar</span
                >
              {/if}
            </div>
          {/if}
        </div>
    {:else}
      <div class="text-center text-zinc-500 text-sm">
        No episode loaded. Pick or create an episode from the top bar.
      </div>
    {/if}
  </div>

  <!-- Transport & Millisecond Stepper Bar -->
  <div class="flex items-center justify-between px-4 py-2 bg-[#12141a] border-t border-white/8 shrink-0">
    <!-- Left: Editable Millisecond Timecode -->
    <div class="flex items-center gap-2 min-w-[205px]">
      {#if editingTimecode}
        <input
          type="text"
          class="w-28 px-2 py-0.5 bg-zinc-900 border border-amber-400 rounded text-xs mono-num text-amber-300 outline-none"
          bind:value={timecodeInput}
          onblur={commitTimecode}
          onkeydown={(e) => {
            if (e.key === "Enter") commitTimecode();
            if (e.key === "Escape") editingTimecode = false;
          }}
        />
      {:else}
        <button
          class="px-2 py-0.5 rounded bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 text-amber-300 text-xs mono-num cursor-pointer"
          onclick={startEditTimecode}
          title="Click to jump to exact millisecond timecode (MM:SS.mmm or seconds)"
        >
          {formatTimecodeMs(editor.currentTime)}
        </button>
      {/if}
      <span class="text-zinc-500 text-xs mono-num">/ {formatTimecodeMs(editor.duration)}</span>
    </div>

    <!-- Center: Transport Controls + Precision MS Steppers -->
    <div class="flex items-center gap-1">
      <button
        class="p-1.5 rounded hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
        onclick={() => editor.jumpToScene(-1)}
        title="Previous scene (Up)"
      >
        <SkipBack class="w-4 h-4" />
      </button>
      <button
        class="px-1.5 py-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white text-[11px] mono-num cursor-pointer"
        onclick={() => editor.stepMs(-100)}
        title="Back 100ms"
      >
        -100ms
      </button>
      <button
        class="p-1.5 rounded hover:bg-white/10 text-zinc-300 hover:text-white cursor-pointer"
        onclick={() => editor.stepFrames(-1)}
        title="Previous frame (Left) · Hold Alt for -1ms"
      >
        <ChevronLeft class="w-4 h-4" />
      </button>

      <button
        class="mx-1 w-9 h-9 rounded-full bg-amber-400 hover:bg-amber-300 text-zinc-950 flex items-center justify-center shadow cursor-pointer transition"
        onclick={() => {
          if (!editor.isPlaying && editor.currentTime >= editor.duration - 0.02) {
            editor.seek(0);
          }
          editor.isPlaying = !editor.isPlaying;
        }}
        title="Play / Pause (Space)"
      >
        {#if editor.isPlaying}
          <Pause class="w-4 h-4 fill-current" />
        {:else}
          <Play class="w-4 h-4 fill-current ml-0.5" />
        {/if}
      </button>

      <button
        class="p-1.5 rounded hover:bg-white/10 text-zinc-300 hover:text-white cursor-pointer"
        onclick={() => editor.stepFrames(1)}
        title="Next frame (Right) · Hold Alt for +1ms"
      >
        <ChevronRight class="w-4 h-4" />
      </button>
      <button
        class="px-1.5 py-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white text-[11px] mono-num cursor-pointer"
        onclick={() => editor.stepMs(100)}
        title="Forward 100ms"
      >
        +100ms
      </button>
      <button
        class="p-1.5 rounded hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
        onclick={() => editor.jumpToScene(1)}
        title="Next scene (Down)"
      >
        <SkipForward class="w-4 h-4" />
      </button>
    </div>

    <!-- Right: Speed & Volume -->
    <div class="flex items-center gap-2 min-w-[205px] justify-end">
      <div class="flex items-center bg-zinc-900 rounded border border-white/8 p-0.5 text-[11px]">
        {#each [0.5, 1, 1.5, 2] as rate}
          <button
            class="px-1.5 py-0.5 rounded cursor-pointer mono-num {editor.playbackRate === rate
              ? 'bg-amber-500/25 text-amber-300'
              : 'text-zinc-400 hover:text-white'}"
            onclick={() => (editor.playbackRate = rate)}
          >
            {rate}x
          </button>
        {/each}
      </div>

      <button
        class="p-1.5 rounded hover:bg-white/10 text-zinc-300 cursor-pointer"
        onclick={() => (editor.muted = !editor.muted)}
        title="Mute / Unmute"
      >
        {#if editor.muted || editor.volume === 0}
          <VolumeX class="w-4 h-4 text-rose-400" />
        {:else}
          <Volume2 class="w-4 h-4" />
        {/if}
      </button>
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        bind:value={editor.volume}
        class="w-16 accent-amber-400 cursor-pointer"
      />
    </div>
  </div>
</div>
