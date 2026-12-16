<script lang="ts">
  import { Check, ChevronDown } from "lucide-svelte";

  export interface SelectOption {
    value: string;
    label: string;
    hint?: string;
    dotColor?: string;
  }

  interface Props {
    value?: string;
    options: SelectOption[];
    onchange?: (value: string) => void;
    placeholder?: string;
    prefix?: string;
    size?: "xs" | "sm" | "md";
    align?: "left" | "right";
    fullWidth?: boolean;
    disabled?: boolean;
    title?: string;
    id?: string;
    class?: string;
    minMenuWidth?: number;
  }

  let {
    value = $bindable(""),
    options,
    onchange,
    placeholder = "Select...",
    prefix = "",
    size = "sm",
    align = "left",
    fullWidth = true,
    disabled = false,
    title = "",
    id = undefined,
    class: extraClass = "",
    minMenuWidth = 0
  }: Props = $props();

  let open = $state(false);
  let activeIndex = $state(-1);
  let triggerEl: HTMLButtonElement | undefined = $state();
  let menuEl: HTMLDivElement | undefined = $state();
  let menuStyle = $state("");
  const listboxId = `select-list-${Math.random().toString(36).slice(2, 9)}`;

  let selectedOption = $derived(options.find((o) => o.value === value) ?? null);

  function computeMenuPosition() {
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const estimatedHeight = Math.min(264, Math.max(44, options.length * 32 + 12));
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    const desiredWidth = Math.max(rect.width, minMenuWidth || 0);
    const maxAllowedWidth = Math.min(window.innerWidth - 16, Math.max(desiredWidth, 160));
    const width = Math.min(desiredWidth, maxAllowedWidth);

    let left = align === "right" ? rect.right - width : rect.left;
    left = Math.max(8, Math.min(window.innerWidth - width - 8, left));

    if (openUpward) {
      const bottom = window.innerHeight - rect.top + 6;
      const maxH = Math.max(120, Math.min(260, spaceAbove - 8));
      menuStyle = `left:${Math.round(left)}px;bottom:${Math.round(bottom)}px;width:${Math.round(width)}px;max-height:${Math.round(maxH)}px;`;
    } else {
      const top = rect.bottom + 6;
      const maxH = Math.max(120, Math.min(260, spaceBelow - 8));
      menuStyle = `left:${Math.round(left)}px;top:${Math.round(top)}px;width:${Math.round(width)}px;max-height:${Math.round(maxH)}px;`;
    }
  }

  function openMenu() {
    if (disabled || options.length === 0) return;
    computeMenuPosition();
    const currentIdx = options.findIndex((o) => o.value === value);
    activeIndex = currentIdx >= 0 ? currentIdx : 0;
    open = true;
  }

  function closeMenu(refocus = false) {
    open = false;
    activeIndex = -1;
    if (refocus) {
      triggerEl?.focus();
    }
  }

  function toggleMenu() {
    if (open) closeMenu();
    else openMenu();
  }

  function selectOption(opt: SelectOption) {
    value = opt.value;
    onchange?.(opt.value);
    closeMenu(true);
  }

  function onTriggerKeyDown(e: KeyboardEvent) {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      if (!open) {
        openMenu();
      } else {
        const delta = e.key === "ArrowDown" ? 1 : -1;
        activeIndex = (activeIndex + delta + options.length) % options.length;
      }
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      if (!open) {
        openMenu();
      } else if (activeIndex >= 0 && options[activeIndex]) {
        selectOption(options[activeIndex]);
      }
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
    } else if (e.key === "Tab" && open) {
      closeMenu(false);
    }
  }

  $effect(() => {
    if (!open) return;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (triggerEl?.contains(target) || menuEl?.contains(target)) return;
      closeMenu(false);
    };

    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (menuEl && target && menuEl.contains(target)) return;
      closeMenu(false);
    };

    const onResize = () => computeMenuPosition();

    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  });

  let sizeClasses = $derived(
    size === "xs"
      ? "px-2 py-1 text-xs rounded-md gap-1.5"
      : size === "md"
        ? "px-3 py-2 text-xs rounded-lg gap-2"
        : "px-2.5 py-1.5 text-xs rounded-lg gap-2"
  );
</script>

<button
  bind:this={triggerEl}
  {id}
  type="button"
  role="combobox"
  aria-haspopup="listbox"
  aria-controls={listboxId}
  aria-expanded={open}
  {disabled}
  title={title || selectedOption?.label || placeholder}
  class="inline-flex items-center justify-between bg-[#151821] hover:bg-[#1a1e29] border text-zinc-100 outline-none transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed {fullWidth
    ? 'w-full'
    : 'w-auto'} {sizeClasses} {open
    ? 'border-amber-400/80 ring-1 ring-amber-400/25 bg-[#1a1e29]'
    : 'border-white/12 hover:border-white/20 focus-visible:border-amber-400/80'} {extraClass}"
  onclick={toggleMenu}
  onkeydown={onTriggerKeyDown}
>
  <span class="flex items-center gap-1.5 min-w-0 truncate">
    {#if prefix}
      <span class="text-zinc-500 shrink-0">{prefix}</span>
    {/if}
    {#if selectedOption?.dotColor}
      <span
        class="w-1.5 h-1.5 rounded-full shrink-0"
        style:background-color={selectedOption.dotColor}
      ></span>
    {/if}
    <span class="truncate {selectedOption ? 'text-zinc-100' : 'text-zinc-500'}">
      {selectedOption ? selectedOption.label : placeholder}
    </span>
  </span>
  <ChevronDown
    class="w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-150 {open
      ? 'rotate-180 text-amber-300'
      : ''}"
  />
</button>

{#if open}
  <div
    bind:this={menuEl}
    id={listboxId}
    role="listbox"
    style={menuStyle}
    class="fixed z-[90] bg-[#161923] border border-white/14 rounded-xl shadow-2xl shadow-black/75 p-1 overflow-y-auto select-none"
  >
    {#each options as opt, idx (opt.value)}
      {@const isSelected = opt.value === value}
      {@const isActive = idx === activeIndex}
      <button
        type="button"
        role="option"
        aria-selected={isSelected}
        class="w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer {isSelected
          ? 'bg-amber-400/14 text-amber-200 font-medium'
          : isActive
            ? 'bg-white/10 text-white'
            : 'text-zinc-300 hover:bg-white/8 hover:text-white'}"
        onmouseenter={() => (activeIndex = idx)}
        onclick={() => selectOption(opt)}
      >
        <span class="flex items-center gap-2 min-w-0">
          {#if opt.dotColor}
            <span
              class="w-1.5 h-1.5 rounded-full shrink-0"
              style:background-color={opt.dotColor}
            ></span>
          {/if}
          <span class="truncate">{opt.label}</span>
          {#if opt.hint}
            <span class="text-[10px] text-zinc-500 mono-num shrink-0">{opt.hint}</span>
          {/if}
        </span>
        {#if isSelected}
          <Check class="w-3.5 h-3.5 text-amber-300 shrink-0" />
        {/if}
      </button>
    {/each}
  </div>
{/if}
