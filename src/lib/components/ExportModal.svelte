<script lang="ts">
  import { open } from "@tauri-apps/plugin-dialog";
  import { CheckCircle2, Download, FolderOpen, Loader2, RotateCcw, X, XCircle } from "lucide-svelte";
  import { api, joinPath, postExportFrame, videoFrameUrl } from "../api";
  import { editor } from "../editor.svelte";
  import {
    getTransitionMediaAtTime,
    renderFrame,
    type RenderContextData
  } from "../renderer/canvasRenderer";
  import { isVideoFilename, MediaCache } from "../renderer/mediaCache";
  import { resolveThumbnailConfig, shouldRenderThumbnail } from "../renderer/thumbnailRenderer";

  const LAST_EXPORT_DIR_KEY = "itar:last-export-dir-v1";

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

  let quality = $state<"draft" | "looks" | "delivery">("looks");
  let customFilename = $state("");
  let customOutputDir = $state(loadSavedExportDir());
  let cancelRequested = $state(false);
  let lastSizeMb = $state<number | null>(null);
  let wasOpen = false;

  let defaultExportDir = $derived(
    editor.episode ? joinPath(editor.episode.episodeDir, "07_exports") : ""
  );
  let effectiveOutputDir = $derived(customOutputDir.trim() || defaultExportDir);

  $effect(() => {
    if (editor.exportModalOpen && !wasOpen && editor.storyboard && !editor.exportProgress.running) {
      customFilename = `${editor.storyboard.slug}_${editor.storyboard.format}_${quality}.mp4`;
      lastSizeMb = null;
      editor.exportProgress = {
        running: false,
        jobId: "",
        currentFrame: 0,
        totalFrames: Math.ceil(editor.duration * editor.canvasSize.fps),
        fps: 0,
        etaSec: 0
      };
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

  async function startRender() {
    if (!editor.storyboard || !editor.episode || !editor.workspace) return;
    await editor.saveNow();

    editor.isPlaying = false;
    cancelRequested = false;
    lastSizeMb = null;

    const sb = editor.storyboard;
    const prof = editor.activeProfile;
    const baseSize = editor.canvasSize;
    const scaleRatio = quality === "draft" ? 0.5 : 1;
    // Ensure even dimensions for yuv420p H.264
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

    const bgmPath =
      sb.settings.enableBgm && sb.settings.bgmFile
        ? editor.resolveBgmPath(sb.settings.bgmFile)
        : null;

    let jobId = "";
    const exportCache = new MediaCache();

    try {
      jobId = await api.startExport({
        outputPath,
        width: outW,
        height: outH,
        fps,
        durationSec,
        quality,
        voPath: editor.episode.activeAudioPath || null,
        bgmPath,
        bgmVolume: sb.settings.bgmVolume ?? 0.2,
        sfxCues
      });

      editor.exportProgress = {
        running: true,
        jobId,
        currentFrame: 0,
        totalFrames,
        fps: 0,
        etaSec: 0
      };

      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Failed creating 2D export canvas context");

      // Preload brand textures if any
      if (prof.background?.texture) {
        await exportCache.ensureImageLoaded(editor.fileUrl(editor.resolveTexturePath(prof.background.texture)));
      }
      if (prof.background?.cleanTexture) {
        await exportCache.ensureImageLoaded(editor.fileUrl(editor.resolveTexturePath(prof.background.cleanTexture)));
      }
      if (prof.logo?.mode === "custom-image" && prof.logo.file) {
        await exportCache.ensureImageLoaded(editor.fileUrl(editor.resolveLogoPath(prof.logo.file)));
      }

      const mediaDurations: Record<string, number> = {};
      for (const [k, p] of Object.entries(editor.mediaProbes)) {
        if (p?.duration > 0) mediaDurations[k] = p.duration;
      }

      const renderData: RenderContextData = {
        storyboard: $state.snapshot(sb),
        profile: $state.snapshot(prof),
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
        showSafeZones: false, // always disabled on export!
        showSelectionGuides: false,
        showCoverFrame0: editor.showCoverFrame0,
        isExport: true
      };

      // Preload custom thumbnail media if Cover Frame 0 uses custom media
      let preloadedThumbImg: HTMLImageElement | null = null;
      if (shouldRenderThumbnail(renderData, 0)) {
        const thumbCfg = resolveThumbnailConfig(sb, prof, Boolean(editor.showCoverFrame0));
        if (thumbCfg.bgMode === "media" && thumbCfg.bgMediaFile) {
          const absThumb = editor.resolveVisualPath(thumbCfg.bgMediaFile);
          if (absThumb && isVideoFilename(thumbCfg.bgMediaFile)) {
            const vfUrl = videoFrameUrl(
              editor.workspace.serverPort,
              absThumb,
              thumbCfg.bgVideoTimeSec,
              outW
            );
            preloadedThumbImg = await exportCache.ensureImageLoaded(vfUrl);
          } else if (absThumb) {
            preloadedThumbImg = await exportCache.ensureImageLoaded(editor.fileUrl(absThumb));
          }
        }
      }

      const startedAt = performance.now();

      for (let f = 0; f < totalFrames; f++) {
        if (cancelRequested) {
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
        const perSceneFrames: Record<string, HTMLImageElement | null> = {};
        for (const m of activeMedias) {
          if (m.isVideo && m.absPath) {
            // Decode exact video frame via Rust/FFmpeg endpoint (supports transitions between two videos!)
            const vfUrl = videoFrameUrl(
              editor.workspace.serverPort,
              m.absPath,
              m.videoTimeSec,
              outW
            );
            perSceneFrames[m.sceneId] = await exportCache.ensureImageLoaded(vfUrl);
          } else {
            await exportCache.ensureImageLoaded(m.url);
          }
        }

        ctx.save();
        ctx.setTransform(scaleRatio, 0, 0, scaleRatio, 0, 0);
        renderData.overrideVideoImages = perSceneFrames;
        renderData.overrideVideoImage = null;
        renderData.overrideThumbnailImage = t < 0.04 ? preloadedThumbImg : null;
        renderFrame(ctx, renderData, t, exportCache);
        ctx.restore();

        const imgData = ctx.getImageData(0, 0, outW, outH);
        await postExportFrame(editor.workspace.serverPort, jobId, imgData.data.buffer);

        const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000);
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

        // Yield every 2 frames so UI stays responsive
        if (f % 2 === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      const result = await api.finishExport(jobId);
      lastSizeMb = Math.round((result.sizeBytes / (1024 * 1024)) * 100) / 100;
      editor.exportProgress = {
        ...editor.exportProgress,
        running: false,
        outputPath: result.outputPath
      };
      await editor.refreshEpisodeExports();
      editor.statusMessage = `Exported ${finalName} (${lastSizeMb} MB)`;
    } catch (e) {
      if (jobId) {
        await api.cancelExport(jobId).catch(() => {});
      }
      editor.exportProgress = {
        ...editor.exportProgress,
        running: false,
        error: String(e)
      };
    } finally {
      exportCache.clear();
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
    class="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget && !editor.exportProgress.running) {
        editor.exportModalOpen = false;
      }
    }}
  >
    <div class="w-full max-w-lg bg-[#161922] border border-white/15 rounded-xl shadow-2xl overflow-hidden">
      <div class="px-5 py-3.5 bg-[#11131a] border-b border-white/10 flex items-center justify-between">
        <div class="flex items-center gap-2">
          <Download class="w-4 h-4 text-amber-400" />
          <h2 class="text-sm font-bold text-white">Export MP4 (Hybrid Canvas + FFmpeg)</h2>
        </div>
        {#if !editor.exportProgress.running}
          <button
            class="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
            onclick={() => (editor.exportModalOpen = false)}
          >
            <X class="w-4 h-4" />
          </button>
        {/if}
      </div>

      <div class="p-5 space-y-4 text-xs">
        <!-- Quality Selector -->
        <div class="space-y-1.5">
          <span class="text-zinc-400 block">Render Quality Preset</span>
          <div class="grid grid-cols-3 gap-2">
            {#each [
              { id: "draft", title: "Draft (Fast)", desc: "50% res · ultrafast" },
              { id: "looks", title: "Looks (Balanced)", desc: "100% res · CRF 21" },
              { id: "delivery", title: "Delivery (Master)", desc: "100% res · CRF 17" }
            ] as q}
              <button
                disabled={editor.exportProgress.running}
                class="p-2.5 rounded-lg border text-left transition cursor-pointer disabled:opacity-50 {quality === q.id
                  ? 'bg-amber-400/15 border-amber-400 text-amber-100'
                  : 'bg-zinc-900 border-white/10 text-zinc-400 hover:border-white/25'}"
                onclick={() => selectQuality(q.id as "draft" | "looks" | "delivery")}
              >
                <div class="font-semibold text-xs">{q.title}</div>
                <div class="text-[10px] opacity-75 mt-0.5">{q.desc}</div>
              </button>
            {/each}
          </div>
        </div>

        <!-- Save Location & Output Filename -->
        <div class="space-y-3">
          <div class="space-y-1">
            <div class="flex items-center justify-between">
              <span class="text-zinc-400">Save Location</span>
              {#if customOutputDir}
                <button
                  type="button"
                  disabled={editor.exportProgress.running}
                  class="text-[11px] text-zinc-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  onclick={resetToProjectFolder}
                  title="Reset to project 07_exports/ folder"
                >
                  <RotateCcw class="w-3 h-3" />
                  <span>Use Project Folder</span>
                </button>
              {/if}
            </div>
            <div class="flex items-center gap-2">
              <div
                class="flex-1 min-w-0 bg-zinc-900 border border-white/15 rounded-md px-3 py-2 text-xs text-zinc-200 mono-num truncate"
                title={effectiveOutputDir}
              >
                {effectiveOutputDir || "Default project folder"}
              </div>
              <button
                type="button"
                disabled={editor.exportProgress.running}
                class="px-3 py-2 rounded-md bg-white/8 hover:bg-white/14 border border-white/12 text-zinc-100 text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer transition disabled:opacity-40"
                onclick={pickOutputFolder}
              >
                <FolderOpen class="w-3.5 h-3.5 text-amber-400" />
                <span>Browse...</span>
              </button>
            </div>
          </div>

          <div class="space-y-1">
            <label class="text-zinc-400 block" for="exp-name">Output Filename</label>
            <input
              id="exp-name"
              type="text"
              disabled={editor.exportProgress.running}
              class="w-full bg-zinc-900 border border-white/15 rounded-md px-3 py-2 text-xs text-white mono-num outline-none focus:border-amber-400 disabled:opacity-50"
              bind:value={customFilename}
            />
          </div>
        </div>

        <!-- Summary Specs -->
        <div class="grid grid-cols-3 gap-2 p-3 rounded-lg bg-black/30 border border-white/8 mono-num text-[11px]">
          <div>
            <div class="text-zinc-500 text-[10px]">Resolution</div>
            <div class="text-zinc-200">
              {quality === "draft"
                ? `${Math.round(editor.canvasSize.width / 2)}×${Math.round(editor.canvasSize.height / 2)}`
                : `${editor.canvasSize.width}×${editor.canvasSize.height}`}
            </div>
          </div>
          <div>
            <div class="text-zinc-500 text-[10px]">Duration</div>
            <div class="text-zinc-200">{editor.duration.toFixed(2)}s @ {editor.canvasSize.fps}fps</div>
          </div>
          <div>
            <div class="text-zinc-500 text-[10px]">Audio Mix</div>
            <div class="text-zinc-200">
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
          <div class="space-y-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30">
            <div class="flex items-center justify-between text-amber-200">
              <span class="flex items-center gap-1.5 font-medium">
                <Loader2 class="w-3.5 h-3.5 animate-spin" />
                Rendering frame {editor.exportProgress.currentFrame} / {editor.exportProgress.totalFrames}
              </span>
              <span class="mono-num">
                {pct}% · {editor.exportProgress.fps} fps · ETA {editor.exportProgress.etaSec}s
              </span>
            </div>
            <div class="w-full h-2 rounded-full bg-black/50 overflow-hidden">
              <div
                class="h-full bg-amber-400 transition-all duration-150"
                style:width={`${pct}%`}
              ></div>
            </div>
          </div>
        {:else if editor.exportProgress.outputPath}
          <div class="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 flex items-start justify-between gap-3">
            <div class="flex items-start gap-2 min-w-0">
              <CheckCircle2 class="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div class="min-w-0 space-y-0.5">
                <div class="font-semibold">Render Complete ({lastSizeMb ?? "?"} MB)</div>
                <div class="text-[11px] text-emerald-300/80 break-all mono-num">
                  {editor.exportProgress.outputPath}
                </div>
              </div>
            </div>
            <button
              type="button"
              class="px-2.5 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-100 text-[11px] font-medium flex items-center gap-1.5 shrink-0 cursor-pointer transition"
              onclick={() => {
                if (editor.exportProgress.outputPath) {
                  void api.openFolder(editor.exportProgress.outputPath).catch((e) => {
                    editor.errorMessage = String(e);
                  });
                }
              }}
            >
              <FolderOpen class="w-3.5 h-3.5" />
              <span>Open Folder</span>
            </button>
          </div>
        {:else if editor.exportProgress.error}
          <div class="p-3 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-200 flex items-start gap-2">
            <XCircle class="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div class="text-[11px] break-words">{editor.exportProgress.error}</div>
          </div>
        {/if}

        <!-- Footer Actions -->
        <div class="flex justify-end gap-2 pt-2">
          {#if editor.exportProgress.running}
            <button
              class="px-4 py-1.5 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-medium cursor-pointer"
              onclick={() => (cancelRequested = true)}
            >
              Cancel Render
            </button>
          {:else}
            <button
              class="px-3 py-1.5 rounded-md bg-white/5 hover:bg-white/10 text-zinc-300 cursor-pointer"
              onclick={() => (editor.exportModalOpen = false)}
            >
              Close
            </button>
            <button
              class="px-5 py-1.5 rounded-md bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold flex items-center gap-1.5 cursor-pointer shadow"
              onclick={startRender}
            >
              <Download class="w-3.5 h-3.5" />
              <span>Start Render</span>
            </button>
          {/if}
        </div>
      </div>
    </div>
  </div>
{/if}
