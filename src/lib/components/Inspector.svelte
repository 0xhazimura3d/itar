<script lang="ts">
  import { open } from "@tauri-apps/plugin-dialog";
  import {
    Film,
    Lock,
    Music,
    Play,
    Plus,
    RotateCcw,
    Scissors,
    Sparkles,
    Trash2,
    Type,
    Unlock,
    Volume2,
    VolumeX,
    X
  } from "lucide-svelte";
  import { api } from "../api";
  import { DEFAULT_BGM_VOLUME, hasSceneBgmOverride, resolveSceneBgmVolume } from "../bgm";
  import {
    clearCaptionOverrides,
    mergeCaptionStyle,
    type CaptionOverrideKey
  } from "../captionStyle";
  import { editor } from "../editor.svelte";
  import { isVideoFilename } from "../renderer/mediaCache";
  import { buildTimedWords, roundMs } from "../srt";
  import type {
    CaptionAnimationMode,
    CaptionBeat,
    CaptionHighlightMode,
    CaptionStyle,
    MotionPreset,
    SceneType,
    TransitionType
  } from "../types";
  import FontPicker from "./ui/FontPicker.svelte";
  import NumberInput from "./ui/NumberInput.svelte";
  import Select, { type SelectOption } from "./ui/Select.svelte";

  let bakingSlice = $state(false);

  let visualOptions = $derived<SelectOption[]>([
    { value: "", label: "— No media assigned —" },
    ...(editor.episode?.visualFiles ?? []).map((f) => ({ value: f.name, label: f.name }))
  ]);

  let sfxOptions = $derived<SelectOption[]>([
    { value: "auto", label: "Auto (Profile Default)" },
    { value: "none", label: "None" },
    ...(editor.workspace?.sfx ?? []).map((s) => ({ value: s.name, label: s.name }))
  ]);

  const TRANSITIONS: Array<{ value: TransitionType; label: string }> = [
    { value: "none", label: "None (Hard Cut)" },
    { value: "crossfade", label: "Crossfade Dissolve" },
    { value: "fade-black", label: "Dip to Black" },
    { value: "slide-left", label: "Slide Left (RTL Push)" },
    { value: "slide-right", label: "Slide Right" },
    { value: "slide-up", label: "Slide Up (Shorts Swipe)" },
    { value: "zoom-blur", label: "Zoom Dissolve" },
    { value: "wipe-left", label: "Golden Wipe Left" },
    { value: "flash", label: "Editorial Flash Cut" }
  ];

  const CAPTION_STYLE_SELECT_OPTIONS: SelectOption[] = [
    { value: "", label: "Profile Default" },
    { value: "cinematic-center", label: "Cinematic Center" },
    { value: "karaoke-box", label: "Karaoke Box (Modern)" },
    { value: "torn-paper", label: "Torn Paper Karaoke" },
    { value: "bold-stroke", label: "Bold Stroke" },
    { value: "editorial-pill", label: "Editorial Pill" },
    { value: "minimal-shadow", label: "Minimal Shadow" }
  ];

  const HIGHLIGHT_MODE_OPTIONS: SelectOption[] = [
    { value: "color", label: "Text Color" },
    { value: "pill", label: "Pill / Box" },
    { value: "underline", label: "Underline" }
  ];

  const CAPTION_WEIGHT_OPTIONS: SelectOption[] = [
    { value: "", label: "Profile Default" },
    { value: "400", label: "Regular (400)" },
    { value: "500", label: "Medium (500)" },
    { value: "600", label: "SemiBold (600)" },
    { value: "700", label: "Bold (700)" },
    { value: "800", label: "ExtraBold (800)" },
    { value: "900", label: "Black (900)" }
  ];

  const CAPTION_ANIM_OPTIONS: SelectOption[] = [
    { value: "", label: "Profile Default" },
    { value: "fade-slide", label: "Fade + Slide" },
    { value: "pop", label: "Pop" },
    { value: "none", label: "None" }
  ];

  const HIGHLIGHT_OVERRIDE_KEYS: readonly CaptionOverrideKey[] = [
    "highlightEnabled",
    "highlightMode",
    "highlightBg",
    "highlightText"
  ];

  const TYPOGRAPHY_OVERRIDE_KEYS: readonly CaptionOverrideKey[] = [
    "style",
    "fontFamily",
    "fontWeight",
    "pillText",
    "pillBg",
    "upcomingText",
    "strokeColor",
    "strokeWidth",
    "lineHeight",
    "letterSpacing",
    "uppercase",
    "animation"
  ];

  /** `input[type=color]` only accepts #rrggbb — fall back gracefully for rgba() profile values. */
  function colorSwatch(value: string | undefined, fallback: string): string {
    const s = (value ?? "").trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
    if (/^#[0-9a-fA-F]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
    return fallback;
  }

  function clearOverrideKeys(cap: CaptionBeat, keys: readonly CaptionOverrideKey[]) {
    const patch: Record<string, undefined> = {};
    for (const key of keys) patch[key] = undefined;
    editor.updateCaption(cap.id, patch as Partial<CaptionBeat>);
  }

  const SCENE_TYPES: Array<{ value: SceneType; label: string }> = [
    { value: "media-slot", label: "Media Slot (Full Bleed)" },
    { value: "pinned-photo", label: "Evidence Polaroid" },
    { value: "document-highlight", label: "Document Highlight" },
    { value: "dossier-card", label: "Dossier Card" },
    { value: "board-intro", label: "Board Intro" },
    { value: "hook-title", label: "Hook Title" },
    { value: "quote-card", label: "Quote Card" },
    { value: "stat-callout", label: "Stat Callout" },
    { value: "comparison-split", label: "Comparison Split" },
    { value: "outro-cta", label: "Outro CTA" },
    { value: "brand-outro", label: "Brand Outro (Animated)" }
  ];

  const MOTIONS: Array<{ value: MotionPreset; label: string }> = [
    { value: "zoom-in-slow", label: "Zoom In Slow" },
    { value: "zoom-in", label: "Zoom In" },
    { value: "zoom-out", label: "Zoom Out" },
    { value: "pan-left", label: "Pan Left" },
    { value: "pan-right", label: "Pan Right" },
    { value: "static", label: "Static" }
  ];

  async function pickAndAssignSfx(sceneId: string) {
    try {
      const res = await open({
        multiple: true,
        title: "Import Transition Sound Effects (SFX)",
        filters: [{ name: "Audio", extensions: ["mp3", "m4a", "wav", "aac", "ogg", "flac"] }]
      });
      if (!res) return;
      const paths = Array.isArray(res) ? res : [res];
      if (!paths.length) return;
      const imported = await editor.importWorkspaceAssets("sfx", paths);
      const last = imported[imported.length - 1];
      if (last) {
        editor.updateScene(sceneId, { sfx: last.name });
        if (editor.storyboard && !editor.storyboard.settings.enableSfx) {
          editor.updateSettings({ enableSfx: true });
        }
        editor.previewSfx(last.name);
      }
    } catch (e) {
      editor.errorMessage = `SFX import failed: ${e}`;
    }
  }

  async function bakeVideoSlice() {
    const scene = editor.selectedScene;
    if (!scene || !scene.mediaFile || !editor.episode) return;
    const srcPath = editor.resolveVisualPath(scene.mediaFile);
    if (!srcPath) return;
    const trimStart = Number(scene.props?.trimStart) || 0;
    const probe = editor.mediaProbes[scene.mediaFile];
    const trimEnd = Number(scene.props?.trimEnd) || probe?.duration || 5;
    if (trimEnd <= trimStart + 0.1) return;

    bakingSlice = true;
    try {
      const stem = scene.mediaFile.replace(/\.[^.]+$/, "");
      const outName = `${stem}_slice_${trimStart.toFixed(1).replace(".", "_")}s-${trimEnd
        .toFixed(1)
        .replace(".", "_")}s.mp4`;
      const asset = await api.sliceVideo(
        editor.episode.episodeId,
        srcPath,
        trimStart,
        trimEnd,
        outName
      );
      const refreshed = await api.loadEpisode(editor.episode.episodeId);
      editor.episode.visualFiles = refreshed.visualFiles;
      await editor.probeEpisodeVisuals(refreshed.visualFiles);
      editor.updateScene(scene.id, { mediaFile: asset.name });
      editor.updateSceneProps(scene.id, {
        sliceSource: scene.mediaFile,
        sliceStart: trimStart,
        sliceEnd: trimEnd,
        trimStart: 0,
        trimEnd: roundMs(trimEnd - trimStart)
      });
      editor.statusMessage = `Baked video slice -> ${asset.name}`;
    } catch (e) {
      editor.errorMessage = String(e);
    } finally {
      bakingSlice = false;
    }
  }

  function getResolvedCaptionWords(cap: CaptionBeat) {
    const tokens = cap.text.trim().split(/\s+/).filter(Boolean);
    if (cap.words && cap.words.length === tokens.length && cap.words.length > 0) {
      return cap.words;
    }
    return buildTimedWords(cap.text, cap.start, cap.end);
  }

  function updateCaptionWordStart(cap: CaptionBeat, wordIdx: number, rawStart: number) {
    const list = getResolvedCaptionWords(cap).map((w) => ({ ...w }));
    if (wordIdx < 0 || wordIdx >= list.length) return;
    const minT = wordIdx === 0 ? cap.start : roundMs(list[wordIdx - 1].start + 0.02);
    const maxT =
      wordIdx === list.length - 1 ? roundMs(cap.end - 0.02) : roundMs(list[wordIdx + 1].end - 0.02);
    const nextStart = roundMs(Math.max(minT, Math.min(maxT, rawStart)));
    list[wordIdx].start = nextStart;
    if (wordIdx > 0) {
      list[wordIdx - 1].end = nextStart;
    }
    if (list[wordIdx].end <= nextStart) {
      list[wordIdx].end = roundMs(Math.min(cap.end, nextStart + 0.05));
    }
    editor.updateCaption(cap.id, { words: list });
  }
</script>

<aside class="w-[320px] shrink-0 bg-[#13151c] border-l border-white/10 flex flex-col h-full overflow-hidden select-none text-xs">
  <div class="px-3 py-2.5 bg-[#0f1117] border-b border-white/10 flex items-center justify-between shrink-0">
    <div class="font-semibold text-zinc-200 flex items-center gap-1.5">
      {#if editor.selectedScene}
        <Film class="w-3.5 h-3.5 text-amber-400" />
        <span>Scene Inspector</span>
      {:else if editor.selectedCaption}
        <Type class="w-3.5 h-3.5 text-emerald-400" />
        <span>Caption Inspector</span>
      {:else}
        <Sparkles class="w-3.5 h-3.5 text-zinc-500" />
        <span>Inspector</span>
      {/if}
    </div>
    {#if editor.selectedScene}
      <span class="mono-num text-[10px] text-zinc-500">{editor.selectedScene.id}</span>
    {:else if editor.selectedCaption}
      <span class="mono-num text-[10px] text-zinc-500">{editor.selectedCaption.id}</span>
    {/if}
  </div>

  <div class="flex-1 overflow-y-auto p-3 space-y-4">
    {#if editor.selectedScene}
      {@const scene = editor.selectedScene}
      {@const isVid = isVideoFilename(scene.mediaFile)}
      {@const probe = scene.mediaFile ? editor.mediaProbes[scene.mediaFile] : undefined}
      {@const dur = roundMs(scene.end - scene.start)}

      <!-- Type & Lock -->
      <section class="space-y-2">
        <div class="flex items-center gap-1.5">
          <div class="flex-1 min-w-0">
            <Select
              size="xs"
              value={scene.type}
              options={SCENE_TYPES}
              onchange={(v) => editor.updateScene(scene.id, { type: v as SceneType })}
            />
          </div>

          <button
            class="p-1.5 rounded border cursor-pointer {scene.locked
              ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
              : 'bg-zinc-900 border-white/12 text-zinc-400 hover:text-white'}"
            onclick={() => editor.updateScene(scene.id, { locked: !scene.locked })}
            title="Lock scene during edits and SRT re-bootstrap"
          >
            {#if scene.locked}
              <Lock class="w-3.5 h-3.5" />
            {:else}
              <Unlock class="w-3.5 h-3.5" />
            {/if}
          </button>
        </div>

        <label class="space-y-1 block">
          <span class="text-[11px] text-zinc-400">Label / Cue Note</span>
          <input
            type="text"
            class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs text-white rtl-input"
            value={scene.label || ""}
            oninput={(e) =>
              editor.updateScene(scene.id, { label: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </label>
      </section>

      <!-- Millisecond Timing Control -->
      <section class="space-y-2 pt-2.5 border-t border-white/8">
        <div class="flex items-center justify-between">
          <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
            Timing (Millisecond Precision)
          </span>
          <span class="mono-num text-[11px] text-amber-300">{dur.toFixed(3)}s</span>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div class="space-y-1">
            <span class="text-[10px] text-zinc-400 block">Start (sec)</span>
            <input
              type="number"
              step="0.001"
              min="0"
              class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs mono-num text-white"
              value={scene.start}
              onchange={(e) => {
                const v = parseFloat((e.currentTarget as HTMLInputElement).value);
                if (!Number.isNaN(v)) editor.updateScene(scene.id, { start: v });
              }}
            />
            <div class="flex gap-1">
              <button
                class="flex-1 py-0.5 rounded bg-white/5 hover:bg-white/12 text-[10px] mono-num cursor-pointer"
                onclick={() => editor.updateScene(scene.id, { start: scene.start - 0.01 })}
              >
                -10ms
              </button>
              <button
                class="flex-1 py-0.5 rounded bg-white/5 hover:bg-white/12 text-[10px] mono-num cursor-pointer"
                onclick={() => editor.updateScene(scene.id, { start: scene.start + 0.01 })}
              >
                +10ms
              </button>
            </div>
          </div>

          <div class="space-y-1">
            <span class="text-[10px] text-zinc-400 block">End (sec)</span>
            <input
              type="number"
              step="0.001"
              min="0.05"
              class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs mono-num text-white"
              value={scene.end}
              onchange={(e) => {
                const v = parseFloat((e.currentTarget as HTMLInputElement).value);
                if (!Number.isNaN(v)) editor.updateScene(scene.id, { end: v });
              }}
            />
            <div class="flex gap-1">
              <button
                class="flex-1 py-0.5 rounded bg-white/5 hover:bg-white/12 text-[10px] mono-num cursor-pointer"
                onclick={() => editor.updateScene(scene.id, { end: scene.end - 0.01 })}
              >
                -10ms
              </button>
              <button
                class="flex-1 py-0.5 rounded bg-white/5 hover:bg-white/12 text-[10px] mono-num cursor-pointer"
                onclick={() => editor.updateScene(scene.id, { end: scene.end + 0.01 })}
              >
                +10ms
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Incoming Scene Transition -->
      <section class="space-y-2 pt-2.5 border-t border-white/8">
        <div class="flex items-center justify-between">
          <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
            Transition In
          </span>
          {#if scene.transition && scene.transition !== "none"}
            <button
              class="text-[10px] text-amber-300 hover:text-amber-200 flex items-center gap-0.5 cursor-pointer"
              onclick={() => {
                editor.seek(Math.max(0, scene.start - 0.25));
                editor.isPlaying = true;
              }}
              title="Jump 250ms before cut and play transition"
            >
              <Play class="w-2.5 h-2.5 fill-current" />
              <span>Preview</span>
            </button>
          {/if}
        </div>

        <Select
          size="xs"
          value={scene.transition || "none"}
          options={TRANSITIONS}
          onchange={(v) => {
            editor.updateScene(scene.id, {
              transition: v as TransitionType,
              transitionDuration: scene.transitionDuration ?? 0.35
            });
          }}
        />

        {#if scene.transition && scene.transition !== "none"}
          {@const trDur = scene.transitionDuration ?? 0.35}
          <NumberInput
            label="Transition Duration"
            unit="s"
            min={0.05}
            max={2.0}
            step={0.05}
            precision={2}
            value={trDur}
            onchange={(v) => editor.updateScene(scene.id, { transitionDuration: v }, false)}
          />
        {/if}

        <button
          class="w-full py-1 rounded bg-white/5 hover:bg-amber-500/15 hover:text-amber-200 border border-white/10 text-[11px] text-zinc-300 cursor-pointer transition"
          onclick={() =>
            editor.applyTransitionToAll(
              scene.transition || "none",
              scene.transitionDuration ?? 0.35
            )}
          title="Apply this transition and duration to all scenes in the episode"
        >
          Apply to All Scenes
        </button>
      </section>

      <!-- Media Assignment & Video Trim -->
      {#if scene.type === "media-slot" || scene.type === "pinned-photo"}
        <section class="space-y-2 pt-2.5 border-t border-white/8">
          <div class="flex items-center justify-between">
            <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Assigned Media</span>
            {#if scene.mediaFile}
              <button
                class="text-[10px] text-rose-400 hover:text-rose-300 flex items-center gap-0.5 cursor-pointer"
                onclick={() => editor.updateScene(scene.id, { mediaFile: "" })}
              >
                <X class="w-3 h-3" />
                Clear
              </button>
            {/if}
          </div>

          <Select
            size="xs"
            value={scene.mediaFile || ""}
            options={visualOptions}
            onchange={(v) => editor.updateScene(scene.id, { mediaFile: v })}
          />

          {#if isVid}
            {@const clipDur = probe?.duration || 15}
            {@const tStart = Number(scene.props?.trimStart) || 0}
            {@const tEnd = Number(scene.props?.trimEnd) || roundMs(clipDur)}
            <div class="p-2.5 rounded-lg bg-sky-950/30 border border-sky-500/25 space-y-2">
              <div class="flex items-center justify-between text-[11px] text-sky-200">
                <span class="font-medium">Video Clip Trim</span>
                <span class="mono-num text-[10px] text-sky-300">Clip: {clipDur.toFixed(2)}s</span>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <label class="space-y-0.5">
                  <span class="text-[10px] text-zinc-400">Trim In (s)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={clipDur}
                    class="w-full bg-zinc-950 border border-white/12 rounded px-1.5 py-1 text-xs mono-num"
                    value={tStart}
                    oninput={(e) =>
                      editor.updateSceneProps(scene.id, {
                        trimStart: Math.max(0, parseFloat((e.currentTarget as HTMLInputElement).value) || 0)
                      })}
                  />
                </label>
                <label class="space-y-0.5">
                  <span class="text-[10px] text-zinc-400">Trim Out (s)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.05"
                    max={clipDur}
                    class="w-full bg-zinc-950 border border-white/12 rounded px-1.5 py-1 text-xs mono-num"
                    value={tEnd}
                    oninput={(e) =>
                      editor.updateSceneProps(scene.id, {
                        trimEnd: Math.max(0.05, parseFloat((e.currentTarget as HTMLInputElement).value) || clipDur)
                      })}
                  />
                </label>
              </div>
              <label class="space-y-0.5 block">
                <div class="flex justify-between text-[10px] text-zinc-400">
                  <span>Playback Speed</span>
                  <span class="mono-num">{Number(scene.props?.playbackRate) || 1}x</span>
                </div>
                <input
                  type="range"
                  min="0.25"
                  max="3"
                  step="0.05"
                  value={Number(scene.props?.playbackRate) || 1}
                  oninput={(e) =>
                    editor.updateSceneProps(scene.id, {
                      playbackRate: Number((e.currentTarget as HTMLInputElement).value)
                    })}
                  class="w-full accent-sky-400"
                />
              </label>
              <button
                class="w-full py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-200 text-[11px] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                disabled={bakingSlice}
                onclick={bakeVideoSlice}
                title="Creates a clean sliced MP4 file in 03_ai-visuals/ via FFmpeg"
              >
                <Scissors class="w-3 h-3" />
                <span>{bakingSlice ? "Slicing via FFmpeg..." : "Bake Slice MP4 (FFmpeg)"}</span>
              </button>
            </div>
          {/if}

          <!-- Framing & Motion -->
          <div class="space-y-2 pt-1">
            <div class="flex items-center justify-between">
              <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                Framing & Ken Burns
              </span>
              <button
                class="text-[10px] text-zinc-400 hover:text-amber-300 flex items-center gap-0.5 cursor-pointer"
                onclick={() => editor.updateSceneProps(scene.id, { cropX: 0, cropY: 0, cropScale: 1 })}
              >
                <RotateCcw class="w-3 h-3" />
                Reset
              </button>
            </div>

            <Select
              size="xs"
              value={scene.motion || "zoom-in-slow"}
              options={MOTIONS}
              onchange={(v) => editor.updateScene(scene.id, { motion: v as MotionPreset })}
            />

            <label class="space-y-0.5 block">
              <div class="flex justify-between text-[11px] text-zinc-400">
                <span>Zoom Scale</span>
                <span class="mono-num">{(Number(scene.props?.cropScale) || 1).toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="3"
                step="0.02"
                value={Number(scene.props?.cropScale) || 1}
                oninput={(e) =>
                  editor.updateSceneProps(
                    scene.id,
                    { cropScale: Number((e.currentTarget as HTMLInputElement).value) },
                    false
                  )}
                class="w-full accent-amber-400"
              />
            </label>

            <div class="grid grid-cols-2 gap-2">
              <NumberInput
                label="Pan X"
                unit="px"
                min={-500}
                max={500}
                step={5}
                value={Number(scene.props?.cropX) || 0}
                onchange={(v) => editor.updateSceneProps(scene.id, { cropX: v }, false)}
              />
              <NumberInput
                label="Pan Y"
                unit="px"
                min={-500}
                max={500}
                step={5}
                value={Number(scene.props?.cropY) || 0}
                onchange={(v) => editor.updateSceneProps(scene.id, { cropY: v }, false)}
              />
            </div>

            <label class="space-y-0.5 block">
              <div class="flex justify-between text-[11px] text-zinc-400">
                <span>Scene Scrim Dim Override</span>
                <span class="mono-num">
                  {typeof scene.props?.dimOpacity === "number"
                    ? `${Math.round(scene.props.dimOpacity * 100)}%`
                    : "Profile"}
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="0.9"
                step="0.02"
                value={typeof scene.props?.dimOpacity === "number"
                  ? scene.props.dimOpacity
                  : editor.activeProfile.cinematic?.scrimDimOpacity ?? 0.38}
                oninput={(e) =>
                  editor.updateSceneProps(
                    scene.id,
                    { dimOpacity: Number((e.currentTarget as HTMLInputElement).value) },
                    false
                  )}
                class="w-full accent-amber-400"
              />
            </label>
          </div>
        </section>
      {/if}

      {#if editor.activeProfile.framing?.mode === "evidence-wall" && scene.type !== "brand-outro"}
        <section class="space-y-2.5 p-2.5 rounded-lg bg-rose-950/20 border border-rose-500/25">
          <div class="flex items-center justify-between">
            <span class="text-[10px] uppercase tracking-wider text-rose-300 font-semibold">
              Evidence Wall Pin
            </span>
            <button
              type="button"
              class="text-[10px] text-zinc-400 hover:text-amber-300 flex items-center gap-0.5 cursor-pointer"
              onclick={() => editor.updateSceneProps(scene.id, { boardX: 0, boardY: 0, stickyNote: "" })}
            >
              <RotateCcw class="w-3 h-3" />
              Reset
            </button>
          </div>
          <label class="space-y-1 block">
            <span class="text-[10px] text-zinc-400 block">Sticky Note Label</span>
            <input
              type="text"
              placeholder="e.g. 1967 · دليل 02"
              class="w-full bg-zinc-900 border border-white/10 rounded px-2 py-1 text-xs text-zinc-100 rtl-input outline-none focus:border-amber-400"
              value={String(scene.props?.stickyNote ?? "")}
              oninput={(e) =>
                editor.updateSceneProps(
                  scene.id,
                  { stickyNote: (e.currentTarget as HTMLInputElement).value },
                  false
                )}
            />
          </label>
          <div class="grid grid-cols-2 gap-2">
            <NumberInput
              label="Pin Offset X"
              unit="px"
              min={-1200}
              max={1200}
              step={20}
              value={Number(scene.props?.boardX) || 0}
              onchange={(v) => editor.updateSceneProps(scene.id, { boardX: v }, false)}
            />
            <NumberInput
              label="Pin Offset Y"
              unit="px"
              min={-1200}
              max={1200}
              step={20}
              value={Number(scene.props?.boardY) || 0}
              onchange={(v) => editor.updateSceneProps(scene.id, { boardY: v }, false)}
            />
          </div>
        </section>
      {/if}

      <!-- Card-Specific Text Fields -->
      {#if scene.type === "pinned-photo"}
        <section class="space-y-2 pt-2.5 border-t border-white/8">
          <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Polaroid Caption</span>
          <input
            type="text"
            placeholder="Shown on bottom torn paper (or photo chin when SRT is active)..."
            class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1.5 text-xs text-white rtl-input"
            value={String(scene.props?.caption || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { caption: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </section>
      {:else if scene.type === "document-highlight"}
        <section class="space-y-2 pt-2.5 border-t border-white/8">
          <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Archival Document</span>
          <textarea
            rows="4"
            class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1.5 text-xs text-white rtl-input"
            value={String(scene.props?.excerpt || scene.cueText || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { excerpt: (e.currentTarget as HTMLTextAreaElement).value }, false)}
          ></textarea>
          <input
            type="text"
            placeholder="Source citation..."
            class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs text-white rtl-input"
            value={String(scene.props?.source || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { source: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </section>
      {:else if scene.type === "quote-card"}
        <section class="space-y-2 pt-2.5 border-t border-white/8">
          <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Quote Card</span>
          <textarea
            rows="3"
            class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1.5 text-xs text-white rtl-input"
            value={String(scene.props?.quote || scene.cueText || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { quote: (e.currentTarget as HTMLTextAreaElement).value }, false)}
          ></textarea>
          <input
            type="text"
            placeholder="Author..."
            class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs text-white rtl-input"
            value={String(scene.props?.author || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { author: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </section>
      {:else if scene.type === "stat-callout"}
        <section class="space-y-2 pt-2.5 border-t border-white/8">
          <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Stat Callout</span>
          <input
            type="text"
            placeholder="85%"
            class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs text-amber-300 mono-num"
            value={String(scene.props?.statValue || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { statValue: (e.currentTarget as HTMLInputElement).value }, false)}
          />
          <input
            type="text"
            placeholder="Stat description..."
            class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs text-white rtl-input"
            value={String(scene.props?.statLabel || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { statLabel: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </section>
      {:else if scene.type !== "media-slot" && scene.type !== "brand-outro"}
        <section class="space-y-2 pt-2.5 border-t border-white/8">
          <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Card Content</span>
          <input
            type="text"
            placeholder="Kicker"
            class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs text-white rtl-input"
            value={String(scene.props?.kicker || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { kicker: (e.currentTarget as HTMLInputElement).value }, false)}
          />
          <textarea
            rows="2"
            placeholder="Title"
            class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs text-white rtl-input"
            value={String(scene.props?.title || scene.label || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { title: (e.currentTarget as HTMLTextAreaElement).value }, false)}
          ></textarea>
          <input
            type="text"
            placeholder="Subtitle / CTA"
            class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs text-white rtl-input"
            value={String(scene.props?.subtitle || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { subtitle: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </section>
      {/if}

      <!-- Extras: Captions Visibility, Badge, SFX -->
      <section class="space-y-2 pt-2.5 border-t border-white/8">
        <label class="flex items-center justify-between cursor-pointer">
          <span class="text-zinc-300">Hide Captions During Scene</span>
          <input
            type="checkbox"
            class="accent-amber-400"
            checked={Boolean(scene.hideCaptions)}
            onchange={(e) =>
              editor.updateScene(scene.id, { hideCaptions: (e.currentTarget as HTMLInputElement).checked })}
          />
        </label>

        <label class="flex items-center justify-between cursor-pointer">
          <span class="text-zinc-300">Show Corner Badge</span>
          <input
            type="checkbox"
            class="accent-amber-400"
            checked={Boolean(scene.props?.showBadge)}
            onchange={(e) =>
              editor.updateSceneProps(scene.id, { showBadge: (e.currentTarget as HTMLInputElement).checked })}
          />
        </label>

        {#if scene.props?.showBadge}
          <div class="grid grid-cols-3 gap-1.5">
            <input
              type="text"
              placeholder="01"
              class="bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs mono-num"
              value={String(scene.props?.badgeNum || "")}
              oninput={(e) =>
                editor.updateSceneProps(scene.id, { badgeNum: (e.currentTarget as HTMLInputElement).value }, false)}
            />
            <input
              type="text"
              placeholder="Badge text"
              class="col-span-2 bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs rtl-input"
              value={String(scene.props?.badgeText || "")}
              oninput={(e) =>
                editor.updateSceneProps(scene.id, { badgeText: (e.currentTarget as HTMLInputElement).value }, false)}
            />
          </div>
        {/if}

        <!-- Per-Scene BGM Control -->
        {#if editor.storyboard}
          {@const globalBgmVol = editor.storyboard.settings.bgmVolume ?? DEFAULT_BGM_VOLUME}
          {@const effBgmVol = resolveSceneBgmVolume(scene, globalBgmVol)}
          {@const bgmOverridden = hasSceneBgmOverride(scene)}
          {@const boostPresetVol = Math.round((editor.activeProfile.audio?.bgmIntroOutroVolume ?? 0.45) * 100)}
          <div class="space-y-2 pt-2 border-t border-white/8">
            <div class="flex items-center justify-between gap-1.5">
              <div class="flex items-center gap-1.5">
                <Music class="w-3.5 h-3.5 text-purple-400" />
                <span class="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                  Scene BGM
                </span>
              </div>
              <div class="flex items-center gap-1.5">
                {#if scene.bgmMuted}
                  <span class="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/35 text-[10px] text-rose-300 font-medium">
                    Muted
                  </span>
                {:else if typeof scene.bgmVolume === "number"}
                  <span class="px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-400/40 text-[10px] text-purple-200 mono-num font-medium">
                    Custom {Math.round(effBgmVol * 100)}%
                  </span>
                {:else}
                  <span class="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] text-zinc-400 mono-num">
                    Global {Math.round(globalBgmVol * 100)}%
                  </span>
                {/if}
                {#if bgmOverridden}
                  <button
                    type="button"
                    class="text-[10px] text-zinc-400 hover:text-amber-300 flex items-center gap-0.5 cursor-pointer"
                    onclick={() => editor.resetSceneBgm(scene.id)}
                    title="Reset scene BGM back to global volume"
                  >
                    <RotateCcw class="w-2.5 h-2.5" />
                  </button>
                {/if}
              </div>
            </div>

            <button
              type="button"
              class="w-full py-1.5 px-2.5 rounded-md border text-[11px] font-medium flex items-center justify-between cursor-pointer transition {scene.bgmMuted
                ? 'bg-rose-500/20 border-rose-500/45 text-rose-200 hover:bg-rose-500/25'
                : 'bg-zinc-900/90 border-white/12 text-zinc-200 hover:border-purple-400/45'}"
              onclick={() => editor.toggleSceneBgmMute(scene.id)}
            >
              <span class="flex items-center gap-1.5">
                {#if scene.bgmMuted}
                  <VolumeX class="w-3.5 h-3.5 text-rose-400" />
                  <span>BGM Muted on This Scene</span>
                {:else}
                  <Volume2 class="w-3.5 h-3.5 text-purple-400" />
                  <span>Mute BGM on This Scene</span>
                {/if}
              </span>
              <span class="text-[10px] mono-num opacity-75">
                {scene.bgmMuted ? "0%" : `${Math.round(effBgmVol * 100)}%`}
              </span>
            </button>

            <label class="space-y-1 block">
              <div class="flex justify-between text-[11px] text-zinc-400">
                <span>Scene BGM Volume</span>
                <span class="mono-num {scene.bgmMuted ? 'text-rose-300' : typeof scene.bgmVolume === 'number' ? 'text-purple-200' : 'text-zinc-300'}">
                  {Math.round(effBgmVol * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={effBgmVol}
                onpointerdown={() => editor.beginContinuousEdit()}
                oninput={(e) => {
                  const v = Number((e.currentTarget as HTMLInputElement).value);
                  if (v <= 0.001) {
                    editor.updateScene(scene.id, { bgmMuted: true, bgmVolume: 0 }, false);
                  } else {
                    editor.setSceneBgmVolume(scene.id, v, false);
                  }
                }}
                class="w-full accent-purple-400"
              />
            </label>

            <div class="grid grid-cols-4 gap-1">
              <button
                type="button"
                class="py-1 rounded border text-[10px] cursor-pointer transition {scene.bgmMuted
                  ? 'bg-rose-500/20 border-rose-500/45 text-rose-200 font-medium'
                  : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-rose-500/15 hover:text-rose-200'}"
                onclick={() => editor.updateScene(scene.id, { bgmMuted: true })}
              >
                Mute
              </button>
              <button
                type="button"
                class="py-1 rounded border text-[10px] mono-num cursor-pointer transition {!scene.bgmMuted && typeof scene.bgmVolume === 'number' && Math.round(scene.bgmVolume * 100) === 10
                  ? 'bg-purple-500/25 border-purple-400/50 text-purple-200 font-medium'
                  : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-purple-500/15 hover:text-purple-200'}"
                onclick={() => editor.setSceneBgmVolume(scene.id, 0.1)}
                title="Duck BGM down to 10%"
              >
                Duck 10%
              </button>
              <button
                type="button"
                class="py-1 rounded border text-[10px] cursor-pointer transition {!bgmOverridden
                  ? 'bg-amber-500/20 border-amber-400/45 text-amber-200 font-medium'
                  : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'}"
                onclick={() => editor.resetSceneBgm(scene.id)}
                title={`Inherit global BGM volume (${Math.round(globalBgmVol * 100)}%)`}
              >
                Global
              </button>
              <button
                type="button"
                class="py-1 rounded border text-[10px] mono-num cursor-pointer transition {!scene.bgmMuted && typeof scene.bgmVolume === 'number' && Math.round(scene.bgmVolume * 100) === boostPresetVol
                  ? 'bg-purple-500/25 border-purple-400/50 text-purple-200 font-medium'
                  : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-purple-500/15 hover:text-purple-200'}"
                onclick={() => editor.setSceneBgmVolume(scene.id, boostPresetVol / 100)}
                title={`Boost BGM to ${boostPresetVol}%`}
              >
                {boostPresetVol}%
              </button>
            </div>

            <button
              type="button"
              class="w-full py-1 rounded bg-white/5 hover:bg-purple-500/15 hover:text-purple-200 border border-white/10 text-[11px] text-zinc-300 cursor-pointer transition"
              onclick={() => editor.applySceneBgmToAll(Boolean(scene.bgmMuted), scene.bgmVolume)}
              title="Apply this scene's BGM mute/volume setting to all scenes"
            >
              Apply BGM Setting to All Scenes
            </button>

            {#if !editor.storyboard.settings.enableBgm || !editor.storyboard.settings.bgmFile}
              <div class="flex items-center justify-between gap-2 text-[10px] text-amber-300/85 bg-amber-500/10 border border-amber-500/25 rounded px-2 py-1">
                <span>
                  {!editor.storyboard.settings.bgmFile
                    ? "No BGM track selected (Settings tab)"
                    : "Global BGM is currently disabled"}
                </span>
                {#if editor.storyboard.settings.bgmFile && !editor.storyboard.settings.enableBgm}
                  <button
                    type="button"
                    class="px-1.5 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/35 text-amber-200 font-medium cursor-pointer shrink-0"
                    onclick={() => editor.updateSettings({ enableBgm: true })}
                  >
                    Enable
                  </button>
                {/if}
              </div>
            {/if}
          </div>
        {/if}

        <div class="space-y-1.5 block pt-2 border-t border-white/8">
          <span class="text-[11px] text-zinc-400 block">Transition SFX</span>
          <div class="flex items-center gap-1.5">
            <Select
              size="xs"
              value={scene.sfx || "auto"}
              options={sfxOptions}
              class="flex-1 min-w-0"
              onchange={(v) => {
                editor.updateScene(scene.id, { sfx: v });
                if (v && v !== "none") editor.previewSfx(v);
              }}
            />
            <button
              type="button"
              class="p-1.5 rounded bg-white/6 hover:bg-amber-400/20 text-zinc-300 hover:text-amber-300 border border-white/10 transition cursor-pointer disabled:opacity-35 shrink-0"
              disabled={!editor.resolveSfxPath(scene.sfx || "auto")}
              onclick={() => editor.previewSfx(scene.sfx || "auto")}
              title="Preview transition SFX"
            >
              <Play class="w-3 h-3 fill-current" />
            </button>
            <button
              type="button"
              class="p-1.5 rounded bg-white/6 hover:bg-amber-400/20 text-zinc-300 hover:text-amber-300 border border-white/10 transition cursor-pointer shrink-0"
              onclick={() => pickAndAssignSfx(scene.id)}
              title="Import new SFX file into _assets/sfx/"
            >
              <Plus class="w-3 h-3" />
            </button>
          </div>
          <button
            type="button"
            class="w-full py-1 rounded bg-white/5 hover:bg-amber-500/15 hover:text-amber-200 border border-white/10 text-[11px] text-zinc-300 cursor-pointer transition"
            onclick={() => editor.applySfxToAll(scene.sfx || "auto")}
            title="Apply this transition SFX to all scenes in the episode"
          >
            Apply SFX to All Scenes
          </button>
          {#if editor.storyboard && !editor.storyboard.settings.enableSfx}
            <div class="flex items-center justify-between gap-2 text-[10px] text-amber-300/85 bg-amber-500/10 border border-amber-500/25 rounded px-2 py-1">
              <span>Transition SFX is currently muted</span>
              <button
                type="button"
                class="px-1.5 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/35 text-amber-200 font-medium cursor-pointer shrink-0"
                onclick={() => editor.updateSettings({ enableSfx: true })}
              >
                Enable
              </button>
            </div>
          {/if}
        </div>
      </section>

    <!-- Caption Inspector -->
    {:else if editor.selectedCaption}
      {@const cap = editor.selectedCaption}
      {@const capDur = roundMs(cap.end - cap.start)}
      {@const words = cap.text.trim().split(/\s+/).filter(Boolean)}
      {@const timedWords = getResolvedCaptionWords(cap)}
      {@const capStyle = mergeCaptionStyle(editor.activeProfile.captions, cap)}
      {@const overrideCount = TYPOGRAPHY_OVERRIDE_KEYS.filter((k) => cap[k] !== undefined).length}
      {@const highlightOn = cap.highlightEnabled ?? true}

      <section class="space-y-2">
        <span class="text-[11px] text-zinc-400 block">Caption Text (RTL / Bilingual)</span>
        <textarea
          rows="3"
          class="w-full bg-zinc-900 border border-white/15 rounded-md px-2.5 py-2 text-sm text-white rtl-input leading-relaxed outline-none focus:border-amber-400"
          value={cap.text}
          oninput={(e) =>
            editor.updateCaption(cap.id, { text: (e.currentTarget as HTMLTextAreaElement).value })}
        ></textarea>

        <div class="space-y-1">
          <span class="text-[10px] text-zinc-400 block">Tap a word to highlight in gold:</span>
          <div
            class="flex flex-wrap items-baseline gap-1"
            dir={/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(cap.text) ? "rtl" : "ltr"}
          >
            {#each words as w}
              <button
                class="px-2 py-0.5 rounded text-xs rtl-input border cursor-pointer transition {cap.highlight === w
                  ? 'bg-amber-400 text-zinc-950 font-semibold border-amber-300'
                  : 'bg-zinc-900 text-zinc-300 border-white/10 hover:border-amber-400/50'}"
                onclick={() =>
                  editor.updateCaption(cap.id, { highlight: cap.highlight === w ? "" : w })}
              >
                {w}
              </button>
            {/each}
          </div>
        </div>
      </section>

      <!-- Per-caption word highlight: on/off, mode & colors (independent of profile) -->
      <section class="space-y-2 pt-2.5 border-t border-white/8">
        <div class="flex items-center justify-between">
          <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
            Word Highlight
          </span>
          <button
            class="text-[10px] text-zinc-400 hover:text-amber-300 flex items-center gap-0.5 cursor-pointer"
            onclick={() => clearOverrideKeys(cap, HIGHLIGHT_OVERRIDE_KEYS)}
          >
            <RotateCcw class="w-3 h-3" />
            Reset
          </button>
        </div>

        <label
          class="flex items-center justify-between px-2 py-1.5 rounded-md bg-white/[0.03] border border-white/8 cursor-pointer"
        >
          <span class="text-[11px] text-zinc-200">Highlight words on this caption</span>
          <input
            type="checkbox"
            class="accent-amber-400"
            checked={highlightOn}
            onchange={(e) =>
              editor.updateCaption(cap.id, {
                highlightEnabled: (e.currentTarget as HTMLInputElement).checked
              })}
          />
        </label>

        {#if highlightOn}
          <div class="grid grid-cols-2 gap-2">
            <div class="space-y-1">
              <span class="text-[11px] text-zinc-400 block">Mode</span>
              <Select
                size="xs"
                value={cap.highlightMode ?? editor.activeProfile.captions.highlightMode ?? "color"}
                options={HIGHLIGHT_MODE_OPTIONS}
                onchange={(v) =>
                  editor.updateCaption(cap.id, { highlightMode: v as CaptionHighlightMode })}
              />
            </div>
            <div class="space-y-1">
              <span class="text-[11px] text-zinc-400 block">Highlighted word</span>
              <div
                class="h-7 flex items-center px-2 rounded-md bg-[#151821] border border-white/12 text-[11px] text-zinc-300 truncate rtl-input"
                title="Tap a word in the text box above to change it"
              >
                {cap.highlight || "— none selected —"}
              </div>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <label class="space-y-1">
              <span class="text-[10px] text-zinc-400">Highlight Color</span>
              <input
                type="color"
                value={colorSwatch(capStyle.highlightBg, "#F5C518")}
                oninput={(e) =>
                  editor.updateCaption(
                    cap.id,
                    { highlightBg: (e.currentTarget as HTMLInputElement).value },
                    false
                  )}
                class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
              />
            </label>
            <label class="space-y-1">
              <span class="text-[10px] text-zinc-400">Highlight Text</span>
              <input
                type="color"
                value={colorSwatch(capStyle.highlightText, "#141413")}
                oninput={(e) =>
                  editor.updateCaption(
                    cap.id,
                    { highlightText: (e.currentTarget as HTMLInputElement).value },
                    false
                  )}
                class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
              />
            </label>
          </div>
        {/if}
      </section>

      {#if timedWords.length > 0}
        <section class="space-y-1.5 pt-2.5 border-t border-white/8">
          <div class="flex items-center justify-between">
            <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
              Spoken Word Sync
            </span>
            <button
              class="text-[10px] text-zinc-400 hover:text-amber-300 flex items-center gap-0.5 cursor-pointer"
              onclick={() =>
                editor.updateCaption(cap.id, {
                  words: buildTimedWords(cap.text, cap.start, cap.end)
                })}
              title="Auto-distribute word timings evenly across caption duration"
            >
              <RotateCcw class="w-2.5 h-2.5" />
              Auto
            </button>
          </div>
          <div class="space-y-1 max-h-36 overflow-y-auto pr-0.5">
            {#each timedWords as tw, wi}
              {@const isWordActive = editor.currentTime >= tw.start && editor.currentTime < tw.end}
              <div
                class="flex items-center gap-1.5 px-1.5 py-1 rounded border text-[11px] {isWordActive
                  ? 'bg-amber-400/15 border-amber-400/45'
                  : 'bg-zinc-900/70 border-white/8'}"
              >
                <button
                  class="flex-1 text-right rtl-input truncate cursor-pointer {isWordActive
                    ? 'text-amber-300 font-semibold'
                    : 'text-zinc-200 hover:text-white'}"
                  onclick={() => editor.seek(tw.start)}
                  title="Seek playhead to this word"
                >
                  {tw.word}
                </button>
                <input
                  type="number"
                  step="0.01"
                  min={cap.start}
                  max={cap.end}
                  class="w-16 bg-zinc-950 border border-white/10 rounded px-1 py-0.5 text-[10px] mono-num text-zinc-200 text-center"
                  value={tw.start}
                  onchange={(e) => {
                    const v = parseFloat((e.currentTarget as HTMLInputElement).value);
                    if (!Number.isNaN(v)) updateCaptionWordStart(cap, wi, v);
                  }}
                />
                <button
                  class="px-1.5 py-0.5 rounded bg-white/6 hover:bg-amber-400/20 hover:text-amber-200 text-[9px] text-zinc-400 cursor-pointer shrink-0"
                  onclick={() => updateCaptionWordStart(cap, wi, editor.currentTime)}
                  title="Set this word's spoken start time to current playhead"
                >
                  Now
                </button>
              </div>
            {/each}
          </div>
        </section>
      {/if}

      <section class="space-y-2 pt-2.5 border-t border-white/8">
        <div class="flex items-center justify-between">
          <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
            Timing (ms)
          </span>
          <span class="mono-num text-[11px] text-emerald-300">{capDur.toFixed(3)}s</span>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div class="space-y-1">
            <span class="text-[10px] text-zinc-400 block">Start (sec)</span>
            <input
              type="number"
              step="0.001"
              min="0"
              class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs mono-num text-white"
              value={cap.start}
              onchange={(e) => {
                const v = parseFloat((e.currentTarget as HTMLInputElement).value);
                if (!Number.isNaN(v)) editor.updateCaption(cap.id, { start: v });
              }}
            />
            <div class="flex gap-1">
              <button
                class="flex-1 py-0.5 rounded bg-white/5 hover:bg-white/12 text-[10px] mono-num cursor-pointer"
                onclick={() => editor.updateCaption(cap.id, { start: cap.start - 0.01 })}
              >
                -10ms
              </button>
              <button
                class="flex-1 py-0.5 rounded bg-white/5 hover:bg-white/12 text-[10px] mono-num cursor-pointer"
                onclick={() => editor.updateCaption(cap.id, { start: cap.start + 0.01 })}
              >
                +10ms
              </button>
            </div>
          </div>
          <div class="space-y-1">
            <span class="text-[10px] text-zinc-400 block">End (sec)</span>
            <input
              type="number"
              step="0.001"
              min="0.05"
              class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs mono-num text-white"
              value={cap.end}
              onchange={(e) => {
                const v = parseFloat((e.currentTarget as HTMLInputElement).value);
                if (!Number.isNaN(v)) editor.updateCaption(cap.id, { end: v });
              }}
            />
            <div class="flex gap-1">
              <button
                class="flex-1 py-0.5 rounded bg-white/5 hover:bg-white/12 text-[10px] mono-num cursor-pointer"
                onclick={() => editor.updateCaption(cap.id, { end: cap.end - 0.01 })}
              >
                -10ms
              </button>
              <button
                class="flex-1 py-0.5 rounded bg-white/5 hover:bg-white/12 text-[10px] mono-num cursor-pointer"
                onclick={() => editor.updateCaption(cap.id, { end: cap.end + 0.01 })}
              >
                +10ms
              </button>
            </div>
          </div>
        </div>

        <button
          class="w-full py-1.5 rounded bg-white/6 hover:bg-white/12 text-zinc-200 flex items-center justify-center gap-1 cursor-pointer"
          onclick={() => editor.splitCaptionAt(cap.id, editor.currentTime)}
        >
          <Scissors class="w-3.5 h-3.5 text-amber-400" />
          <span>Split Caption at Playhead</span>
        </button>
      </section>

      <!-- Per-caption typography & color overrides -->
      <section class="space-y-2 pt-2.5 border-t border-white/8">
        <div class="flex items-center justify-between">
          <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
            Typography &amp; Style
            {#if overrideCount > 0}
              <span class="text-amber-300 normal-case font-normal">· {overrideCount} custom</span>
            {/if}
          </span>
          <button
            class="text-[10px] text-zinc-400 hover:text-amber-300 flex items-center gap-0.5 cursor-pointer"
            onclick={() => editor.updateCaption(cap.id, clearCaptionOverrides())}
            title="Revert every style override on this caption back to the profile"
          >
            <RotateCcw class="w-3 h-3" />
            Reset all
          </button>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div class="space-y-1">
            <span class="text-[11px] text-zinc-400 block">Style</span>
            <Select
              size="xs"
              value={cap.style ?? ""}
              options={CAPTION_STYLE_SELECT_OPTIONS}
              onchange={(v) =>
                editor.updateCaption(cap.id, { style: v ? (v as CaptionStyle) : undefined })}
            />
          </div>
          <div class="space-y-1">
            <span class="text-[11px] text-zinc-400 block">Weight</span>
            <Select
              size="xs"
              value={cap.fontWeight ? String(cap.fontWeight) : ""}
              options={CAPTION_WEIGHT_OPTIONS}
              onchange={(v) =>
                editor.updateCaption(cap.id, { fontWeight: v ? Number(v) : undefined })}
            />
          </div>
        </div>

        <div class="space-y-1">
          <span class="text-[11px] text-zinc-400 block">Font</span>
          <FontPicker
            size="xs"
            allowEmpty={true}
            emptyLabel="Profile Default"
            value={cap.fontFamily ?? ""}
            families={editor.availableFontFamilies}
            onchange={(v) => editor.updateCaption(cap.id, { fontFamily: v || undefined })}
          />
        </div>

        <div class="grid grid-cols-3 gap-2">
          <NumberInput
            label="Line Height"
            min={0.95}
            max={2}
            step={0.05}
            precision={2}
            value={cap.lineHeight ?? capStyle.lineHeight ?? 1.32}
            onchange={(v) => editor.updateCaption(cap.id, { lineHeight: v }, false)}
          />
          <NumberInput
            label="Letter Sp"
            unit="px"
            min={-4}
            max={16}
            step={0.5}
            precision={1}
            value={cap.letterSpacing ?? capStyle.letterSpacing ?? 0}
            onchange={(v) => editor.updateCaption(cap.id, { letterSpacing: v }, false)}
          />
          <NumberInput
            label="Stroke"
            unit="px"
            min={0}
            max={24}
            step={1}
            title="Outline width (0 = no outline)"
            value={cap.strokeWidth ?? capStyle.strokeWidth ?? 0}
            onchange={(v) => editor.updateCaption(cap.id, { strokeWidth: v }, false)}
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div class="space-y-1">
            <span class="text-[11px] text-zinc-400 block">Animation</span>
            <Select
              size="xs"
              value={cap.animation ?? ""}
              options={CAPTION_ANIM_OPTIONS}
              onchange={(v) =>
                editor.updateCaption(cap.id, { animation: v ? (v as CaptionAnimationMode) : undefined })}
            />
          </div>
          <label
            class="flex items-center justify-between px-2 py-1.5 rounded-md bg-white/[0.03] border border-white/8 cursor-pointer self-end"
          >
            <span class="text-[11px] text-zinc-200">UPPERCASE</span>
            <input
              type="checkbox"
              class="accent-amber-400"
              checked={cap.uppercase ?? false}
              onchange={(e) => {
                const on = (e.currentTarget as HTMLInputElement).checked;
                editor.updateCaption(cap.id, {
                  uppercase: on
                    ? true
                    : editor.activeProfile.captions.uppercase
                      ? false
                      : undefined
                });
              }}
            />
          </label>
        </div>

        <div class="grid grid-cols-4 gap-1.5">
          <label class="space-y-1 min-w-0">
            <span class="text-[10px] text-zinc-400 block truncate">Text</span>
            <input
              type="color"
              value={colorSwatch(capStyle.pillText, "#FAF4E8")}
              oninput={(e) =>
                editor.updateCaption(
                  cap.id,
                  { pillText: (e.currentTarget as HTMLInputElement).value },
                  false
                )}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
          <label class="space-y-1 min-w-0">
            <span class="text-[10px] text-zinc-400 block truncate">Box BG</span>
            <input
              type="color"
              value={colorSwatch(capStyle.pillBg, "#141413")}
              oninput={(e) =>
                editor.updateCaption(
                  cap.id,
                  { pillBg: (e.currentTarget as HTMLInputElement).value },
                  false
                )}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
          <label class="space-y-1 min-w-0">
            <span class="text-[10px] text-zinc-400 block truncate">Upcoming</span>
            <input
              type="color"
              value={colorSwatch(capStyle.upcomingText, "#8F8A7E")}
              oninput={(e) =>
                editor.updateCaption(
                  cap.id,
                  { upcomingText: (e.currentTarget as HTMLInputElement).value },
                  false
                )}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
          <label class="space-y-1 min-w-0">
            <span class="text-[10px] text-zinc-400 block truncate">Stroke</span>
            <input
              type="color"
              value={colorSwatch(capStyle.strokeColor, "#141413")}
              oninput={(e) =>
                editor.updateCaption(
                  cap.id,
                  { strokeColor: (e.currentTarget as HTMLInputElement).value },
                  false
                )}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
        </div>
      </section>

      <section class="space-y-2 pt-2.5 border-t border-white/8">
        <div class="flex items-center justify-between">
          <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Position & Size Override</span>
          <button
            class="text-[10px] text-zinc-400 hover:text-amber-300 flex items-center gap-0.5 cursor-pointer"
            onclick={() =>
              editor.updateCaption(cap.id, { offsetX: 0, offsetY: 0, fontSizeOverride: undefined })}
          >
            <RotateCcw class="w-3 h-3" />
            Reset
          </button>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <NumberInput
            label="Offset X"
            unit="px"
            min={-400}
            max={400}
            step={5}
            value={cap.offsetX || 0}
            onchange={(v) => editor.updateCaption(cap.id, { offsetX: v }, false)}
          />
          <NumberInput
            label="Offset Y"
            unit="px"
            min={-600}
            max={600}
            step={5}
            value={cap.offsetY || 0}
            onchange={(v) => editor.updateCaption(cap.id, { offsetY: v }, false)}
          />
        </div>

        <NumberInput
          label={`Font Size Override (${cap.fontSizeOverride ? "Custom" : "Profile Default"})`}
          unit="px"
          min={20}
          max={160}
          step={2}
          value={cap.fontSizeOverride ||
            (editor.storyboard?.format === "9x16"
              ? editor.activeProfile.captions.fontSize9x16
              : editor.activeProfile.captions.fontSize16x9)}
          onchange={(v) => editor.updateCaption(cap.id, { fontSizeOverride: v }, false)}
        />

        <button
          class="w-full py-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 flex items-center justify-center gap-1 cursor-pointer mt-2"
          onclick={() => editor.deleteCaption(cap.id)}
        >
          <Trash2 class="w-3.5 h-3.5" />
          <span>Delete Caption</span>
        </button>
      </section>
    {:else}
      <div class="h-full flex flex-col items-center justify-center text-center text-zinc-500 px-4 gap-2">
        <p>Select any visual scene or caption beat on the timeline to inspect & tweak it with millisecond precision.</p>
      </div>
    {/if}
  </div>
</aside>
