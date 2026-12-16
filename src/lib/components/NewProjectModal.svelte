<script lang="ts">
  import { Film, Monitor, Plus, Smartphone, Sparkles, X } from "lucide-svelte";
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
    class="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget) close();
    }}
  >
    <div
      class="w-full max-w-lg bg-[#141720] border border-white/14 rounded-2xl shadow-2xl overflow-hidden"
    >
      <!-- Header -->
      <div class="px-6 py-4 border-b border-white/8 flex items-center justify-between bg-[#10131a]">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
            <Plus class="w-4 h-4" />
          </div>
          <div>
            <h2 class="text-sm font-bold text-white leading-tight">New Blank Project</h2>
            <p class="text-[11px] text-zinc-400">
              Saved inside <span class="text-zinc-300 mono-num">{pathBasename(editor.workspace?.workspacePath, "workspace")}/projects</span>
            </p>
          </div>
        </div>
        <button
          class="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/8 transition cursor-pointer"
          onclick={close}
          title="Close (Esc)"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Body -->
      <div class="p-6 space-y-5">
        <!-- Project Name -->
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-zinc-300 block" for="new-proj-name">
            Project Name
          </label>
          <input
            bind:this={nameInputEl}
            id="new-proj-name"
            type="text"
            placeholder="untitled-project (optional — leave blank for default)"
            class="w-full bg-[#0d0f15] border border-white/14 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-amber-400 transition"
            bind:value={projectName}
            onkeydown={(e) => e.key === "Enter" && submit()}
          />
        </div>

        <!-- Aspect Ratio / Format -->
        <div class="space-y-2">
          <span class="text-xs font-medium text-zinc-300 block">Sequence Format</span>
          <div class="grid grid-cols-2 gap-3">
            <button
              type="button"
              class="p-3 rounded-xl border text-left transition cursor-pointer flex items-center gap-3 {format === '9x16'
                ? 'bg-amber-400/12 border-amber-400/80 text-white'
                : 'bg-[#0e1017] border-white/10 text-zinc-400 hover:border-white/20 hover:text-zinc-200'}"
              onclick={() => (format = "9x16")}
            >
              <div
                class="w-7 h-10 rounded border flex items-center justify-center shrink-0 {format === '9x16'
                  ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                  : 'border-white/20 bg-white/4 text-zinc-400'}"
              >
                <Smartphone class="w-3.5 h-3.5" />
              </div>
              <div class="min-w-0">
                <div class="text-xs font-semibold">9:16 Vertical</div>
                <div class="text-[11px] text-zinc-400 mono-num">1080 × 1920</div>
                <div class="text-[10px] text-zinc-500">Shorts · Reels · TikTok</div>
              </div>
            </button>

            <button
              type="button"
              class="p-3 rounded-xl border text-left transition cursor-pointer flex items-center gap-3 {format === '16x9'
                ? 'bg-amber-400/12 border-amber-400/80 text-white'
                : 'bg-[#0e1017] border-white/10 text-zinc-400 hover:border-white/20 hover:text-zinc-200'}"
              onclick={() => (format = "16x9")}
            >
              <div
                class="w-10 h-7 rounded border flex items-center justify-center shrink-0 {format === '16x9'
                  ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                  : 'border-white/20 bg-white/4 text-zinc-400'}"
              >
                <Monitor class="w-3.5 h-3.5" />
              </div>
              <div class="min-w-0">
                <div class="text-xs font-semibold">16:9 Widescreen</div>
                <div class="text-[11px] text-zinc-400 mono-num">1920 × 1080</div>
                <div class="text-[10px] text-zinc-500">YouTube · Landscape</div>
              </div>
            </button>
          </div>
        </div>

        <!-- Frame Rate + Brand Profile -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="space-y-1.5">
            <span class="text-xs font-medium text-zinc-300 block">Frame Rate</span>
            <div class="grid grid-cols-3 gap-1.5 bg-[#0d0f15] p-1 rounded-lg border border-white/10">
              {#each [24, 30, 60] as rate}
                <button
                  type="button"
                  class="py-1.5 rounded-md text-xs font-medium mono-num transition cursor-pointer {fps === rate
                    ? 'bg-amber-400 text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-white'}"
                  onclick={() => (fps = rate as 24 | 30 | 60)}
                >
                  {rate} fps
                </button>
              {/each}
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-zinc-300 block" for="new-proj-profile">
              Brand / Style Profile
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
              <div class="px-3 py-2 rounded-lg bg-[#0d0f15] border border-white/10 text-xs text-zinc-400">
                Default Cinematic
              </div>
            {/if}
          </div>
        </div>

        <!-- Timeline Mode -->
        <div class="space-y-2">
          <span class="text-xs font-medium text-zinc-300 block">Starting Timeline</span>
          <div class="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              class="px-3 py-2.5 rounded-lg border text-left transition cursor-pointer flex items-start gap-2.5 {blankTimeline
                ? 'bg-white/8 border-amber-400/60 text-white'
                : 'bg-[#0e1017] border-white/10 text-zinc-400 hover:border-white/20'}"
              onclick={() => (blankTimeline = true)}
            >
              <Sparkles class="w-4 h-4 mt-0.5 shrink-0 {blankTimeline ? 'text-amber-300' : 'text-zinc-500'}" />
              <div>
                <div class="text-xs font-medium">Blank Timeline</div>
                <div class="text-[10px] text-zinc-500">Clean canvas, start from scratch</div>
              </div>
            </button>

            <button
              type="button"
              class="px-3 py-2.5 rounded-lg border text-left transition cursor-pointer flex items-start gap-2.5 {!blankTimeline
                ? 'bg-white/8 border-amber-400/60 text-white'
                : 'bg-[#0e1017] border-white/10 text-zinc-400 hover:border-white/20'}"
              onclick={() => (blankTimeline = false)}
            >
              <Film class="w-4 h-4 mt-0.5 shrink-0 {!blankTimeline ? 'text-amber-300' : 'text-zinc-500'}" />
              <div>
                <div class="text-xs font-medium">Starter Media Slot</div>
                <div class="text-[10px] text-zinc-500">Includes one 5s opening scene</div>
              </div>
            </button>
          </div>
        </div>
      </div>

      <!-- Footer -->
      <div class="px-6 py-3.5 bg-[#10131a] border-t border-white/8 flex items-center justify-end gap-2.5">
        <button
          type="button"
          class="px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-zinc-300 transition cursor-pointer"
          onclick={close}
        >
          Cancel
        </button>
        <button
          type="button"
          class="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/15 transition cursor-pointer disabled:opacity-40"
          disabled={submitting}
          onclick={submit}
        >
          <Plus class="w-3.5 h-3.5" />
          <span>{blankTimeline ? "Create Blank Project" : "Create Project"}</span>
        </button>
      </div>
    </div>
  </div>
{/if}
