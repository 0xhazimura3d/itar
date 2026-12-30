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
      dotColor: prof.color?.accentPrimary || "#f0be2e"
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
  class="h-11 pl-3 {windowChrome.isTauri ? 'pr-0' : 'pr-3'} bg-[#141415] border-b border-[#ededed]/[0.08] flex items-center justify-between gap-3 shrink-0 select-none"
  onmousedown={handleTitlebarMouseDown}
>
  <!-- Zone 1: Home + Brand + Workspace + Project -->
  <div class="flex items-center gap-1.5 min-w-0">
    <button
      class="w-7 h-7 rounded-md bg-[#19191b] hover:bg-[#232325] text-[#a1a1a6] hover:text-[#ededed] border border-[#ededed]/[0.08] flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0"
      onclick={() => editor.goHome()}
      title="Home — Recent projects"
    >
      <Home class="w-3.5 h-3.5" strokeWidth={1.6} />
    </button>

    <button
      class="flex items-center gap-2 px-1.5 h-7 rounded-md hover:bg-[#19191b] transition-colors duration-150 cursor-pointer shrink-0"
      onclick={() => editor.goHome()}
      title="Back to Home"
    >
      <img
        src="/itar-icon.png"
        alt="إطار — Itar"
        class="w-5 h-5 rounded border border-[#ededed]/[0.1] object-cover"
      />
      <div class="hidden sm:flex items-baseline gap-1 leading-none">
        <span class="font-medium text-[13px] text-[#ededed] rtl-input">إطار</span>
        <span class="text-xs text-[#85858b]">Itar</span>
      </div>
    </button>

    <div class="h-4 w-px bg-[#ededed]/[0.08] mx-0.5 shrink-0"></div>

    <button
      class="h-7 px-2 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#a1a1a6] hover:text-[#ededed] flex items-center gap-1.5 transition-colors duration-150 cursor-pointer max-w-[140px]"
      onclick={pickWorkspace}
      title={editor.workspace?.workspacePath || "Open workspace folder"}
    >
      <FolderOpen class="w-3.5 h-3.5 text-[#85858b] shrink-0" strokeWidth={1.6} />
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
        placeholder="No projects"
        size="xs"
        fullWidth={false}
        minMenuWidth={260}
        class="max-w-[200px] min-w-[130px]"
        title="Switch project"
      />
    {/if}

    <button
      class="h-7 px-2 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#ededed] flex items-center gap-1 transition-colors duration-150 cursor-pointer shrink-0"
      onclick={() => (editor.newProjectModalOpen = true)}
      title="New blank project (Ctrl+N)"
    >
      <Plus class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
      <span class="hidden md:inline">New</span>
    </button>
  </div>

  <!-- Zone 2: Canvas Format + Brand Profile + Overlays -->
  {#if editor.storyboard}
    <div class="flex items-center gap-2">
      <!-- 9:16 vs 16:9 -->
      <div class="h-7 flex items-center bg-[#19191b] rounded-md p-0.5 border border-[#ededed]/[0.08] text-xs">
        <button
          class="h-6 px-2 rounded flex items-center gap-1 cursor-pointer transition-colors duration-150 mono-num {editor.storyboard.format === '9x16'
            ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
            : 'text-[#85858b] hover:text-[#ededed]'}"
          onclick={() => editor.setFormat("9x16")}
          title="Shorts / Reels / TikTok (1080×1920)"
        >
          <Smartphone class="w-3 h-3 {editor.storyboard.format === '9x16' ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
          <span>9:16</span>
        </button>
        <button
          class="h-6 px-2 rounded flex items-center gap-1 cursor-pointer transition-colors duration-150 mono-num {editor.storyboard.format === '16x9'
            ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
            : 'text-[#85858b] hover:text-[#ededed]'}"
          onclick={() => editor.setFormat("16x9")}
          title="YouTube Widescreen (1920×1080)"
        >
          <Monitor class="w-3 h-3 {editor.storyboard.format === '16x9' ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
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
            minMenuWidth={188}
            class="max-w-[168px]"
            title="Switch brand profile"
          />
        {/if}
        <button
          type="button"
          class="w-7 h-7 rounded-md bg-[#19191b] hover:bg-[#232325] text-[#a1a1a6] hover:text-[#ededed] border border-[#ededed]/[0.08] flex items-center justify-center transition-colors duration-150 cursor-pointer"
          onclick={() => editor.openProfileStudio(editor.storyboard?.profileId)}
          title="Open Brand Profile Studio"
        >
          <Palette class="w-3.5 h-3.5" strokeWidth={1.6} />
        </button>
      </div>

      <button
        class="h-7 px-2 rounded-md text-xs flex items-center gap-1.5 cursor-pointer border transition-colors duration-150 {editor.storyboard.settings.showSafeZones
          ? 'bg-[#232325] text-[#ededed] border-[#f0be2e]/45'
          : 'bg-transparent text-[#85858b] border-transparent hover:bg-[#19191b] hover:text-[#ededed]'}"
        onclick={() =>
          editor.storyboard &&
          editor.updateSettings({ showSafeZones: !editor.storyboard.settings.showSafeZones })}
        title="Toggle safe zone guides"
      >
        <Shield class="w-3.5 h-3.5 {editor.storyboard.settings.showSafeZones ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
        <span class="hidden xl:inline">Safe zones</span>
      </button>

      {#if (editor.episode?.exportFiles.length ?? 0) > 0}
        <button
          type="button"
          class="h-7 px-2 rounded-md text-xs flex items-center gap-1.5 cursor-pointer border transition-colors duration-150 {editor.activeLeftTab === 'exports'
            ? 'bg-[#232325] text-[#ededed] border-[#ededed]/[0.14]'
            : 'bg-[#19191b] text-[#a1a1a6] border-[#ededed]/[0.08] hover:bg-[#232325] hover:text-[#ededed]'}"
          onclick={() => {
            editor.previewingThumbnail = false;
            editor.activeLeftTab = "exports";
          }}
          title="Browse exported files"
        >
          <Film class="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.6} />
          <span class="mono-num">{editor.episode?.exportFiles.length}</span>
          <span class="hidden 2xl:inline">Exports</span>
        </button>
      {/if}
    </div>
  {/if}

  <!-- Zone 3: Undo/Redo, Save, Primary Export + Window Controls -->
  <div class="flex items-center gap-1.5 h-full shrink-0">
    <div class="flex items-center gap-0.5">
      <button
        class="w-7 h-7 rounded-md hover:bg-[#232325] text-[#a1a1a6] hover:text-[#ededed] disabled:opacity-30 flex items-center justify-center transition-colors duration-150 cursor-pointer"
        disabled={!editor.canUndo}
        onclick={() => editor.undo()}
        title="Undo (Ctrl+Z)"
      >
        <Undo2 class="w-3.5 h-3.5" strokeWidth={1.6} />
      </button>
      <button
        class="w-7 h-7 rounded-md hover:bg-[#232325] text-[#a1a1a6] hover:text-[#ededed] disabled:opacity-30 flex items-center justify-center transition-colors duration-150 cursor-pointer"
        disabled={!editor.canRedo}
        onclick={() => editor.redo()}
        title="Redo (Ctrl+Shift+Z)"
      >
        <Redo2 class="w-3.5 h-3.5" strokeWidth={1.6} />
      </button>
    </div>

    <div class="h-4 w-px bg-[#ededed]/[0.08] shrink-0"></div>

    <button
      class="h-7 px-2.5 rounded-md text-xs flex items-center gap-1.5 cursor-pointer border transition-colors duration-150 {editor.dirty
        ? 'bg-[#19191b] text-[#ededed] border-[#ededed]/[0.14] hover:bg-[#232325]'
        : 'bg-transparent text-[#85858b] border-transparent hover:bg-[#19191b] hover:text-[#ededed]'}"
      onclick={() => editor.saveNow()}
      title="Save storyboard (Ctrl+S)"
    >
      {#if editor.dirty}
        <span class="w-1.5 h-1.5 rounded-full bg-[#4cc38a] shrink-0"></span>
      {:else}
        <Save class="w-3.5 h-3.5" strokeWidth={1.6} />
      {/if}
      <span>{editor.saving ? "Saving" : editor.dirty ? "Save" : "Saved"}</span>
    </button>

    <button
      class="h-7 px-3 rounded-md bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors duration-150"
      disabled={!editor.storyboard}
      onclick={() => (editor.exportModalOpen = true)}
    >
      <Download class="w-3.5 h-3.5" strokeWidth={1.8} />
      <span>Export MP4</span>
    </button>

    <WindowControls />
  </div>
</header>
