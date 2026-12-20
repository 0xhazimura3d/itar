<script lang="ts">
  import { open } from "@tauri-apps/plugin-dialog";
  import {
    ArrowLeft,
    Check,
    Copy,
    Download,
    Image as ImageIcon,
    Monitor,
    Music,
    Palette,
    Play,
    Plus,
    RotateCcw,
    Save,
    Search,
    Shield,
    Smartphone,
    Sparkles,
    Square,
    Trash2,
    Type,
    Upload,
    Volume2,
    X
  } from "lucide-svelte";
  import { api } from "../api";
  import { editor } from "../editor.svelte";
  import { renderFrame, type RenderContextData } from "../renderer/canvasRenderer";
  import { MediaCache } from "../renderer/mediaCache";
  import { buildTimedWords } from "../srt";
  import type {
    BrandLogoMode,
    BrandLogoPosition,
    BrandProfile,
    CaptionAnimationMode,
    CaptionHighlightMode,
    CaptionStyle,
    SceneType,
    Storyboard
  } from "../types";
  import FontPicker from "./ui/FontPicker.svelte";
  import NumberInput from "./ui/NumberInput.svelte";
  import Select, { type SelectOption } from "./ui/Select.svelte";

  type SectionTab = "identity" | "logo" | "typography" | "captions" | "colors" | "audio";
  type PreviewScenePreset = "media-slot" | "quote-card" | "stat-callout" | "pinned-photo";

  const LAYOUT_OPTIONS: SelectOption[] = [
    { value: "cinematic-video", label: "Cinematic Video" },
    { value: "evidence-board", label: "Evidence Board" },
    { value: "editorial", label: "Editorial Explainer" }
  ];

  const CAPTION_STYLE_OPTIONS: SelectOption[] = [
    { value: "cinematic-center", label: "Cinematic Center" },
    { value: "karaoke-box", label: "Karaoke Box (Modern)" },
    { value: "torn-paper", label: "Torn Paper Karaoke" },
    { value: "editorial-pill", label: "Editorial Pill" },
    { value: "bold-stroke", label: "Bold Stroke" },
    { value: "minimal-shadow", label: "Minimal Shadow" }
  ];

  const LOGO_MODE_OPTIONS: SelectOption[] = [
    { value: "none", label: "No Persistent Logo" },
    { value: "custom-image", label: "Custom Logo Image (PNG / SVG)" },
    { value: "builtin-montasiron", label: "Built-in Animated Calligraphy" }
  ];

  const LOGO_POSITION_OPTIONS: SelectOption[] = [
    { value: "top-center", label: "Top Center" },
    { value: "top-left", label: "Top Left" },
    { value: "top-right", label: "Top Right" },
    { value: "bottom-left", label: "Bottom Left" },
    { value: "bottom-right", label: "Bottom Right" }
  ];

  const WEIGHT_OPTIONS: SelectOption[] = [
    { value: "400", label: "400 — Regular" },
    { value: "500", label: "500 — Medium" },
    { value: "600", label: "600 — SemiBold" },
    { value: "700", label: "700 — Bold" },
    { value: "800", label: "800 — ExtraBold" },
    { value: "900", label: "900 — Black" }
  ];

  const HIGHLIGHT_MODE_OPTIONS: SelectOption[] = [
    { value: "color", label: "Accent Text Color" },
    { value: "pill", label: "Highlight Marker Pill" },
    { value: "underline", label: "Accent Underline" }
  ];

  const ANIMATION_OPTIONS: SelectOption[] = [
    { value: "fade-slide", label: "Fade + Slide Up" },
    { value: "pop", label: "Elastic Pop" },
    { value: "none", label: "Static (No Motion)" }
  ];

  const PREVIEW_SCENE_OPTIONS: SelectOption[] = [
    { value: "media-slot", label: "Media + Caption" },
    { value: "quote-card", label: "Quote Card" },
    { value: "stat-callout", label: "Stat Callout" },
    { value: "pinned-photo", label: "Evidence Polaroid" }
  ];

  const STARTER_PRESETS: Array<{ id: string; label: string; desc: string; layout: BrandProfile["layout"] }> = [
    {
      id: "cinematic",
      label: "Cinematic Arabic Shorts",
      desc: "Full-bleed dark scrim, Cairo bold karaoke captions & gold accents",
      layout: "cinematic-video"
    },
    {
      id: "evidence",
      label: "Documentary Evidence Board",
      desc: "Ribbed desk board, torn-paper karaoke captions & warm paper cards",
      layout: "evidence-board"
    },
    {
      id: "editorial",
      label: "Editorial Explainer",
      desc: "Crisp dark slate cards, halftone grid & cyan editorial pill captions",
      layout: "editorial"
    },
    {
      id: "minimal",
      label: "Minimalist Clean",
      desc: "Subtle minimal shadow captions, clean serif Arabic display & muted palette",
      layout: "cinematic-video"
    }
  ];

  let profiles = $derived(editor.workspace?.profiles ?? []);
  let searchQuery = $state("");
  let activeTab = $state<SectionTab>("identity");
  let selectedId = $state<string>("");
  let draft = $state<BrandProfile | null>(null);
  let isNewDraft = $state(false);
  let dirty = $state(false);
  let saving = $state(false);
  let newModalOpen = $state(false);
  let newProfileName = $state("");
  let newPresetKey = $state("cinematic");
  let deleteConfirmId = $state<string | null>(null);

  // Live preview state
  let previewFormat = $state<"9x16" | "16x9">("9x16");
  let previewSceneType = $state<PreviewScenePreset>("media-slot");
  let previewShowSafeZones = $state(false);
  let sampleCaptionText = $state("إطار يصنع فيديوهات عربية احترافية بسرعة");
  let sampleHighlightWord = $state("احترافية");
  let previewCanvasEl: HTMLCanvasElement | undefined = $state();
  let previewTick = $state(0);

  const previewCache = new MediaCache(() => {
    previewTick++;
  });

  function cloneProfile(p: BrandProfile): BrandProfile {
    const copy: BrandProfile = JSON.parse(JSON.stringify(p));
    const rawColor: Partial<BrandProfile["color"]> = copy.color || {};
    const rawTypo: Partial<BrandProfile["typography"]> = copy.typography || {};
    const rawBg: Partial<BrandProfile["background"]> = copy.background || {};
    const rawCin: Partial<NonNullable<BrandProfile["cinematic"]>> = copy.cinematic || {};
    const rawBoard: Partial<NonNullable<BrandProfile["board"]>> = copy.board || {};
    const rawCap: Partial<BrandProfile["captions"]> = copy.captions || {};
    const rawSz9: Partial<BrandProfile["safeZones"]["9x16"]> = copy.safeZones?.["9x16"] || {};
    const rawSz16: Partial<BrandProfile["safeZones"]["16x9"]> = copy.safeZones?.["16x9"] || {};
    const rawAudio: Partial<NonNullable<BrandProfile["audio"]>> = copy.audio || {};

    copy.color = {
      carbon: "#0C0C0B",
      carbonElevated: "#181715",
      carbonSubtle: "#262421",
      paper: "#FAF4E8",
      paperWarm: "#EFE5D5",
      paperCard: "#FCF8F0",
      inkOnDark: "#FAF4E8",
      inkOnDarkSecondary: "#D8CFC0",
      inkOnDarkMuted: "#9C9284",
      inkOnLight: "#141413",
      inkOnLightSecondary: "#4A4843",
      inkOnLightMuted: "#76726A",
      accentPrimary: "#F5C518",
      accentSecondary: "#C4222B",
      borderOnDark: "rgba(250, 244, 232, 0.22)",
      borderOnLight: "rgba(20, 20, 19, 0.18)",
      ...rawColor
    };
    copy.typography = {
      displayAr: "Cairo",
      bodyUi: "Cairo",
      monoTech: "JetBrains Mono",
      fallbackDisplayAr: "Amiri",
      fallbackBodyUi: "IBM Plex Sans Arabic",
      fonts: [],
      ...rawTypo
    };
    copy.background = {
      defaultSurface: "carbon",
      vignette: true,
      ...rawBg
    };
    copy.logo = {
      mode: copy.logo?.mode ?? (copy.cinematic?.showTopLogo ? "builtin-montasiron" : "none"),
      file: copy.logo?.file ?? "",
      position: copy.logo?.position ?? "top-center",
      widthPct9x16: copy.logo?.widthPct9x16 ?? copy.cinematic?.topLogoWidthPct9x16 ?? 23,
      widthPct16x9: copy.logo?.widthPct16x9 ?? copy.cinematic?.topLogoWidthPct16x9 ?? 12,
      marginX: copy.logo?.marginX ?? 56,
      marginY: copy.logo?.marginY ?? 72,
      opacity: copy.logo?.opacity ?? 1
    };
    copy.cinematic = {
      showTopLogo: copy.logo.mode !== "none",
      topLogoWidthPct9x16: 23,
      topLogoWidthPct16x9: 12,
      scrimDimOpacity: 0.35,
      outroDurationSec: 3.5,
      outroDimOpacity: 0.55,
      outroBlurPx: 4,
      targetSceneSec: 3.5,
      autoAppendOutro: false,
      outroTransparentBg: true,
      ...rawCin
    };
    copy.board = {
      enabled: copy.layout === "evidence-board",
      showLogo: false,
      showProgressBar: copy.layout === "evidence-board",
      stackDepth: 3,
      ...rawBoard
    };
    copy.captions = {
      style: "cinematic-center",
      fontSize9x16: 80,
      fontSize16x9: 46,
      fontWeight: 700,
      lineHeight: 1.38,
      letterSpacing: 0,
      strokeWidth: 0,
      shadowBlur: 18,
      shadowOpacity: 0.82,
      pillRadius: 12,
      pillPaddingX: 32,
      pillPaddingY: 16,
      highlightMode: "color",
      animation: "fade-slide",
      uppercase: false,
      pillBg: "rgba(16, 18, 24, 0.88)",
      pillText: "#FAF4E8",
      upcomingText: "#9C9284",
      highlightBg: copy.color.accentPrimary || "#F5C518",
      highlightText: copy.color.accentPrimary || "#F5C518",
      strokeColor: "#0C0C0B",
      maxWordsPerBeat: 5,
      zone9x16: { top: 680, left: 80, width: 920, height: 520 },
      zone16x9: { top: 760, left: 180, width: 1560, height: 220 },
      ...rawCap
    };
    copy.safeZones = {
      "9x16": {
        width: 1080,
        height: 1920,
        fps: 30,
        top: 280,
        bottom: 520,
        left: 80,
        right: 80,
        ...rawSz9
      },
      "16x9": {
        width: 1920,
        height: 1080,
        fps: 30,
        top: 64,
        bottom: 120,
        left: 96,
        right: 96,
        ...rawSz16
      }
    };
    copy.audio = {
      voTargetLufs: -15,
      voTruePeakDb: -1.5,
      bgmUnderVoVolume: 0.18,
      bgmIntroOutroVolume: 0.42,
      sfxVolume: 0.45,
      enableSfx: false,
      defaultBgm: "",
      defaultSfx: [],
      ...rawAudio
    };
    return copy;
  }

  function loadProfileIntoDraft(profileId: string) {
    const found = profiles.find((p) => p.id === profileId) ?? profiles[0];
    if (!found) return;
    selectedId = found.id;
    draft = cloneProfile(found);
    isNewDraft = false;
    dirty = false;
  }

  // Initialize draft when entering Profile Studio
  $effect(() => {
    if (profiles.length === 0) return;
    if (!draft && !isNewDraft) {
      const target = editor.profileStudioFocusId || profiles[0].id;
      loadProfileIntoDraft(target);
    }
  });

  function slugifyId(raw: string): string {
    const clean = raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return clean || `profile-${Date.now().toString(36).slice(-4)}`;
  }

  function uniqueProfileId(base: string): string {
    const existing = new Set(profiles.map((p) => p.id));
    let candidate = slugifyId(base);
    let idx = 2;
    while (existing.has(candidate)) {
      candidate = `${slugifyId(base)}-${idx++}`;
    }
    return candidate;
  }

  function buildStarterProfile(name: string, presetKey: string): BrandProfile {
    const id = uniqueProfileId(name || presetKey);
    const base = cloneProfile({
      id,
      name: name.trim() || "New Profile",
      nameAr: "",
      handle: "@itar",
      tagline: "",
      description: "",
      layout: "cinematic-video",
      color: {
        carbon: "#0C0C0B",
        carbonElevated: "#181715",
        carbonSubtle: "#262421",
        paper: "#FAF4E8",
        paperWarm: "#EFE5D5",
        paperCard: "#FCF8F0",
        inkOnDark: "#FAF4E8",
        inkOnDarkSecondary: "#D8CFC0",
        inkOnDarkMuted: "#9C9284",
        inkOnLight: "#141413",
        inkOnLightSecondary: "#4A4843",
        inkOnLightMuted: "#76726A",
        accentPrimary: "#F5C518",
        accentSecondary: "#C4222B",
        borderOnDark: "rgba(250, 244, 232, 0.22)",
        borderOnLight: "rgba(20, 20, 19, 0.18)"
      },
      typography: {
        displayAr: "Cairo",
        bodyUi: "Cairo",
        monoTech: "JetBrains Mono",
        fallbackDisplayAr: "Amiri",
        fallbackBodyUi: "IBM Plex Sans Arabic",
        fonts: []
      },
      background: { defaultSurface: "carbon", vignette: true },
      captions: {
        style: "karaoke-box",
        fontSize9x16: 80,
        fontSize16x9: 46,
        fontWeight: 800,
        highlightMode: "pill",
        pillBg: "rgba(12, 13, 18, 0.84)",
        pillText: "#FAF4E8",
        upcomingText: "rgba(250, 244, 232, 0.55)",
        highlightBg: "#F5C518",
        highlightText: "#0C0C0B",
        strokeColor: "#0C0C0B",
        maxWordsPerBeat: 5
      },
      safeZones: {
        "9x16": { width: 1080, height: 1920, fps: 30, top: 280, bottom: 520, left: 80, right: 80 },
        "16x9": { width: 1920, height: 1080, fps: 30, top: 64, bottom: 120, left: 96, right: 96 }
      }
    });

    if (presetKey === "evidence") {
      base.layout = "evidence-board";
      base.background.ribbedBoard = true;
      base.board = { enabled: true, showLogo: false, showProgressBar: true, stackDepth: 3 };
      base.typography.displayAr = "Amiri";
      base.typography.bodyUi = "IBM Plex Sans Arabic";
      base.captions.style = "torn-paper";
      base.captions.fontSize9x16 = 62;
      base.captions.pillBg = "#FBF7EE";
      base.captions.pillText = "#171513";
      base.captions.highlightBg = "#E5A93C";
      base.captions.highlightText = "#171513";
    } else if (presetKey === "editorial") {
      base.layout = "editorial";
      base.color.carbon = "#0B0D12";
      base.color.accentPrimary = "#38BDF8";
      base.color.accentSecondary = "#F59E0B";
      base.background.halftoneGrid = true;
      base.typography.displayAr = "Alexandria";
      base.typography.bodyUi = "Almarai";
      base.captions.style = "editorial-pill";
      base.captions.fontSize9x16 = 66;
      base.captions.pillBg = "rgba(15, 23, 42, 0.90)";
      base.captions.highlightBg = "#38BDF8";
      base.captions.highlightText = "#0F172A";
    } else if (presetKey === "minimal") {
      base.layout = "cinematic-video";
      base.typography.displayAr = "El Messiri";
      base.typography.bodyUi = "Tajawal";
      base.captions.style = "minimal-shadow";
      base.captions.highlightMode = "underline";
      base.captions.fontSize9x16 = 74;
      base.color.accentPrimary = "#EAB308";
      base.captions.highlightBg = "#EAB308";
      base.captions.highlightText = "#FAF4E8";
    }
    return base;
  }

  function mutateDraft(fn: (p: BrandProfile) => void) {
    if (!draft) return;
    fn(draft);
    // Keep legacy showTopLogo in sync with logo.mode
    if (draft.cinematic && draft.logo) {
      draft.cinematic.showTopLogo = draft.logo.mode !== "none";
      if (draft.logo.widthPct9x16) draft.cinematic.topLogoWidthPct9x16 = draft.logo.widthPct9x16;
      if (draft.logo.widthPct16x9) draft.cinematic.topLogoWidthPct16x9 = draft.logo.widthPct16x9;
    }
    dirty = true;
  }

  function createNewFromModal() {
    const created = buildStarterProfile(newProfileName.trim() || "Custom Profile", newPresetKey);
    draft = created;
    selectedId = created.id;
    isNewDraft = true;
    dirty = true;
    newModalOpen = false;
    newProfileName = "";
    activeTab = "identity";
  }

  function duplicateCurrent() {
    if (!draft) return;
    const copy = cloneProfile(draft);
    copy.id = uniqueProfileId(`${draft.id}-copy`);
    copy.name = `${draft.name} Copy`;
    draft = copy;
    selectedId = copy.id;
    isNewDraft = true;
    dirty = true;
  }

  async function saveCurrent() {
    if (!draft || saving) return;
    saving = true;
    try {
      const cleanId = slugifyId(draft.id || draft.name);
      draft.id = cleanId;
      const ok = await editor.saveProfile(draft);
      if (ok) {
        selectedId = cleanId;
        isNewDraft = false;
        dirty = false;
      }
    } finally {
      saving = false;
    }
  }

  async function applyToCurrentProject() {
    if (!draft || !editor.storyboard) return;
    if (dirty || isNewDraft) {
      await saveCurrent();
    }
    editor.setProfile(draft.id);
    if (draft.audio) {
      const patch: Partial<Storyboard["settings"]> = {};
      if (draft.audio.defaultBgm) patch.bgmFile = draft.audio.defaultBgm;
      if (typeof draft.audio.bgmUnderVoVolume === "number") {
        patch.bgmVolume = draft.audio.bgmUnderVoVolume;
      }
      if (typeof draft.audio.enableSfx === "boolean") patch.enableSfx = draft.audio.enableSfx;
      if (typeof draft.audio.sfxVolume === "number") patch.sfxVolume = draft.audio.sfxVolume;
      if (Object.keys(patch).length > 0) editor.updateSettings(patch);
    }
    editor.statusMessage = `Applied profile "${draft.name}" to current project`;
    editor.closeProfileStudio();
  }

  async function confirmDeleteProfile() {
    if (!deleteConfirmId) return;
    const targetId = deleteConfirmId;
    deleteConfirmId = null;
    const ok = await editor.deleteProfile(targetId);
    if (ok && selectedId === targetId) {
      const next = editor.workspace?.profiles[0];
      if (next) loadProfileIntoDraft(next.id);
    }
  }

  function exportProfileJson() {
    if (!draft) return;
    const json = JSON.stringify(draft, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugifyId(draft.id || draft.name)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importProfileJson() {
    try {
      const res = await open({
        multiple: false,
        title: "Import Brand Profile JSON",
        filters: [{ name: "JSON Profile", extensions: ["json"] }]
      });
      if (typeof res !== "string" || !res) return;
      const text = await api.readTextFile(res);
      const parsed = JSON.parse(text) as BrandProfile;
      if (!parsed || typeof parsed !== "object" || !parsed.name) {
        editor.errorMessage = "Invalid profile JSON file";
        return;
      }
      const normalized = cloneProfile(parsed);
      normalized.id = uniqueProfileId(parsed.id || parsed.name);
      draft = normalized;
      selectedId = normalized.id;
      isNewDraft = true;
      dirty = true;
      editor.statusMessage = `Imported "${normalized.name}" — click Save Profile to store`;
    } catch (e) {
      editor.errorMessage = `Import profile failed: ${e}`;
    }
  }

  async function pickWorkspaceAsset(category: "music" | "sfx" | "textures" | "fonts" | "logos") {
    const cfg = {
      music: { title: "Import Background Music (BGM)", name: "Audio", ext: ["mp3", "m4a", "wav", "aac", "ogg", "flac"] },
      sfx: { title: "Import Sound Effects (SFX)", name: "Audio", ext: ["mp3", "m4a", "wav", "aac", "ogg", "flac"] },
      textures: { title: "Import Background Texture", name: "Images", ext: ["jpg", "jpeg", "png", "webp", "gif", "svg"] },
      fonts: { title: "Import Custom Font", name: "Fonts", ext: ["ttf", "otf", "woff", "woff2"] },
      logos: { title: "Import Brand Logo (PNG / SVG)", name: "Logo Image", ext: ["png", "svg", "webp", "jpg", "jpeg"] }
    }[category];

    try {
      const res = await open({
        multiple: category !== "logos",
        title: cfg.title,
        filters: [{ name: cfg.name, extensions: cfg.ext }]
      });
      if (!res) return;
      const paths = Array.isArray(res) ? res : [res];
      const imported = await editor.importWorkspaceAssets(category, paths);
      const last = imported[imported.length - 1];
      if (!last || !draft) return;

      if (category === "logos") {
        mutateDraft((p) => {
          p.logo = { ...(p.logo || {}), mode: "custom-image", file: last.name };
        });
      } else if (category === "textures") {
        mutateDraft((p) => {
          p.background.texture = last.name;
          p.background.textureOpacity = p.background.textureOpacity ?? 0.35;
        });
      } else if (category === "music") {
        mutateDraft((p) => {
          p.audio = { ...(p.audio || {}), defaultBgm: last.name };
        });
      } else if (category === "sfx") {
        mutateDraft((p) => {
          p.audio = { ...(p.audio || {}), enableSfx: true, defaultSfx: [last.name] };
        });
        editor.previewSfx(last.name);
      }
    } catch (e) {
      editor.errorMessage = `Import failed: ${e}`;
    }
  }

  function applyZonePreset(preset: "top" | "center" | "lower-third" | "bottom") {
    if (!draft) return;
    mutateDraft((p) => {
      if (previewFormat === "9x16") {
        const map = {
          top: { top: 320, left: 80, width: 920, height: 320 },
          center: { top: 680, left: 80, width: 920, height: 520 },
          "lower-third": { top: 1120, left: 80, width: 920, height: 320 },
          bottom: { top: 1360, left: 44, width: 992, height: 360 }
        };
        p.captions.zone9x16 = map[preset];
      } else {
        const map = {
          top: { top: 120, left: 180, width: 1560, height: 220 },
          center: { top: 380, left: 180, width: 1560, height: 320 },
          "lower-third": { top: 720, left: 180, width: 1560, height: 220 },
          bottom: { top: 820, left: 160, width: 1600, height: 200 }
        };
        p.captions.zone16x9 = map[preset];
      }
    });
  }

  let filteredProfiles = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.nameAr || "").toLowerCase().includes(q) ||
        (p.layout || "").toLowerCase().includes(q)
    );
  });

  let logoOptions = $derived<SelectOption[]>([
    { value: "", label: "— Select uploaded logo —" },
    ...(editor.workspace?.logos ?? []).map((l) => ({ value: l.name, label: l.name }))
  ]);

  let textureOptions = $derived<SelectOption[]>([
    { value: "", label: "None" },
    ...(editor.workspace?.textures ?? []).map((t) => ({ value: t.name, label: t.name }))
  ]);

  let bgmOptions = $derived<SelectOption[]>([
    { value: "", label: "No default BGM" },
    ...(editor.workspace?.music ?? []).map((m) => ({ value: m.name, label: m.name }))
  ]);

  let sfxOptions = $derived<SelectOption[]>([
    { value: "", label: "Auto (first workspace SFX)" },
    ...(editor.workspace?.sfx ?? []).map((s) => ({ value: s.name, label: s.name }))
  ]);

  // Live Canvas2D Preview Effect
  $effect(() => {
    if (!previewCanvasEl || !draft) return;
    void previewTick;
    void editor.fontsLoadedVersion;
    const snapProfile: BrandProfile = JSON.parse(JSON.stringify($state.snapshot(draft)));
    const fmt = previewFormat;
    const sz = snapProfile.safeZones?.[fmt];
    const width = sz?.width || (fmt === "16x9" ? 1920 : 1080);
    const height = sz?.height || (fmt === "16x9" ? 1080 : 1920);
    const fps = sz?.fps || 30;

    if (previewCanvasEl.width !== width || previewCanvasEl.height !== height) {
      previewCanvasEl.width = width;
      previewCanvasEl.height = height;
    }
    const ctx = previewCanvasEl.getContext("2d");
    if (!ctx) return;

    const capText = sampleCaptionText.trim() || "نص تجريبي للمعاينة المباشرة";
    const sceneType: SceneType = previewSceneType;
    const mockStoryboard: Storyboard = {
      schemaVersion: 1,
      episodeId: "profile-preview",
      slug: "profile-preview",
      createdAt: "2026-01-01",
      format: fmt,
      profileId: snapProfile.id,
      fps,
      duration: 10,
      meta: {
        seriesTitle: snapProfile.nameAr || snapProfile.name,
        brandTitle: snapProfile.nameAr || snapProfile.name,
        brandSubtitle: snapProfile.taglineAr || snapProfile.tagline || snapProfile.handle
      },
      settings: {
        showSafeZones: previewShowSafeZones,
        enableCaptions: true,
        enableBgm: false,
        enableSfx: false,
        bgmFile: "",
        bgmVolume: 0.2,
        sfxVolume: 0.35
      },
      scenes: [
        {
          id: "preview-scene-1",
          type: sceneType,
          start: 0,
          end: 10,
          label: snapProfile.name,
          cueText: capText,
          surface: snapProfile.background?.defaultSurface || "carbon",
          props: {
            title: snapProfile.nameAr || snapProfile.name,
            subtitle: snapProfile.taglineAr || snapProfile.tagline || "معاينة القالب المباشرة",
            quote: capText,
            author: snapProfile.nameAr || snapProfile.name,
            statValue: "98%",
            statLabel: "دقة العرض وجودة التصدير",
            caption: capText,
            showBadge: true,
            badgeNum: "01",
            badgeText: snapProfile.handle || "@itar"
          }
        }
      ],
      captions: [
        {
          id: "cap-preview",
          start: 0,
          end: 10,
          text: capText,
          highlight: sampleHighlightWord.trim(),
          words: buildTimedWords(capText, 0, 10)
        }
      ]
    };

    const renderData: RenderContextData = {
      storyboard: mockStoryboard,
      profile: snapProfile,
      width,
      height,
      fps,
      duration: 10,
      resolveVisualUrl: () => "",
      resolveTextureUrl: (tx) => editor.fileUrl(editor.resolveTexturePath(tx)),
      resolveLogoUrl: (lg) => editor.fileUrl(editor.resolveLogoPath(lg)),
      isPlaying: false,
      playbackRate: 1,
      showSafeZones: previewShowSafeZones,
      showSelectionGuides: false,
      isExport: false
    };

    // Draw rich sample gradient backdrop behind transparent media-slot so scrim/captions/logo pop cleanly
    renderFrame(ctx, renderData, 3.2, previewCache);
  });

  let activeBgmPath = $derived(editor.resolveBgmPath(draft?.audio?.defaultBgm));
  let isPlayingBgmPreview = $derived(
    Boolean(activeBgmPath && editor.previewAudioPlaying && editor.previewAudioPath === activeBgmPath)
  );
  let currentSfxName = $derived(draft?.audio?.defaultSfx?.[0] || "");
  let currentZone = $derived(
    previewFormat === "9x16"
      ? draft?.captions.zone9x16 ?? { top: 680, left: 80, width: 920, height: 520 }
      : draft?.captions.zone16x9 ?? { top: 760, left: 180, width: 1560, height: 220 }
  );
