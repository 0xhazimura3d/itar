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
    SlidersHorizontal,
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
    CAPTION_ANIMATION_OPTIONS,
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
  import PanelSection from "./ui/PanelSection.svelte";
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
    ...CAPTION_ANIMATION_OPTIONS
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

<aside class="w-[304px] shrink-0 bg-[#141415] border-l border-[#ededed]/[0.08] flex flex-col h-full overflow-hidden select-none text-xs">
  <div class="h-12 px-4 bg-[#0f0f10] border-b border-[#ededed]/[0.08] flex items-center justify-between shrink-0">
    <div class="font-medium text-[#ededed] flex items-center gap-2">
      {#if editor.selectedScene}
        <Film class="w-4 h-4 text-[#f0be2e]" strokeWidth={1.6} />
        <span>Scene inspector</span>
      {:else if editor.selectedCaption}
        <Type class="w-4 h-4 text-[#4cc38a]" strokeWidth={1.6} />
        <span>Caption inspector</span>
      {:else}
        <SlidersHorizontal class="w-4 h-4 text-[#85858b]" strokeWidth={1.6} />
        <span>Inspector</span>
      {/if}
    </div>
    {#if editor.selectedScene}
      <span class="mono-num text-[11px] text-[#85858b]">{editor.selectedScene.id}</span>
    {:else if editor.selectedCaption}
      <span class="mono-num text-[11px] text-[#85858b]">{editor.selectedCaption.id}</span>
    {/if}
  </div>

  <div class="flex-1 overflow-y-auto">
    {#if editor.selectedScene}
      {@const scene = editor.selectedScene}
      {@const isVid = isVideoFilename(scene.mediaFile)}
      {@const probe = scene.mediaFile ? editor.mediaProbes[scene.mediaFile] : undefined}
      {@const dur = roundMs(scene.end - scene.start)}

      <!-- 1. Clip & Timing -->
      <PanelSection title="Clip & timing" open={true} meta={`${dur.toFixed(3)}s`} accentMeta={true}>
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
            class="w-7 h-7 flex items-center justify-center rounded-md border transition-colors duration-150 cursor-pointer shrink-0 {scene.locked
              ? 'bg-[#232325] border-[#f0be2e]/50 text-[#f0be2e]'
              : 'bg-[#19191b] border-[#ededed]/[0.1] text-[#85858b] hover:text-[#ededed] hover:bg-[#232325]'}"
            onclick={() => editor.updateScene(scene.id, { locked: !scene.locked })}
            title="Lock scene during edits and SRT re-sync"
          >
            {#if scene.locked}
              <Lock class="w-3.5 h-3.5" strokeWidth={1.6} />
            {:else}
              <Unlock class="w-3.5 h-3.5" strokeWidth={1.6} />
            {/if}
          </button>
        </div>

        <label class="space-y-1 block">
          <span class="text-[11px] text-[#a1a1a6]">Label / cue note</span>
          <input
            type="text"
            class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
            value={scene.label || ""}
            oninput={(e) =>
              editor.updateScene(scene.id, { label: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </label>

        <div class="grid grid-cols-2 gap-2">
          <div class="space-y-1.5">
            <span class="text-[11px] text-[#a1a1a6] block">Start (sec)</span>
            <input
              type="number"
              step="0.001"
              min="0"
              class="w-full h-7 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2 text-xs mono-num text-[#ededed] outline-none focus:border-[#f0be2e]/60"
              value={scene.start}
              onchange={(e) => {
                const v = parseFloat((e.currentTarget as HTMLInputElement).value);
                if (!Number.isNaN(v)) editor.updateScene(scene.id, { start: v });
              }}
            />
            <div class="flex gap-1">
              <button
                class="flex-1 h-6 rounded bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[11px] text-[#a1a1a6] hover:text-[#ededed] mono-num transition-colors duration-150 cursor-pointer"
                onclick={() => editor.updateScene(scene.id, { start: scene.start - 0.01 })}
              >
                -10ms
              </button>
              <button
                class="flex-1 h-6 rounded bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[11px] text-[#a1a1a6] hover:text-[#ededed] mono-num transition-colors duration-150 cursor-pointer"
                onclick={() => editor.updateScene(scene.id, { start: scene.start + 0.01 })}
              >
                +10ms
              </button>
            </div>
          </div>

          <div class="space-y-1.5">
            <span class="text-[11px] text-[#a1a1a6] block">End (sec)</span>
            <input
              type="number"
              step="0.001"
              min="0.05"
              class="w-full h-7 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2 text-xs mono-num text-[#ededed] outline-none focus:border-[#f0be2e]/60"
              value={scene.end}
              onchange={(e) => {
                const v = parseFloat((e.currentTarget as HTMLInputElement).value);
                if (!Number.isNaN(v)) editor.updateScene(scene.id, { end: v });
              }}
            />
            <div class="flex gap-1">
              <button
                class="flex-1 h-6 rounded bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[11px] text-[#a1a1a6] hover:text-[#ededed] mono-num transition-colors duration-150 cursor-pointer"
                onclick={() => editor.updateScene(scene.id, { end: scene.end - 0.01 })}
              >
                -10ms
              </button>
              <button
                class="flex-1 h-6 rounded bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[11px] text-[#a1a1a6] hover:text-[#ededed] mono-num transition-colors duration-150 cursor-pointer"
                onclick={() => editor.updateScene(scene.id, { end: scene.end + 0.01 })}
              >
                +10ms
              </button>
            </div>
          </div>
        </div>
      </PanelSection>

      <!-- 2. Media & Framing -->
      {#if scene.type === "media-slot" || scene.type === "pinned-photo"}
        <PanelSection
          title="Media & framing"
          open={true}
          meta={scene.mediaFile ? (isVid ? "Video" : "Image") : "Empty"}
        >
          {#snippet actions()}
            {#if scene.mediaFile}
              <button
                class="text-[11px] text-[#85858b] hover:text-[#e5484d] flex items-center gap-0.5 transition-colors duration-150 cursor-pointer"
                onclick={() => editor.updateScene(scene.id, { mediaFile: "" })}
                title="Clear assigned media"
              >
                <X class="w-3 h-3" strokeWidth={1.6} />
                <span>Clear</span>
              </button>
            {/if}
          {/snippet}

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
            <div class="p-2.5 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.08] space-y-2.5">
              <div class="flex items-center justify-between text-[11px]">
                <span class="font-medium text-[#ededed]">Video clip trim</span>
                <span class="mono-num text-[#85858b]">{clipDur.toFixed(2)}s</span>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <label class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6]">Trim in (s)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={clipDur}
                    class="w-full h-7 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2 text-xs mono-num text-[#ededed] outline-none focus:border-[#f0be2e]/60"
                    value={tStart}
                    oninput={(e) =>
                      editor.updateSceneProps(scene.id, {
                        trimStart: Math.max(0, parseFloat((e.currentTarget as HTMLInputElement).value) || 0)
                      })}
                  />
                </label>
                <label class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6]">Trim out (s)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.05"
                    max={clipDur}
                    class="w-full h-7 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2 text-xs mono-num text-[#ededed] outline-none focus:border-[#f0be2e]/60"
                    value={tEnd}
                    oninput={(e) =>
                      editor.updateSceneProps(scene.id, {
                        trimEnd: Math.max(0.05, parseFloat((e.currentTarget as HTMLInputElement).value) || clipDur)
                      })}
                  />
                </label>
              </div>
              <label class="space-y-1 block">
                <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                  <span>Playback speed</span>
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
                  class="w-full"
                />
              </label>
              <button
                class="w-full h-7 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.1] text-[#ededed] text-xs flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer disabled:opacity-40"
                disabled={bakingSlice}
                onclick={bakeVideoSlice}
                title="Creates a trimmed MP4 file in 03_ai-visuals/ via FFmpeg"
              >
                <Scissors class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
                <span>{bakingSlice ? "Slicing clip" : "Bake trimmed MP4"}</span>
              </button>
            </div>
          {/if}

          <!-- Framing & Motion -->
          <div class="space-y-2.5 pt-1">
            <div class="flex items-center justify-between">
              <span class="text-[11px] font-medium text-[#a1a1a6]">Motion &amp; crop</span>
              <button
                class="text-[11px] text-[#85858b] hover:text-[#ededed] flex items-center gap-1 transition-colors duration-150 cursor-pointer"
                onclick={() => editor.updateSceneProps(scene.id, { cropX: 0, cropY: 0, cropScale: 1 })}
              >
                <RotateCcw class="w-3 h-3" strokeWidth={1.6} />
                <span>Reset</span>
              </button>
            </div>

            <Select
              size="xs"
              value={scene.motion || "zoom-in-slow"}
              options={MOTIONS}
              onchange={(v) => editor.updateScene(scene.id, { motion: v as MotionPreset })}
            />

            <label class="space-y-1 block">
              <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                <span>Zoom scale</span>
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
                class="w-full"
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

            <label class="space-y-1 block">
              <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                <span>Scrim dim override</span>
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
                class="w-full"
              />
            </label>
          </div>
        </PanelSection>
      {/if}

      <!-- 3. Evidence Wall Pin (conditional) -->
      {#if editor.activeProfile.framing?.mode === "evidence-wall" && scene.type !== "brand-outro"}
        <PanelSection title="Evidence wall pin" open={true}>
          {#snippet actions()}
            <button
              type="button"
              class="text-[11px] text-[#85858b] hover:text-[#ededed] flex items-center gap-1 transition-colors duration-150 cursor-pointer"
              onclick={() => editor.updateSceneProps(scene.id, { boardX: 0, boardY: 0, stickyNote: "" })}
            >
              <RotateCcw class="w-3 h-3" strokeWidth={1.6} />
              <span>Reset</span>
            </button>
          {/snippet}

          <label class="space-y-1 block">
            <span class="text-[11px] text-[#a1a1a6] block">Sticky note label</span>
            <input
              type="text"
              placeholder="e.g. 1967 · دليل 02"
              class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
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
              label="Pin offset X"
              unit="px"
              min={-1200}
              max={1200}
              step={20}
              value={Number(scene.props?.boardX) || 0}
              onchange={(v) => editor.updateSceneProps(scene.id, { boardX: v }, false)}
            />
            <NumberInput
              label="Pin offset Y"
              unit="px"
              min={-1200}
              max={1200}
              step={20}
              value={Number(scene.props?.boardY) || 0}
              onchange={(v) => editor.updateSceneProps(scene.id, { boardY: v }, false)}
            />
          </div>
        </PanelSection>
      {/if}

      <!-- 4. Card-Specific Text Fields -->
      {#if scene.type === "pinned-photo"}
        <PanelSection title="Polaroid caption" open={true}>
          <input
            type="text"
            placeholder="Shown on photo chin or torn paper"
            class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
            value={String(scene.props?.caption || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { caption: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </PanelSection>
      {:else if scene.type === "document-highlight"}
        <PanelSection title="Archival document" open={true}>
          <textarea
            rows="4"
            class="w-full bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 py-2 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
            value={String(scene.props?.excerpt || scene.cueText || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { excerpt: (e.currentTarget as HTMLTextAreaElement).value }, false)}
          ></textarea>
          <input
            type="text"
            placeholder="Source citation"
            class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
            value={String(scene.props?.source || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { source: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </PanelSection>
      {:else if scene.type === "quote-card"}
        <PanelSection title="Quote card" open={true}>
          <textarea
            rows="3"
            class="w-full bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 py-2 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
            value={String(scene.props?.quote || scene.cueText || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { quote: (e.currentTarget as HTMLTextAreaElement).value }, false)}
          ></textarea>
          <input
            type="text"
            placeholder="Author"
            class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
            value={String(scene.props?.author || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { author: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </PanelSection>
      {:else if scene.type === "stat-callout"}
        <PanelSection title="Stat callout" open={true}>
          <input
            type="text"
            placeholder="85%"
            class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#f0be2e] mono-num outline-none focus:border-[#f0be2e]/60"
            value={String(scene.props?.statValue || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { statValue: (e.currentTarget as HTMLInputElement).value }, false)}
          />
          <input
            type="text"
            placeholder="Stat description"
            class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
            value={String(scene.props?.statLabel || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { statLabel: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </PanelSection>
      {:else if scene.type !== "media-slot" && scene.type !== "brand-outro"}
        <PanelSection title="Card content" open={true}>
          <input
            type="text"
            placeholder="Kicker"
            class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
            value={String(scene.props?.kicker || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { kicker: (e.currentTarget as HTMLInputElement).value }, false)}
          />
          <textarea
            rows="2"
            placeholder="Title"
            class="w-full bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 py-2 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
            value={String(scene.props?.title || scene.label || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { title: (e.currentTarget as HTMLTextAreaElement).value }, false)}
          ></textarea>
          <input
            type="text"
            placeholder="Subtitle / CTA"
            class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
            value={String(scene.props?.subtitle || "")}
            oninput={(e) =>
              editor.updateSceneProps(scene.id, { subtitle: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </PanelSection>
      {/if}

      <!-- 5. Incoming Scene Transition -->
      <PanelSection
        title="Transition in"
        open={false}
        meta={scene.transition && scene.transition !== "none" ? scene.transition : "None"}
      >
        {#snippet actions()}
          {#if scene.transition && scene.transition !== "none"}
            <button
              class="text-[11px] text-[#f0be2e] hover:text-[#f5cd54] flex items-center gap-1 cursor-pointer transition-colors duration-150"
              onclick={() => {
                editor.seek(Math.max(0, scene.start - 0.25));
                editor.isPlaying = true;
              }}
              title="Preview transition from 250ms before cut"
            >
              <Play class="w-2.5 h-2.5 fill-current" />
              <span>Preview</span>
            </button>
          {/if}
        {/snippet}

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
            label="Duration"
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
          class="w-full h-7 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#a1a1a6] hover:text-[#ededed] cursor-pointer transition-colors duration-150"
          onclick={() =>
            editor.applyTransitionToAll(
              scene.transition || "none",
              scene.transitionDuration ?? 0.35
            )}
          title="Apply this transition and duration to all scenes"
        >
          Apply to all scenes
        </button>
      </PanelSection>

      <!-- 6. Audio (Per-Scene BGM & SFX) -->
      <PanelSection
        title="Audio & SFX"
        open={false}
        meta={scene.bgmMuted
          ? "Muted"
          : typeof scene.bgmVolume === "number"
            ? `${Math.round(scene.bgmVolume * 100)}%`
            : "Global"}
      >
        {#if editor.storyboard}
          {@const globalBgmVol = editor.storyboard.settings.bgmVolume ?? DEFAULT_BGM_VOLUME}
          {@const effBgmVol = resolveSceneBgmVolume(scene, globalBgmVol)}
          {@const bgmOverridden = hasSceneBgmOverride(scene)}
          {@const boostPresetVol = Math.round((editor.activeProfile.audio?.bgmIntroOutroVolume ?? 0.45) * 100)}
          <div class="space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 text-[#a1a1a6]">
                <Music class="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.6} />
                <span class="text-[11px] font-medium text-[#ededed]">Scene BGM</span>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="text-[11px] mono-num {scene.bgmMuted ? 'text-[#e5484d]' : 'text-[#85858b]'}">
                  {scene.bgmMuted
                    ? "Muted"
                    : typeof scene.bgmVolume === "number"
                      ? `Custom ${Math.round(effBgmVol * 100)}%`
                      : `Global ${Math.round(globalBgmVol * 100)}%`}
                </span>
                {#if bgmOverridden}
                  <button
                    type="button"
                    class="text-[#85858b] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
                    onclick={() => editor.resetSceneBgm(scene.id)}
                    title="Reset scene BGM to global volume"
                  >
                    <RotateCcw class="w-3 h-3" strokeWidth={1.6} />
                  </button>
                {/if}
              </div>
            </div>

            <button
              type="button"
              class="w-full h-8 px-2.5 rounded-md border text-xs flex items-center justify-between cursor-pointer transition-colors duration-150 {scene.bgmMuted
                ? 'bg-[#1f1516] border-[#e5484d]/40 text-[#ededed]'
                : 'bg-[#19191b] border-[#ededed]/[0.08] text-[#ededed] hover:bg-[#232325]'}"
              onclick={() => editor.toggleSceneBgmMute(scene.id)}
            >
              <span class="flex items-center gap-2">
                {#if scene.bgmMuted}
                  <VolumeX class="w-3.5 h-3.5 text-[#e5484d]" strokeWidth={1.6} />
                  <span>BGM muted on scene</span>
                {:else}
                  <Volume2 class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
                  <span>Mute BGM on scene</span>
                {/if}
              </span>
              <span class="text-[11px] mono-num text-[#85858b]">
                {scene.bgmMuted ? "0%" : `${Math.round(effBgmVol * 100)}%`}
              </span>
            </button>

            <label class="space-y-1 block">
              <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                <span>Volume</span>
                <span class="mono-num text-[#ededed]">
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
                class="w-full"
              />
            </label>

            <div class="grid grid-cols-4 gap-1">
              <button
                type="button"
                class="h-7 rounded border text-[11px] cursor-pointer transition-colors duration-150 {scene.bgmMuted
                  ? 'bg-[#232325] border-[#e5484d]/50 text-[#ededed] font-medium'
                  : 'bg-[#19191b] border-[#ededed]/[0.08] text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed]'}"
                onclick={() => editor.updateScene(scene.id, { bgmMuted: true })}
              >
                Mute
              </button>
              <button
                type="button"
                class="h-7 rounded border text-[11px] mono-num cursor-pointer transition-colors duration-150 {!scene.bgmMuted && typeof scene.bgmVolume === 'number' && Math.round(scene.bgmVolume * 100) === 10
                  ? 'bg-[#232325] border-[#f0be2e]/45 text-[#ededed] font-medium'
                  : 'bg-[#19191b] border-[#ededed]/[0.08] text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed]'}"
                onclick={() => editor.setSceneBgmVolume(scene.id, 0.1)}
                title="Duck BGM to 10%"
              >
                10%
              </button>
              <button
                type="button"
                class="h-7 rounded border text-[11px] cursor-pointer transition-colors duration-150 {!bgmOverridden
                  ? 'bg-[#232325] border-[#f0be2e]/45 text-[#ededed] font-medium'
                  : 'bg-[#19191b] border-[#ededed]/[0.08] text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed]'}"
                onclick={() => editor.resetSceneBgm(scene.id)}
                title={`Inherit global BGM (${Math.round(globalBgmVol * 100)}%)`}
              >
                Global
              </button>
              <button
                type="button"
                class="h-7 rounded border text-[11px] mono-num cursor-pointer transition-colors duration-150 {!scene.bgmMuted && typeof scene.bgmVolume === 'number' && Math.round(scene.bgmVolume * 100) === boostPresetVol
                  ? 'bg-[#232325] border-[#f0be2e]/45 text-[#ededed] font-medium'
                  : 'bg-[#19191b] border-[#ededed]/[0.08] text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed]'}"
                onclick={() => editor.setSceneBgmVolume(scene.id, boostPresetVol / 100)}
                title={`Boost BGM to ${boostPresetVol}%`}
              >
                {boostPresetVol}%
              </button>
            </div>

            <button
              type="button"
              class="w-full h-7 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#a1a1a6] hover:text-[#ededed] cursor-pointer transition-colors duration-150"
              onclick={() => editor.applySceneBgmToAll(Boolean(scene.bgmMuted), scene.bgmVolume)}
            >
              Apply BGM to all scenes
            </button>

            {#if !editor.storyboard.settings.enableBgm || !editor.storyboard.settings.bgmFile}
              <div class="flex items-center justify-between gap-2 text-[11px] text-[#a1a1a6] bg-[#19191b] border border-[#ededed]/[0.08] rounded-md px-2.5 py-1.5">
                <span>
                  {!editor.storyboard.settings.bgmFile
                    ? "No BGM track selected (Brand tab)"
                    : "Global BGM is disabled"}
                </span>
                {#if editor.storyboard.settings.bgmFile && !editor.storyboard.settings.enableBgm}
                  <button
                    type="button"
                    class="px-2 py-0.5 rounded bg-[#232325] hover:bg-[#2b2b2e] text-[#ededed] font-medium cursor-pointer shrink-0"
                    onclick={() => editor.updateSettings({ enableBgm: true })}
                  >
                    Enable
                  </button>
                {/if}
              </div>
            {/if}
          </div>
        {/if}

        <div class="space-y-2 pt-3 border-t border-[#ededed]/[0.08]">
          <span class="text-[11px] font-medium text-[#ededed] block">Transition SFX</span>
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
              class="w-7 h-7 flex items-center justify-center rounded-md bg-[#19191b] hover:bg-[#232325] text-[#a1a1a6] hover:text-[#ededed] border border-[#ededed]/[0.1] transition-colors duration-150 cursor-pointer disabled:opacity-35 shrink-0"
              disabled={!editor.resolveSfxPath(scene.sfx || "auto")}
              onclick={() => editor.previewSfx(scene.sfx || "auto")}
              title="Preview SFX"
            >
              <Play class="w-3 h-3 fill-current" />
            </button>
            <button
              type="button"
              class="w-7 h-7 flex items-center justify-center rounded-md bg-[#19191b] hover:bg-[#232325] text-[#a1a1a6] hover:text-[#ededed] border border-[#ededed]/[0.1] transition-colors duration-150 cursor-pointer shrink-0"
              onclick={() => pickAndAssignSfx(scene.id)}
              title="Import SFX file"
            >
              <Plus class="w-3.5 h-3.5" strokeWidth={1.6} />
            </button>
          </div>
          <button
            type="button"
            class="w-full h-7 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#a1a1a6] hover:text-[#ededed] cursor-pointer transition-colors duration-150"
            onclick={() => editor.applySfxToAll(scene.sfx || "auto")}
          >
            Apply SFX to all scenes
          </button>
          {#if editor.storyboard && !editor.storyboard.settings.enableSfx}
            <div class="flex items-center justify-between gap-2 text-[11px] text-[#a1a1a6] bg-[#19191b] border border-[#ededed]/[0.08] rounded-md px-2.5 py-1.5">
              <span>Transition SFX is muted</span>
              <button
                type="button"
                class="px-2 py-0.5 rounded bg-[#232325] hover:bg-[#2b2b2e] text-[#ededed] font-medium cursor-pointer shrink-0"
                onclick={() => editor.updateSettings({ enableSfx: true })}
              >
                Enable
              </button>
            </div>
          {/if}
        </div>
      </PanelSection>

      <!-- 7. Overlays -->
      <PanelSection title="Overlays" open={false}>
        <label class="flex items-center justify-between cursor-pointer">
          <span class="text-[#ededed]">Hide captions during scene</span>
          <input
            type="checkbox"
            class="accent-[#f0be2e]"
            checked={Boolean(scene.hideCaptions)}
            onchange={(e) =>
              editor.updateScene(scene.id, { hideCaptions: (e.currentTarget as HTMLInputElement).checked })}
          />
        </label>

        <label class="flex items-center justify-between cursor-pointer">
          <span class="text-[#ededed]">Show corner badge</span>
          <input
            type="checkbox"
            class="accent-[#f0be2e]"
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
              class="h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2 text-xs mono-num text-[#ededed] outline-none focus:border-[#f0be2e]/60"
              value={String(scene.props?.badgeNum || "")}
              oninput={(e) =>
                editor.updateSceneProps(scene.id, { badgeNum: (e.currentTarget as HTMLInputElement).value }, false)}
            />
            <input
              type="text"
              placeholder="Badge text"
              class="col-span-2 h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
              value={String(scene.props?.badgeText || "")}
              oninput={(e) =>
                editor.updateSceneProps(scene.id, { badgeText: (e.currentTarget as HTMLInputElement).value }, false)}
            />
          </div>
        {/if}
      </PanelSection>

    <!-- Caption Inspector -->
    {:else if editor.selectedCaption}
      {@const cap = editor.selectedCaption}
      {@const capDur = roundMs(cap.end - cap.start)}
      {@const words = cap.text.trim().split(/\s+/).filter(Boolean)}
      {@const timedWords = getResolvedCaptionWords(cap)}
      {@const capStyle = mergeCaptionStyle(editor.activeProfile.captions, cap)}
      {@const overrideCount = TYPOGRAPHY_OVERRIDE_KEYS.filter((k) => cap[k] !== undefined).length}
      {@const highlightOn = cap.highlightEnabled ?? true}

      <PanelSection title="Text & timing" open={true} meta={`${capDur.toFixed(3)}s`} accentMeta={true}>
        <label class="space-y-1 block">
          <span class="text-[11px] text-[#a1a1a6] block">Caption text</span>
          <textarea
            rows="3"
            class="w-full bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 py-2 text-sm text-[#ededed] rtl-input leading-relaxed outline-none focus:border-[#f0be2e]/60"
            value={cap.text}
            oninput={(e) =>
              editor.updateCaption(cap.id, { text: (e.currentTarget as HTMLTextAreaElement).value })}
          ></textarea>
        </label>

        <div class="space-y-1.5">
          <span class="text-[11px] text-[#85858b] block">Tap a word to highlight</span>
          <div
            class="flex flex-wrap items-baseline gap-1"
            dir={/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(cap.text) ? "rtl" : "ltr"}
          >
            {#each words as w}
              <button
                class="px-2 py-0.5 rounded text-xs rtl-input border cursor-pointer transition-colors duration-150 {cap.highlight === w
                  ? 'bg-[#f0be2e] text-[#0f0f10] font-semibold border-[#f0be2e]'
                  : 'bg-[#19191b] text-[#ededed] border-[#ededed]/[0.1] hover:border-[#ededed]/[0.24]'}"
                onclick={() =>
                  editor.updateCaption(cap.id, { highlight: cap.highlight === w ? "" : w })}
              >
                {w}
              </button>
            {/each}
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2 pt-1">
          <div class="space-y-1.5">
            <span class="text-[11px] text-[#a1a1a6] block">Start (sec)</span>
            <input
              type="number"
              step="0.001"
              min="0"
              class="w-full h-7 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2 text-xs mono-num text-[#ededed] outline-none focus:border-[#f0be2e]/60"
              value={cap.start}
              onchange={(e) => {
                const v = parseFloat((e.currentTarget as HTMLInputElement).value);
                if (!Number.isNaN(v)) editor.updateCaption(cap.id, { start: v });
              }}
            />
            <div class="flex gap-1">
              <button
                class="flex-1 h-6 rounded bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[11px] text-[#a1a1a6] hover:text-[#ededed] mono-num cursor-pointer"
                onclick={() => editor.updateCaption(cap.id, { start: cap.start - 0.01 })}
              >
                -10ms
              </button>
              <button
                class="flex-1 h-6 rounded bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[11px] text-[#a1a1a6] hover:text-[#ededed] mono-num cursor-pointer"
                onclick={() => editor.updateCaption(cap.id, { start: cap.start + 0.01 })}
              >
                +10ms
              </button>
            </div>
          </div>
          <div class="space-y-1.5">
            <span class="text-[11px] text-[#a1a1a6] block">End (sec)</span>
            <input
              type="number"
              step="0.001"
              min="0.05"
              class="w-full h-7 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2 text-xs mono-num text-[#ededed] outline-none focus:border-[#f0be2e]/60"
              value={cap.end}
              onchange={(e) => {
                const v = parseFloat((e.currentTarget as HTMLInputElement).value);
                if (!Number.isNaN(v)) editor.updateCaption(cap.id, { end: v });
              }}
            />
            <div class="flex gap-1">
              <button
                class="flex-1 h-6 rounded bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[11px] text-[#a1a1a6] hover:text-[#ededed] mono-num cursor-pointer"
                onclick={() => editor.updateCaption(cap.id, { end: cap.end - 0.01 })}
              >
                -10ms
              </button>
              <button
                class="flex-1 h-6 rounded bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[11px] text-[#a1a1a6] hover:text-[#ededed] mono-num cursor-pointer"
                onclick={() => editor.updateCaption(cap.id, { end: cap.end + 0.01 })}
              >
                +10ms
              </button>
            </div>
          </div>
        </div>

        <button
          class="w-full h-8 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[#ededed] flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
          onclick={() => editor.splitCaptionAt(cap.id, editor.currentTime)}
        >
          <Scissors class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
          <span>Split caption at playhead</span>
        </button>
      </PanelSection>

      <PanelSection title="Word highlight" open={false} meta={highlightOn ? (cap.highlight || "On") : "Off"}>
        {#snippet actions()}
          <button
            class="text-[11px] text-[#85858b] hover:text-[#ededed] flex items-center gap-1 cursor-pointer transition-colors duration-150"
            onclick={() => clearOverrideKeys(cap, HIGHLIGHT_OVERRIDE_KEYS)}
          >
            <RotateCcw class="w-3 h-3" strokeWidth={1.6} />
            <span>Reset</span>
          </button>
        {/snippet}

        <label
          class="flex items-center justify-between px-2.5 py-2 rounded-md bg-[#19191b] border border-[#ededed]/[0.08] cursor-pointer"
        >
          <span class="text-xs text-[#ededed]">Highlight words on caption</span>
          <input
            type="checkbox"
            class="accent-[#f0be2e]"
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
              <span class="text-[11px] text-[#a1a1a6] block">Mode</span>
              <Select
                size="xs"
                value={cap.highlightMode ?? editor.activeProfile.captions.highlightMode ?? "color"}
                options={HIGHLIGHT_MODE_OPTIONS}
                onchange={(v) =>
                  editor.updateCaption(cap.id, { highlightMode: v as CaptionHighlightMode })}
              />
            </div>
            <div class="space-y-1">
              <span class="text-[11px] text-[#a1a1a6] block">Highlighted word</span>
              <div
                class="h-7 flex items-center px-2 rounded-md bg-[#19191b] border border-[#ededed]/[0.1] text-xs text-[#ededed] truncate rtl-input"
                title="Tap a word above to change"
              >
                {cap.highlight || "None"}
              </div>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <label class="space-y-1">
              <span class="text-[11px] text-[#85858b]">Highlight color</span>
              <input
                type="color"
                value={colorSwatch(capStyle.highlightBg, "#F5C518")}
                oninput={(e) =>
                  editor.updateCaption(
                    cap.id,
                    { highlightBg: (e.currentTarget as HTMLInputElement).value },
                    false
                  )}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
            <label class="space-y-1">
              <span class="text-[11px] text-[#85858b]">Highlight text</span>
              <input
                type="color"
                value={colorSwatch(capStyle.highlightText, "#141413")}
                oninput={(e) =>
                  editor.updateCaption(
                    cap.id,
                    { highlightText: (e.currentTarget as HTMLInputElement).value },
                    false
                  )}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
          </div>
        {/if}
      </PanelSection>

      {#if timedWords.length > 0}
        <PanelSection title="Spoken word sync" open={false} meta={`${timedWords.length}w`}>
          {#snippet actions()}
            <button
              class="text-[11px] text-[#85858b] hover:text-[#ededed] flex items-center gap-1 cursor-pointer transition-colors duration-150"
              onclick={() =>
                editor.updateCaption(cap.id, {
                  words: buildTimedWords(cap.text, cap.start, cap.end)
                })}
              title="Distribute word timings evenly across caption"
            >
              <RotateCcw class="w-3 h-3" strokeWidth={1.6} />
              <span>Auto</span>
            </button>
          {/snippet}

          <div class="space-y-1 max-h-40 overflow-y-auto pr-0.5">
            {#each timedWords as tw, wi}
              {@const isWordActive = editor.currentTime >= tw.start && editor.currentTime < tw.end}
              <div
                class="flex items-center gap-1.5 px-2 py-1 rounded-md border text-xs {isWordActive
                  ? 'bg-[#232325] border-[#f0be2e]/45'
                  : 'bg-[#19191b] border-[#ededed]/[0.08]'}"
              >
                <button
                  class="flex-1 text-right rtl-input truncate cursor-pointer {isWordActive
                    ? 'text-[#f0be2e] font-medium'
                    : 'text-[#ededed]'}"
                  onclick={() => editor.seek(tw.start)}
                  title="Seek playhead to word"
                >
                  {tw.word}
                </button>
                <input
                  type="number"
                  step="0.01"
                  min={cap.start}
                  max={cap.end}
                  class="w-16 h-6 bg-[#141415] border border-[#ededed]/[0.1] rounded px-1 text-[11px] mono-num text-[#ededed] text-center"
                  value={tw.start}
                  onchange={(e) => {
                    const v = parseFloat((e.currentTarget as HTMLInputElement).value);
                    if (!Number.isNaN(v)) updateCaptionWordStart(cap, wi, v);
                  }}
                />
                <button
                  class="h-6 px-1.5 rounded bg-[#232325] hover:bg-[#2b2b2e] text-[10px] text-[#a1a1a6] hover:text-[#ededed] cursor-pointer shrink-0 transition-colors duration-150"
                  onclick={() => updateCaptionWordStart(cap, wi, editor.currentTime)}
                  title="Set word start to playhead"
                >
                  Now
                </button>
              </div>
            {/each}
          </div>
        </PanelSection>
      {/if}

      <PanelSection
        title="Typography & colors"
        open={false}
        meta={overrideCount > 0 ? `${overrideCount} custom` : "Profile"}
        accentMeta={overrideCount > 0}
      >
        {#snippet actions()}
          <button
            class="text-[11px] text-[#85858b] hover:text-[#ededed] flex items-center gap-1 cursor-pointer transition-colors duration-150"
            onclick={() => editor.updateCaption(cap.id, clearCaptionOverrides())}
            title="Revert all overrides back to profile"
          >
            <RotateCcw class="w-3 h-3" strokeWidth={1.6} />
            <span>Reset</span>
          </button>
        {/snippet}

        <div class="grid grid-cols-2 gap-2">
          <div class="space-y-1">
            <span class="text-[11px] text-[#a1a1a6] block">Style</span>
            <Select
              size="xs"
              value={cap.style ?? ""}
              options={CAPTION_STYLE_SELECT_OPTIONS}
              onchange={(v) =>
                editor.updateCaption(cap.id, { style: v ? (v as CaptionStyle) : undefined })}
            />
          </div>
          <div class="space-y-1">
            <span class="text-[11px] text-[#a1a1a6] block">Weight</span>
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
          <span class="text-[11px] text-[#a1a1a6] block">Font</span>
          <FontPicker
            size="xs"
            allowEmpty={true}
            emptyLabel="Profile default"
            value={cap.fontFamily ?? ""}
            families={editor.availableFontFamilies}
            onchange={(v) => editor.updateCaption(cap.id, { fontFamily: v || undefined })}
          />
        </div>

        <div class="grid grid-cols-3 gap-2">
          <NumberInput
            label="Line height"
            min={0.95}
            max={2}
            step={0.05}
            precision={2}
            value={cap.lineHeight ?? capStyle.lineHeight ?? 1.32}
            onchange={(v) => editor.updateCaption(cap.id, { lineHeight: v }, false)}
          />
          <NumberInput
            label="Tracking"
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
            title="Outline width (0 = none)"
            value={cap.strokeWidth ?? capStyle.strokeWidth ?? 0}
            onchange={(v) => editor.updateCaption(cap.id, { strokeWidth: v }, false)}
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div class="space-y-1">
            <span class="text-[11px] text-[#a1a1a6] block">Animation</span>
            <Select
              size="xs"
              value={cap.animation ?? ""}
              options={CAPTION_ANIM_OPTIONS}
              onchange={(v) =>
                editor.updateCaption(cap.id, { animation: v ? (v as CaptionAnimationMode) : undefined })}
            />
          </div>
          <label
            class="h-7 flex items-center justify-between px-2 rounded-md bg-[#19191b] border border-[#ededed]/[0.08] cursor-pointer self-end"
          >
            <span class="text-[11px] text-[#ededed]">Uppercase</span>
            <input
              type="checkbox"
              class="accent-[#f0be2e]"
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
            <span class="text-[11px] text-[#85858b] block truncate">Text</span>
            <input
              type="color"
              value={colorSwatch(capStyle.pillText, "#FAF4E8")}
              oninput={(e) =>
                editor.updateCaption(
                  cap.id,
                  { pillText: (e.currentTarget as HTMLInputElement).value },
                  false
                )}
              class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
            />
          </label>
          <label class="space-y-1 min-w-0">
            <span class="text-[11px] text-[#85858b] block truncate">Box</span>
            <input
              type="color"
              value={colorSwatch(capStyle.pillBg, "#141413")}
              oninput={(e) =>
                editor.updateCaption(
                  cap.id,
                  { pillBg: (e.currentTarget as HTMLInputElement).value },
                  false
                )}
              class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
            />
          </label>
          <label class="space-y-1 min-w-0">
            <span class="text-[11px] text-[#85858b] block truncate">Next</span>
            <input
              type="color"
              value={colorSwatch(capStyle.upcomingText, "#8F8A7E")}
              oninput={(e) =>
                editor.updateCaption(
                  cap.id,
                  { upcomingText: (e.currentTarget as HTMLInputElement).value },
                  false
                )}
              class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
            />
          </label>
          <label class="space-y-1 min-w-0">
            <span class="text-[11px] text-[#85858b] block truncate">Stroke</span>
            <input
              type="color"
              value={colorSwatch(capStyle.strokeColor, "#141413")}
              oninput={(e) =>
                editor.updateCaption(
                  cap.id,
                  { strokeColor: (e.currentTarget as HTMLInputElement).value },
                  false
                )}
              class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
            />
          </label>
        </div>
      </PanelSection>

      <PanelSection title="Position & size" open={false}>
        {#snippet actions()}
          <button
            class="text-[11px] text-[#85858b] hover:text-[#ededed] flex items-center gap-1 cursor-pointer transition-colors duration-150"
            onclick={() =>
              editor.updateCaption(cap.id, { offsetX: 0, offsetY: 0, fontSizeOverride: undefined })}
          >
            <RotateCcw class="w-3 h-3" strokeWidth={1.6} />
            <span>Reset</span>
          </button>
        {/snippet}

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
          label={cap.fontSizeOverride ? "Font size (custom)" : "Font size (profile default)"}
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
          class="w-full h-8 rounded-md bg-[#1f1516] hover:bg-[#e5484d]/20 border border-[#e5484d]/30 text-[#e5484d] flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-150 mt-1"
          onclick={() => editor.deleteCaption(cap.id)}
        >
          <Trash2 class="w-3.5 h-3.5" strokeWidth={1.6} />
          <span>Delete caption</span>
        </button>
      </PanelSection>
    {:else}
      <div class="h-full flex flex-col items-center justify-center text-center text-[#85858b] px-6 gap-2">
        <SlidersHorizontal class="w-5 h-5 text-[#85858b]" strokeWidth={1.5} />
        <p class="text-xs leading-relaxed">Select a scene or caption on the timeline to edit its timing, framing, and audio.</p>
      </div>
    {/if}
  </div>
</aside>
