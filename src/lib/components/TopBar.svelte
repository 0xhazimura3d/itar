<script lang="ts">
  import { open } from "@tauri-apps/plugin-dialog";
  import {
    Download,
    Film,
    FolderOpen,
    Home,
    Monitor,
    Palette,
    Plus,
    Redo2,
    Save,
    Shield,
    Smartphone,
    Undo2
  } from "lucide-svelte";
  import { pathBasename } from "../api";
  import { editor } from "../editor.svelte";
  import { handleTitlebarMouseDown, windowChrome } from "../windowChrome.svelte";
  import Select from "./ui/Select.svelte";
  import WindowControls from "./ui/WindowControls.svelte";

  let episodeOptions = $derived(
    (editor.workspace?.episodes ?? []).map((ep) => ({
      value: ep.id,
      label: ep.id,
      hint: `${ep.format} · ${ep.filledSceneCount}/${ep.sceneCount}`
    }))
  );

  let profileOptions = $derived(
    (editor.workspace?.profiles ?? []).map((prof) => ({
      value: prof.id,
      label: prof.name,
      dotColor: prof.color?.accentPrimary || "#f5c518"
    }))
  );

  async function pickWorkspace() {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Select Itar Workspace Folder"
      });
      if (typeof selected === "string" && selected) {
        await editor.init(selected);
      }
    } catch (e) {
      editor.errorMessage = `Workspace picker failed: ${e}`;
    }
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<header
  class="h-10 pl-2.5 {windowChrome.isTauri ? 'pr-0' : 'pr-2.5'} bg-[#12141b] border-b border-white/10 flex items-center justify-between gap-2 shrink-0 select-none"
  onmousedown={handleTitlebarMouseDown}