</script>

<div class="flex-1 min-h-0 flex flex-col bg-[#0d0e11] text-zinc-100 overflow-hidden select-none">
  <!-- Studio Header -->
  <header class="h-13 px-4 bg-[#11131a] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
    <div class="flex items-center gap-3 min-w-0">
      <button
        type="button"
        class="px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 border border-white/10 text-xs text-zinc-200 flex items-center gap-1.5 transition cursor-pointer shrink-0"
        onclick={() => editor.closeProfileStudio()}
      >
        <ArrowLeft class="w-3.5 h-3.5 text-amber-300" />
        <span>{editor.previousView === "editor" && editor.episode ? "Back to Editor" : "Back to Home"}</span>
      </button>

      <div class="h-5 w-px bg-white/10 shrink-0"></div>

      <div class="flex items-center gap-2 min-w-0">
        <div class="w-7 h-7 rounded-lg bg-amber-400/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
          <Palette class="w-4 h-4" />
        </div>
        <div class="min-w-0 leading-tight">
          <div class="flex items-center gap-2">
            <h1 class="text-sm font-bold text-white truncate">Brand Profile Studio</h1>
            {#if draft}
              <span class="px-1.5 py-0.5 rounded bg-white/6 border border-white/10 text-[10px] mono-num text-zinc-400">
                {draft.id}.json
              </span>
            {/if}
            {#if dirty || isNewDraft}
              <span class="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[10px] font-semibold">
                {isNewDraft ? "New Draft" : "Unsaved"}
              </span>
            {/if}
          </div>
          <p class="text-[11px] text-zinc-500 truncate">
            Create and customize reusable channel identities, custom logos, caption styles & audio presets
          </p>
        </div>
      </div>
    </div>

    <div class="flex items-center gap-2 shrink-0">
      <button
        type="button"
        class="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 flex items-center gap-1.5 transition cursor-pointer"
        onclick={importProfileJson}
        title="Import profile JSON file"
      >
        <Upload class="w-3.5 h-3.5" />
        <span class="hidden lg:inline">Import</span>
      </button>

      <button
        type="button"
        class="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40"
        disabled={!draft}
        onclick={exportProfileJson}
        title="Export profile as JSON"
      >
        <Download class="w-3.5 h-3.5" />
        <span class="hidden lg:inline">Export</span>
      </button>

      <button
        type="button"
        class="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40"
        disabled={!draft}
        onclick={duplicateCurrent}
        title="Duplicate this profile as a new draft"
      >
        <Copy class="w-3.5 h-3.5" />
        <span class="hidden lg:inline">Duplicate</span>
      </button>

      {#if dirty && !isNewDraft}
        <button
          type="button"
          class="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 flex items-center gap-1.5 transition cursor-pointer"
          onclick={() => loadProfileIntoDraft(selectedId)}
          title="Discard unsaved changes"
        >
          <RotateCcw class="w-3.5 h-3.5" />
          <span>Revert</span>
        </button>
      {/if}

      {#if editor.storyboard && draft}
        <button
          type="button"
          class="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
          onclick={applyToCurrentProject}
          title="Save and apply this profile + audio defaults to the open project"
        >
          <Check class="w-3.5 h-3.5" />
          <span>Use on Project</span>
        </button>
      {/if}

      <button
        type="button"
        class="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/15 transition cursor-pointer disabled:opacity-40"
        disabled={!draft || saving}
        onclick={saveCurrent}
      >
        <Save class="w-3.5 h-3.5" />
        <span>{saving ? "Saving..." : "Save Profile"}</span>
      </button>
    </div>
  </header>

  <!-- Main 3-Column Studio Body -->
  <div class="flex-1 min-h-0 flex overflow-hidden">
    <!-- Column 1: Profile Roster -->
    <aside class="w-64 shrink-0 bg-[#101218] border-r border-white/8 flex flex-col overflow-hidden">
      <div class="p-3 border-b border-white/8 space-y-2.5 shrink-0">
        <button
          type="button"
          class="w-full py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1.5 shadow transition cursor-pointer"
          onclick={() => {
            newProfileName = "";
            newPresetKey = "cinematic";
            newModalOpen = true;
          }}
        >
          <Plus class="w-4 h-4 stroke-[2.5]" />
          <span>Create New Profile</span>
        </button>

        <div class="relative">
          <Search class="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Filter profiles..."
            class="w-full bg-[#171a23] border border-white/10 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-400/80"
            bind:value={searchQuery}
          />
        </div>
      </div>

      <div class="flex-1 overflow-y-auto p-2 space-y-1">
        {#if isNewDraft && draft}
          <div class="p-2.5 rounded-xl bg-amber-400/14 border border-amber-400/50 space-y-1">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="w-2.5 h-2.5 rounded-full shrink-0"
                  style:background-color={draft.color.accentPrimary}
                ></span>
                <span class="text-xs font-semibold text-amber-100 truncate">{draft.name || "Untitled Profile"}</span>
              </div>
              <span class="text-[9px] uppercase px-1.5 py-0.5 rounded bg-amber-400 text-zinc-950 font-bold shrink-0">
                New
              </span>
            </div>
            <div class="text-[10px] text-amber-200/70 mono-num truncate">{draft.id}.json</div>
          </div>
        {/if}

        {#each filteredProfiles as prof (prof.id)}
          {@const isSelected = !isNewDraft && selectedId === prof.id}
          {@const isActiveOnProject = editor.storyboard?.profileId === prof.id}
          <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
          <div
            class="group p-2.5 rounded-xl border transition cursor-pointer {isSelected
              ? 'bg-white/10 border-amber-400/60'
              : 'bg-transparent border-transparent hover:bg-white/5 hover:border-white/8'}"
            onclick={() => loadProfileIntoDraft(prof.id)}
          >
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/20"
                  style:background-color={prof.color?.accentPrimary || "#f5c518"}
                ></span>
                <div class="min-w-0">
                  <div class="text-xs font-semibold text-zinc-100 truncate">{prof.name}</div>
                  {#if prof.nameAr}
                    <div class="text-[11px] text-zinc-400 rtl-input truncate">{prof.nameAr}</div>
                  {/if}
                </div>
              </div>

              {#if profiles.length > 1}
                <button
                  type="button"
                  class="p-1 rounded hover:bg-rose-500/20 text-zinc-500 hover:text-rose-300 opacity-0 group-hover:opacity-100 transition cursor-pointer shrink-0"
                  title="Delete profile"
                  onclick={(e) => {
                    e.stopPropagation();
                    deleteConfirmId = prof.id;
                  }}
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              {/if}
            </div>

            <div class="mt-2 flex items-center justify-between gap-1.5 text-[10px]">
              <span class="px-1.5 py-0.5 rounded bg-white/6 text-zinc-400 truncate">
                {prof.layout || "cinematic-video"}
              </span>
              {#if isActiveOnProject}
                <span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 shrink-0">
                  In Project
                </span>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    </aside>

    <!-- Column 2: Structured Controls -->
    {#if draft}
      <div class="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#12141c]">
        <!-- Section Tab Bar -->
        <div class="px-4 pt-3 border-b border-white/8 bg-[#10121a] flex items-center gap-1 overflow-x-auto shrink-0">
          {#each ([
            { id: "identity", label: "Identity", icon: Sparkles },
            { id: "logo", label: "Logo & Outro", icon: ImageIcon },
            { id: "typography", label: "Typography", icon: Type },
            { id: "captions", label: "Captions & Zone", icon: Type },
            { id: "colors", label: "Colors & Canvas", icon: Palette },
            { id: "audio", label: "Audio Defaults", icon: Music }
          ] as const) as tab}
            {@const Icon = tab.icon}
            <button
              type="button"
              class="px-3 py-2 text-xs font-medium rounded-t-lg border-b-2 flex items-center gap-1.5 transition cursor-pointer shrink-0 {activeTab === tab.id
                ? 'border-amber-400 text-amber-300 bg-[#151822]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'}"
              onclick={() => (activeTab = tab.id)}
            >
              <Icon class="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          {/each}
        </div>

        <!-- Tab Body -->
        <div class="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          <!-- TAB 1: IDENTITY -->
          {#if activeTab === "identity"}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label class="space-y-1.5 block">
                <span class="text-zinc-300 font-medium">Profile Name</span>
                <input
                  type="text"
                  class="w-full bg-[#171a23] border border-white/12 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                  value={draft.name}
                  oninput={(e) => {
                    const v = (e.currentTarget as HTMLInputElement).value;
                    mutateDraft((p) => {
                      p.name = v;
                      if (isNewDraft) p.id = uniqueProfileId(v);
                    });
                  }}
                />
              </label>

              <label class="space-y-1.5 block">
                <span class="text-zinc-300 font-medium">Profile ID (filename)</span>
                <input
                  type="text"
                  disabled={!isNewDraft}
                  class="w-full bg-[#171a23] border border-white/12 rounded-lg px-3 py-2 text-xs text-zinc-200 mono-num outline-none focus:border-amber-400 disabled:opacity-55"
                  value={draft.id}
                  oninput={(e) => {
                    const v = (e.currentTarget as HTMLInputElement).value;
                    mutateDraft((p) => {
                      p.id = slugifyId(v);
                    });
                  }}
                />
              </label>

              <label class="space-y-1.5 block">
                <span class="text-zinc-300 font-medium">Arabic Brand Name</span>
                <input
                  type="text"
                  placeholder="مثال: إطار"
                  class="w-full bg-[#171a23] border border-white/12 rounded-lg px-3 py-2 text-xs text-white rtl-input outline-none focus:border-amber-400"
                  value={draft.nameAr || ""}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.nameAr = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>

              <label class="space-y-1.5 block">
                <span class="text-zinc-300 font-medium">Social Handle</span>
                <input
                  type="text"
                  placeholder="@channel"
                  class="w-full bg-[#171a23] border border-white/12 rounded-lg px-3 py-2 text-xs text-white mono-num outline-none focus:border-amber-400"
                  value={draft.handle || ""}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.handle = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>

              <label class="space-y-1.5 block">
                <span class="text-zinc-300 font-medium">Tagline (Arabic)</span>
                <input
                  type="text"
                  placeholder="الشعار الفرعي..."
                  class="w-full bg-[#171a23] border border-white/12 rounded-lg px-3 py-2 text-xs text-white rtl-input outline-none focus:border-amber-400"
                  value={draft.taglineAr || ""}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.taglineAr = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>

              <label class="space-y-1.5 block">
                <span class="text-zinc-300 font-medium">Tagline (English)</span>
                <input
                  type="text"
                  placeholder="Short tagline..."
                  class="w-full bg-[#171a23] border border-white/12 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                  value={draft.tagline || ""}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.tagline = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>
            </div>

            <label class="space-y-1.5 block">
              <span class="text-zinc-300 font-medium">Description / Notes</span>
              <textarea
                rows="3"
                placeholder="Describe when to use this profile..."
                class="w-full bg-[#171a23] border border-white/12 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                value={draft.description || ""}
                oninput={(e) =>
                  mutateDraft((p) => {
                    p.description = (e.currentTarget as HTMLTextAreaElement).value;
                  })}
              ></textarea>
            </label>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/8">
              <div class="space-y-1.5">
                <span class="text-zinc-300 font-medium block">Template Layout Engine</span>
                <Select
                  size="md"
                  value={draft.layout || "cinematic-video"}
                  options={LAYOUT_OPTIONS}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.layout = v as BrandProfile["layout"];
                    })}
                />
              </div>

              <div class="space-y-1.5">
                <span class="text-zinc-300 font-medium block">Default Card Surface</span>
                <div class="grid grid-cols-2 gap-2 bg-[#0e1017] p-1 rounded-lg border border-white/10">
                  {#each (["carbon", "paper"] as const) as surf}
                    <button
                      type="button"
                      class="py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer transition {draft.background.defaultSurface === surf
                        ? 'bg-amber-400 text-zinc-950 font-semibold'
                        : 'text-zinc-400 hover:text-white'}"
                      onclick={() =>
                        mutateDraft((p) => {
                          p.background.defaultSurface = surf;
                        })}
                    >
                      {surf === "carbon" ? "Dark (Carbon)" : "Light (Paper)"}
                    </button>
                  {/each}
                </div>
              </div>
            </div>

          <!-- TAB 2: LOGO & OUTRO -->
          {:else if activeTab === "logo"}
            <section class="space-y-4">
              <div class="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                Persistent Brand Logo
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div class="space-y-1.5">
                  <span class="text-zinc-300 font-medium block">Logo Mode</span>
                  <Select
                    size="md"
                    value={draft.logo?.mode || "none"}
                    options={LOGO_MODE_OPTIONS}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.logo = { ...(p.logo || {}), mode: v as BrandLogoMode };
                      })}
                  />
                </div>

                {#if draft.logo?.mode === "custom-image"}
                  <div class="space-y-1.5">
                    <span class="text-zinc-300 font-medium block">Logo Placement</span>
                    <Select
                      size="md"
                      value={draft.logo?.position || "top-center"}
                      options={LOGO_POSITION_OPTIONS}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.logo = { ...(p.logo || {}), position: v as BrandLogoPosition };
                        })}
                    />
                  </div>
                {/if}
              </div>

              {#if draft.logo?.mode === "custom-image"}
                <div class="p-3.5 rounded-xl bg-[#161923] border border-white/10 space-y-3">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-zinc-300 font-medium">Custom Logo Image (`_brand/logos/`)</span>
                    <button
                      type="button"
                      class="px-3 py-1.5 rounded-lg bg-amber-400/18 hover:bg-amber-400/28 border border-amber-400/40 text-amber-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
                      onclick={() => pickWorkspaceAsset("logos")}
                    >
                      <Upload class="w-3.5 h-3.5" />
                      <span>Upload PNG / SVG</span>
                    </button>
                  </div>

                  <div class="flex items-center gap-3">
                    <div class="w-16 h-16 rounded-lg bg-[#0b0d12] border border-white/12 flex items-center justify-center overflow-hidden shrink-0">
                      {#if draft.logo?.file && editor.resolveLogoPath(draft.logo.file)}
                        <img
                          src={editor.fileUrl(editor.resolveLogoPath(draft.logo.file))}
                          alt="Brand logo"
                          class="max-w-full max-h-full object-contain p-1.5"
                        />
                      {:else}
                        <ImageIcon class="w-5 h-5 text-zinc-600" />
                      {/if}
                    </div>
                    <div class="flex-1 min-w-0">
                      <Select
                        size="sm"
                        value={draft.logo?.file || ""}
                        options={logoOptions}
                        onchange={(v) =>
                          mutateDraft((p) => {
                            p.logo = { ...(p.logo || {}), file: v };
                          })}
                      />
                      <p class="text-[10px] text-zinc-500 mt-1">
                        Transparent PNG or SVG recommended. Automatically applied to videos & thumbnails.
                      </p>
                    </div>
                  </div>
                </div>
              {/if}

              {#if draft.logo?.mode !== "none"}
                <div class="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <NumberInput
                    label="9:16 Width"
                    unit="%"
                    min={5}
                    max={60}
                    step={1}
                    value={draft.logo?.widthPct9x16 ?? 23}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.logo = { ...(p.logo || {}), widthPct9x16: v };
                      })}
                  />
                  <NumberInput
                    label="16:9 Width"
                    unit="%"
                    min={4}
                    max={45}
                    step={1}
                    value={draft.logo?.widthPct16x9 ?? 12}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.logo = { ...(p.logo || {}), widthPct16x9: v };
                      })}
                  />
                  <NumberInput
                    label="Opacity"
                    unit="%"
                    min={5}
                    max={100}
                    step={5}
                    value={Math.round((draft.logo?.opacity ?? 1) * 100)}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.logo = { ...(p.logo || {}), opacity: v / 100 };
                      })}
                  />
                  {#if draft.logo?.mode === "custom-image"}
                    <NumberInput
                      label="Margin X"
                      unit="px"
                      min={0}
                      max={300}
                      step={4}
                      value={draft.logo?.marginX ?? 56}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.logo = { ...(p.logo || {}), marginX: v };
                        })}
                    />
                    <NumberInput
                      label="Margin Y"
                      unit="px"
                      min={0}
                      max={400}
                      step={4}
                      value={draft.logo?.marginY ?? 72}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.logo = { ...(p.logo || {}), marginY: v };
                        })}
                    />
                  {/if}
                </div>
              {/if}
            </section>

            <section class="space-y-4 pt-4 border-t border-white/8">
              <div class="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                Cinematic Scrim & Outro Behavior
              </div>

              <div class="grid grid-cols-2 md:grid-cols-3 gap-3">
                <NumberInput
                  label="Scene Scrim Dim"
                  unit="%"
                  min={0}
                  max={90}
                  step={2}
                  value={Math.round((draft.cinematic?.scrimDimOpacity ?? 0.35) * 100)}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.cinematic = { ...(p.cinematic || {}), scrimDimOpacity: v / 100 };
                    })}
                />
                <NumberInput
                  label="Outro Dim"
                  unit="%"
                  min={0}
                  max={95}
                  step={2}
                  value={Math.round((draft.cinematic?.outroDimOpacity ?? 0.55) * 100)}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.cinematic = { ...(p.cinematic || {}), outroDimOpacity: v / 100 };
                    })}
                />
                <NumberInput
                  label="Outro Blur"
                  unit="px"
                  min={0}
                  max={24}
                  step={1}
                  value={draft.cinematic?.outroBlurPx ?? 4}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.cinematic = { ...(p.cinematic || {}), outroBlurPx: v };
                    })}
                />
                <NumberInput
                  label="Outro Duration"
                  unit="s"
                  min={1}
                  max={10}
                  step={0.5}
                  precision={1}
                  value={draft.cinematic?.outroDurationSec ?? 3.5}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.cinematic = { ...(p.cinematic || {}), outroDurationSec: v };
                    })}
                />
                <NumberInput
                  label="Target Scene Len"
                  unit="s"
                  min={1}
                  max={15}
                  step={0.5}
                  precision={1}
                  value={draft.cinematic?.targetSceneSec ?? 3.5}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.cinematic = { ...(p.cinematic || {}), targetSceneSec: v };
                    })}
                />
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label class="flex items-center justify-between px-3 py-2 rounded-lg bg-[#161923] border border-white/8 cursor-pointer">
                  <span class="text-zinc-200">Auto-Append Brand Outro on SRT Bootstrap</span>
                  <input
                    type="checkbox"
                    class="accent-amber-400"
                    checked={Boolean(draft.cinematic?.autoAppendOutro)}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.cinematic = {
                          ...(p.cinematic || {}),
                          autoAppendOutro: (e.currentTarget as HTMLInputElement).checked
                        };
                      })}
                  />
                </label>

                <label class="flex items-center justify-between px-3 py-2 rounded-lg bg-[#161923] border border-white/8 cursor-pointer">
                  <span class="text-zinc-200">Transparent Outro Over Last Video</span>
                  <input
                    type="checkbox"
                    class="accent-amber-400"
                    checked={Boolean(draft.cinematic?.outroTransparentBg)}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.cinematic = {
                          ...(p.cinematic || {}),
                          outroTransparentBg: (e.currentTarget as HTMLInputElement).checked
                        };
                      })}
                  />
                </label>
              </div>
            </section>

          <!-- TAB 3: TYPOGRAPHY -->
          {:else if activeTab === "typography"}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div class="space-y-1.5">
                <span class="text-zinc-300 font-medium block">Display / Headline Arabic Font</span>
                <FontPicker
                  size="sm"
                  value={draft.typography.displayAr}
                  families={editor.availableFontFamilies}
                  onImport={() => pickWorkspaceAsset("fonts")}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.typography.displayAr = v;
                    })}
                />
              </div>

              <div class="space-y-1.5">
                <span class="text-zinc-300 font-medium block">Body / Caption Font</span>
                <FontPicker
                  size="sm"
                  value={draft.typography.bodyUi}
                  families={editor.availableFontFamilies}
                  onImport={() => pickWorkspaceAsset("fonts")}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.typography.bodyUi = v;
                    })}
                />
              </div>

              <div class="space-y-1.5">
                <span class="text-zinc-300 font-medium block">Fallback Display Font</span>
                <FontPicker
                  size="sm"
                  value={draft.typography.fallbackDisplayAr || "Amiri"}
                  families={editor.availableFontFamilies}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.typography.fallbackDisplayAr = v;
                    })}
                />
              </div>

              <div class="space-y-1.5">
                <span class="text-zinc-300 font-medium block">Monospace / Tech Font</span>
                <FontPicker
                  size="sm"
                  value={draft.typography.monoTech || "JetBrains Mono"}
                  families={editor.availableFontFamilies}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.typography.monoTech = v;
                    })}
                />
              </div>
            </div>

            <div class="grid grid-cols-2 md:grid-cols-4 gap-3 pt-4 border-t border-white/8">
              <div class="space-y-1">
                <span class="text-[11px] text-zinc-400 block">Caption Weight</span>
                <Select
                  size="xs"
                  value={String(draft.captions.fontWeight ?? 700)}
                  options={WEIGHT_OPTIONS}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.captions.fontWeight = Number(v);
                    })}
                />
              </div>
              <NumberInput
                label="Line Height"
                min={0.95}
                max={2.0}
                step={0.05}
                precision={2}
                value={draft.captions.lineHeight ?? 1.38}
                onchange={(v) =>
                  mutateDraft((p) => {
                    p.captions.lineHeight = v;
                  })}
              />
              <NumberInput
                label="Letter Spacing"
                unit="px"
                min={-4}
                max={16}
                step={0.5}
                precision={1}
                value={draft.captions.letterSpacing ?? 0}
                onchange={(v) =>
                  mutateDraft((p) => {
                    p.captions.letterSpacing = v;
                  })}
              />
              <div class="flex items-end">
                <label class="w-full h-7 px-2.5 rounded-md bg-[#151821] border border-white/12 flex items-center justify-between cursor-pointer">
                  <span class="text-[11px] text-zinc-300">Uppercase</span>
                  <input
                    type="checkbox"
                    class="accent-amber-400"
                    checked={Boolean(draft.captions.uppercase)}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.captions.uppercase = (e.currentTarget as HTMLInputElement).checked;
                      })}
                  />
                </label>
              </div>
            </div>

            <!-- Live Arabic Font Specimen -->
            <div class="p-4 rounded-xl bg-[#161923] border border-white/10 space-y-2">
              <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                Live Typography Specimen ({editor.availableFontFamilies.length} Fonts Loaded)
              </div>
              <div
                class="text-2xl text-white rtl-input text-right leading-relaxed"
                style:font-family={`"${draft.typography.displayAr}", sans-serif`}
                style:font-weight={draft.captions.fontWeight ?? 700}
              >
                {draft.nameAr || "إطار — عناوين عربية واضحة وعصرية"}
              </div>
              <div
                class="text-base text-zinc-300 rtl-input text-right leading-relaxed"
                style:font-family={`"${draft.typography.bodyUi}", sans-serif`}
              >
                نص الترجمة التفاعلية بخط {draft.typography.bodyUi} — Arabic &amp; English Bilingual Studio
              </div>
            </div>

          <!-- TAB 4: CAPTIONS & ZONE -->
          {:else if activeTab === "captions"}
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div class="space-y-1">
                <span class="text-[11px] text-zinc-400 block">Caption Style</span>
                <Select
                  size="sm"
                  value={draft.captions.style}
                  options={CAPTION_STYLE_OPTIONS}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.captions.style = v as CaptionStyle;
                    })}
                />
              </div>
              <div class="space-y-1">
                <span class="text-[11px] text-zinc-400 block">Highlight Mode</span>
                <Select
                  size="sm"
                  value={draft.captions.highlightMode || "color"}
                  options={HIGHLIGHT_MODE_OPTIONS}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.captions.highlightMode = v as CaptionHighlightMode;
                    })}
                />
              </div>
              <div class="space-y-1">
                <span class="text-[11px] text-zinc-400 block">Beat Animation</span>
                <Select
                  size="sm"
                  value={draft.captions.animation || "fade-slide"}
                  options={ANIMATION_OPTIONS}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.captions.animation = v as CaptionAnimationMode;
                    })}
                />
              </div>
            </div>

            <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
              <NumberInput
                label="9:16 Font Size"
                unit="px"
                min={20}
                max={160}
                step={2}
                value={draft.captions.fontSize9x16}
                onchange={(v) =>
                  mutateDraft((p) => {
                    p.captions.fontSize9x16 = v;
                  })}
              />
              <NumberInput
                label="16:9 Font Size"
                unit="px"
                min={18}
                max={120}
                step={2}
                value={draft.captions.fontSize16x9}
                onchange={(v) =>
                  mutateDraft((p) => {
                    p.captions.fontSize16x9 = v;
                  })}
              />
              <NumberInput
                label="Max Words / Beat"
                min={1}
                max={14}
                step={1}
                value={draft.captions.maxWordsPerBeat ?? 5}
                onchange={(v) =>
                  mutateDraft((p) => {
                    p.captions.maxWordsPerBeat = v;
                  })}
              />
              <NumberInput
                label="Outline Stroke"
                unit="px"
                min={0}
                max={18}
                step={1}
                value={draft.captions.strokeWidth ?? 0}
                onchange={(v) =>
                  mutateDraft((p) => {
                    p.captions.strokeWidth = v;
                  })}
              />
              <NumberInput
                label="Shadow Blur"
                unit="px"
                min={0}
                max={60}
                step={2}
                value={draft.captions.shadowBlur ?? 18}
                onchange={(v) =>
                  mutateDraft((p) => {
                    p.captions.shadowBlur = v;
                  })}
              />
              <NumberInput
                label="Shadow Opacity"
                unit="%"
                min={0}
                max={100}
                step={5}
                value={Math.round((draft.captions.shadowOpacity ?? 0.82) * 100)}
                onchange={(v) =>
                  mutateDraft((p) => {
                    p.captions.shadowOpacity = v / 100;
                  })}
              />
              <NumberInput
                label="Box Radius"
                unit="px"
                min={0}
                max={48}
                step={2}
                value={draft.captions.pillRadius ?? 12}
                onchange={(v) =>
                  mutateDraft((p) => {
                    p.captions.pillRadius = v;
                  })}
              />
              <NumberInput
                label="Box Padding X"
                unit="px"
                min={8}
                max={96}
                step={2}
                value={draft.captions.pillPaddingX ?? 32}
                onchange={(v) =>
                  mutateDraft((p) => {
                    p.captions.pillPaddingX = v;
                  })}
              />
            </div>

            <!-- Caption Colors -->
            <div class="grid grid-cols-3 md:grid-cols-6 gap-2.5 pt-3 border-t border-white/8">
              <label class="space-y-1">
                <span class="text-[10px] text-zinc-400 block truncate">Text</span>
                <input
                  type="color"
                  class="w-full h-8 rounded bg-zinc-900 border border-white/15 cursor-pointer"
                  value={draft.captions.pillText.startsWith("#") ? draft.captions.pillText : "#FAF4E8"}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.captions.pillText = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>
              <label class="space-y-1">
                <span class="text-[10px] text-zinc-400 block truncate">Upcoming</span>
                <input
                  type="color"
                  class="w-full h-8 rounded bg-zinc-900 border border-white/15 cursor-pointer"
                  value={(draft.captions.upcomingText || "#837C71").startsWith("#") ? draft.captions.upcomingText || "#837C71" : "#837C71"}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.captions.upcomingText = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>
              <label class="space-y-1">
                <span class="text-[10px] text-zinc-400 block truncate">Box Bg</span>
                <input
                  type="color"
                  class="w-full h-8 rounded bg-zinc-900 border border-white/15 cursor-pointer"
                  value={draft.captions.pillBg.startsWith("#") ? draft.captions.pillBg : "#141413"}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.captions.pillBg = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>
              <label class="space-y-1">
                <span class="text-[10px] text-zinc-400 block truncate">Highlight Bg</span>
                <input
                  type="color"
                  class="w-full h-8 rounded bg-zinc-900 border border-white/15 cursor-pointer"
                  value={draft.captions.highlightBg.startsWith("#") ? draft.captions.highlightBg : "#F5C518"}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.captions.highlightBg = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>
              <label class="space-y-1">
                <span class="text-[10px] text-zinc-400 block truncate">Highlight Ink</span>
                <input
                  type="color"
                  class="w-full h-8 rounded bg-zinc-900 border border-white/15 cursor-pointer"
                  value={draft.captions.highlightText.startsWith("#") ? draft.captions.highlightText : "#F5C518"}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.captions.highlightText = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>
              <label class="space-y-1">
                <span class="text-[10px] text-zinc-400 block truncate">Stroke</span>
                <input
                  type="color"
                  class="w-full h-8 rounded bg-zinc-900 border border-white/15 cursor-pointer"
                  value={draft.captions.strokeColor.startsWith("#") ? draft.captions.strokeColor : "#0C0C0B"}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.captions.strokeColor = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>
            </div>

            <!-- Caption Zone Position -->
            <div class="p-3.5 rounded-xl bg-[#161923] border border-white/10 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-zinc-200 font-medium">
                  Caption Zone ({previewFormat === "9x16" ? "9:16 Portrait" : "16:9 Widescreen"})
                </span>
                <div class="flex items-center gap-1">
                  {#each ([
                    { id: "top", label: "Top" },
                    { id: "center", label: "Center" },
                    { id: "lower-third", label: "Lower 3rd" },
                    { id: "bottom", label: "Bottom" }
                  ] as const) as pos}
                    <button
                      type="button"
                      class="px-2 py-0.5 rounded bg-white/6 hover:bg-amber-400/20 hover:text-amber-200 text-[10px] text-zinc-300 cursor-pointer transition"
                      onclick={() => applyZonePreset(pos.id)}
                    >
                      {pos.label}
                    </button>
                  {/each}
                </div>
              </div>

              <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
                <NumberInput
                  label="Top (Y)"
                  unit="px"
                  min={0}
                  max={1900}
                  step={10}
                  value={currentZone.top}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      if (previewFormat === "9x16") {
                        p.captions.zone9x16 = { ...currentZone, top: v };
                      } else {
                        p.captions.zone16x9 = { ...currentZone, top: v };
                      }
                    })}
                />
                <NumberInput
                  label="Left (X)"
                  unit="px"
                  min={0}
                  max={1600}
                  step={10}
                  value={currentZone.left}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      if (previewFormat === "9x16") {
                        p.captions.zone9x16 = { ...currentZone, left: v };
                      } else {
                        p.captions.zone16x9 = { ...currentZone, left: v };
                      }
                    })}
                />
                <NumberInput
                  label="Width"
                  unit="px"
                  min={240}
                  max={1920}
                  step={20}
                  value={currentZone.width}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      if (previewFormat === "9x16") {
                        p.captions.zone9x16 = { ...currentZone, width: v };
                      } else {
                        p.captions.zone16x9 = { ...currentZone, width: v };
                      }
                    })}
                />
                <NumberInput
                  label="Height"
                  unit="px"
                  min={80}
                  max={1200}
                  step={10}
                  value={currentZone.height}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      if (previewFormat === "9x16") {
                        p.captions.zone9x16 = { ...currentZone, height: v };
                      } else {
                        p.captions.zone16x9 = { ...currentZone, height: v };
                      }
                    })}
                />
              </div>
            </div>

          <!-- TAB 5: COLORS & CANVAS -->
          {:else if activeTab === "colors"}
            <section class="space-y-3">
              <div class="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                Brand Color Palette
              </div>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {#each ([
                  ["accentPrimary", "Accent Primary"],
                  ["accentSecondary", "Accent Secondary"],
                  ["carbon", "Dark Canvas"],
                  ["carbonElevated", "Dark Card"],
                  ["paper", "Light Canvas"],
                  ["paperCard", "Paper Card"],
                  ["inkOnDark", "Ink on Dark"],
                  ["inkOnLight", "Ink on Light"]
                ] as const) as [key, label]}
                  <label class="p-2 rounded-lg bg-[#161923] border border-white/8 flex items-center justify-between gap-2 cursor-pointer">
                    <div class="min-w-0">
                      <div class="text-[11px] text-zinc-300 truncate">{label}</div>
                      <div class="text-[10px] text-zinc-500 mono-num">{draft.color[key]}</div>
                    </div>
                    <input
                      type="color"
                      class="w-9 h-7 rounded bg-zinc-900 border border-white/15 cursor-pointer shrink-0"
                      value={draft.color[key].startsWith("#") ? draft.color[key] : "#0C0C0B"}
                      oninput={(e) => {
                        const val = (e.currentTarget as HTMLInputElement).value;
                        mutateDraft((p) => {
                          p.color[key] = val;
                        });
                      }}
                    />
                  </label>
                {/each}
              </div>
            </section>

            <section class="space-y-3 pt-4 border-t border-white/8">
              <div class="flex items-center justify-between">
                <span class="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                  Background Texture & Effects
                </span>
                <button
                  type="button"
                  class="px-2 py-1 rounded bg-white/6 hover:bg-amber-400/20 border border-white/10 text-[11px] text-zinc-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                  onclick={() => pickWorkspaceAsset("textures")}
                >
                  <Plus class="w-3 h-3" />
                  <span>Import Texture</span>
                </button>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div class="space-y-1">
                  <span class="text-[11px] text-zinc-400 block">Primary Texture</span>
                  <Select
                    size="sm"
                    value={draft.background.texture || ""}
                    options={textureOptions}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.background.texture = v || undefined;
                      })}
                  />
                </div>
                <NumberInput
                  label="Texture Opacity"
                  unit="%"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round((draft.background.textureOpacity ?? 0.35) * 100)}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.background.textureOpacity = v / 100;
                    })}
                />
              </div>

              <div class="grid grid-cols-2 md:grid-cols-4 gap-2">
                {#each ([
                  ["fullBackground", "Full Opaque Tex"],
                  ["vignette", "Vignette"],
                  ["ribbedBoard", "Ribbed Board"],
                  ["halftoneGrid", "Halftone Grid"]
                ] as const) as [field, lbl]}
                  <label class="px-2.5 py-2 rounded-lg bg-[#161923] border border-white/8 flex items-center justify-between cursor-pointer">
                    <span class="text-[11px] text-zinc-300">{lbl}</span>
                    <input
                      type="checkbox"
                      class="accent-amber-400"
                      checked={Boolean(draft.background[field])}
                      onchange={(e) =>
                        mutateDraft((p) => {
                          p.background[field] = (e.currentTarget as HTMLInputElement).checked;
                        })}
                    />
                  </label>
                {/each}
              </div>

              <div class="grid grid-cols-2 gap-3 pt-2">
                <label class="px-3 py-2 rounded-lg bg-[#161923] border border-white/8 flex items-center justify-between cursor-pointer">
                  <span class="text-zinc-300">Show Evidence Progress Bar</span>
                  <input
                    type="checkbox"
                    class="accent-amber-400"
                    checked={Boolean(draft.board?.showProgressBar)}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.board = {
                          ...(p.board || {}),
                          showProgressBar: (e.currentTarget as HTMLInputElement).checked
                        };
                      })}
                  />
                </label>
                <NumberInput
                  label="Polaroid Stack Depth"
                  min={1}
                  max={5}
                  step={1}
                  value={draft.board?.stackDepth ?? 3}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.board = { ...(p.board || {}), stackDepth: v };
                    })}
                />
              </div>
            </section>

            <!-- Safe Zones -->
            <section class="space-y-3 pt-4 border-t border-white/8">
              <div class="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                Safe Zone Margins ({previewFormat})
              </div>
              <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
                {#each (["top", "bottom", "left", "right"] as const) as edge}
                  <NumberInput
                    label={edge.charAt(0).toUpperCase() + edge.slice(1)}
                    unit="px"
                    min={0}
                    max={800}
                    step={8}
                    value={draft.safeZones[previewFormat][edge]}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.safeZones[previewFormat][edge] = v;
                      })}
                  />
                {/each}
              </div>
            </section>

          <!-- TAB 6: AUDIO DEFAULTS -->
          {:else if activeTab === "audio"}
            <section class="space-y-4">
              <div class="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                Default Background Music ({editor.workspace?.music.length ?? 0} Tracks Available)
              </div>

              <div class="flex items-center gap-2">
                <Select
                  size="sm"
                  value={draft.audio?.defaultBgm || ""}
                  options={bgmOptions}
                  class="flex-1 min-w-0"
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.audio = { ...(p.audio || {}), defaultBgm: v };
                    })}
                />
                <button
                  type="button"
                  disabled={!activeBgmPath}
                  class="px-3 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 transition cursor-pointer disabled:opacity-35 shrink-0 {isPlayingBgmPreview
                    ? 'bg-amber-400 text-zinc-950 border-amber-300 font-semibold'
                    : 'bg-white/6 hover:bg-amber-400/20 text-zinc-200 border-white/12'}"
                  onclick={() =>
                    editor.toggleAudioPreview(activeBgmPath, Math.max(0.35, draft?.audio?.bgmIntroOutroVolume ?? 0.5))}
                >
                  {#if isPlayingBgmPreview}
                    <Square class="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  {:else}
                    <Play class="w-3 h-3 fill-current" />
                    <span>Audition</span>
                  {/if}
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-amber-400/20 border border-white/12 text-zinc-200 text-xs flex items-center gap-1 cursor-pointer shrink-0"
                  onclick={() => pickWorkspaceAsset("music")}
                >
                  <Plus class="w-3.5 h-3.5" />
                  <span>Import</span>
                </button>
              </div>

              <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
                <NumberInput
                  label="BGM Under VO"
                  unit="%"
                  min={0}
                  max={100}
                  step={2}
                  value={Math.round((draft.audio?.bgmUnderVoVolume ?? 0.18) * 100)}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.audio = { ...(p.audio || {}), bgmUnderVoVolume: v / 100 };
                    })}
                />
                <NumberInput
                  label="BGM Intro/Outro"
                  unit="%"
                  min={0}
                  max={100}
                  step={2}
                  value={Math.round((draft.audio?.bgmIntroOutroVolume ?? 0.42) * 100)}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.audio = { ...(p.audio || {}), bgmIntroOutroVolume: v / 100 };
                    })}
                />
                <NumberInput
                  label="VO Target LUFS"
                  unit="dB"
                  min={-28}
                  max={-6}
                  step={0.5}
                  precision={1}
                  value={draft.audio?.voTargetLufs ?? -15}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.audio = { ...(p.audio || {}), voTargetLufs: v };
                    })}
                />
                <NumberInput
                  label="VO True Peak"
                  unit="dB"
                  min={-6}
                  max={0}
                  step={0.1}
                  precision={1}
                  value={draft.audio?.voTruePeakDb ?? -1.5}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.audio = { ...(p.audio || {}), voTruePeakDb: v };
                    })}
                />
              </div>
            </section>

            <section class="space-y-4 pt-4 border-t border-white/8">
              <div class="flex items-center justify-between">
                <span class="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                  Default Transition SFX ({editor.workspace?.sfx.length ?? 0} Clips Available)
                </span>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    class="accent-amber-400"
                    checked={Boolean(draft.audio?.enableSfx)}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.audio = {
                          ...(p.audio || {}),
                          enableSfx: (e.currentTarget as HTMLInputElement).checked
                        };
                      })}
                  />
                  <span class="text-xs text-zinc-200">Enable SFX by default</span>
                </label>
              </div>

              <div class="flex items-center gap-2">
                <Select
                  size="sm"
                  value={currentSfxName}
                  options={sfxOptions}
                  class="flex-1 min-w-0"
                  onchange={(v) => {
                    mutateDraft((p) => {
                      p.audio = { ...(p.audio || {}), defaultSfx: v ? [v] : [] };
                    });
                    if (v) editor.previewSfx(v);
                  }}
                />
                <button
                  type="button"
                  disabled={!editor.resolveSfxPath(currentSfxName || "auto")}
                  class="px-3 py-1.5 rounded-lg bg-white/6 hover:bg-amber-400/20 border border-white/12 text-zinc-200 text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-35 shrink-0"
                  onclick={() => editor.previewSfx(currentSfxName || "auto")}
                >
                  <Volume2 class="w-3.5 h-3.5 text-amber-300" />
                  <span>Play</span>
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-amber-400/20 border border-white/12 text-zinc-200 text-xs flex items-center gap-1 cursor-pointer shrink-0"
                  onclick={() => pickWorkspaceAsset("sfx")}
                >
                  <Plus class="w-3.5 h-3.5" />
                  <span>Import</span>
                </button>
              </div>

              <div class="max-w-[200px]">
                <NumberInput
                  label="Default SFX Volume"
                  unit="%"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round((draft.audio?.sfxVolume ?? 0.45) * 100)}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.audio = { ...(p.audio || {}), sfxVolume: v / 100 };
                    })}
                />
              </div>
            </section>
          {/if}
        </div>
      </div>
    {/if}

    <!-- Column 3: Live Canvas Preview -->
    <aside class="w-[340px] xl:w-[410px] shrink-0 bg-[#0b0d12] border-l border-white/10 flex flex-col overflow-hidden">
      <div class="px-3.5 py-2.5 bg-[#101219] border-b border-white/8 flex items-center justify-between gap-2 shrink-0">
        <div class="flex items-center bg-[#181b25] rounded-md p-0.5 border border-white/10 text-[11px]">
          <button
            type="button"
            class="px-2 py-0.5 rounded flex items-center gap-1 cursor-pointer transition {previewFormat === '9x16'
              ? 'bg-amber-400 text-zinc-950 font-semibold'
              : 'text-zinc-400 hover:text-white'}"
            onclick={() => (previewFormat = "9x16")}
          >
            <Smartphone class="w-3 h-3" />
            <span>9:16</span>
          </button>
          <button
            type="button"
            class="px-2 py-0.5 rounded flex items-center gap-1 cursor-pointer transition {previewFormat === '16x9'
              ? 'bg-amber-400 text-zinc-950 font-semibold'
              : 'text-zinc-400 hover:text-white'}"
            onclick={() => (previewFormat = "16x9")}
          >
            <Monitor class="w-3 h-3" />
            <span>16:9</span>
          </button>
        </div>

        <Select
          size="xs"
          value={previewSceneType}
          options={PREVIEW_SCENE_OPTIONS}
          fullWidth={false}
          minMenuWidth={150}
          onchange={(v) => (previewSceneType = v as PreviewScenePreset)}
        />

        <button
          type="button"
          class="p-1.5 rounded border cursor-pointer transition {previewShowSafeZones
            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
            : 'bg-white/5 text-zinc-400 border-transparent hover:text-white'}"
          onclick={() => (previewShowSafeZones = !previewShowSafeZones)}
          title="Toggle safe zones overlay"
        >
          <Shield class="w-3.5 h-3.5" />
        </button>
      </div>

      <!-- Canvas Stage -->
      <div class="flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden">
        <div
          class="relative shadow-2xl shadow-black/80 ring-1 ring-white/12 rounded-lg overflow-hidden bg-black flex items-center justify-center"
          style:aspect-ratio={previewFormat === "9x16" ? "9 / 16" : "16 / 9"}
          style:height={previewFormat === "9x16" ? "100%" : "auto"}
          style:width={previewFormat === "16x9" ? "100%" : "auto"}
          style:max-width="100%"
          style:max-height="100%"
        >
          <canvas bind:this={previewCanvasEl} class="w-full h-full block"></canvas>
        </div>
      </div>

      <!-- Live Sample Text Controls -->
      <div class="p-3 bg-[#101219] border-t border-white/8 space-y-2 shrink-0 text-xs">
        <label class="space-y-1 block">
          <span class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
            Preview Sample Caption
          </span>
          <input
            type="text"
            class="w-full bg-[#171a23] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white rtl-input outline-none focus:border-amber-400"
            bind:value={sampleCaptionText}
          />
        </label>
        <label class="space-y-1 block">
          <span class="text-[10px] text-zinc-500">Highlighted Word</span>
          <input
            type="text"
            class="w-full bg-[#171a23] border border-white/10 rounded-md px-2.5 py-1 text-xs text-amber-200 rtl-input outline-none focus:border-amber-400"
            bind:value={sampleHighlightWord}
          />
        </label>
      </div>
    </aside>
  </div>
