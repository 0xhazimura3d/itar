<script lang="ts">
  import { open } from "@tauri-apps/plugin-dialog";
  import {
    ArrowLeft,
    Check,
    Copy,
    Download,
    Film,
    Frame,
    Image as ImageIcon,
    Layers,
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
    Square,
    Tag,
    Trash2,
    Type,
    Upload,
    Volume2,
    X
  } from "lucide-svelte";
  import { api } from "../api";
  import {
    CAPTION_ANIMATION_OPTIONS,
    contrastingHighlightInk,
    isWordHighlightEnabled
  } from "../captionStyle";
  import { editor } from "../editor.svelte";
  import {
    createProfileFromRecipe,
    createSamplePosterThumbnailPreset,
    DEFAULT_EVIDENCE_WALL_CONFIG,
    DEFAULT_OUTRO_SOCIALS_CONFIG,
    DEFAULT_PERSISTENT_TITLE_CONFIG,
    normalizeProfile,
    PROFILE_STARTER_RECIPES,
    type ProfileStarterRecipeId
  } from "../profileModel";
  import { renderFrame, type RenderContextData } from "../renderer/canvasRenderer";
  import { MediaCache } from "../renderer/mediaCache";
  import {
    SOCIAL_ANIMATION_OPTIONS,
    SOCIAL_LAYOUT_OPTIONS,
    SOCIAL_PLATFORM_MAP,
    SOCIAL_PLATFORMS,
    SOCIAL_STYLE_OPTIONS
  } from "../renderer/socialIcons";
  import { buildTimedWords } from "../srt";
  import type {
    BrandLogoMode,
    BrandLogoPosition,
    BrandProfile,
    CaptionAnimationMode,
    CaptionHighlightMode,
    CaptionStyle,
    EvidenceWallPattern,
    EvidenceWallSurface,
    EvidenceWallThreadMode,
    MotionPreset,
    OutroSocialConfig,
    PersistentTitlePosition,
    ProfileCornerTagConfig,
    ProfileMediaFramingMode,
    ProfileOutroMode,
    ProfileScrimStyle,
    SceneType,
    SocialIconAnimation,
    SocialIconLayout,
    SocialIconStyle,
    SocialPlatformId,
    Storyboard,
    ThumbnailBgMode,
    ThumbnailCardFrameStyle,
    ThumbnailHighlightStyle,
    ThumbnailLayout,
    ThumbnailScrimStyle,
    TransitionType
  } from "../types";
  import FontPicker from "./ui/FontPicker.svelte";
  import NumberInput from "./ui/NumberInput.svelte";
  import Select, { type SelectOption } from "./ui/Select.svelte";
  import SystemBanners from "./ui/SystemBanners.svelte";
  import WindowControls from "./ui/WindowControls.svelte";
  import { handleTitlebarMouseDown, windowChrome } from "../windowChrome.svelte";

  type SectionTab =
    | "identity"
    | "stage"
    | "hud"
    | "captions"
    | "motion"
    | "thumbnail"
    | "audio";

  type PreviewMode = "video-frame" | "brand-outro" | "thumbnail" | "quote-card" | "stat-callout";

  const FRAMING_MODE_OPTIONS: SelectOption[] = [
    { value: "full-bleed", label: "Full-Bleed Footage" },
    { value: "framed-card", label: "Framed Rounded Card" },
    { value: "polaroid", label: "Evidence Polaroid Stack" },
    { value: "evidence-wall", label: "Evidence Wall (Red Thread Camera)" },
    { value: "inset", label: "Soft Inset Window" }
  ];

  const WALL_SURFACE_OPTIONS: SelectOption[] = [
    { value: "dark-slate", label: "Dark Detective Slate" },
    { value: "cork", label: "Warm Corkboard" },
    { value: "crimson-board", label: "Crimson Evidence Board" },
    { value: "profile-bg", label: "Profile Backdrop / Texture" }
  ];

  const WALL_PATTERN_OPTIONS: SelectOption[] = [
    { value: "zigzag", label: "Zigzag Detective Wall" },
    { value: "web", label: "Central Investigation Web" },
    { value: "timeline", label: "Chronological Timeline" },
    { value: "diagonal", label: "Diagonal Board Trail" }
  ];

  const WALL_THREAD_MODE_OPTIONS: SelectOption[] = [
    { value: "draw-live", label: "Draw Red Thread Live on Glide" },
    { value: "full-web", label: "Full Connected Web Visible" }
  ];

  const SCRIM_STYLE_OPTIONS: SelectOption[] = [
    { value: "uniform", label: "Uniform Dark Scrim" },
    { value: "bottom-fade", label: "Bottom Gradient Fade" },
    { value: "radial", label: "Radial Vignette" },
    { value: "none", label: "None (Unfiltered)" }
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
    { value: "builtin-montasiron", label: "Built-in Montasiron Calligraphy" }
  ];

  const LOGO_POSITION_OPTIONS: SelectOption[] = [
    { value: "top-center", label: "Top Center" },
    { value: "top-left", label: "Top Left" },
    { value: "top-right", label: "Top Right" },
    { value: "bottom-left", label: "Bottom Left" },
    { value: "bottom-right", label: "Bottom Right" }
  ];

  const CORNER_TAG_POS_OPTIONS: SelectOption[] = [
    { value: "top-right", label: "Top Right" },
    { value: "top-left", label: "Top Left" },
    { value: "bottom-right", label: "Bottom Right" },
    { value: "bottom-left", label: "Bottom Left" }
  ];

  const OUTRO_MODE_OPTIONS: SelectOption[] = [
    { value: "logo-cta", label: "Animated Logo + Title + CTA (Universal)" },
    { value: "builtin-montasiron", label: "Built-in Montasiron Calligraphy" },
    { value: "none", label: "Disabled (No Outro)" }
  ];

  const MOTION_PRESET_OPTIONS: SelectOption[] = [
    { value: "zoom-in-slow", label: "Zoom In Slow" },
    { value: "zoom-in", label: "Zoom In" },
    { value: "zoom-out", label: "Zoom Out" },
    { value: "pan-left", label: "Pan Left" },
    { value: "pan-right", label: "Pan Right" },
    { value: "static", label: "Static" }
  ];

  const TRANSITION_OPTIONS: SelectOption[] = [
    { value: "none", label: "None (Hard Cut)" },
    { value: "crossfade", label: "Crossfade Dissolve" },
    { value: "fade-black", label: "Dip to Black" },
    { value: "slide-left", label: "Slide Left (RTL Push)" },
    { value: "slide-right", label: "Slide Right" },
    { value: "slide-up", label: "Slide Up" },
    { value: "zoom-blur", label: "Zoom Dissolve" },
    { value: "wipe-left", label: "Accent Wipe Left" },
    { value: "flash", label: "Editorial Flash" }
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

  const ANIMATION_OPTIONS: SelectOption[] = [...CAPTION_ANIMATION_OPTIONS];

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

  const PERSISTENT_TITLE_POS_OPTIONS: SelectOption[] = [
    { value: "below-logo", label: "Below Top Logo" },
    { value: "top-center", label: "Top Center" },
    { value: "bottom-center", label: "Bottom Center" },
    { value: "top-left", label: "Top Left" },
    { value: "top-right", label: "Top Right" }
  ];

  const CARD_FRAME_OPTIONS: SelectOption[] = [
    { value: "torn-paper", label: "Torn Paper (4-Sided)" },
    { value: "polaroid", label: "Classic Polaroid" },
    { value: "clean-rounded", label: "Clean Framed Card" },
    { value: "none", label: "Borderless Rounded" }
  ];

  const THUMB_SCRIM_OPTIONS: SelectOption[] = [
    { value: "center-radial", label: "Center Vignette" },
    { value: "bottom-fade", label: "Bottom Gradient" },
    { value: "top-bottom", label: "Top & Bottom Fade" },
    { value: "uniform", label: "Uniform Dim" }
  ];

  const PREVIEW_MODE_OPTIONS: SelectOption[] = [
    { value: "video-frame", label: "Video Frame" },
    { value: "brand-outro", label: "Brand Outro" },
    { value: "thumbnail", label: "Cover Thumbnail" },
    { value: "quote-card", label: "Quote Card" },
    { value: "stat-callout", label: "Stat Callout" }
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
  let newRecipeId = $state<ProfileStarterRecipeId>("cinematic-shorts");
  let deleteConfirmId = $state<string | null>(null);

  // Live preview state
  let previewFormat = $state<"9x16" | "16x9">("9x16");
  let previewMode = $state<PreviewMode>("video-frame");
  let previewShowSafeZones = $state(false);
  let sampleCaptionText = $state("إطار يصنع فيديوهات عربية احترافية بسرعة");
  let sampleHighlightWord = $state("احترافية");
  let previewCanvasEl: HTMLCanvasElement | undefined = $state();
  let previewTick = $state(0);

  const previewCache = new MediaCache(() => {
    previewTick++;
  });

  function loadProfileIntoDraft(profileId: string) {
    const found = profiles.find((p) => p.id === profileId) ?? profiles[0];
    if (!found) return;
    selectedId = found.id;
    draft = normalizeProfile(found);
    isNewDraft = false;
    dirty = false;
  }

  $effect(() => {
    if (profiles.length === 0) return;
    if (!draft && !isNewDraft) {
      const target = editor.profileStudioFocusId || profiles[0].id;
      loadProfileIntoDraft(target);
    }
  });

  // Auto-switch preview when inspecting Thumbnail or Outro tabs for instant visual feedback
  function selectTab(tab: SectionTab) {
    activeTab = tab;
    if (tab === "thumbnail") {
      previewMode = "thumbnail";
    } else if (tab === "motion" && previewMode === "thumbnail") {
      previewMode = "brand-outro";
    } else if ((tab === "stage" || tab === "hud" || tab === "captions") && previewMode !== "video-frame") {
      previewMode = "video-frame";
    }
  }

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

  function mutateDraft(fn: (p: BrandProfile) => void) {
    if (!draft) return;
    fn(draft);
    // Keep mirrored legacy fields synced in real time
    if (draft.hud && draft.cinematic && draft.board && draft.framing && draft.outro && draft.motion) {
      draft.logo = { ...draft.hud.logo };
      draft.layout =
        draft.framing.mode === "polaroid"
          ? "evidence-board"
          : draft.framing.mode === "framed-card"
            ? "editorial"
            : "cinematic-video";
      draft.cinematic.showTopLogo = draft.hud.logo.mode !== "none";
      draft.cinematic.scrimDimOpacity = draft.framing.scrimOpacity;
      draft.cinematic.outroBlurPx = draft.outro.blurPx;
      draft.cinematic.outroDimOpacity = draft.outro.dimOpacity;
      draft.cinematic.outroDurationSec = draft.outro.durationSec;
      draft.cinematic.autoAppendOutro = draft.outro.autoAppend;
      draft.cinematic.outroTransparentBg = draft.outro.transparentBg;
      draft.cinematic.targetSceneSec = draft.motion.targetSceneSec;
      draft.board.showProgressBar = draft.hud.progressBar.enabled;
      draft.board.stackDepth = draft.framing.stackDepth;
    }
    dirty = true;
  }

  function mutateDraftSocials(fn: (s: OutroSocialConfig) => void) {
    mutateDraft((p) => {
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

  function toggleDraftSocialPlatform(platform: SocialPlatformId) {
    mutateDraftSocials((s) => {
      if (s.items.some((it) => it.platform === platform)) {
        s.items = s.items.filter((it) => it.platform !== platform);
      } else {
        s.items = [...s.items, { platform }];
      }
    });
  }

  function updateDraftSocialHandle(platform: SocialPlatformId, handle: string) {
    mutateDraftSocials((s) => {
      s.items = s.items.map((it) => (it.platform === platform ? { ...it, handle } : it));
    });
  }

  function mutateDraftPersistentTitle(
    fn: (pt: NonNullable<NonNullable<BrandProfile["hud"]>["persistentTitle"]>) => void
  ) {
    mutateDraft((p) => {
      if (!p.hud) return;
      if (!p.hud.persistentTitle) {
        p.hud.persistentTitle = { ...DEFAULT_PERSISTENT_TITLE_CONFIG };
      }
      fn(p.hud.persistentTitle);
    });
  }

  function createNewFromModal() {
    const id = uniqueProfileId(newProfileName.trim() || newRecipeId);
    const created = createProfileFromRecipe(newRecipeId, id, newProfileName.trim() || "Custom Profile");
    draft = created;
    selectedId = created.id;
    isNewDraft = true;
    dirty = true;
    newModalOpen = false;
    newProfileName = "";
    activeTab = "identity";
    previewMode = "video-frame";
  }

  function duplicateCurrent() {
    if (!draft) return;
    const copy = normalizeProfile(draft);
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
      if (draft.audio.defaultBgm && editor.resolveBgmPath(draft.audio.defaultBgm)) {
        patch.bgmFile = draft.audio.defaultBgm;
        patch.enableBgm = true;
      }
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
    const json = JSON.stringify(normalizeProfile(draft), null, 2);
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
      const parsed = JSON.parse(text) as Partial<BrandProfile>;
      if (!parsed || typeof parsed !== "object" || !parsed.name) {
        editor.errorMessage = "Invalid profile JSON file";
        return;
      }
      const normalized = normalizeProfile(parsed);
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
          p.hud!.logo.mode = "custom-image";
          p.hud!.logo.file = last.name;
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
        (p.framing?.mode || "").toLowerCase().includes(q)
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

  // Live Canvas2D Preview Effect (supports Video Frame, Brand Outro, Cover Thumbnail, Quote & Stat!)
  $effect(() => {
    if (!previewCanvasEl || !draft) return;
    void previewTick;
    void editor.fontsLoadedVersion;
    const snapProfile = normalizeProfile($state.snapshot(draft));
    const fmt = previewFormat;
    const sz = snapProfile.safeZones[fmt];
    const width = sz.width || (fmt === "16x9" ? 1920 : 1080);
    const height = sz.height || (fmt === "16x9" ? 1080 : 1920);
    const fps = sz.fps || 30;

    if (previewCanvasEl.width !== width || previewCanvasEl.height !== height) {
      previewCanvasEl.width = width;
      previewCanvasEl.height = height;
    }
    const ctx = previewCanvasEl.getContext("2d");
    if (!ctx) return;

    const capText = sampleCaptionText.trim() || "نص تجريبي للمعاينة المباشرة";
    const sceneType: SceneType =
      previewMode === "brand-outro"
        ? "brand-outro"
        : previewMode === "quote-card"
          ? "quote-card"
          : previewMode === "stat-callout"
            ? "stat-callout"
            : "media-slot";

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
        partBadge: snapProfile.hud?.cornerTag.text || "EP 01",
        brandTitle: snapProfile.nameAr || snapProfile.name,
        brandSubtitle: snapProfile.taglineAr || snapProfile.tagline || snapProfile.handle,
        thumbnail: {
          enabled: true,
          title: capText,
          highlightText: sampleHighlightWord.trim(),
          subtitle: snapProfile.taglineAr || snapProfile.tagline || "معاينة الغلاف الافتراضي للقالب",
          badgeText: snapProfile.hud?.cornerTag.text || "الجزء ١"
        }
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
      scenes:
        snapProfile.framing?.mode === "evidence-wall" && previewMode !== "brand-outro"
          ? [
              {
                id: "preview-scene-1",
                type: "pinned-photo",
                start: 0,
                end: 2.5,
                label: "الشاهد الأول",
                cueText: "بداية الخيط الأول في التحقيق",
                surface: snapProfile.background.defaultSurface || "carbon",
                props: { dateBadge: "1948", stickyNote: "دليل 01", caption: "الشاهد الأول" }
              },
              {
                id: "preview-scene-2",
                type: "pinned-photo",
                start: 2.5,
                end: 5.5,
                label: snapProfile.name,
                cueText: capText,
                surface: snapProfile.background.defaultSurface || "carbon",
                props: { dateBadge: "1967", stickyNote: "دليل 02", caption: snapProfile.nameAr || snapProfile.name }
              },
              {
                id: "preview-scene-3",
                type: "pinned-photo",
                start: 5.5,
                end: 8,
                label: "الوثيقة السرية",
                cueText: "ارتباط الأدلة بالخيط الأحمر",
                surface: snapProfile.background.defaultSurface || "carbon",
                props: { dateBadge: "1973", stickyNote: "دليل 03", caption: "الوثيقة السرية" }
              },
              {
                id: "preview-scene-4",
                type: "pinned-photo",
                start: 8,
                end: 10,
                label: "النتيجة النهائية",
                cueText: "اكتمال الصورة الكبرى",
                surface: snapProfile.background.defaultSurface || "carbon",
                props: { dateBadge: "اليوم", stickyNote: "الخلاصة", caption: "النتيجة النهائية" }
              }
            ]
          : [
              {
                id: "preview-scene-1",
                type: sceneType,
                start: 0,
                end: 10,
                label: snapProfile.name,
                cueText: capText,
                surface: snapProfile.background.defaultSurface || "carbon",
                props: {
                  title: snapProfile.nameAr || snapProfile.name,
                  subtitle: snapProfile.taglineAr || snapProfile.tagline || "معاينة القالب المباشرة",
                  quote: capText,
                  author: snapProfile.nameAr || snapProfile.name,
                  statValue: "98%",
                  statLabel: "دقة العرض وجودة التصدير",
                  caption: capText,
                  showBadge: false
                }
              }
            ],
      captions: [
        {
          id: "cap-preview-prev",
          start: 0,
          end: 2,
          text:
            snapProfile.locale?.primary === "en"
              ? "Previous line fades softly above"
              : "السطر السابق يتلاشى بهدوء للأعلى",
          words: buildTimedWords(
            snapProfile.locale?.primary === "en"
              ? "Previous line fades softly above"
              : "السطر السابق يتلاشى بهدوء للأعلى",
            0,
            2
          )
        },
        {
          id: "cap-preview",
          start: 2,
          end: 7,
          text: capText,
          highlight: sampleHighlightWord.trim(),
          words: buildTimedWords(capText, 2, 7)
        },
        {
          id: "cap-preview-next",
          start: 7,
          end: 10,
          text:
            snapProfile.locale?.primary === "en"
              ? "Next line rises into focus below"
              : "السطر التالي يصعد تدريجياً من الأسفل",
          words: buildTimedWords(
            snapProfile.locale?.primary === "en"
              ? "Next line rises into focus below"
              : "السطر التالي يصعد تدريجياً من الأسفل",
            7,
            10
          )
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
      forceThumbnailPreview: previewMode === "thumbnail",
      isExport: false
    };

    const sampleTime =
      previewMode === "brand-outro"
        ? 3.0
        : snapProfile.framing?.mode === "evidence-wall"
          ? 2.88
          : 3.4;
    renderFrame(ctx, renderData, sampleTime, previewCache);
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

<div class="flex-1 min-h-0 flex flex-col bg-[#141415] text-[#ededed] overflow-hidden select-none">
  <!-- Studio Header (Integrated Titlebar) -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header
    class="h-12 pl-4 {windowChrome.isTauri ? 'pr-0' : 'pr-4'} bg-[#141415] border-b border-[#ededed]/[0.08] flex items-center justify-between gap-3 shrink-0"
    onmousedown={handleTitlebarMouseDown}
  >
    <div class="flex items-center gap-3 min-w-0">
      <button
        type="button"
        class="h-7 px-2.5 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#ededed] flex items-center gap-1.5 transition-colors duration-150 cursor-pointer shrink-0"
        onclick={() => editor.closeProfileStudio()}
      >
        <ArrowLeft class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
        <span>{editor.previousView === "editor" && editor.episode ? "Back to editor" : "Back to home"}</span>
      </button>

      <div class="h-4 w-px bg-[#ededed]/[0.08] shrink-0"></div>

      <div
        class="flex items-center gap-2 min-w-0"
        title="Brand profile studio"
      >
        <h1 class="text-sm font-medium text-[#ededed] truncate">Brand profile studio</h1>
        {#if draft}
          <span class="text-xs mono-num text-[#85858b] hidden sm:inline truncate">
            {draft.id}.json
          </span>
        {/if}
        {#if dirty || isNewDraft}
          <span class="px-1.5 py-0.5 rounded bg-[#232325] border border-[#f0be2e]/40 text-[#f0be2e] text-[11px] font-medium shrink-0">
            {isNewDraft ? "New draft" : "Unsaved"}
          </span>
        {/if}
      </div>
    </div>

    <div class="flex items-center gap-1.5 h-full shrink-0">
      <button
        type="button"
        class="h-7 px-2.5 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#a1a1a6] hover:text-[#ededed] flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
        onclick={importProfileJson}
        title="Import profile JSON"
      >
        <Upload class="w-3.5 h-3.5" strokeWidth={1.6} />
        <span class="hidden lg:inline">Import</span>
      </button>

      <button
        type="button"
        class="h-7 px-2.5 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#a1a1a6] hover:text-[#ededed] flex items-center gap-1.5 transition-colors duration-150 cursor-pointer disabled:opacity-40"
        disabled={!draft}
        onclick={exportProfileJson}
        title="Export profile JSON"
      >
        <Download class="w-3.5 h-3.5" strokeWidth={1.6} />
        <span class="hidden lg:inline">Export</span>
      </button>

      <button
        type="button"
        class="h-7 px-2.5 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#a1a1a6] hover:text-[#ededed] flex items-center gap-1.5 transition-colors duration-150 cursor-pointer disabled:opacity-40"
        disabled={!draft}
        onclick={duplicateCurrent}
        title="Duplicate profile"
      >
        <Copy class="w-3.5 h-3.5" strokeWidth={1.6} />
        <span class="hidden lg:inline">Duplicate</span>
      </button>

      {#if dirty && !isNewDraft}
        <button
          type="button"
          class="h-7 px-2.5 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-xs text-[#a1a1a6] hover:text-[#ededed] flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
          onclick={() => loadProfileIntoDraft(selectedId)}
          title="Discard unsaved changes"
        >
          <RotateCcw class="w-3.5 h-3.5" strokeWidth={1.6} />
          <span>Revert</span>
        </button>
      {/if}

      {#if editor.storyboard && draft}
        <button
          type="button"
          class="h-7 px-2.5 rounded-md bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.12] text-[#ededed] text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
          onclick={applyToCurrentProject}
          title="Save and apply this profile to the open project"
        >
          <Check class="w-3.5 h-3.5 text-[#4cc38a]" strokeWidth={1.8} />
          <span>Use on project</span>
        </button>
      {/if}

      <button
        type="button"
        class="h-7 px-3 rounded-md bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-semibold text-xs flex items-center gap-1.5 transition-colors duration-150 cursor-pointer disabled:opacity-40"
        disabled={!draft || saving}
        onclick={saveCurrent}
      >
        <Save class="w-3.5 h-3.5" strokeWidth={1.8} />
        <span>{saving ? "Saving" : "Save profile"}</span>
      </button>

      <WindowControls />
    </div>
  </header>

  <SystemBanners />

  <!-- Main 3-Column Studio Body -->
  <div class="flex-1 min-h-0 flex overflow-hidden">
    <!-- Column 1: Profile Roster -->
    <aside class="w-64 shrink-0 bg-[#0f0f10] border-r border-[#ededed]/[0.08] flex flex-col overflow-hidden">
      <div class="p-3 border-b border-[#ededed]/[0.08] space-y-2 shrink-0">
        <button
          type="button"
          class="w-full h-8 px-3 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.1] text-[#ededed] font-medium text-xs flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
          onclick={() => {
            newProfileName = "";
            newRecipeId = "cinematic-shorts";
            newModalOpen = true;
          }}
        >
          <Plus class="w-3.5 h-3.5 text-[#f0be2e]" strokeWidth={1.8} />
          <span>New profile</span>
        </button>

        <div class="relative">
          <Search class="w-3.5 h-3.5 text-[#85858b] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.6} />
          <input
            type="text"
            placeholder="Search profiles"
            class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg pl-8 pr-2.5 text-xs text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[#f0be2e]/60"
            bind:value={searchQuery}
          />
        </div>
      </div>

      <div class="flex-1 overflow-y-auto p-2 space-y-1">
        {#if isNewDraft && draft}
          <div class="p-2.5 rounded-lg bg-[#232325] border border-[#f0be2e]/45 space-y-1">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="w-2 h-2 rounded-full shrink-0"
                  style:background-color={draft.color.accentPrimary}
                ></span>
                <span class="text-xs font-medium text-[#ededed] truncate">{draft.name || "Untitled profile"}</span>
              </div>
              <span class="text-[10px] px-1.5 py-0.5 rounded bg-[#f0be2e] text-[#0f0f10] font-semibold shrink-0">
                New
              </span>
            </div>
            <div class="text-[11px] text-[#85858b] mono-num truncate">{draft.id}.json</div>
          </div>
        {/if}

        {#each filteredProfiles as prof (prof.id)}
          {@const isSelected = !isNewDraft && selectedId === prof.id}
          {@const isActiveOnProject = editor.storyboard?.profileId === prof.id}
          <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
          <div
            class="group p-2.5 rounded-lg border transition-colors duration-150 cursor-pointer {isSelected
              ? 'bg-[#232325] border-[#ededed]/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'bg-transparent border-transparent hover:bg-[#19191b]'}"
            onclick={() => loadProfileIntoDraft(prof.id)}
          >
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="w-2 h-2 rounded-full shrink-0"
                  style:background-color={prof.color?.accentPrimary || "#f0be2e"}
                ></span>
                <div class="min-w-0">
                  <div class="text-xs font-medium text-[#ededed] truncate">{prof.name}</div>
                  {#if prof.nameAr}
                    <div class="text-[11px] text-[#85858b] rtl-input truncate">{prof.nameAr}</div>
                  {/if}
                </div>
              </div>

              {#if profiles.length > 1}
                <button
                  type="button"
                  class="w-6 h-6 flex items-center justify-center rounded hover:bg-[#e5484d]/15 text-[#85858b] hover:text-[#e5484d] opacity-0 group-hover:opacity-100 transition-opacity duration-150 cursor-pointer shrink-0"
                  title="Delete profile"
                  onclick={(e) => {
                    e.stopPropagation();
                    deleteConfirmId = prof.id;
                  }}
                >
                  <Trash2 class="w-3.5 h-3.5" strokeWidth={1.6} />
                </button>
              {/if}
            </div>

            <div class="mt-2 flex items-center justify-between gap-2 text-[11px]">
              <span class="text-[#85858b] mono-num truncate">
                {prof.framing?.mode || "full-bleed"}
              </span>
              {#if isActiveOnProject}
                <span class="px-1.5 py-0.5 rounded bg-[#141415] text-[#4cc38a] border border-[#ededed]/[0.08] text-[10px] shrink-0">
                  Active
                </span>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    </aside>

    <!-- Column 2: Composable Layer Editor -->
    {#if draft && draft.framing && draft.hud && draft.outro && draft.motion && draft.locale}
      <div class="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#141415]">
        <!-- 7 Composable Layer Tabs -->
        <div class="px-4 border-b border-[#ededed]/[0.08] bg-[#0f0f10] flex items-center gap-1 overflow-x-auto shrink-0">
          {#each ([
            { id: "identity", label: "Identity", icon: Tag },
            { id: "stage", label: "Stage & framing", icon: Frame },
            { id: "hud", label: "HUD & logo", icon: Layers },
            { id: "captions", label: "Type & captions", icon: Type },
            { id: "motion", label: "Motion & outro", icon: Film },
            { id: "thumbnail", label: "Cover preset", icon: ImageIcon },
            { id: "audio", label: "Audio", icon: Music }
          ] as const) as tab}
            {@const Icon = tab.icon}
            <button
              type="button"
              class="h-10 px-3 text-xs font-medium border-b-2 flex items-center gap-1.5 transition-colors duration-150 cursor-pointer shrink-0 {activeTab === tab.id
                ? 'border-[#f0be2e] text-[#ededed]'
                : 'border-transparent text-[#85858b] hover:text-[#ededed]'}"
              onclick={() => selectTab(tab.id)}
            >
              <Icon class="w-3.5 h-3.5 {activeTab === tab.id ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
              <span>{tab.label}</span>
            </button>
          {/each}
        </div>

        <!-- Tab Body -->
        <div class="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          <!-- TAB 1: IDENTITY & LOCALE -->
          {#if activeTab === "identity"}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label class="space-y-1.5 block">
                <span class="text-[#a1a1a6] font-medium">Profile name</span>
                <input
                  type="text"
                  class="w-full h-9 bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg px-3 text-xs text-[#ededed] outline-none focus:border-[#f0be2e]/60"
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
                <span class="text-[#a1a1a6] font-medium">Profile ID (filename)</span>
                <input
                  type="text"
                  disabled={!isNewDraft}
                  class="w-full h-9 bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg px-3 text-xs text-[#a1a1a6] mono-num outline-none focus:border-[#f0be2e]/60 disabled:opacity-55"
                  value={draft.id}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.id = slugifyId((e.currentTarget as HTMLInputElement).value);
                    })}
                />
              </label>

              <label class="space-y-1.5 block">
                <span class="text-[#a1a1a6] font-medium">Arabic brand name</span>
                <input
                  type="text"
                  placeholder="مثال: إطار"
                  class="w-full h-9 bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg px-3 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
                  value={draft.nameAr || ""}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.nameAr = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>

              <label class="space-y-1.5 block">
                <span class="text-[#a1a1a6] font-medium">Social handle</span>
                <input
                  type="text"
                  placeholder="@channel"
                  class="w-full h-9 bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg px-3 text-xs text-[#ededed] mono-num outline-none focus:border-[#f0be2e]/60"
                  value={draft.handle || ""}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.handle = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>

              <label class="space-y-1.5 block">
                <span class="text-[#a1a1a6] font-medium">Tagline (Arabic)</span>
                <input
                  type="text"
                  placeholder="الشعار الفرعي"
                  class="w-full h-9 bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg px-3 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
                  value={draft.taglineAr || ""}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.taglineAr = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>

              <label class="space-y-1.5 block">
                <span class="text-[#a1a1a6] font-medium">Tagline (English)</span>
                <input
                  type="text"
                  placeholder="Short channel tagline"
                  class="w-full h-9 bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg px-3 text-xs text-[#ededed] outline-none focus:border-[#f0be2e]/60"
                  value={draft.tagline || ""}
                  oninput={(e) =>
                    mutateDraft((p) => {
                      p.tagline = (e.currentTarget as HTMLInputElement).value;
                    })}
                />
              </label>
            </div>

            <label class="space-y-1.5 block">
              <span class="text-[#a1a1a6] font-medium">Description &amp; notes</span>
              <textarea
                rows="3"
                placeholder="Describe this channel's style and usage"
                class="w-full bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg px-3 py-2 text-xs text-[#ededed] outline-none focus:border-[#f0be2e]/60"
                value={draft.description || ""}
                oninput={(e) =>
                  mutateDraft((p) => {
                    p.description = (e.currentTarget as HTMLTextAreaElement).value;
                  })}
              ></textarea>
            </label>

            <section class="space-y-3 pt-4 border-t border-[#ededed]/[0.08]">
              <div class="text-xs font-medium text-[#ededed]">
                Locale &amp; writing direction
              </div>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div class="space-y-1.5">
                  <span class="text-[11px] text-[#a1a1a6] block">Primary language</span>
                  <div class="h-8 grid grid-cols-2 bg-[#19191b] p-0.5 rounded-lg border border-[#ededed]/[0.1]">
                    {#each ([
                      { id: "ar", label: "Arabic (AR)" },
                      { id: "en", label: "English (EN)" }
                    ] as const) as lang}
                      <button
                        type="button"
                        class="rounded-md text-xs cursor-pointer transition-colors duration-150 {draft.locale.primary === lang.id
                          ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                          : 'text-[#85858b] hover:text-[#ededed]'}"
                        onclick={() =>
                          mutateDraft((p) => {
                            p.locale!.primary = lang.id;
                            p.locale!.direction = lang.id === "ar" ? "rtl" : "ltr";
                          })}
                      >
                        {lang.label}
                      </button>
                    {/each}
                  </div>
                </div>

                <div class="space-y-1.5">
                  <span class="text-[11px] text-[#a1a1a6] block">Layout direction</span>
                  <div class="h-8 grid grid-cols-2 bg-[#19191b] p-0.5 rounded-lg border border-[#ededed]/[0.1]">
                    {#each (["rtl", "ltr"] as const) as dir}
                      <button
                        type="button"
                        class="rounded-md text-xs uppercase cursor-pointer transition-colors duration-150 {draft.locale.direction === dir
                          ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                          : 'text-[#85858b] hover:text-[#ededed]'}"
                        onclick={() =>
                          mutateDraft((p) => {
                            p.locale!.direction = dir;
                          })}
                      >
                        {dir}
                      </button>
                    {/each}
                  </div>
                </div>

                <div class="space-y-1.5">
                  <span class="text-[11px] text-[#a1a1a6] block">Numerals</span>
                  <div class="h-8 grid grid-cols-2 bg-[#19191b] p-0.5 rounded-lg border border-[#ededed]/[0.1]">
                    {#each ([
                      { id: "western", label: "123" },
                      { id: "arabic-indic", label: "١٢٣" }
                    ] as const) as num}
                      <button
                        type="button"
                        class="rounded-md text-xs mono-num cursor-pointer transition-colors duration-150 {draft.locale.numerals === num.id
                          ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                          : 'text-[#85858b] hover:text-[#ededed]'}"
                        onclick={() =>
                          mutateDraft((p) => {
                            p.locale!.numerals = num.id;
                          })}
                      >
                        {num.label}
                      </button>
                    {/each}
                  </div>
                </div>
              </div>
            </section>

          <!-- TAB 2: STAGE, MEDIA FRAMING & PALETTE -->
          {:else if activeTab === "stage"}
            <section class="space-y-3">
              <div class="text-xs font-medium text-[#ededed]">
                Media Framing Layer (How Footage &amp; Photos Sit on Canvas)
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Framing Style</span>
                  <Select
                    size="sm"
                    value={draft.framing.mode}
                    options={FRAMING_MODE_OPTIONS}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        const mode = v as ProfileMediaFramingMode;
                        p.framing!.mode = mode;
                        if (mode === "framed-card") {
                          p.framing!.paddingPct = p.framing!.paddingPct || 6;
                          p.framing!.borderRadius = p.framing!.borderRadius || 24;
                          p.framing!.shadowStrength = p.framing!.shadowStrength || 0.72;
                        } else if (mode === "inset") {
                          p.framing!.paddingPct = p.framing!.paddingPct || 10;
                          p.framing!.borderRadius = p.framing!.borderRadius || 18;
                          p.framing!.shadowStrength = p.framing!.shadowStrength || 0.65;
                        } else if (mode === "evidence-wall") {
                          p.framing!.wall = {
                            ...DEFAULT_EVIDENCE_WALL_CONFIG,
                            ...(p.framing!.wall || {})
                          };
                          p.framing!.tiltDeg = p.framing!.tiltDeg || 3.2;
                        }
                      })}
                  />
                </div>

                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Readability Scrim</span>
                  <Select
                    size="sm"
                    value={draft.framing.scrimStyle}
                    options={SCRIM_STYLE_OPTIONS}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.framing!.scrimStyle = v as ProfileScrimStyle;
                      })}
                  />
                </div>
              </div>

              <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
                <NumberInput
                  label="Scrim Opacity"
                  unit="%"
                  min={0}
                  max={90}
                  step={2}
                  value={Math.round(draft.framing.scrimOpacity * 100)}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.framing!.scrimOpacity = v / 100;
                    })}
                />

                {#if draft.framing.mode !== "full-bleed"}
                  <NumberInput
                    label="Stage Padding"
                    unit="%"
                    min={0}
                    max={18}
                    step={1}
                    value={draft.framing.paddingPct}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.framing!.paddingPct = v;
                      })}
                  />
                  <NumberInput
                    label="Corner Radius"
                    unit="px"
                    min={0}
                    max={48}
                    step={2}
                    value={draft.framing.borderRadius}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.framing!.borderRadius = v;
                      })}
                  />
                  <NumberInput
                    label="Card Tilt"
                    unit="°"
                    min={-6}
                    max={6}
                    step={0.5}
                    precision={1}
                    value={draft.framing.tiltDeg}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.framing!.tiltDeg = v;
                      })}
                  />
                  <NumberInput
                    label="Border Width"
                    unit="px"
                    min={0}
                    max={16}
                    step={1}
                    value={draft.framing.borderWidth}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.framing!.borderWidth = v;
                      })}
                  />
                  <NumberInput
                    label="Drop Shadow"
                    unit="%"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(draft.framing.shadowStrength * 100)}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.framing!.shadowStrength = v / 100;
                      })}
                  />
                  {#if draft.framing.mode === "polaroid"}
                    <NumberInput
                      label="Stack Depth"
                      min={1}
                      max={5}
                      step={1}
                      value={draft.framing.stackDepth}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.framing!.stackDepth = v;
                        })}
                    />
                  {/if}
                {/if}
              </div>

              {#if draft.framing.mode === "evidence-wall" && draft.framing.wall}
                <div class="p-3.5 rounded-xl bg-[#19191b] border border-[#ededed]/[0.08] space-y-3">
                  <div class="text-xs font-medium text-[#ededed]">
                    Connected Evidence Wall &amp; Red Thread Camera
                  </div>

                  <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div class="space-y-1">
                      <span class="text-[11px] text-[#a1a1a6] block">Board Surface</span>
                      <Select
                        size="sm"
                        value={draft.framing.wall.surface}
                        options={WALL_SURFACE_OPTIONS}
                        onchange={(v) =>
                          mutateDraft((p) => {
                            p.framing!.wall!.surface = v as EvidenceWallSurface;
                          })}
                      />
                    </div>
                    <div class="space-y-1">
                      <span class="text-[11px] text-[#a1a1a6] block">Pin Layout Pattern</span>
                      <Select
                        size="sm"
                        value={draft.framing.wall.pattern}
                        options={WALL_PATTERN_OPTIONS}
                        onchange={(v) =>
                          mutateDraft((p) => {
                            p.framing!.wall!.pattern = v as EvidenceWallPattern;
                          })}
                      />
                    </div>
                    <div class="space-y-1">
                      <span class="text-[11px] text-[#a1a1a6] block">Red Thread Mode</span>
                      <Select
                        size="sm"
                        value={draft.framing.wall.threadMode}
                        options={WALL_THREAD_MODE_OPTIONS}
                        onchange={(v) =>
                          mutateDraft((p) => {
                            p.framing!.wall!.threadMode = v as EvidenceWallThreadMode;
                          })}
                      />
                    </div>
                  </div>

                  <div class="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
                    <label class="space-y-1 block">
                      <span class="text-[11px] text-[#a1a1a6] block">Thread Color</span>
                      <div class="flex items-center gap-1.5">
                        <input
                          type="color"
                          class="w-8 h-8 rounded bg-transparent border border-[#ededed]/[0.12] cursor-pointer"
                          value={draft.framing.wall.threadColor}
                          oninput={(e) =>
                            mutateDraft((p) => {
                              p.framing!.wall!.threadColor = (e.currentTarget as HTMLInputElement).value;
                            })}
                        />
                        <span class="text-[11px] mono-num text-[#a1a1a6]">
                          {draft.framing.wall.threadColor}
                        </span>
                      </div>
                    </label>
                    <NumberInput
                      label="Thread Width"
                      unit="px"
                      min={3}
                      max={14}
                      step={1}
                      value={draft.framing.wall.threadWidth}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.framing!.wall!.threadWidth = v;
                        })}
                    />
                    <NumberInput
                      label="Camera Glide"
                      unit="s"
                      min={0.3}
                      max={2.0}
                      step={0.05}
                      precision={2}
                      value={draft.framing.wall.cameraTravelSec}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.framing!.wall!.cameraTravelSec = v;
                        })}
                    />
                    <NumberInput
                      label="Pullback Zoom"
                      unit="%"
                      min={50}
                      max={95}
                      step={2}
                      value={Math.round(draft.framing.wall.cameraPullback * 100)}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.framing!.wall!.cameraPullback = v / 100;
                        })}
                    />
                    <NumberInput
                      label="Dwell Zoom"
                      unit="%"
                      min={100}
                      max={118}
                      step={1}
                      value={Math.round(draft.framing.wall.focusZoom * 100)}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.framing!.wall!.focusZoom = v / 100;
                        })}
                    />
                  </div>

                  <div class="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-[#ededed]">
                    <label class="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        class="accent-[#f0be2e]"
                        checked={draft.framing.wall.showCrossLinks}
                        onchange={(e) =>
                          mutateDraft((p) => {
                            p.framing!.wall!.showCrossLinks = (e.currentTarget as HTMLInputElement).checked;
                          })}
                      />
                      <span>Cross-Link Web Threads</span>
                    </label>
                    <label class="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        class="accent-[#f0be2e]"
                        checked={draft.framing.wall.showStickyNotes}
                        onchange={(e) =>
                          mutateDraft((p) => {
                            p.framing!.wall!.showStickyNotes = (e.currentTarget as HTMLInputElement).checked;
                          })}
                      />
                      <span>Yellow Sticky Notes</span>
                    </label>
                    <label class="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        class="accent-[#f0be2e]"
                        checked={draft.framing.wall.showIntroOverview}
                        onchange={(e) =>
                          mutateDraft((p) => {
                            p.framing!.wall!.showIntroOverview = (e.currentTarget as HTMLInputElement).checked;
                          })}
                      />
                      <span>Intro Board Zoom-In</span>
                    </label>
                  </div>
                </div>
              {/if}
            </section>

            <!-- Backdrop Stage -->
            <section class="space-y-3 pt-4 border-t border-[#ededed]/[0.08]">
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-[#ededed]">
                  Backdrop Stage &amp; Textures
                </span>
                <button
                  type="button"
                  class="px-2 py-1 rounded bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.1] text-xs text-[#a1a1a6] hover:text-[#ededed] flex items-center gap-1 cursor-pointer"
                  onclick={() => pickWorkspaceAsset("textures")}
                >
                  <Plus class="w-3 h-3" />
                  <span>Import Texture</span>
                </button>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Default Surface</span>
                  <div class="grid grid-cols-2 bg-[#141415] p-0.5 rounded-lg border border-[#ededed]/[0.1]">
                    {#each (["carbon", "paper"] as const) as surf}
                      <button
                        type="button"
                        class="py-1 rounded text-xs cursor-pointer transition {draft.background.defaultSurface === surf
                          ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                          : 'text-[#a1a1a6] hover:text-[#ededed]'}"
                        onclick={() =>
                          mutateDraft((p) => {
                            p.background.defaultSurface = surf;
                          })}
                      >
                        {surf === "carbon" ? "Dark" : "Light"}
                      </button>
                    {/each}
                  </div>
                </div>

                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Texture Image</span>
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
                  ["fullBackground", "Opaque Texture"],
                  ["vignette", "Stage Vignette"],
                  ["ribbedBoard", "Ribbed Desk"],
                  ["halftoneGrid", "Halftone Grid"]
                ] as const) as [field, lbl]}
                  <label class="px-2.5 py-2 rounded-lg bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer">
                    <span class="text-[11px] text-[#ededed]">{lbl}</span>
                    <input
                      type="checkbox"
                      class="accent-[#f0be2e]"
                      checked={Boolean(draft.background[field])}
                      onchange={(e) =>
                        mutateDraft((p) => {
                          p.background[field] = (e.currentTarget as HTMLInputElement).checked;
                        })}
                    />
                  </label>
                {/each}
              </div>
            </section>

            <!-- Semantic Color Palette -->
            <section class="space-y-3 pt-4 border-t border-[#ededed]/[0.08]">
              <div class="text-xs font-medium text-[#ededed]">
                Semantic Color Palette
              </div>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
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
                  <label class="p-2 rounded-lg bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-between gap-2 cursor-pointer">
                    <div class="min-w-0">
                      <div class="text-[11px] text-[#ededed] truncate">{label}</div>
                      <div class="text-[11px] text-[#85858b] mono-num">{draft.color[key]}</div>
                    </div>
                    <input
                      type="color"
                      class="w-8 h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer shrink-0"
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

          <!-- TAB 3: PERSISTENT HUD & BRAND LOGO -->
          {:else if activeTab === "hud"}
            <section class="space-y-3">
              <div class="text-xs font-medium text-[#ededed]">
                Persistent Brand Logo Overlay
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Logo Mode</span>
                  <Select
                    size="sm"
                    value={draft.hud.logo.mode || "none"}
                    options={LOGO_MODE_OPTIONS}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.hud!.logo.mode = v as BrandLogoMode;
                      })}
                  />
                </div>

                {#if draft.hud.logo.mode === "custom-image"}
                  <div class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Logo Placement</span>
                    <Select
                      size="sm"
                      value={draft.hud.logo.position || "top-center"}
                      options={LOGO_POSITION_OPTIONS}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.hud!.logo.position = v as BrandLogoPosition;
                        })}
                    />
                  </div>
                {/if}
              </div>

              {#if draft.hud.logo.mode === "custom-image"}
                <div class="p-3 rounded-xl bg-[#19191b] border border-[#ededed]/[0.1] space-y-3">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[#ededed] font-medium">Custom Logo (`_brand/logos/`)</span>
                    <button
                      type="button"
                      class="px-3 py-1 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.1] text-[#ededed] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      onclick={() => pickWorkspaceAsset("logos")}
                    >
                      <Upload class="w-3.5 h-3.5" />
                      <span>Upload PNG / SVG</span>
                    </button>
                  </div>
                  <div class="flex items-center gap-3">
                    <div class="w-14 h-14 rounded-lg bg-[#0f0f10] border border-[#ededed]/[0.1] flex items-center justify-center overflow-hidden shrink-0">
                      {#if draft.hud.logo.file && editor.resolveLogoPath(draft.hud.logo.file)}
                        <img
                          src={editor.fileUrl(editor.resolveLogoPath(draft.hud.logo.file))}
                          alt="Brand logo"
                          class="max-w-full max-h-full object-contain p-1"
                        />
                      {:else}
                        <ImageIcon class="w-5 h-5 text-zinc-600" />
                      {/if}
                    </div>
                    <div class="flex-1 min-w-0">
                      <Select
                        size="sm"
                        value={draft.hud.logo.file || ""}
                        options={logoOptions}
                        onchange={(v) =>
                          mutateDraft((p) => {
                            p.hud!.logo.file = v;
                          })}
                      />
                    </div>
                  </div>
                </div>
              {/if}

              {#if draft.hud.logo.mode !== "none"}
                <div class="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <NumberInput
                    label="9:16 Width"
                    unit="%"
                    min={5}
                    max={60}
                    step={1}
                    value={draft.hud.logo.widthPct9x16 ?? 23}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.hud!.logo.widthPct9x16 = v;
                      })}
                  />
                  <NumberInput
                    label="16:9 Width"
                    unit="%"
                    min={4}
                    max={45}
                    step={1}
                    value={draft.hud.logo.widthPct16x9 ?? 12}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.hud!.logo.widthPct16x9 = v;
                      })}
                  />
                  <NumberInput
                    label="Opacity"
                    unit="%"
                    min={5}
                    max={100}
                    step={5}
                    value={Math.round((draft.hud.logo.opacity ?? 1) * 100)}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.hud!.logo.opacity = v / 100;
                      })}
                  />
                  {#if draft.hud.logo.mode === "custom-image"}
                    <NumberInput
                      label="Margin X"
                      unit="px"
                      min={0}
                      max={300}
                      step={4}
                      value={draft.hud.logo.marginX ?? 56}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.hud!.logo.marginX = v;
                        })}
                    />
                    <NumberInput
                      label="Margin Y"
                      unit="px"
                      min={0}
                      max={400}
                      step={4}
                      value={draft.hud.logo.marginY ?? 72}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.hud!.logo.marginY = v;
                        })}
                    />
                  {/if}
                </div>

                <!-- Outro Social Media Icons -->
                {@const socials = draft.outro.socials ?? DEFAULT_OUTRO_SOCIALS_CONFIG}
                {@const enabledSocialIds = new Set(socials.items.map((it) => it.platform))}
                <div class="p-3.5 rounded-xl bg-[#19191b] border border-[#ededed]/[0.1] space-y-3.5 mt-3">
                  <div class="flex items-center justify-between gap-2">
                    <div>
                      <div class="text-xs font-medium text-[#ededed]">Outro Social Media Icons</div>
                      <p class="text-[11px] text-[#85858b] mt-0.5">
                        Display animated vector social badges &amp; handles in the brand outro
                      </p>
                    </div>
                    <label class="flex items-center gap-2 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        class="accent-[#f0be2e]"
                        checked={socials.enabled}
                        onchange={(e) => {
                          const checked = (e.currentTarget as HTMLInputElement).checked;
                          mutateDraftSocials((s) => {
                            s.enabled = checked;
                          });
                          if (checked) previewMode = "brand-outro";
                        }}
                      />
                      <span class="text-xs text-[#ededed]">Enabled</span>
                    </label>
                  </div>

                  {#if socials.enabled}
                    <div class="space-y-3 pt-2 border-t border-[#ededed]/[0.08]">
                      <!-- 16-Platform Picker -->
                      <div class="space-y-1.5">
                        <div class="flex items-center justify-between text-[11px] text-[#a1a1a6]">
                          <span>Select Platforms ({socials.items.length} active)</span>
                          <div class="flex items-center gap-2">
                            <button
                              type="button"
                              class="text-[11px] text-[#85858b] hover:text-[#ededed] cursor-pointer"
                              onclick={() =>
                                mutateDraftSocials((s) => {
                                  s.items = [
                                    { platform: "youtube" },
                                    { platform: "tiktok" },
                                    { platform: "instagram" },
                                    { platform: "x" },
                                    { platform: "telegram" }
                                  ];
                                })}
                            >
                              Preset 5
                            </button>
                            <button
                              type="button"
                              class="text-[11px] text-[#85858b] hover:text-[#ededed] cursor-pointer"
                              onclick={() =>
                                mutateDraftSocials((s) => {
                                  s.items = [];
                                })}
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {#each SOCIAL_PLATFORMS as sp (sp.id)}
                            {@const active = enabledSocialIds.has(sp.id)}
                            <button
                              type="button"
                              class="h-8 px-2 rounded-lg border flex items-center gap-2 text-left transition-colors duration-150 cursor-pointer {active
                                ? 'bg-[#232325] border-[#f0be2e]/60 text-[#ededed]'
                                : 'bg-[#141415] border-[#ededed]/[0.08] text-[#85858b] hover:text-[#ededed] hover:border-[#ededed]/[0.18]'}"
                              onclick={() => toggleDraftSocialPlatform(sp.id)}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                class="w-3.5 h-3.5 shrink-0 fill-current"
                                style:color={active
                                  ? sp.brandColor === "#111113" || sp.brandColor === "#141416"
                                    ? "#ededed"
                                    : sp.brandColor
                                  : undefined}
                              >
                                {#each sp.paths as d}
                                  <path {d} fill-rule={sp.fillRule ?? "nonzero"} />
                                {/each}
                              </svg>
                              <span class="text-[11px] truncate">{sp.label}</span>
                            </button>
                          {/each}
                        </div>
                      </div>

                      <!-- Style / Layout / Animation -->
                      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div class="space-y-1">
                          <span class="text-[11px] text-[#a1a1a6] block">Icon Style</span>
                          <Select
                            size="sm"
                            value={socials.style}
                            options={SOCIAL_STYLE_OPTIONS}
                            onchange={(v) =>
                              mutateDraftSocials((s) => {
                                s.style = v as SocialIconStyle;
                              })}
                          />
                        </div>
                        <div class="space-y-1">
                          <span class="text-[11px] text-[#a1a1a6] block">Layout</span>
                          <Select
                            size="sm"
                            value={socials.layout}
                            options={SOCIAL_LAYOUT_OPTIONS}
                            onchange={(v) =>
                              mutateDraftSocials((s) => {
                                s.layout = v as SocialIconLayout;
                              })}
                          />
                        </div>
                        <div class="space-y-1">
                          <span class="text-[11px] text-[#a1a1a6] block">Entrance Animation</span>
                          <Select
                            size="sm"
                            value={socials.animation}
                            options={SOCIAL_ANIMATION_OPTIONS}
                            onchange={(v) =>
                              mutateDraftSocials((s) => {
                                s.animation = v as SocialIconAnimation;
                              })}
                          />
                        </div>
                      </div>

                      <!-- Header & Shared Handle -->
                      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <label class="space-y-1 block">
                          <span class="text-[11px] text-[#a1a1a6]">Header CTA Above Icons (optional)</span>
                          <input
                            type="text"
                            placeholder="مثال: تابعونا على  or  Follow us on"
                            class="w-full bg-[#141415] border border-[#ededed]/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
                            value={socials.headerText || ""}
                            oninput={(e) =>
                              mutateDraftSocials((s) => {
                                s.headerText = (e.currentTarget as HTMLInputElement).value;
                              })}
                          />
                        </label>
                        <label class="space-y-1 block">
                          <span class="text-[11px] text-[#a1a1a6]">Shared Handle (blank = profile handle)</span>
                          <input
                            type="text"
                            placeholder={draft.handle || "@itar"}
                            class="w-full bg-[#141415] border border-[#ededed]/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ededed] outline-none focus:border-[#f0be2e]/60"
                            value={socials.sharedHandle || ""}
                            oninput={(e) =>
                              mutateDraftSocials((s) => {
                                s.sharedHandle = (e.currentTarget as HTMLInputElement).value;
                              })}
                          />
                        </label>
                      </div>

                      <!-- Sizing, Spacing, Delay & Color -->
                      <div class="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
                        <NumberInput
                          label="Icon Size"
                          unit="px"
                          min={32}
                          max={96}
                          step={2}
                          value={socials.sizePx}
                          onchange={(v) =>
                            mutateDraftSocials((s) => {
                              s.sizePx = v;
                            })}
                        />
                        <NumberInput
                          label="Spacing"
                          unit="px"
                          min={10}
                          max={52}
                          step={2}
                          value={socials.gapPx}
                          onchange={(v) =>
                            mutateDraftSocials((s) => {
                              s.gapPx = v;
                            })}
                        />
                        <NumberInput
                          label="Offset Y"
                          unit="px"
                          min={-300}
                          max={300}
                          step={6}
                          value={socials.offsetY ?? 0}
                          onchange={(v) =>
                            mutateDraftSocials((s) => {
                              s.offsetY = v;
                            })}
                        />
                        <NumberInput
                          label="Delay"
                          unit="s"
                          min={0}
                          max={4}
                          step={0.1}
                          precision={1}
                          value={socials.delaySec ?? 1.15}
                          onchange={(v) =>
                            mutateDraftSocials((s) => {
                              s.delaySec = v;
                            })}
                        />
                        <label class="space-y-1">
                          <span class="text-[11px] text-[#a1a1a6] block">Tint Color</span>
                          <input
                            type="color"
                            class="w-full h-7 rounded bg-[#141415] border border-[#ededed]/[0.12] cursor-pointer"
                            value={(socials.color || "#FAF4E8").startsWith("#") ? socials.color || "#FAF4E8" : "#FAF4E8"}
                            oninput={(e) =>
                              mutateDraftSocials((s) => {
                                s.color = (e.currentTarget as HTMLInputElement).value;
                              })}
                          />
                        </label>
                      </div>

                      <label class="px-3 py-2 rounded-lg bg-[#141415] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer max-w-xs">
                        <span class="text-xs text-[#ededed]">Show @handle labels</span>
                        <input
                          type="checkbox"
                          class="accent-[#f0be2e]"
                          checked={socials.showHandles}
                          onchange={(e) =>
                            mutateDraftSocials((s) => {
                              s.showHandles = (e.currentTarget as HTMLInputElement).checked;
                            })}
                        />
                      </label>

                      <!-- Optional per-platform handle overrides -->
                      {#if socials.items.length > 0 && (socials.style === "pill-handle" || socials.layout !== "row")}
                        <div class="space-y-1.5 pt-2 border-t border-[#ededed]/[0.06]">
                          <span class="text-[11px] text-[#a1a1a6] block">
                            Per-Platform Handle Overrides (optional)
                          </span>
                          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {#each socials.items as item (item.platform)}
                              {@const sp = SOCIAL_PLATFORM_MAP[item.platform]}
                              {#if sp}
                                <div class="flex items-center gap-2 bg-[#141415] border border-[#ededed]/[0.08] rounded-lg px-2 py-1">
                                  <span class="text-[11px] text-[#a1a1a6] w-20 truncate shrink-0">{sp.label}</span>
                                  <input
                                    type="text"
                                    placeholder={socials.sharedHandle || draft.handle || "@handle"}
                                    class="flex-1 min-w-0 bg-transparent text-xs text-[#ededed] placeholder:text-[#85858b] outline-none"
                                    value={item.handle || ""}
                                    oninput={(e) =>
                                      updateDraftSocialHandle(
                                        item.platform,
                                        (e.currentTarget as HTMLInputElement).value
                                      )}
                                  />
                                </div>
                              {/if}
                            {/each}
                          </div>
                        </div>
                      {/if}
                    </div>
                  {/if}
                </div>
              {/if}
            </section>

            <!-- Progress Bar HUD -->
            <section class="space-y-3 pt-4 border-t border-[#ededed]/[0.08]">
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-[#ededed]">
                  Timeline Progress Bar (RTL-Aware)
                </span>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={draft.hud.progressBar.enabled}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.hud!.progressBar.enabled = (e.currentTarget as HTMLInputElement).checked;
                      })}
                  />
                  <span class="text-xs text-[#ededed]">Enabled</span>
                </label>
              </div>

              {#if draft.hud.progressBar.enabled}
                <div class="grid grid-cols-2 md:grid-cols-4 gap-3 items-end">
                  <div class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Edge</span>
                    <div class="grid grid-cols-2 bg-[#141415] p-0.5 rounded-lg border border-[#ededed]/[0.1]">
                      {#each (["bottom", "top"] as const) as pos}
                        <button
                          type="button"
                          class="py-1 rounded text-xs capitalize cursor-pointer {draft.hud.progressBar.position === pos
                            ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                            : 'text-[#a1a1a6] hover:text-[#ededed]'}"
                          onclick={() =>
                            mutateDraft((p) => {
                              p.hud!.progressBar.position = pos;
                            })}
                        >
                          {pos}
                        </button>
                      {/each}
                    </div>
                  </div>
                  <NumberInput
                    label="Height"
                    unit="px"
                    min={3}
                    max={18}
                    step={1}
                    value={draft.hud.progressBar.heightPx}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.hud!.progressBar.heightPx = v;
                      })}
                  />
                  <NumberInput
                    label="Edge Margin"
                    unit="px"
                    min={8}
                    max={220}
                    step={4}
                    value={draft.hud.progressBar.marginY}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.hud!.progressBar.marginY = v;
                      })}
                  />
                  <label class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Bar Color</span>
                    <input
                      type="color"
                      class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                      value={(draft.hud.progressBar.color || draft.color.accentPrimary).startsWith("#")
                        ? draft.hud.progressBar.color || draft.color.accentPrimary
                        : "#F5C518"}
                      oninput={(e) =>
                        mutateDraft((p) => {
                          p.hud!.progressBar.color = (e.currentTarget as HTMLInputElement).value;
                        })}
                    />
                  </label>
                </div>
              {/if}
            </section>

            <!-- Corner Channel Tag -->
            <section class="space-y-3 pt-4 border-t border-[#ededed]/[0.08]">
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-[#ededed]">
                  Persistent Corner Tag / Series Pill
                </span>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={draft.hud.cornerTag.enabled}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.hud!.cornerTag.enabled = (e.currentTarget as HTMLInputElement).checked;
                      })}
                  />
                  <span class="text-xs text-[#ededed]">Enabled</span>
                </label>
              </div>

              {#if draft.hud.cornerTag.enabled}
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label class="space-y-1 block">
                    <span class="text-[11px] text-[#a1a1a6]">Default Tag Text (blank = part badge / handle)</span>
                    <input
                      type="text"
                      placeholder="e.g. تحقيق خاص  or  @itar"
                      class="w-full bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
                      value={draft.hud.cornerTag.text || ""}
                      oninput={(e) =>
                        mutateDraft((p) => {
                          p.hud!.cornerTag.text = (e.currentTarget as HTMLInputElement).value;
                        })}
                    />
                  </label>
                  <div class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Corner Position</span>
                    <Select
                      size="sm"
                      value={draft.hud.cornerTag.position}
                      options={CORNER_TAG_POS_OPTIONS}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.hud!.cornerTag.position = v as ProfileCornerTagConfig["position"];
                        })}
                    />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-3 max-w-sm">
                  <div class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Style</span>
                    <div class="grid grid-cols-2 bg-[#141415] p-0.5 rounded-lg border border-[#ededed]/[0.1]">
                      {#each (["pill", "minimal"] as const) as st}
                        <button
                          type="button"
                          class="py-1 rounded text-xs capitalize cursor-pointer {draft.hud.cornerTag.style === st
                            ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                            : 'text-[#a1a1a6] hover:text-[#ededed]'}"
                          onclick={() =>
                            mutateDraft((p) => {
                              p.hud!.cornerTag.style = st;
                            })}
                        >
                          {st}
                        </button>
                      {/each}
                    </div>
                  </div>
                  <NumberInput
                    label="Opacity"
                    unit="%"
                    min={10}
                    max={100}
                    step={5}
                    value={Math.round(draft.hud.cornerTag.opacity * 100)}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.hud!.cornerTag.opacity = v / 100;
                      })}
                  />
                </div>
              {/if}
            </section>

            <!-- Persistent Video Title -->
            {@const pt = draft.hud.persistentTitle ?? DEFAULT_PERSISTENT_TITLE_CONFIG}
            <section class="space-y-3 pt-4 border-t border-[#ededed]/[0.08]">
              <div class="flex items-center justify-between">
                <div>
                  <span class="text-xs font-medium text-[#ededed] block">
                    Persistent Video Title Overlay
                  </span>
                  <span class="text-[11px] text-[#85858b]">
                    Keeps the episode/cover title visible throughout the video (customizable per episode)
                  </span>
                </div>
                <label class="flex items-center gap-2 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={Boolean(pt.enabled)}
                    onchange={(e) =>
                      mutateDraftPersistentTitle((t) => {
                        t.enabled = (e.currentTarget as HTMLInputElement).checked;
                      })}
                  />
                  <span class="text-xs text-[#ededed]">Enabled</span>
                </label>
              </div>

              {#if pt.enabled}
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label class="space-y-1 block">
                    <span class="text-[11px] text-[#a1a1a6]">Default Text (blank = episode cover title)</span>
                    <input
                      type="text"
                      placeholder="Inherits each episode's series/cover title"
                      class="w-full bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
                      value={pt.text || ""}
                      oninput={(e) =>
                        mutateDraftPersistentTitle((t) => {
                          t.text = (e.currentTarget as HTMLInputElement).value;
                        })}
                    />
                  </label>
                  <div class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Title Font</span>
                    <FontPicker
                      size="sm"
                      allowEmpty={true}
                      emptyLabel="Match Display Font"
                      value={pt.fontFamily || ""}
                      families={editor.availableFontFamilies}
                      onImport={() => pickWorkspaceAsset("fonts")}
                      onchange={(v) =>
                        mutateDraftPersistentTitle((t) => {
                          t.fontFamily = v;
                        })}
                    />
                  </div>
                </div>

                <div class="grid grid-cols-2 md:grid-cols-4 gap-3 items-end">
                  <NumberInput
                    label="9:16 Font Size"
                    unit="px"
                    min={18}
                    max={140}
                    step={2}
                    value={pt.fontSize9x16 ?? 54}
                    onchange={(v) =>
                      mutateDraftPersistentTitle((t) => {
                        t.fontSize9x16 = v;
                      })}
                  />
                  <NumberInput
                    label="16:9 Font Size"
                    unit="px"
                    min={16}
                    max={110}
                    step={2}
                    value={pt.fontSize16x9 ?? 40}
                    onchange={(v) =>
                      mutateDraftPersistentTitle((t) => {
                        t.fontSize16x9 = v;
                      })}
                  />
                  <div class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Position</span>
                    <Select
                      size="xs"
                      value={pt.position || "below-logo"}
                      options={PERSISTENT_TITLE_POS_OPTIONS}
                      onchange={(v) =>
                        mutateDraftPersistentTitle((t) => {
                          t.position = v as PersistentTitlePosition;
                        })}
                    />
                  </div>
                  <NumberInput
                    label="Offset Y"
                    unit="px"
                    min={-600}
                    max={600}
                    step={4}
                    value={pt.offsetY ?? 0}
                    onchange={(v) =>
                      mutateDraftPersistentTitle((t) => {
                        t.offsetY = v;
                      })}
                  />
                </div>

                <div class="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
                  <label class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Title Color</span>
                    <input
                      type="color"
                      class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                      value={(pt.color || draft.color.accentPrimary).startsWith("#")
                        ? pt.color || draft.color.accentPrimary
                        : "#FFD639"}
                      oninput={(e) =>
                        mutateDraftPersistentTitle((t) => {
                          t.color = (e.currentTarget as HTMLInputElement).value;
                        })}
                    />
                  </label>
                  <label class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Outline Color</span>
                    <input
                      type="color"
                      class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                      value={(pt.strokeColor || "#0C0C0B").startsWith("#")
                        ? pt.strokeColor || "#0C0C0B"
                        : "#0C0C0B"}
                      oninput={(e) =>
                        mutateDraftPersistentTitle((t) => {
                          t.strokeColor = (e.currentTarget as HTMLInputElement).value;
                        })}
                    />
                  </label>
                  <NumberInput
                    label="Outline"
                    unit="px"
                    min={0}
                    max={14}
                    step={1}
                    value={pt.strokeWidth ?? 3}
                    onchange={(v) =>
                      mutateDraftPersistentTitle((t) => {
                        t.strokeWidth = v;
                      })}
                  />
                  <NumberInput
                    label="Glow"
                    unit="px"
                    min={0}
                    max={48}
                    step={2}
                    value={pt.glowBlur ?? 12}
                    onchange={(v) =>
                      mutateDraftPersistentTitle((t) => {
                        t.glowBlur = v;
                      })}
                  />
                  <NumberInput
                    label="Opacity"
                    unit="%"
                    min={10}
                    max={100}
                    step={5}
                    value={Math.round((pt.opacity ?? 1) * 100)}
                    onchange={(v) =>
                      mutateDraftPersistentTitle((t) => {
                        t.opacity = v / 100;
                      })}
                  />
                </div>

                <label class="px-3 py-2 rounded-lg bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer max-w-xs">
                  <span class="text-xs text-[#ededed]">Golden Accent Divider Line</span>
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={Boolean(pt.showAccentLine)}
                    onchange={(e) =>
                      mutateDraftPersistentTitle((t) => {
                        t.showAccentLine = (e.currentTarget as HTMLInputElement).checked;
                      })}
                  />
                </label>
              {/if}
            </section>

          <!-- TAB 4: TYPOGRAPHY & CAPTIONS -->
          {:else if activeTab === "captions"}
            <section class="space-y-3">
              <div class="text-xs font-medium text-[#ededed]">
                Typography Roles ({editor.availableFontFamilies.length} Fonts Loaded)
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Display / Headline Font</span>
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
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Caption / Body Font</span>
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
              </div>
            </section>

            <section class="space-y-3 pt-4 border-t border-[#ededed]/[0.08]">
              <div class="text-xs font-medium text-[#ededed]">
                Caption Engine &amp; Styling
              </div>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Caption Style</span>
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
                  <span class="text-[11px] text-[#a1a1a6] block">Highlight Mode</span>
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
                  <span class="text-[11px] text-[#a1a1a6] block">Beat Animation</span>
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
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Font Weight</span>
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
              </div>

              <div class="grid grid-cols-3 md:grid-cols-6 gap-2">
                <label class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Text</span>
                  <input
                    type="color"
                    class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                    value={draft.captions.pillText.startsWith("#") ? draft.captions.pillText : "#FAF4E8"}
                    oninput={(e) =>
                      mutateDraft((p) => {
                        p.captions.pillText = (e.currentTarget as HTMLInputElement).value;
                      })}
                  />
                </label>
                <label class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Upcoming</span>
                  <input
                    type="color"
                    class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                    value={(draft.captions.upcomingText || "#837C71").startsWith("#")
                      ? draft.captions.upcomingText || "#837C71"
                      : "#837C71"}
                    oninput={(e) =>
                      mutateDraft((p) => {
                        p.captions.upcomingText = (e.currentTarget as HTMLInputElement).value;
                      })}
                  />
                </label>
                <label class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Box Bg</span>
                  <input
                    type="color"
                    class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                    value={draft.captions.pillBg.startsWith("#") ? draft.captions.pillBg : "#141413"}
                    oninput={(e) =>
                      mutateDraft((p) => {
                        p.captions.pillBg = (e.currentTarget as HTMLInputElement).value;
                      })}
                  />
                </label>
                <label class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Highlight Bg</span>
                  <input
                    type="color"
                    class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                    value={draft.captions.highlightBg.startsWith("#") ? draft.captions.highlightBg : "#F5C518"}
                    oninput={(e) =>
                      mutateDraft((p) => {
                        p.captions.highlightBg = (e.currentTarget as HTMLInputElement).value;
                      })}
                  />
                </label>
                <label class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Highlight Ink</span>
                  <input
                    type="color"
                    class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                    value={draft.captions.highlightText.startsWith("#") ? draft.captions.highlightText : "#F5C518"}
                    oninput={(e) =>
                      mutateDraft((p) => {
                        p.captions.highlightText = (e.currentTarget as HTMLInputElement).value;
                      })}
                  />
                </label>
                <label class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Stroke</span>
                  <input
                    type="color"
                    class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                    value={draft.captions.strokeColor.startsWith("#") ? draft.captions.strokeColor : "#0C0C0B"}
                    oninput={(e) =>
                      mutateDraft((p) => {
                        p.captions.strokeColor = (e.currentTarget as HTMLInputElement).value;
                      })}
                  />
                </label>
              </div>

              <!-- Spoken Word Highlight Window -->
              <div class="p-3 rounded-xl bg-[#19191b] border border-[#ededed]/[0.1] space-y-2.5">
                <label class="flex items-center justify-between gap-2 cursor-pointer">
                  <span class="text-[#ededed] font-medium">Spoken Word Highlight Window</span>
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={isWordHighlightEnabled(draft.captions)}
                    onchange={(e) => {
                      const checked = (e.currentTarget as HTMLInputElement).checked;
                      mutateDraft((p) => {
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
                        }
                      });
                    }}
                  />
                </label>
                {#if isWordHighlightEnabled(draft.captions)}
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <label class="space-y-1 block">
                      <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                        <span>Highlight Bg Opacity</span>
                        <span class="mono-num">{Math.round((draft.captions.highlightOpacity ?? 1) * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.02"
                        class="w-full accent-[#f0be2e]"
                        value={draft.captions.highlightOpacity ?? 1}
                        oninput={(e) =>
                          mutateDraft((p) => {
                            p.captions.highlightOpacity = Number((e.currentTarget as HTMLInputElement).value);
                          })}
                      />
                    </label>
                    <label class="space-y-1 block">
                      <div class="flex justify-between text-[11px] text-[#a1a1a6]">
                        <span>Highlight Corner Radius</span>
                        <span class="mono-num">{Math.round(draft.captions.highlightRadius ?? 10)}px</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="28"
                        step="1"
                        class="w-full accent-[#f0be2e]"
                        value={draft.captions.highlightRadius ?? 10}
                        oninput={(e) =>
                          mutateDraft((p) => {
                            p.captions.highlightRadius = Number((e.currentTarget as HTMLInputElement).value);
                          })}
                      />
                    </label>
                  </div>
                {/if}
              </div>

              <!-- Caption Zone Geometry -->
              <div class="p-3 rounded-xl bg-[#19191b] border border-[#ededed]/[0.1] space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-[#ededed] font-medium">Caption Zone ({previewFormat})</span>
                  <div class="flex items-center gap-1">
                    {#each ([
                      { id: "top", label: "Top" },
                      { id: "center", label: "Center" },
                      { id: "lower-third", label: "Lower 3rd" },
                      { id: "bottom", label: "Bottom" }
                    ] as const) as pos}
                      <button
                        type="button"
                        class="px-2 py-0.5 rounded bg-white/6 hover:bg-amber-400/20 hover:text-amber-200 text-[11px] text-[#ededed] cursor-pointer"
                        onclick={() => applyZonePreset(pos.id)}
                      >
                        {pos.label}
                      </button>
                    {/each}
                  </div>
                </div>
                <div class="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                  <NumberInput
                    label="Top"
                    unit="px"
                    min={0}
                    max={1900}
                    step={10}
                    value={currentZone.top}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        if (previewFormat === "9x16") p.captions.zone9x16 = { ...currentZone, top: v };
                        else p.captions.zone16x9 = { ...currentZone, top: v };
                      })}
                  />
                  <NumberInput
                    label="Left"
                    unit="px"
                    min={0}
                    max={1600}
                    step={10}
                    value={currentZone.left}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        if (previewFormat === "9x16") p.captions.zone9x16 = { ...currentZone, left: v };
                        else p.captions.zone16x9 = { ...currentZone, left: v };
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
                        if (previewFormat === "9x16") p.captions.zone9x16 = { ...currentZone, width: v };
                        else p.captions.zone16x9 = { ...currentZone, width: v };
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
                        if (previewFormat === "9x16") p.captions.zone9x16 = { ...currentZone, height: v };
                        else p.captions.zone16x9 = { ...currentZone, height: v };
                      })}
                  />
                </div>
              </div>
            </section>

          <!-- TAB 5: MOTION, PACING, OUTRO & SAFE ZONES -->
          {:else if activeTab === "motion"}
            <section class="space-y-3">
              <div class="text-xs font-medium text-[#ededed]">
                Default Motion &amp; Editorial Pacing
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Default Scene Motion</span>
                  <Select
                    size="sm"
                    value={draft.motion.defaultMotion}
                    options={MOTION_PRESET_OPTIONS}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.motion!.defaultMotion = v as MotionPreset;
                      })}
                  />
                </div>
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Default Scene Transition</span>
                  <Select
                    size="sm"
                    value={draft.motion.defaultTransition}
                    options={TRANSITION_OPTIONS}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.motion!.defaultTransition = v as TransitionType;
                      })}
                  />
                </div>
              </div>

              <div class="grid grid-cols-2 md:grid-cols-3 gap-3 items-end">
                <NumberInput
                  label="Transition Duration"
                  unit="s"
                  min={0.05}
                  max={2.0}
                  step={0.05}
                  precision={2}
                  value={draft.motion.defaultTransitionDuration}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.motion!.defaultTransitionDuration = v;
                    })}
                />
                <NumberInput
                  label="Target Scene Length"
                  unit="s"
                  min={1}
                  max={15}
                  step={0.5}
                  precision={1}
                  value={draft.motion.targetSceneSec}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.motion!.targetSceneSec = v;
                    })}
                />
                <label class="h-7 px-2.5 rounded-md bg-[#19191b] border border-[#ededed]/[0.1] flex items-center justify-between cursor-pointer">
                  <span class="text-[11px] text-[#ededed]">Alternate Motion</span>
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={draft.motion.alternateMotion}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.motion!.alternateMotion = (e.currentTarget as HTMLInputElement).checked;
                      })}
                  />
                </label>
              </div>
            </section>

            <section class="space-y-3 pt-4 border-t border-[#ededed]/[0.08]">
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-[#ededed]">
                  Channel Brand Outro
                </span>
                <button
                  type="button"
                  class="text-[11px] text-amber-300 hover:text-amber-200 cursor-pointer"
                  onclick={() => (previewMode = "brand-outro")}
                >
                  Preview Outro →
                </button>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Outro Renderer Mode</span>
                  <Select
                    size="sm"
                    value={draft.outro.mode}
                    options={OUTRO_MODE_OPTIONS}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.outro!.mode = v as ProfileOutroMode;
                      })}
                  />
                </div>
                {#if draft.outro.mode === "logo-cta"}
                  <label class="space-y-1 block">
                    <span class="text-[11px] text-[#a1a1a6]">Call-To-Action Text (CTA)</span>
                    <input
                      type="text"
                      placeholder="مثال: اشترك للمزيد"
                      class="w-full bg-[#19191b] border border-[#ededed]/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
                      value={draft.outro.ctaText || ""}
                      oninput={(e) =>
                        mutateDraft((p) => {
                          p.outro!.ctaText = (e.currentTarget as HTMLInputElement).value;
                        })}
                    />
                  </label>
                {/if}
              </div>

              {#if draft.outro.mode !== "none"}
                <div class="grid grid-cols-3 gap-3">
                  <NumberInput
                    label="Outro Duration"
                    unit="s"
                    min={1}
                    max={10}
                    step={0.5}
                    precision={1}
                    value={draft.outro.durationSec}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.outro!.durationSec = v;
                      })}
                  />
                  <NumberInput
                    label="Outro Dim"
                    unit="%"
                    min={0}
                    max={95}
                    step={2}
                    value={Math.round(draft.outro.dimOpacity * 100)}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.outro!.dimOpacity = v / 100;
                      })}
                  />
                  <NumberInput
                    label="Outro Blur"
                    unit="px"
                    min={0}
                    max={24}
                    step={1}
                    value={draft.outro.blurPx}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.outro!.blurPx = v;
                      })}
                  />
                </div>

                <div class="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <label class="px-2.5 py-2 rounded-lg bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer">
                    <span class="text-[11px] text-[#ededed]">Auto-Append</span>
                    <input
                      type="checkbox"
                      class="accent-[#f0be2e]"
                      checked={draft.outro.autoAppend}
                      onchange={(e) =>
                        mutateDraft((p) => {
                          p.outro!.autoAppend = (e.currentTarget as HTMLInputElement).checked;
                        })}
                    />
                  </label>
                  <label class="px-2.5 py-2 rounded-lg bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer">
                    <span class="text-[11px] text-[#ededed]">Over Video</span>
                    <input
                      type="checkbox"
                      class="accent-[#f0be2e]"
                      checked={draft.outro.transparentBg}
                      onchange={(e) =>
                        mutateDraft((p) => {
                          p.outro!.transparentBg = (e.currentTarget as HTMLInputElement).checked;
                        })}
                    />
                  </label>
                  {#if draft.outro.mode === "logo-cta"}
                    <label class="px-2.5 py-2 rounded-lg bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer">
                      <span class="text-[11px] text-[#ededed]">Show Tagline</span>
                      <input
                        type="checkbox"
                        class="accent-[#f0be2e]"
                        checked={draft.outro.showTagline}
                        onchange={(e) =>
                          mutateDraft((p) => {
                            p.outro!.showTagline = (e.currentTarget as HTMLInputElement).checked;
                          })}
                      />
                    </label>
                    <label class="px-2.5 py-2 rounded-lg bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer">
                      <span class="text-[11px] text-[#ededed]">Show Handle</span>
                      <input
                        type="checkbox"
                        class="accent-[#f0be2e]"
                        checked={draft.outro.showHandle}
                        onchange={(e) =>
                          mutateDraft((p) => {
                            p.outro!.showHandle = (e.currentTarget as HTMLInputElement).checked;
                          })}
                      />
                    </label>
                  {/if}
                </div>

                <!-- Outro Social Media Icons -->
                {@const socials = draft.outro.socials ?? DEFAULT_OUTRO_SOCIALS_CONFIG}
                {@const enabledSocialIds = new Set(socials.items.map((it) => it.platform))}
                <div class="p-3.5 rounded-xl bg-[#19191b] border border-[#ededed]/[0.1] space-y-3.5 mt-3">
                  <div class="flex items-center justify-between gap-2">
                    <div>
                      <div class="text-xs font-medium text-[#ededed]">Outro Social Media Icons</div>
                      <p class="text-[11px] text-[#85858b] mt-0.5">
                        Display animated vector social badges &amp; handles in the brand outro
                      </p>
                    </div>
                    <label class="flex items-center gap-2 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        class="accent-[#f0be2e]"
                        checked={socials.enabled}
                        onchange={(e) => {
                          const checked = (e.currentTarget as HTMLInputElement).checked;
                          mutateDraftSocials((s) => {
                            s.enabled = checked;
                          });
                          if (checked) previewMode = "brand-outro";
                        }}
                      />
                      <span class="text-xs text-[#ededed]">Enabled</span>
                    </label>
                  </div>

                  {#if socials.enabled}
                    <div class="space-y-3 pt-2 border-t border-[#ededed]/[0.08]">
                      <!-- 16-Platform Picker -->
                      <div class="space-y-1.5">
                        <div class="flex items-center justify-between text-[11px] text-[#a1a1a6]">
                          <span>Select Platforms ({socials.items.length} active)</span>
                          <div class="flex items-center gap-2">
                            <button
                              type="button"
                              class="text-[11px] text-[#85858b] hover:text-[#ededed] cursor-pointer"
                              onclick={() =>
                                mutateDraftSocials((s) => {
                                  s.items = [
                                    { platform: "youtube" },
                                    { platform: "tiktok" },
                                    { platform: "instagram" },
                                    { platform: "x" },
                                    { platform: "telegram" }
                                  ];
                                })}
                            >
                              Preset 5
                            </button>
                            <button
                              type="button"
                              class="text-[11px] text-[#85858b] hover:text-[#ededed] cursor-pointer"
                              onclick={() =>
                                mutateDraftSocials((s) => {
                                  s.items = [];
                                })}
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {#each SOCIAL_PLATFORMS as sp (sp.id)}
                            {@const active = enabledSocialIds.has(sp.id)}
                            <button
                              type="button"
                              class="h-8 px-2 rounded-lg border flex items-center gap-2 text-left transition-colors duration-150 cursor-pointer {active
                                ? 'bg-[#232325] border-[#f0be2e]/60 text-[#ededed]'
                                : 'bg-[#141415] border-[#ededed]/[0.08] text-[#85858b] hover:text-[#ededed] hover:border-[#ededed]/[0.18]'}"
                              onclick={() => toggleDraftSocialPlatform(sp.id)}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                class="w-3.5 h-3.5 shrink-0 fill-current"
                                style:color={active
                                  ? sp.brandColor === "#111113" || sp.brandColor === "#141416"
                                    ? "#ededed"
                                    : sp.brandColor
                                  : undefined}
                              >
                                {#each sp.paths as d}
                                  <path {d} fill-rule={sp.fillRule ?? "nonzero"} />
                                {/each}
                              </svg>
                              <span class="text-[11px] truncate">{sp.label}</span>
                            </button>
                          {/each}
                        </div>
                      </div>

                      <!-- Style / Layout / Animation -->
                      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div class="space-y-1">
                          <span class="text-[11px] text-[#a1a1a6] block">Icon Style</span>
                          <Select
                            size="sm"
                            value={socials.style}
                            options={SOCIAL_STYLE_OPTIONS}
                            onchange={(v) =>
                              mutateDraftSocials((s) => {
                                s.style = v as SocialIconStyle;
                              })}
                          />
                        </div>
                        <div class="space-y-1">
                          <span class="text-[11px] text-[#a1a1a6] block">Layout</span>
                          <Select
                            size="sm"
                            value={socials.layout}
                            options={SOCIAL_LAYOUT_OPTIONS}
                            onchange={(v) =>
                              mutateDraftSocials((s) => {
                                s.layout = v as SocialIconLayout;
                              })}
                          />
                        </div>
                        <div class="space-y-1">
                          <span class="text-[11px] text-[#a1a1a6] block">Entrance Animation</span>
                          <Select
                            size="sm"
                            value={socials.animation}
                            options={SOCIAL_ANIMATION_OPTIONS}
                            onchange={(v) =>
                              mutateDraftSocials((s) => {
                                s.animation = v as SocialIconAnimation;
                              })}
                          />
                        </div>
                      </div>

                      <!-- Header & Shared Handle -->
                      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <label class="space-y-1 block">
                          <span class="text-[11px] text-[#a1a1a6]">Header CTA Above Icons (optional)</span>
                          <input
                            type="text"
                            placeholder="مثال: تابعونا على  or  Follow us on"
                            class="w-full bg-[#141415] border border-[#ededed]/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
                            value={socials.headerText || ""}
                            oninput={(e) =>
                              mutateDraftSocials((s) => {
                                s.headerText = (e.currentTarget as HTMLInputElement).value;
                              })}
                          />
                        </label>
                        <label class="space-y-1 block">
                          <span class="text-[11px] text-[#a1a1a6]">Shared Handle (blank = profile handle)</span>
                          <input
                            type="text"
                            placeholder={draft.handle || "@itar"}
                            class="w-full bg-[#141415] border border-[#ededed]/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-[#ededed] outline-none focus:border-[#f0be2e]/60"
                            value={socials.sharedHandle || ""}
                            oninput={(e) =>
                              mutateDraftSocials((s) => {
                                s.sharedHandle = (e.currentTarget as HTMLInputElement).value;
                              })}
                          />
                        </label>
                      </div>

                      <!-- Sizing, Spacing, Delay & Color -->
                      <div class="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
                        <NumberInput
                          label="Icon Size"
                          unit="px"
                          min={32}
                          max={96}
                          step={2}
                          value={socials.sizePx}
                          onchange={(v) =>
                            mutateDraftSocials((s) => {
                              s.sizePx = v;
                            })}
                        />
                        <NumberInput
                          label="Spacing"
                          unit="px"
                          min={10}
                          max={52}
                          step={2}
                          value={socials.gapPx}
                          onchange={(v) =>
                            mutateDraftSocials((s) => {
                              s.gapPx = v;
                            })}
                        />
                        <NumberInput
                          label="Offset Y"
                          unit="px"
                          min={-300}
                          max={300}
                          step={6}
                          value={socials.offsetY ?? 0}
                          onchange={(v) =>
                            mutateDraftSocials((s) => {
                              s.offsetY = v;
                            })}
                        />
                        <NumberInput
                          label="Delay"
                          unit="s"
                          min={0}
                          max={4}
                          step={0.1}
                          precision={1}
                          value={socials.delaySec ?? 1.15}
                          onchange={(v) =>
                            mutateDraftSocials((s) => {
                              s.delaySec = v;
                            })}
                        />
                        <label class="space-y-1">
                          <span class="text-[11px] text-[#a1a1a6] block">Tint Color</span>
                          <input
                            type="color"
                            class="w-full h-7 rounded bg-[#141415] border border-[#ededed]/[0.12] cursor-pointer"
                            value={(socials.color || "#FAF4E8").startsWith("#") ? socials.color || "#FAF4E8" : "#FAF4E8"}
                            oninput={(e) =>
                              mutateDraftSocials((s) => {
                                s.color = (e.currentTarget as HTMLInputElement).value;
                              })}
                          />
                        </label>
                      </div>

                      <label class="px-3 py-2 rounded-lg bg-[#141415] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer max-w-xs">
                        <span class="text-xs text-[#ededed]">Show @handle labels</span>
                        <input
                          type="checkbox"
                          class="accent-[#f0be2e]"
                          checked={socials.showHandles}
                          onchange={(e) =>
                            mutateDraftSocials((s) => {
                              s.showHandles = (e.currentTarget as HTMLInputElement).checked;
                            })}
                        />
                      </label>

                      <!-- Optional per-platform handle overrides -->
                      {#if socials.items.length > 0 && (socials.style === "pill-handle" || socials.layout !== "row")}
                        <div class="space-y-1.5 pt-2 border-t border-[#ededed]/[0.06]">
                          <span class="text-[11px] text-[#a1a1a6] block">
                            Per-Platform Handle Overrides (optional)
                          </span>
                          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {#each socials.items as item (item.platform)}
                              {@const sp = SOCIAL_PLATFORM_MAP[item.platform]}
                              {#if sp}
                                <div class="flex items-center gap-2 bg-[#141415] border border-[#ededed]/[0.08] rounded-lg px-2 py-1">
                                  <span class="text-[11px] text-[#a1a1a6] w-20 truncate shrink-0">{sp.label}</span>
                                  <input
                                    type="text"
                                    placeholder={socials.sharedHandle || draft.handle || "@handle"}
                                    class="flex-1 min-w-0 bg-transparent text-xs text-[#ededed] placeholder:text-[#85858b] outline-none"
                                    value={item.handle || ""}
                                    oninput={(e) =>
                                      updateDraftSocialHandle(
                                        item.platform,
                                        (e.currentTarget as HTMLInputElement).value
                                      )}
                                  />
                                </div>
                              {/if}
                            {/each}
                          </div>
                        </div>
                      {/if}
                    </div>
                  {/if}
                </div>
              {/if}
            </section>

            <!-- Safe Zones -->
            <section class="space-y-3 pt-4 border-t border-[#ededed]/[0.08]">
              <div class="text-xs font-medium text-[#ededed]">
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

          <!-- TAB 6: DEFAULT THUMBNAIL / COVER PRESET -->
          {:else if activeTab === "thumbnail"}
            {@const td = draft.thumbnailDefaults ?? {}}
            <section class="space-y-4">
              <div class="flex items-center justify-between gap-3">
                <div>
                  <div class="text-xs font-medium text-[#ededed]">
                    Channel Default Thumbnail Recipe
                  </div>
                  <p class="text-[11px] text-[#85858b] mt-0.5">
                    Every project using this profile automatically inherits these cover defaults (customizable per episode).
                  </p>
                </div>
                <button
                  type="button"
                  class="h-8 px-3 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#f0be2e]/40 text-[#f0be2e] text-xs font-medium cursor-pointer shrink-0 transition-colors duration-150"
                  onclick={() =>
                    mutateDraft((p) => {
                      p.thumbnailDefaults = {
                        ...(p.thumbnailDefaults || {}),
                        ...createSamplePosterThumbnailPreset(previewFormat)
                      };
                    })}
                >
                  Apply Crimson Poster Preset
                </button>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Default Cover Layout</span>
                  <Select
                    size="sm"
                    value={td.layout || "cinematic"}
                    options={THUMB_LAYOUT_OPTIONS}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.thumbnailDefaults = { ...(p.thumbnailDefaults || {}), layout: v as ThumbnailLayout };
                      })}
                  />
                </div>
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Default Scrim Style</span>
                  <Select
                    size="sm"
                    value={td.scrimStyle || "center-radial"}
                    options={THUMB_SCRIM_OPTIONS}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.thumbnailDefaults = { ...(p.thumbnailDefaults || {}), scrimStyle: v as ThumbnailScrimStyle };
                      })}
                  />
                </div>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Cover Headline Font</span>
                  <FontPicker
                    size="sm"
                    value={td.fontFamily || draft.typography.displayAr}
                    families={editor.availableFontFamilies}
                    onImport={() => pickWorkspaceAsset("fonts")}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.thumbnailDefaults = { ...(p.thumbnailDefaults || {}), fontFamily: v };
                      })}
                  />
                </div>
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Word Highlight Style</span>
                  <div class="grid grid-cols-3 bg-[#141415] p-0.5 rounded-lg border border-[#ededed]/[0.1] text-[11px]">
                    {#each ([
                      { id: "text-color", label: "Color" },
                      { id: "marker-pill", label: "Pill" },
                      { id: "underline", label: "Underline" }
                    ] as const) as hs}
                      <button
                        type="button"
                        class="py-1 rounded cursor-pointer {(td.highlightStyle || 'text-color') === hs.id
                          ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                          : 'text-[#a1a1a6] hover:text-[#ededed]'}"
                        onclick={() =>
                          mutateDraft((p) => {
                            p.thumbnailDefaults = {
                              ...(p.thumbnailDefaults || {}),
                              highlightStyle: hs.id as ThumbnailHighlightStyle
                            };
                          })}
                      >
                        {hs.label}
                      </button>
                    {/each}
                  </div>
                </div>
              </div>

              <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
                <NumberInput
                  label="Scrim Dim"
                  unit="%"
                  min={0}
                  max={92}
                  step={2}
                  value={Math.round((td.dimOpacity ?? 0.42) * 100)}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.thumbnailDefaults = { ...(p.thumbnailDefaults || {}), dimOpacity: v / 100 };
                    })}
                />
                <NumberInput
                  label="Outline Width"
                  unit="px"
                  min={0}
                  max={18}
                  step={1}
                  value={td.strokeWidth ?? 4}
                  onchange={(v) =>
                    mutateDraft((p) => {
                      p.thumbnailDefaults = { ...(p.thumbnailDefaults || {}), strokeWidth: v };
                    })}
                />
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Bg Mode</span>
                  <Select
                    size="xs"
                    value={td.bgMode || "frame0"}
                    options={[
                      { value: "frame0", label: "Frame 0" },
                      { value: "gradient", label: "Gradient" },
                      { value: "solid", label: "Solid" }
                    ]}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.thumbnailDefaults = { ...(p.thumbnailDefaults || {}), bgMode: v as ThumbnailBgMode };
                      })}
                  />
                </div>
                <div class="space-y-1">
                  <span class="text-[11px] text-[#a1a1a6] block">Title Weight</span>
                  <Select
                    size="xs"
                    value={String(td.titleWeight ?? 800)}
                    options={WEIGHT_OPTIONS}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.thumbnailDefaults = { ...(p.thumbnailDefaults || {}), titleWeight: Number(v) };
                      })}
                  />
                </div>
              </div>

              {#if td.bgMode === "gradient"}
                <div class="grid grid-cols-3 gap-3 p-3 rounded-xl bg-[#19191b] border border-[#ededed]/[0.1] items-end">
                  <label class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Gradient Start</span>
                    <input
                      type="color"
                      class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                      value={td.bgGradientStart || draft.color.carbon}
                      oninput={(e) =>
                        mutateDraft((p) => {
                          p.thumbnailDefaults = {
                            ...(p.thumbnailDefaults || {}),
                            bgGradientStart: (e.currentTarget as HTMLInputElement).value
                          };
                        })}
                    />
                  </label>
                  <label class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Gradient End</span>
                    <input
                      type="color"
                      class="w-full h-7 rounded bg-[#19191b] border border-[#ededed]/[0.12] cursor-pointer"
                      value={td.bgGradientEnd || draft.color.accentSecondary}
                      oninput={(e) =>
                        mutateDraft((p) => {
                          p.thumbnailDefaults = {
                            ...(p.thumbnailDefaults || {}),
                            bgGradientEnd: (e.currentTarget as HTMLInputElement).value
                          };
                        })}
                    />
                  </label>
                  <NumberInput
                    label="Angle"
                    unit="°"
                    min={0}
                    max={360}
                    step={5}
                    value={td.bgGradientAngle ?? 135}
                    onchange={(v) =>
                      mutateDraft((p) => {
                        p.thumbnailDefaults = { ...(p.thumbnailDefaults || {}), bgGradientAngle: v };
                      })}
                  />
                </div>
              {/if}

              <div class="grid grid-cols-2 gap-3">
                <label class="px-3 py-2 rounded-lg bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer">
                  <span class="text-[#ededed]">Show Brand Logo on Cover</span>
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={td.showLogo ?? draft.hud.logo.mode !== "none"}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.thumbnailDefaults = {
                          ...(p.thumbnailDefaults || {}),
                          showLogo: (e.currentTarget as HTMLInputElement).checked
                        };
                      })}
                  />
                </label>
                <label class="px-3 py-2 rounded-lg bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer">
                  <span class="text-[#ededed]">Accent Frame Border</span>
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={Boolean(td.showFrameBorder)}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.thumbnailDefaults = {
                          ...(p.thumbnailDefaults || {}),
                          showFrameBorder: (e.currentTarget as HTMLInputElement).checked
                        };
                      })}
                  />
                </label>
                <label class="px-3 py-2 rounded-lg bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer">
                  <span class="text-[#ededed]">Golden Title Gradient</span>
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={Boolean(td.titleGradientEnabled ?? td.layout === "poster-card")}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.thumbnailDefaults = {
                          ...(p.thumbnailDefaults || {}),
                          titleGradientEnabled: (e.currentTarget as HTMLInputElement).checked
                        };
                      })}
                  />
                </label>
                <label class="px-3 py-2 rounded-lg bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer">
                  <span class="text-[#ededed]">Golden Divider Line</span>
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={Boolean(td.showDivider ?? td.layout === "poster-card")}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.thumbnailDefaults = {
                          ...(p.thumbnailDefaults || {}),
                          showDivider: (e.currentTarget as HTMLInputElement).checked
                        };
                      })}
                  />
                </label>
                <label class="px-3 py-2 rounded-lg bg-[#19191b] border border-[#ededed]/[0.08] flex items-center justify-between cursor-pointer">
                  <span class="text-[#ededed]">Light Streaks &amp; Dust FX</span>
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={Boolean(td.bgAtmosphere ?? td.layout === "poster-card")}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.thumbnailDefaults = {
                          ...(p.thumbnailDefaults || {}),
                          bgAtmosphere: (e.currentTarget as HTMLInputElement).checked
                        };
                      })}
                  />
                </label>
                {#if td.layout === "poster-card"}
                  <div class="space-y-1">
                    <span class="text-[11px] text-[#a1a1a6] block">Poster Card Frame</span>
                    <Select
                      size="xs"
                      value={td.cardFrameStyle || "torn-paper"}
                      options={CARD_FRAME_OPTIONS}
                      onchange={(v) =>
                        mutateDraft((p) => {
                          p.thumbnailDefaults = {
                            ...(p.thumbnailDefaults || {}),
                            cardFrameStyle: v as ThumbnailCardFrameStyle
                          };
                        })}
                    />
                  </div>
                {/if}
              </div>
            </section>

          <!-- TAB 7: AUDIO DEFAULTS -->
          {:else if activeTab === "audio"}
            <section class="space-y-4">
              <div class="text-xs font-medium text-[#ededed]">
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
                  class="px-3 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors duration-150 cursor-pointer disabled:opacity-35 shrink-0 {isPlayingBgmPreview
                    ? 'bg-amber-400 text-zinc-950 border-amber-300 font-semibold'
                    : 'bg-white/6 hover:bg-amber-400/20 text-[#ededed] border-[#ededed]/[0.1]'}"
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
                  class="px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-amber-400/20 border border-[#ededed]/[0.1] text-[#ededed] text-xs flex items-center gap-1 cursor-pointer shrink-0"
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

            <section class="space-y-4 pt-4 border-t border-[#ededed]/[0.08]">
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-[#ededed]">
                  Default Transition SFX ({editor.workspace?.sfx.length ?? 0} Clips Available)
                </span>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    class="accent-[#f0be2e]"
                    checked={Boolean(draft.audio?.enableSfx)}
                    onchange={(e) =>
                      mutateDraft((p) => {
                        p.audio = {
                          ...(p.audio || {}),
                          enableSfx: (e.currentTarget as HTMLInputElement).checked
                        };
                      })}
                  />
                  <span class="text-xs text-[#ededed]">Enable SFX by default</span>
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
                  class="px-3 py-1.5 rounded-lg bg-white/6 hover:bg-amber-400/20 border border-[#ededed]/[0.1] text-[#ededed] text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-35 shrink-0"
                  onclick={() => editor.previewSfx(currentSfxName || "auto")}
                >
                  <Volume2 class="w-3.5 h-3.5 text-amber-300" />
                  <span>Play</span>
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-amber-400/20 border border-[#ededed]/[0.1] text-[#ededed] text-xs flex items-center gap-1 cursor-pointer shrink-0"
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

    <!-- Column 3: Live Multi-Mode Canvas Preview -->
    <aside class="w-[340px] xl:w-[408px] shrink-0 bg-[#0f0f10] border-l border-[#ededed]/[0.08] flex flex-col overflow-hidden">
      <div class="h-10 px-3 bg-[#141415] border-b border-[#ededed]/[0.08] flex items-center justify-between gap-2 shrink-0">
        <div class="h-7 flex items-center bg-[#19191b] rounded-md p-0.5 border border-[#ededed]/[0.08] text-xs">
          <button
            type="button"
            class="h-6 px-2 rounded flex items-center gap-1 cursor-pointer transition-colors duration-150 mono-num {previewFormat === '9x16'
              ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'text-[#85858b] hover:text-[#ededed]'}"
            onclick={() => (previewFormat = "9x16")}
          >
            <Smartphone class="w-3 h-3 {previewFormat === '9x16' ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
            <span>9:16</span>
          </button>
          <button
            type="button"
            class="h-6 px-2 rounded flex items-center gap-1 cursor-pointer transition-colors duration-150 mono-num {previewFormat === '16x9'
              ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'text-[#85858b] hover:text-[#ededed]'}"
            onclick={() => (previewFormat = "16x9")}
          >
            <Monitor class="w-3 h-3 {previewFormat === '16x9' ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
            <span>16:9</span>
          </button>
        </div>

        <Select
          size="xs"
          value={previewMode}
          options={PREVIEW_MODE_OPTIONS}
          fullWidth={false}
          minMenuWidth={155}
          onchange={(v) => (previewMode = v as PreviewMode)}
        />

        <button
          type="button"
          class="w-7 h-7 flex items-center justify-center rounded-md border cursor-pointer transition-colors duration-150 {previewShowSafeZones
            ? 'bg-[#232325] text-[#f0be2e] border-[#f0be2e]/45'
            : 'bg-[#19191b] text-[#85858b] border-[#ededed]/[0.08] hover:text-[#ededed]'}"
          onclick={() => (previewShowSafeZones = !previewShowSafeZones)}
          title="Toggle safe zones"
        >
          <Shield class="w-3.5 h-3.5" strokeWidth={1.6} />
        </button>
      </div>

      <!-- Canvas Stage -->
      <div class="flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden">
        <div
          class="relative shadow-[0_12px_36px_rgba(0,0,0,0.65)] ring-1 ring-[#ededed]/[0.1] rounded-lg overflow-hidden bg-black flex items-center justify-center"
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
      <div class="p-3 bg-[#141415] border-t border-[#ededed]/[0.08] space-y-2.5 shrink-0 text-xs">
        <label class="space-y-1 block">
          <span class="text-[11px] font-medium text-[#a1a1a6]">
            Preview sample text
          </span>
          <input
            type="text"
            class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#ededed] rtl-input outline-none focus:border-[#f0be2e]/60"
            bind:value={sampleCaptionText}
          />
        </label>
        <label class="space-y-1 block">
          <span class="text-[11px] text-[#85858b]">Highlighted word</span>
          <input
            type="text"
            class="w-full h-8 bg-[#19191b] border border-[#ededed]/[0.1] rounded-md px-2.5 text-xs text-[#f0be2e] rtl-input outline-none focus:border-[#f0be2e]/60"
            bind:value={sampleHighlightWord}
          />
        </label>
      </div>
    </aside>
  </div>
