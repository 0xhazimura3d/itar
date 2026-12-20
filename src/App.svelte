<script lang="ts">
  import { onMount } from "svelte";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { AlertCircle, AlertTriangle, ArrowUpCircle, RefreshCw, X } from "lucide-svelte";
  import ExportModal from "./lib/components/ExportModal.svelte";
  import ExportPreviewModal from "./lib/components/ExportPreviewModal.svelte";
  import HomeScreen from "./lib/components/HomeScreen.svelte";
  import Inspector from "./lib/components/Inspector.svelte";
  import LeftSidebar from "./lib/components/LeftSidebar.svelte";
  import NewProjectModal from "./lib/components/NewProjectModal.svelte";
  import PreviewStage from "./lib/components/PreviewStage.svelte";
  import ProfileStudio from "./lib/components/ProfileStudio.svelte";
  import Timeline from "./lib/components/Timeline.svelte";
  import TopBar from "./lib/components/TopBar.svelte";
  import UpdateModal from "./lib/components/UpdateModal.svelte";
  import { api } from "./lib/api";
  import { editor } from "./lib/editor.svelte";

  let timelineHeight = $state(282);
  let resizingTimeline = $state(false);
  let resizeStartY = 0;
  let resizeOrigH = 282;
  let closeBypass = false;

  let missingFfmpeg = $derived(
    Boolean(
      editor.dependencies &&
        (!editor.dependencies.ffmpegAvailable || !editor.dependencies.ffprobeAvailable) &&
        !editor.dependencyBannerDismissed
    )
  );

  onMount(() => {
    editor.init();

    let unlistenClose: (() => void) | null = null;
    try {
      const win = getCurrentWindow();
      void win
        .onCloseRequested(async (event) => {
          if (closeBypass) return;

          if (editor.exportProgress.running) {
            event.preventDefault();
            const ok = window.confirm(
              "An MP4 export is currently in progress. Cancel the export and quit Itar?"
            );
            if (!ok) return;
            try {
              if (editor.exportProgress.jobId) {
                await api.cancelExport(editor.exportProgress.jobId);
              }
            } catch {
              // ignore cancel errors on shutdown
            }
            closeBypass = true;
            await win.close();
            return;
          }

          if (editor.dirty && editor.episode && editor.storyboard) {
            event.preventDefault();
            await editor.saveNow();
            closeBypass = true;
            await win.close();
          }
        })
        .then((fn) => {
          unlistenClose = fn;
        })
        .catch(() => {});
    } catch {
      // Non-Tauri browser preview
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        editor.newProjectModalOpen = true;
        return;
      }

      if (editor.activeView !== "editor" || editor.newProjectModalOpen || editor.updateModalOpen) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        editor.saveNow();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        if (isTyping) return;
        e.preventDefault();
        if (e.shiftKey) editor.redo();
        else editor.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        if (isTyping) return;
        e.preventDefault();
        editor.redo();
        return;
      }

      if (isTyping || editor.exportModalOpen) return;

      if (e.code === "Space") {
        e.preventDefault();
        if (!editor.isPlaying && editor.currentTime >= editor.duration - 0.02) {
          editor.seek(0);
        }
        editor.isPlaying = !editor.isPlaying;
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (e.altKey) editor.stepMs(-1);
        else if (e.shiftKey) editor.stepMs(-100);
        else editor.stepFrames(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (e.altKey) editor.stepMs(1);
        else if (e.shiftKey) editor.stepMs(100);
        else editor.stepFrames(1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        editor.jumpToScene(-1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        editor.jumpToScene(1);
      } else if (e.key.toLowerCase() === "a" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        editor.addSceneNext();
      } else if (e.key.toLowerCase() === "s" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        editor.splitSceneAt(editor.currentTime);
      } else if (e.key.toLowerCase() === "m" && !e.ctrlKey && !e.metaKey && !e.altKey && editor.selectedSceneId) {
        e.preventDefault();
        editor.mergeSceneWithNext(editor.selectedSceneId);
      } else if (e.key.toLowerCase() === "n" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        editor.snapEnabled = !editor.snapEnabled;
      } else if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        editor.setZoom(editor.pxPerSec * 1.35);
      } else if (e.key === "-") {
        e.preventDefault();
        editor.setZoom(editor.pxPerSec / 1.35);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (editor.selectedSceneId) {
          e.preventDefault();
          editor.deleteScene(editor.selectedSceneId);
        } else if (editor.selectedCaptionId) {
          e.preventDefault();
          editor.deleteCaption(editor.selectedCaptionId);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      unlistenClose?.();
    };
  });

  function startTimelineResize(e: PointerEvent) {
    resizingTimeline = true;
    resizeStartY = e.clientY;
    resizeOrigH = timelineHeight;
    window.addEventListener("pointermove", onResizeMove);
    window.addEventListener("pointerup", onResizeUp);
  }

  function onResizeMove(e: PointerEvent) {
    if (!resizingTimeline) return;
    const dy = resizeStartY - e.clientY;
    timelineHeight = Math.max(220, Math.min(520, resizeOrigH + dy));
  }

  function onResizeUp() {
    resizingTimeline = false;
    window.removeEventListener("pointermove", onResizeMove);
    window.removeEventListener("pointerup", onResizeUp);
  }
</script>

<div class="w-screen h-screen flex flex-col bg-[#0d0e11] text-zinc-100 overflow-hidden">
  {#if editor.hasPendingUpdate && !editor.updateBannerDismissed && editor.updateInfo}
    <div class="px-4 py-2 bg-[#171d2c] border-b border-amber-400/35 text-zinc-100 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40">
      <div class="flex items-center gap-2 min-w-0">
        <ArrowUpCircle class="w-4 h-4 text-amber-300 shrink-0" />
        <span class="truncate">
          <strong class="text-amber-200">Update available:</strong>
          Itar <span class="mono-num font-semibold text-white">v{editor.updateInfo.latestVersion}</span>
          <span class="text-zinc-400">(current v{editor.updateInfo.currentVersion})</span>
        </span>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <button
          type="button"
          class="px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-[11px] transition cursor-pointer"
          onclick={() => (editor.updateModalOpen = true)}
        >
          What’s New & Update
        </button>
        <button
          type="button"
          class="px-2 py-1 rounded-md bg-white/6 hover:bg-white/12 text-zinc-300 text-[11px] transition cursor-pointer"
          onclick={() => editor.skipCurrentUpdate()}
        >
          Skip
        </button>
        <button
          type="button"
          class="p-0.5 hover:bg-white/10 rounded text-zinc-400 hover:text-white cursor-pointer"
          onclick={() => (editor.updateBannerDismissed = true)}
          title="Remind me later"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  {/if}

  {#if missingFfmpeg}
    <div class="px-4 py-2 bg-amber-950/90 border-b border-amber-500/40 text-amber-100 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40">
      <div class="flex items-center gap-2 min-w-0">
        <AlertTriangle class="w-4 h-4 text-amber-400 shrink-0" />
        <span>
          <strong>FFmpeg / FFprobe not found.</strong>
          Video previews, waveforms, and MP4 export require FFmpeg. Install via
          <code class="px-1.5 py-0.5 rounded bg-black/40 text-amber-200 mono-num">sudo apt/dnf install ffmpeg</code>
          (Linux) or
          <code class="px-1.5 py-0.5 rounded bg-black/40 text-amber-200 mono-num">winget install Gyan.FFmpeg</code>
          (Windows), then click Re-check.
        </span>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <button
          class="px-2 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-amber-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
          onclick={() => editor.checkSystemDependencies()}
        >
          <RefreshCw class="w-3 h-3" />
          <span>Re-check</span>
        </button>
        <button
          class="p-0.5 hover:bg-white/10 rounded cursor-pointer text-amber-300"
          onclick={() => (editor.dependencyBannerDismissed = true)}
          title="Dismiss"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  {/if}

  {#if editor.errorMessage}
    <div class="px-4 py-1.5 bg-rose-950/90 border-b border-rose-500/40 text-rose-200 text-xs flex items-center justify-between shrink-0 z-40">
      <div class="flex items-center gap-2">
        <AlertCircle class="w-4 h-4 text-rose-400 shrink-0" />
        <span>{editor.errorMessage}</span>
      </div>
      <button
        class="p-0.5 hover:bg-white/10 rounded cursor-pointer"
        onclick={() => (editor.errorMessage = null)}
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>
  {/if}

  {#if editor.activeView === "home"}
    <HomeScreen />
  {:else if editor.activeView === "profiles"}
    <ProfileStudio />
  {:else}
    <TopBar />

    <!-- Upper Studio Workspace: Left Bin | Center Preview | Right Inspector -->
    <div class="flex-1 min-h-0 flex overflow-hidden">
      <LeftSidebar />
      <main class="flex-1 min-w-0 h-full overflow-hidden">
        <PreviewStage />
      </main>
      <Inspector />
    </div>

    <!-- Resizable Horizontal Splitter -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="h-1.5 bg-[#0a0b0e] hover:bg-amber-400/50 cursor-ns-resize transition-colors shrink-0 border-t border-white/8"
      onpointerdown={startTimelineResize}
      title="Drag to resize timeline height"
    ></div>

    <!-- Bottom Multi-Track Millisecond Timeline -->
    <div class="shrink-0 overflow-hidden" style:height={`${timelineHeight}px`}>
      <Timeline />
    </div>

    <!-- Studio Status Footer -->
    <footer class="h-6 px-3 bg-[#0a0c10] border-t border-white/8 flex items-center justify-between text-[11px] text-zinc-500 shrink-0 select-none">
      <div class="flex items-center gap-3 truncate">
        <span class="text-zinc-300">{editor.statusMessage}</span>
        {#if editor.loading}
          <span class="text-amber-400">Loading...</span>
        {/if}
      </div>
      <div class="hidden md:flex items-center gap-3 text-[10px] mono-num">
        <span>Space: Play</span>
        <span>←/→: Frame (Alt: 1ms)</span>
        <span>A: Add Scene</span>
        <span>S: Split</span>
        <span>M: Merge</span>
        <span>N: Snap</span>
        <span>Ctrl+S: Save</span>
      </div>
    </footer>

    <ExportModal />
  {/if}

  <NewProjectModal />
  <UpdateModal />
  <ExportPreviewModal />
</div>
