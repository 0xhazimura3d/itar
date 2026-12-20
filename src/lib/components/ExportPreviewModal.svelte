<script lang="ts">
  import {
    ChevronLeft,
    ChevronRight,
    ExternalLink,
    Film,
    FolderOpen,
    Image as ImageIcon,
    Trash2,
    X
  } from "lucide-svelte";
  import { api, mediaUrl, pathBasename } from "../api";
  import { editor } from "../editor.svelte";
  import type { MediaProbe } from "../types";

  let modal = $derived(editor.exportPreviewModal);
  let activeFile = $derived(modal.files[modal.index] ?? null);
  let mediaSrc = $derived(
    activeFile && editor.workspace ? mediaUrl(editor.workspace.serverPort, activeFile.path) : ""
  );

  let probe = $state<MediaProbe | null>(null);
  let confirmDelete = $state(false);
  let deleting = $state(false);

  $effect(() => {
    confirmDelete = false;
    probe = null;
    if (!modal.open || !activeFile) return;
    if (activeFile.kind === "video") {
      const targetPath = activeFile.path;
      void api
        .probeMedia(targetPath)
        .then((res) => {
          if (editor.exportPreviewModal.files[editor.exportPreviewModal.index]?.path === targetPath) {
            probe = res;
          }
        })
        .catch(() => {});
    }
  });

  function step(delta: -1 | 1) {
    if (modal.files.length <= 1) return;
    const nextIdx = (modal.index + delta + modal.files.length) % modal.files.length;
    editor.exportPreviewModal = { ...modal, index: nextIdx };
  }

  function formatBytes(bytes: number): string {
    if (!bytes || bytes <= 0) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
    const mb = kb / 1024;
    if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  }

  function formatDate(ms?: number): string {
    if (!ms) return "";
    try {
      return new Date(ms).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return "";
    }
  }

  function formatDuration(sec: number): string {
    if (!sec || sec <= 0) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  async function handleDelete() {
    if (!activeFile || deleting) return;
    deleting = true;
    try {
      const ok = await editor.deleteEpisodeExport(modal.episodeId, activeFile.path);
      if (ok) {
        const remaining = modal.files.filter((f) => f.path !== activeFile.path);
        if (remaining.length === 0) {
          editor.closeExportPreview();
        } else {
          editor.exportPreviewModal = {
            ...modal,
            files: remaining,
            index: Math.min(modal.index, remaining.length - 1)
          };
        }
      }
    } finally {
      deleting = false;
      confirmDelete = false;
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!modal.open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      editor.closeExportPreview();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      step(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      step(1);
    }
  }
</script>

<svelte:window onkeydown={onKeyDown} />

{#if modal.open && activeFile}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div
    class="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget) editor.closeExportPreview();
    }}
  >
    <div class="w-full max-w-4xl max-h-[92vh] bg-[#13161f] border border-white/14 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
      <!-- Header -->
      <div class="px-5 py-3 bg-[#0f1118] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-8 h-8 rounded-lg bg-amber-400/12 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
            {#if activeFile.kind === "video"}
              <Film class="w-4 h-4" />
            {:else}
              <ImageIcon class="w-4 h-4" />
            {/if}
          </div>
          <div class="min-w-0">
            <div class="text-xs font-semibold text-white truncate mono-num" title={activeFile.name}>
              {activeFile.name}
            </div>
            <div class="text-[11px] text-zinc-400 flex items-center gap-2 truncate">
              <span class="truncate" dir="auto">{modal.episodeTitle || modal.episodeId}</span>
              <span>·</span>
              <span class="mono-num">{formatBytes(activeFile.sizeBytes)}</span>
              {#if probe}
                <span>·</span>
                <span class="mono-num">
                  {probe.width}×{probe.height} · {formatDuration(probe.duration)}
                </span>
              {/if}
              {#if activeFile.modifiedMs}
                <span class="hidden sm:inline">· {formatDate(activeFile.modifiedMs)}</span>
              {/if}
            </div>
          </div>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          {#if modal.files.length > 1}
            <span class="text-[11px] text-zinc-500 mono-num mr-1">
              {modal.index + 1} / {modal.files.length}
            </span>
            <button
              type="button"
              class="p-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-zinc-200 cursor-pointer"
              onclick={() => step(-1)}
              title="Previous export (←)"
            >
              <ChevronLeft class="w-4 h-4" />
            </button>
            <button
              type="button"
              class="p-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-zinc-200 cursor-pointer"
              onclick={() => step(1)}
              title="Next export (→)"
            >
              <ChevronRight class="w-4 h-4" />
            </button>
          {/if}
          <button
            type="button"
            class="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer ml-1"
            onclick={() => editor.closeExportPreview()}
            title="Close (Esc)"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
      </div>

      <!-- Media Stage -->
      <div class="flex-1 min-h-0 bg-[#08090c] flex items-center justify-center p-4 overflow-hidden">
        {#if activeFile.kind === "video"}
          {#key activeFile.path}
            <!-- svelte-ignore a11y_media_has_caption -->
            <video
              src={mediaSrc}
              controls
              autoplay
              playsinline
              class="max-w-full max-h-[68vh] rounded-lg shadow-2xl bg-black outline-none"
            ></video>
          {/key}
        {:else}
          <img
            src={mediaSrc}
            alt={pathBasename(activeFile.name)}
            class="max-w-full max-h-[68vh] rounded-lg shadow-2xl object-contain"
          />
        {/if}
      </div>

      <!-- Footer Actions -->
      <div class="px-5 py-3 bg-[#0f1118] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold flex items-center gap-1.5 cursor-pointer transition"
            onclick={() =>
              api.openFileInOs(activeFile.path).catch((e) => (editor.errorMessage = String(e)))}
          >
            <ExternalLink class="w-3.5 h-3.5" />
            <span>Open in System Player</span>
          </button>

          <button
            type="button"
            class="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-zinc-200 flex items-center gap-1.5 cursor-pointer transition"
            onclick={() =>
              api.openFolder(activeFile.path).catch((e) => (editor.errorMessage = String(e)))}
          >
            <FolderOpen class="w-3.5 h-3.5 text-amber-400" />
            <span>Show in Folder</span>
          </button>
        </div>

        <div class="flex items-center gap-2">
          {#if confirmDelete}
            <span class="text-rose-300 text-[11px]">Delete this file permanently?</span>
            <button
              type="button"
              class="px-2.5 py-1 rounded-md bg-white/8 hover:bg-white/15 text-zinc-200 cursor-pointer"
              onclick={() => (confirmDelete = false)}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              class="px-3 py-1 rounded-md bg-rose-500 hover:bg-rose-400 text-white font-semibold cursor-pointer disabled:opacity-50"
              onclick={handleDelete}
            >
              {deleting ? "Deleting..." : "Confirm Delete"}
            </button>
          {:else}
            <button
              type="button"
              class="px-2.5 py-1.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/30 text-rose-300 flex items-center gap-1.5 cursor-pointer transition"
              onclick={() => (confirmDelete = true)}
            >
              <Trash2 class="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          {/if}
        </div>
      </div>
    </div>
  </div>
{/if}
