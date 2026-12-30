<script lang="ts">
  import { open } from "@tauri-apps/plugin-dialog";
  import {
    AlignCenter,
    AlignLeft,
    AlignRight,
    ArrowDownWideNarrow,
    ArrowUpNarrowWide,
    Download,
    ExternalLink,
    Eye,
    EyeOff,
    FileAudio,
    FileText,
    Film,
    FolderOpen,
    FolderPlus,
    Image as ImageIcon,
    LayoutGrid,
    List,
    Palette,
    Play,
    Plus,
    RefreshCw,
    RotateCcw,
    Ruler,
    Save,
    Search,
    Shuffle,
    Sparkles,
    Square,
    Trash2,
    Upload,
    Wand2,
    X
  } from "lucide-svelte";
  import { api, joinPath, mediaUrl, parentFolderName, pathBasename, videoFrameUrl } from "../api";
  import {
    CAPTION_ANIMATION_OPTIONS,
    contrastingHighlightInk,
    isWordHighlightEnabled
  } from "../captionStyle";
  import { editor, parseFontAssetInfo } from "../editor.svelte";
  import { isVideoFilename } from "../renderer/mediaCache";
  import { resolveThumbnailConfig } from "../renderer/thumbnailRenderer";
  import { formatTimecodeMs } from "../srt";
  import type {
    AssetFile,
    CaptionAnimationMode,
    CaptionHighlightMode,
    ThumbnailAlign,
    ThumbnailBgMode,
    ThumbnailElementAnchor,
    ThumbnailGradientType,
    ThumbnailHighlightStyle,
    ThumbnailLayout,
    ThumbnailPositionY,
    ThumbnailScrimStyle
  } from "../types";
  import FontPicker from "./ui/FontPicker.svelte";
  import NumberInput from "./ui/NumberInput.svelte";
  import Select, { type SelectOption } from "./ui/Select.svelte";

  const FRAMING_OPTIONS: SelectOption[] = [
    { value: "full-bleed", label: "Full-Bleed" },
    { value: "framed-card", label: "Framed Card" },
    { value: "polaroid", label: "Polaroid Stack" },
    { value: "inset", label: "Inset Window" }
  ];

  const CAPTION_STYLE_OPTIONS: SelectOption[] = [
    { value: "cinematic-center", label: "Cinematic Center" },
    { value: "karaoke-box", label: "Karaoke Box (Modern)" },
    { value: "torn-paper", label: "Torn Paper Karaoke" },
    { value: "bold-stroke", label: "Bold Stroke" },
    { value: "editorial-pill", label: "Editorial Pill" },
    { value: "minimal-shadow", label: "Minimal Shadow" }
  ];

  const CAPTION_HIGHLIGHT_MODE_OPTIONS: SelectOption[] = [
    { value: "pill", label: "Pill Window" },
    { value: "underline", label: "Underline Bar" },
    { value: "color", label: "Text Color" }
  ];

  const CAPTION_ANIM_SELECT_OPTIONS: SelectOption[] = [...CAPTION_ANIMATION_OPTIONS];

  const THUMB_LAYOUT_OPTIONS: SelectOption[] = [
    { value: "cinematic", label: "Cinematic Full-Bleed" },
    { value: "youtube-impact", label: "YouTube Impact Bold" },
    { value: "breaking-banner", label: "Breaking News Banner" },
    { value: "split-card", label: "Editorial Split Card" },
    { value: "minimal-top", label: "Minimalist Top Header" },
    { value: "editorial-box", label: "Editorial Framed Card" },
    { value: "magazine-bottom", label: "Magazine Accent Rail" },
    { value: "evidence-dossier", label: "Evidence Paper Strip" }
  ];

  const THUMB_SCRIM_OPTIONS: SelectOption[] = [
    { value: "center-radial", label: "Center Vignette" },
    { value: "bottom-fade", label: "Bottom Gradient" },
    { value: "top-bottom", label: "Top & Bottom Fade" },
    { value: "uniform", label: "Uniform Dim" }
  ];

  const THUMB_WEIGHT_OPTIONS: SelectOption[] = [
    { value: "400", label: "Regular (400)" },
    { value: "600", label: "SemiBold (600)" },
    { value: "700", label: "Bold (700)" },
    { value: "800", label: "ExtraBold (800)" },
    { value: "900", label: "Black (900)" }
  ];

  let exportsKindFilter = $state<"all" | "video" | "image">("all");
  let visibleExports = $derived.by(() => {
    const list = editor.episode?.exportFiles ?? [];
    if (exportsKindFilter === "all") return list;
    return list.filter((f) => f.kind === exportsKindFilter);
  });

  function exportThumbUrl(file: AssetFile): string {
    if (!editor.workspace) return "";
    if (file.kind === "video") {
      return videoFrameUrl(editor.workspace.serverPort, file.path, 0.5, 320);
    }
    return mediaUrl(editor.workspace.serverPort, file.path);
  }

  function formatExportDate(ms?: number): string {
    if (!ms) return "";
    try {
      return new Date(ms).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return "";
    }
  }

  async function deleteEpisodeExport(file: AssetFile) {
    if (!editor.episode) return;
    if (!window.confirm(`Permanently delete "${file.name}"?`)) return;
    await editor.deleteEpisodeExport(editor.episode.episodeId, file.path);
  }

  let thumbMediaOptions = $derived<SelectOption[]>([
    { value: "", label: "— Select project media —" },
    ...(editor.episode?.visualFiles ?? [])
      .filter((f) => !f.name.toLowerCase().endsWith(".svg"))
      .map((f) => ({ value: f.name, label: f.name }))
  ]);

  const IMAGE_FILE_RE = /\.(png|jpe?g|webp|avif|gif|bmp)$/i;

  let thumbImageOptions = $derived<SelectOption[]>([
    { value: "", label: "— Select image file —" },
    ...(editor.episode?.visualFiles ?? [])
      .filter((f) => IMAGE_FILE_RE.test(f.name))
      .map((f) => ({ value: f.name, label: f.name }))
  ]);

  const PLACEMENT_ANCHOR_OPTIONS: SelectOption[] = [
    { value: "block", label: "In text lockup" },
    { value: "top-left", label: "Top Left" },
    { value: "top-center", label: "Top Center" },
    { value: "top-right", label: "Top Right" },
    { value: "center-left", label: "Center Left" },
    { value: "center", label: "Center" },
    { value: "center-right", label: "Center Right" },
    { value: "bottom-left", label: "Bottom Left" },
    { value: "bottom-center", label: "Bottom Center" },
    { value: "bottom-right", label: "Bottom Right" }
  ];

  const PLACEMENT_ROWS: Array<{
    key: "badgePlacement" | "subtitlePlacement";
    label: string;
  }> = [
    { key: "badgePlacement", label: "Badge Pill" },
    { key: "subtitlePlacement", label: "Subtitle / Hook" }
  ];

  function placementOptions(key: "badgePlacement" | "subtitlePlacement" | "logoPlacement"): SelectOption[] {
    return PLACEMENT_ANCHOR_OPTIONS.map((o) =>
      o.value === "block"
        ? { ...o, label: key === "logoPlacement" ? "Profile default" : "In text lockup" }
        : o
    );
  }

  const THUMB_SIZE_OPTIONS: SelectOption[] = [
    { value: "", label: "Native (project format)" },
    { value: "1280x720", label: "YouTube Thumb · 1280×720" },
    { value: "1920x1080", label: "Full HD 16:9 · 1920×1080" },
    { value: "1080x1920", label: "Full HD 9:16 · 1080×1920" },
    { value: "1080x1080", label: "Square · 1080×1080" },
    { value: "custom", label: "Custom size…" }
  ];

  let thumbSizeKey = $derived.by(() => {
    const w = resolvedThumb?.exportWidth || 0;
    const h = resolvedThumb?.exportHeight || 0;
    if (!w || !h) return "";
    return THUMB_SIZE_OPTIONS.some((o) => o.value === `${w}x${h}`) ? `${w}x${h}` : "custom";
  });

  function setThumbSizeKey(key: string) {
    if (!key) {
      editor.updateThumbnail({ exportWidth: undefined, exportHeight: undefined });
    } else if (key === "custom") {
      editor.updateThumbnail({
        exportWidth: resolvedThumb?.exportWidth || editor.canvasSize.width,
        exportHeight: resolvedThumb?.exportHeight || editor.canvasSize.height
      });
    } else {
      const [w, h] = key.split("x").map(Number);
      editor.updateThumbnail({ exportWidth: w, exportHeight: h });
    }
  }

  function setPlacement(
    key: "badgePlacement" | "subtitlePlacement" | "logoPlacement",
    patch: { anchor?: string; offsetX?: number; offsetY?: number }
  ) {
    if (!resolvedThumb) return;
    const curr = resolvedThumb[key];
    editor.updateThumbnail({
      [key]: {
        anchor: (patch.anchor ?? curr.anchor) as ThumbnailElementAnchor,
        offsetX: patch.offsetX ?? curr.offsetX,
        offsetY: patch.offsetY ?? curr.offsetY
      }
    });
  }

  let resolvedThumb = $derived.by(() => {
    if (!editor.storyboard) return null;
    return resolveThumbnailConfig(editor.storyboard, editor.activeProfile, editor.showCoverFrame0);
  });

  function toggleThumbHighlightWord(word: string) {
    if (!resolvedThumb) return;
    const clean = word.trim();
    if (!clean) return;
    const parts = resolvedThumb.highlightText.split(/\s+/).filter(Boolean);
    const exists = parts.some((p) => p === clean);
    const next = exists ? parts.filter((p) => p !== clean).join(" ") : [...parts, clean].join(" ");
    editor.updateThumbnail({ highlightText: next });
  }

  function switchLeftTab(tab: "media" | "captions" | "thumbnail" | "brand" | "exports") {
    editor.activeLeftTab = tab;
    if (tab === "thumbnail") {
      editor.isPlaying = false;
      editor.previewingThumbnail = true;
    } else if (editor.previewingThumbnail) {
      editor.previewingThumbnail = false;
    }
    if (tab === "exports") {
      void editor.refreshEpisodeExports();
    }
  }

  let bgmOptions = $derived<SelectOption[]>([
    { value: "", label: "No BGM track" },
    ...(editor.workspace?.music ?? []).map((t) => ({ value: t.name, label: t.name }))
  ]);

  let sfxBulkOptions = $derived<SelectOption[]>([
    { value: "auto", label: "Auto (Profile Default)" },
    { value: "none", label: "None (Clear All)" },
    ...(editor.workspace?.sfx ?? []).map((s) => ({ value: s.name, label: s.name }))
  ]);

  let bulkSfxChoice = $state("auto");

  let textureOptions = $derived<SelectOption[]>([
    { value: "", label: "No texture" },
    ...(editor.workspace?.textures ?? []).map((t) => ({ value: t.name, label: t.name }))
  ]);

  type MediaSortMode = "name" | "modified" | "kind" | "size";
  type MediaSortDir = "asc" | "desc";
  type MediaViewMode = "grid" | "list";

  const MEDIA_VIEW_STORAGE_KEY = "itar:media-view-mode-v1";
  const MEDIA_SORT_STORAGE_KEY = "itar:media-sort-mode-v1";
  const MEDIA_SORT_DIR_STORAGE_KEY = "itar:media-sort-dir-v1";

  const MEDIA_SORT_OPTIONS: SelectOption[] = [
    { value: "name", label: "Name" },
    { value: "modified", label: "Date Modified" },
    { value: "kind", label: "Type" },
    { value: "size", label: "Size" }
  ];

  function loadStoredString<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
    if (typeof window === "undefined") return fallback;
    try {
      const val = window.localStorage.getItem(key) as T | null;
      if (val && allowed.includes(val)) return val;
    } catch {
      // ignore
    }
    return fallback;
  }

  function saveStoredString(key: string, value: string) {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // ignore
    }
  }

  let hideSvgPlaceholders = $state(true);
  let mediaSearch = $state("");
  let mediaSortMode = $state<MediaSortMode>(
    loadStoredString(MEDIA_SORT_STORAGE_KEY, ["name", "modified", "kind", "size"] as const, "name")
  );
  let mediaSortDir = $state<MediaSortDir>(
    loadStoredString(MEDIA_SORT_DIR_STORAGE_KEY, ["asc", "desc"] as const, "asc")
  );
  let mediaViewMode = $state<MediaViewMode>(
    loadStoredString(MEDIA_VIEW_STORAGE_KEY, ["grid", "list"] as const, "grid")
  );
  let captionSearch = $state("");
  let mastering = $state(false);

  function handleMediaSortChange(next: string) {
    const mode = next as MediaSortMode;
    mediaSortMode = mode;
    mediaSortDir = mode === "modified" || mode === "size" ? "desc" : "asc";
    saveStoredString(MEDIA_SORT_STORAGE_KEY, mediaSortMode);
    saveStoredString(MEDIA_SORT_DIR_STORAGE_KEY, mediaSortDir);
  }

  function toggleMediaSortDir() {
    mediaSortDir = mediaSortDir === "asc" ? "desc" : "asc";
    saveStoredString(MEDIA_SORT_DIR_STORAGE_KEY, mediaSortDir);
  }

  function setMediaViewMode(mode: MediaViewMode) {
    mediaViewMode = mode;
    saveStoredString(MEDIA_VIEW_STORAGE_KEY, mode);
  }

  function formatBytes(bytes: number): string {
    if (!bytes || bytes <= 0) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
    const mb = kb / 1024;
    if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  }

  function fileExtLabel(name: string): string {
    const idx = name.lastIndexOf(".");
    if (idx === -1 || idx === name.length - 1) return "FILE";
    return name.slice(idx + 1).toUpperCase();
  }

  let baseVisuals = $derived.by(() => {
    const files = editor.episode?.visualFiles ?? [];
    if (!hideSvgPlaceholders) return files;
    return files.filter((f) => !f.name.toLowerCase().endsWith(".svg"));
  });

  let usedMediaCounts = $derived.by(() => {
    const counts: Record<string, number> = {};
    for (const s of editor.storyboard?.scenes ?? []) {
      if (s.mediaFile) counts[s.mediaFile] = (counts[s.mediaFile] ?? 0) + 1;
    }
    return counts;
  });

  let visibleVisuals = $derived.by(() => {
    const q = mediaSearch.trim().toLowerCase();
    const filtered = q
      ? baseVisuals.filter(
          (f) => f.name.toLowerCase().includes(q) || f.kind.toLowerCase().includes(q)
        )
      : baseVisuals;

    const dir = mediaSortDir === "asc" ? 1 : -1;
    const compareName = (a: string, b: string) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

    return [...filtered].sort((a, b) => {
      if (mediaSortMode === "name") {
        return compareName(a.name, b.name) * dir;
      }
      if (mediaSortMode === "modified") {
        const diff = (a.modifiedMs ?? 0) - (b.modifiedMs ?? 0);
        return diff !== 0 ? diff * dir : compareName(a.name, b.name);
      }
      if (mediaSortMode === "size") {
        const diff = (a.sizeBytes ?? 0) - (b.sizeBytes ?? 0);
        return diff !== 0 ? diff * dir : compareName(a.name, b.name);
      }
      const kindDiff = a.kind.localeCompare(b.kind);
      return kindDiff !== 0 ? kindDiff * dir : compareName(a.name, b.name);
    });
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

  async function pickWorkspaceAssets(category: "music" | "sfx" | "textures" | "fonts") {
    if (!editor.workspace) return;
    const config = {
      music: {
        title: "Import Background Music (BGM)",
        filterName: "Audio",
        extensions: ["mp3", "m4a", "wav", "aac", "ogg", "flac"]
      },
      sfx: {
        title: "Import Transition Sound Effects (SFX)",
        filterName: "Audio",
        extensions: ["mp3", "m4a", "wav", "aac", "ogg", "flac"]
      },
      textures: {
        title: "Import Background Textures",
        filterName: "Images",
        extensions: ["jpg", "jpeg", "png", "webp", "gif", "svg"]
      },
      fonts: {
        title: "Import Custom Fonts",
        filterName: "Fonts",
        extensions: ["ttf", "otf", "woff", "woff2"]
      }
    }[category];

    try {
      const res = await open({
        multiple: true,
        title: config.title,
        filters: [{ name: config.filterName, extensions: config.extensions }]
      });
      if (!res) return;
      const paths = Array.isArray(res) ? res : [res];
      if (!paths.length) return;
      const imported = await editor.importWorkspaceAssets(category, paths);
      const last = imported[imported.length - 1];
      if (!last) return;

      if (category === "music" && editor.storyboard) {
        editor.updateSettings({ enableBgm: true, bgmFile: last.name });
      } else if (category === "sfx") {
        bulkSfxChoice = last.name;
        if (editor.storyboard && !editor.storyboard.settings.enableSfx) {
          editor.updateSettings({ enableSfx: true });
        }
        editor.previewSfx(last.name);
      } else if (category === "textures") {
        editor.mutateActiveProfile((p) => {
          p.background = {
            ...p.background,
            texture: last.name,
            textureOpacity: p.background?.textureOpacity ?? 0.35
          };
        });
      } else if (category === "fonts") {
        const fam = parseFontAssetInfo(last.name).family;
        if (editor.activeLeftTab === "thumbnail") {
          editor.updateThumbnail({ fontFamily: fam });
        } else {
          editor.mutateActiveProfile((p) => {
            p.typography.bodyUi = fam;
          });
        }
      }
    } catch (e) {
      editor.errorMessage = `Asset import failed: ${e}`;
    }
  }

  let fontFamilies = $derived(editor.availableFontFamilies);
  let activeBgmPreviewPath = $derived(editor.resolveBgmPath(editor.storyboard?.settings.bgmFile));
  let bgmPreviewPlaying = $derived(
    Boolean(
      activeBgmPreviewPath &&
        editor.previewAudioPlaying &&
        editor.previewAudioPath === activeBgmPreviewPath
    )
  );
</script>

<aside class="w-[320px] shrink-0 bg-[#13151c] border-r border-white/10 flex flex-col h-full overflow-hidden select-none">
  <!-- Tabs -->
  <div class="grid grid-cols-5 bg-[#0f1117] border-b border-white/10 text-[10px] font-medium shrink-0">
    <button
      class="py-2.5 flex flex-col items-center justify-center gap-0.5 border-b-2 transition cursor-pointer {editor.activeLeftTab === 'media'
        ? 'border-amber-400 text-amber-300 bg-[#151822]'
        : 'border-transparent text-zinc-400 hover:text-zinc-200'}"
      onclick={() => switchLeftTab("media")}
      title="Project media files"
    >
      <ImageIcon class="w-3.5 h-3.5 shrink-0" />
      <span>Media</span>
    </button>
    <button
      class="py-2.5 flex flex-col items-center justify-center gap-0.5 border-b-2 transition cursor-pointer {editor.activeLeftTab === 'captions'
        ? 'border-amber-400 text-amber-300 bg-[#151822]'
        : 'border-transparent text-zinc-400 hover:text-zinc-200'}"
      onclick={() => switchLeftTab("captions")}
      title="SRT subtitles & caption beats"
    >
      <FileText class="w-3.5 h-3.5 shrink-0" />
      <span>SRT</span>
    </button>
    <button
      class="py-2.5 flex flex-col items-center justify-center gap-0.5 border-b-2 transition cursor-pointer {editor.activeLeftTab === 'thumbnail'
        ? 'border-amber-400 text-amber-300 bg-[#151822]'
        : 'border-transparent text-zinc-400 hover:text-zinc-200'}"
      onclick={() => switchLeftTab("thumbnail")}
      title="Customize thumbnail & Cover Frame 0"
    >
      <Sparkles class="w-3.5 h-3.5 shrink-0" />
      <span>Cover</span>
    </button>
    <button
      class="py-2.5 flex flex-col items-center justify-center gap-0.5 border-b-2 transition cursor-pointer {editor.activeLeftTab === 'brand'
        ? 'border-amber-400 text-amber-300 bg-[#151822]'
        : 'border-transparent text-zinc-400 hover:text-zinc-200'}"
      onclick={() => switchLeftTab("brand")}
      title="Brand template & audio settings"
    >
      <Palette class="w-3.5 h-3.5 shrink-0" />
      <span>Brand</span>
    </button>
    <button
      class="py-2.5 flex flex-col items-center justify-center gap-0.5 border-b-2 transition cursor-pointer relative {editor.activeLeftTab === 'exports'
        ? 'border-amber-400 text-amber-300 bg-[#151822]'
        : 'border-transparent text-zinc-400 hover:text-zinc-200'}"
      onclick={() => switchLeftTab("exports")}
      title="Browse & play exported videos for this project"
    >
      <Film class="w-3.5 h-3.5 shrink-0" />
      <span>Exports</span>
      {#if (editor.episode?.exportFiles.length ?? 0) > 0}
        <span class="absolute top-1 right-1.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-sky-500/85 text-[9px] text-white font-bold mono-num flex items-center justify-center">
          {editor.episode?.exportFiles.length}
        </span>
      {/if}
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

          <button
            class="w-full px-2.5 py-1.5 rounded bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-200 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition"
            disabled={editor.fillingRandomVideos}
            onclick={() => editor.pickAndFillRandomVideos()}
            title="Pick a folder of generic videos to randomly fill the timeline alongside the audio track"
          >
            <Shuffle class="w-3.5 h-3.5" />
            <span>{editor.fillingRandomVideos ? "Filling timeline..." : "Fill Timeline Randomly from Folder"}</span>
          </button>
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

      <!-- Media Search, Sort & View Controls -->
      <div class="px-2.5 py-2 border-b border-white/8 bg-[#12141c] space-y-1.5 shrink-0">
        <div class="relative">
          <Search class="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder={`Search media (${baseVisuals.length})...`}
            class="w-full bg-zinc-900/90 border border-white/12 rounded-md pl-7 pr-6 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-400/80 transition"
            bind:value={mediaSearch}
          />
          {#if mediaSearch}
            <button
              type="button"
              class="absolute right-1.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer p-0.5"
              onclick={() => (mediaSearch = "")}
              title="Clear search"
            >
              <X class="w-3 h-3" />
            </button>
          {/if}
        </div>

        <div class="flex items-center gap-1.5">
          <Select
            size="xs"
            prefix="Sort:"
            value={mediaSortMode}
            options={MEDIA_SORT_OPTIONS}
            onchange={handleMediaSortChange}
            class="flex-1 min-w-0"
            minMenuWidth={150}
            title="Order media files"
          />

          <button
            type="button"
            class="p-1 rounded-md bg-[#151821] hover:bg-[#1a1e29] border border-white/12 text-zinc-300 hover:text-amber-300 transition cursor-pointer shrink-0"
            onclick={toggleMediaSortDir}
            title={mediaSortDir === "asc"
              ? "Ascending order (click to reverse)"
              : "Descending order (click to reverse)"}
          >
            {#if mediaSortDir === "asc"}
              <ArrowUpNarrowWide class="w-3.5 h-3.5" />
            {:else}
              <ArrowDownWideNarrow class="w-3.5 h-3.5" />
            {/if}
          </button>

          <div class="flex items-center bg-[#151821] border border-white/12 rounded-md p-0.5 shrink-0">
            <button
              type="button"
              class="p-1 rounded transition cursor-pointer {mediaViewMode === 'grid'
                ? 'bg-white/12 text-amber-300'
                : 'text-zinc-500 hover:text-zinc-200'}"
              onclick={() => setMediaViewMode("grid")}
              title="Grid view"
            >
              <LayoutGrid class="w-3 h-3" />
            </button>
            <button
              type="button"
              class="p-1 rounded transition cursor-pointer {mediaViewMode === 'list'
                ? 'bg-white/12 text-amber-300'
                : 'text-zinc-500 hover:text-zinc-200'}"
              onclick={() => setMediaViewMode("list")}
              title="List view"
            >
              <List class="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      <!-- Visual Assets Grid / List -->
      <div class="flex-1 overflow-y-auto p-2.5">
        {#if baseVisuals.length === 0}
          <div class="h-44 border border-dashed border-white/15 rounded-lg flex flex-col items-center justify-center text-center p-4 text-zinc-500 text-xs gap-2">
            <FolderPlus class="w-6 h-6 text-zinc-600" />
            <p>Drop photos, videos, audio, or .srt files here</p>
          </div>
        {:else if visibleVisuals.length === 0}
          <div class="h-36 border border-dashed border-white/12 rounded-lg flex flex-col items-center justify-center text-center p-4 text-zinc-500 text-xs gap-2">
            <Search class="w-5 h-5 text-zinc-600" />
            <p>No media matching "{mediaSearch}"</p>
            <button
              type="button"
              class="px-2 py-1 rounded bg-white/6 hover:bg-white/12 text-zinc-300 text-[11px] cursor-pointer"
              onclick={() => (mediaSearch = "")}
            >
              Clear search
            </button>
          </div>
        {:else if mediaViewMode === "grid"}
          <div class="grid grid-cols-2 gap-2">
            {#each visibleVisuals as file (file.path)}
              {@const url = editor.fileUrl(file.path)}
              {@const isVid = isVideoFilename(file.name)}
              {@const probe = editor.mediaProbes[file.name]}
              {@const assignedToSelected = editor.selectedScene?.mediaFile === file.name}
              {@const usedCount = usedMediaCounts[file.name] ?? 0}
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
                title={`${file.name} — Click to assign to selected scene, or drag onto any timeline slot`}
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
                  {#if usedCount > 0}
                    <span
                      class="absolute top-1 right-1 px-1 py-0.5 rounded bg-black/75 text-[9px] mono-num text-emerald-300 border border-emerald-400/30"
                      title={`Used in ${usedCount} scene${usedCount === 1 ? "" : "s"}`}
                    >
                      ×{usedCount}
                    </span>
                  {/if}
                  <div class="absolute inset-0 bg-amber-400/0 group-hover:bg-amber-400/15 transition"></div>
                </div>
                <div class="px-1.5 py-1 text-[10px] text-zinc-300 truncate bg-[#151822]">
                  {file.name}
                </div>
              </div>
            {/each}
          </div>
        {:else}
          <div class="flex flex-col gap-1">
            {#each visibleVisuals as file (file.path)}
              {@const url = editor.fileUrl(file.path)}
              {@const isVid = isVideoFilename(file.name)}
              {@const probe = editor.mediaProbes[file.name]}
              {@const assignedToSelected = editor.selectedScene?.mediaFile === file.name}
              {@const usedCount = usedMediaCounts[file.name] ?? 0}
              <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
              <div
                draggable="true"
                ondragstart={(e) => onMediaDragStart(e, file.name)}
                onclick={() => {
                  const target = editor.selectedScene || editor.activeSceneAtPlayhead;
                  if (target) editor.assignMediaToScene(target.id, file.name);
                }}
                class="group flex items-center gap-2 p-1.5 rounded-lg border transition cursor-pointer {assignedToSelected
                  ? 'border-amber-400 bg-amber-400/10 ring-1 ring-amber-400/40'
                  : 'border-white/8 bg-[#151822]/80 hover:border-amber-400/50 hover:bg-[#191d29]'}"
                title={`${file.name} — Click to assign to selected scene, or drag onto any timeline slot`}
              >
                <div class="w-12 h-8 rounded bg-black overflow-hidden relative shrink-0 border border-white/10">
                  {#if isVid}
                    {@const thumbUrl = editor.workspace
                      ? videoFrameUrl(editor.workspace.serverPort, file.path, 0.25, 160)
                      : url}
                    <img
                      src={thumbUrl}
                      alt={file.name}
                      loading="lazy"
                      class="w-full h-full object-cover pointer-events-none"
                    />
                  {:else}
                    <img
                      src={url}
                      alt={file.name}
                      loading="lazy"
                      class="w-full h-full object-cover pointer-events-none"
                    />
                  {/if}
                </div>

                <div class="min-w-0 flex-1">
                  <div class="text-[11px] font-medium text-zinc-200 truncate leading-tight">
                    {file.name}
                  </div>
                  <div class="mt-0.5 flex items-center gap-1.5 text-[10px] mono-num text-zinc-500">
                    {#if isVid}
                      <span class="text-sky-300 flex items-center gap-0.5">
                        <Film class="w-2.5 h-2.5" />
                        {probe?.duration ? `${probe.duration.toFixed(1)}s` : "VID"}
                      </span>
                    {:else}
                      <span class="text-indigo-300/90">{fileExtLabel(file.name)}</span>
                    {/if}
                    <span>•</span>
                    <span>{formatBytes(file.sizeBytes)}</span>
                  </div>
                </div>

                {#if usedCount > 0}
                  <span
                    class="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-[9px] mono-num text-emerald-300 shrink-0"
                    title={`Used in ${usedCount} scene${usedCount === 1 ? "" : "s"}`}
                  >
                    ×{usedCount}
                  </span>
                {/if}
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
        {#if editor.storyboard && !editor.storyboard.settings.enableCaptions}
          <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-amber-500/12 border border-amber-500/35 text-[11px] text-amber-200">
            <span class="flex items-center gap-1.5 min-w-0">
              <EyeOff class="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span class="truncate">Captions are hidden on preview</span>
            </span>
            <button
              type="button"
              class="px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-[10px] cursor-pointer shrink-0 transition"
              onclick={() => editor.updateSettings({ enableCaptions: true })}
            >
              Show
            </button>
          </div>
        {/if}
        <div class="flex items-center gap-1.5">
          <input
            type="text"
            placeholder="Search captions..."
            class="flex-1 min-w-0 bg-zinc-900 border border-white/12 rounded px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-amber-400 rtl-input"
            bind:value={captionSearch}
          />
          {#if editor.storyboard}
            <button
              type="button"
              class="p-1.5 rounded border transition cursor-pointer shrink-0 {editor.storyboard.settings.enableCaptions
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
                : 'bg-zinc-900 border-white/12 text-zinc-500 hover:text-amber-300'}"
              onclick={() =>
                editor.storyboard &&
                editor.updateSettings({ enableCaptions: !editor.storyboard.settings.enableCaptions })}
              title={editor.storyboard.settings.enableCaptions
                ? "Captions visible on preview & export (click to hide)"
                : "Captions hidden (click to show on preview & export)"}
            >
              {#if editor.storyboard.settings.enableCaptions}
                <Eye class="w-3.5 h-3.5" />
              {:else}
                <EyeOff class="w-3.5 h-3.5" />
              {/if}
            </button>
          {/if}
        </div>
        {#if editor.storyboard}
          {@const keepOriginalSrt = Boolean(editor.storyboard.settings.preserveSrtSplitting)}
          {@const maxWords = editor.activeProfile.captions?.maxWordsPerBeat ?? 5}
          <label
            class="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-black/25 border border-white/8 text-[11px] text-zinc-300 cursor-pointer hover:border-white/15 transition"
            title="When enabled, keeps each original SRT cue and its exact timestamps without splitting by max words per beat or bridging short gaps. Re-applies immediately if an SRT is loaded."
          >
            <span class="flex items-center gap-1.5 min-w-0">
              <input
                type="checkbox"
                class="accent-amber-400 shrink-0"
                checked={keepOriginalSrt}
                onchange={(e) => editor.setPreserveSrtSplitting(e.currentTarget.checked)}
              />
              <span class="truncate">Keep original SRT splitting</span>
            </span>
            <span class="text-[10px] mono-num shrink-0 {keepOriginalSrt ? 'text-amber-300' : 'text-zinc-500'}">
              {keepOriginalSrt ? "1:1 cues" : `≤${maxWords}w`}
            </span>
          </label>
        {/if}

        <div class="flex items-center gap-1.5">
          <button
            class="flex-1 px-2 py-1 rounded bg-white/6 hover:bg-white/12 text-[11px] text-zinc-200 flex items-center justify-center gap-1 cursor-pointer"
            onclick={() => editor.addCaptionAt(editor.currentTime)}
          >
            <span>+ Add Beat</span>
          </button>
          {#if (editor.storyboard?.captions.length ?? 0) >= 2}
            <button
              class="px-2 py-1 rounded bg-white/6 hover:bg-emerald-500/20 hover:text-emerald-200 text-[11px] text-zinc-300 flex items-center justify-center gap-1 cursor-pointer transition"
              onclick={() => editor.closeCaptionGaps()}
              title="Close silence gaps between caption beats without shifting spoken word sync"
            >
              <span>Close Gaps</span>
            </button>
          {/if}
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

  <!-- Tab 3: Thumbnail & Cover Studio -->
  {:else if editor.activeLeftTab === "thumbnail" && resolvedThumb}
    {@const thumb = resolvedThumb}
    {@const titleWords = thumb.title.split(/\s+/).filter(Boolean)}
    {@const highlightedSet = new Set(thumb.highlightText.split(/\s+/).filter(Boolean))}
    {@const bgIsVideo = thumb.bgMode === "media" && isVideoFilename(thumb.bgMediaFile)}
    {@const bgVideoDur = bgIsVideo ? Math.max(0.5, editor.mediaProbes[thumb.bgMediaFile]?.duration ?? 10) : 10}
    <div class="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
      <!-- Header Actions -->
      <div class="space-y-2">
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="flex-1 px-2.5 py-1.5 rounded-md text-[11px] font-medium flex items-center justify-center gap-1.5 border transition cursor-pointer {editor.previewingThumbnail
              ? 'bg-amber-400/20 border-amber-400/50 text-amber-200'
              : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'}"
            onclick={() => {
              editor.isPlaying = false;
              editor.previewingThumbnail = !editor.previewingThumbnail;
            }}
            title="Show thumbnail live on canvas regardless of playhead time"
          >
            <Eye class="w-3.5 h-3.5" />
            <span>{editor.previewingThumbnail ? "Previewing" : "Preview"}</span>
          </button>

          <button
            type="button"
            class="flex-1 px-2.5 py-1.5 rounded-md bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-[11px] flex items-center justify-center gap-1.5 transition cursor-pointer"
            onclick={() => editor.requestThumbnailExport()}
            title="Save full-resolution thumbnail PNG to 07_exports/"
          >
            <Download class="w-3.5 h-3.5" />
            <span>Export PNG</span>
          </button>

          <button
            type="button"
            class="p-1.5 rounded-md border transition cursor-pointer shrink-0 {editor.showThumbnailGuides
              ? 'bg-amber-400/20 border-amber-400/50 text-amber-200'
              : 'bg-white/5 border-white/10 text-zinc-400 hover:bg-white/12'}"
            onclick={() => (editor.showThumbnailGuides = !editor.showThumbnailGuides)}
            title="Toggle title-safe & platform UI guides (preview only, never exported)"
          >
            <Ruler class="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            class="p-1.5 rounded-md bg-white/5 hover:bg-white/12 border border-white/10 text-zinc-400 hover:text-white transition cursor-pointer shrink-0"
            onclick={() => editor.resetThumbnail()}
            title="Reset thumbnail styling to defaults"
          >
            <RotateCcw class="w-3.5 h-3.5" />
          </button>
        </div>

        <label class="flex items-center justify-between px-2 py-1.5 rounded-md bg-white/[0.03] border border-white/8 cursor-pointer">
          <span class="text-[11px] text-zinc-200">Embed on Frame 0 (MP4 Cover)</span>
          <input
            type="checkbox"
            class="accent-amber-400"
            checked={thumb.enabled}
            onchange={(e) => editor.setCoverFrame0((e.currentTarget as HTMLInputElement).checked)}
          />
        </label>
      </div>

      <!-- Export Size -->
      <section class="space-y-2 pt-2 border-t border-white/8">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Export</div>

        <div class="space-y-1">
          <span class="text-[11px] text-zinc-400 block">Output Size</span>
          <Select
            size="xs"
            value={thumbSizeKey}
            options={THUMB_SIZE_OPTIONS}
            onchange={setThumbSizeKey}
          />
        </div>

        {#if thumbSizeKey === "custom"}
          <div class="grid grid-cols-2 gap-2">
            <NumberInput
              label="Width"
              unit="px"
              min={16}
              max={7680}
              step={2}
              value={thumb.exportWidth || editor.canvasSize.width}
              onchange={(v) => editor.updateThumbnail({ exportWidth: v }, false)}
            />
            <NumberInput
              label="Height"
              unit="px"
              min={16}
              max={7680}
              step={2}
              value={thumb.exportHeight || editor.canvasSize.height}
              onchange={(v) => editor.updateThumbnail({ exportHeight: v }, false)}
            />
          </div>
        {/if}

        <div class="flex items-center justify-between text-[10px] text-zinc-500">
          <span>Safe-area & platform guides</span>
          <button
            type="button"
            class="px-1.5 py-0.5 rounded border cursor-pointer transition {editor.showThumbnailGuides
              ? 'bg-amber-400/20 border-amber-400/50 text-amber-200'
              : 'bg-white/5 border-white/10 text-zinc-400 hover:text-zinc-200'}"
            onclick={() => (editor.showThumbnailGuides = !editor.showThumbnailGuides)}
          >
            {editor.showThumbnailGuides ? "On" : "Off"}
          </button>
        </div>
      </section>

      <!-- Text & Content -->
      <section class="space-y-2 pt-2 border-t border-white/8">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Content & Text</div>

        <label class="space-y-1 block">
          <span class="text-[11px] text-zinc-400">Cover Title</span>
          <textarea
            rows="2"
            placeholder="Enter thumbnail headline..."
            class="w-full bg-zinc-900 border border-white/12 rounded-md px-2 py-1.5 text-xs text-white rtl-input leading-relaxed outline-none focus:border-amber-400"
            value={thumb.title}
            oninput={(e) =>
              editor.updateThumbnail({ title: (e.currentTarget as HTMLTextAreaElement).value }, false)}
          ></textarea>
        </label>

        {#if titleWords.length > 0}
          <div class="space-y-1">
            <span class="text-[10px] text-zinc-500 block">Tap words to highlight in accent color:</span>
            <div class="flex flex-wrap items-baseline gap-1 justify-end">
              {#each titleWords as word, idx (`${word}-${idx}`)}
                {@const isHi = highlightedSet.has(word)}
                <button
                  type="button"
                  class="px-1.5 py-0.5 rounded text-[11px] rtl-input border cursor-pointer transition {isHi
                    ? 'bg-amber-400 text-zinc-950 font-semibold border-amber-300'
                    : 'bg-zinc-900 text-zinc-300 border-white/10 hover:border-amber-400/50'}"
                  onclick={() => toggleThumbHighlightWord(word)}
                >
                  {word}
                </button>
              {/each}
            </div>
          </div>
        {/if}

        <label class="space-y-1 block">
          <span class="text-[11px] text-zinc-400">Subtitle / Hook Line</span>
          <input
            type="text"
            placeholder="Optional secondary line..."
            class="w-full bg-zinc-900 border border-white/12 rounded-md px-2 py-1 text-xs text-white rtl-input outline-none focus:border-amber-400"
            value={thumb.subtitle}
            oninput={(e) =>
              editor.updateThumbnail({ subtitle: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </label>

        <label class="space-y-1 block">
          <span class="text-[11px] text-zinc-400">Top Badge / Part Pill</span>
          <input
            type="text"
            placeholder="e.g. الجزء ١  or  EP 01"
            class="w-full bg-zinc-900 border border-white/12 rounded-md px-2 py-1 text-xs text-white rtl-input outline-none focus:border-amber-400"
            value={thumb.badgeText}
            oninput={(e) =>
              editor.updateThumbnail({ badgeText: (e.currentTarget as HTMLInputElement).value }, false)}
          />
        </label>
      </section>

      <!-- Layout & Composition -->
      <section class="space-y-2.5 pt-2 border-t border-white/8">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Layout & Placement</div>

        <div class="space-y-1">
          <span class="text-[11px] text-zinc-400 block">Style Preset</span>
          <Select
            size="xs"
            value={thumb.layout}
            options={THUMB_LAYOUT_OPTIONS}
            onchange={(v) => editor.updateThumbnail({ layout: v as ThumbnailLayout })}
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div class="space-y-1">
            <span class="text-[11px] text-zinc-400 block">Vertical Anchor</span>
            <div class="grid grid-cols-3 bg-[#151821] border border-white/12 rounded-md p-0.5 text-[10px]">
              {#each (["top", "center", "bottom"] as const) as pos}
                <button
                  type="button"
                  class="py-1 rounded capitalize cursor-pointer transition {thumb.positionY === pos
                    ? 'bg-amber-400/20 text-amber-300 font-medium'
                    : 'text-zinc-400 hover:text-zinc-200'}"
                  onclick={() => editor.updateThumbnail({ positionY: pos as ThumbnailPositionY })}
                >
                  {pos}
                </button>
              {/each}
            </div>
          </div>

          <div class="space-y-1">
            <span class="text-[11px] text-zinc-400 block">Text Align</span>
            <div class="grid grid-cols-3 bg-[#151821] border border-white/12 rounded-md p-0.5">
              <button
                type="button"
                class="py-1 rounded flex items-center justify-center cursor-pointer transition {thumb.align === 'left'
                  ? 'bg-amber-400/20 text-amber-300'
                  : 'text-zinc-400 hover:text-zinc-200'}"
                onclick={() => editor.updateThumbnail({ align: "left" as ThumbnailAlign })}
                title="Align left"
              >
                <AlignLeft class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                class="py-1 rounded flex items-center justify-center cursor-pointer transition {thumb.align === 'center'
                  ? 'bg-amber-400/20 text-amber-300'
                  : 'text-zinc-400 hover:text-zinc-200'}"
                onclick={() => editor.updateThumbnail({ align: "center" as ThumbnailAlign })}
                title="Align center"
              >
                <AlignCenter class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                class="py-1 rounded flex items-center justify-center cursor-pointer transition {thumb.align === 'right'
                  ? 'bg-amber-400/20 text-amber-300'
                  : 'text-zinc-400 hover:text-zinc-200'}"
                onclick={() => editor.updateThumbnail({ align: "right" as ThumbnailAlign })}
                title="Align right (RTL)"
              >
                <AlignRight class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <NumberInput
            label="Offset X"
            unit="px"
            min={-450}
            max={450}
            step={5}
            value={Math.round(thumb.offsetX)}
            onchange={(v) => editor.updateThumbnail({ offsetX: v }, false)}
          />
          <NumberInput
            label="Offset Y"
            unit="px"
            min={-450}
            max={450}
            step={5}
            value={Math.round(thumb.offsetY)}
            onchange={(v) => editor.updateThumbnail({ offsetY: v }, false)}
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <NumberInput
            label="Title Tilt"
            unit="°"
            min={-15}
            max={15}
            step={1}
            value={Math.round(thumb.titleRotation)}
            onchange={(v) => editor.updateThumbnail({ titleRotation: v }, false)}
          />
          {#if thumb.showLogo}
            <NumberInput
              label="Logo Size"
              unit="%"
              min={6}
              max={60}
              step={1}
              value={Math.round(thumb.logoScalePct)}
              onchange={(v) => editor.updateThumbnail({ logoScalePct: v }, false)}
            />
          {/if}
        </div>

        <div class="space-y-1.5 pt-0.5">
          <label class="flex items-center justify-between cursor-pointer">
            <span class="text-zinc-300">Show Brand Top Logo</span>
            <input
              type="checkbox"
              class="accent-amber-400"
              checked={thumb.showLogo}
              onchange={(e) =>
                editor.updateThumbnail({ showLogo: (e.currentTarget as HTMLInputElement).checked })}
            />
          </label>
          {#if thumb.showLogo}
            <div class="p-2 rounded-md bg-black/25 border border-white/8 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] text-zinc-300 shrink-0">Logo Position</span>
                <Select
                  size="xs"
                  class="w-36 shrink-0"
                  value={thumb.logoPlacement.anchor}
                  options={placementOptions("logoPlacement")}
                  onchange={(v) => setPlacement("logoPlacement", { anchor: v })}
                />
              </div>
              {#if thumb.logoPlacement.anchor !== "block"}
                <div class="grid grid-cols-2 gap-2">
                  <NumberInput
                    label="Offset X"
                    unit="px"
                    min={-900}
                    max={900}
                    step={5}
                    value={Math.round(thumb.logoPlacement.offsetX)}
                    onchange={(v) => setPlacement("logoPlacement", { offsetX: v })}
                  />
                  <NumberInput
                    label="Offset Y"
                    unit="px"
                    min={-900}
                    max={900}
                    step={5}
                    value={Math.round(thumb.logoPlacement.offsetY)}
                    onchange={(v) => setPlacement("logoPlacement", { offsetY: v })}
                  />
                </div>
              {/if}
            </div>
          {/if}
          <label class="flex items-center justify-between cursor-pointer">
            <span class="text-zinc-300">Accent Frame Border</span>
            <input
              type="checkbox"
              class="accent-amber-400"
              checked={thumb.showFrameBorder}
              onchange={(e) =>
                editor.updateThumbnail({ showFrameBorder: (e.currentTarget as HTMLInputElement).checked })}
            />
          </label>
        </div>
      </section>

      <!-- Independent element placement -->
      <section class="space-y-2.5 pt-2 border-t border-white/8">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
          Element Placement
        </div>
        <p class="text-[10px] text-zinc-500 leading-snug">
          Pin any element to a canvas anchor instead of the stacked text lockup.
        </p>

        {#each PLACEMENT_ROWS as row (row.key)}
          {@const placement = thumb[row.key]}
          <div class="p-2 rounded-md bg-black/25 border border-white/8 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] text-zinc-300 shrink-0">{row.label}</span>
              <Select
                size="xs"
                class="w-36 shrink-0"
                value={placement.anchor}
                options={placementOptions(row.key)}
                onchange={(v) => setPlacement(row.key, { anchor: v })}
              />
            </div>
            {#if placement.anchor !== "block"}
              <div class="grid grid-cols-2 gap-2">
                <NumberInput
                  label="Offset X"
                  unit="px"
                  min={-900}
                  max={900}
                  step={5}
                  value={Math.round(placement.offsetX)}
                  onchange={(v) => setPlacement(row.key, { offsetX: v })}
                />
                <NumberInput
                  label="Offset Y"
                  unit="px"
                  min={-900}
                  max={900}
                  step={5}
                  value={Math.round(placement.offsetY)}
                  onchange={(v) => setPlacement(row.key, { offsetY: v })}
                />
              </div>
            {/if}
          </div>
        {/each}
      </section>

      <!-- Background, Gradient & Color Grading -->
      <section class="space-y-2.5 pt-2 border-t border-white/8">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Background &amp; Grading</div>

        <div class="grid grid-cols-5 bg-[#151821] border border-white/12 rounded-md p-0.5 text-[10px]">
          {#each ([
            { id: "frame0", label: "Frame 0" },
            { id: "media", label: "Media" },
            { id: "image", label: "Image" },
            { id: "gradient", label: "Gradient" },
            { id: "solid", label: "Solid" }
          ] as const) as opt}
            <button
              type="button"
              class="py-1 rounded cursor-pointer transition {thumb.bgMode === opt.id
                ? 'bg-amber-400/20 text-amber-300 font-medium'
                : 'text-zinc-400 hover:text-zinc-200'}"
              onclick={() => editor.updateThumbnail({ bgMode: opt.id as ThumbnailBgMode })}
            >
              {opt.label}
            </button>
          {/each}
        </div>

        {#if thumb.bgMode === "media" || thumb.bgMode === "image"}
          <div class="space-y-2 p-2 rounded-md bg-black/25 border border-white/8">
            {#if thumb.bgMode === "image"}
              <Select
                size="xs"
                value={thumb.bgImageFile}
                options={thumbImageOptions}
                onchange={(v) => editor.updateThumbnail({ bgImageFile: v })}
              />
            {:else}
              <Select
                size="xs"
                value={thumb.bgMediaFile}
                options={thumbMediaOptions}
                onchange={(v) => editor.updateThumbnail({ bgMediaFile: v })}
              />
            {/if}

            {#if thumb.bgMode === "media" && bgIsVideo}
              <label class="space-y-1 block">
                <div class="flex justify-between text-[10px] text-zinc-400">
                  <span>Video Frame Time</span>
                  <span class="mono-num">{thumb.bgVideoTimeSec.toFixed(2)}s</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max={bgVideoDur}
                  step="any"
                  value={Math.min(thumb.bgVideoTimeSec, bgVideoDur)}
                  oninput={(e) =>
                    editor.updateThumbnail(
                      { bgVideoTimeSec: Number((e.currentTarget as HTMLInputElement).value) },
                      false
                    )}
                  class="w-full accent-amber-400"
                />
              </label>
            {/if}

            <label class="space-y-1 block">
              <div class="flex justify-between text-[10px] text-zinc-400">
                <span>Zoom</span>
                <span class="mono-num">{Math.round(thumb.bgScale * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.6"
                max="2.5"
                step="0.02"
                value={thumb.bgScale}
                oninput={(e) =>
                  editor.updateThumbnail({ bgScale: Number((e.currentTarget as HTMLInputElement).value) }, false)}
                class="w-full accent-amber-400"
              />
            </label>

            <div class="grid grid-cols-2 gap-2">
              <label class="space-y-1">
                <div class="flex justify-between text-[10px] text-zinc-400">
                  <span>Pan X</span>
                  <span class="mono-num">{Math.round(thumb.bgCropX)}</span>
                </div>
                <input
                  type="range"
                  min="-400"
                  max="400"
                  step="5"
                  value={thumb.bgCropX}
                  oninput={(e) =>
                    editor.updateThumbnail({ bgCropX: Number((e.currentTarget as HTMLInputElement).value) }, false)}
                  class="w-full accent-amber-400"
                />
              </label>
              <label class="space-y-1">
                <div class="flex justify-between text-[10px] text-zinc-400">
                  <span>Pan Y</span>
                  <span class="mono-num">{Math.round(thumb.bgCropY)}</span>
                </div>
                <input
                  type="range"
                  min="-400"
                  max="400"
                  step="5"
                  value={thumb.bgCropY}
                  oninput={(e) =>
                    editor.updateThumbnail({ bgCropY: Number((e.currentTarget as HTMLInputElement).value) }, false)}
                  class="w-full accent-amber-400"
                />
              </label>
            </div>
          </div>
        {:else if thumb.bgMode === "gradient"}
          <div class="space-y-2 p-2 rounded-md bg-black/25 border border-white/8">
            <div class="grid grid-cols-2 gap-2">
              <label class="space-y-1">
                <span class="text-[10px] text-zinc-400">Start Color</span>
                <input
                  type="color"
                  value={thumb.bgGradientStart.startsWith("#") ? thumb.bgGradientStart : "#101423"}
                  oninput={(e) =>
                    editor.updateThumbnail({ bgGradientStart: (e.currentTarget as HTMLInputElement).value }, false)}
                  class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
                />
              </label>
              <label class="space-y-1">
                <span class="text-[10px] text-zinc-400">End Color</span>
                <input
                  type="color"
                  value={thumb.bgGradientEnd.startsWith("#") ? thumb.bgGradientEnd : "#3B0D18"}
                  oninput={(e) =>
                    editor.updateThumbnail({ bgGradientEnd: (e.currentTarget as HTMLInputElement).value }, false)}
                  class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
                />
              </label>
            </div>
            <div class="grid grid-cols-2 gap-2 items-end">
              <div class="space-y-1">
                <span class="text-[10px] text-zinc-400 block">Style</span>
                <div class="grid grid-cols-2 bg-[#151821] border border-white/12 rounded-md p-0.5 text-[10px]">
                  {#each (["linear", "radial"] as const) as gt}
                    <button
                      type="button"
                      class="py-1 rounded capitalize cursor-pointer {thumb.bgGradientType === gt
                        ? 'bg-amber-400/20 text-amber-300 font-medium'
                        : 'text-zinc-400 hover:text-zinc-200'}"
                      onclick={() => editor.updateThumbnail({ bgGradientType: gt as ThumbnailGradientType })}
                    >
                      {gt}
                    </button>
                  {/each}
                </div>
              </div>
              {#if thumb.bgGradientType === "linear"}
                <NumberInput
                  label="Angle"
                  unit="°"
                  min={0}
                  max={360}
                  step={5}
                  value={Math.round(thumb.bgGradientAngle)}
                  onchange={(v) => editor.updateThumbnail({ bgGradientAngle: v }, false)}
                />
              {/if}
            </div>
          </div>
        {:else if thumb.bgMode === "solid"}
          <label class="flex items-center justify-between gap-2">
            <span class="text-[11px] text-zinc-400">Backdrop Color</span>
            <input
              type="color"
              value={thumb.bgColor.startsWith("#") ? thumb.bgColor : "#0C0C0B"}
              oninput={(e) =>
                editor.updateThumbnail({ bgColor: (e.currentTarget as HTMLInputElement).value }, false)}
              class="w-20 h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
        {/if}

        <div class="space-y-1">
          <span class="text-[11px] text-zinc-400 block">Scrim / Lighting</span>
          <Select
            size="xs"
            value={thumb.scrimStyle}
            options={THUMB_SCRIM_OPTIONS}
            onchange={(v) => editor.updateThumbnail({ scrimStyle: v as ThumbnailScrimStyle })}
          />
        </div>

        <div class="grid grid-cols-2 gap-2 items-end">
          <label class="space-y-1">
            <div class="flex justify-between text-[10px] text-zinc-400">
              <span>Scrim Dim</span>
              <span class="mono-num">{Math.round(thumb.dimOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="0.92"
              step="0.01"
              value={thumb.dimOpacity}
              oninput={(e) =>
                editor.updateThumbnail({ dimOpacity: Number((e.currentTarget as HTMLInputElement).value) }, false)}
              class="w-full"
            />
          </label>

          <NumberInput
            label="Blur"
            unit="px"
            min={0}
            max={24}
            step={1}
            value={Math.round(thumb.blurPx)}
            onchange={(v) => editor.updateThumbnail({ blurPx: v }, false)}
          />
        </div>

        <!-- Image Color Grading & FX -->
        <div class="p-2 rounded-md bg-black/25 border border-white/8 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Color Grading &amp; FX</span>
            <button
              type="button"
              class="text-[10px] text-zinc-400 hover:text-amber-300 cursor-pointer"
              onclick={() =>
                editor.updateThumbnail({
                  gradeBrightness: 1,
                  gradeContrast: 1,
                  gradeSaturation: 1,
                  gradeTintOpacity: 0,
                  gradeGrain: 0,
                  gradeVignette: 0
                })}
            >
              Reset
            </button>
          </div>
          <div class="grid grid-cols-3 gap-2">
            <label class="space-y-1">
              <div class="flex justify-between text-[10px] text-zinc-400">
                <span>Bright</span>
                <span class="mono-num">{Math.round(thumb.gradeBrightness * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="1.8"
                step="0.02"
                value={thumb.gradeBrightness}
                oninput={(e) =>
                  editor.updateThumbnail({ gradeBrightness: Number((e.currentTarget as HTMLInputElement).value) }, false)}
                class="w-full"
              />
            </label>
            <label class="space-y-1">
              <div class="flex justify-between text-[10px] text-zinc-400">
                <span>Contrast</span>
                <span class="mono-num">{Math.round(thumb.gradeContrast * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="1.8"
                step="0.02"
                value={thumb.gradeContrast}
                oninput={(e) =>
                  editor.updateThumbnail({ gradeContrast: Number((e.currentTarget as HTMLInputElement).value) }, false)}
                class="w-full"
              />
            </label>
            <label class="space-y-1">
              <div class="flex justify-between text-[10px] text-zinc-400">
                <span>Saturate</span>
                <span class="mono-num">{Math.round(thumb.gradeSaturation * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="2"
                step="0.02"
                value={thumb.gradeSaturation}
                oninput={(e) =>
                  editor.updateThumbnail({ gradeSaturation: Number((e.currentTarget as HTMLInputElement).value) }, false)}
                class="w-full"
              />
            </label>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <label class="space-y-1">
              <div class="flex justify-between text-[10px] text-zinc-400">
                <span>Vignette</span>
                <span class="mono-num">{Math.round(thumb.gradeVignette * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.02"
                value={thumb.gradeVignette}
                oninput={(e) =>
                  editor.updateThumbnail({ gradeVignette: Number((e.currentTarget as HTMLInputElement).value) }, false)}
                class="w-full"
              />
            </label>
            <label class="space-y-1">
              <div class="flex justify-between text-[10px] text-zinc-400">
                <span>Film Grain</span>
                <span class="mono-num">{Math.round(thumb.gradeGrain * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="0.4"
                step="0.01"
                value={thumb.gradeGrain}
                oninput={(e) =>
                  editor.updateThumbnail({ gradeGrain: Number((e.currentTarget as HTMLInputElement).value) }, false)}
                class="w-full"
              />
            </label>
          </div>

          <div class="flex items-center gap-2">
            <input
              type="color"
              value={thumb.gradeTintColor.startsWith("#") ? thumb.gradeTintColor : "#F5C518"}
              oninput={(e) =>
                editor.updateThumbnail({ gradeTintColor: (e.currentTarget as HTMLInputElement).value }, false)}
              class="w-8 h-6 rounded bg-zinc-900 border border-white/15 cursor-pointer shrink-0"
              title="Color tint hue"
            />
            <label class="flex-1 space-y-0.5">
              <div class="flex justify-between text-[10px] text-zinc-400">
                <span>Color Tint</span>
                <span class="mono-num">{Math.round(thumb.gradeTintOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="0.75"
                step="0.01"
                value={thumb.gradeTintOpacity}
                oninput={(e) =>
                  editor.updateThumbnail({ gradeTintOpacity: Number((e.currentTarget as HTMLInputElement).value) }, false)}
                class="w-full"
              />
            </label>
          </div>
        </div>
      </section>

      <!-- Typography, Highlighting & Colors -->
      <section class="space-y-2.5 pt-2 border-t border-white/8">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Typography &amp; Rich Styling</div>

        <div class="space-y-1">
          <span class="text-[11px] text-zinc-400 block">Title Font</span>
          <FontPicker
            size="xs"
            value={thumb.fontFamily}
            families={fontFamilies}
            onImport={() => pickWorkspaceAssets("fonts")}
            onchange={(v) => editor.updateThumbnail({ fontFamily: v })}
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div class="space-y-1">
            <span class="text-[11px] text-zinc-400 block">Title Weight</span>
            <Select
              size="xs"
              value={String(thumb.titleWeight)}
              options={THUMB_WEIGHT_OPTIONS}
              onchange={(v) => editor.updateThumbnail({ titleWeight: Number(v) })}
            />
          </div>
          <div class="space-y-1">
            <span class="text-[11px] text-zinc-400 block">Subtitle Weight</span>
            <Select
              size="xs"
              value={String(thumb.subtitleWeight)}
              options={THUMB_WEIGHT_OPTIONS}
              onchange={(v) => editor.updateThumbnail({ subtitleWeight: Number(v) })}
            />
          </div>
        </div>

        <div class="space-y-1">
          <span class="text-[11px] text-zinc-400 block">Subtitle Font</span>
          <FontPicker
            size="xs"
            allowEmpty={true}
            emptyLabel="Match Title"
            value={thumb.subtitleFontFamily}
            families={fontFamilies}
            onchange={(v) => editor.updateThumbnail({ subtitleFontFamily: v })}
          />
        </div>

        <div class="space-y-1">
          <span class="text-[11px] text-zinc-400 block">Word Highlight Style</span>
          <div class="grid grid-cols-3 bg-[#151821] border border-white/12 rounded-md p-0.5 text-[10px]">
            {#each ([
              { id: "text-color", label: "Text Color" },
              { id: "marker-pill", label: "Marker Pill" },
              { id: "underline", label: "Underline" }
            ] as const) as hs}
              <button
                type="button"
                class="py-1 rounded cursor-pointer transition {thumb.highlightStyle === hs.id
                  ? 'bg-amber-400/20 text-amber-300 font-medium'
                  : 'text-zinc-400 hover:text-zinc-200'}"
                onclick={() => editor.updateThumbnail({ highlightStyle: hs.id as ThumbnailHighlightStyle })}
              >
                {hs.label}
              </button>
            {/each}
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <NumberInput
            label="Title Size"
            unit="px"
            min={24}
            max={180}
            step={2}
            value={Math.round(thumb.titleSize)}
            onchange={(v) => editor.updateThumbnail({ titleSize: v }, false)}
          />
          <NumberInput
            label="Subtitle Size"
            unit="px"
            min={16}
            max={96}
            step={2}
            value={Math.round(thumb.subtitleSize)}
            onchange={(v) => editor.updateThumbnail({ subtitleSize: v }, false)}
          />
          <NumberInput
            label="Badge Size"
            unit="px"
            min={14}
            max={64}
            step={2}
            value={Math.round(thumb.badgeSize)}
            onchange={(v) => editor.updateThumbnail({ badgeSize: v }, false)}
          />
          <NumberInput
            label="Outline"
            unit="px"
            min={0}
            max={18}
            step={1}
            value={Math.round(thumb.strokeWidth)}
            onchange={(v) => editor.updateThumbnail({ strokeWidth: v }, false)}
          />
          <NumberInput
            label="Line Height"
            min={0.95}
            max={1.8}
            step={0.05}
            precision={2}
            value={thumb.lineHeight}
            onchange={(v) => editor.updateThumbnail({ lineHeight: v }, false)}
          />
          <NumberInput
            label="Letter Space"
            unit="px"
            min={-4}
            max={16}
            step={0.5}
            precision={1}
            value={thumb.letterSpacing}
            onchange={(v) => editor.updateThumbnail({ letterSpacing: v }, false)}
          />
        </div>

        <!-- Shadow, Glow & Title Box -->
        <div class="grid grid-cols-2 gap-2 items-end">
          <label class="space-y-1">
            <div class="flex justify-between text-[10px] text-zinc-400">
              <span>Drop Shadow</span>
              <span class="mono-num">{Math.round(thumb.shadowStrength * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={thumb.shadowStrength}
              oninput={(e) =>
                editor.updateThumbnail({ shadowStrength: Number((e.currentTarget as HTMLInputElement).value) }, false)}
              class="w-full"
            />
          </label>
          <NumberInput
            label="Title Glow"
            unit="px"
            min={0}
            max={60}
            step={2}
            value={Math.round(thumb.titleGlowBlur)}
            onchange={(v) => editor.updateThumbnail({ titleGlowBlur: v }, false)}
          />
        </div>

        <label class="flex items-center justify-between cursor-pointer pt-0.5">
          <span class="text-zinc-300">Title Backdrop Box</span>
          <input
            type="checkbox"
            class="accent-amber-400"
            checked={thumb.titleBoxEnabled}
            onchange={(e) =>
              editor.updateThumbnail({ titleBoxEnabled: (e.currentTarget as HTMLInputElement).checked })}
          />
        </label>

        {#if thumb.titleBoxEnabled}
          <div class="grid grid-cols-3 gap-2 p-2 rounded-md bg-black/25 border border-white/8 items-end">
            <label class="space-y-1">
              <span class="text-[10px] text-zinc-400">Box Color</span>
              <input
                type="color"
                value={thumb.titleBoxColor.startsWith("#") ? thumb.titleBoxColor : "#0C0D12"}
                oninput={(e) =>
                  editor.updateThumbnail({ titleBoxColor: (e.currentTarget as HTMLInputElement).value }, false)}
                class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
              />
            </label>
            <NumberInput
              label="Opacity"
              unit="%"
              min={5}
              max={100}
              step={5}
              value={Math.round(thumb.titleBoxOpacity * 100)}
              onchange={(v) => editor.updateThumbnail({ titleBoxOpacity: v / 100 }, false)}
            />
            <NumberInput
              label="Radius"
              unit="px"
              min={0}
              max={48}
              step={2}
              value={Math.round(thumb.titleBoxRadius)}
              onchange={(v) => editor.updateThumbnail({ titleBoxRadius: v }, false)}
            />
          </div>
        {/if}

        <div class="grid grid-cols-3 gap-2">
          <label class="space-y-1">
            <span class="text-[10px] text-zinc-400">Title</span>
            <input
              type="color"
              value={thumb.textColor.startsWith("#") ? thumb.textColor : "#FAF4E8"}
              oninput={(e) =>
                editor.updateThumbnail({ textColor: (e.currentTarget as HTMLInputElement).value }, false)}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
          <label class="space-y-1">
            <span class="text-[10px] text-zinc-400">Accent / Pill</span>
            <input
              type="color"
              value={thumb.accentColor.startsWith("#") ? thumb.accentColor : "#F5C518"}
              oninput={(e) =>
                editor.updateThumbnail({ accentColor: (e.currentTarget as HTMLInputElement).value }, false)}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
          <label class="space-y-1">
            <span class="text-[10px] text-zinc-400">Outline</span>
            <input
              type="color"
              value={thumb.strokeColor.startsWith("#") ? thumb.strokeColor : "#0C0C0B"}
              oninput={(e) =>
                editor.updateThumbnail({ strokeColor: (e.currentTarget as HTMLInputElement).value }, false)}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
          <label class="space-y-1">
            <span class="text-[10px] text-zinc-400">Subtitle</span>
            <input
              type="color"
              value={(thumb.subtitleColor || thumb.textColor).startsWith("#") ? thumb.subtitleColor || thumb.textColor : "#FAF4E8"}
              oninput={(e) =>
                editor.updateThumbnail({ subtitleColor: (e.currentTarget as HTMLInputElement).value }, false)}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
          <label class="space-y-1">
            <span class="text-[10px] text-zinc-400">Badge Bg</span>
            <input
              type="color"
              value={(thumb.badgeBgColor || thumb.accentColor).startsWith("#") ? thumb.badgeBgColor || thumb.accentColor : "#F5C518"}
              oninput={(e) =>
                editor.updateThumbnail({ badgeBgColor: (e.currentTarget as HTMLInputElement).value }, false)}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
          <label class="space-y-1">
            <span class="text-[10px] text-zinc-400">Pill Text</span>
            <input
              type="color"
              value={thumb.highlightTextColor.startsWith("#") ? thumb.highlightTextColor : "#0C0C0B"}
              oninput={(e) =>
                editor.updateThumbnail({ highlightTextColor: (e.currentTarget as HTMLInputElement).value }, false)}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
          <label class="space-y-1">
            <span class="text-[10px] text-zinc-400">Badge Ink</span>
            <input
              type="color"
              value={(thumb.badgeTextColor || "#FAF4E8").startsWith("#") ? thumb.badgeTextColor || "#FAF4E8" : "#FAF4E8"}
              oninput={(e) =>
                editor.updateThumbnail({ badgeTextColor: (e.currentTarget as HTMLInputElement).value }, false)}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
          <label class="space-y-1">
            <span class="text-[10px] text-zinc-400">Glow Color</span>
            <input
              type="color"
              value={thumb.titleGlowColor.startsWith("#") ? thumb.titleGlowColor : "#F5C518"}
              oninput={(e) =>
                editor.updateThumbnail({ titleGlowColor: (e.currentTarget as HTMLInputElement).value }, false)}
              class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
            />
          </label>
        </div>
      </section>
    </div>

  <!-- Tab 4: Live Visual Brand & Template Studio -->
  {:else if editor.activeLeftTab === "brand"}
    {@const prof = editor.activeProfile}
    {@const wordHlOn = isWordHighlightEnabled(prof.captions)}
    {@const wordHlMode = prof.captions.highlightMode ?? "pill"}
    {@const wordHlBg = prof.captions.highlightBg?.startsWith("#")
      ? prof.captions.highlightBg
      : prof.color.accentPrimary || "#F6C927"}
    {@const wordHlText = prof.captions.highlightText?.startsWith("#")
      ? prof.captions.highlightText
      : contrastingHighlightInk(wordHlBg)}
    {@const wordHlOpacity = prof.captions.highlightOpacity ?? 1}
    {@const wordHlRadius = prof.captions.highlightRadius ?? 10}
    <div class="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="font-semibold text-white truncate">{prof.name}</div>
            <div class="text-[10px] text-zinc-500 mono-num truncate">{prof.id}.json</div>
          </div>
          <button
            class="px-2.5 py-1 rounded text-[11px] flex items-center gap-1 cursor-pointer border shrink-0 {editor.brandDirty
              ? 'bg-amber-400 text-zinc-950 font-semibold border-amber-300'
              : 'bg-white/6 text-zinc-300 border-white/10 hover:bg-white/12'}"
            onclick={() => editor.saveActiveProfile()}
          >
            <Save class="w-3 h-3" />
            <span>{editor.brandDirty ? "Save*" : "Saved"}</span>
          </button>
        </div>
        <button
          type="button"
          class="w-full py-1.5 px-2.5 rounded-lg bg-amber-400/14 hover:bg-amber-400/24 border border-amber-400/35 text-amber-200 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
          onclick={() => editor.openProfileStudio(prof.id)}
        >
          <Palette class="w-3.5 h-3.5" />
          <span>Open Full Profile Studio</span>
        </button>
      </div>

      <!-- Framing & Caption Style -->
      <section class="space-y-2 pt-2 border-t border-white/8">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Framing &amp; Captions</div>
        <div class="grid grid-cols-2 gap-2">
          <div class="space-y-1">
            <span class="text-[11px] text-zinc-400 block">Media Framing</span>
            <Select
              size="xs"
              value={prof.framing?.mode || "full-bleed"}
              options={FRAMING_OPTIONS}
              onchange={(v) => {
                editor.mutateActiveProfile((p) => {
                  const mode = v as "full-bleed" | "framed-card" | "polaroid" | "inset";
                  p.framing = {
                    mode,
                    scrimStyle: p.framing?.scrimStyle ?? (mode === "polaroid" ? "none" : "uniform"),
                    scrimOpacity: p.framing?.scrimOpacity ?? 0.35,
                    borderRadius: mode === "full-bleed" ? 0 : p.framing?.borderRadius || 22,
                    borderWidth: p.framing?.borderWidth ?? (mode === "framed-card" ? 2 : 0),
                    borderColor: p.framing?.borderColor ?? p.color.borderOnDark,
                    paddingPct: mode === "full-bleed" ? 0 : p.framing?.paddingPct || (mode === "inset" ? 10 : 6),
                    shadowStrength: mode === "full-bleed" ? 0 : p.framing?.shadowStrength || 0.72,
                    tiltDeg: p.framing?.tiltDeg ?? (mode === "polaroid" ? 1.5 : 0),
                    stackDepth: p.framing?.stackDepth ?? 3
                  };
                  p.layout =
                    mode === "polaroid"
                      ? "evidence-board"
                      : mode === "framed-card"
                        ? "editorial"
                        : "cinematic-video";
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
          <span class="text-[11px] text-zinc-400 block">Caption Animation</span>
          <Select
            size="xs"
            value={prof.captions.animation || "fade-slide"}
            options={CAPTION_ANIM_SELECT_OPTIONS}
            onchange={(v) => {
              editor.mutateActiveProfile((p) => {
                p.captions.animation = v as CaptionAnimationMode;
              });
            }}
          />
        </div>

        <div class="space-y-1 block">
          <span class="text-[11px] text-zinc-400 block">Caption Font Family</span>
          <FontPicker
            size="xs"
            value={prof.typography.bodyUi}
            families={fontFamilies}
            onImport={() => pickWorkspaceAssets("fonts")}
            onchange={(v) => {
              editor.mutateActiveProfile((p) => {
                p.typography.bodyUi = v;
              });
            }}
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <NumberInput
            label="9:16 Font"
            unit="px"
            min={20}
            max={160}
            step={2}
            value={prof.captions.fontSize9x16}
            onchange={(v) => {
              editor.mutateActiveProfile((p) => {
                p.captions.fontSize9x16 = v;
              });
            }}
          />
          <NumberInput
            label="16:9 Font"
            unit="px"
            min={18}
            max={120}
            step={2}
            value={prof.captions.fontSize16x9}
            onchange={(v) => {
              editor.mutateActiveProfile((p) => {
                p.captions.fontSize16x9 = v;
              });
            }}
          />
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

        <!-- Spoken Word Highlight Window (available in all profiles) -->
        <div class="p-2.5 rounded-lg bg-black/25 border border-white/8 space-y-2.5">
          <label
            class="flex items-center justify-between gap-2 cursor-pointer"
            title="Highlight each spoken caption word with a customizable window across any profile"
          >
            <span class="text-[11px] font-medium text-zinc-200">Word Highlight Window</span>
            <input
              type="checkbox"
              class="accent-amber-400"
              checked={wordHlOn}
              onchange={(e) => {
                const checked = (e.currentTarget as HTMLInputElement).checked;
                editor.mutateActiveProfile((p) => {
                  p.captions.wordHighlightEnabled = checked;
                  if (checked) {
                    if (!p.captions.highlightMode || p.captions.highlightMode === "color") {
                      p.captions.highlightMode = "pill";
                    }
                    const bg = p.captions.highlightBg || p.color.accentPrimary || "#F6C927";
                    p.captions.highlightBg = bg;
                    if (
                      !p.captions.highlightText ||
                      p.captions.highlightText.toLowerCase() === bg.toLowerCase()
                    ) {
                      p.captions.highlightText = contrastingHighlightInk(bg);
                    }
                    if (typeof p.captions.highlightOpacity !== "number") {
                      p.captions.highlightOpacity = 1;
                    }
                  }
                });
              }}
            />
          </label>

          {#if wordHlOn}
            <div class="space-y-2 pt-1.5 border-t border-white/6">
              <div class="space-y-1">
                <span class="text-[10px] text-zinc-400 block">Highlight Style</span>
                <Select
                  size="xs"
                  value={wordHlMode}
                  options={CAPTION_HIGHLIGHT_MODE_OPTIONS}
                  onchange={(v) => {
                    editor.mutateActiveProfile((p) => {
                      p.captions.highlightMode = v as CaptionHighlightMode;
                    });
                  }}
                />
              </div>

              <div class="grid grid-cols-2 gap-2">
                <label class="space-y-1">
                  <span class="text-[10px] text-zinc-400">Bg Color</span>
                  <input
                    type="color"
                    value={wordHlBg}
                    oninput={(e) => {
                      const v = (e.currentTarget as HTMLInputElement).value;
                      editor.mutateActiveProfile((p) => {
                        p.captions.highlightBg = v;
                      });
                    }}
                    class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
                  />
                </label>
                <label class="space-y-1">
                  <span class="text-[10px] text-zinc-400">Text Color</span>
                  <input
                    type="color"
                    value={wordHlText}
                    oninput={(e) => {
                      const v = (e.currentTarget as HTMLInputElement).value;
                      editor.mutateActiveProfile((p) => {
                        p.captions.highlightText = v;
                      });
                    }}
                    class="w-full h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer"
                  />
                </label>
              </div>

              {#if wordHlMode !== "color"}
                <label class="space-y-1 block">
                  <div class="flex justify-between text-[10px] text-zinc-400">
                    <span>Bg Opacity</span>
                    <span class="mono-num">{Math.round(wordHlOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.02"
                    value={wordHlOpacity}
                    oninput={(e) => {
                      const v = Number((e.currentTarget as HTMLInputElement).value);
                      editor.mutateActiveProfile((p) => {
                        p.captions.highlightOpacity = v;
                      });
                    }}
                    class="w-full accent-amber-400"
                  />
                </label>
              {/if}

              {#if wordHlMode === "pill"}
                <label class="space-y-1 block">
                  <div class="flex justify-between text-[10px] text-zinc-400">
                    <span>Corner Radius</span>
                    <span class="mono-num">{Math.round(wordHlRadius)}px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="28"
                    step="1"
                    value={wordHlRadius}
                    oninput={(e) => {
                      const v = Number((e.currentTarget as HTMLInputElement).value);
                      editor.mutateActiveProfile((p) => {
                        p.captions.highlightRadius = v;
                      });
                    }}
                    class="w-full accent-amber-400"
                  />
                </label>
              {/if}
            </div>
          {/if}
        </div>
        <div class="space-y-2 pt-2 border-t border-white/6">
          <div class="flex items-center justify-between">
            <span class="text-[11px] text-zinc-400">Background Texture</span>
            <button
              type="button"
              class="px-1.5 py-0.5 rounded bg-white/6 hover:bg-amber-400/20 border border-white/10 text-[10px] text-zinc-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer transition"
              onclick={() => pickWorkspaceAssets("textures")}
              title="Import image textures into _assets/textures/"
            >
              <Plus class="w-3 h-3" />
              <span>Import</span>
            </button>
          </div>
          <Select
            size="xs"
            value={prof.background?.texture || ""}
            options={textureOptions}
            onchange={(v) => {
              editor.mutateActiveProfile((p) => {
                p.background = { ...p.background, texture: v || undefined };
              });
            }}
          />
          {#if prof.background?.texture}
            <label class="flex items-center justify-between cursor-pointer">
              <span class="text-[11px] text-zinc-300">Full Background (Opaque)</span>
              <input
                type="checkbox"
                class="accent-amber-400"
                checked={Boolean(prof.background?.fullBackground)}
                onchange={(e) => {
                  const checked = (e.currentTarget as HTMLInputElement).checked;
                  editor.mutateActiveProfile((p) => {
                    p.background = { ...p.background, fullBackground: checked };
                  });
                }}
              />
            </label>
            {#if !prof.background?.fullBackground}
              <label class="space-y-1 block">
                <div class="flex justify-between text-[11px] text-zinc-400">
                  <span>Texture Opacity</span>
                  <span class="mono-num">{Math.round((prof.background?.textureOpacity ?? 0.35) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.02"
                  value={prof.background?.textureOpacity ?? 0.35}
                  oninput={(e) => {
                    const v = Number((e.currentTarget as HTMLInputElement).value);
                    editor.mutateActiveProfile((p) => {
                      p.background = { ...p.background, textureOpacity: v };
                    });
                  }}
                  class="w-full accent-amber-400"
                />
              </label>
            {/if}
          {/if}
        </div>
      </section>

      <!-- HUD & Scrim Quick Controls -->
      <section class="space-y-2 pt-2 border-t border-white/8">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">HUD, Scrim &amp; Outro</div>
        <label class="flex items-center justify-between cursor-pointer">
          <span class="text-zinc-300">Show Persistent Logo</span>
          <input
            type="checkbox"
            class="accent-amber-400"
            checked={(prof.hud?.logo.mode ?? prof.logo?.mode ?? "none") !== "none"}
            onchange={(e) => {
              const checked = (e.currentTarget as HTMLInputElement).checked;
              editor.mutateActiveProfile((p) => {
                const prevMode = p.hud?.logo.mode ?? p.logo?.mode;
                const nextMode = checked
                  ? prevMode && prevMode !== "none"
                    ? prevMode
                    : p.hud?.logo.file || p.logo?.file
                      ? "custom-image"
                      : "builtin-montasiron"
                  : "none";
                if (p.hud) p.hud.logo.mode = nextMode;
                p.logo = { ...(p.logo || {}), mode: nextMode };
                p.cinematic = { ...(p.cinematic || {}), showTopLogo: checked };
              });
            }}
          />
        </label>

        <label class="flex items-center justify-between cursor-pointer">
          <span class="text-zinc-300">Show Progress Bar</span>
          <input
            type="checkbox"
            class="accent-amber-400"
            checked={Boolean(prof.hud?.progressBar.enabled)}
            onchange={(e) => {
              const checked = (e.currentTarget as HTMLInputElement).checked;
              editor.mutateActiveProfile((p) => {
                if (p.hud) p.hud.progressBar.enabled = checked;
                p.board = { ...(p.board || {}), showProgressBar: checked };
              });
            }}
          />
        </label>

        <label class="space-y-1 block">
          <div class="flex justify-between text-[11px] text-zinc-400">
            <span>Scrim Dim Opacity</span>
            <span class="mono-num">{Math.round((prof.framing?.scrimOpacity ?? prof.cinematic?.scrimDimOpacity ?? 0.38) * 100)}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="0.85"
            step="0.01"
            value={prof.framing?.scrimOpacity ?? prof.cinematic?.scrimDimOpacity ?? 0.38}
            oninput={(e) => {
              const v = Number((e.currentTarget as HTMLInputElement).value);
              editor.mutateActiveProfile((p) => {
                if (p.framing) p.framing.scrimOpacity = v;
                p.cinematic = { ...(p.cinematic || {}), scrimDimOpacity: v };
              });
            }}
            class="w-full"
          />
        </label>

        <NumberInput
          label="Outro Blur"
          unit="px"
          min={0}
          max={24}
          step={0.5}
          precision={1}
          value={prof.outro?.blurPx ?? prof.cinematic?.outroBlurPx ?? 4}
          onchange={(v) => {
            editor.mutateActiveProfile((p) => {
              if (p.outro) p.outro.blurPx = v;
              p.cinematic = { ...(p.cinematic || {}), outroBlurPx: v };
            });
          }}
        />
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

          <div class="flex items-center gap-1.5">
            <Select
              size="xs"
              value={editor.storyboard.settings.bgmFile || ""}
              options={bgmOptions}
              class="flex-1 min-w-0"
              onchange={(v) => editor.updateSettings({ bgmFile: v })}
            />
            <button
              type="button"
              disabled={!activeBgmPreviewPath}
              class="p-1.5 rounded-md border transition cursor-pointer disabled:opacity-35 shrink-0 {bgmPreviewPlaying
                ? 'bg-amber-400 text-zinc-950 border-amber-300'
                : 'bg-white/6 hover:bg-amber-400/20 border-white/10 text-zinc-300 hover:text-amber-300'}"
              onclick={() =>
                editor.toggleAudioPreview(
                  activeBgmPreviewPath,
                  Math.max(0.3, editor.storyboard?.settings.bgmVolume ?? 0.35)
                )}
              title={bgmPreviewPlaying ? "Stop BGM preview" : "Preview selected BGM track"}
            >
              {#if bgmPreviewPlaying}
                <Square class="w-3.5 h-3.5 fill-current" />
              {:else}
                <Play class="w-3.5 h-3.5 fill-current" />
              {/if}
            </button>
            <button
              type="button"
              class="p-1.5 rounded-md bg-white/6 hover:bg-amber-400/20 border border-white/10 text-zinc-300 hover:text-amber-300 transition cursor-pointer shrink-0"
              onclick={() => pickWorkspaceAssets("music")}
              title="Import BGM track into _assets/music/"
            >
              <Plus class="w-3.5 h-3.5" />
            </button>
          </div>

          <label class="space-y-1 block">
            <div class="flex justify-between text-[11px] text-zinc-400">
              <span>Default BGM Volume</span>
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

          <label class="space-y-1 block">
            <div class="flex justify-between text-[11px] text-zinc-400">
              <span>Scene Volume Fade</span>
              <span class="mono-num">{(editor.storyboard.settings.bgmFadeSec ?? 0.3).toFixed(2)}s</span>
            </div>
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.05"
              value={editor.storyboard.settings.bgmFadeSec ?? 0.3}
              oninput={(e) =>
                editor.updateSettings({ bgmFadeSec: Number((e.currentTarget as HTMLInputElement).value) })}
              class="w-full accent-purple-400"
              title="Smooth ramp duration when BGM volume changes or mutes between scenes (0s = hard cut)"
            />
          </label>

          {#if editor.bgmOverrideStats.total > 0}
            <div class="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-purple-950/35 border border-purple-500/25 text-[10px]">
              <span class="text-purple-200 truncate">
                {editor.bgmOverrideStats.total} scene{editor.bgmOverrideStats.total === 1 ? "" : "s"} customized
                {#if editor.bgmOverrideStats.muted > 0 && editor.bgmOverrideStats.customVolume > 0}
                  ({editor.bgmOverrideStats.muted} muted, {editor.bgmOverrideStats.customVolume} vol)
                {:else if editor.bgmOverrideStats.muted > 0}
                  ({editor.bgmOverrideStats.muted} muted)
                {:else}
                  ({editor.bgmOverrideStats.customVolume} custom vol)
                {/if}
              </span>
              <button
                type="button"
                class="px-1.5 py-0.5 rounded bg-white/8 hover:bg-purple-500/25 text-purple-200 cursor-pointer shrink-0 flex items-center gap-0.5"
                onclick={() => editor.resetAllSceneBgm()}
                title="Reset all scenes to Default BGM Volume"
              >
                <RotateCcw class="w-2.5 h-2.5" />
                <span>Reset</span>
              </button>
            </div>
          {/if}

          <div class="flex items-center justify-between gap-2">
            <label class="flex items-center gap-2 cursor-pointer flex-1">
              <input
                type="checkbox"
                class="accent-amber-400"
                checked={editor.storyboard.settings.enableSfx}
                onchange={(e) =>
                  editor.updateSettings({ enableSfx: (e.currentTarget as HTMLInputElement).checked })}
              />
              <span class="text-zinc-300">
                Transition SFX <span class="text-zinc-500 mono-num text-[10px]">({editor.workspace?.sfx.length ?? 0})</span>
              </span>
            </label>
            <button
              type="button"
              class="px-1.5 py-0.5 rounded bg-white/6 hover:bg-amber-400/20 border border-white/10 text-[10px] text-zinc-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer transition shrink-0"
              onclick={() => pickWorkspaceAssets("sfx")}
              title="Import SFX audio into _assets/sfx/"
            >
              <Plus class="w-3 h-3" />
              <span>Import</span>
            </button>
          </div>

          {#if editor.storyboard.settings.enableSfx}
            <label class="space-y-1 block">
              <div class="flex justify-between text-[11px] text-zinc-400">
                <span>SFX Volume</span>
                <span class="mono-num">{Math.round((editor.storyboard.settings.sfxVolume ?? 0.35) * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.02"
                value={editor.storyboard.settings.sfxVolume ?? 0.35}
                oninput={(e) =>
                  editor.updateSettings({ sfxVolume: Number((e.currentTarget as HTMLInputElement).value) })}
                class="w-full accent-amber-400"
              />
            </label>
            {#if (editor.workspace?.sfx.length ?? 0) > 0}
              <div class="space-y-1.5 pt-1">
                <span class="text-[10px] text-zinc-400 block">Apply SFX to All Scenes</span>
                <div class="flex items-center gap-1.5">
                  <Select
                    size="xs"
                    value={bulkSfxChoice}
                    options={sfxBulkOptions}
                    class="flex-1 min-w-0"
                    onchange={(v) => {
                      bulkSfxChoice = v;
                      if (v && v !== "none") editor.previewSfx(v);
                    }}
                  />
                  <button
                    type="button"
                    class="p-1.5 rounded bg-white/6 hover:bg-amber-400/20 text-zinc-300 hover:text-amber-300 border border-white/10 transition cursor-pointer disabled:opacity-35 shrink-0"
                    disabled={!editor.resolveSfxPath(bulkSfxChoice)}
                    onclick={() => editor.previewSfx(bulkSfxChoice)}
                    title="Preview selected SFX"
                  >
                    <Play class="w-3 h-3 fill-current" />
                  </button>
                </div>
                <button
                  type="button"
                  class="w-full py-1 rounded bg-white/5 hover:bg-amber-500/15 hover:text-amber-200 border border-white/10 text-[11px] text-zinc-300 cursor-pointer transition"
                  onclick={() => editor.applySfxToAll(bulkSfxChoice)}
                  title="Apply the selected transition SFX to every scene in this episode"
                >
                  Apply to All Scenes
                </button>
              </div>
            {:else}
              <p class="text-[10px] text-amber-300/80">
                Click <strong class="text-amber-200">+ Import</strong> above to add transition sound effects.
              </p>
            {/if}
          {/if}
        </section>
      {/if}

      <!-- Workspace Shared Asset Folders -->
      <section class="space-y-2 pt-2 border-t border-white/8">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Workspace Asset Library</div>
        <div class="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            class="px-2 py-1.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-zinc-300 flex items-center justify-center gap-1.5 cursor-pointer transition"
            onclick={() => editor.openWorkspaceSubfolder("_assets")}
            title="Open _assets folder (music, sfx, textures) in file manager"
          >
            <FolderOpen class="w-3.5 h-3.5 text-amber-400" />
            <span>Open _assets</span>
          </button>
          <button
            type="button"
            class="px-2 py-1.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-zinc-300 flex items-center justify-center gap-1.5 cursor-pointer transition"
            onclick={() => editor.refreshWorkspace()}
            title="Re-scan BGM, SFX, textures, and fonts from disk"
          >
            <RefreshCw class="w-3.5 h-3.5 text-sky-400" />
            <span>Refresh</span>
          </button>
        </div>
      </section>
    </div>

  <!-- Tab 5: Project Exported Videos & Thumbnails -->
  {:else if editor.activeLeftTab === "exports"}
    <div class="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
      <div class="p-2.5 border-b border-white/8 bg-[#12141c] space-y-2 shrink-0">
        <div class="flex items-center justify-between gap-1.5">
          <div class="flex items-center bg-[#171a23] border border-white/10 rounded-md p-0.5 text-[10px] flex-1">
            {#each ([
              { id: "all", label: "All" },
              { id: "video", label: "Videos" },
              { id: "image", label: "Images" }
            ] as const) as f}
              <button
                type="button"
                class="flex-1 py-1 rounded transition cursor-pointer {exportsKindFilter === f.id
                  ? 'bg-white/12 text-amber-300 font-medium'
                  : 'text-zinc-400 hover:text-zinc-200'}"
                onclick={() => (exportsKindFilter = f.id)}
              >
                {f.label}
              </button>
            {/each}
          </div>

          <button
            type="button"
            class="p-1.5 rounded-md bg-white/6 hover:bg-white/12 border border-white/10 text-zinc-300 hover:text-amber-300 cursor-pointer shrink-0"
            onclick={() => {
              if (editor.episode) {
                void api
                  .openFolder(joinPath(editor.episode.episodeDir, "07_exports"))
                  .catch((e) => (editor.errorMessage = String(e)));
              }
            }}
            title="Open 07_exports folder in file manager"
          >
            <FolderOpen class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            class="p-1.5 rounded-md bg-white/6 hover:bg-white/12 border border-white/10 text-zinc-300 hover:text-white cursor-pointer shrink-0"
            onclick={() => editor.refreshEpisodeExports()}
            title="Refresh exports list"
          >
            <RefreshCw class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto p-2 space-y-1">
        {#if visibleExports.length === 0}
          <div class="h-40 border border-dashed border-white/14 rounded-xl flex flex-col items-center justify-center text-center p-4 text-zinc-500 gap-2">
            <Film class="w-5 h-5 text-zinc-600" />
            <p class="text-xs text-zinc-400">No exported files yet</p>
            <button
              type="button"
              class="px-3 py-1 rounded-md bg-amber-400/18 hover:bg-amber-400/28 border border-amber-400/35 text-amber-200 text-[11px] font-medium cursor-pointer"
              onclick={() => (editor.exportModalOpen = true)}
            >
              Export MP4
            </button>
          </div>
        {:else}
          {#each visibleExports as file, idx (file.path)}
            {@const isVid = file.kind === "video"}
            <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
            <div
              class="group rounded-lg bg-[#151822] hover:bg-[#1a1e2a] border border-white/8 hover:border-amber-400/50 p-1.5 flex items-center gap-2 cursor-pointer transition"
              onclick={() =>
                editor.episode &&
                editor.openExportPreview(
                  editor.episode.episodeId,
                  editor.storyboard?.meta?.seriesTitle || editor.storyboard?.slug || editor.episode.episodeId,
                  visibleExports,
                  idx
                )}
            >
              <!-- Compact Mini Thumbnail -->
              <div class="w-14 h-9 rounded bg-[#08090d] relative overflow-hidden border border-white/10 shrink-0">
                <img
                  src={exportThumbUrl(file)}
                  alt={file.name}
                  loading="lazy"
                  class="w-full h-full object-cover"
                />
                <div class="absolute inset-0 bg-black/25 group-hover:bg-black/45 flex items-center justify-center transition">
                  <div class="w-5 h-5 rounded-full bg-amber-400/90 text-zinc-950 flex items-center justify-center opacity-80 group-hover:opacity-100">
                    {#if isVid}
                      <Play class="w-2.5 h-2.5 fill-current ml-0.5" />
                    {:else}
                      <ImageIcon class="w-2.5 h-2.5" />
                    {/if}
                  </div>
                </div>
                <span class="absolute bottom-0.5 left-0.5 px-1 rounded bg-black/80 text-[8px] font-semibold mono-num {isVid ? 'text-sky-300' : 'text-emerald-300'}">
                  {isVid ? "MP4" : "PNG"}
                </span>
              </div>

              <!-- Filename + Metadata -->
              <div class="flex-1 min-w-0">
                <div class="text-[11px] font-medium text-zinc-100 truncate mono-num" title={file.path}>
                  {file.name}
                </div>
                <div class="flex items-center gap-1.5 text-[9.5px] text-zinc-500 mono-num mt-0.5">
                  <span>{formatBytes(file.sizeBytes)}</span>
                  <span class="text-zinc-700">·</span>
                  <span class="truncate">{formatExportDate(file.modifiedMs)}</span>
                </div>
                {#if file.isExternal}
                  <div
                    class="inline-flex items-center gap-1 mt-0.5 px-1.5 py-px rounded bg-amber-500/12 border border-amber-400/25 text-[9px] text-amber-300/90 max-w-full"
                    title={`Saved outside project folder:\n${file.path}`}
                  >
                    <FolderOpen class="w-2.5 h-2.5 shrink-0" />
                    <span class="truncate">{parentFolderName(file.path)}</span>
                  </div>
                {/if}
              </div>

              <!-- Compact Hover Actions -->
              <div class="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
                <button
                  type="button"
                  class="p-1 rounded hover:bg-white/12 text-zinc-400 hover:text-amber-300 cursor-pointer"
                  title="Reveal in folder"
                  onclick={(e) => {
                    e.stopPropagation();
                    void api.openFolder(file.path).catch((err) => (editor.errorMessage = String(err)));
                  }}
                >
                  <FolderOpen class="w-3 h-3" />
                </button>
                <button
                  type="button"
                  class="p-1 rounded hover:bg-white/12 text-zinc-400 hover:text-white cursor-pointer"
                  title="Open in system player"
                  onclick={(e) => {
                    e.stopPropagation();
                    void api.openFileInOs(file.path).catch((err) => (editor.errorMessage = String(err)));
                  }}
                >
                  <ExternalLink class="w-3 h-3" />
                </button>
                <button
                  type="button"
                  class="p-1 rounded hover:bg-rose-500/25 text-zinc-400 hover:text-rose-300 cursor-pointer"
                  title="Delete export"
                  onclick={(e) => {
                    e.stopPropagation();
                    void deleteEpisodeExport(file);
                  }}
                >
                  <Trash2 class="w-3 h-3" />
                </button>
              </div>
            </div>
          {/each}
        {/if}
      </div>
    </div>
  {/if}
</aside>
