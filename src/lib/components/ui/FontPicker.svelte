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
    emptyLabel = "Match Title Font",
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
    const desiredW = Math.max(rect.width, 250);
    const width = Math.min(desiredW, window.innerWidth - 16);
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUpward = spaceBelow < 280 && spaceAbove > spaceBelow;
    if (openUpward) {
      const bottom = window.innerHeight - rect.top + 6;
      const maxH = Math.max(160, Math.min(340, spaceAbove - 8));
      menuStyle = `left:${Math.round(left)}px;bottom:${Math.round(bottom)}px;width:${Math.round(width)}px;max-height:${Math.round(maxH)}px;`;
    } else {
      const top = rect.bottom + 6;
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
      ? "px-2 py-1 text-xs rounded-md"
      : size === "md"
        ? "px-3 py-2 text-xs rounded-lg"
        : "px-2.5 py-1.5 text-xs rounded-lg"
  );
</script>

<div class="flex items-center gap-1.5 {extraClass}">
  <button
    bind:this={triggerEl}
    type="button"
    {disabled}
    {title}
    class="flex-1 min-w-0 inline-flex items-center justify-between gap-2 bg-[#151821] hover:bg-[#1a1e29] border text-zinc-100 outline-none transition cursor-pointer disabled:opacity-45 {sizeClasses} {open
      ? 'border-amber-400/80 ring-1 ring-amber-400/25'
      : 'border-white/12 hover:border-white/20'}"
    onclick={() => (open ? closeMenu() : openMenu())}
  >
    <span class="truncate" style:font-family={value ? `"${value}", sans-serif` : undefined}>
      {value || emptyLabel}
    </span>
    <ChevronDown class="w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform {open ? 'rotate-180 text-amber-300' : ''}" />
  </button>

  {#if onImport}
    <button
      type="button"
      class="p-1.5 rounded-md bg-white/6 hover:bg-amber-400/20 border border-white/10 text-zinc-300 hover:text-amber-300 transition cursor-pointer shrink-0"
      onclick={onImport}
      title="Import custom font (.ttf, .otf, .woff, .woff2)"
    >
      <Plus class="w-3.5 h-3.5" />
    </button>
  {/if}
</div>

{#if open}
  <div
    bind:this={menuEl}
    style={menuStyle}
    class="fixed z-[95] bg-[#161923] border border-white/14 rounded-xl shadow-2xl shadow-black/80 flex flex-col overflow-hidden select-none"
  >
    <div class="p-1.5 border-b border-white/8 shrink-0">
      <div class="relative">
        <Search class="w-3.5 h-3.5 text-zinc-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          bind:this={searchEl}
          type="text"
          placeholder="Search Arabic & UI fonts..."
          class="w-full bg-[#0e1017] border border-white/10 rounded-md pl-7 pr-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-400/70"
          bind:value={search}
        />
      </div>
    </div>

    <div class="flex-1 overflow-y-auto p-1 space-y-0.5">
      {#if allowEmpty}
        <button
          type="button"
          class="w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer {!value
            ? 'bg-amber-400/14 text-amber-200 font-medium'
            : 'text-zinc-400 hover:bg-white/8 hover:text-white'}"
          onclick={() => pick("")}
        >
          <span>{emptyLabel}</span>
          {#if !value}
            <Check class="w-3.5 h-3.5 text-amber-300 shrink-0" />
          {/if}
        </button>
      {/if}

      {#each filtered as fam (fam)}
        {@const isSelected = fam === value}
        <button
          type="button"
          class="w-full px-2.5 py-1.5 rounded-lg text-left transition cursor-pointer flex items-center justify-between gap-2 {isSelected
            ? 'bg-amber-400/14 text-amber-200'
            : 'text-zinc-200 hover:bg-white/8 hover:text-white'}"
          onclick={() => pick(fam)}
        >
          <div class="min-w-0 flex-1">
            <div class="text-[11px] font-medium truncate">{fam}</div>
            <div
              class="text-sm text-zinc-400 rtl-input text-right truncate leading-snug"
              style:font-family={`"${fam}", "IBM Plex Sans Arabic", sans-serif`}
            >
              إطار — أبجد هوز
            </div>
          </div>
          {#if isSelected}
            <Check class="w-3.5 h-3.5 text-amber-300 shrink-0" />
          {/if}
        </button>
      {/each}

      {#if filtered.length === 0}
        <div class="px-3 py-4 text-center text-[11px] text-zinc-500">No fonts matching "{search}"</div>
      {/if}
    </div>
  </div>
{/if}
