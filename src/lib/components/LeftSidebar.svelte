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
    Frame,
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
  import { DEFAULT_OUTRO_SOCIALS_CONFIG } from "../profileModel";
  import { resolvePersistentTitleConfig } from "../renderer/canvasRenderer";
  import { isVideoFilename } from "../renderer/mediaCache";
  import {
    SOCIAL_ANIMATION_OPTIONS,
    SOCIAL_LAYOUT_OPTIONS,
    SOCIAL_PLATFORMS,
    SOCIAL_STYLE_OPTIONS
  } from "../renderer/socialIcons";
  import { resolveThumbnailConfig } from "../renderer/thumbnailRenderer";
  import { formatTimecodeMs } from "../srt";
  import type {
    AssetFile,
    CaptionAnimationMode,
    CaptionHighlightMode,
    OutroSocialConfig,
    PersistentTitlePosition,
    SocialIconAnimation,
    SocialIconLayout,
    SocialIconStyle,
    SocialPlatformId,
    ThumbnailAlign,
    ThumbnailBgMode,
    ThumbnailCardAspect,
    ThumbnailCardFrameStyle,
    ThumbnailElementAnchor,
    ThumbnailGradientType,
    ThumbnailHighlightStyle,
    ThumbnailLayout,
    ThumbnailPositionY,
    ThumbnailScrimStyle
  } from "../types";
  import FontPicker from "./ui/FontPicker.svelte";
  import NumberInput from "./ui/NumberInput.svelte";
  import PanelSection from "./ui/PanelSection.svelte";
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
    { value: "poster-card", label: "Crimson Poster Card (Sample)" },
    { value: "youtube-impact", label: "YouTube Impact Bold" },
    { value: "breaking-banner", label: "Breaking News Banner" },
    { value: "split-card", label: "Editorial Split Card" },
    { value: "minimal-top", label: "Minimalist Top Header" },
    { value: "editorial-box", label: "Editorial Framed Card" },
    { value: "magazine-bottom", label: "Magazine Accent Rail" },
    { value: "evidence-dossier", label: "Evidence Paper Strip" }
  ];

  const CARD_FRAME_OPTIONS: SelectOption[] = [
    { value: "torn-paper", label: "Torn Paper (4-Sided)" },
    { value: "polaroid", label: "Classic Polaroid" },
    { value: "clean-rounded", label: "Clean Framed Card" },
    { value: "none", label: "Borderless Rounded" }
  ];

  const CARD_ASPECT_OPTIONS: SelectOption[] = [
    { value: "16:10", label: "16:10 (Poster Sample)" },
    { value: "4:3", label: "4:3 (Classic Photo)" },
    { value: "16:9", label: "16:9 (Widescreen)" },
    { value: "1:1", label: "1:1 (Square)" }
  ];

  const PERSISTENT_TITLE_POS_OPTIONS: SelectOption[] = [
    { value: "below-logo", label: "Below Top Logo" },
    { value: "top-center", label: "Top Center" },
    { value: "bottom-center", label: "Bottom Center" },
    { value: "top-left", label: "Top Left" },
    { value: "top-right", label: "Top Right" }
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

  let resolvedPersistentTitle = $derived.by(() => {
    if (!editor.storyboard) return null;
    return resolvePersistentTitleConfig(editor.storyboard, editor.activeProfile);
  });

  let cardMediaOptions = $derived<SelectOption[]>([
    { value: "", label: "Auto (First Scene Media)" },
    ...(editor.episode?.visualFiles ?? [])
      .filter((f) => !f.name.toLowerCase().endsWith(".svg"))
      .map((f) => ({ value: f.name, label: f.name }))
  ]);

  function mutateOutroSocials(fn: (s: OutroSocialConfig) => void) {
    editor.mutateActiveProfile((p) => {
      if (!p.outro) return;
      if (!p.outro.socials) {
        p.outro.socials = {
          ...DEFAULT_OUTRO_SOCIALS_CONFIG,
          items: DEFAULT_OUTRO_SOCIALS_CONFIG.items.map((it) => ({ ...it }))
        };
      }
      fn(p.outro.socials);
    });
  }

  function toggleOutroSocialPlatform(platform: SocialPlatformId) {
    mutateOutroSocials((s) => {
      const idx = s.items.findIndex((it) => it.platform === platform);
      if (idx >= 0) {
        s.items = s.items.filter((it) => it.platform !== platform);
      } else {
        s.items = [...s.items, { platform }];
      }
    });
  }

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

<aside class="w-[304px] shrink-0 bg-[#141415] border-r border-[#ededed]/[0.08] flex flex-col h-full overflow-hidden select-none">
  <!-- Tabs -->
  <div class="grid grid-cols-5 bg-[#0f0f10] border-b border-[#ededed]/[0.08] text-[11px] font-medium shrink-0">
    <button
      class="h-12 flex flex-col items-center justify-center gap-1 border-b-2 transition-colors duration-150 cursor-pointer {editor.activeLeftTab === 'media'
        ? 'border-[#f0be2e] text-[#ededed] bg-[#141415]'
        : 'border-transparent text-[#85858b] hover:text-[#ededed]'}"
      onclick={() => switchLeftTab("media")}
      title="Project media files"
    >
      <ImageIcon class="w-3.5 h-3.5 shrink-0 {editor.activeLeftTab === 'media' ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
      <span>Media</span>
    </button>
    <button
      class="h-12 flex flex-col items-center justify-center gap-1 border-b-2 transition-colors duration-150 cursor-pointer {editor.activeLeftTab === 'captions'
        ? 'border-[#f0be2e] text-[#ededed] bg-[#141415]'
        : 'border-transparent text-[#85858b] hover:text-[#ededed]'}"
      onclick={() => switchLeftTab("captions")}
      title="SRT subtitles & caption beats"
    >
      <FileText class="w-3.5 h-3.5 shrink-0 {editor.activeLeftTab === 'captions' ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
      <span>SRT</span>
    </button>
    <button
      class="h-12 flex flex-col items-center justify-center gap-1 border-b-2 transition-colors duration-150 cursor-pointer {editor.activeLeftTab === 'thumbnail'
        ? 'border-[#f0be2e] text-[#ededed] bg-[#141415]'
        : 'border-transparent text-[#85858b] hover:text-[#ededed]'}"
      onclick={() => switchLeftTab("thumbnail")}
      title="Thumbnail & Cover frame 0"
    >
      <Frame class="w-3.5 h-3.5 shrink-0 {editor.activeLeftTab === 'thumbnail' ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
      <span>Cover</span>
    </button>
    <button
      class="h-12 flex flex-col items-center justify-center gap-1 border-b-2 transition-colors duration-150 cursor-pointer {editor.activeLeftTab === 'brand'
        ? 'border-[#f0be2e] text-[#ededed] bg-[#141415]'
        : 'border-transparent text-[#85858b] hover:text-[#ededed]'}"
      onclick={() => switchLeftTab("brand")}
      title="Brand template & audio settings"
    >
      <Palette class="w-3.5 h-3.5 shrink-0 {editor.activeLeftTab === 'brand' ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
      <span>Brand</span>
    </button>
    <button
      class="h-12 flex flex-col items-center justify-center gap-1 border-b-2 transition-colors duration-150 cursor-pointer relative {editor.activeLeftTab === 'exports'
        ? 'border-[#f0be2e] text-[#ededed] bg-[#141415]'
        : 'border-transparent text-[#85858b] hover:text-[#ededed]'}"
      onclick={() => switchLeftTab("exports")}
      title="Exported files for this project"
    >
      <Film class="w-3.5 h-3.5 shrink-0 {editor.activeLeftTab === 'exports' ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
      <span>Exports</span>
      {#if (editor.episode?.exportFiles.length ?? 0) > 0}
        <span class="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded bg-[#232325] border border-[#ededed]/[0.12] text-[10px] text-[#ededed] mono-num flex items-center justify-center">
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
      <!-- Collapsible Sources Block -->
      <div class="shrink-0 border-b border-[#ededed]/[0.08]">
        <PanelSection
          title="Sources"
          open={true}
          meta={editor.episode?.activeAudioPath ? "VO ready" : ""}
        >
          <div class="grid grid-cols-2 gap-2">
            <button
              class="h-8 px-2.5 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[#ededed] text-xs flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
              onclick={pickAudio}
            >
              <FileAudio class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
              <span>Import audio</span>
            </button>
            <button
              class="h-8 px-2.5 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[#ededed] text-xs flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
              onclick={pickSrt}
            >
              <FileText class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
              <span>Import SRT</span>
            </button>
          </div>

          {#if editor.episode?.activeAudioPath}
            <div class="flex items-center justify-between gap-2 text-xs bg-[#0f0f10] rounded-md px-2.5 py-1.5 border border-[#ededed]/[0.08]">
              <span class="truncate text-[#a1a1a6] mono-num text-[11px]" title={editor.episode.activeAudioPath}>
                {pathBasename(editor.episode.activeAudioPath)}
              </span>
              <button
                class="h-6 px-2 rounded bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.1] text-[#ededed] text-[11px] mono-num flex items-center gap-1 shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-40"
                disabled={mastering}
                onclick={runMasterAudio}
                title="Normalize voiceover to -15 LUFS / -1.5 dBTP via FFmpeg"
              >
                <Wand2 class="w-3 h-3 text-[#f0be2e]" strokeWidth={1.6} />
                <span>{mastering ? "..." : "-15 LUFS"}</span>
              </button>
            </div>

            <button
              class="w-full h-8 px-2.5 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[#a1a1a6] hover:text-[#ededed] text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors duration-150"
              disabled={editor.fillingRandomVideos}
              onclick={() => editor.pickAndFillRandomVideos()}
              title="Pick a folder of videos to fill the timeline alongside audio"
            >
              <Shuffle class="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.6} />
              <span>{editor.fillingRandomVideos ? "Filling timeline" : "Auto-fill from folder"}</span>
            </button>
          {/if}
        </PanelSection>
      </div>

      <!-- Media Bin Header & Search Controls -->
      <div class="px-4 py-3 border-b border-[#ededed]/[0.08] bg-[#141415] space-y-2 shrink-0">
        <div class="flex items-center justify-between gap-2">
          <button
            class="h-8 px-3 rounded-md bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.1] text-[#ededed] text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
            onclick={pickVisuals}
          >
            <Upload class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
            <span>Add media</span>
          </button>

          <label class="flex items-center gap-1.5 text-[11px] text-[#85858b] hover:text-[#a1a1a6] cursor-pointer">
            <input type="checkbox" class="accent-[#f0be2e]" bind:checked={hideSvgPlaceholders} />
            <span>Hide SVGs</span>
          </label>
        </div>

        <div class="relative">
          <Search class="w-3.5 h-3.5 text-[#85858b] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.6} />
          <input
            type="text"
            placeholder="Search media"
            class="w-full h-7 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md pl-8 pr-6 text-xs text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[#f0be2e]/60 transition-colors duration-150"
            bind:value={mediaSearch}
          />
          {#if mediaSearch}
            <button
              type="button"
              class="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#85858b] hover:text-[#ededed] cursor-pointer p-0.5"
              onclick={() => (mediaSearch = "")}
              title="Clear search"
            >
              <X class="w-3 h-3" strokeWidth={1.6} />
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
            class="w-7 h-7 flex items-center justify-center rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.1] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer shrink-0"
            onclick={toggleMediaSortDir}
            title={mediaSortDir === "asc" ? "Ascending" : "Descending"}
          >
            {#if mediaSortDir === "asc"}
              <ArrowUpNarrowWide class="w-3.5 h-3.5" strokeWidth={1.6} />
            {:else}
              <ArrowDownWideNarrow class="w-3.5 h-3.5" strokeWidth={1.6} />
            {/if}
          </button>

          <div class="h-7 flex items-center bg-[#19191b] border border-[#ededed]/[0.1] rounded-md p-0.5 shrink-0">
            <button
              type="button"
              class="w-6 h-6 flex items-center justify-center rounded transition-colors duration-150 cursor-pointer {mediaViewMode === 'grid'
                ? 'bg-[#232325] text-[#ededed]'
                : 'text-[#85858b] hover:text-[#ededed]'}"
              onclick={() => setMediaViewMode("grid")}
              title="Grid view"
            >
              <LayoutGrid class="w-3 h-3" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              class="w-6 h-6 flex items-center justify-center rounded transition-colors duration-150 cursor-pointer {mediaViewMode === 'list'
                ? 'bg-[#232325] text-[#ededed]'
                : 'text-[#85858b] hover:text-[#ededed]'}"
              onclick={() => setMediaViewMode("list")}
              title="List view"
            >
              <List class="w-3 h-3" strokeWidth={1.6} />
            </button>
          </div>
        </div>
      </div>

      <!-- Visual Assets Grid / List -->
      <div class="flex-1 overflow-y-auto p-3">
        {#if baseVisuals.length === 0}
          <div class="h-44 border border-dashed border-[#ededed]/[0.12] rounded-xl flex flex-col items-center justify-center text-center p-4 text-[#85858b] text-xs gap-2">
            <FolderPlus class="w-5 h-5 text-[#85858b]" strokeWidth={1.5} />
            <p>Drop photos, videos, audio, or SRT files here</p>
          </div>
        {:else if visibleVisuals.length === 0}
          <div class="h-36 border border-dashed border-[#ededed]/[0.12] rounded-xl flex flex-col items-center justify-center text-center p-4 text-[#85858b] text-xs gap-2">
            <Search class="w-5 h-5 text-[#85858b]" strokeWidth={1.5} />
            <p>No media matching "{mediaSearch}"</p>
            <button
              type="button"
              class="h-7 px-2.5 rounded-md bg-[#232325] hover:bg-[#2b2b2e] text-[#ededed] text-xs cursor-pointer transition-colors duration-150"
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
                class="group relative rounded-lg overflow-hidden bg-[#19191b] border transition-colors duration-150 cursor-pointer {assignedToSelected
                  ? 'border-[#f0be2e]'
                  : 'border-[#ededed]/[0.08] hover:border-[#ededed]/[0.22]'}"
                title={`${file.name} — Click to assign to selected scene or drag onto timeline`}
              >
                <div class="aspect-video bg-[#0f0f10] flex items-center justify-center overflow-hidden relative">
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
                    <span class="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#0f0f10]/85 text-[10px] text-[#ededed] flex items-center gap-1 mono-num">
                      <Film class="w-2.5 h-2.5 text-[#a1a1a6]" strokeWidth={1.6} />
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
                      class="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-[#0f0f10]/85 text-[10px] mono-num text-[#4cc38a] border border-[#ededed]/[0.08]"
                      title={`Used in ${usedCount} scene${usedCount === 1 ? "" : "s"}`}
                    >
                      ×{usedCount}
                    </span>
                  {/if}
                </div>
                <div class="px-2 py-1.5 text-[11px] text-[#a1a1a6] group-hover:text-[#ededed] truncate bg-[#19191b] transition-colors duration-150">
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
                class="group flex items-center gap-2 p-1.5 rounded-lg border transition-colors duration-150 cursor-pointer {assignedToSelected
                  ? 'border-[#f0be2e] bg-[#232325]'
                  : 'border-[#ededed]/[0.08] bg-[#19191b] hover:bg-[#232325] hover:border-[#ededed]/[0.16]'}"
                title={`${file.name} — Click to assign to selected scene or drag onto timeline`}
              >
                <div class="w-12 h-8 rounded bg-[#0f0f10] overflow-hidden relative shrink-0 border border-[#ededed]/[0.08]">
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
                  <div class="text-xs font-medium text-[#ededed] truncate leading-tight">
                    {file.name}
                  </div>
                  <div class="mt-0.5 flex items-center gap-1.5 text-[11px] mono-num text-[#85858b]">
                    {#if isVid}
                      <span class="flex items-center gap-0.5">
                        <Film class="w-3 h-3" strokeWidth={1.6} />
                        {probe?.duration ? `${probe.duration.toFixed(1)}s` : "VID"}
                      </span>
                    {:else}
                      <span>{fileExtLabel(file.name)}</span>
                    {/if}
                    <span>·</span>
                    <span>{formatBytes(file.sizeBytes)}</span>
                  </div>
                </div>

                {#if usedCount > 0}
                  <span
                    class="px-1.5 py-0.5 rounded bg-[#141415] border border-[#ededed]/[0.08] text-[11px] mono-num text-[#4cc38a] shrink-0"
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
      <div class="p-3 border-b border-[#ededed]/[0.08] space-y-2 shrink-0">
        {#if editor.storyboard && !editor.storyboard.settings.enableCaptions}
          <div class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#19191b] border border-[#f0be2e]/35 text-xs text-[#ededed]">
            <span class="flex items-center gap-1.5 min-w-0">
              <EyeOff class="w-3.5 h-3.5 text-[#f0be2e] shrink-0" strokeWidth={1.6} />
              <span class="truncate">Captions are hidden</span>
            </span>
            <button
              type="button"
              class="h-6 px-2 rounded bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-semibold text-[11px] cursor-pointer shrink-0 transition-colors duration-150"
              onclick={() => editor.updateSettings({ enableCaptions: true })}
            >
              Show
            </button>
          </div>
        {/if}
        <div class="flex items-center gap-1.5">
          <input
            type="text"
            placeholder="Search captions"
            class="flex-1 min-w-0 h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[#f0be2e]/60 rtl-input"
            bind:value={captionSearch}
          />
          {#if editor.storyboard}
            <button
              type="button"
              class="w-8 h-8 flex items-center justify-center rounded-md border transition-colors duration-150 cursor-pointer shrink-0 {editor.storyboard.settings.enableCaptions
                ? 'bg-[#19191b] border-[#ededed]/[0.1] text-[#ededed] hover:bg-[#232325]'
                : 'bg-[#19191b] border-[#f0be2e]/40 text-[#f0be2e]'}"
              onclick={() =>
                editor.storyboard &&
                editor.updateSettings({ enableCaptions: !editor.storyboard.settings.enableCaptions })}
              title={editor.storyboard.settings.enableCaptions ? "Hide captions" : "Show captions"}
            >
              {#if editor.storyboard.settings.enableCaptions}
                <Eye class="w-3.5 h-3.5" strokeWidth={1.6} />
              {:else}
                <EyeOff class="w-3.5 h-3.5" strokeWidth={1.6} />
              {/if}
            </button>
          {/if}
        </div>
        {#if editor.storyboard}
          {@const keepOriginalSrt = Boolean(editor.storyboard.settings.preserveSrtSplitting)}
          {@const maxWords = editor.activeProfile.captions?.maxWordsPerBeat ?? 5}
          <label
            class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-[#19191b] border border-[#ededed]/[0.08] text-xs text-[#a1a1a6] cursor-pointer hover:border-[#ededed]/[0.14] transition-colors duration-150"
            title="Keep original SRT cue boundaries and timestamps without re-splitting"
          >
            <span class="flex items-center gap-2 min-w-0">
              <input
                type="checkbox"
                class="accent-[#f0be2e] shrink-0"
                checked={keepOriginalSrt}
                onchange={(e) => editor.setPreserveSrtSplitting(e.currentTarget.checked)}
              />
              <span class="truncate text-[#ededed]">Keep original SRT cues</span>
            </span>
            <span class="text-[11px] mono-num shrink-0 {keepOriginalSrt ? 'text-[#f0be2e]' : 'text-[#85858b]'}">
              {keepOriginalSrt ? "1:1" : `≤${maxWords}w`}
            </span>
          </label>
        {/if}

        <div class="flex items-center gap-1.5">
          <button
            class="flex-1 h-7 px-2 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#ededed] flex items-center justify-center gap-1 transition-colors duration-150 cursor-pointer"
            onclick={() => editor.addCaptionAt(editor.currentTime)}
          >
            <Plus class="w-3 h-3 text-[#a1a1a6]" strokeWidth={1.6} />
            <span>Add beat</span>
          </button>
          {#if (editor.storyboard?.captions.length ?? 0) >= 2}
            <button
              class="h-7 px-2 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#a1a1a6] hover:text-[#ededed] flex items-center justify-center cursor-pointer transition-colors duration-150"
              onclick={() => editor.closeCaptionGaps()}
              title="Close silence gaps between caption beats"
            >
              <span>Close gaps</span>
            </button>
          {/if}
          {#if editor.episode?.activeSrtText}
            <button
              class="h-7 px-2 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#a1a1a6] hover:text-[#ededed] flex items-center justify-center gap-1 transition-colors duration-150 cursor-pointer"
              onclick={() =>
                editor.episode?.activeSrtText &&
                editor.rebootstrapFromSrt(
                  editor.episode.activeSrtText,
                  editor.episode.activeSrtName ?? undefined,
                  true
                )}
              title="Re-parse SRT into captions and unlocked scenes"
            >
              <RefreshCw class="w-3 h-3" strokeWidth={1.6} />
              <span>Re-sync</span>
            </button>
          {/if}
        </div>
      </div>

      <div class="flex-1 overflow-y-auto divide-y divide-[#ededed]/[0.06]">
        {#each filteredCaptions as cap (cap.id)}
          {@const isSelected = editor.selectedCaptionId === cap.id}
          {@const isActive = editor.currentTime >= cap.start && editor.currentTime < cap.end}
          <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
          <div
            class="px-4 py-2.5 cursor-pointer transition-colors duration-150 {isSelected
              ? 'bg-[#232325] border-l-2 border-[#f0be2e]'
              : isActive
              ? 'bg-[#19191b] border-l-2 border-[#4cc38a]'
              : 'hover:bg-[#19191b] border-l-2 border-transparent'}"
            onclick={() => {
              editor.selectCaption(cap.id);
              editor.seek(cap.start);
            }}
          >
            <div class="flex items-center justify-between text-[11px] mono-num text-[#85858b] mb-1">
              <span>{formatTimecodeMs(cap.start)} → {formatTimecodeMs(cap.end)}</span>
              <span>{(cap.end - cap.start).toFixed(2)}s</span>
            </div>
            <p class="rtl-input text-[13px] text-[#ededed] leading-relaxed text-right">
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
    <div class="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
      <!-- Pinned Cover Header Actions -->
      <div class="p-3 border-b border-[#ededed]/[0.08] space-y-2 shrink-0 bg-[#141415]">
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="flex-1 h-8 px-2.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 border transition-colors duration-150 cursor-pointer {editor.previewingThumbnail
              ? 'bg-[#232325] border-[#f0be2e]/50 text-[#ededed]'
              : 'bg-[#19191b] border-[#ededed]/[0.08] text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed]'}"
            onclick={() => {
              editor.isPlaying = false;
              editor.previewingThumbnail = !editor.previewingThumbnail;
            }}
            title="Show cover live on canvas"
          >
            <Eye class="w-3.5 h-3.5 {editor.previewingThumbnail ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
            <span>{editor.previewingThumbnail ? "Previewing" : "Preview"}</span>
          </button>

          <button
            type="button"
            class="flex-1 h-8 px-2.5 rounded-md bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
            onclick={() => editor.requestThumbnailExport()}
            title="Save full-resolution cover PNG"
          >
            <Download class="w-3.5 h-3.5" strokeWidth={1.8} />
            <span>Export PNG</span>
          </button>

          <button
            type="button"
            class="w-8 h-8 flex items-center justify-center rounded-md border transition-colors duration-150 cursor-pointer shrink-0 {editor.showThumbnailGuides
              ? 'bg-[#232325] border-[#f0be2e]/50 text-[#f0be2e]'
              : 'bg-[#19191b] border-[#ededed]/[0.08] text-[#85858b] hover:bg-[#232325] hover:text-[#ededed]'}"
            onclick={() => (editor.showThumbnailGuides = !editor.showThumbnailGuides)}
            title="Toggle safe-area guides"
          >
            <Ruler class="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>

          <button
            type="button"
            class="w-8 h-8 flex items-center justify-center rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[#85858b] hover:text-[#ededed] transition-colors duration-150 cursor-pointer shrink-0"
            onclick={() => editor.resetThumbnail()}
            title="Reset cover defaults"
          >
            <RotateCcw class="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
        </div>

        <label class="flex items-center justify-between px-2.5 py-2 rounded-md bg-[#19191b] border border-[#ededed]/[0.08] cursor-pointer">
          <span class="text-xs text-[#ededed]">Embed on frame 0 (MP4 cover)</span>
          <input
            type="checkbox"
            class="accent-[#f0be2e]"
            checked={thumb.enabled}
            onchange={(e) => editor.setCoverFrame0((e.currentTarget as HTMLInputElement).checked)}
          />
        </label>

        {#if resolvedPersistentTitle}
          <div class="rounded-md bg-[#19191b] border border-[#ededed]/[0.08] px-2.5 py-2 space-y-2">
            <label class="flex items-center justify-between cursor-pointer">
              <span class="text-xs text-[#ededed]">Keep title visible during video</span>
              <input
                type="checkbox"
                class="accent-[#f0be2e]"
                checked={resolvedPersistentTitle.enabled}
                onchange={(e) =>
                  editor.updatePersistentTitle({ enabled: (e.currentTarget as HTMLInputElement).checked })}
              />
            </label>
            {#if resolvedPersistentTitle.enabled && editor.storyboard}
              {@const isPort = editor.storyboard.format === "9x16"}
              <div class="grid grid-cols-2 gap-2 pt-1 border-t border-[#ededed]/[0.06] items-end">
                <NumberInput
                  label="Title size"
                  unit="px"
                  min={16}
                  max={140}
                  step={2}
                  value={Math.round(resolvedPersistentTitle.fontSize)}
                  onchange={(v) =>
                    editor.updatePersistentTitle(
                      isPort ? { fontSize9x16: v } : { fontSize16x9: v },
                      false
                    )}
                />
                <label class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Title color</span>
                  <input
                    type="color"
                    value={resolvedPersistentTitle.color.startsWith("#") ? resolvedPersistentTitle.color : "#FFD639"}
                    oninput={(e) =>
                      editor.updatePersistentTitle(
                        { color: (e.currentTarget as HTMLInputElement).value },
                        false
                      )}
                    class="w-full h-7 rounded bg-[#141415] border border-[#ededed]/[0.12] cursor-pointer"
                  />
                </label>
              </div>
            {/if}
          </div>
        {/if}

        <button
          type="button"
          class="w-full h-8 px-2.5 rounded-md bg-[#232325] hover:bg-[#2b2b2e] border border-[#f0be2e]/35 text-[#f0be2e] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
          onclick={() => editor.applySamplePosterCover()}
          title="Apply the Crimson & Gold Poster Card style from cover-sample.jpg (fully customizable)"
        >
          <Wand2 class="w-3.5 h-3.5" strokeWidth={1.6} />
          <span>Apply Crimson Poster Preset</span>
        </button>
      </div>

      <!-- Scrollable Collapsible Cover Sections -->
      <div class="flex-1 overflow-y-auto">
        <PanelSection title="Content & text" open={true}>
          <label class="space-y-1 block">
            <span class="text-[11px] text-[#a1a1a6]">Cover title</span>
            <textarea
              rows="2"
              placeholder="Enter cover headline"
              class="w-full bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 py-1.5 text-xs text-[#ededed] placeholder:text-[#85858b] rtl-input leading-relaxed outline-none focus:border-[#f0be2e]/60"
              value={thumb.title}
              oninput={(e) =>
                editor.updateThumbnail({ title: (e.currentTarget as HTMLTextAreaElement).value }, false)}
            ></textarea>
          </label>

          {#if titleWords.length > 0}
            <div class="space-y-1.5">
              <span class="text-[11px] text-[#85858b] block">Tap words to highlight</span>
              <div class="flex flex-wrap items-baseline gap-1 justify-end">
                {#each titleWords as word, idx (`${word}-${idx}`)}
                  {@const isHi = highlightedSet.has(word)}
                  <button
                    type="button"
                    class="px-2 py-0.5 rounded text-xs rtl-input border cursor-pointer transition-colors duration-150 {isHi
                      ? 'bg-[#f0be2e] text-[#0f0f10] font-semibold border-[#f0be2e]'
                      : 'bg-[#19191b] text-[#ededed] border-[#ededed]/[0.1] hover:border-[#ededed]/[0.24]'}"
                    onclick={() => toggleThumbHighlightWord(word)}
                  >
                    {word}
                  </button>
                {/each}
              </div>
            </div>
          {/if}

          <label class="space-y-1 block">
            <span class="text-[11px] text-[#a1a1a6]">Subtitle</span>
            <input
              type="text"
              placeholder="Optional secondary line"
              class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] placeholder:text-[#85858b] rtl-input outline-none focus:border-[#f0be2e]/60"
              value={thumb.subtitle}
              oninput={(e) =>
                editor.updateThumbnail({ subtitle: (e.currentTarget as HTMLInputElement).value }, false)}
            />
          </label>

          <label class="space-y-1 block">
            <span class="text-[11px] text-[#a1a1a6]">Top badge</span>
            <input
              type="text"
              placeholder="e.g. الجزء ١ or EP 01"
              class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] placeholder:text-[#85858b] rtl-input outline-none focus:border-[#f0be2e]/60"
              value={thumb.badgeText}
              oninput={(e) =>
                editor.updateThumbnail({ badgeText: (e.currentTarget as HTMLInputElement).value }, false)}
            />
          </label>
        </PanelSection>

        {#if thumb.layout === "poster-card"}
          <PanelSection title="Poster photo card" open={true} meta={thumb.cardFrameStyle}>
            <div class="space-y-1">
              <span class="text-[11px] text-[#a1a1a6] block">Card image / media</span>
              <Select
                size="xs"
                value={thumb.cardImageFile}
                options={cardMediaOptions}
                onchange={(v) => editor.updateThumbnail({ cardImageFile: v })}
              />
            </div>

            <div class="grid grid-cols-2 gap-2">
              <div class="space-y-1">
                <span class="text-[11px] text-[#a1a1a6] block">Frame style</span>
                <Select
                  size="xs"
                  value={thumb.cardFrameStyle}
                  options={CARD_FRAME_OPTIONS}
                  onchange={(v) =>
                    editor.updateThumbnail({ cardFrameStyle: v as ThumbnailCardFrameStyle })}
                />
              </div>
              <div class="space-y-1">
                <span class="text-[11px] text-[#a1a1a6] block">Aspect ratio</span>
                <Select
                  size="xs"
                  value={thumb.cardAspect}
                  options={CARD_ASPECT_OPTIONS}
                  onchange={(v) =>
                    editor.updateThumbnail({ cardAspect: v as ThumbnailCardAspect })}
                />
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <NumberInput
                label="Card width"
                unit="%"
                min={30}
                max={94}
                step={1}
                value={Math.round(thumb.cardWidthPct)}
                onchange={(v) => editor.updateThumbnail({ cardWidthPct: v }, false)}
              />
              <NumberInput
                label="Tilt"
                unit="°"
                min={-12}
                max={12}
                step={0.2}
                precision={1}
                value={thumb.cardTiltDeg}
                onchange={(v) => editor.updateThumbnail({ cardTiltDeg: v }, false)}
              />
              <NumberInput
                label="Card offset Y"
                unit="px"
                min={-320}
                max={320}
                step={5}
                value={Math.round(thumb.cardOffsetY)}
                onchange={(v) => editor.updateThumbnail({ cardOffsetY: v }, false)}
              />
              <NumberInput
                label="Image zoom"
                unit="%"
                min={50}
                max={300}
                step={5}
                value={Math.round(thumb.cardImageScale * 100)}
                onchange={(v) => editor.updateThumbnail({ cardImageScale: v / 100 }, false)}
              />
              <NumberInput
                label="Image pan X"
                unit="px"
                min={-450}
                max={450}
                step={5}
                value={Math.round(thumb.cardImageCropX)}
                onchange={(v) => editor.updateThumbnail({ cardImageCropX: v }, false)}
              />
              <NumberInput
                label="Image pan Y"
                unit="px"
                min={-450}
                max={450}
                step={5}
                value={Math.round(thumb.cardImageCropY)}
                onchange={(v) => editor.updateThumbnail({ cardImageCropY: v }, false)}
              />
            </div>

            <div class="grid grid-cols-2 gap-2 items-center">
              <label class="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#0f0f10] border border-[#ededed]/[0.08] cursor-pointer">
                <span class="text-[11px] text-[#ededed]">Masking tape</span>
                <input
                  type="checkbox"
                  class="accent-[#f0be2e]"
                  checked={thumb.cardTapeEnabled}
                  onchange={(e) =>
                    editor.updateThumbnail({ cardTapeEnabled: (e.currentTarget as HTMLInputElement).checked })}
                />
              </label>
              <label class="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#0f0f10] border border-[#ededed]/[0.08] cursor-pointer">
                <span class="text-[11px] text-[#ededed]">B&amp;W Sketch</span>
                <input
                  type="checkbox"
                  class="accent-[#f0be2e]"
                  checked={thumb.cardGrayscale}
                  onchange={(e) =>
                    editor.updateThumbnail({ cardGrayscale: (e.currentTarget as HTMLInputElement).checked })}
                />
              </label>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <label class="space-y-1">
                <span class="text-[11px] text-[#85858b]">Paper border</span>
                <input
                  type="color"
                  value={thumb.cardBorderColor.startsWith("#") ? thumb.cardBorderColor : "#F2EAE0"}
                  oninput={(e) =>
                    editor.updateThumbnail({ cardBorderColor: (e.currentTarget as HTMLInputElement).value }, false)}
                  class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                />
              </label>
              {#if thumb.cardTapeEnabled}
                <label class="space-y-1">
                  <span class="text-[11px] text-[#85858b]">Tape color</span>
                  <input
                    type="color"
                    value={thumb.cardTapeColor.startsWith("#") ? thumb.cardTapeColor : "#D6AE91"}
                    oninput={(e) =>
                      editor.updateThumbnail({ cardTapeColor: (e.currentTarget as HTMLInputElement).value }, false)}
                    class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                  />
                </label>
              {/if}
            </div>
          </PanelSection>
        {/if}

        <PanelSection title="Layout & placement" open={false} meta={thumb.layout}>
          <div class="space-y-1">
            <span class="text-[11px] text-[#a1a1a6] block">Style preset</span>
            <Select
              size="xs"
              value={thumb.layout}
              options={THUMB_LAYOUT_OPTIONS}
              onchange={(v) => editor.updateThumbnail({ layout: v as ThumbnailLayout })}
            />
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div class="space-y-1">
              <span class="text-[11px] text-[#a1a1a6] block">Vertical anchor</span>
              <div class="grid grid-cols-3 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md p-0.5 text-[11px]">
                {#each (["top", "center", "bottom"] as const) as pos}
                  <button
                    type="button"
                    class="py-1 rounded capitalize cursor-pointer transition-colors duration-150 {thumb.positionY === pos
                      ? 'bg-[#232325] text-[#ededed] font-medium'
                      : 'text-[#85858b] hover:text-[#ededed]'}"
                    onclick={() => editor.updateThumbnail({ positionY: pos as ThumbnailPositionY })}
                  >
                    {pos}
                  </button>
                {/each}
              </div>
            </div>

            <div class="space-y-1">
              <span class="text-[11px] text-[#a1a1a6] block">Text align</span>
              <div class="grid grid-cols-3 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md p-0.5">
                <button
                  type="button"
                  class="py-1 rounded flex items-center justify-center cursor-pointer transition-colors duration-150 {thumb.align === 'left'
                    ? 'bg-[#232325] text-[#ededed]'
                    : 'text-[#85858b] hover:text-[#ededed]'}"
                  onclick={() => editor.updateThumbnail({ align: "left" as ThumbnailAlign })}
                  title="Align left"
                >
                  <AlignLeft class="w-3.5 h-3.5" strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  class="py-1 rounded flex items-center justify-center cursor-pointer transition-colors duration-150 {thumb.align === 'center'
                    ? 'bg-[#232325] text-[#ededed]'
                    : 'text-[#85858b] hover:text-[#ededed]'}"
                  onclick={() => editor.updateThumbnail({ align: "center" as ThumbnailAlign })}
                  title="Align center"
                >
                  <AlignCenter class="w-3.5 h-3.5" strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  class="py-1 rounded flex items-center justify-center cursor-pointer transition-colors duration-150 {thumb.align === 'right'
                    ? 'bg-[#232325] text-[#ededed]'
                    : 'text-[#85858b] hover:text-[#ededed]'}"
                  onclick={() => editor.updateThumbnail({ align: "right" as ThumbnailAlign })}
                  title="Align right (RTL)"
                >
                  <AlignRight class="w-3.5 h-3.5" strokeWidth={1.6} />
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
              label="Title tilt"
              unit="°"
              min={-15}
              max={15}
              step={1}
              value={Math.round(thumb.titleRotation)}
              onchange={(v) => editor.updateThumbnail({ titleRotation: v }, false)}
            />
            {#if thumb.showLogo}
              <NumberInput
                label="Logo size"
                unit="%"
                min={6}
                max={60}
                step={1}
                value={Math.round(thumb.logoScalePct)}
                onchange={(v) => editor.updateThumbnail({ logoScalePct: v }, false)}
              />
            {/if}
          </div>

          <div class="space-y-2 pt-1">
            <label class="flex items-center justify-between cursor-pointer">
              <span class="text-[#ededed]">Show brand logo</span>
              <input
                type="checkbox"
                class="accent-[#f0be2e]"
                checked={thumb.showLogo}
                onchange={(e) =>
                  editor.updateThumbnail({ showLogo: (e.currentTarget as HTMLInputElement).checked })}
              />
            </label>
            {#if thumb.showLogo}
              <div class="p-2.5 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.08] space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[11px] text-[#a1a1a6] shrink-0">Logo position</span>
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
              <span class="text-[#ededed]">Accent frame border</span>
              <input
                type="checkbox"
                class="accent-[#f0be2e]"
                checked={thumb.showFrameBorder}
                onchange={(e) =>
                  editor.updateThumbnail({ showFrameBorder: (e.currentTarget as HTMLInputElement).checked })}
              />
            </label>
          </div>
        </PanelSection>

        <PanelSection title="Element anchors" open={false}>
          <p class="text-[11px] text-[#85858b] leading-snug">
            Pin any element to a canvas anchor instead of the stacked lockup.
          </p>

          {#each PLACEMENT_ROWS as row (row.key)}
            {@const placement = thumb[row.key]}
            <div class="p-2.5 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.08] space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] text-[#ededed] shrink-0">{row.label}</span>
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
        </PanelSection>

        <PanelSection title="Background & grading" open={false} meta={thumb.bgMode}>
          <div class="grid grid-cols-5 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md p-0.5 text-[11px]">
            {#each ([
              { id: "frame0", label: "Frame 0" },
              { id: "media", label: "Media" },
              { id: "image", label: "Image" },
              { id: "gradient", label: "Grad" },
              { id: "solid", label: "Solid" }
            ] as const) as opt}
              <button
                type="button"
                class="py-1 rounded cursor-pointer transition-colors duration-150 {thumb.bgMode === opt.id
                  ? 'bg-[#232325] text-[#ededed] font-medium'
                  : 'text-[#85858b] hover:text-[#ededed]'}"
                onclick={() => editor.updateThumbnail({ bgMode: opt.id as ThumbnailBgMode })}
              >
                {opt.label}
              </button>
            {/each}
          </div>

          {#if thumb.bgMode === "media" || thumb.bgMode === "image"}
            <div class="space-y-2.5 p-2.5 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.08]">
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
                  <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                    <span>Video frame time</span>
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
                    class="w-full"
                  />
                </label>
              {/if}

              <label class="space-y-1 block">
                <div class="flex justify-between text-[11px] text-[#a1a1a6]">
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
                  class="w-full"
                />
              </label>

              <div class="grid grid-cols-2 gap-2">
                <label class="space-y-1">
                  <div class="flex justify-between text-[11px] text-[#a1a1a6]">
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
                    class="w-full"
                  />
                </label>
                <label class="space-y-1">
                  <div class="flex justify-between text-[11px] text-[#a1a1a6]">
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
                    class="w-full"
                  />
                </label>
              </div>
            </div>
          {:else if thumb.bgMode === "gradient"}
            <div class="space-y-2.5 p-2.5 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.08]">
              <div class="grid grid-cols-2 gap-2">
                <label class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6]">Start color</span>
                  <input
                    type="color"
                    value={thumb.bgGradientStart.startsWith("#") ? thumb.bgGradientStart : "#101423"}
                    oninput={(e) =>
                      editor.updateThumbnail({ bgGradientStart: (e.currentTarget as HTMLInputElement).value }, false)}
                    class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                  />
                </label>
                <label class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6]">End color</span>
                  <input
                    type="color"
                    value={thumb.bgGradientEnd.startsWith("#") ? thumb.bgGradientEnd : "#3B0D18"}
                    oninput={(e) =>
                      editor.updateThumbnail({ bgGradientEnd: (e.currentTarget as HTMLInputElement).value }, false)}
                    class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                  />
                </label>
              </div>
              <div class="grid grid-cols-2 gap-2 items-end">
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Style</span>
                  <div class="grid grid-cols-2 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md p-0.5 text-[11px]">
                    {#each (["linear", "radial"] as const) as gt}
                      <button
                        type="button"
                        class="py-1 rounded capitalize cursor-pointer transition-colors duration-150 {thumb.bgGradientType === gt
                          ? 'bg-[#232325] text-[#ededed] font-medium'
                          : 'text-[#85858b] hover:text-[#ededed]'}"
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
              <span class="text-[11px] text-[#a1a1a6]">Backdrop color</span>
              <input
                type="color"
                value={thumb.bgColor.startsWith("#") ? thumb.bgColor : "#0C0C0B"}
                oninput={(e) =>
                  editor.updateThumbnail({ bgColor: (e.currentTarget as HTMLInputElement).value }, false)}
                class="w-20 h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
          {/if}

          <div class="space-y-1">
            <span class="text-[11px] text-[#a1a1a6] block">Scrim lighting</span>
            <Select
              size="xs"
              value={thumb.scrimStyle}
              options={THUMB_SCRIM_OPTIONS}
              onchange={(v) => editor.updateThumbnail({ scrimStyle: v as ThumbnailScrimStyle })}
            />
          </div>

          <div class="grid grid-cols-2 gap-2 items-end">
            <label class="space-y-1">
              <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                <span>Scrim dim</span>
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
          <div class="p-2.5 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.08] space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-[11px] font-medium text-[#a1a1a6]">Color grading &amp; FX</span>
              <button
                type="button"
                class="text-[11px] text-[#85858b] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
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
                <div class="flex justify-between text-[11px] text-[#85858b]">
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
                <div class="flex justify-between text-[11px] text-[#85858b]">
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
                <div class="flex justify-between text-[11px] text-[#85858b]">
                  <span>Sat</span>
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
                <div class="flex justify-between text-[11px] text-[#85858b]">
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
                <div class="flex justify-between text-[11px] text-[#85858b]">
                  <span>Film grain</span>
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
                class="w-8 h-6 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer shrink-0"
                title="Color tint hue"
              />
              <label class="flex-1 space-y-0.5">
                <div class="flex justify-between text-[11px] text-[#85858b]">
                  <span>Color tint</span>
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

            <div class="pt-2 border-t border-[#ededed]/[0.06] space-y-2">
              <label class="flex items-center justify-between cursor-pointer">
                <span class="text-[11px] text-[#ededed]">Light streaks &amp; dust FX</span>
                <input
                  type="checkbox"
                  class="accent-[#f0be2e]"
                  checked={thumb.bgAtmosphere}
                  onchange={(e) =>
                    editor.updateThumbnail({ bgAtmosphere: (e.currentTarget as HTMLInputElement).checked })}
                />
              </label>
              {#if thumb.bgAtmosphere}
                <label class="space-y-0.5 block">
                  <div class="flex justify-between text-[11px] text-[#85858b]">
                    <span>Atmosphere intensity</span>
                    <span class="mono-num">{Math.round(thumb.bgAtmosphereOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.05"
                    value={thumb.bgAtmosphereOpacity}
                    oninput={(e) =>
                      editor.updateThumbnail(
                        { bgAtmosphereOpacity: Number((e.currentTarget as HTMLInputElement).value) },
                        false
                      )}
                    class="w-full"
                  />
                </label>
              {/if}
            </div>
          </div>
        </PanelSection>

        <PanelSection title="Typography & colors" open={false}>
          <div class="space-y-1">
            <span class="text-[11px] text-[#a1a1a6] block">Title font</span>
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
              <span class="text-[11px] text-[#a1a1a6] block">Title weight</span>
              <Select
                size="xs"
                value={String(thumb.titleWeight)}
                options={THUMB_WEIGHT_OPTIONS}
                onchange={(v) => editor.updateThumbnail({ titleWeight: Number(v) })}
              />
            </div>
            <div class="space-y-1">
              <span class="text-[11px] text-[#a1a1a6] block">Subtitle weight</span>
              <Select
                size="xs"
                value={String(thumb.subtitleWeight)}
                options={THUMB_WEIGHT_OPTIONS}
                onchange={(v) => editor.updateThumbnail({ subtitleWeight: Number(v) })}
              />
            </div>
          </div>

          <div class="space-y-1">
            <span class="text-[11px] text-[#a1a1a6] block">Subtitle font</span>
            <FontPicker
              size="xs"
              allowEmpty={true}
              emptyLabel="Match title"
              value={thumb.subtitleFontFamily}
              families={fontFamilies}
              onchange={(v) => editor.updateThumbnail({ subtitleFontFamily: v })}
            />
          </div>

          <div class="space-y-1">
            <span class="text-[11px] text-[#a1a1a6] block">Word highlight style</span>
            <div class="grid grid-cols-3 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md p-0.5 text-[11px]">
              {#each ([
                { id: "text-color", label: "Color" },
                { id: "marker-pill", label: "Pill" },
                { id: "underline", label: "Line" }
              ] as const) as hs}
                <button
                  type="button"
                  class="py-1 rounded cursor-pointer transition-colors duration-150 {thumb.highlightStyle === hs.id
                    ? 'bg-[#232325] text-[#ededed] font-medium'
                    : 'text-[#85858b] hover:text-[#ededed]'}"
                  onclick={() => editor.updateThumbnail({ highlightStyle: hs.id as ThumbnailHighlightStyle })}
                >
                  {hs.label}
                </button>
              {/each}
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <NumberInput
              label="Title size"
              unit="px"
              min={24}
              max={180}
              step={2}
              value={Math.round(thumb.titleSize)}
              onchange={(v) => editor.updateThumbnail({ titleSize: v }, false)}
            />
            <NumberInput
              label="Subtitle size"
              unit="px"
              min={16}
              max={96}
              step={2}
              value={Math.round(thumb.subtitleSize)}
              onchange={(v) => editor.updateThumbnail({ subtitleSize: v }, false)}
            />
            <NumberInput
              label="Badge size"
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
              label="Line height"
              min={0.95}
              max={1.8}
              step={0.05}
              precision={2}
              value={thumb.lineHeight}
              onchange={(v) => editor.updateThumbnail({ lineHeight: v }, false)}
            />
            <NumberInput
              label="Tracking"
              unit="px"
              min={-4}
              max={16}
              step={0.5}
              precision={1}
              value={thumb.letterSpacing}
              onchange={(v) => editor.updateThumbnail({ letterSpacing: v }, false)}
            />
          </div>

          <div class="grid grid-cols-2 gap-2 items-end">
            <label class="space-y-1">
              <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                <span>Shadow</span>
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
              label="Title glow"
              unit="px"
              min={0}
              max={60}
              step={2}
              value={Math.round(thumb.titleGlowBlur)}
              onchange={(v) => editor.updateThumbnail({ titleGlowBlur: v }, false)}
            />
          </div>

          <label class="flex items-center justify-between cursor-pointer pt-0.5">
            <span class="text-[#ededed]">Title gradient fill</span>
            <input
              type="checkbox"
              class="accent-[#f0be2e]"
              checked={thumb.titleGradientEnabled}
              onchange={(e) =>
                editor.updateThumbnail({ titleGradientEnabled: (e.currentTarget as HTMLInputElement).checked })}
            />
          </label>

          {#if thumb.titleGradientEnabled}
            <div class="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.08]">
              <label class="space-y-1">
                <span class="text-[11px] text-[#a1a1a6]">Top color</span>
                <input
                  type="color"
                  value={thumb.titleGradientTop.startsWith("#") ? thumb.titleGradientTop : "#FFE868"}
                  oninput={(e) =>
                    editor.updateThumbnail({ titleGradientTop: (e.currentTarget as HTMLInputElement).value }, false)}
                  class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                />
              </label>
              <label class="space-y-1">
                <span class="text-[11px] text-[#a1a1a6]">Bottom color</span>
                <input
                  type="color"
                  value={thumb.titleGradientBottom.startsWith("#") ? thumb.titleGradientBottom : "#F09B0E"}
                  oninput={(e) =>
                    editor.updateThumbnail({ titleGradientBottom: (e.currentTarget as HTMLInputElement).value }, false)}
                  class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                />
              </label>
            </div>
          {/if}

          <label class="flex items-center justify-between cursor-pointer pt-0.5">
            <span class="text-[#ededed]">Golden divider line</span>
            <input
              type="checkbox"
              class="accent-[#f0be2e]"
              checked={thumb.showDivider}
              onchange={(e) =>
                editor.updateThumbnail({ showDivider: (e.currentTarget as HTMLInputElement).checked })}
            />
          </label>

          {#if thumb.showDivider}
            <div class="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.08] items-end">
              <label class="space-y-1">
                <span class="text-[11px] text-[#a1a1a6]">Divider color</span>
                <input
                  type="color"
                  value={thumb.dividerColor.startsWith("#") ? thumb.dividerColor : "#FFD94A"}
                  oninput={(e) =>
                    editor.updateThumbnail({ dividerColor: (e.currentTarget as HTMLInputElement).value }, false)}
                  class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                />
              </label>
              <NumberInput
                label="Width"
                unit="%"
                min={15}
                max={95}
                step={2}
                value={Math.round(thumb.dividerWidthPct)}
                onchange={(v) => editor.updateThumbnail({ dividerWidthPct: v }, false)}
              />
            </div>
          {/if}

          <label class="flex items-center justify-between cursor-pointer pt-0.5">
            <span class="text-[#ededed]">Title backdrop box</span>
            <input
              type="checkbox"
              class="accent-[#f0be2e]"
              checked={thumb.titleBoxEnabled}
              onchange={(e) =>
                editor.updateThumbnail({ titleBoxEnabled: (e.currentTarget as HTMLInputElement).checked })}
            />
          </label>

          {#if thumb.titleBoxEnabled}
            <div class="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.08] items-end">
              <label class="space-y-1">
                <span class="text-[11px] text-[#a1a1a6]">Box</span>
                <input
                  type="color"
                  value={thumb.titleBoxColor.startsWith("#") ? thumb.titleBoxColor : "#0C0D12"}
                  oninput={(e) =>
                    editor.updateThumbnail({ titleBoxColor: (e.currentTarget as HTMLInputElement).value }, false)}
                  class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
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
              <span class="text-[11px] text-[#85858b]">Title</span>
              <input
                type="color"
                value={thumb.textColor.startsWith("#") ? thumb.textColor : "#FAF4E8"}
                oninput={(e) =>
                  editor.updateThumbnail({ textColor: (e.currentTarget as HTMLInputElement).value }, false)}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
            <label class="space-y-1">
              <span class="text-[11px] text-[#85858b]">Accent</span>
              <input
                type="color"
                value={thumb.accentColor.startsWith("#") ? thumb.accentColor : "#F5C518"}
                oninput={(e) =>
                  editor.updateThumbnail({ accentColor: (e.currentTarget as HTMLInputElement).value }, false)}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
            <label class="space-y-1">
              <span class="text-[11px] text-[#85858b]">Outline</span>
              <input
                type="color"
                value={thumb.strokeColor.startsWith("#") ? thumb.strokeColor : "#0C0C0B"}
                oninput={(e) =>
                  editor.updateThumbnail({ strokeColor: (e.currentTarget as HTMLInputElement).value }, false)}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
            <label class="space-y-1">
              <span class="text-[11px] text-[#85858b]">Subtitle</span>
              <input
                type="color"
                value={(thumb.subtitleColor || thumb.textColor).startsWith("#") ? thumb.subtitleColor || thumb.textColor : "#FAF4E8"}
                oninput={(e) =>
                  editor.updateThumbnail({ subtitleColor: (e.currentTarget as HTMLInputElement).value }, false)}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
            <label class="space-y-1">
              <span class="text-[11px] text-[#85858b]">Badge bg</span>
              <input
                type="color"
                value={(thumb.badgeBgColor || thumb.accentColor).startsWith("#") ? thumb.badgeBgColor || thumb.accentColor : "#F5C518"}
                oninput={(e) =>
                  editor.updateThumbnail({ badgeBgColor: (e.currentTarget as HTMLInputElement).value }, false)}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
            <label class="space-y-1">
              <span class="text-[11px] text-[#85858b]">Pill text</span>
              <input
                type="color"
                value={thumb.highlightTextColor.startsWith("#") ? thumb.highlightTextColor : "#0C0C0B"}
                oninput={(e) =>
                  editor.updateThumbnail({ highlightTextColor: (e.currentTarget as HTMLInputElement).value }, false)}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
            <label class="space-y-1">
              <span class="text-[11px] text-[#85858b]">Badge ink</span>
              <input
                type="color"
                value={(thumb.badgeTextColor || "#FAF4E8").startsWith("#") ? thumb.badgeTextColor || "#FAF4E8" : "#FAF4E8"}
                oninput={(e) =>
                  editor.updateThumbnail({ badgeTextColor: (e.currentTarget as HTMLInputElement).value }, false)}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
            <label class="space-y-1">
              <span class="text-[11px] text-[#85858b]">Glow</span>
              <input
                type="color"
                value={thumb.titleGlowColor.startsWith("#") ? thumb.titleGlowColor : "#F5C518"}
                oninput={(e) =>
                  editor.updateThumbnail({ titleGlowColor: (e.currentTarget as HTMLInputElement).value }, false)}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
          </div>
        </PanelSection>

        <PanelSection title="Export size" open={false} meta={thumbSizeKey}>
          <div class="space-y-1">
            <span class="text-[11px] text-[#a1a1a6] block">Output size</span>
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

          <div class="flex items-center justify-between text-xs text-[#a1a1a6]">
            <span>Safe-area guides</span>
            <button
              type="button"
              class="h-6 px-2 rounded border text-[11px] cursor-pointer transition-colors duration-150 {editor.showThumbnailGuides
                ? 'bg-[#232325] border-[#f0be2e]/45 text-[#ededed]'
                : 'bg-[#19191b] border-[#ededed]/[0.08] text-[#85858b] hover:text-[#ededed]'}"
              onclick={() => (editor.showThumbnailGuides = !editor.showThumbnailGuides)}
            >
              {editor.showThumbnailGuides ? "On" : "Off"}
            </button>
          </div>
        </PanelSection>
      </div>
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
    <div class="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
      <!-- Pinned Profile Summary -->
      <div class="p-3 border-b border-[#ededed]/[0.08] space-y-2 shrink-0 bg-[#141415]">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="font-medium text-[#ededed] truncate">{prof.name}</div>
            <div class="text-[11px] text-[#85858b] mono-num truncate">{prof.id}.json</div>
          </div>
          <button
            class="h-7 px-2.5 rounded-md text-xs flex items-center gap-1.5 cursor-pointer border shrink-0 transition-colors duration-150 {editor.brandDirty
              ? 'bg-[#f0be2e] text-[#0f0f10] font-semibold border-[#f0be2e]'
              : 'bg-[#19191b] text-[#a1a1a6] border-[#ededed]/[0.08] hover:bg-[#232325] hover:text-[#ededed]'}"
            onclick={() => editor.saveActiveProfile()}
          >
            <Save class="w-3.5 h-3.5" strokeWidth={1.6} />
            <span>{editor.brandDirty ? "Save" : "Saved"}</span>
          </button>
        </div>
        <button
          type="button"
          class="w-full h-8 px-2.5 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.1] text-[#ededed] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-150"
          onclick={() => editor.openProfileStudio(prof.id)}
        >
          <Palette class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
          <span>Open Profile Studio</span>
        </button>
      </div>

      <div class="flex-1 overflow-y-auto">
        <PanelSection title="Framing & captions" open={true}>
          <div class="grid grid-cols-2 gap-2">
            <div class="space-y-1">
              <span class="text-[11px] text-[#a1a1a6] block">Media framing</span>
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
              <span class="text-[11px] text-[#a1a1a6] block">Caption style</span>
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
            <span class="text-[11px] text-[#a1a1a6] block">Caption animation</span>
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
            <span class="text-[11px] text-[#a1a1a6] block">Caption font</span>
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
              label="9:16 font"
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
              label="16:9 font"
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
              <span class="text-[11px] text-[#85858b]">Accent</span>
              <input
                type="color"
                value={prof.color.accentPrimary}
                oninput={(e) => {
                  const v = (e.currentTarget as HTMLInputElement).value;
                  editor.mutateActiveProfile((p) => {
                    p.color.accentPrimary = v;
                  });
                }}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
            <label class="space-y-1">
              <span class="text-[11px] text-[#85858b]">Cap text</span>
              <input
                type="color"
                value={prof.captions.pillText.startsWith("#") ? prof.captions.pillText : "#FAF4E8"}
                oninput={(e) => {
                  const v = (e.currentTarget as HTMLInputElement).value;
                  editor.mutateActiveProfile((p) => {
                    p.captions.pillText = v;
                  });
                }}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
            <label class="space-y-1">
              <span class="text-[11px] text-[#85858b]">Backdrop</span>
              <input
                type="color"
                value={prof.color.carbon}
                oninput={(e) => {
                  const v = (e.currentTarget as HTMLInputElement).value;
                  editor.mutateActiveProfile((p) => {
                    p.color.carbon = v;
                  });
                }}
                class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
              />
            </label>
          </div>

          <!-- Word Highlight Window -->
          <div class="p-2.5 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.08] space-y-2.5">
            <label class="flex items-center justify-between gap-2 cursor-pointer">
              <span class="text-xs font-medium text-[#ededed]">Word highlight window</span>
              <input
                type="checkbox"
                class="accent-[#f0be2e]"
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
              <div class="space-y-2 pt-2 border-t border-[#ededed]/[0.06]">
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Highlight style</span>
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
                    <span class="text-[11px] text-[#85858b]">Bg color</span>
                    <input
                      type="color"
                      value={wordHlBg}
                      oninput={(e) => {
                        const v = (e.currentTarget as HTMLInputElement).value;
                        editor.mutateActiveProfile((p) => {
                          p.captions.highlightBg = v;
                        });
                      }}
                      class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                    />
                  </label>
                  <label class="space-y-1">
                    <span class="text-[11px] text-[#85858b]">Text color</span>
                    <input
                      type="color"
                      value={wordHlText}
                      oninput={(e) => {
                        const v = (e.currentTarget as HTMLInputElement).value;
                        editor.mutateActiveProfile((p) => {
                          p.captions.highlightText = v;
                        });
                      }}
                      class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                    />
                  </label>
                </div>

                {#if wordHlMode !== "color"}
                  <label class="space-y-1 block">
                    <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                      <span>Bg opacity</span>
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
                      class="w-full"
                    />
                  </label>
                {/if}

                {#if wordHlMode === "pill"}
                  <label class="space-y-1 block">
                    <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                      <span>Corner radius</span>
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
                      class="w-full"
                    />
                  </label>
                {/if}
              </div>
            {/if}
          </div>

          <div class="space-y-2 pt-2 border-t border-[#ededed]/[0.06]">
            <div class="flex items-center justify-between">
              <span class="text-[11px] text-[#a1a1a6]">Background texture</span>
              <button
                type="button"
                class="h-6 px-2 rounded bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.1] text-[11px] text-[#a1a1a6] hover:text-[#ededed] flex items-center gap-1 cursor-pointer transition-colors duration-150"
                onclick={() => pickWorkspaceAssets("textures")}
                title="Import texture into _assets/textures/"
              >
                <Plus class="w-3 h-3" strokeWidth={1.6} />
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
                <span class="text-xs text-[#ededed]">Full background (opaque)</span>
                <input
                  type="checkbox"
                  class="accent-[#f0be2e]"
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
                  <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                    <span>Texture opacity</span>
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
                    class="w-full"
                  />
                </label>
              {/if}
            {/if}
          </div>
        </PanelSection>

        <PanelSection title="HUD, scrim & outro" open={false}>
          <label class="flex items-center justify-between cursor-pointer">
            <span class="text-[#ededed]">Show persistent logo</span>
            <input
              type="checkbox"
              class="accent-[#f0be2e]"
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
            <span class="text-[#ededed]">Show progress bar</span>
            <input
              type="checkbox"
              class="accent-[#f0be2e]"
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
            <div class="flex justify-between text-[11px] text-[#a1a1a6]">
              <span>Scrim dim opacity</span>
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
            label="Outro blur"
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

          <!-- Persistent Video Title -->
          {#if resolvedPersistentTitle && editor.storyboard}
            {@const pt = resolvedPersistentTitle}
            {@const isPort = editor.storyboard.format === "9x16"}
            <div class="p-2.5 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.08] space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <label class="flex items-center gap-2 cursor-pointer flex-1">
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={pt.enabled}
                    onchange={(e) =>
                      editor.updatePersistentTitle({ enabled: (e.currentTarget as HTMLInputElement).checked })}
                  />
                  <span class="text-xs font-medium text-[#ededed]">Persistent video title</span>
                </label>
                {#if editor.storyboard.meta?.persistentTitle}
                  <button
                    type="button"
                    class="text-[11px] text-[#85858b] hover:text-[#ededed] cursor-pointer"
                    onclick={() => editor.resetPersistentTitle()}
                    title="Reset to profile defaults"
                  >
                    Reset
                  </button>
                {/if}
              </div>

              {#if pt.enabled}
                <div class="space-y-2 pt-2 border-t border-[#ededed]/[0.06]">
                  <label class="space-y-1 block">
                    <span class="text-[11px] text-[#a1a1a6]">Custom text (blank = cover title)</span>
                    <input
                      type="text"
                      placeholder={editor.storyboard.meta?.seriesTitle || "Inherits episode title"}
                      class="w-full h-7 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2 text-xs text-[#ededed] placeholder:text-[#85858b] rtl-input outline-none focus:border-[#f0be2e]/60"
                      value={editor.storyboard.meta?.persistentTitle?.text ?? ""}
                      oninput={(e) =>
                        editor.updatePersistentTitle(
                          { text: (e.currentTarget as HTMLInputElement).value },
                          false
                        )}
                    />
                  </label>

                  <div class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Font family</span>
                    <FontPicker
                      size="xs"
                      value={pt.fontFamily}
                      families={fontFamilies}
                      onImport={() => pickWorkspaceAssets("fonts")}
                      onchange={(v) => editor.updatePersistentTitle({ fontFamily: v })}
                    />
                  </div>

                  <div class="grid grid-cols-2 gap-2 items-end">
                    <NumberInput
                      label={isPort ? "Font size (9:16)" : "Font size (16:9)"}
                      unit="px"
                      min={16}
                      max={140}
                      step={2}
                      value={Math.round(pt.fontSize)}
                      onchange={(v) =>
                        editor.updatePersistentTitle(
                          isPort ? { fontSize9x16: v } : { fontSize16x9: v },
                          false
                        )}
                    />
                    <label class="space-y-1">
                      <span class="text-[11px] text-[#a1a1a6] block">Title color</span>
                      <input
                        type="color"
                        value={pt.color.startsWith("#") ? pt.color : "#FFD639"}
                        oninput={(e) =>
                          editor.updatePersistentTitle(
                            { color: (e.currentTarget as HTMLInputElement).value },
                            false
                          )}
                        class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                      />
                    </label>
                  </div>

                  <div class="grid grid-cols-2 gap-2 items-end">
                    <div class="space-y-1">
                      <span class="text-[11px] text-[#a1a1a6] block">Position</span>
                      <Select
                        size="xs"
                        value={pt.position}
                        options={PERSISTENT_TITLE_POS_OPTIONS}
                        onchange={(v) =>
                          editor.updatePersistentTitle({ position: v as PersistentTitlePosition })}
                      />
                    </div>
                    <NumberInput
                      label="Offset Y"
                      unit="px"
                      min={-600}
                      max={600}
                      step={4}
                      value={Math.round(pt.offsetY)}
                      onchange={(v) => editor.updatePersistentTitle({ offsetY: v }, false)}
                    />
                  </div>

                  <div class="grid grid-cols-3 gap-2 items-end">
                    <NumberInput
                      label="Outline"
                      unit="px"
                      min={0}
                      max={14}
                      step={1}
                      value={Math.round(pt.strokeWidth)}
                      onchange={(v) => editor.updatePersistentTitle({ strokeWidth: v }, false)}
                    />
                    <NumberInput
                      label="Glow"
                      unit="px"
                      min={0}
                      max={48}
                      step={2}
                      value={Math.round(pt.glowBlur)}
                      onchange={(v) => editor.updatePersistentTitle({ glowBlur: v }, false)}
                    />
                    <label class="space-y-1">
                      <span class="text-[11px] text-[#85858b] block">Outline</span>
                      <input
                        type="color"
                        value={pt.strokeColor.startsWith("#") ? pt.strokeColor : "#0C0C0B"}
                        oninput={(e) =>
                          editor.updatePersistentTitle(
                            { strokeColor: (e.currentTarget as HTMLInputElement).value },
                            false
                          )}
                        class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                      />
                    </label>
                  </div>

                  <label class="flex items-center justify-between cursor-pointer pt-0.5">
                    <span class="text-[11px] text-[#ededed]">Golden accent divider</span>
                    <input
                      type="checkbox"
                      class="accent-[#f0be2e]"
                      checked={pt.showAccentLine}
                      onchange={(e) =>
                        editor.updatePersistentTitle({
                          showAccentLine: (e.currentTarget as HTMLInputElement).checked
                        })}
                    />
                  </label>
                </div>
              {/if}
            </div>
          {/if}

          <!-- Outro Social Media Icons -->
          {@const socials = prof.outro?.socials ?? DEFAULT_OUTRO_SOCIALS_CONFIG}
          {@const enabledPlatforms = new Set(socials.items.map((it) => it.platform))}
          <div class="p-2.5 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.08] space-y-2.5">
            <label class="flex items-center justify-between gap-2 cursor-pointer">
              <span class="text-xs font-medium text-[#ededed]">Outro social media icons</span>
              <input
                type="checkbox"
                class="accent-[#f0be2e]"
                checked={socials.enabled}
                onchange={(e) => {
                  const checked = (e.currentTarget as HTMLInputElement).checked;
                  mutateOutroSocials((s) => {
                    s.enabled = checked;
                  });
                }}
              />
            </label>

            {#if socials.enabled}
              <div class="space-y-2.5 pt-2 border-t border-[#ededed]/[0.06]">
                <div class="space-y-1">
                  <div class="flex items-center justify-between text-[11px] text-[#a1a1a6]">
                    <span>Platforms</span>
                    <span class="mono-num text-[#85858b]">{socials.items.length} active</span>
                  </div>
                  <div class="grid grid-cols-4 gap-1">
                    {#each SOCIAL_PLATFORMS as sp (sp.id)}
                      {@const active = enabledPlatforms.has(sp.id)}
                      <button
                        type="button"
                        class="h-8 px-1 rounded-md border flex items-center justify-center gap-1 transition-colors duration-150 cursor-pointer {active
                          ? 'bg-[#232325] border-[#f0be2e]/60 text-[#ededed]'
                          : 'bg-[#19191b] border-[#ededed]/[0.08] text-[#85858b] hover:text-[#ededed]'}"
                        onclick={() => toggleOutroSocialPlatform(sp.id)}
                        title={sp.label}
                      >
                        <svg viewBox="0 0 24 24" class="w-3.5 h-3.5 shrink-0 fill-current" style:color={active ? sp.brandColor === '#111113' || sp.brandColor === '#141416' ? '#ededed' : sp.brandColor : undefined}>
                          {#each sp.paths as d}
                            <path {d} fill-rule={sp.fillRule ?? "nonzero"} />
                          {/each}
                        </svg>
                      </button>
                    {/each}
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <div class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Icon style</span>
                    <Select
                      size="xs"
                      value={socials.style}
                      options={SOCIAL_STYLE_OPTIONS}
                      onchange={(v) =>
                        mutateOutroSocials((s) => {
                          s.style = v as SocialIconStyle;
                        })}
                    />
                  </div>
                  <div class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Layout</span>
                    <Select
                      size="xs"
                      value={socials.layout}
                      options={SOCIAL_LAYOUT_OPTIONS}
                      onchange={(v) =>
                        mutateOutroSocials((s) => {
                          s.layout = v as SocialIconLayout;
                        })}
                    />
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <div class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Animation</span>
                    <Select
                      size="xs"
                      value={socials.animation}
                      options={SOCIAL_ANIMATION_OPTIONS}
                      onchange={(v) =>
                        mutateOutroSocials((s) => {
                          s.animation = v as SocialIconAnimation;
                        })}
                    />
                  </div>
                  <NumberInput
                    label="Icon size"
                    unit="px"
                    min={32}
                    max={96}
                    step={2}
                    value={Math.round(socials.sizePx)}
                    onchange={(v) =>
                      mutateOutroSocials((s) => {
                        s.sizePx = v;
                      })}
                  />
                </div>

                <label class="space-y-1 block">
                  <span class="text-[11px] text-[#a1a1a6]">Header label (optional)</span>
                  <input
                    type="text"
                    placeholder="مثال: تابعونا على  or  Follow us"
                    class="w-full h-7 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2 text-xs text-[#ededed] placeholder:text-[#85858b] rtl-input outline-none focus:border-[#f0be2e]/60"
                    value={socials.headerText || ""}
                    oninput={(e) =>
                      mutateOutroSocials((s) => {
                        s.headerText = (e.currentTarget as HTMLInputElement).value;
                      })}
                  />
                </label>

                <label class="space-y-1 block">
                  <span class="text-[11px] text-[#a1a1a6]">Shared @handle (blank = profile handle)</span>
                  <input
                    type="text"
                    placeholder={prof.handle || "@itar"}
                    class="w-full h-7 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2 text-xs text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[#f0be2e]/60"
                    value={socials.sharedHandle || ""}
                    oninput={(e) =>
                      mutateOutroSocials((s) => {
                        s.sharedHandle = (e.currentTarget as HTMLInputElement).value;
                      })}
                  />
                </label>

                <div class="grid grid-cols-2 gap-2 items-end">
                  <label class="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#19191b] border border-[#ededed]/[0.08] cursor-pointer">
                    <span class="text-[11px] text-[#ededed]">Show handle</span>
                    <input
                      type="checkbox"
                      class="accent-[#f0be2e]"
                      checked={socials.showHandles}
                      onchange={(e) =>
                        mutateOutroSocials((s) => {
                          s.showHandles = (e.currentTarget as HTMLInputElement).checked;
                        })}
                    />
                  </label>
                  <NumberInput
                    label="Offset Y"
                    unit="px"
                    min={-300}
                    max={300}
                    step={6}
                    value={Math.round(socials.offsetY ?? 0)}
                    onchange={(v) =>
                      mutateOutroSocials((s) => {
                        s.offsetY = v;
                      })}
                  />
                </div>
              </div>
            {/if}
          </div>
        </PanelSection>

        {#if editor.storyboard}
          <PanelSection title="Episode meta & audio" open={true}>
            <label class="space-y-1 block">
              <span class="text-[11px] text-[#a1a1a6]">Series / cover title</span>
              <input
                type="text"
                class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
                value={editor.storyboard.meta?.seriesTitle || ""}
                oninput={(e) =>
                  editor.updateStoryboardMeta({ seriesTitle: (e.currentTarget as HTMLInputElement).value })}
              />
            </label>

            <div class="grid grid-cols-2 gap-2">
              <label class="space-y-1">
                <span class="text-[11px] text-[#a1a1a6]">Brand title</span>
                <input
                  type="text"
                  class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
                  value={editor.storyboard.meta?.brandTitle || ""}
                  oninput={(e) =>
                    editor.updateStoryboardMeta({ brandTitle: (e.currentTarget as HTMLInputElement).value })}
                />
              </label>
              <label class="space-y-1">
                <span class="text-[11px] text-[#a1a1a6]">Brand subtitle</span>
                <input
                  type="text"
                  class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
                  value={editor.storyboard.meta?.brandSubtitle || ""}
                  oninput={(e) =>
                    editor.updateStoryboardMeta({ brandSubtitle: (e.currentTarget as HTMLInputElement).value })}
                />
              </label>
            </div>

            <label class="flex items-center justify-between cursor-pointer pt-1">
              <span class="text-[#ededed]">Enable captions</span>
              <input
                type="checkbox"
                class="accent-[#f0be2e]"
                checked={editor.storyboard.settings.enableCaptions}
                onchange={(e) =>
                  editor.updateSettings({ enableCaptions: (e.currentTarget as HTMLInputElement).checked })}
              />
            </label>

            <label class="flex items-center justify-between cursor-pointer">
              <span class="text-[#ededed]">Enable BGM</span>
              <input
                type="checkbox"
                class="accent-[#f0be2e]"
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
                class="w-7 h-7 flex items-center justify-center rounded-md border transition-colors duration-150 cursor-pointer disabled:opacity-35 shrink-0 {bgmPreviewPlaying
                  ? 'bg-[#f0be2e] text-[#0f0f10] border-[#f0be2e]'
                  : 'bg-[#19191b] hover:bg-[#232325] border-[#ededed]/[0.1] text-[#a1a1a6] hover:text-[#ededed]'}"
                onclick={() =>
                  editor.toggleAudioPreview(
                    activeBgmPreviewPath,
                    Math.max(0.3, editor.storyboard?.settings.bgmVolume ?? 0.35)
                  )}
                title={bgmPreviewPlaying ? "Stop BGM preview" : "Preview BGM track"}
              >
                {#if bgmPreviewPlaying}
                  <Square class="w-3 h-3 fill-current" />
                {:else}
                  <Play class="w-3 h-3 fill-current" />
                {/if}
              </button>
              <button
                type="button"
                class="w-7 h-7 flex items-center justify-center rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.1] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer shrink-0"
                onclick={() => pickWorkspaceAssets("music")}
                title="Import BGM track"
              >
                <Plus class="w-3.5 h-3.5" strokeWidth={1.6} />
              </button>
            </div>

            <label class="space-y-1 block">
              <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                <span>Default BGM volume</span>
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
                class="w-full"
              />
            </label>

            <label class="space-y-1 block">
              <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                <span>Scene volume fade</span>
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
                class="w-full"
                title="Fade duration between scene BGM levels"
              />
            </label>

            {#if editor.bgmOverrideStats.total > 0}
              <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-[#19191b] border border-[#ededed]/[0.08] text-[11px]">
                <span class="text-[#a1a1a6] truncate">
                  {editor.bgmOverrideStats.total} scene{editor.bgmOverrideStats.total === 1 ? "" : "s"} customized
                  {#if editor.bgmOverrideStats.muted > 0 && editor.bgmOverrideStats.customVolume > 0}
                    ({editor.bgmOverrideStats.muted} muted, {editor.bgmOverrideStats.customVolume} vol)
                  {:else if editor.bgmOverrideStats.muted > 0}
                    ({editor.bgmOverrideStats.muted} muted)
                  {:else}
                    ({editor.bgmOverrideStats.customVolume} vol)
                  {/if}
                </span>
                <button
                  type="button"
                  class="px-1.5 py-0.5 rounded bg-[#232325] hover:bg-[#2b2b2e] text-[#ededed] cursor-pointer shrink-0 flex items-center gap-1 transition-colors duration-150"
                  onclick={() => editor.resetAllSceneBgm()}
                  title="Reset all scenes to default BGM volume"
                >
                  <RotateCcw class="w-3 h-3" strokeWidth={1.6} />
                  <span>Reset</span>
                </button>
              </div>
            {/if}

            <div class="flex items-center justify-between gap-2 pt-1">
              <label class="flex items-center gap-2 cursor-pointer flex-1">
                <input
                  type="checkbox"
                  class="accent-[#f0be2e]"
                  checked={editor.storyboard.settings.enableSfx}
                  onchange={(e) =>
                    editor.updateSettings({ enableSfx: (e.currentTarget as HTMLInputElement).checked })}
                />
                <span class="text-[#ededed]">
                  Transition SFX <span class="text-[#85858b] mono-num text-[11px]">({editor.workspace?.sfx.length ?? 0})</span>
                </span>
              </label>
              <button
                type="button"
                class="h-6 px-2 rounded bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.1] text-[11px] text-[#a1a1a6] hover:text-[#ededed] flex items-center gap-1 cursor-pointer transition-colors duration-150 shrink-0"
                onclick={() => pickWorkspaceAssets("sfx")}
                title="Import SFX audio"
              >
                <Plus class="w-3 h-3" strokeWidth={1.6} />
                <span>Import</span>
              </button>
            </div>

            {#if editor.storyboard.settings.enableSfx}
              <label class="space-y-1 block">
                <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                  <span>SFX volume</span>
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
                  class="w-full"
                />
              </label>
              {#if (editor.workspace?.sfx.length ?? 0) > 0}
                <div class="space-y-1.5 pt-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Apply SFX to all scenes</span>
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
                      class="w-7 h-7 flex items-center justify-center rounded-md bg-[#19191b] hover:bg-[#232325] text-[#a1a1a6] hover:text-[#ededed] border border-[#ededed]/[0.1] transition-colors duration-150 cursor-pointer disabled:opacity-35 shrink-0"
                      disabled={!editor.resolveSfxPath(bulkSfxChoice)}
                      onclick={() => editor.previewSfx(bulkSfxChoice)}
                      title="Preview selected SFX"
                    >
                      <Play class="w-3 h-3 fill-current" />
                    </button>
                  </div>
                  <button
                    type="button"
                    class="w-full h-7 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#ededed] cursor-pointer transition-colors duration-150"
                    onclick={() => editor.applySfxToAll(bulkSfxChoice)}
                    title="Apply selected SFX to every scene"
                  >
                    Apply to all scenes
                  </button>
                </div>
              {:else}
                <p class="text-[11px] text-[#85858b]">
                  Import transition sound effects using the button above.
                </p>
              {/if}
            {/if}
          </PanelSection>
        {/if}

        <PanelSection title="Asset library" open={false}>
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              class="h-8 px-2.5 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#ededed] flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-150"
              onclick={() => editor.openWorkspaceSubfolder("_assets")}
              title="Open _assets folder"
            >
              <FolderOpen class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
              <span>Open _assets</span>
            </button>
            <button
              type="button"
              class="h-8 px-2.5 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#ededed] flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-150"
              onclick={() => editor.refreshWorkspace()}
              title="Re-scan workspace assets from disk"
            >
              <RefreshCw class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
              <span>Refresh</span>
            </button>
          </div>
        </PanelSection>
      </div>
    </div>

  <!-- Tab 5: Project Exported Videos & Thumbnails -->
  {:else if editor.activeLeftTab === "exports"}
    <div class="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
      <div class="p-3 border-b border-[#ededed]/[0.08] bg-[#141415] shrink-0">
        <div class="flex items-center justify-between gap-1.5">
          <div class="h-7 flex items-center bg-[#19191b] border border-[#ededed]/[0.1] rounded-md p-0.5 text-[11px] flex-1">
            {#each ([
              { id: "all", label: "All" },
              { id: "video", label: "Videos" },
              { id: "image", label: "Images" }
            ] as const) as f}
              <button
                type="button"
                class="flex-1 h-6 rounded transition-colors duration-150 cursor-pointer {exportsKindFilter === f.id
                  ? 'bg-[#232325] text-[#ededed] font-medium'
                  : 'text-[#85858b] hover:text-[#ededed]'}"
                onclick={() => (exportsKindFilter = f.id)}
              >
                {f.label}
              </button>
            {/each}
          </div>

          <button
            type="button"
            class="w-7 h-7 flex items-center justify-center rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.1] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer shrink-0"
            onclick={() => {
              if (editor.episode) {
                void api
                  .openFolder(joinPath(editor.episode.episodeDir, "07_exports"))
                  .catch((e) => (editor.errorMessage = String(e)));
              }
            }}
            title="Open 07_exports folder"
          >
            <FolderOpen class="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
          <button
            type="button"
            class="w-7 h-7 flex items-center justify-center rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.1] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer shrink-0"
            onclick={() => editor.refreshEpisodeExports()}
            title="Refresh exports"
          >
            <RefreshCw class="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto p-3 space-y-1.5">
        {#if visibleExports.length === 0}
          <div class="h-44 border border-dashed border-[#ededed]/[0.12] rounded-xl flex flex-col items-center justify-center text-center p-4 text-[#85858b] gap-2.5">
            <Film class="w-5 h-5 text-[#85858b]" strokeWidth={1.5} />
            <p class="text-xs text-[#a1a1a6]">No exported files yet</p>
            <button
              type="button"
              class="h-7 px-3 rounded-md bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] text-xs font-semibold cursor-pointer transition-colors duration-150"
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
              class="group rounded-lg bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] hover:border-[#ededed]/[0.18] p-2 flex items-center gap-2.5 cursor-pointer transition-colors duration-150"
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
              <div class="w-14 h-9 rounded bg-[#0f0f10] relative overflow-hidden border border-[#ededed]/[0.08] shrink-0">
                <img
                  src={exportThumbUrl(file)}
                  alt={file.name}
                  loading="lazy"
                  class="w-full h-full object-cover"
                />
                <div class="absolute inset-0 bg-black/25 group-hover:bg-black/45 flex items-center justify-center transition-colors duration-150">
                  <div class="w-5 h-5 rounded-full bg-[#ededed]/90 text-[#0f0f10] flex items-center justify-center opacity-80 group-hover:opacity-100">
                    {#if isVid}
                      <Play class="w-2.5 h-2.5 fill-current ml-0.5" />
                    {:else}
                      <ImageIcon class="w-2.5 h-2.5" strokeWidth={1.8} />
                    {/if}
                  </div>
                </div>
                <span class="absolute bottom-0.5 left-0.5 px-1 rounded bg-[#0f0f10]/85 text-[9px] mono-num text-[#ededed]">
                  {isVid ? "MP4" : "PNG"}
                </span>
              </div>

              <!-- Filename + Metadata -->
              <div class="flex-1 min-w-0">
                <div class="text-xs font-medium text-[#ededed] truncate mono-num" title={file.path}>
                  {file.name}
                </div>
                <div class="flex items-center gap-1.5 text-[11px] text-[#85858b] mono-num mt-0.5">
                  <span>{formatBytes(file.sizeBytes)}</span>
                  <span>·</span>
                  <span class="truncate">{formatExportDate(file.modifiedMs)}</span>
                </div>
                {#if file.isExternal}
                  <div
                    class="inline-flex items-center gap-1 mt-0.5 px-1.5 py-px rounded bg-[#141415] border border-[#ededed]/[0.08] text-[10px] text-[#a1a1a6] max-w-full"
                    title={`Saved outside project folder:\n${file.path}`}
                  >
                    <FolderOpen class="w-2.5 h-2.5 shrink-0" strokeWidth={1.6} />
                    <span class="truncate">{parentFolderName(file.path)}</span>
                  </div>
                {/if}
              </div>

              <!-- Compact Hover Actions -->
              <div class="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity duration-150 shrink-0">
                <button
                  type="button"
                  class="w-6 h-6 flex items-center justify-center rounded hover:bg-[#141415] text-[#a1a1a6] hover:text-[#ededed] cursor-pointer"
                  title="Reveal in folder"
                  onclick={(e) => {
                    e.stopPropagation();
                    void api.openFolder(file.path).catch((err) => (editor.errorMessage = String(err)));
                  }}
                >
                  <FolderOpen class="w-3 h-3" strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  class="w-6 h-6 flex items-center justify-center rounded hover:bg-[#141415] text-[#a1a1a6] hover:text-[#ededed] cursor-pointer"
                  title="Open in system player"
                  onclick={(e) => {
                    e.stopPropagation();
                    void api.openFileInOs(file.path).catch((err) => (editor.errorMessage = String(err)));
                  }}
                >
                  <ExternalLink class="w-3 h-3" strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  class="w-6 h-6 flex items-center justify-center rounded hover:bg-[#e5484d]/20 text-[#a1a1a6] hover:text-[#e5484d] cursor-pointer"
                  title="Delete export"
                  onclick={(e) => {
                    e.stopPropagation();
                    void deleteEpisodeExport(file);
                  }}
                >
                  <Trash2 class="w-3 h-3" strokeWidth={1.6} />
                </button>
              </div>
            </div>
          {/each}
        {/if}
      </div>
    </div>
  {/if}
</aside>
