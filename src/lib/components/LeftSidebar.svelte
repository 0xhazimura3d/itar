<script lang="ts">
  import { open } from "@tauri-apps/plugin-dialog";
  import {
    FileAudio,
    FileText,
    Film,
    FolderPlus,
    Image as ImageIcon,
    Palette,
    RefreshCw,
    Save,
    Sparkles,
    Upload,
    Wand2
  } from "lucide-svelte";
  import { pathBasename, videoFrameUrl } from "../api";
  import { editor } from "../editor.svelte";
  import { isVideoFilename } from "../renderer/mediaCache";
  import { formatTimecodeMs } from "../srt";
  import Select, { type SelectOption } from "./ui/Select.svelte";

  const LAYOUT_OPTIONS: SelectOption[] = [
    { value: "cinematic-video", label: "Cinematic Video" },
    { value: "evidence-board", label: "Evidence Board" },
    { value: "editorial", label: "Editorial Cards" }
  ];

  const CAPTION_STYLE_OPTIONS: SelectOption[] = [
    { value: "cinematic-center", label: "Cinematic Center" },
    { value: "torn-paper", label: "Torn Paper Karaoke" },
    { value: "bold-stroke", label: "Bold Stroke" },
    { value: "editorial-pill", label: "Editorial Pill" }
  ];

  let bgmOptions = $derived<SelectOption[]>([
    { value: "", label: "No BGM track" },
    ...(editor.workspace?.music ?? []).map((t) => ({ value: t.name, label: t.name }))
  ]);

  let hideSvgPlaceholders = $state(true);
  let captionSearch = $state("");
  let mastering = $state(false);

  let visibleVisuals = $derived.by(() => {
    const files = editor.episode?.visualFiles ?? [];
    if (!hideSvgPlaceholders) return files;
    return files.filter((f) => !f.name.toLowerCase().endsWith(".svg"));
  });

  let filteredCaptions = $derived.by(() => {
    const list = editor.storyboard?.captions ?? [];
    const q = captionSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => c.text.toLowerCase().includes(q));
  });

  async function pickVisuals() {
    if (!editor.episode) return;
    try {
      const res = await open({
        multiple: true,
        title: "Import Images or Video Clips",
        filters: [
          {
            name: "Media",
            extensions: ["jpg", "jpeg", "png", "webp", "gif", "mp4", "mov", "webm", "mkv"]
          }
        ]
      });
      if (!res) return;
      const paths = Array.isArray(res) ? res : [res];
      if (paths.length) {
        await editor.importVisualFiles(paths, paths.length === 1 ? editor.selectedSceneId ?? undefined : undefined);
      }
    } catch (e) {
      editor.errorMessage = `Import failed: ${e}`;
    }
  }

  async function pickAudio() {
    if (!editor.episode) return;
    try {
      const res = await open({
        multiple: false,
        title: "Import Voiceover Audio",
        filters: [{ name: "Audio", extensions: ["mp3", "m4a", "wav", "aac", "ogg", "flac"] }]
      });
      if (typeof res === "string" && res) {
        await editor.importAudioFile(res);
      }
    } catch (e) {
      editor.errorMessage = `Audio import failed: ${e}`;
    }
  }

  async function pickSrt() {
    if (!editor.episode) return;
    try {
      const res = await open({
        multiple: false,
        title: "Import SRT Subtitles Script",
        filters: [{ name: "SRT Subtitles", extensions: ["srt"] }]
      });
      if (typeof res === "string" && res) {
        await editor.importSrtFile(res, true);
      }
    } catch (e) {
      editor.errorMessage = `SRT import failed: ${e}`;
    }
  }

  async function runMasterAudio() {
    mastering = true;
    await editor.masterCurrentAudio();
    mastering = false;
  }

  function onMediaDragStart(e: DragEvent, fileName: string) {
    e.dataTransfer?.setData("application/x-vidstudio-media", fileName);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = "copy";
  }

  function handleBinDrop(e: DragEvent) {
    e.preventDefault();
    const files = e.dataTransfer?.files;
    if (!files) return;
    for (let i = 0; i < files.length; i++) {
      editor.saveDroppedVisual(files[i]);
    }
  }

  const fontFamilies = $derived.by(() => {
    const set = new Set<string>(["Milan Display Black", "Amiri", "IBM Plex Sans Arabic", "JetBrains Mono"]);
    for (const p of editor.workspace?.profiles ?? []) {
      for (const f of p.typography?.fonts ?? []) set.add(f.family);
    }
    return Array.from(set);
  });
