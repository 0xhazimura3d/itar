<script lang="ts">
  import { onMount } from "svelte";
  import { getCurrentWindow } from "@tauri-apps/api/window";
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
  import SystemBanners from "./lib/components/ui/SystemBanners.svelte";
  import WindowResizeHandles from "./lib/components/ui/WindowResizeHandles.svelte";
  import { api } from "./lib/api";
  import { editor } from "./lib/editor.svelte";
  import { initWindowChrome, windowChrome } from "./lib/windowChrome.svelte";

  let timelineHeight = $state(292);
  let resizingTimeline = $state(false);
  let resizeStartY = 0;
  let resizeOrigH = 292;
  let closeBypass = false;

  onMount(() => {
    editor.init();
    const cleanupWindowChrome = initWindowChrome();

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
      cleanupWindowChrome();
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

<div
  class="w-screen h-screen flex flex-col bg-[#0f0f10] text-[#ededed] overflow-hidden {windowChrome.isTauri && !windowChrome.isMaximized
    ? 'ring-1 ring-inset ring-[#ededed]/[0.1]'
    : ''}"
>
  <WindowResizeHandles />

  {#if editor.activeView === "home"}
    <HomeScreen />
  {:else if editor.activeView === "profiles"}
    <ProfileStudio />
  {:else}
    <TopBar />
    <SystemBanners />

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
      class="h-1 bg-[#0f0f10] hover:bg-[#f0be2e]/60 cursor-ns-resize transition-colors duration-150 shrink-0 border-t border-[#ededed]/[0.08]"
      onpointerdown={startTimelineResize}
      title="Drag to resize timeline height"
    ></div>

    <!-- Bottom Multi-Track Millisecond Timeline -->
    <div class="shrink-0 overflow-hidden" style:height={`${timelineHeight}px`}>
      <Timeline />
    </div>

    <!-- Studio Status Footer -->
    <footer class="h-7 px-3 bg-[#0f0f10] border-t border-[#ededed]/[0.08] flex items-center justify-between text-[11px] text-[#85858b] shrink-0 select-none">
      <div class="flex items-center gap-2 truncate">
        <span class="text-[#a1a1a6] truncate">{editor.statusMessage}</span>
        {#if editor.loading}
          <span class="text-[#f0be2e] shrink-0">Loading</span>
        {/if}
      </div>
      <div class="hidden lg:flex items-center gap-3 text-[11px] text-[#85858b]">
        <span class="flex items-center gap-1"><kbd class="kbd-cap">Space</kbd> Play</span>
        <span class="flex items-center gap-1"><kbd class="kbd-cap">←</kbd><kbd class="kbd-cap">→</kbd> Frame</span>
        <span class="flex items-center gap-1"><kbd class="kbd-cap">A</kbd> Scene</span>
        <span class="flex items-center gap-1"><kbd class="kbd-cap">S</kbd> Split</span>
        <span class="flex items-center gap-1"><kbd class="kbd-cap">M</kbd> Merge</span>
        <span class="flex items-center gap-1"><kbd class="kbd-cap">N</kbd> Snap</span>
        <span class="flex items-center gap-1"><kbd class="kbd-cap">Ctrl+S</kbd> Save</span>
      </div>
    </footer>

    <ExportModal />
  {/if}

  <NewProjectModal />
  <UpdateModal />
  <ExportPreviewModal />
</div>
