<script lang="ts">
  import { Film, LayoutTemplate, Monitor, Plus, Smartphone, X } from "lucide-svelte";
  import { pathBasename } from "../api";
  import { editor } from "../editor.svelte";
  import Select from "./ui/Select.svelte";

  let profileOptions = $derived(
    (editor.workspace?.profiles ?? []).map((p) => ({
      value: p.id,
      label: p.name,
      dotColor: p.color?.accentPrimary || "#f5c518"
    }))
  );

  let nameInputEl: HTMLInputElement | undefined = $state();
  let projectName = $state("");
  let format = $state<"9x16" | "16x9">("9x16");
  let fps = $state<24 | 30 | 60>(30);
  let profileId = $state("");
  let blankTimeline = $state(true);
  let submitting = $state(false);

  $effect(() => {
    if (editor.newProjectModalOpen) {
      projectName = "";
      format = editor.storyboard?.format ?? "9x16";
      fps = 30;
      blankTimeline = true;
      submitting = false;
      const profiles = editor.workspace?.profiles ?? [];
      const currentProfId = editor.storyboard?.profileId;
      profileId =
        (currentProfId && profiles.some((p) => p.id === currentProfId) ? currentProfId : "") ||
        profiles[0]?.id ||
        editor.activeProfile.id;

      // Focus input on next tick
      queueMicrotask(() => {
        nameInputEl?.focus();
      });
    }
  });

  function close() {
    if (submitting) return;
    editor.newProjectModalOpen = false;
  }

  async function submit() {
    if (submitting) return;
    submitting = true;
    try {
      const slug = projectName.trim() || "untitled-project";
      editor.newProjectModalOpen = false;
      await editor.createNewEpisode(slug, format, profileId, {
        blank: blankTimeline,
        fps
      });
    } finally {
      submitting = false;
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!editor.newProjectModalOpen) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  }
</script>

<svelte:window onkeydown={onKeyDown} />

