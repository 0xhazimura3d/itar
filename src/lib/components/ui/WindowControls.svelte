<script lang="ts">
  import {
    closeWindow,
    minimizeWindow,
    toggleMaximizeWindow,
    windowChrome
  } from "../../windowChrome.svelte";

  interface Props {
    class?: string;
  }

  let { class: className = "" }: Props = $props();
</script>

{#if windowChrome.isTauri}
  <div
    class="flex items-stretch h-full shrink-0 border-l border-white/10 ml-1 {className}"
    data-no-drag
  >
    <button
      type="button"
      class="w-10 h-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer"
      onclick={() => minimizeWindow()}
      title="Minimize"
      aria-label="Minimize window"
    >
      <svg class="w-3.5 h-3.5" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.35">
        <path d="M2.5 7.5h9" stroke-linecap="round" />
      </svg>
    </button>

    <button
      type="button"
      class="w-10 h-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer"
      onclick={() => toggleMaximizeWindow()}
      title={windowChrome.isMaximized ? "Restore down" : "Maximize"}
      aria-label={windowChrome.isMaximized ? "Restore window" : "Maximize window"}
    >
      {#if windowChrome.isMaximized}
        <svg class="w-3.5 h-3.5" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.25">
          <rect x="2.5" y="4.5" width="7" height="7" rx="1" />
          <path d="M4.5 4.5V3.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1" />
        </svg>
      {:else}
        <svg class="w-3.5 h-3.5" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.25">
          <rect x="2.75" y="2.75" width="8.5" height="8.5" rx="1" />
        </svg>
      {/if}
    </button>

    <button
      type="button"
      class="w-11 h-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-rose-600 active:bg-rose-700 transition-colors cursor-pointer"
      onclick={() => closeWindow()}
      title="Close"
      aria-label="Close window"
    >
      <svg class="w-3.5 h-3.5" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4">
        <path d="M3.25 3.25l7.5 7.5M10.75 3.25l-7.5 7.5" stroke-linecap="round" />
      </svg>
    </button>
  </div>
{/if}