>
  <!-- Left: Home + Brand + Workspace + Episode Switcher -->
  <div class="flex items-center gap-1.5 min-w-0">
    <button
      class="p-1.5 rounded-md bg-white/5 hover:bg-amber-400/20 hover:text-amber-300 text-zinc-300 border border-white/10 transition cursor-pointer shrink-0"
      onclick={() => editor.goHome()}
      title="Home — Recent Projects"
    >
      <Home class="w-3.5 h-3.5" />
    </button>

    <button
      class="flex items-center gap-1.5 pr-2 border-r border-white/10 hover:opacity-90 transition cursor-pointer shrink-0"
      onclick={() => editor.goHome()}
      title="Back to Home Screen"
    >
      <img
        src="/itar-icon.png"
        alt="إطار — Itar"
        class="w-6 h-6 rounded-md shadow-md shadow-amber-500/15 ring-1 ring-amber-400/30 object-cover"
      />
      <div class="hidden sm:flex items-baseline gap-1 leading-none">
        <span class="font-bold text-xs text-amber-300 rtl-input">إطار</span>
        <span class="text-[11px] font-semibold tracking-wide text-zinc-400">Itar</span>
      </div>
    </button>

    <button
      class="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-xs text-zinc-300 flex items-center gap-1.5 cursor-pointer max-w-[150px]"
      onclick={pickWorkspace}
      title={editor.workspace?.workspacePath || "Open Workspace Folder"}
    >
      <FolderOpen class="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span class="truncate">
        {pathBasename(editor.workspace?.workspacePath, "Workspace")}
      </span>
    </button>

    {#if editor.workspace}
      <Select
        value={editor.episode?.episodeId || ""}
        options={episodeOptions}
        onchange={(id) => {
          if (id) editor.openEpisode(id);
        }}
        placeholder="No episodes yet"
        size="xs"
        fullWidth={false}
        minMenuWidth={260}
        class="max-w-[200px] min-w-[130px]"
        title="Switch project"
      />
    {/if}

    <button
      class="px-2 py-1 rounded bg-white/6 hover:bg-amber-500/20 hover:text-amber-200 text-xs text-zinc-200 flex items-center gap-1 cursor-pointer border border-white/10"
      onclick={() => (editor.newProjectModalOpen = true)}
      title="Create new blank project (Ctrl+N)"
    >
      <Plus class="w-3.5 h-3.5" />
      <span class="hidden md:inline">New</span>
    </button>
  </div>

  <!-- Center: Format + Template Selector + Safe Zones -->
  {#if editor.storyboard}
    <div class="flex items-center gap-1.5">
      <!-- 9:16 vs 16:9 -->
      <div class="flex items-center bg-[#191c24] rounded-md p-0.5 border border-white/10 text-xs">
        <button
          class="px-1.5 py-0.5 rounded flex items-center gap-1 cursor-pointer transition {editor.storyboard.format === '9x16'
            ? 'bg-amber-400 text-zinc-950 font-semibold'
            : 'text-zinc-400 hover:text-white'}"
          onclick={() => editor.setFormat("9x16")}
          title="Shorts / Reels / TikTok (1080×1920)"
        >
          <Smartphone class="w-3 h-3" />
          <span>9:16</span>
        </button>
        <button
          class="px-1.5 py-0.5 rounded flex items-center gap-1 cursor-pointer transition {editor.storyboard.format === '16x9'
            ? 'bg-amber-400 text-zinc-950 font-semibold'
            : 'text-zinc-400 hover:text-white'}"
          onclick={() => editor.setFormat("16x9")}
          title="YouTube Widescreen (1920×1080)"
        >
          <Monitor class="w-3 h-3" />
          <span>16:9</span>
        </button>
      </div>

      <!-- Brand Profile Switcher + Profile Studio Shortcut -->
      <div class="flex items-center gap-1">
        {#if profileOptions.length > 0}
          <Select
            value={editor.storyboard.profileId}
            options={profileOptions}
            onchange={(id) => editor.setProfile(id)}
            size="xs"
            fullWidth={false}
            minMenuWidth={180}
            class="max-w-[165px]"
            title="Switch visual brand template"
          />
        {/if}
        <button
          type="button"
          class="p-1.5 rounded bg-white/5 hover:bg-amber-400/20 text-zinc-300 hover:text-amber-300 border border-white/10 transition cursor-pointer"
          onclick={() => editor.openProfileStudio(editor.storyboard?.profileId)}
          title="Open Brand Profile Studio (Create & Edit Profiles)"
        >
          <Palette class="w-3.5 h-3.5" />
        </button>
      </div>

      <button
        class="px-2 py-1 rounded text-xs flex items-center gap-1 cursor-pointer border transition {editor.storyboard.settings.showSafeZones
          ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
          : 'bg-white/5 text-zinc-400 border-transparent hover:text-white'}"
        onclick={() =>
          editor.storyboard &&
          editor.updateSettings({ showSafeZones: !editor.storyboard.settings.showSafeZones })}
        title="Toggle TikTok/Reels/YouTube Safe Zone overlay"
      >
        <Shield class="w-3.5 h-3.5" />
        <span class="hidden xl:inline">Safe Zones</span>
      </button>

      {#if (editor.episode?.exportFiles.length ?? 0) > 0}
        <button
          type="button"
          class="px-2 py-1 rounded text-xs flex items-center gap-1 cursor-pointer border transition {editor.activeLeftTab === 'exports'
            ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
            : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10'}"
          onclick={() => {
            editor.previewingThumbnail = false;
            editor.activeLeftTab = "exports";
          }}
          title="Browse exported videos & thumbnails for this project"
        >
          <Film class="w-3.5 h-3.5 text-sky-300" />
          <span class="mono-num">{editor.episode?.exportFiles.length}</span>
          <span class="hidden 2xl:inline">Exports</span>
        </button>
      {/if}
    </div>
  {/if}

  <!-- Right: Undo/Redo, Save, Export + Integrated Window Controls -->
  <div class="flex items-center gap-1 h-full shrink-0">
    <button
      class="p-1.5 rounded hover:bg-white/10 text-zinc-300 disabled:opacity-30 cursor-pointer"
      disabled={!editor.canUndo}
      onclick={() => editor.undo()}
      title="Undo (Ctrl+Z)"
    >
      <Undo2 class="w-3.5 h-3.5" />
    </button>
    <button
      class="p-1.5 rounded hover:bg-white/10 text-zinc-300 disabled:opacity-30 cursor-pointer"
      disabled={!editor.canRedo}
      onclick={() => editor.redo()}
      title="Redo (Ctrl+Shift+Z)"
    >
      <Redo2 class="w-3.5 h-3.5" />
    </button>

    <button
      class="px-2 py-1 rounded text-xs flex items-center gap-1.5 cursor-pointer border transition {editor.dirty
        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
        : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white'}"
      onclick={() => editor.saveNow()}
      title="Save storyboard.json (Ctrl+S)"
    >
      <Save class="w-3.5 h-3.5" />
      <span>{editor.saving ? "Saving..." : editor.dirty ? "Save*" : "Saved"}</span>
    </button>

    <button
      class="px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs flex items-center gap-1.5 shadow cursor-pointer disabled:opacity-40 transition"
      disabled={!editor.storyboard}
      onclick={() => (editor.exportModalOpen = true)}
    >
      <Download class="w-3.5 h-3.5" />
      <span>Export MP4</span>
    </button>

    <WindowControls />
  </div>
</header>
