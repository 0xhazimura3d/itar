<script lang="ts">
  import type { Snippet } from "svelte";
  import { ChevronRight } from "lucide-svelte";

  interface Props {
    title: string;
    open?: boolean;
    meta?: string;
    accentMeta?: boolean;
    actions?: Snippet;
    children: Snippet;
    class?: string;
  }

  let {
    title,
    open = $bindable(true),
    meta = "",
    accentMeta = false,
    actions,
    children,
    class: extraClass = ""
  }: Props = $props();
</script>

<section class="border-b border-[#ededed]/[0.08] last:border-b-0 {extraClass}">
  <div class="flex items-center justify-between gap-2 px-4 h-9">
    <button
      type="button"
      class="flex-1 min-w-0 h-full flex items-center gap-2 text-left text-xs font-medium text-[#ededed] hover:text-white transition-colors duration-150 cursor-pointer"
      aria-expanded={open}
      onclick={() => (open = !open)}
    >
      <ChevronRight
        class="w-3.5 h-3.5 text-[#85858b] shrink-0 transition-transform duration-150 {open
          ? 'rotate-90 text-[#a1a1a6]'
          : ''}"
        strokeWidth={1.6}
      />
      <span class="truncate">{title}</span>
      {#if meta}
        <span
          class="text-[11px] mono-num shrink-0 ml-auto {accentMeta
            ? 'text-[#f0be2e]'
            : 'text-[#85858b]'}"
        >
          {meta}
        </span>
      {/if}
    </button>

    {#if actions}
      <div class="flex items-center gap-1 shrink-0">
        {@render actions()}
      </div>
    {/if}
  </div>

  {#if open}
    <div class="px-4 pb-4 pt-1 space-y-3">
      {@render children()}
    </div>
  {/if}
</section>