</div>

<!-- Create New Profile Modal (Composable Recipes) -->
{#if newModalOpen}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div
    class="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget) newModalOpen = false;
    }}
  >
    <div class="w-full max-w-lg bg-[#19191b] border border-[#ededed]/[0.12] rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.65)] overflow-hidden">
      <div class="px-6 py-4 border-b border-[#ededed]/[0.08] bg-[#141415] flex items-center justify-between">
        <h2 class="text-sm font-medium text-[#ededed]">Create brand profile</h2>
        <button
          type="button"
          class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#232325] text-[#85858b] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
          onclick={() => (newModalOpen = false)}
        >
          <X class="w-4 h-4" strokeWidth={1.6} />
        </button>
      </div>
      <div class="p-6 space-y-4 text-xs">
        <label class="space-y-1.5 block">
          <span class="text-[#a1a1a6] font-medium">Profile name</span>
          <input
            type="text"
            placeholder="e.g. Arabic History Shorts"
            class="w-full h-9 bg-[#141415] border border-[#ededed]/[0.1] rounded-lg px-3 text-sm text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[#f0be2e]/60"
            bind:value={newProfileName}
            onkeydown={(e) => e.key === "Enter" && createNewFromModal()}
          />
        </label>

        <div class="space-y-2">
          <span class="text-[#a1a1a6] font-medium block">Start from recipe</span>
          <div class="space-y-1.5 max-h-72 overflow-y-auto pr-0.5">
            {#each PROFILE_STARTER_RECIPES as recipe (recipe.id)}
              <button
                type="button"
                class="w-full p-3 rounded-xl border text-left transition-colors duration-150 cursor-pointer flex items-start gap-2.5 {newRecipeId === recipe.id
                  ? 'bg-[#232325] border-[#f0be2e]/60 text-[#ededed]'
                  : 'bg-[#141415] border-[#ededed]/[0.08] text-[#a1a1a6] hover:border-[#ededed]/[0.18]'}"
                onclick={() => (newRecipeId = recipe.id)}
              >
                <span
                  class="w-2.5 h-2.5 rounded-full mt-1 shrink-0"
                  style:background-color={recipe.accent}
                ></span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-medium text-[#ededed]">{recipe.label}</span>
                    <span class="text-[11px] px-1.5 py-0.5 rounded bg-[#19191b] border border-[#ededed]/[0.08] text-[#85858b] mono-num">
                      {recipe.framingMode}
                    </span>
                  </div>
                  <div class="text-[11px] text-[#85858b] mt-0.5">{recipe.summary}</div>
                </div>
              </button>
            {/each}
          </div>
        </div>
      </div>
      <div class="px-6 py-4 bg-[#141415] border-t border-[#ededed]/[0.08] flex justify-end gap-2">
        <button
          type="button"
          class="h-9 px-3.5 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.08] text-xs text-[#ededed] transition-colors duration-150 cursor-pointer"
          onclick={() => (newModalOpen = false)}
        >
          Cancel
        </button>
        <button
          type="button"
          class="h-9 px-4 rounded-lg bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-semibold text-xs transition-colors duration-150 cursor-pointer"
          onclick={createNewFromModal}
        >
          Create profile
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- Delete Profile Confirmation Modal -->
{#if deleteConfirmId}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div
    class="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget) deleteConfirmId = null;
    }}
  >
    <div class="w-full max-w-sm bg-[#19191b] border border-[#ededed]/[0.12] rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.65)] overflow-hidden">
      <div class="p-6 space-y-2 text-xs">
        <h3 class="text-sm font-medium text-[#ededed]">Delete brand profile?</h3>
        <p class="text-[#a1a1a6] leading-relaxed">
          Permanently delete <span class="text-[#ededed] mono-num">{deleteConfirmId}.json</span>?
        </p>
      </div>
      <div class="px-6 py-4 bg-[#141415] border-t border-[#ededed]/[0.08] flex justify-end gap-2">
        <button
          type="button"
          class="h-8 px-3 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.08] text-xs text-[#ededed] transition-colors duration-150 cursor-pointer"
          onclick={() => (deleteConfirmId = null)}
        >
          Cancel
        </button>
        <button
          type="button"
          class="h-8 px-3.5 rounded-lg bg-[#e5484d] hover:bg-[#eb5e62] text-white font-medium text-xs transition-colors duration-150 cursor-pointer"
          onclick={confirmDeleteProfile}
        >
          Delete
        </button>
      </div>
    </div>
  </div>
{/if}