</script>

<aside class="w-[310px] shrink-0 bg-[#13151c] border-r border-white/10 flex flex-col h-full overflow-hidden select-none">
  <!-- Tabs -->
  <div class="grid grid-cols-3 bg-[#0f1117] border-b border-white/10 text-xs font-medium shrink-0">
    <button
      class="py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition cursor-pointer {editor.activeLeftTab === 'media'
        ? 'border-amber-400 text-amber-300 bg-[#151822]'
        : 'border-transparent text-zinc-400 hover:text-zinc-200'}"
      onclick={() => (editor.activeLeftTab = "media")}
    >
      <ImageIcon class="w-3.5 h-3.5" />
      <span>Media</span>
    </button>
    <button
      class="py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition cursor-pointer {editor.activeLeftTab === 'captions'
        ? 'border-amber-400 text-amber-300 bg-[#151822]'
        : 'border-transparent text-zinc-400 hover:text-zinc-200'}"
      onclick={() => (editor.activeLeftTab = "captions")}
    >
      <FileText class="w-3.5 h-3.5" />
      <span>SRT ({editor.storyboard?.captions.length ?? 0})</span>
    </button>
    <button
      class="py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition cursor-pointer {editor.activeLeftTab === 'brand'
        ? 'border-amber-400 text-amber-300 bg-[#151822]'
        : 'border-transparent text-zinc-400 hover:text-zinc-200'}"
      onclick={() => (editor.activeLeftTab = "brand")}
    >
      <Palette class="w-3.5 h-3.5" />
      <span>Template</span>
    </button>
  </div>

  <!-- Tab 1: Media Bin & Sources -->
  {#if editor.activeLeftTab === "media"}
    <div
      class="flex-1 min-h-0 flex flex-col overflow-hidden"
      ondragover={(e) => e.preventDefault()}
      ondrop={handleBinDrop}
      role="region"
      aria-label="Media bin"
    >
      <!-- Voiceover + SRT Quick Pipeline Card -->
      <div class="p-3 border-b border-white/8 space-y-2 bg-[#161922]/60 shrink-0">
        <div class="flex items-center justify-between gap-1.5">
          <button
            class="flex-1 px-2 py-1.5 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-200 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            onclick={pickAudio}
          >
            <FileAudio class="w-3.5 h-3.5" />
            <span>Import Audio</span>
          </button>
          <button
            class="flex-1 px-2 py-1.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-200 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            onclick={pickSrt}
          >
            <FileText class="w-3.5 h-3.5" />
            <span>Import SRT</span>
          </button>
        </div>

        {#if editor.episode?.activeAudioPath}
          <div class="flex items-center justify-between gap-1 text-[11px] bg-black/30 rounded px-2 py-1 border border-white/6">
            <span class="truncate text-zinc-300" title={editor.episode.activeAudioPath}>
              VO: {pathBasename(editor.episode.activeAudioPath)}
            </span>
            <button
              class="px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 text-[10px] flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-40"
              disabled={mastering}
              onclick={runMasterAudio}
              title="Normalize voiceover to -15 LUFS / -1.5 dBTP via FFmpeg"
            >
              <Wand2 class="w-3 h-3" />
              <span>{mastering ? "..." : "-15 LUFS"}</span>
            </button>
          </div>
        {/if}

        <div class="flex items-center justify-between pt-1">
          <button
            class="px-2.5 py-1.5 rounded bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            onclick={pickVisuals}
          >
            <Upload class="w-3.5 h-3.5" />
            <span>Add Photos / Videos</span>
          </button>

          <label class="flex items-center gap-1 text-[11px] text-zinc-400 cursor-pointer">
            <input type="checkbox" class="accent-amber-400" bind:checked={hideSvgPlaceholders} />
            <span>Hide SVGs</span>
          </label>
        </div>
      </div>

      <!-- Visual Assets Grid -->
      <div class="flex-1 overflow-y-auto p-2.5">
        {#if visibleVisuals.length === 0}
          <div class="h-44 border border-dashed border-white/15 rounded-lg flex flex-col items-center justify-center text-center p-4 text-zinc-500 text-xs gap-2">
            <FolderPlus class="w-6 h-6 text-zinc-600" />
            <p>Drop photos, videos, audio, or .srt files here</p>
          </div>
        {:else}
          <div class="grid grid-cols-2 gap-2">
            {#each visibleVisuals as file (file.path)}
              {@const url = editor.fileUrl(file.path)}
              {@const isVid = isVideoFilename(file.name)}
              {@const probe = editor.mediaProbes[file.name]}
              {@const assignedToSelected = editor.selectedScene?.mediaFile === file.name}
              <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
              <div
                draggable="true"
                ondragstart={(e) => onMediaDragStart(e, file.name)}
                onclick={() => {
                  const target = editor.selectedScene || editor.activeSceneAtPlayhead;
                  if (target) editor.assignMediaToScene(target.id, file.name);
                }}
                class="group relative rounded-lg overflow-hidden bg-zinc-900 border transition cursor-pointer {assignedToSelected
                  ? 'border-amber-400 ring-1 ring-amber-400'
                  : 'border-white/10 hover:border-amber-400/60'}"
                title="Click to assign to selected scene, or drag onto any timeline slot"
              >
                <div class="aspect-video bg-black flex items-center justify-center overflow-hidden relative">
                  {#if isVid}
                    {@const thumbUrl = editor.workspace
                      ? videoFrameUrl(editor.workspace.serverPort, file.path, 0.25, 320)
                      : url}
                    <img
                      src={thumbUrl}
                      alt={file.name}
                      loading="lazy"
                      class="w-full h-full object-cover pointer-events-none"
                    />
                    <span class="absolute top-1 left-1 px-1 py-0.5 rounded bg-black/75 text-[9px] text-sky-300 flex items-center gap-0.5 mono-num">
                      <Film class="w-2.5 h-2.5" />
                      {probe?.duration ? `${probe.duration.toFixed(1)}s` : "VID"}
                    </span>
                  {:else}
                    <img
                      src={url}
                      alt={file.name}
                      loading="lazy"
                      class="w-full h-full object-cover pointer-events-none"
                    />
                  {/if}
                  <div class="absolute inset-0 bg-amber-400/0 group-hover:bg-amber-400/15 transition"></div>
                </div>
                <div class="px-1.5 py-1 text-[10px] text-zinc-300 truncate bg-[#151822]">
                  {file.name}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </div>

  <!-- Tab 2: SRT & Captions List -->
  {:else if editor.activeLeftTab === "captions"}
    <div class="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div class="p-2.5 border-b border-white/8 space-y-2 shrink-0">
        <input
          type="text"
          placeholder="Search captions..."
          class="w-full bg-zinc-900 border border-white/12 rounded px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-amber-400 rtl-input"
          bind:value={captionSearch}
        />
        <div class="flex items-center gap-1.5">
          <button
            class="flex-1 px-2 py-1 rounded bg-white/6 hover:bg-white/12 text-[11px] text-zinc-200 flex items-center justify-center gap-1 cursor-pointer"
            onclick={() => editor.addCaptionAt(editor.currentTime)}
          >
            <span>+ Add Beat</span>
          </button>
          {#if editor.episode?.activeSrtText}
            <button
              class="flex-1 px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-[11px] text-amber-200 flex items-center justify-center gap-1 cursor-pointer"
              onclick={() =>
                editor.episode?.activeSrtText &&
                editor.rebootstrapFromSrt(
                  editor.episode.activeSrtText,
                  editor.episode.activeSrtName ?? undefined,
                  true
                )}
              title="Re-parse SRT into captions & unlocked draft scenes"
            >
              <RefreshCw class="w-3 h-3" />
              <span>Re-Bootstrap</span>
            </button>
          {/if}
        </div>
      </div>

      <div class="flex-1 overflow-y-auto divide-y divide-white/6">
        {#each filteredCaptions as cap (cap.id)}
          {@const isSelected = editor.selectedCaptionId === cap.id}
          {@const isActive = editor.currentTime >= cap.start && editor.currentTime < cap.end}
          <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
          <div
            class="p-2.5 cursor-pointer transition {isSelected
              ? 'bg-amber-500/15 border-l-2 border-amber-400'
              : isActive
              ? 'bg-emerald-500/10 border-l-2 border-emerald-400'
              : 'hover:bg-white/4 border-l-2 border-transparent'}"
            onclick={() => {
              editor.selectCaption(cap.id);
              editor.seek(cap.start);
            }}
          >
            <div class="flex items-center justify-between text-[10px] mono-num text-zinc-500 mb-1">
              <span>{formatTimecodeMs(cap.start)} → {formatTimecodeMs(cap.end)}</span>
              <span>{(cap.end - cap.start).toFixed(2)}s</span>
            </div>
            <p class="rtl-input text-xs text-zinc-100 leading-relaxed text-right">
              {cap.text}
            </p>
          </div>
        {/each}
      </div>
    </div>

  <!-- Tab 3: Live Visual Brand & Template Studio -->
  {:else if editor.activeLeftTab === "brand"}
    {@const prof = editor.activeProfile}
    <div class="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
      <div class="flex items-center justify-between">
        <div>
          <div class="font-semibold text-white">{prof.name}</div>
          <div class="text-[10px] text-zinc-500 mono-num">{prof.id}.json</div>
        </div>
        <button
          class="px-2.5 py-1 rounded text-[11px] flex items-center gap-1 cursor-pointer border {editor.brandDirty
            ? 'bg-amber-400 text-zinc-950 font-semibold border-amber-300'
            : 'bg-white/6 text-zinc-300 border-white/10 hover:bg-white/12'}"
          onclick={() => editor.saveActiveProfile()}
        >
          <Save class="w-3 h-3" />
          <span>{editor.brandDirty ? "Save Profile*" : "Saved"}</span>
        </button>
      </div>

      <!-- Layout & Caption Style -->
      <section class="space-y-2 pt-2 border-t border-white/8">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Template Layout</div>
        <div class="grid grid-cols-2 gap-2">
          <div class="space-y-1">
            <span class="text-[11px] text-zinc-400 block">Layout Mode</span>
            <Select
              size="xs"
              value={prof.layout || "cinematic-video"}
              options={LAYOUT_OPTIONS}
              onchange={(v) => {
                editor.mutateActiveProfile((p) => {
                  p.layout = v as any;
                });
              }}
            />
          </div>
          <div class="space-y-1">
            <span class="text-[11px] text-zinc-400 block">Caption Style</span>
            <Select
              size="xs"
              value={prof.captions.style}
              options={CAPTION_STYLE_OPTIONS}
              onchange={(v) => {
                editor.mutateActiveProfile((p) => {
                  p.captions.style = v as any;
                });
              }}
            />
          </div>
        </div>

        <div class="space-y-1 block">
          <span class="text-[11px] text-zinc-400 block">Caption Font Family</span>
          <Select
            size="xs"
            value={prof.typography.bodyUi}
            options={fontFamilies.map((fam) => ({ value: fam, label: fam }))}
            onchange={(v) => {
              editor.mutateActiveProfile((p) => {
                p.typography.bodyUi = v;
              });
            }}
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <label class="space-y-1">
            <span class="text-[11px] text-zinc-400">9:16 Font ({prof.captions.fontSize9x16}px)</span>
            <input
              type="range"
              min="28"
              max="140"
              value={prof.captions.fontSize9x16}
              oninput={(e) => {
                const v = Number((e.currentTarget as HTMLInputElement).value);
                editor.mutateActiveProfile((p) => {
                  p.captions.fontSize9x16 = v;
                });
              }}
              class="w-full accent-amber-400"
            />
          </label>
          <label class="space-y-1">
            <span class="text-[11px] text-zinc-400">16:9 Font ({prof.captions.fontSize16x9}px)</span>
            <input
              type="range"
              min="24"
              max="100"
              value={prof.captions.fontSize16x9}
              oninput={(e) => {
                const v = Number((e.currentTarget as HTMLInputElement).value);
                editor.mutateActiveProfile((p) => {
                  p.captions.fontSize16x9 = v;
                });
              }}
              class="w-full accent-amber-400"
            />
          </label>
        </div>

        <div class="grid grid-cols-3 gap-2">
          <label class="space-y-1">
            <span class="text-[10px] text-zinc-400">Accent</span>
            <input
              type="color"
              value={prof.color.accentPrimary}
              oninput={(e) => {
                const v = (e.currentTarget as HTMLInputElement).value;
                editor.mutateActiveProfile((p) => {
                  p.color.accentPrimary = v;
                  p.captions.highlightBg = v;
                  p.captions.highlightText = v;
                });
              }}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
          <label class="space-y-1">
            <span class="text-[10px] text-zinc-400">Cap Text</span>
            <input
              type="color"
              value={prof.captions.pillText.startsWith("#") ? prof.captions.pillText : "#FAF4E8"}
              oninput={(e) => {
                const v = (e.currentTarget as HTMLInputElement).value;
                editor.mutateActiveProfile((p) => {
                  p.captions.pillText = v;
                });
              }}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
          <label class="space-y-1">
            <span class="text-[10px] text-zinc-400">Backdrop</span>
            <input
              type="color"
              value={prof.color.carbon}
              oninput={(e) => {
                const v = (e.currentTarget as HTMLInputElement).value;
                editor.mutateActiveProfile((p) => {
                  p.color.carbon = v;
                });
              }}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
        </div>
      </section>

      <!-- Cinematic Scrim & Logo Controls -->
      <section class="space-y-2 pt-2 border-t border-white/8">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Cinematic Look & Logo</div>
        <label class="flex items-center justify-between cursor-pointer">
          <span class="text-zinc-300">Show Persistent Top Logo</span>
          <input
            type="checkbox"
            class="accent-amber-400"
            checked={Boolean(prof.cinematic?.showTopLogo)}
            onchange={(e) => {
              const checked = (e.currentTarget as HTMLInputElement).checked;
              editor.mutateActiveProfile((p) => {
                p.cinematic = { ...(p.cinematic || {}), showTopLogo: checked };
              });
            }}
          />
        </label>

        <label class="space-y-1 block">
          <div class="flex justify-between text-[11px] text-zinc-400">
            <span>Scrim Dim Opacity</span>
            <span class="mono-num">{Math.round((prof.cinematic?.scrimDimOpacity ?? 0.38) * 100)}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="0.85"
            step="0.02"
            value={prof.cinematic?.scrimDimOpacity ?? 0.38}
            oninput={(e) => {
              const v = Number((e.currentTarget as HTMLInputElement).value);
              editor.mutateActiveProfile((p) => {
                p.cinematic = { ...(p.cinematic || {}), scrimDimOpacity: v };
              });
            }}
            class="w-full accent-amber-400"
          />
        </label>

        <label class="space-y-1 block">
          <div class="flex justify-between text-[11px] text-zinc-400">
            <span>Outro Blur</span>
            <span class="mono-num">{prof.cinematic?.outroBlurPx ?? 4}px</span>
          </div>
          <input
            type="range"
            min="0"
            max="16"
            step="0.5"
            value={prof.cinematic?.outroBlurPx ?? 4}
            oninput={(e) => {
              const v = Number((e.currentTarget as HTMLInputElement).value);
              editor.mutateActiveProfile((p) => {
                p.cinematic = { ...(p.cinematic || {}), outroBlurPx: v };
              });
            }}
            class="w-full accent-amber-400"
          />
        </label>
      </section>

      <!-- Episode Branding & Audio Bed -->
      {#if editor.storyboard}
        <section class="space-y-2 pt-2 border-t border-white/8">
          <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Episode Meta & Audio Mix</div>

          <label class="space-y-1 block">
            <span class="text-[11px] text-zinc-400">Series / Cover Title</span>
            <input
              type="text"
              class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs text-white rtl-input"
              value={editor.storyboard.meta?.seriesTitle || ""}
              oninput={(e) =>
                editor.updateStoryboardMeta({ seriesTitle: (e.currentTarget as HTMLInputElement).value })}
            />
          </label>

          <div class="grid grid-cols-2 gap-2">
            <label class="space-y-1">
              <span class="text-[11px] text-zinc-400">Brand Title</span>
              <input
                type="text"
                class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs text-white rtl-input"
                value={editor.storyboard.meta?.brandTitle || ""}
                oninput={(e) =>
                  editor.updateStoryboardMeta({ brandTitle: (e.currentTarget as HTMLInputElement).value })}
              />
            </label>
            <label class="space-y-1">
              <span class="text-[11px] text-zinc-400">Brand Subtitle</span>
              <input
                type="text"
                class="w-full bg-zinc-900 border border-white/12 rounded px-2 py-1 text-xs text-white rtl-input"
                value={editor.storyboard.meta?.brandSubtitle || ""}
                oninput={(e) =>
                  editor.updateStoryboardMeta({ brandSubtitle: (e.currentTarget as HTMLInputElement).value })}
              />
            </label>
          </div>

          <label class="flex items-center justify-between cursor-pointer pt-1">
            <span class="text-zinc-300">Enable Captions</span>
            <input
              type="checkbox"
              class="accent-amber-400"
              checked={editor.storyboard.settings.enableCaptions}
              onchange={(e) =>
                editor.updateSettings({ enableCaptions: (e.currentTarget as HTMLInputElement).checked })}
            />
          </label>

          <label class="flex items-center justify-between cursor-pointer">
            <span class="text-zinc-300">Enable BGM</span>
            <input
              type="checkbox"
              class="accent-amber-400"
              checked={editor.storyboard.settings.enableBgm}
              onchange={(e) =>
                editor.updateSettings({ enableBgm: (e.currentTarget as HTMLInputElement).checked })}
            />
          </label>

          <Select
            size="xs"
            value={editor.storyboard.settings.bgmFile || ""}
            options={bgmOptions}
            onchange={(v) => editor.updateSettings({ bgmFile: v })}
          />

          <label class="space-y-1 block">
            <div class="flex justify-between text-[11px] text-zinc-400">
              <span>BGM Volume</span>
              <span class="mono-num">{Math.round((editor.storyboard.settings.bgmVolume ?? 0.2) * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={editor.storyboard.settings.bgmVolume ?? 0.2}
              oninput={(e) =>
                editor.updateSettings({ bgmVolume: Number((e.currentTarget as HTMLInputElement).value) })}
              class="w-full accent-amber-400"
            />
          </label>

          <label class="flex items-center justify-between cursor-pointer">
            <span class="text-zinc-300">Enable Transition SFX</span>
            <input
              type="checkbox"
              class="accent-amber-400"
              checked={editor.storyboard.settings.enableSfx}
              onchange={(e) =>
                editor.updateSettings({ enableSfx: (e.currentTarget as HTMLInputElement).checked })}
            />
          </label>
        </section>
      {/if}
    </div>
  {/if}
</aside>