</div>

<!-- Create New Profile Modal -->
{#if newModalOpen}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div
    class="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget) newModalOpen = false;
    }}
  >
    <div class="w-full max-w-md bg-[#141720] border border-white/14 rounded-2xl shadow-2xl overflow-hidden">
      <div class="px-5 py-3.5 border-b border-white/8 bg-[#10131a] flex items-center justify-between">
        <h2 class="text-sm font-bold text-white">Create New Brand Profile</h2>
        <button
          type="button"
          class="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
          onclick={() => (newModalOpen = false)}
        >
          <X class="w-4 h-4" />
        </button>
      </div>
      <div class="p-5 space-y-4 text-xs">
        <label class="space-y-1.5 block">
          <span class="text-zinc-300 font-medium">Profile Name</span>
          <input
            type="text"
            placeholder="e.g. Arabic History Shorts"
            class="w-full bg-[#0d0f15] border border-white/14 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
            bind:value={newProfileName}
            onkeydown={(e) => e.key === "Enter" && createNewFromModal()}
          />
        </label>

        <div class="space-y-2">
          <span class="text-zinc-300 font-medium block">Start From Preset</span>
          <div class="space-y-1.5">
            {#each STARTER_PRESETS as preset (preset.id)}
              <button
                type="button"
                class="w-full p-2.5 rounded-xl border text-left transition cursor-pointer {newPresetKey === preset.id
                  ? 'bg-amber-400/12 border-amber-400/75 text-white'
                  : 'bg-[#0e1017] border-white/10 text-zinc-400 hover:border-white/20'}"
                onclick={() => (newPresetKey = preset.id)}
              >
                <div class="text-xs font-semibold text-zinc-100">{preset.label}</div>
                <div class="text-[11px] text-zinc-400 mt-0.5">{preset.desc}</div>
              </button>
            {/each}
          </div>
        </div>
      </div>
      <div class="px-5 py-3 bg-[#10131a] border-t border-white/8 flex justify-end gap-2">
        <button
          type="button"
          class="px-3.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-xs text-zinc-300 cursor-pointer"
          onclick={() => (newModalOpen = false)}
        >
          Cancel
        </button>
        <button
          type="button"
          class="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs cursor-pointer"
          onclick={createNewFromModal}
        >
          Create Draft
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- Delete Profile Confirmation Modal -->
{#if deleteConfirmId}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div
    class="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget) deleteConfirmId = null;
    }}
  >
    <div class="w-full max-w-sm bg-[#141720] border border-white/14 rounded-2xl shadow-2xl overflow-hidden">
      <div class="p-5 space-y-2 text-xs">
        <h3 class="text-sm font-bold text-white">Delete Brand Profile?</h3>
        <p class="text-zinc-400 leading-relaxed">
          Are you sure you want to permanently delete <span class="text-zinc-200 mono-num">{deleteConfirmId}.json</span>?
        </p>
      </div>
      <div class="px-5 py-3 bg-[#10131a] border-t border-white/8 flex justify-end gap-2">
        <button
          type="button"
          class="px-3 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-xs text-zinc-300 cursor-pointer"
          onclick={() => (deleteConfirmId = null)}
        >
          Cancel
        </button>
        <button
          type="button"
          class="px-3.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-semibold text-xs cursor-pointer"
          onclick={confirmDeleteProfile}
        >
          Delete
        </button>
      </div>
    </div>
  </div>
{/if}
