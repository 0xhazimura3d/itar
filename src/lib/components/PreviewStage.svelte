<script lang="ts">
  import { onDestroy, onMount, untrack } from "svelte";
  import {
    Camera,
    ChevronLeft,
    ChevronRight,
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
  import { MediaCache } from "../renderer/mediaCache";
  import { formatTimecodeMs, parseTimecodeMs, roundMs } from "../srt";

  let canvasEl: HTMLCanvasElement | undefined = $state();
  let stageWrapEl: HTMLDivElement | undefined = $state();
  let voAudioEl: HTMLAudioElement | undefined = $state();
  let bgmAudioEl: HTMLAudioElement | undefined = $state();

  let dragMode = $state<"media" | "caption">("media");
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

  const mediaCache = new MediaCache(() => {
    needsRedraw = true;
  });

  function getMediaDurationMap(): Record<string, number> {
    const map: Record<string, number> = {};
    for (const [k, p] of Object.entries(editor.mediaProbes)) {
      if (p?.duration > 0) map[k] = p.duration;
    }
    return map;
  }

  function buildRenderData(overrideVideoImage?: HTMLImageElement | null): RenderContextData | null {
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
      isExport: false,
      overrideVideoImage: overrideVideoImage ?? null
    };
  }

  // Ensure any active video scene (including newly assigned or edited ones) has its cached JPEG filmstrip ready
  $effect(() => {
    void editor.currentTime;
    void JSON.stringify(editor.storyboard?.scenes);
    const data = buildRenderData();
    if (!data) return;
    const v = getVideoUnderlayState(data, editor.currentTime);
    if (v?.mediaFile) {
      void editor.ensureVideoPreview(v.mediaFile);
    }
  });

  function drawNow() {
    if (!canvasEl) return;
    const data = buildRenderData();
    if (!data) return;
    if (canvasEl.width !== data.width || canvasEl.height !== data.height) {
      canvasEl.width = data.width;
      canvasEl.height = data.height;
    }
    const ctx = canvasEl.getContext("2d");
    if (!ctx) return;
    renderFrame(ctx, data, editor.currentTime, mediaCache);
  }

  // Trigger redraw whenever reactive editor state changes
  $effect(() => {
    // Explicitly subscribe to all visual state dependencies
    void editor.currentTime;
    void editor.storyboard?.format;
    void editor.storyboard?.profileId;
    void editor.storyboard?.settings.showSafeZones;
    void editor.storyboard?.settings.enableCaptions;
    void editor.storyboard?.meta?.seriesTitle;
    void editor.storyboard?.meta?.brandTitle;
    void editor.storyboard?.meta?.brandSubtitle;
    void JSON.stringify(editor.storyboard?.scenes);
    void JSON.stringify(editor.storyboard?.captions);
    void JSON.stringify(editor.activeProfile);
    void editor.selectedSceneId;
    void editor.selectedCaptionId;
    void editor.fontsLoadedVersion;
    void editor.showCoverFrame0;
    void editor.videoPreviews;
    void editor.preparingVideos;
    needsRedraw = true;
    drawNow();
  });

  // Sync audio elements (VO + BGM) with play/pause & seek
  $effect(() => {
    const voUrl = editor.fileUrl(editor.episode?.activeAudioPath);
    if (voAudioEl && voAudioEl.dataset.src !== voUrl) {
      voAudioEl.dataset.src = voUrl;
      voAudioEl.src = voUrl;
      if (voUrl) voAudioEl.load();
    }
  });

  $effect(() => {
    const bgmEnabled = Boolean(editor.storyboard?.settings.enableBgm);
    const bgmFile = editor.storyboard?.settings.bgmFile;
    const bgmUrl = bgmEnabled && bgmFile ? editor.fileUrl(editor.resolveBgmPath(bgmFile)) : "";
    if (bgmAudioEl && bgmAudioEl.dataset.src !== bgmUrl) {
      bgmAudioEl.dataset.src = bgmUrl;
      bgmAudioEl.src = bgmUrl;
      if (bgmUrl) bgmAudioEl.load();
    }
  });

  $effect(() => {
    const vol = editor.muted ? 0 : editor.volume;
    if (voAudioEl) {
      voAudioEl.volume = Math.max(0, Math.min(1, vol));
      voAudioEl.playbackRate = editor.playbackRate;
    }
    if (bgmAudioEl) {
      const bgmVol = (editor.storyboard?.settings.bgmVolume ?? 0.2) * vol;
      bgmAudioEl.volume = Math.max(0, Math.min(1, bgmVol));
      bgmAudioEl.playbackRate = editor.playbackRate;
    }
  });

  // Sync explicit user seeks (jumpToScene, timeline scrub, SRT click, +/-ms) to audio elements immediately
  $effect(() => {
    void editor.seekVersion;
    const t = untrack(() => editor.currentTime);
    if (voAudioEl && voAudioEl.src && voAudioEl.readyState >= 1) {
      const target = Math.min(t, Math.max(0, (voAudioEl.duration || editor.duration) - 0.01));
      if (Math.abs(voAudioEl.currentTime - target) > 0.01) {
        voAudioEl.currentTime = target;
      }
    }
    if (bgmAudioEl && bgmAudioEl.src && bgmAudioEl.readyState >= 1 && bgmAudioEl.duration > 0) {
      const targetBgm = t % bgmAudioEl.duration;
      if (Math.abs(bgmAudioEl.currentTime - targetBgm) > 0.05) {
        bgmAudioEl.currentTime = targetBgm;
      }
    }
  });

  $effect(() => {
    if (editor.isPlaying) {
      if (voAudioEl && voAudioEl.src) {
        const target = Math.min(editor.currentTime, Math.max(0, (voAudioEl.duration || editor.duration) - 0.01));
        if (Math.abs(voAudioEl.currentTime - target) > 0.02) {
          voAudioEl.currentTime = target;
        }
        voAudioEl.play().catch(() => {});
      }
      if (bgmAudioEl && bgmAudioEl.src && editor.storyboard?.settings.enableBgm) {
        if (bgmAudioEl.duration > 0) {
          bgmAudioEl.currentTime = editor.currentTime % bgmAudioEl.duration;
        }
        bgmAudioEl.play().catch(() => {});
      }
    } else {
      voAudioEl?.pause();
      bgmAudioEl?.pause();
      mediaCache.pauseAllVideos();
    }
  });

  function tick(now: number) {
    if (editor.isPlaying) {
      const dt = lastWallTime > 0 ? Math.min(0.1, (now - lastWallTime) / 1000) : 0;
      lastWallTime = now;

      // Prefer voiceover audio clock when actively playing for rock-solid A/V sync
      if (voAudioEl && voAudioEl.src && !voAudioEl.paused && !voAudioEl.ended && editor.currentTime < (voAudioEl.duration || 0)) {
        editor.currentTime = roundMs(voAudioEl.currentTime);
      } else {
        const next = editor.currentTime + dt * editor.playbackRate;
        if (next >= editor.duration) {
          editor.currentTime = editor.duration;
          editor.isPlaying = false;
        } else {
          editor.currentTime = roundMs(next);
        }
      }
      drawNow();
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
      editor.statusMessage = `Saved frame snapshot -> ${outPath}`;
    } catch (e) {
      editor.errorMessage = `Snapshot failed: ${e}`;
    }
  }
</script>

<div class="flex flex-col h-full bg-[#0b0c0f] select-none overflow-hidden">
  <!-- Hidden synced audio engines -->
  <audio bind:this={voAudioEl} crossorigin="anonymous" preload="auto"></audio>
  <audio bind:this={bgmAudioEl} crossorigin="anonymous" preload="auto" loop></audio>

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
      <label class="flex items-center gap-1.5 text-zinc-400 cursor-pointer hover:text-zinc-200">
        <input
          type="checkbox"
          class="accent-amber-400"
          bind:checked={editor.showCoverFrame0}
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
