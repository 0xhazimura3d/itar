<script lang="ts">
  import {
    ExternalLink,
    Film,
    FolderOpen,
    Image as ImageIcon,
    LayoutGrid,
    List,
    Monitor,
    Play,
    RefreshCw,
    Search,
    Smartphone,
    Trash2,
    X
  } from "lucide-svelte";
  import { api, joinPath, mediaUrl, parentFolderName, videoFrameUrl } from "../api";
  import { editor } from "../editor.svelte";
  import { handleTitlebarMouseDown, windowChrome } from "../windowChrome.svelte";
  import type { AssetFile, ProjectExportsGroup } from "../types";
  import Select, { type SelectOption } from "./ui/Select.svelte";
  import SystemBanners from "./ui/SystemBanners.svelte";
  import WindowControls from "./ui/WindowControls.svelte";

  interface Props {
    initialProjectId?: string;
    onBackToProjects?: () => void;
  }

  let { initialProjectId = "", onBackToProjects }: Props = $props();

  let groups = $state<ProjectExportsGroup[]>([]);
  let loading = $state(false);
  let search = $state("");
  let projectFilter = $state("");
  let kindFilter = $state<"all" | "video" | "image">("all");
  let viewMode = $state<"list" | "grid">("list");
  let deletingPath = $state<string | null>(null);

  $effect(() => {
    projectFilter = initialProjectId || "";
  });

  async function loadExports() {
    loading = true;
    try {
      groups = await api.listAllExports();
    } catch (e) {
      editor.errorMessage = `Failed loading exports: ${e}`;
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    void editor.workspace?.workspacePath;
    void loadExports();
  });

  // Keep synced when an export is deleted from inside the preview modal
  $effect(() => {
    if (!editor.exportPreviewModal.open) {
      void loadExports();
    }
  });

  let projectOptions = $derived<SelectOption[]>([
    { value: "", label: "All Projects" },
    ...groups.map((g) => ({
      value: g.episodeId,
      label: g.title || g.slug || g.episodeId,
      hint: `${g.exports.length}`
    }))
  ]);

  let filteredGroups = $derived.by(() => {
    const q = search.trim().toLowerCase();
    return groups
      .filter((g) => !projectFilter || g.episodeId === projectFilter)
      .map((g) => {
        const exports = g.exports.filter((file) => {
          if (kindFilter !== "all" && file.kind !== kindFilter) return false;
          if (!q) return true;
          return (
            file.name.toLowerCase().includes(q) ||
            g.episodeId.toLowerCase().includes(q) ||
            g.slug.toLowerCase().includes(q) ||
            g.title.toLowerCase().includes(q)
          );
        });
        return { ...g, exports };
      })
      .filter((g) => g.exports.length > 0);
  });

  let totalVisibleFiles = $derived(
    filteredGroups.reduce((sum, g) => sum + g.exports.length, 0)
  );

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
      return new Date(ms).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return "";
    }
  }

  function thumbUrl(file: AssetFile): string {
    if (!editor.workspace) return "";
    if (file.kind === "video") {
      return videoFrameUrl(editor.workspace.serverPort, file.path, 0.5, 420);
    }
    return mediaUrl(editor.workspace.serverPort, file.path);
  }

  async function deleteFile(episodeId: string, file: AssetFile) {
    if (deletingPath) return;
    const ok = window.confirm(`Permanently delete "${file.name}" from ${episodeId}?`);
    if (!ok) return;
    deletingPath = file.path;
    try {
      const deleted = await editor.deleteEpisodeExport(episodeId, file.path);
      if (deleted) await loadExports();
    } finally {
      deletingPath = null;
    }
  }
</script>

