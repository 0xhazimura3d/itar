<script lang="ts">
  import { Minus, Plus } from "lucide-svelte";

  interface Props {
    value: number;
    onchange?: (value: number) => void;
    oncommit?: (value: number) => void;
    min?: number;
    max?: number;
    step?: number;
    precision?: number;
    unit?: string;
    label?: string;
    size?: "xs" | "sm" | "md";
    disabled?: boolean;
    title?: string;
    id?: string;
    class?: string;
  }

  let {
    value = $bindable(0),
    onchange,
    oncommit,
    min = -Infinity,
    max = Infinity,
    step = 1,
    precision = undefined,
    unit = "",
    label = "",
    size = "xs",
    disabled = false,
    title = "",
    id = undefined,
    class: extraClass = ""
  }: Props = $props();

  let focused = $state(false);
  let draft = $state("");

  let inferredDecimals = $derived.by(() => {
    if (typeof precision === "number") return Math.max(0, precision);
    const s = String(step);
    const dot = s.indexOf(".");
    return dot === -1 ? 0 : s.length - dot - 1;
  });

  function formatValue(v: number): string {
    if (!Number.isFinite(v)) return "0";
    if (inferredDecimals === 0) return String(Math.round(v));
    return Number(v.toFixed(inferredDecimals)).toString();
  }

  function clampRound(raw: number): number {
    let clamped = raw;
    if (Number.isFinite(min)) clamped = Math.max(min, clamped);
    if (Number.isFinite(max)) clamped = Math.min(max, clamped);
    const factor = Math.pow(10, inferredDecimals);
    return Math.round(clamped * factor) / factor;
  }

  let displayValue = $derived(focused ? draft : formatValue(value));

  function emit(next: number, commit = false) {
    const clean = clampRound(next);
    value = clean;
    onchange?.(clean);
    if (commit) oncommit?.(clean);
  }

  function stepBy(dir: -1 | 1, mult = 1) {
    if (disabled) return;
    const base = Number.isFinite(value) ? value : 0;
    const next = clampRound(base + dir * step * mult);
    draft = formatValue(next);
    emit(next, true);
  }

  function onFocus(e: FocusEvent) {
    focused = true;
    draft = formatValue(value);
    const input = e.currentTarget as HTMLInputElement;
    queueMicrotask(() => input.select());
  }

  function onInput(e: Event) {
    const raw = (e.currentTarget as HTMLInputElement).value;
    draft = raw;
    const parsed = parseFloat(raw);
    if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
      emit(parsed, false);
    }
  }

  function onBlur() {
    focused = false;
    const parsed = parseFloat(draft);
    if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
      emit(parsed, true);
    } else {
      draft = formatValue(value);
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      stepBy(1, e.shiftKey ? 10 : 1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      stepBy(-1, e.shiftKey ? 10 : 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      (e.currentTarget as HTMLInputElement).blur();
    } else if (e.key === "Escape") {
      draft = formatValue(value);
      (e.currentTarget as HTMLInputElement).blur();
    }
  }

  let heightClass = $derived(
    size === "xs" ? "h-7 text-xs" : size === "md" ? "h-9 text-xs" : "h-8 text-xs"
  );
  let btnPad = $derived(size === "xs" ? "w-6" : "w-7");
</script>

<div class="space-y-1 {extraClass}">
  {#if label}
    <label class="text-[11px] text-zinc-400 block truncate" for={id}>{label}</label>
  {/if}
  <div
    class="flex items-stretch bg-[#151821] border rounded-md overflow-hidden transition {heightClass} {focused
      ? 'border-amber-400/80 ring-1 ring-amber-400/25 bg-[#191d28]'
      : 'border-white/12 hover:border-white/22'} {disabled ? 'opacity-45 pointer-events-none' : ''}"
    title={title || (label ? `${label} (Shift+Arrow for 10×)` : "Type a number or use arrows (Shift for 10×)")}
  >
    <button
      type="button"
      tabindex="-1"
      {disabled}
      class="{btnPad} shrink-0 flex items-center justify-center text-zinc-400 hover:text-amber-300 hover:bg-white/6 border-r border-white/8 transition cursor-pointer"
      onclick={(e) => stepBy(-1, e.shiftKey ? 10 : 1)}
      aria-label="Decrease value"
    >
      <Minus class="w-3 h-3" />
    </button>

    <div class="flex-1 min-w-0 flex items-center px-1.5 gap-1">
      <input
        {id}
        type="text"
        inputmode="decimal"
        {disabled}
        value={displayValue}
        onfocus={onFocus}
        oninput={onInput}
        onblur={onBlur}
        onkeydown={onKeyDown}
        class="w-full min-w-0 bg-transparent text-zinc-100 mono-num text-center outline-none no-spin"
      />
      {#if unit}
        <span class="text-[10px] text-zinc-500 mono-num shrink-0 select-none">{unit}</span>
      {/if}
    </div>

    <button
      type="button"
      tabindex="-1"
      {disabled}
      class="{btnPad} shrink-0 flex items-center justify-center text-zinc-400 hover:text-amber-300 hover:bg-white/6 border-l border-white/8 transition cursor-pointer"
      onclick={(e) => stepBy(1, e.shiftKey ? 10 : 1)}
      aria-label="Increase value"
    >
      <Plus class="w-3 h-3" />
    </button>
  </div>
</div>
