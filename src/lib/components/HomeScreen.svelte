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
    Sparkles,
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
      ? "9:16 Vertical Projects"
      : formatFilter === "16x9"
        ? "16:9 Widescreen Projects"
        : "Recent Projects"
  );
</script>

<div class="flex-1 min-h-0 flex bg-[#0d0e11] text-zinc-100 overflow-hidden select-none">
  <!-- Left Navigation Rail (Premiere-inspired) -->
  <aside class="w-60 lg:w-64 shrink-0 bg-[#101218] border-r border-white/8 flex flex-col justify-between p-4">
    <div class="space-y-6">
      <!-- Brand Header (draggable titlebar region) -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="flex items-center gap-3 px-1 pt-0.5 cursor-default"
        onmousedown={handleTitlebarMouseDown}
      >
        <img
          src="/itar-icon.png"
          alt="إطار — Itar"
          class="w-9 h-9 rounded-xl shadow-lg shadow-amber-500/15 ring-1 ring-amber-400/35 object-cover"
        />
        <div class="leading-tight">
          <div class="flex items-baseline gap-1.5">
            <span class="font-bold text-base text-amber-300 rtl-input">إطار</span>
            <span class="text-xs font-semibold tracking-wide text-zinc-300">Itar</span>
          </div>
          <p class="text-[11px] text-zinc-500">
            Video Studio <span class="mono-num text-zinc-600">v{editor.appVersion}</span>
          </p>
        </div>
      </div>

      <!-- Primary Project Actions -->
      <div class="space-y-2">
        <button
          type="button"
          class="w-full py-2.5 px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-amber-500/15 transition cursor-pointer"
          onclick={() => (editor.newProjectModalOpen = true)}
        >
          <Plus class="w-4 h-4 stroke-[2.5]" />
          <span>New Blank Project</span>
        </button>

        <button
          type="button"
          class="w-full py-2 px-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 font-medium text-xs flex items-center justify-center gap-2 transition cursor-pointer"
          onclick={pickWorkspace}
        >
          <FolderOpen class="w-3.5 h-3.5 text-amber-400" />
          <span>Open Workspace...</span>
        </button>

        {#if editor.episode}
          <button
            type="button"
            class="w-full py-2 px-3 rounded-xl bg-amber-400/10 hover:bg-amber-400/18 border border-amber-400/25 text-amber-200 text-xs flex items-center justify-between gap-2 transition cursor-pointer"
            onclick={() => (editor.activeView = "editor")}
            title={`Return to ${editor.episode.episodeId}`}
          >
            <span class="truncate font-medium">Resume {editor.storyboard?.slug || editor.episode.episodeId}</span>
            <ArrowRight class="w-3.5 h-3.5 shrink-0" />
          </button>
        {/if}
      </div>

      <!-- Navigation Filters -->
      <nav class="space-y-1">
        <div class="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Projects
        </div>
        <button
          type="button"
          class="w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition cursor-pointer {homeSection === 'projects' && formatFilter === 'all'
            ? 'bg-white/10 text-white font-medium'
            : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'}"
          onclick={() => {
            homeSection = "projects";
            formatFilter = "all";
          }}
        >
          <span class="flex items-center gap-2.5">
            <Home class="w-3.5 h-3.5 {homeSection === 'projects' && formatFilter === 'all' ? 'text-amber-300' : 'text-zinc-500'}" />
            <span>Recent</span>
          </span>
          <span class="text-[11px] mono-num text-zinc-500">{allEpisodes.length}</span>
        </button>

        <button
          type="button"
          class="w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition cursor-pointer {homeSection === 'projects' && formatFilter === '9x16'
            ? 'bg-white/10 text-white font-medium'
            : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'}"
          onclick={() => {
            homeSection = "projects";
            formatFilter = "9x16";
          }}
        >
          <span class="flex items-center gap-2.5">
            <Smartphone class="w-3.5 h-3.5 {homeSection === 'projects' && formatFilter === '9x16' ? 'text-amber-300' : 'text-zinc-500'}" />
            <span>9:16 Vertical</span>
          </span>
          <span class="text-[11px] mono-num text-zinc-500">{portraitCount}</span>
        </button>

        <button
          type="button"
          class="w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition cursor-pointer {homeSection === 'projects' && formatFilter === '16x9'
            ? 'bg-white/10 text-white font-medium'
            : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'}"
          onclick={() => {
            homeSection = "projects";
            formatFilter = "16x9";
          }}
        >
          <span class="flex items-center gap-2.5">
            <Monitor class="w-3.5 h-3.5 {homeSection === 'projects' && formatFilter === '16x9' ? 'text-amber-300' : 'text-zinc-500'}" />
            <span>16:9 Widescreen</span>
          </span>
          <span class="text-[11px] mono-num text-zinc-500">{landscapeCount}</span>
        </button>

        <div class="px-2.5 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Studio
        </div>

        <button
          type="button"
          class="w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition cursor-pointer text-zinc-300 hover:text-white hover:bg-white/6"
          onclick={() => editor.openProfileStudio()}
        >
          <span class="flex items-center gap-2.5">
            <Palette class="w-3.5 h-3.5 text-amber-400" />
            <span>Brand Profiles</span>
          </span>
          <span class="text-[11px] mono-num text-zinc-500">{editor.workspace?.profiles.length ?? 0}</span>
        </button>

        <button
          type="button"
          class="w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition cursor-pointer {homeSection === 'exports'
            ? 'bg-white/10 text-white font-medium'
            : 'text-zinc-300 hover:text-white hover:bg-white/6'}"
          onclick={() => openProjectExports("")}
        >
          <span class="flex items-center gap-2.5">
            <Film class="w-3.5 h-3.5 {homeSection === 'exports' ? 'text-amber-300' : 'text-sky-400'}" />
            <span>Exported Videos</span>
          </span>
          <span class="text-[11px] mono-num text-zinc-500">{totalExportCount}</span>
        </button>
      </nav>
    </div>

    <!-- Workspace Info Footer -->
    <div class="pt-4 border-t border-white/8 space-y-2">
      <div class="flex items-center justify-between">
        <span class="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Workspace</span>
        <div class="flex items-center gap-0.5">
          <button
            type="button"
            class="p-1 rounded hover:bg-white/8 text-zinc-400 hover:text-amber-300 transition cursor-pointer"
            onclick={() => editor.openWorkspaceSubfolder("")}
            title="Open workspace folder in file manager"
          >
            <FolderOpen class="w-3 h-3" />
          </button>
          <button
            type="button"
            class="p-1 rounded hover:bg-white/8 text-zinc-400 hover:text-white transition cursor-pointer"
            onclick={handleRefresh}
            title="Refresh workspace projects"
          >
            <RefreshCw class="w-3 h-3 {refreshing ? 'animate-spin text-amber-300' : ''}" />
          </button>
        </div>
      </div>
      <div
        class="p-2.5 rounded-lg bg-[#151821] border border-white/8 space-y-1"
        title={editor.workspace?.workspacePath || ""}
      >
        <div class="text-xs font-medium text-zinc-200 truncate">
          {pathBasename(editor.workspace?.workspacePath, "Loading...")}
        </div>
        <div class="text-[10px] text-zinc-500 truncate mono-num">
          {editor.workspace?.workspacePath || "Scanning folder..."}
        </div>
        {#if editor.workspace}
          <div class="pt-1 text-[10px] text-zinc-400 flex items-center gap-2">
            <span>{editor.workspace.episodes.length} projects</span>
            <span class="text-zinc-600">·</span>
            <span>{editor.workspace.profiles.length} profiles</span>
          </div>
        {/if}
      </div>

      <!-- Update Check Control -->
      <button
        type="button"
        class="w-full px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between transition cursor-pointer {editor.hasPendingUpdate
          ? 'bg-amber-400/12 border-amber-400/40 text-amber-200 hover:bg-amber-400/20'
          : 'bg-white/[0.03] border-white/8 text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.07]'}"
        disabled={editor.checkingUpdates}
        onclick={() => {
          if (editor.hasPendingUpdate) {
            editor.updateModalOpen = true;
          } else {
            void editor.checkForUpdates(false);
          }
        }}
        title="Check GitHub Releases for a newer version of Itar"
      >
        <span class="flex items-center gap-1.5 truncate">
          <ArrowUpCircle class="w-3.5 h-3.5 shrink-0 {editor.hasPendingUpdate ? 'text-amber-300' : 'text-zinc-500'}" />
          <span class="truncate">
            {#if editor.checkingUpdates}
              Checking updates...
            {:else if editor.hasPendingUpdate && editor.updateInfo?.latestVersion}
              Update to v{editor.updateInfo.latestVersion}
            {:else if editor.updateInfo?.status === "up-to-date"}
              Up to date (v{editor.appVersion})
            {:else}
              Check for Updates
            {/if}
          </span>
        </span>
        {#if editor.hasPendingUpdate}
          <span class="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"></span>
        {/if}
      </button>
    </div>
  </aside>

  <!-- Main Recent Projects / Exports Canvas -->
  <main class="flex-1 min-w-0 flex flex-col overflow-hidden">
    {#if homeSection === "exports"}
      <ExportsBrowser
        initialProjectId={exportsProjectId}
        onBackToProjects={() => (homeSection = "projects")}
      />
    {:else}
    <!-- Top Header / Search / Controls (Integrated Titlebar) -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <header
      class="h-12 pl-5 {windowChrome.isTauri ? 'pr-0' : 'pr-5'} border-b border-white/8 bg-[#11131a]/90 flex items-center justify-between gap-3 shrink-0"
      onmousedown={handleTitlebarMouseDown}
    >
      <div class="flex items-baseline gap-2.5 min-w-0">
        <h1 class="text-base font-semibold text-white tracking-tight truncate">{headingLabel}</h1>
        <span class="text-xs text-zinc-500 mono-num shrink-0">
          {filteredEpisodes.length}
          {filteredEpisodes.length === 1 ? "project" : "projects"}
        </span>
      </div>

      <div class="flex items-center gap-2 h-full shrink-0">
        <!-- Search -->
        <div class="relative">
          <Search class="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Filter projects..."
            class="w-44 sm:w-56 bg-[#171a23] border border-white/10 rounded-lg pl-8 pr-7 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-400/80 transition"
            bind:value={searchQuery}
          />
          {#if searchQuery}
            <button
              type="button"
              class="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
              onclick={() => (searchQuery = "")}
              title="Clear search"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          {/if}
        </div>

        <!-- Sort -->
        <Select
          value={sortMode}
          options={SORT_OPTIONS}
          onchange={(v) => (sortMode = v as SortMode)}
          prefix="Sort:"
          size="xs"
          align="right"
          fullWidth={false}
          minMenuWidth={168}
          class="min-w-[144px]"
          title="Sort projects"
        />

        <!-- View Mode Toggle -->
        <div class="flex items-center bg-[#171a23] border border-white/10 rounded-lg p-0.5">
          <button
            type="button"
            class="p-1 rounded-md transition cursor-pointer {viewMode === 'grid'
              ? 'bg-white/12 text-amber-300'
              : 'text-zinc-500 hover:text-zinc-200'}"
            onclick={() => (viewMode = "grid")}
            title="Grid view"
          >
            <LayoutGrid class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            class="p-1 rounded-md transition cursor-pointer {viewMode === 'list'
              ? 'bg-white/12 text-amber-300'
              : 'text-zinc-500 hover:text-zinc-200'}"
            onclick={() => (viewMode = "list")}
            title="List view"
          >
            <List class="w-3.5 h-3.5" />
          </button>
        </div>

        <WindowControls />
      </div>
    </header>

    <SystemBanners />

    <!-- Projects Content Area -->
    <div class="flex-1 min-h-0 overflow-y-auto p-6">
      {#if editor.loading && !editor.workspace}
        <div class="h-full flex flex-col items-center justify-center text-zinc-400 gap-3">
          <div class="w-8 h-8 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin"></div>
          <p class="text-xs">Scanning workspace projects...</p>
        </div>
      {:else if allEpisodes.length === 0}
        <!-- Empty Workspace State -->
        <div class="h-full flex items-center justify-center">
          <div class="max-w-md w-full text-center bg-[#13161e] border border-white/10 rounded-2xl p-8 space-y-5 shadow-2xl">
            <div class="w-14 h-14 mx-auto rounded-2xl bg-amber-400/12 border border-amber-400/30 flex items-center justify-center text-amber-300">
              <Sparkles class="w-7 h-7" />
            </div>
            <div class="space-y-1.5">
              <h2 class="text-base font-semibold text-white">Start Your First Project</h2>
              <p class="text-xs text-zinc-400 leading-relaxed">
                Create a blank timeline from scratch or open an existing workspace folder containing your episodes.
              </p>
            </div>
            <div class="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                class="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                onclick={() => (editor.newProjectModalOpen = true)}
              >
                <Plus class="w-4 h-4 stroke-[2.5]" />
                <span>New Blank Project</span>
              </button>
              <button
                type="button"
                class="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-white/6 hover:bg-white/10 border border-white/10 text-zinc-200 font-medium text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                onclick={pickWorkspace}
              >
                <FolderOpen class="w-3.5 h-3.5 text-amber-400" />
                <span>Open Workspace</span>
              </button>
            </div>
          </div>
        </div>
      {:else if filteredEpisodes.length === 0}
        <!-- Empty Search / Filter State -->
        <div class="h-72 flex flex-col items-center justify-center text-center space-y-3">
          <p class="text-sm text-zinc-300 font-medium">No projects match your filter</p>
          <p class="text-xs text-zinc-500">Try another search keyword or switch back to all formats.</p>
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/12 text-xs text-zinc-200 transition cursor-pointer"
            onclick={() => {
              searchQuery = "";
              formatFilter = "all";
            }}
          >
            Reset Filters
          </button>
        </div>
      {:else if viewMode === "grid"}
        <!-- Grid View -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          <!-- Blank Project Quick-Create Card -->
          {#if !searchQuery.trim()}
            <div
              class="group rounded-xl border border-dashed border-white/16 hover:border-amber-400/70 bg-[#12151d]/70 hover:bg-[#161a24] transition flex flex-col overflow-hidden"
            >
              <button
                type="button"
                class="flex-1 p-5 flex flex-col items-center justify-center text-center gap-3 cursor-pointer"
                onclick={() => (editor.newProjectModalOpen = true)}
              >
                <div class="w-12 h-12 rounded-2xl bg-amber-400/12 group-hover:bg-amber-400/20 border border-amber-400/30 flex items-center justify-center text-amber-300 transition">
                  <Plus class="w-6 h-6" />
                </div>
                <div class="space-y-1">
                  <div class="text-sm font-semibold text-white group-hover:text-amber-200 transition">
                    New Blank Project
                  </div>
                  <div class="text-[11px] text-zinc-500">
                    Configure format, FPS & profile
                  </div>
                </div>
              </button>

              <!-- 1-click instant blank shortcuts -->
              <div class="px-3 py-2.5 border-t border-white/8 bg-[#0f1219] flex items-center gap-1.5">
                <span class="text-[10px] text-zinc-500 mr-auto">Quick blank:</span>
                <button
                  type="button"
                  class="px-2 py-1 rounded-md bg-white/5 hover:bg-amber-400/20 hover:text-amber-200 text-[10px] font-medium text-zinc-300 flex items-center gap-1 transition cursor-pointer"
                  onclick={() => quickCreateBlank("9x16")}
                  title="Instantly create a blank 9:16 vertical project"
                >
                  <Smartphone class="w-3 h-3" />
                  <span>9:16</span>
                </button>
                <button
                  type="button"
                  class="px-2 py-1 rounded-md bg-white/5 hover:bg-amber-400/20 hover:text-amber-200 text-[10px] font-medium text-zinc-300 flex items-center gap-1 transition cursor-pointer"
                  onclick={() => quickCreateBlank("16x9")}
                  title="Instantly create a blank 16:9 widescreen project"
                >
                  <Monitor class="w-3 h-3" />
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
              class="group rounded-xl bg-[#141720] border border-white/10 hover:border-amber-400/60 hover:shadow-xl hover:shadow-black/40 transition-all overflow-hidden flex flex-col cursor-pointer"
              onclick={() => editor.openEpisode(ep.id)}
            >
              <!-- 16:9 Thumbnail Stage -->
              <div class="aspect-video bg-[#0a0c10] relative overflow-hidden border-b border-white/8">
                {#if thumbUrl}
                  {#if ep.format !== "16x9"}
                    <!-- Blurred ambient fill + crisp 9:16 center frame -->
                    <img
                      src={thumbUrl}
                      alt=""
                      loading="lazy"
                      class="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-35 pointer-events-none"
                    />
                    <img
                      src={thumbUrl}
                      alt={displayTitle(ep)}
                      loading="lazy"
                      class="relative z-10 w-full h-full object-contain group-hover:scale-[1.03] transition-transform duration-300"
                      onerror={() => markThumbBroken(ep.id)}
                    />
                  {:else}
                    <img
                      src={thumbUrl}
                      alt={displayTitle(ep)}
                      loading="lazy"
                      class="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      onerror={() => markThumbBroken(ep.id)}
                    />
                  {/if}
                {:else}
                  <!-- Clean Empty / Blank Project Preview -->
                  <div class="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#131620] to-[#0b0d12]">
                    <div
                      class="rounded border border-white/15 bg-white/[0.03] flex items-center justify-center text-zinc-600 {ep.format === '16x9'
                        ? 'w-14 h-8'
                        : 'w-8 h-12'}"
                    >
                      <Film class="w-4 h-4" />
                    </div>
                    <span class="text-[10px] text-zinc-500">
                      {ep.sceneCount === 0 ? "Blank Project" : "No visual media yet"}
                    </span>
                  </div>
                {/if}

                <!-- Subtle hover overlay -->
                <div class="absolute inset-0 z-20 bg-gradient-to-t from-black/75 via-transparent to-black/35 opacity-80 group-hover:opacity-100 transition-opacity pointer-events-none"></div>

                <!-- Format Pill (Top Left) -->
                <div class="absolute top-2 left-2 z-30 px-1.5 py-0.5 rounded bg-black/70 backdrop-blur-xs border border-white/12 text-[10px] font-semibold mono-num text-zinc-200 flex items-center gap-1">
                  {#if ep.format === "16x9"}
                    <Monitor class="w-2.5 h-2.5 text-amber-300" />
                    <span>16:9</span>
                  {:else}
                    <Smartphone class="w-2.5 h-2.5 text-amber-300" />
                    <span>9:16</span>
                  {/if}
                </div>

                <!-- Card Hover Actions (Top Right) -->
                <div class="absolute top-2 right-2 z-30 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                  <button
                    type="button"
                    class="p-1.5 rounded-lg bg-black/70 hover:bg-amber-400/85 border border-white/12 text-zinc-300 hover:text-zinc-950 transition cursor-pointer"
                    title="Duplicate project"
                    onclick={(e) => {
                      e.stopPropagation();
                      void editor.duplicateEpisode(ep.id);
                    }}
                  >
                    <Copy class="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    class="p-1.5 rounded-lg bg-black/70 hover:bg-rose-500/80 border border-white/12 text-zinc-300 hover:text-white transition cursor-pointer"
                    title="Delete project"
                    onclick={(e) => {
                      e.stopPropagation();
                      deleteTarget = ep;
                    }}
                  >
                    <Trash2 class="w-3 h-3" />
                  </button>
                </div>

                <!-- Duration Badge (Bottom Right) -->
                {#if ep.duration > 0}
                  <div class="absolute bottom-2 right-2 z-30 px-1.5 py-0.5 rounded bg-black/75 border border-white/10 text-[10px] font-medium mono-num text-zinc-100">
                    {formatDuration(ep.duration)}
                  </div>
                {/if}

                <!-- Active / Open Badge (Bottom Left) -->
                {#if editor.episode?.episodeId === ep.id}
                  <div class="absolute bottom-2 left-2 z-30 px-1.5 py-0.5 rounded bg-amber-400 text-zinc-950 text-[10px] font-bold">
                    Open
                  </div>
                {/if}
              </div>

              <!-- Card Details -->
              <div class="p-3.5 flex-1 flex flex-col justify-between gap-3">
                <div class="space-y-1">
                  <div
                    class="text-sm font-semibold text-zinc-100 group-hover:text-amber-200 transition truncate"
                    dir="auto"
                    title={displayTitle(ep)}
                  >
                    {displayTitle(ep)}
                  </div>
                  <div class="text-[11px] text-zinc-500 truncate mono-num" title={ep.id}>
                    {ep.id}
                  </div>
                </div>

                <div class="space-y-2.5">
                  <!-- Profile + Asset Indicators -->
                  <div class="flex items-center justify-between gap-2">
                    <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/8 text-[10px] text-zinc-300 truncate max-w-[140px]">
                      <span
                        class="w-1.5 h-1.5 rounded-full shrink-0"
                        style:background-color={getProfileAccent(ep.profileId)}
                      ></span>
                      <span class="truncate">{getProfileName(ep.profileId)}</span>
                    </span>

                    <div class="flex items-center gap-1.5 text-zinc-500 shrink-0">
                      {#if ep.exportCount > 0}
                        <button
                          type="button"
                          class="px-1.5 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/30 border border-sky-400/30 text-sky-300 text-[10px] mono-num flex items-center gap-1 cursor-pointer transition"
                          title={`View ${ep.exportCount} exported file${ep.exportCount === 1 ? "" : "s"} for this project`}
                          onclick={(e) => {
                            e.stopPropagation();
                            openProjectExports(ep.id);
                          }}
                        >
                          <Play class="w-2.5 h-2.5 fill-current" />
                          <span>{ep.exportCount}</span>
                        </button>
                      {/if}
                      <span
                        class={ep.hasAudio ? "text-emerald-400" : "text-zinc-700"}
                        title={ep.hasAudio ? "Voiceover audio loaded" : "No audio"}
                      >
                        <FileAudio class="w-3.5 h-3.5" />
                      </span>
                      <span
                        class={ep.hasSrt ? "text-sky-400" : "text-zinc-700"}
                        title={ep.hasSrt ? "SRT captions script loaded" : "No SRT"}
                      >
                        <FileText class="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>

                  <!-- Scene Fill Bar + Last Modified -->
                  <div class="space-y-1.5">
                    {#if ep.sceneCount > 0}
                      <div class="w-full h-1 rounded-full bg-white/8 overflow-hidden">
                        <div
                          class="h-full rounded-full transition-all {progressPct === 100
                            ? 'bg-emerald-400'
                            : 'bg-amber-400'}"
                          style:width={`${progressPct}%`}
                        ></div>
                      </div>
                    {/if}
                    <div class="flex items-center justify-between text-[10px] text-zinc-500">
                      <span class="mono-num">
                        {#if ep.sceneCount === 0}
                          Blank timeline
                        {:else}
                          {ep.filledSceneCount}/{ep.sceneCount} scenes
                        {/if}
                      </span>
                      <span class="flex items-center gap-1">
                        <Clock class="w-2.5 h-2.5" />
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
        <!-- Premiere-style List View -->
        <div class="bg-[#13161e] border border-white/10 rounded-xl overflow-hidden">
          <div class="grid grid-cols-[minmax(220px,2fr)_80px_80px_110px_90px_110px_72px] gap-3 px-4 py-2.5 border-b border-white/8 bg-[#10121a] text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            <div>Project</div>
            <div>Format</div>
            <div>Duration</div>
            <div>Scenes</div>
            <div>Assets</div>
            <div>Modified</div>
            <div></div>
          </div>

          <div class="divide-y divide-white/6">
            {#each filteredEpisodes as ep (ep.id)}
              {@const thumbUrl = getThumbnailUrl(ep)}
              {@const lastAct = activityTimestamp(ep)}
              <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
              <div
                class="group grid grid-cols-[minmax(220px,2fr)_80px_80px_110px_90px_110px_72px] gap-3 px-4 py-2.5 items-center hover:bg-white/[0.04] transition cursor-pointer"
                onclick={() => editor.openEpisode(ep.id)}
              >
                <!-- Thumb + Name -->
                <div class="flex items-center gap-3 min-w-0">
                  <div class="w-14 h-8 rounded bg-[#0a0c10] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                    {#if thumbUrl}
                      <img
                        src={thumbUrl}
                        alt=""
                        loading="lazy"
                        class="w-full h-full object-cover"
                        onerror={() => markThumbBroken(ep.id)}
                      />
                    {:else}
                      <Film class="w-3.5 h-3.5 text-zinc-600" />
                    {/if}
                  </div>
                  <div class="min-w-0">
                    <div class="text-xs font-semibold text-zinc-100 group-hover:text-amber-200 transition truncate" dir="auto">
                      {displayTitle(ep)}
                    </div>
                    <div class="text-[10px] text-zinc-500 truncate mono-num flex items-center gap-1.5">
                      <span class="truncate">{ep.id}</span>
                      <span class="text-zinc-700">·</span>
                      <span class="text-zinc-400 truncate">{getProfileName(ep.profileId)}</span>
                    </div>
                  </div>
                </div>

                <!-- Format -->
                <div class="text-xs mono-num text-zinc-300 flex items-center gap-1">
                  {#if ep.format === "16x9"}
                    <Monitor class="w-3 h-3 text-amber-300" />
                    <span>16:9</span>
                  {:else}
                    <Smartphone class="w-3 h-3 text-amber-300" />
                    <span>9:16</span>
                  {/if}
                </div>

                <!-- Duration -->
                <div class="text-xs mono-num text-zinc-300">
                  {formatDuration(ep.duration)}
                </div>

                <!-- Scenes -->
                <div class="text-xs mono-num text-zinc-400">
                  {#if ep.sceneCount === 0}
                    <span class="text-zinc-500">Blank</span>
                  {:else}
                    {ep.filledSceneCount}/{ep.sceneCount}
                  {/if}
                </div>

                <!-- Assets -->
                <div class="flex items-center gap-2">
                  {#if ep.exportCount > 0}
                    <button
                      type="button"
                      class="px-1.5 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/30 border border-sky-400/30 text-sky-300 text-[10px] mono-num flex items-center gap-1 cursor-pointer transition"
                      title={`View ${ep.exportCount} exported file${ep.exportCount === 1 ? "" : "s"}`}
                      onclick={(e) => {
                        e.stopPropagation();
                        openProjectExports(ep.id);
                      }}
                    >
                      <Play class="w-2.5 h-2.5 fill-current" />
                      <span>{ep.exportCount}</span>
                    </button>
                  {/if}
                  <span class={ep.hasAudio ? "text-emerald-400" : "text-zinc-700"} title="Audio">
                    <FileAudio class="w-3.5 h-3.5" />
                  </span>
                  <span class={ep.hasSrt ? "text-sky-400" : "text-zinc-700"} title="SRT">
                    <FileText class="w-3.5 h-3.5" />
                  </span>
                </div>

                <!-- Modified -->
                <div class="text-xs text-zinc-400">
                  {formatRelativeTime(lastAct, ep.createdAt)}
                </div>

                <!-- Row Actions -->
                <div class="flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition">
                  <button
                    type="button"
                    class="p-1.5 rounded-md text-zinc-500 hover:text-amber-300 hover:bg-amber-400/15 transition cursor-pointer"
                    title="Duplicate project"
                    onclick={(e) => {
                      e.stopPropagation();
                      void editor.duplicateEpisode(ep.id);
                    }}
                  >
                    <Copy class="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    class="p-1.5 rounded-md text-zinc-500 hover:text-rose-300 hover:bg-rose-500/15 transition cursor-pointer"
                    title="Delete project"
                    onclick={(e) => {
                      e.stopPropagation();
                      deleteTarget = ep;
                    }}
                  >
                    <Trash2 class="w-3.5 h-3.5" />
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
    class="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget && !deleting) deleteTarget = null;
    }}
  >
    <div class="w-full max-w-sm bg-[#161922] border border-white/15 rounded-2xl shadow-2xl p-5 space-y-4">
      <div class="space-y-1.5">
        <h3 class="text-sm font-bold text-white">Delete Project?</h3>
        <p class="text-xs text-zinc-400 leading-relaxed">
          This will permanently remove the project folder
          <span class="text-zinc-200 mono-num font-medium">{deleteTarget.id}</span>
          and its assets from disk.
        </p>
      </div>
      <div class="flex justify-end gap-2 pt-1">
        <button
          type="button"
          class="px-3.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-xs text-zinc-300 cursor-pointer"
          disabled={deleting}
          onclick={() => (deleteTarget = null)}
        >
          Cancel
        </button>
        <button
          type="button"
          class="px-3.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-semibold text-xs cursor-pointer disabled:opacity-40"
          disabled={deleting}
          onclick={confirmDelete}
        >
          {deleting ? "Deleting..." : "Delete Project"}
        </button>
      </div>
    </div>
  </div>
{/if}