<div class="flex-1 min-h-0 flex flex-col overflow-hidden">
  <!-- Header (Integrated Titlebar) -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header
    class="h-12 pl-5 {windowChrome.isTauri ? 'pr-0' : 'pr-5'} border-b border-white/8 bg-[#11131a]/90 flex items-center justify-between gap-3 shrink-0"
    onmousedown={handleTitlebarMouseDown}
  >
    <div class="flex items-baseline gap-2.5 min-w-0">
      <h1 class="text-base font-semibold text-white tracking-tight truncate">Exported Videos &amp; Covers</h1>
      <span class="text-xs text-zinc-500 mono-num shrink-0">
        {totalVisibleFiles} {totalVisibleFiles === 1 ? "file" : "files"} · {filteredGroups.length} {filteredGroups.length === 1 ? "project" : "projects"}
      </span>
    </div>

    <div class="flex items-center gap-2 h-full shrink-0">
      <!-- Search -->
      <div class="relative">
        <Search class="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          placeholder="Search exports..."
          class="w-40 sm:w-48 bg-[#171a23] border border-white/10 rounded-lg pl-8 pr-7 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-400/80"
          bind:value={search}
        />
        {#if search}
          <button
            type="button"
            class="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
            onclick={() => (search = "")}
          >
            <X class="w-3.5 h-3.5" />
          </button>
        {/if}
      </div>

      <!-- Project Filter -->
      <Select
        value={projectFilter}
        options={projectOptions}
        onchange={(v) => (projectFilter = v)}
        size="xs"
        fullWidth={false}
        minMenuWidth={210}
        class="min-w-[140px] max-w-[200px]"
        title="Filter by project"
      />

      <!-- Kind Filter -->
      <div class="flex items-center bg-[#171a23] border border-white/10 rounded-lg p-0.5 text-[11px]">
        {#each ([
          { id: "all", label: "All" },
          { id: "video", label: "Videos" },
          { id: "image", label: "Images" }
        ] as const) as opt}
          <button
            type="button"
            class="px-2 py-0.5 rounded-md transition cursor-pointer {kindFilter === opt.id
              ? 'bg-white/12 text-amber-300 font-medium'
              : 'text-zinc-400 hover:text-zinc-200'}"
            onclick={() => (kindFilter = opt.id)}
          >
            {opt.label}
          </button>
        {/each}
      </div>

      <!-- View Mode Toggle (Compact List vs Compact Grid) -->
      <div class="flex items-center bg-[#171a23] border border-white/10 rounded-lg p-0.5">
        <button
          type="button"
          class="p-1 rounded-md transition cursor-pointer {viewMode === 'list'
            ? 'bg-white/12 text-amber-300'
            : 'text-zinc-500 hover:text-zinc-200'}"
          onclick={() => (viewMode = "list")}
          title="Compact list view"
        >
          <List class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          class="p-1 rounded-md transition cursor-pointer {viewMode === 'grid'
            ? 'bg-white/12 text-amber-300'
            : 'text-zinc-500 hover:text-zinc-200'}"
          onclick={() => (viewMode = "grid")}
          title="Compact grid view"
        >
          <LayoutGrid class="w-3.5 h-3.5" />
        </button>
      </div>

      <button
        type="button"
        class="p-1.5 rounded-lg bg-[#171a23] border border-white/10 text-zinc-400 hover:text-white cursor-pointer"
        onclick={loadExports}
        title="Refresh exported files"
      >
        <RefreshCw class="w-3.5 h-3.5 {loading ? 'animate-spin text-amber-300' : ''}" />
      </button>

      <WindowControls />
    </div>
  </header>

  <SystemBanners />

  <!-- Body -->
  <div class="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
    {#if loading && groups.length === 0}
      <div class="h-64 flex flex-col items-center justify-center text-zinc-400 gap-3">
        <div class="w-7 h-7 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin"></div>
        <p class="text-xs">Scanning project exports...</p>
      </div>
    {:else if filteredGroups.length === 0}
      <div class="h-72 flex flex-col items-center justify-center text-center space-y-3">
        <div class="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-zinc-500">
          <Film class="w-6 h-6" />
        </div>
        <p class="text-sm text-zinc-300 font-medium">
          {groups.length === 0 ? "No exported videos yet" : "No exports match your filter"}
        </p>
        <p class="text-xs text-zinc-500 max-w-sm">
          {groups.length === 0
            ? "Export an MP4 or thumbnail PNG from any project and it will appear here automatically."
            : "Try clearing the search or switching back to All Projects."}
        </p>
        {#if projectFilter || search || kindFilter !== "all"}
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs text-zinc-200 cursor-pointer"
            onclick={() => {
              projectFilter = "";
              search = "";
              kindFilter = "all";
            }}
          >
            Reset Filters
          </button>
        {:else if onBackToProjects}
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs cursor-pointer"
            onclick={onBackToProjects}
          >
            Browse Projects
          </button>
        {/if}
      </div>
    {:else}
      {#each filteredGroups as group (group.episodeId)}
        <section class="bg-[#12151e] border border-white/10 rounded-xl overflow-hidden">
          <!-- Compact Project Group Header -->
          <div class="px-3 py-1.5 bg-[#0f1119] border-b border-white/8 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="px-1.5 py-0.5 rounded bg-white/6 border border-white/10 text-[9.5px] mono-num text-amber-300 flex items-center gap-1 shrink-0">
                {#if group.format === "16x9"}
                  <Monitor class="w-2.5 h-2.5" />
                  <span>16:9</span>
                {:else}
                  <Smartphone class="w-2.5 h-2.5" />
                  <span>9:16</span>
                {/if}
              </span>
              <h2 class="text-xs font-semibold text-white truncate" dir="auto">
                {group.title || group.slug || group.episodeId}
              </h2>
              <span class="text-[10px] text-zinc-500 mono-num truncate hidden md:inline">
                {group.episodeId}
              </span>
              <span class="px-1.5 py-0.5 rounded-full bg-white/6 text-[10px] text-zinc-400 mono-num shrink-0">
                {group.exports.length}
              </span>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                class="px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/12 border border-white/10 text-[11px] text-zinc-300 flex items-center gap-1 cursor-pointer transition"
                onclick={() => {
                  if (editor.workspace) {
                    const p = joinPath(editor.workspace.workspacePath, "projects", group.episodeId, "07_exports");
                    void api.openFolder(p).catch((e) => (editor.errorMessage = String(e)));
                  }
                }}
                title="Open project 07_exports folder"
              >
                <FolderOpen class="w-3 h-3 text-amber-400" />
                <span>Folder</span>
              </button>

              <button
                type="button"
                class="px-2 py-0.5 rounded-md bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-[11px] text-amber-200 font-medium cursor-pointer transition"
                onclick={() => editor.openEpisode(group.episodeId)}
              >
                Open
              </button>
            </div>
          </div>

          {#if viewMode === "list"}
            <!-- Compact Single-Row List -->
            <div class="divide-y divide-white/6">
              {#each group.exports as file, idx (file.path)}
                {@const isVid = file.kind === "video"}
                <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
                <div
                  class="group px-3 py-1.5 hover:bg-white/[0.04] flex items-center gap-3 cursor-pointer transition"
                  onclick={() =>
                    editor.openExportPreview(
                      group.episodeId,
                      group.title || group.slug || group.episodeId,
                      group.exports,
                      idx
                    )}
                >
                  <!-- Mini Thumbnail -->
                  <div class="w-14 h-8 rounded bg-[#08090d] relative overflow-hidden border border-white/10 shrink-0">
                    <img
                      src={thumbUrl(file)}
                      alt={file.name}
                      loading="lazy"
                      class="w-full h-full object-cover"
                    />
                    <div class="absolute inset-0 bg-black/20 group-hover:bg-black/45 flex items-center justify-center transition">
                      <div class="w-5 h-5 rounded-full bg-amber-400/90 text-zinc-950 flex items-center justify-center opacity-75 group-hover:opacity-100">
                        {#if isVid}
                          <Play class="w-2.5 h-2.5 fill-current ml-0.5" />
                        {:else}
                          <ImageIcon class="w-2.5 h-2.5" />
                        {/if}
                      </div>
                    </div>
                  </div>

                  <!-- Type Pill -->
                  <span class="px-1.5 py-0.5 rounded bg-white/6 border border-white/8 text-[9px] font-semibold uppercase mono-num shrink-0 {isVid ? 'text-sky-300' : 'text-emerald-300'}">
                    {isVid ? "MP4" : "PNG"}
                  </span>

                  <!-- Name + Custom Folder Badge -->
                  <div class="flex-1 min-w-0 flex items-center gap-2">
                    <span class="text-xs font-medium text-zinc-100 truncate mono-num" title={file.path}>
                      {file.name}
                    </span>
                    {#if file.isExternal}
                      <span
                        class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/12 border border-amber-400/25 text-[9.5px] text-amber-300/90 shrink-0 max-w-[140px]"
                        title={`Saved to custom folder:\n${file.path}`}
                      >
                        <FolderOpen class="w-2.5 h-2.5 shrink-0" />
                        <span class="truncate">{parentFolderName(file.path)}</span>
                      </span>
                    {/if}
                  </div>

                  <!-- Size & Date -->
                  <span class="text-[11px] text-zinc-400 mono-num shrink-0 w-16 text-right">
                    {formatBytes(file.sizeBytes)}
                  </span>
                  <span class="text-[10.5px] text-zinc-500 mono-num shrink-0 w-28 text-right hidden sm:inline">
                    {formatDate(file.modifiedMs)}
                  </span>

                  <!-- Inline Row Actions -->
                  <div class="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      class="p-1 rounded hover:bg-white/12 text-zinc-400 hover:text-amber-300 cursor-pointer transition"
                      title="Reveal in folder"
                      onclick={(e) => {
                        e.stopPropagation();
                        void api.openFolder(file.path).catch((err) => (editor.errorMessage = String(err)));
                      }}
                    >
                      <FolderOpen class="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      class="p-1 rounded hover:bg-white/12 text-zinc-400 hover:text-white cursor-pointer transition"
                      title="Open in system player"
                      onclick={(e) => {
                        e.stopPropagation();
                        void api.openFileInOs(file.path).catch((err) => (editor.errorMessage = String(err)));
                      }}
                    >
                      <ExternalLink class="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      class="p-1 rounded hover:bg-rose-500/20 text-zinc-500 hover:text-rose-300 cursor-pointer transition"
                      title="Delete export file"
                      onclick={(e) => {
                        e.stopPropagation();
                        void deleteFile(group.episodeId, file);
                      }}
                    >
                      <Trash2 class="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              {/each}
            </div>
          {:else}
            <!-- Compact Dense Grid -->
            <div class="p-2.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2.5">
              {#each group.exports as file, idx (file.path)}
                {@const isVid = file.kind === "video"}
                <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
                <div
                  class="group rounded-lg bg-[#161a24] border border-white/10 hover:border-amber-400/60 overflow-hidden flex flex-col cursor-pointer transition"
                  onclick={() =>
                    editor.openExportPreview(
                      group.episodeId,
                      group.title || group.slug || group.episodeId,
                      group.exports,
                      idx
                    )}
                >
                  <div class="h-24 bg-[#08090d] relative overflow-hidden border-b border-white/8">
                    <img
                      src={thumbUrl(file)}
                      alt={file.name}
                      loading="lazy"
                      class="w-full h-full object-contain group-hover:scale-[1.03] transition-transform duration-200"
                    />
                    <div class="absolute inset-0 bg-black/25 group-hover:bg-black/45 transition flex items-center justify-center">
                      <div class="w-8 h-8 rounded-full bg-amber-400/90 text-zinc-950 flex items-center justify-center shadow opacity-80 group-hover:opacity-100 transition">
                        {#if isVid}
                          <Play class="w-3.5 h-3.5 fill-current ml-0.5" />
                        {:else}
                          <ImageIcon class="w-3.5 h-3.5" />
                        {/if}
                      </div>
                    </div>
                    <span class="absolute top-1.5 left-1.5 px-1 py-0.5 rounded bg-black/75 text-[8.5px] font-semibold uppercase mono-num {isVid ? 'text-sky-300' : 'text-emerald-300'}">
                      {isVid ? "MP4" : "PNG"}
                    </span>
                    <div class="absolute top-1.5 right-1.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition">
                      <button
                        type="button"
                        class="p-1 rounded bg-black/75 hover:bg-amber-400 hover:text-zinc-950 text-zinc-200 cursor-pointer"
                        title="Reveal in folder"
                        onclick={(e) => {
                          e.stopPropagation();
                          void api.openFolder(file.path).catch((err) => (editor.errorMessage = String(err)));
                        }}
                      >
                        <FolderOpen class="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        class="p-1 rounded bg-black/75 hover:bg-amber-400 hover:text-zinc-950 text-zinc-200 cursor-pointer"
                        title="Open in system player"
                        onclick={(e) => {
                          e.stopPropagation();
                          void api.openFileInOs(file.path).catch((err) => (editor.errorMessage = String(err)));
                        }}
                      >
                        <ExternalLink class="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        class="p-1 rounded bg-black/75 hover:bg-rose-500 text-zinc-200 hover:text-white cursor-pointer"
                        title="Delete export file"
                        onclick={(e) => {
                          e.stopPropagation();
                          void deleteFile(group.episodeId, file);
                        }}
                      >
                        <Trash2 class="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>

                  <div class="p-2 space-y-0.5">
                    <div class="text-[11px] font-medium text-zinc-100 truncate mono-num" title={file.path}>
                      {file.name}
                    </div>
                    <div class="flex items-center justify-between text-[9.5px] text-zinc-500 mono-num gap-1">
                      <span>{formatBytes(file.sizeBytes)}</span>
                      {#if file.isExternal}
                        <span class="text-amber-300/85 truncate" title={file.path}>
                          {parentFolderName(file.path)}
                        </span>
                      {:else}
                        <span class="truncate">{formatDate(file.modifiedMs)}</span>
                      {/if}
                    </div>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </section>
      {/each}
    {/if}
  </div>
</div>
