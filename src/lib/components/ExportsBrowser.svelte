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

<div class="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#141415]">
  <!-- Header (Integrated Titlebar) -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header
    class="h-12 pl-6 {windowChrome.isTauri ? 'pr-0' : 'pr-6'} border-b border-[#ededed]/[0.08] bg-[#141415] flex items-center justify-between gap-4 shrink-0"
    onmousedown={handleTitlebarMouseDown}
  >
    <div class="flex items-baseline gap-3 min-w-0">
      <h1 class="text-[15px] font-medium text-[#ededed] truncate">Exported videos &amp; covers</h1>
      <span class="text-xs text-[#85858b] mono-num shrink-0">
        {totalVisibleFiles} {totalVisibleFiles === 1 ? "file" : "files"} · {filteredGroups.length} {filteredGroups.length === 1 ? "project" : "projects"}
      </span>
    </div>

    <div class="flex items-center gap-2 h-full shrink-0">
      <!-- Search -->
      <div class="relative">
        <Search class="w-3.5 h-3.5 text-[#85858b] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.6} />
        <input
          type="text"
          placeholder="Search exports"
          class="w-40 sm:w-48 h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg pl-8 pr-7 text-xs text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[#f0be2e]/60 transition-colors duration-150"
          bind:value={search}
        />
        {#if search}
          <button
            type="button"
            class="absolute right-2 top-1/2 -translate-y-1/2 text-[#85858b] hover:text-[#ededed] cursor-pointer"
            onclick={() => (search = "")}
          >
            <X class="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
        {/if}
      </div>

      <!-- Project Filter -->
      <Select
        value={projectFilter}
        options={projectOptions}
        onchange={(v) => (projectFilter = v)}
        size="sm"
        fullWidth={false}
        minMenuWidth={210}
        class="min-w-[140px] max-w-[200px]"
        title="Filter by project"
      />

      <!-- Kind Filter -->
      <div class="h-8 flex items-center bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg p-1 gap-0.5 text-xs">
        {#each ([
          { id: "all", label: "All" },
          { id: "video", label: "Videos" },
          { id: "image", label: "Images" }
        ] as const) as opt}
          <button
            type="button"
            class="h-6 px-2 rounded transition-colors duration-150 cursor-pointer {kindFilter === opt.id
              ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'text-[#85858b] hover:text-[#ededed]'}"
            onclick={() => (kindFilter = opt.id)}
          >
            {opt.label}
          </button>
        {/each}
      </div>

      <!-- View Mode Toggle -->
      <div class="h-8 flex items-center bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg p-1 gap-0.5">
        <button
          type="button"
          class="w-6 h-6 rounded flex items-center justify-center transition-colors duration-150 cursor-pointer {viewMode === 'list'
            ? 'bg-[#232325] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
            : 'text-[#85858b] hover:text-[#ededed]'}"
          onclick={() => (viewMode = "list")}
          title="List view"
        >
          <List class="w-3.5 h-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          class="w-6 h-6 rounded flex items-center justify-center transition-colors duration-150 cursor-pointer {viewMode === 'grid'
            ? 'bg-[#232325] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
            : 'text-[#85858b] hover:text-[#ededed]'}"
          onclick={() => (viewMode = "grid")}
          title="Grid view"
        >
          <LayoutGrid class="w-3.5 h-3.5" strokeWidth={1.6} />
        </button>
      </div>

      <button
        type="button"
        class="w-8 h-8 flex items-center justify-center rounded-lg bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.1] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
        onclick={loadExports}
        title="Refresh exported files"
      >
        <RefreshCw class="w-3.5 h-3.5 {loading ? 'animate-spin text-[#f0be2e]' : ''}" strokeWidth={1.6} />
      </button>

      <WindowControls />
    </div>
  </header>

  <SystemBanners />

  <!-- Body -->
  <div class="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
    {#if loading && groups.length === 0}
      <div class="h-64 flex flex-col items-center justify-center text-[#a1a1a6] gap-3">
        <div class="w-6 h-6 rounded-full border-2 border-[#ededed]/15 border-t-[#f0be2e] animate-spin"></div>
        <p class="text-xs">Scanning project exports</p>
      </div>
    {:else if filteredGroups.length === 0}
      <div class="h-72 flex flex-col items-center justify-center text-center space-y-3">
        <div class="w-12 h-12 rounded-xl bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-center text-[#85858b]">
          <Film class="w-5 h-5" strokeWidth={1.6} />
        </div>
        <p class="text-sm text-[#ededed] font-medium">
          {groups.length === 0 ? "No exported videos yet" : "No exports match your filter"}
        </p>
        <p class="text-xs text-[#85858b] max-w-sm">
          {groups.length === 0
            ? "Export an MP4 or cover PNG from any project and it will appear here automatically."
            : "Try clearing the search or switching back to all projects."}
        </p>
        {#if projectFilter || search || kindFilter !== "all"}
          <button
            type="button"
            class="h-8 px-3 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.08] text-xs text-[#ededed] transition-colors duration-150 cursor-pointer"
            onclick={() => {
              projectFilter = "";
              search = "";
              kindFilter = "all";
            }}
          >
            Reset filters
          </button>
        {:else if onBackToProjects}
          <button
            type="button"
            class="h-8 px-3.5 rounded-lg bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-semibold text-xs transition-colors duration-150 cursor-pointer"
            onclick={onBackToProjects}
          >
            Browse projects
          </button>
        {/if}
      </div>
    {:else}
      <div class="space-y-4 max-w-[1520px]">
      {#each filteredGroups as group (group.episodeId)}
        <section class="bg-[#19191b] border border-[#ededed]/[0.08] rounded-xl overflow-hidden">
          <!-- Project Group Header -->
          <div class="px-4 h-10 bg-[#141415] border-b border-[#ededed]/[0.08] flex items-center justify-between gap-3">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="px-1.5 py-0.5 rounded bg-[#19191b] border border-[#ededed]/[0.08] text-[11px] mono-num text-[#a1a1a6] flex items-center gap-1 shrink-0">
                {#if group.format === "16x9"}
                  <Monitor class="w-3 h-3 text-[#85858b]" strokeWidth={1.6} />
                  <span>16:9</span>
                {:else}
                  <Smartphone class="w-3 h-3 text-[#85858b]" strokeWidth={1.6} />
                  <span>9:16</span>
                {/if}
              </span>
              <h2 class="text-[13px] font-medium text-[#ededed] truncate" dir="auto">
                {group.title || group.slug || group.episodeId}
              </h2>
              <span class="text-[11px] text-[#85858b] mono-num truncate hidden md:inline">
                {group.episodeId}
              </span>
              <span class="text-[11px] text-[#85858b] mono-num shrink-0">
                · {group.exports.length}
              </span>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <button
                type="button"
                class="h-7 px-2.5 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#a1a1a6] hover:text-[#ededed] flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                onclick={() => {
                  if (editor.workspace) {
                    const p = joinPath(editor.workspace.workspacePath, "projects", group.episodeId, "07_exports");
                    void api.openFolder(p).catch((e) => (editor.errorMessage = String(e)));
                  }
                }}
                title="Open project exports folder"
              >
                <FolderOpen class="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.6} />
                <span>Folder</span>
              </button>

              <button
                type="button"
                class="h-7 px-2.5 rounded-md bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.1] text-xs text-[#ededed] font-medium cursor-pointer transition-colors duration-150"
                onclick={() => editor.openEpisode(group.episodeId)}
              >
                Open
              </button>
            </div>
          </div>

          {#if viewMode === "list"}
            <!-- Compact Single-Row List -->
            <div class="divide-y divide-[#ededed]/[0.06]">
              {#each group.exports as file, idx (file.path)}
                {@const isVid = file.kind === "video"}
                <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
                <div
                  class="group px-4 py-2 hover:bg-[#232325]/60 flex items-center gap-3 cursor-pointer transition-colors duration-150"
                  onclick={() =>
                    editor.openExportPreview(
                      group.episodeId,
                      group.title || group.slug || group.episodeId,
                      group.exports,
                      idx
                    )}
                >
                  <!-- Mini Thumbnail -->
                  <div class="w-14 h-8 rounded bg-[#0f0f10] relative overflow-hidden border border-[#ededed]/[0.08] shrink-0">
                    <img
                      src={thumbUrl(file)}
                      alt={file.name}
                      loading="lazy"
                      class="w-full h-full object-cover"
                    />
                    <div class="absolute inset-0 bg-black/25 group-hover:bg-black/45 flex items-center justify-center transition-colors duration-150">
                      <div class="w-5 h-5 rounded-full bg-[#ededed]/90 text-[#0f0f10] flex items-center justify-center opacity-80 group-hover:opacity-100">
                        {#if isVid}
                          <Play class="w-2.5 h-2.5 fill-current ml-0.5" />
                        {:else}
                          <ImageIcon class="w-2.5 h-2.5" strokeWidth={1.8} />
                        {/if}
                      </div>
                    </div>
                  </div>

                  <!-- Type Label -->
                  <span class="w-9 text-center py-0.5 rounded bg-[#141415] border border-[#ededed]/[0.08] text-[11px] mono-num text-[#a1a1a6] shrink-0">
                    {isVid ? "MP4" : "PNG"}
                  </span>

                  <!-- Name + Custom Folder Badge -->
                  <div class="flex-1 min-w-0 flex items-center gap-2">
                    <span class="text-xs font-medium text-[#ededed] truncate mono-num" title={file.path}>
                      {file.name}
                    </span>
                    {#if file.isExternal}
                      <span
                        class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#232325] border border-[#ededed]/[0.08] text-[11px] text-[#a1a1a6] shrink-0 max-w-[140px]"
                        title={`Saved to custom folder:\n${file.path}`}
                      >
                        <FolderOpen class="w-3 h-3 text-[#85858b] shrink-0" strokeWidth={1.6} />
                        <span class="truncate">{parentFolderName(file.path)}</span>
                      </span>
                    {/if}
                  </div>

                  <!-- Size & Date -->
                  <span class="text-xs text-[#a1a1a6] mono-num shrink-0 w-18 text-right">
                    {formatBytes(file.sizeBytes)}
                  </span>
                  <span class="text-[11px] text-[#85858b] mono-num shrink-0 w-28 text-right hidden sm:inline">
                    {formatDate(file.modifiedMs)}
                  </span>

                  <!-- Inline Row Actions -->
                  <div class="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#232325] text-[#85858b] hover:text-[#ededed] cursor-pointer transition-colors duration-150"
                      title="Reveal in folder"
                      onclick={(e) => {
                        e.stopPropagation();
                        void api.openFolder(file.path).catch((err) => (editor.errorMessage = String(err)));
                      }}
                    >
                      <FolderOpen class="w-3.5 h-3.5" strokeWidth={1.6} />
                    </button>
                    <button
                      type="button"
                      class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#232325] text-[#85858b] hover:text-[#ededed] cursor-pointer transition-colors duration-150"
                      title="Open in system player"
                      onclick={(e) => {
                        e.stopPropagation();
                        void api.openFileInOs(file.path).catch((err) => (editor.errorMessage = String(err)));
                      }}
                    >
                      <ExternalLink class="w-3.5 h-3.5" strokeWidth={1.6} />
                    </button>
                    <button
                      type="button"
                      class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#e5484d]/15 text-[#85858b] hover:text-[#e5484d] cursor-pointer transition-colors duration-150"
                      title="Delete export file"
                      onclick={(e) => {
                        e.stopPropagation();
                        void deleteFile(group.episodeId, file);
                      }}
                    >
                      <Trash2 class="w-3.5 h-3.5" strokeWidth={1.6} />
                    </button>
                  </div>
                </div>
              {/each}
            </div>
          {:else}
            <!-- Compact Grid -->
            <div class="p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
              {#each group.exports as file, idx (file.path)}
                {@const isVid = file.kind === "video"}
                <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
                <div
                  class="group rounded-lg bg-[#141415] border border-[#ededed]/[0.08] hover:border-[#ededed]/[0.2] overflow-hidden flex flex-col cursor-pointer transition-colors duration-150"
                  onclick={() =>
                    editor.openExportPreview(
                      group.episodeId,
                      group.title || group.slug || group.episodeId,
                      group.exports,
                      idx
                    )}
                >
                  <div class="h-28 bg-[#0f0f10] relative overflow-hidden border-b border-[#ededed]/[0.08]">
                    <img
                      src={thumbUrl(file)}
                      alt={file.name}
                      loading="lazy"
                      class="w-full h-full object-contain"
                    />
                    <div class="absolute inset-0 bg-black/20 group-hover:bg-black/40 transition-colors duration-150 flex items-center justify-center">
                      <div class="w-8 h-8 rounded-full bg-[#ededed]/90 text-[#0f0f10] flex items-center justify-center opacity-80 group-hover:opacity-100 transition-opacity duration-150">
                        {#if isVid}
                          <Play class="w-3.5 h-3.5 fill-current ml-0.5" />
                        {:else}
                          <ImageIcon class="w-3.5 h-3.5" strokeWidth={1.8} />
                        {/if}
                      </div>
                    </div>
                    <span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0f0f10]/85 border border-[#ededed]/[0.08] text-[11px] mono-num text-[#ededed]">
                      {isVid ? "MP4" : "PNG"}
                    </span>
                    <div class="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                      <button
                        type="button"
                        class="w-6 h-6 rounded bg-[#0f0f10]/85 hover:bg-[#232325] text-[#ededed] flex items-center justify-center cursor-pointer"
                        title="Reveal in folder"
                        onclick={(e) => {
                          e.stopPropagation();
                          void api.openFolder(file.path).catch((err) => (editor.errorMessage = String(err)));
                        }}
                      >
                        <FolderOpen class="w-3 h-3" strokeWidth={1.6} />
                      </button>
                      <button
                        type="button"
                        class="w-6 h-6 rounded bg-[#0f0f10]/85 hover:bg-[#232325] text-[#ededed] flex items-center justify-center cursor-pointer"
                        title="Open in system player"
                        onclick={(e) => {
                          e.stopPropagation();
                          void api.openFileInOs(file.path).catch((err) => (editor.errorMessage = String(err)));
                        }}
                      >
                        <ExternalLink class="w-3 h-3" strokeWidth={1.6} />
                      </button>
                      <button
                        type="button"
                        class="w-6 h-6 rounded bg-[#0f0f10]/85 hover:bg-[#e5484d] text-[#ededed] flex items-center justify-center cursor-pointer"
                        title="Delete export file"
                        onclick={(e) => {
                          e.stopPropagation();
                          void deleteFile(group.episodeId, file);
                        }}
                      >
                        <Trash2 class="w-3 h-3" strokeWidth={1.6} />
                      </button>
                    </div>
                  </div>

                  <div class="p-2.5 space-y-1">
                    <div class="text-xs font-medium text-[#ededed] truncate mono-num" title={file.path}>
                      {file.name}
                    </div>
                    <div class="flex items-center justify-between text-[11px] text-[#85858b] mono-num gap-1">
                      <span>{formatBytes(file.sizeBytes)}</span>
                      {#if file.isExternal}
                        <span class="text-[#a1a1a6] truncate" title={file.path}>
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
      </div>
    {/if}
  </div>
</div>
