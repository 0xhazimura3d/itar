<script lang="ts">
  import { open } from "@tauri-apps/plugin-dialog";
  import {
    ArrowRight,
    ArrowUpCircle,
    Clock,
    Copy,
    FileAudio,
    FileText,
    Film,
    FolderOpen,
    Home,
    LayoutGrid,
    List,
    Monitor,
    Palette,
    Play,
    Plus,
    RefreshCw,
    Search,
    Smartphone,
    Trash2,
    X
  } from "lucide-svelte";
  import { mediaUrl, pathBasename, videoFrameUrl } from "../api";
  import { editor } from "../editor.svelte";
  import { handleTitlebarMouseDown, windowChrome } from "../windowChrome.svelte";
  import type { BrandProfile, EpisodeSummary } from "../types";
  import ExportsBrowser from "./ExportsBrowser.svelte";
  import Select, { type SelectOption } from "./ui/Select.svelte";
  import SystemBanners from "./ui/SystemBanners.svelte";
  import WindowControls from "./ui/WindowControls.svelte";

  type FormatFilter = "all" | "9x16" | "16x9";
  type HomeSection = "projects" | "exports";
  type SortMode = "recent" | "modified" | "created" | "name";
  type ViewMode = "grid" | "list";

  const SORT_OPTIONS: SelectOption[] = [
    { value: "recent", label: "Recent" },
    { value: "modified", label: "Last Modified" },
    { value: "created", label: "Date Created" },
    { value: "name", label: "Name (A–Z)" }
  ];

  let homeSection = $state<HomeSection>("projects");
  let exportsProjectId = $state("");
  let formatFilter = $state<FormatFilter>("all");
  let sortMode = $state<SortMode>("recent");
  let viewMode = $state<ViewMode>("grid");
  let searchQuery = $state("");
  let refreshing = $state(false);
  let deleteTarget = $state<EpisodeSummary | null>(null);
  let deleting = $state(false);
  let brokenThumbs = $state<Record<string, boolean>>({});

  let allEpisodes = $derived(editor.workspace?.episodes ?? []);
  let portraitCount = $derived(allEpisodes.filter((e) => e.format !== "16x9").length);
  let landscapeCount = $derived(allEpisodes.filter((e) => e.format === "16x9").length);
  let totalExportCount = $derived(allEpisodes.reduce((sum, e) => sum + (e.exportCount || 0), 0));

  function openProjectExports(epId = "") {
    exportsProjectId = epId;
    homeSection = "exports";
  }

  let profileMap = $derived.by(() => {
    const map: Record<string, BrandProfile> = {};
    for (const p of editor.workspace?.profiles ?? []) {
      map[p.id] = p;
    }
    return map;
  });

  function activityTimestamp(ep: EpisodeSummary): number {
    return Math.max(editor.getLastOpenedMs(ep.id), ep.modifiedMs || 0);
  }

  let filteredEpisodes = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allEpisodes.filter((ep) => {
      if (formatFilter === "9x16" && ep.format === "16x9") return false;
      if (formatFilter === "16x9" && ep.format !== "16x9") return false;
      if (!q) return true;
      const profName = profileMap[ep.profileId]?.name?.toLowerCase() ?? "";
      return (
        ep.id.toLowerCase().includes(q) ||
        ep.slug.toLowerCase().includes(q) ||
        ep.title.toLowerCase().includes(q) ||
        ep.profileId.toLowerCase().includes(q) ||
        profName.includes(q) ||
        ep.createdAt.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortMode === "recent") {
        const diff = activityTimestamp(b) - activityTimestamp(a);
        return diff !== 0 ? diff : b.id.localeCompare(a.id);
      }
      if (sortMode === "modified") {
        const diff = (b.modifiedMs || 0) - (a.modifiedMs || 0);
        return diff !== 0 ? diff : b.id.localeCompare(a.id);
      }
      if (sortMode === "created") {
        const diff = b.createdAt.localeCompare(a.createdAt);
        return diff !== 0 ? diff : b.id.localeCompare(a.id);
      }
      return displayTitle(a).localeCompare(displayTitle(b));
    });
    return sorted;
  });

  function displayTitle(ep: EpisodeSummary): string {
    if (ep.title && ep.title.trim()) return ep.title.trim();
    const raw = ep.slug || ep.id;
    return raw.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function formatDuration(sec: number): string {
    if (!sec || sec <= 0) return "0:00";
    const total = Math.round(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function formatRelativeTime(ms: number, fallbackDate: string): string {
    if (!ms || ms <= 0) return fallbackDate || "—";
    const diffSec = Math.floor((Date.now() - ms) / 1000);
    if (diffSec < 45) return "Just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay === 1) return "Yesterday";
    if (diffDay < 7) return `${diffDay}d ago`;
    try {
      return new Date(ms).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: diffDay > 300 ? "numeric" : undefined
      });
    } catch {
      return fallbackDate || "—";
    }
  }

  function getThumbnailUrl(ep: EpisodeSummary): string | null {
    if (!ep.thumbnailPath || !editor.workspace || brokenThumbs[ep.id]) return null;
    if (ep.thumbnailIsVideo) {
      return videoFrameUrl(editor.workspace.serverPort, ep.thumbnailPath, 0.5, 480);
    }
    return mediaUrl(editor.workspace.serverPort, ep.thumbnailPath);
  }

  function markThumbBroken(epId: string) {
    brokenThumbs = { ...brokenThumbs, [epId]: true };
  }

  function getProfileAccent(profileId: string): string {
    return profileMap[profileId]?.color?.accentPrimary || "#f5c518";
  }

  function getProfileName(profileId: string): string {
    return profileMap[profileId]?.name || profileId || "Default";
  }

  async function pickWorkspace() {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Open Itar Workspace Folder"
      });
      if (typeof selected === "string" && selected) {
        brokenThumbs = {};
        await editor.init(selected);
      }
    } catch (e) {
      editor.errorMessage = `Workspace picker failed: ${e}`;
    }
  }

  async function handleRefresh() {
    refreshing = true;
    brokenThumbs = {};
    try {
      await editor.refreshWorkspace();
    } finally {
      refreshing = false;
    }
  }

  async function quickCreateBlank(fmt: "9x16" | "16x9") {
    const defaultProfile = editor.workspace?.profiles[0]?.id || editor.activeProfile.id;
    await editor.createNewEpisode("untitled-project", fmt, defaultProfile, {
      blank: true,
      fps: 30
    });
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    deleting = true;
    try {
      const id = deleteTarget.id;
      deleteTarget = null;
      await editor.deleteEpisode(id);
    } finally {
      deleting = false;
    }
  }

  let headingLabel = $derived(
    formatFilter === "9x16"
      ? "9:16 vertical projects"
      : formatFilter === "16x9"
        ? "16:9 widescreen projects"
        : "Recent projects"
  );
