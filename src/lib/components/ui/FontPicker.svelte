<script lang="ts">
  import { Check, ChevronDown, Plus, Search } from "lucide-svelte";

  interface Props {
    value: string;
    families: string[];
    onchange?: (family: string) => void;
    onImport?: () => void;
    allowEmpty?: boolean;
    emptyLabel?: string;
    size?: "xs" | "sm" | "md";
    disabled?: boolean;
    title?: string;
    class?: string;
  }

  let {
    value = $bindable(""),
    families,
    onchange,
    onImport,
    allowEmpty = false,
    emptyLabel = "Match title font",
    size = "xs",
    disabled = false,
    title = "Choose font family",
    class: extraClass = ""
  }: Props = $props();

  let open = $state(false);
  let search = $state("");
  let triggerEl: HTMLButtonElement | undefined = $state();
  let menuEl: HTMLDivElement | undefined = $state();
  let searchEl: HTMLInputElement | undefined = $state();
  let menuStyle = $state("");

  let filtered = $derived.by(() => {
    const q = search.trim().toLowerCase();
    if (!q) return families;
    return families.filter((f) => f.toLowerCase().includes(q));
  });

  function computePosition() {
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const desiredW = Math.max(rect.width, 256);
    const width = Math.min(desiredW, window.innerWidth - 16);
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUpward = spaceBelow < 280 && spaceAbove > spaceBelow;
    if (openUpward) {
      const bottom = window.innerHeight - rect.top + 4;
      const maxH = Math.max(160, Math.min(340, spaceAbove - 8));
      menuStyle = `left:${Math.round(left)}px;bottom:${Math.round(bottom)}px;width:${Math.round(width)}px;max-height:${Math.round(maxH)}px;`;
    } else {
      const top = rect.bottom + 4;
      const maxH = Math.max(160, Math.min(340, spaceBelow - 8));
      menuStyle = `left:${Math.round(left)}px;top:${Math.round(top)}px;width:${Math.round(width)}px;max-height:${Math.round(maxH)}px;`;
    }
  }

  function openMenu() {
    if (disabled) return;
    search = "";
    computePosition();
    open = true;
    queueMicrotask(() => searchEl?.focus());
  }

  function closeMenu() {
    open = false;
  }

  function pick(fam: string) {
    value = fam;
    onchange?.(fam);
    closeMenu();
  }

  $effect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (triggerEl?.contains(target) || menuEl?.contains(target)) return;
      closeMenu();
    };
    const onResize = () => computePosition();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
    };
  });

  let sizeClasses = $derived(
    size === "xs"
      ? "h-7 px-2 text-xs rounded-md"
      : size === "md"
        ? "h-9 px-3 text-xs rounded-lg"
        : "h-8 px-2.5 text-xs rounded-lg"
  );
  let btnSizeClass = $derived(size === "xs" ? "h-7 w-7 rounded-md" : size === "md" ? "h-9 w-9 rounded-lg" : "h-8 w-8 rounded-lg");
</script>

<div class="flex items-center gap-1.5 {extraClass}">
  <button
    bind:this={triggerEl}
    type="button"
    {disabled}
    {title}
    class="flex-1 min-w-0 inline-flex items-center justify-between gap-2 bg-[#19191b] hover:bg-[#232325] border text-[#ededed] outline-none transition-colors duration-150 cursor-pointer disabled:opacity-45 {sizeClasses} {open
      ? 'border-[#f0be2e]/60 bg-[#232325]'
      : 'border-[#ededed]/[0.1] hover:border-[#ededed]/[0.16]'}"
    onclick={() => (open ? closeMenu() : openMenu())}
  >
    <span class="truncate" style:font-family={value ? `"${value}", sans-serif` : undefined}>
      {value || emptyLabel}
    </span>
    <ChevronDown
      class="w-3.5 h-3.5 text-[#85858b] shrink-0 transition-transform duration-150 {open
        ? 'rotate-180 text-[#ededed]'
        : ''}"
      strokeWidth={1.6}
    />
  </button>

  {#if onImport}
    <button
      type="button"
      class="{btnSizeClass} flex items-center justify-center bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.1] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer shrink-0"
      onclick={onImport}
      title="Import font (.ttf, .otf, .woff, .woff2)"
    >
      <Plus class="w-3.5 h-3.5" strokeWidth={1.6} />
    </button>
  {/if}
</div>

{#if open}
  <div
    bind:this={menuEl}
    style={menuStyle}
    class="fixed z-[95] bg-[#19191b] border border-[#ededed]/[0.12] rounded-xl shadow-[0_12px_32px_rgba(0,0,0,0.55)] flex flex-col overflow-hidden select-none"
  >
    <div class="p-2 border-b border-[#ededed]/[0.08] shrink-0">
      <div class="relative">
        <Search class="w-3.5 h-3.5 text-[#85858b] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.6} />
        <input
          bind:this={searchEl}
          type="text"
          placeholder="Search fonts"
          class="w-full h-7 bg-[#141415] border border-[#ededed]/[0.1] rounded-md pl-8 pr-2 text-xs text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[#f0be2e]/60"
          bind:value={search}
        />
      </div>
    </div>

    <div class="flex-1 overflow-y-auto p-1 space-y-0.5">
      {#if allowEmpty}
        <button
          type="button"
          class="w-full h-8 px-2.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-colors duration-150 cursor-pointer {!value
            ? 'bg-[#232325] text-[#ededed] font-medium'
            : 'text-[#a1a1a6] hover:bg-[#232325]/70 hover:text-[#ededed]'}"
          onclick={() => pick("")}
        >
          <span>{emptyLabel}</span>
          {#if !value}
            <Check class="w-3.5 h-3.5 text-[#f0be2e] shrink-0" strokeWidth={1.8} />
          {/if}
        </button>
      {/if}

      {#each filtered as fam (fam)}
        {@const isSelected = fam === value}
        <button
          type="button"
          class="w-full px-2.5 py-2 rounded-lg text-left transition-colors duration-150 cursor-pointer flex items-center justify-between gap-2 {isSelected
            ? 'bg-[#232325] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
            : 'text-[#a1a1a6] hover:bg-[#232325]/70 hover:text-[#ededed]'}"
          onclick={() => pick(fam)}
        >
          <div class="min-w-0 flex-1">
            <div class="text-xs font-medium truncate text-[#ededed]">{fam}</div>
            <div
              class="text-sm text-[#85858b] rtl-input text-right truncate leading-snug mt-0.5"
              style:font-family={`"${fam}", "IBM Plex Sans Arabic", sans-serif`}
            >
              إطار — أبجد هوز
            </div>
          </div>
          {#if isSelected}
            <Check class="w-3.5 h-3.5 text-[#f0be2e] shrink-0" strokeWidth={1.8} />
          {/if}
        </button>
      {/each}

      {#if filtered.length === 0}
        <div class="px-3 py-4 text-center text-xs text-[#85858b]">No fonts matching "{search}"</div>
      {/if}
    </div>
  </div>
{/if}