{#if editor.newProjectModalOpen}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div
    class="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget) close();
    }}
  >
    <div
      class="w-full max-w-lg bg-[#19191b] border border-[#ededed]/[0.12] rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.65)] overflow-hidden"
    >
      <!-- Header -->
      <div class="px-6 py-4 border-b border-[#ededed]/[0.08] flex items-center justify-between bg-[#141415]">
        <div>
          <h2 class="text-sm font-medium text-[#ededed] leading-tight">New project</h2>
          <p class="text-[11px] text-[#85858b] mt-0.5">
            Saved in <span class="text-[#a1a1a6] mono-num">{pathBasename(editor.workspace?.workspacePath, "workspace")}/projects</span>
          </p>
        </div>
        <button
          class="w-7 h-7 flex items-center justify-center rounded-md text-[#85858b] hover:text-[#ededed] hover:bg-[#232325] transition-colors duration-150 cursor-pointer"
          onclick={close}
          title="Close (Esc)"
        >
          <X class="w-4 h-4" strokeWidth={1.6} />
        </button>
      </div>

      <!-- Body -->
      <div class="p-6 space-y-5">
        <!-- Project Name -->
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-[#a1a1a6] block" for="new-proj-name">
            Project name
          </label>
          <input
            bind:this={nameInputEl}
            id="new-proj-name"
            type="text"
            placeholder="untitled-project"
            class="w-full h-9 bg-[#141415] border border-[#ededed]/[0.1] rounded-lg px-3 text-sm text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[#f0be2e]/60 transition-colors duration-150"
            bind:value={projectName}
            onkeydown={(e) => e.key === "Enter" && submit()}
          />
        </div>

        <!-- Aspect Ratio / Format -->
        <div class="space-y-2">
          <span class="text-xs font-medium text-[#a1a1a6] block">Sequence format</span>
          <div class="grid grid-cols-2 gap-3">
            <button
              type="button"
              class="p-3 rounded-xl border text-left transition-colors duration-150 cursor-pointer flex items-center gap-3 {format === '9x16'
                ? 'bg-[#232325] border-[#f0be2e]/60 text-[#ededed]'
                : 'bg-[#141415] border-[#ededed]/[0.08] text-[#a1a1a6] hover:border-[#ededed]/[0.18] hover:text-[#ededed]'}"
              onclick={() => (format = "9x16")}
            >
              <div
                class="w-7 h-10 rounded border flex items-center justify-center shrink-0 {format === '9x16'
                  ? 'border-[#f0be2e]/60 bg-[#19191b] text-[#f0be2e]'
                  : 'border-[#ededed]/[0.12] bg-[#19191b] text-[#85858b]'}"
              >
                <Smartphone class="w-3.5 h-3.5" strokeWidth={1.6} />
              </div>
              <div class="min-w-0">
                <div class="text-xs font-medium text-[#ededed]">9:16 Vertical</div>
                <div class="text-[11px] text-[#a1a1a6] mono-num">1080 × 1920</div>
                <div class="text-[11px] text-[#85858b]">Shorts · Reels · TikTok</div>
              </div>
            </button>

            <button
              type="button"
              class="p-3 rounded-xl border text-left transition-colors duration-150 cursor-pointer flex items-center gap-3 {format === '16x9'
                ? 'bg-[#232325] border-[#f0be2e]/60 text-[#ededed]'
                : 'bg-[#141415] border-[#ededed]/[0.08] text-[#a1a1a6] hover:border-[#ededed]/[0.18] hover:text-[#ededed]'}"
              onclick={() => (format = "16x9")}
            >
              <div
                class="w-10 h-7 rounded border flex items-center justify-center shrink-0 {format === '16x9'
                  ? 'border-[#f0be2e]/60 bg-[#19191b] text-[#f0be2e]'
                  : 'border-[#ededed]/[0.12] bg-[#19191b] text-[#85858b]'}"
              >
                <Monitor class="w-3.5 h-3.5" strokeWidth={1.6} />
              </div>
              <div class="min-w-0">
                <div class="text-xs font-medium text-[#ededed]">16:9 Widescreen</div>
                <div class="text-[11px] text-[#a1a1a6] mono-num">1920 × 1080</div>
                <div class="text-[11px] text-[#85858b]">YouTube · Landscape</div>
              </div>
            </button>
          </div>
        </div>

        <!-- Frame Rate + Brand Profile -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="space-y-1.5">
            <span class="text-xs font-medium text-[#a1a1a6] block">Frame rate</span>
            <div class="h-9 grid grid-cols-3 gap-1 bg-[#141415] p-1 rounded-lg border border-[#ededed]/[0.1]">
              {#each [24, 30, 60] as rate}
                <button
                  type="button"
                  class="rounded-md text-xs font-medium mono-num transition-colors duration-150 cursor-pointer {fps === rate
                    ? 'bg-[#232325] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'text-[#85858b] hover:text-[#ededed]'}"
                  onclick={() => (fps = rate as 24 | 30 | 60)}
                >
                  {rate} fps
                </button>
              {/each}
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-[#a1a1a6] block" for="new-proj-profile">
              Brand profile
            </label>
            {#if profileOptions.length > 0}
              <Select
                id="new-proj-profile"
                bind:value={profileId}
                options={profileOptions}
                size="md"
                title="Select brand profile"
              />
            {:else}
              <div class="h-9 px-3 flex items-center rounded-lg bg-[#141415] border border-[#ededed]/[0.1] text-xs text-[#85858b]">
                Default cinematic
              </div>
            {/if}
          </div>
        </div>

        <!-- Timeline Mode -->
        <div class="space-y-2">
          <span class="text-xs font-medium text-[#a1a1a6] block">Starting timeline</span>
          <div class="grid grid-cols-2 gap-3">
            <button
              type="button"
              class="p-3 rounded-xl border text-left transition-colors duration-150 cursor-pointer flex items-start gap-2.5 {blankTimeline
                ? 'bg-[#232325] border-[#f0be2e]/60 text-[#ededed]'
                : 'bg-[#141415] border-[#ededed]/[0.08] text-[#a1a1a6] hover:border-[#ededed]/[0.18]'}"
              onclick={() => (blankTimeline = true)}
            >
              <LayoutTemplate class="w-4 h-4 mt-0.5 shrink-0 {blankTimeline ? 'text-[#f0be2e]' : 'text-[#85858b]'}" strokeWidth={1.6} />
              <div>
                <div class="text-xs font-medium text-[#ededed]">Blank timeline</div>
                <div class="text-[11px] text-[#85858b]">Start from an empty canvas</div>
              </div>
            </button>

            <button
              type="button"
              class="p-3 rounded-xl border text-left transition-colors duration-150 cursor-pointer flex items-start gap-2.5 {!blankTimeline
                ? 'bg-[#232325] border-[#f0be2e]/60 text-[#ededed]'
                : 'bg-[#141415] border-[#ededed]/[0.08] text-[#a1a1a6] hover:border-[#ededed]/[0.18]'}"
              onclick={() => (blankTimeline = false)}
            >
              <Film class="w-4 h-4 mt-0.5 shrink-0 {!blankTimeline ? 'text-[#f0be2e]' : 'text-[#85858b]'}" strokeWidth={1.6} />
              <div>
                <div class="text-xs font-medium text-[#ededed]">Starter media slot</div>
                <div class="text-[11px] text-[#85858b]">Includes one 5s opening scene</div>
              </div>
            </button>
          </div>
        </div>
      </div>

      <!-- Footer -->
      <div class="px-6 py-4 bg-[#141415] border-t border-[#ededed]/[0.08] flex items-center justify-end gap-2">
        <button
          type="button"
          class="h-9 px-3.5 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.08] text-xs text-[#ededed] transition-colors duration-150 cursor-pointer"
          onclick={close}
        >
          Cancel
        </button>
        <button
          type="button"
          class="h-9 px-4 rounded-lg bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-semibold text-xs flex items-center gap-1.5 transition-colors duration-150 cursor-pointer disabled:opacity-40"
          disabled={submitting}
          onclick={submit}
        >
          <Plus class="w-3.5 h-3.5" strokeWidth={2} />
          <span>{blankTimeline ? "Create blank project" : "Create project"}</span>
        </button>
      </div>
    </div>
  </div>
{/if}