</script>

<div class="flex-1 min-h-0 flex bg-[#141415] text-[#ededed] overflow-hidden select-none">
  <!-- Left Navigation Rail -->
  <aside class="w-64 shrink-0 bg-[#0f0f10] border-r border-[#ededed]/[0.08] flex flex-col justify-between p-4">
    <div>
      <!-- Brand Header (draggable titlebar region) -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="flex items-center gap-3 px-1 pb-5 cursor-default"
        onmousedown={handleTitlebarMouseDown}
      >
        <img
          src="/itar-icon.png"
          alt="إطار — Itar"
          class="w-8 h-8 rounded-lg border border-[#ededed]/[0.1] object-cover shrink-0"
        />
        <div class="leading-tight min-w-0">
          <div class="flex items-baseline gap-1.5">
            <span class="font-medium text-[15px] text-[#ededed] rtl-input">إطار</span>
            <span class="text-xs font-medium text-[#a1a1a6]">Itar</span>
          </div>
          <p class="text-[11px] text-[#85858b] mono-num mt-0.5">
            v{editor.appVersion}
          </p>
        </div>
      </div>

      <!-- Primary Project Actions -->
      <div class="space-y-2">
        <button
          type="button"
          class="w-full h-9 px-3 rounded-lg bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-semibold text-xs flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
          onclick={() => (editor.newProjectModalOpen = true)}
        >
          <Plus class="w-4 h-4" strokeWidth={2} />
          <span>New project</span>
        </button>

        <button
          type="button"
          class="w-full h-8 px-3 rounded-lg bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[#ededed] font-normal text-xs flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
          onclick={pickWorkspace}
        >
          <FolderOpen class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
          <span>Open workspace</span>
        </button>

        {#if editor.episode}
          <button
            type="button"
            class="w-full h-8 px-3 rounded-lg bg-[#19191b] hover:bg-[#232325] border border-[#f0be2e]/30 text-[#ededed] text-xs flex items-center justify-between gap-2 transition-colors duration-150 cursor-pointer"
            onclick={() => (editor.activeView = "editor")}
            title={`Return to ${editor.episode.episodeId}`}
          >
            <span class="truncate">Resume {editor.storyboard?.slug || editor.episode.episodeId}</span>
            <ArrowRight class="w-3.5 h-3.5 text-[#f0be2e] shrink-0" strokeWidth={1.6} />
          </button>
        {/if}
      </div>

      <!-- Navigation Filters -->
      <nav class="mt-6">
        <div class="px-2 pb-2 text-xs text-[#85858b]">
          Projects
        </div>
        <div class="space-y-1">
          <button
            type="button"
            class="w-full h-9 px-2.5 rounded-lg text-[13px] flex items-center justify-between transition-colors duration-150 cursor-pointer {homeSection === 'projects' && formatFilter === 'all'
              ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'text-[#a1a1a6] hover:text-[#ededed] hover:bg-[#19191b]'}"
            onclick={() => {
              homeSection = "projects";
              formatFilter = "all";
            }}
          >
            <span class="flex items-center gap-2.5 min-w-0">
              <Home class="w-4 h-4 shrink-0 {homeSection === 'projects' && formatFilter === 'all' ? 'text-[#f0be2e]' : 'text-[#85858b]'}" strokeWidth={1.6} />
              <span class="truncate">Recent</span>
            </span>
            <span class="text-xs mono-num text-[#85858b]">{allEpisodes.length}</span>
          </button>

          <button
            type="button"
            class="w-full h-9 px-2.5 rounded-lg text-[13px] flex items-center justify-between transition-colors duration-150 cursor-pointer {homeSection === 'projects' && formatFilter === '9x16'
              ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'text-[#a1a1a6] hover:text-[#ededed] hover:bg-[#19191b]'}"
            onclick={() => {
              homeSection = "projects";
              formatFilter = "9x16";
            }}
          >
            <span class="flex items-center gap-2.5 min-w-0">
              <Smartphone class="w-4 h-4 shrink-0 {homeSection === 'projects' && formatFilter === '9x16' ? 'text-[#f0be2e]' : 'text-[#85858b]'}" strokeWidth={1.6} />
              <span class="truncate">9:16 Vertical</span>
            </span>
            <span class="text-xs mono-num text-[#85858b]">{portraitCount}</span>
          </button>

          <button
            type="button"
            class="w-full h-9 px-2.5 rounded-lg text-[13px] flex items-center justify-between transition-colors duration-150 cursor-pointer {homeSection === 'projects' && formatFilter === '16x9'
              ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'text-[#a1a1a6] hover:text-[#ededed] hover:bg-[#19191b]'}"
            onclick={() => {
              homeSection = "projects";
              formatFilter = "16x9";
            }}
          >
            <span class="flex items-center gap-2.5 min-w-0">
              <Monitor class="w-4 h-4 shrink-0 {homeSection === 'projects' && formatFilter === '16x9' ? 'text-[#f0be2e]' : 'text-[#85858b]'}" strokeWidth={1.6} />
              <span class="truncate">16:9 Widescreen</span>
            </span>
            <span class="text-xs mono-num text-[#85858b]">{landscapeCount}</span>
          </button>
        </div>

        <div class="px-2 mt-6 pb-2 text-xs text-[#85858b]">
          Studio
        </div>
        <div class="space-y-1">
          <button
            type="button"
            class="w-full h-9 px-2.5 rounded-lg text-[13px] flex items-center justify-between transition-colors duration-150 cursor-pointer text-[#a1a1a6] hover:text-[#ededed] hover:bg-[#19191b]"
            onclick={() => editor.openProfileStudio()}
          >
            <span class="flex items-center gap-2.5 min-w-0">
              <Palette class="w-4 h-4 shrink-0 text-[#85858b]" strokeWidth={1.6} />
              <span class="truncate">Brand profiles</span>
            </span>
            <span class="text-xs mono-num text-[#85858b]">{editor.workspace?.profiles.length ?? 0}</span>
          </button>

          <button
            type="button"
            class="w-full h-9 px-2.5 rounded-lg text-[13px] flex items-center justify-between transition-colors duration-150 cursor-pointer {homeSection === 'exports'
              ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'text-[#a1a1a6] hover:text-[#ededed] hover:bg-[#19191b]'}"
            onclick={() => openProjectExports("")}
          >
            <span class="flex items-center gap-2.5 min-w-0">
              <Film class="w-4 h-4 shrink-0 {homeSection === 'exports' ? 'text-[#f0be2e]' : 'text-[#85858b]'}" strokeWidth={1.6} />
              <span class="truncate">Exported videos</span>
            </span>
            <span class="text-xs mono-num text-[#85858b]">{totalExportCount}</span>
          </button>
        </div>
      </nav>
    </div>

    <!-- Workspace Info Footer -->
    <div class="pt-4 border-t border-[#ededed]/[0.08] space-y-2">
      <div class="flex items-center justify-between px-1">
        <span class="text-xs text-[#85858b]">Workspace</span>
        <div class="flex items-center gap-1">
          <button
            type="button"
            class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#19191b] text-[#85858b] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
            onclick={() => editor.openWorkspaceSubfolder("")}
            title="Open workspace folder"
          >
            <FolderOpen class="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
          <button
            type="button"
            class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#19191b] text-[#85858b] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
            onclick={handleRefresh}
            title="Refresh workspace"
          >
            <RefreshCw class="w-3.5 h-3.5 {refreshing ? 'animate-spin text-[#f0be2e]' : ''}" strokeWidth={1.6} />
          </button>
        </div>
      </div>

      <div
        class="p-3 rounded-lg bg-[#141415] border border-[#ededed]/[0.08] space-y-1"
        title={editor.workspace?.workspacePath || ""}
      >
        <div class="text-xs font-medium text-[#ededed] truncate">
          {pathBasename(editor.workspace?.workspacePath, "Loading")}
        </div>
        <div class="text-[11px] text-[#85858b] truncate mono-num">
          {editor.workspace?.workspacePath || "Scanning folder"}
        </div>
        {#if editor.workspace}
          <div class="pt-1 text-[11px] text-[#a1a1a6] mono-num flex items-center gap-2">
            <span>{editor.workspace.episodes.length} projects</span>
            <span class="text-[#85858b]">·</span>
            <span>{editor.workspace.profiles.length} profiles</span>
          </div>
        {/if}
      </div>

      <!-- Update Check Control -->
      <button
        type="button"
        class="w-full h-8 px-2.5 rounded-lg border text-xs flex items-center justify-between transition-colors duration-150 cursor-pointer {editor.hasPendingUpdate
          ? 'bg-[#19191b] border-[#f0be2e]/40 text-[#ededed] hover:bg-[#232325]'
          : 'bg-transparent border-[#ededed]/[0.08] text-[#85858b] hover:text-[#ededed] hover:bg-[#19191b]'}"
        disabled={editor.checkingUpdates}
        onclick={() => {
          if (editor.hasPendingUpdate) {
            editor.updateModalOpen = true;
          } else {
            void editor.checkForUpdates(false);
          }
        }}
        title="Check for updates"
      >
        <span class="flex items-center gap-2 truncate">
          <ArrowUpCircle class="w-3.5 h-3.5 shrink-0 {editor.hasPendingUpdate ? 'text-[#f0be2e]' : 'text-[#85858b]'}" strokeWidth={1.6} />
          <span class="truncate">
            {#if editor.checkingUpdates}
              Checking updates
            {:else if editor.hasPendingUpdate && editor.updateInfo?.latestVersion}
              Update to v{editor.updateInfo.latestVersion}
            {:else if editor.updateInfo?.status === "up-to-date"}
              Up to date · v{editor.appVersion}
            {:else}
              Check for updates
            {/if}
          </span>
        </span>
        {#if editor.hasPendingUpdate}
          <span class="w-1.5 h-1.5 rounded-full bg-[#f0be2e] shrink-0"></span>
        {/if}
      </button>
    </div>
  </aside>

  <!-- Main Recent Projects / Exports Canvas -->
  <main class="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#141415]">
    {#if homeSection === "exports"}
      <ExportsBrowser
        initialProjectId={exportsProjectId}
        onBackToProjects={() => (homeSection = "projects")}
      />
    {:else}
    <!-- Top Header / Search / Controls (Integrated Titlebar) -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <header
      class="h-12 pl-6 {windowChrome.isTauri ? 'pr-0' : 'pr-6'} border-b border-[#ededed]/[0.08] bg-[#141415] flex items-center justify-between gap-4 shrink-0"
      onmousedown={handleTitlebarMouseDown}
    >
      <div class="flex items-baseline gap-3 min-w-0">
        <h1 class="text-[15px] font-medium text-[#ededed] truncate">{headingLabel}</h1>
        <span class="text-xs text-[#85858b] mono-num shrink-0">
          {filteredEpisodes.length} {filteredEpisodes.length === 1 ? "project" : "projects"}
        </span>
      </div>

      <div class="flex items-center gap-2 h-full shrink-0">
        <!-- Search -->
        <div class="relative">
          <Search class="w-3.5 h-3.5 text-[#85858b] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.6} />
          <input
            type="text"
            placeholder="Search projects"
            class="w-48 sm:w-56 h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg pl-8 pr-7 text-xs text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[#f0be2e]/60 transition-colors duration-150"
            bind:value={searchQuery}
          />
          {#if searchQuery}
            <button
              type="button"
              class="absolute right-2 top-1/2 -translate-y-1/2 text-[#85858b] hover:text-[#ededed] cursor-pointer"
              onclick={() => (searchQuery = "")}
              title="Clear search"
            >
              <X class="w-3.5 h-3.5" strokeWidth={1.6} />
            </button>
          {/if}
        </div>

        <!-- Sort -->
        <Select
          value={sortMode}
          options={SORT_OPTIONS}
          onchange={(v) => (sortMode = v as SortMode)}
          prefix="Sort:"
          size="sm"
          align="right"
          fullWidth={false}
          minMenuWidth={168}
          class="min-w-[144px]"
          title="Sort projects"
        />

        <!-- View Mode Toggle -->
        <div class="h-8 flex items-center bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg p-1 gap-0.5">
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
        </div>

        <WindowControls />
      </div>
    </header>

    <SystemBanners />

    <!-- Projects Content Area -->
    <div class="flex-1 min-h-0 overflow-y-auto p-6">
      {#if editor.loading && !editor.workspace}
        <div class="h-full flex flex-col items-center justify-center text-[#a1a1a6] gap-3">
          <div class="w-6 h-6 rounded-full border-2 border-[#ededed]/15 border-t-[#f0be2e] animate-spin"></div>
          <p class="text-xs">Scanning workspace projects</p>
        </div>
      {:else if allEpisodes.length === 0}
        <!-- Empty Workspace State -->
        <div class="h-full flex items-center justify-center">
          <div class="max-w-md w-full text-center bg-[#19191b] border border-[#ededed]/[0.08] rounded-2xl p-8 space-y-5">
            <div class="w-12 h-12 mx-auto rounded-xl bg-[#232325] border border-[#ededed]/[0.08] flex items-center justify-center text-[#a1a1a6]">
              <Film class="w-5 h-5" strokeWidth={1.6} />
            </div>
            <div class="space-y-1.5">
              <h2 class="text-base font-medium text-[#ededed]">Start your first project</h2>
              <p class="text-xs text-[#a1a1a6] leading-relaxed">
                Create a blank timeline or open an existing workspace folder containing your episodes.
              </p>
            </div>
            <div class="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
              <button
                type="button"
                class="w-full sm:w-auto h-9 px-4 rounded-lg bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-semibold text-xs flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
                onclick={() => (editor.newProjectModalOpen = true)}
              >
                <Plus class="w-4 h-4" strokeWidth={2} />
                <span>New project</span>
              </button>
              <button
                type="button"
                class="w-full sm:w-auto h-9 px-4 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.08] text-[#ededed] text-xs flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
                onclick={pickWorkspace}
              >
                <FolderOpen class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
                <span>Open workspace</span>
              </button>
            </div>
          </div>
        </div>
      {:else if filteredEpisodes.length === 0}
        <!-- Empty Search / Filter State -->
        <div class="h-72 flex flex-col items-center justify-center text-center space-y-3">
          <p class="text-sm text-[#ededed] font-medium">No projects match your filter</p>
          <p class="text-xs text-[#85858b]">Try another search term or switch back to all formats.</p>
          <button
            type="button"
            class="h-8 px-3 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.08] text-xs text-[#ededed] transition-colors duration-150 cursor-pointer"
            onclick={() => {
              searchQuery = "";
              formatFilter = "all";
            }}
          >
            Reset filters
          </button>
        </div>
      {:else if viewMode === "grid"}
        <!-- Grid View -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 max-w-[1520px]">
          <!-- Quick-Create Card -->
          {#if !searchQuery.trim()}
            <div
              class="group rounded-xl border border-dashed border-[#ededed]/[0.14] hover:border-[#ededed]/[0.28] bg-[#141415] hover:bg-[#19191b] transition-colors duration-150 flex flex-col overflow-hidden"
            >
              <button
                type="button"
                class="flex-1 p-6 flex flex-col items-center justify-center text-center gap-3 cursor-pointer"
                onclick={() => (editor.newProjectModalOpen = true)}
              >
                <div class="w-10 h-10 rounded-lg bg-[#19191b] group-hover:bg-[#232325] border border-[#ededed]/[0.1] flex items-center justify-center text-[#a1a1a6] group-hover:text-[#ededed] transition-colors duration-150">
                  <Plus class="w-5 h-5" strokeWidth={1.6} />
                </div>
                <div class="space-y-1">
                  <div class="text-[13px] font-medium text-[#ededed]">
                    New blank project
                  </div>
                  <div class="text-xs text-[#85858b]">
                    Choose format, frame rate, and profile
                  </div>
                </div>
              </button>

              <!-- 1-click instant blank shortcuts -->
              <div class="px-4 py-2.5 border-t border-[#ededed]/[0.08] bg-[#0f0f10]/60 flex items-center gap-2">
                <span class="text-[11px] text-[#85858b] mr-auto">Quick start</span>
                <button
                  type="button"
                  class="h-7 px-2 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[11px] text-[#a1a1a6] hover:text-[#ededed] mono-num flex items-center gap-1 transition-colors duration-150 cursor-pointer"
                  onclick={() => quickCreateBlank("9x16")}
                  title="Create blank 9:16 vertical project"
                >
                  <Smartphone class="w-3 h-3" strokeWidth={1.6} />
                  <span>9:16</span>
                </button>
                <button
                  type="button"
                  class="h-7 px-2 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[11px] text-[#a1a1a6] hover:text-[#ededed] mono-num flex items-center gap-1 transition-colors duration-150 cursor-pointer"
                  onclick={() => quickCreateBlank("16x9")}
                  title="Create blank 16:9 widescreen project"
                >
                  <Monitor class="w-3 h-3" strokeWidth={1.6} />
                  <span>16:9</span>
                </button>
              </div>
            </div>
          {/if}

          <!-- Recent Project Cards -->
          {#each filteredEpisodes as ep (ep.id)}
            {@const thumbUrl = getThumbnailUrl(ep)}
            {@const progressPct = ep.sceneCount > 0 ? Math.round((ep.filledSceneCount / ep.sceneCount) * 100) : 0}
            {@const lastAct = activityTimestamp(ep)}
            <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
            <div
              class="group rounded-xl bg-[#19191b] border border-[#ededed]/[0.08] hover:border-[#ededed]/[0.2] transition-colors duration-150 overflow-hidden flex flex-col cursor-pointer"
              onclick={() => editor.openEpisode(ep.id)}
            >
              <!-- 16:9 Thumbnail Stage -->
              <div class="aspect-video bg-[#0f0f10] relative overflow-hidden border-b border-[#ededed]/[0.08]">
                {#if thumbUrl}
                  {#if ep.format !== "16x9"}
                    <img
                      src={thumbUrl}
                      alt=""
                      loading="lazy"
                      class="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-30 pointer-events-none"
                    />
                    <img
                      src={thumbUrl}
                      alt={displayTitle(ep)}
                      loading="lazy"
                      class="relative z-10 w-full h-full object-contain"
                      onerror={() => markThumbBroken(ep.id)}
                    />
                  {:else}
                    <img
                      src={thumbUrl}
                      alt={displayTitle(ep)}
                      loading="lazy"
                      class="w-full h-full object-cover"
                      onerror={() => markThumbBroken(ep.id)}
                    />
                  {/if}
                {:else}
                  <!-- Clean Empty Project Stage -->
                  <div class="w-full h-full flex flex-col items-center justify-center gap-2 bg-[#0f0f10]">
                    <div
                      class="rounded border border-[#ededed]/[0.1] bg-[#141415] flex items-center justify-center text-[#85858b] {ep.format === '16x9'
                        ? 'w-14 h-8'
                        : 'w-8 h-12'}"
                    >
                      <Film class="w-3.5 h-3.5" strokeWidth={1.5} />
                    </div>
                    <span class="text-[11px] text-[#85858b]">
                      {ep.sceneCount === 0 ? "Blank project" : "No visual media"}
                    </span>
                  </div>
                {/if}

                <!-- Format Tag (Top Left) -->
                <div class="absolute top-2 left-2 z-20 px-1.5 py-0.5 rounded bg-[#0f0f10]/85 border border-[#ededed]/[0.1] text-[11px] mono-num text-[#ededed] flex items-center gap-1">
                  {#if ep.format === "16x9"}
                    <Monitor class="w-3 h-3 text-[#a1a1a6]" strokeWidth={1.6} />
                    <span>16:9</span>
                  {:else}
                    <Smartphone class="w-3 h-3 text-[#a1a1a6]" strokeWidth={1.6} />
                    <span>9:16</span>
                  {/if}
                </div>

                <!-- Card Hover Actions (Top Right) -->
                <div class="absolute top-2 right-2 z-20 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <button
                    type="button"
                    class="w-7 h-7 rounded-md bg-[#0f0f10]/85 hover:bg-[#232325] border border-[#ededed]/[0.12] text-[#a1a1a6] hover:text-[#ededed] flex items-center justify-center transition-colors duration-150 cursor-pointer"
                    title="Duplicate project"
                    onclick={(e) => {
                      e.stopPropagation();
                      void editor.duplicateEpisode(ep.id);
                    }}
                  >
                    <Copy class="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    class="w-7 h-7 rounded-md bg-[#0f0f10]/85 hover:bg-[#e5484d] border border-[#ededed]/[0.12] text-[#a1a1a6] hover:text-white flex items-center justify-center transition-colors duration-150 cursor-pointer"
                    title="Delete project"
                    onclick={(e) => {
                      e.stopPropagation();
                      deleteTarget = ep;
                    }}
                  >
                    <Trash2 class="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                </div>

                <!-- Duration Badge (Bottom Right) -->
                {#if ep.duration > 0}
                  <div class="absolute bottom-2 right-2 z-20 px-1.5 py-0.5 rounded bg-[#0f0f10]/85 border border-[#ededed]/[0.08] text-[11px] mono-num text-[#ededed]">
                    {formatDuration(ep.duration)}
                  </div>
                {/if}

                <!-- Active / Open Indicator (Bottom Left) -->
                {#if editor.episode?.episodeId === ep.id}
                  <div class="absolute bottom-2 left-2 z-20 px-1.5 py-0.5 rounded bg-[#f0be2e] text-[#0f0f10] text-[11px] font-semibold">
                    Open
                  </div>
                {/if}
              </div>

              <!-- Card Details -->
              <div class="p-4 flex-1 flex flex-col justify-between gap-3">
                <div class="space-y-1">
                  <div
                    class="text-sm font-medium text-[#ededed] truncate"
                    dir="auto"
                    title={displayTitle(ep)}
                  >
                    {displayTitle(ep)}
                  </div>
                  <div class="text-[11px] text-[#85858b] truncate mono-num" title={ep.id}>
                    {ep.id}
                  </div>
                </div>

                <div class="space-y-3">
                  <!-- Profile + Quiet Asset Indicators -->
                  <div class="flex items-center justify-between gap-2">
                    <span class="inline-flex items-center gap-1.5 text-xs text-[#a1a1a6] truncate max-w-[160px]">
                      <span
                        class="w-2 h-2 rounded-full shrink-0"
                        style:background-color={getProfileAccent(ep.profileId)}
                      ></span>
                      <span class="truncate">{getProfileName(ep.profileId)}</span>
                    </span>

                    <div class="flex items-center gap-2 shrink-0">
                      {#if ep.exportCount > 0}
                        <button
                          type="button"
                          class="h-6 px-1.5 rounded bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.08] text-[#ededed] text-[11px] mono-num flex items-center gap-1 cursor-pointer transition-colors duration-150"
                          title={`View ${ep.exportCount} exported file${ep.exportCount === 1 ? "" : "s"}`}
                          onclick={(e) => {
                            e.stopPropagation();
                            openProjectExports(ep.id);
                          }}
                        >
                          <Play class="w-2.5 h-2.5 fill-current text-[#a1a1a6]" />
                          <span>{ep.exportCount}</span>
                        </button>
                      {/if}
                      <span
                        class={ep.hasAudio ? "text-[#a1a1a6]" : "text-[#ededed]/15"}
                        title={ep.hasAudio ? "Voiceover audio loaded" : "No audio"}
                      >
                        <FileAudio class="w-3.5 h-3.5" strokeWidth={1.6} />
                      </span>
                      <span
                        class={ep.hasSrt ? "text-[#a1a1a6]" : "text-[#ededed]/15"}
                        title={ep.hasSrt ? "SRT captions loaded" : "No SRT"}
                      >
                        <FileText class="w-3.5 h-3.5" strokeWidth={1.6} />
                      </span>
                    </div>
                  </div>

                  <!-- Scene Fill Bar + Last Modified -->
                  <div class="space-y-1.5">
                    {#if ep.sceneCount > 0}
                      <div class="w-full h-1 rounded-full bg-[#ededed]/[0.08] overflow-hidden">
                        <div
                          class="h-full rounded-full {progressPct === 100
                            ? 'bg-[#4cc38a]'
                            : 'bg-[#f0be2e]'}"
                          style:width={`${progressPct}%`}
                        ></div>
                      </div>
                    {/if}
                    <div class="flex items-center justify-between text-[11px] text-[#85858b]">
                      <span class="mono-num">
                        {#if ep.sceneCount === 0}
                          Blank timeline
                        {:else}
                          {ep.filledSceneCount}/{ep.sceneCount} scenes
                        {/if}
                      </span>
                      <span class="flex items-center gap-1">
                        <Clock class="w-3 h-3" strokeWidth={1.6} />
                        <span>{formatRelativeTime(lastAct, ep.createdAt)}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <!-- List View -->
        <div class="bg-[#19191b] border border-[#ededed]/[0.08] rounded-xl overflow-hidden max-w-[1520px]">
          <div class="grid grid-cols-[minmax(220px,2fr)_84px_84px_108px_96px_112px_72px] gap-3 px-4 h-9 items-center border-b border-[#ededed]/[0.08] bg-[#141415] text-xs font-medium text-[#85858b]">
            <div>Project</div>
            <div>Format</div>
            <div class="text-right">Duration</div>
            <div class="text-right">Scenes</div>
            <div>Assets</div>
            <div>Modified</div>
            <div></div>
          </div>

          <div class="divide-y divide-[#ededed]/[0.06]">
            {#each filteredEpisodes as ep (ep.id)}
              {@const thumbUrl = getThumbnailUrl(ep)}
              {@const lastAct = activityTimestamp(ep)}
              <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
              <div
                class="group grid grid-cols-[minmax(220px,2fr)_84px_84px_108px_96px_112px_72px] gap-3 px-4 py-2.5 items-center hover:bg-[#232325]/60 transition-colors duration-150 cursor-pointer"
                onclick={() => editor.openEpisode(ep.id)}
              >
                <!-- Thumb + Name -->
                <div class="flex items-center gap-3 min-w-0">
                  <div class="w-14 h-8 rounded bg-[#0f0f10] border border-[#ededed]/[0.08] overflow-hidden shrink-0 flex items-center justify-center">
                    {#if thumbUrl}
                      <img
                        src={thumbUrl}
                        alt=""
                        loading="lazy"
                        class="w-full h-full object-cover"
                        onerror={() => markThumbBroken(ep.id)}
                      />
                    {:else}
                      <Film class="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.6} />
                    {/if}
                  </div>
                  <div class="min-w-0">
                    <div class="text-[13px] font-medium text-[#ededed] truncate" dir="auto">
                      {displayTitle(ep)}
                    </div>
                    <div class="text-[11px] text-[#85858b] truncate mono-num flex items-center gap-1.5">
                      <span class="truncate">{ep.id}</span>
                      <span>·</span>
                      <span class="text-[#a1a1a6] truncate">{getProfileName(ep.profileId)}</span>
                    </div>
                  </div>
                </div>

                <!-- Format -->
                <div class="text-xs mono-num text-[#a1a1a6] flex items-center gap-1.5">
                  {#if ep.format === "16x9"}
                    <Monitor class="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.6} />
                    <span>16:9</span>
                  {:else}
                    <Smartphone class="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.6} />
                    <span>9:16</span>
                  {/if}
                </div>

                <!-- Duration -->
                <div class="text-xs mono-num text-[#ededed] text-right">
                  {formatDuration(ep.duration)}
                </div>

                <!-- Scenes -->
                <div class="text-xs mono-num text-[#a1a1a6] text-right">
                  {#if ep.sceneCount === 0}
                    <span class="text-[#85858b]">Blank</span>
                  {:else}
                    {ep.filledSceneCount}/{ep.sceneCount}
                  {/if}
                </div>

                <!-- Assets -->
                <div class="flex items-center gap-2">
                  {#if ep.exportCount > 0}
                    <button
                      type="button"
                      class="h-6 px-1.5 rounded bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.08] text-[#ededed] text-[11px] mono-num flex items-center gap-1 cursor-pointer transition-colors duration-150"
                      title={`View ${ep.exportCount} exported file${ep.exportCount === 1 ? "" : "s"}`}
                      onclick={(e) => {
                        e.stopPropagation();
                        openProjectExports(ep.id);
                      }}
                    >
                      <Play class="w-2.5 h-2.5 fill-current text-[#a1a1a6]" />
                      <span>{ep.exportCount}</span>
                    </button>
                  {/if}
                  <span class={ep.hasAudio ? "text-[#a1a1a6]" : "text-[#ededed]/15"} title="Audio">
                    <FileAudio class="w-3.5 h-3.5" strokeWidth={1.6} />
                  </span>
                  <span class={ep.hasSrt ? "text-[#a1a1a6]" : "text-[#ededed]/15"} title="SRT">
                    <FileText class="w-3.5 h-3.5" strokeWidth={1.6} />
                  </span>
                </div>

                <!-- Modified -->
                <div class="text-xs text-[#85858b]">
                  {formatRelativeTime(lastAct, ep.createdAt)}
                </div>

                <!-- Row Actions -->
                <div class="flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <button
                    type="button"
                    class="w-7 h-7 flex items-center justify-center rounded-md text-[#85858b] hover:text-[#ededed] hover:bg-[#232325] transition-colors duration-150 cursor-pointer"
                    title="Duplicate project"
                    onclick={(e) => {
                      e.stopPropagation();
                      void editor.duplicateEpisode(ep.id);
                    }}
                  >
                    <Copy class="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    class="w-7 h-7 flex items-center justify-center rounded-md text-[#85858b] hover:text-[#e5484d] hover:bg-[#e5484d]/15 transition-colors duration-150 cursor-pointer"
                    title="Delete project"
                    onclick={(e) => {
                      e.stopPropagation();
                      deleteTarget = ep;
                    }}
                  >
                    <Trash2 class="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
    {/if}
  </main>
</div>

<!-- Safe Delete Confirmation Modal -->
{#if deleteTarget}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div
    class="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget && !deleting) deleteTarget = null;
    }}
  >
    <div class="w-full max-w-sm bg-[#19191b] border border-[#ededed]/[0.12] rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.6)] p-6 space-y-4">
      <div class="space-y-1.5">
        <h3 class="text-sm font-medium text-[#ededed]">Delete project?</h3>
        <p class="text-xs text-[#a1a1a6] leading-relaxed">
          This permanently removes
          <span class="text-[#ededed] mono-num">{deleteTarget.id}</span>
          and its assets from disk.
        </p>
      </div>
      <div class="flex justify-end gap-2 pt-1">
        <button
          type="button"
          class="h-8 px-3 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.08] text-xs text-[#ededed] transition-colors duration-150 cursor-pointer"
          disabled={deleting}
          onclick={() => (deleteTarget = null)}
        >
          Cancel
        </button>
        <button
          type="button"
          class="h-8 px-3.5 rounded-lg bg-[#e5484d] hover:bg-[#eb5e62] text-white font-medium text-xs transition-colors duration-150 cursor-pointer disabled:opacity-40"
          disabled={deleting}
          onclick={confirmDelete}
        >
          {deleting ? "Deleting" : "Delete project"}
        </button>
      </div>
    </div>
  </div>
{/if}
