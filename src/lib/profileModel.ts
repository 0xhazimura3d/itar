import type {
  BrandLogoConfig,
  BrandProfile,
  OutroSocialConfig,
  PersistentTitleConfig,
  ProfileEvidenceWallConfig,
  ProfileHudConfig,
  ProfileLocaleConfig,
  ProfileMediaFraming,
  ProfileMediaFramingMode,
  ProfileMotionConfig,
  ProfileOutroConfig,
  ProfileOutroMode,
  ThumbnailConfig
} from "./types";

export const PROFILE_SCHEMA_VERSION = 2;

export const DEFAULT_PERSISTENT_TITLE_CONFIG: Required<PersistentTitleConfig> = {
  enabled: false,
  text: "",
  fontFamily: "",
  fontWeight: 800,
  fontSize9x16: 54,
  fontSize16x9: 40,
  color: "#FFD639",
  strokeColor: "#0C0C0B",
  strokeWidth: 3,
  shadowOpacity: 0.82,
  glowColor: "#FFBA24",
  glowBlur: 12,
  position: "below-logo",
  offsetX: 0,
  offsetY: 0,
  opacity: 1,
  showAccentLine: false,
  accentLineColor: "#FFD639",
  maxWidthPct: 84
};

export const DEFAULT_OUTRO_SOCIALS_CONFIG: OutroSocialConfig = {
  enabled: false,
  items: [
    { platform: "youtube" },
    { platform: "tiktok" },
    { platform: "instagram" },
    { platform: "x" },
    { platform: "telegram" }
  ],
  style: "brand-circle",
  layout: "row",
  animation: "stagger-pop",
  sizePx: 58,
  gapPx: 22,
  showHandles: true,
  sharedHandle: "",
  headerText: "",
  color: "#FAF4E8",
  offsetY: 0,
  delaySec: 1.15
};

/**
 * Returns the configurable Cover Sample poster recipe (crimson radial backdrop,
 * atmospheric streaks & sparkles, luminous golden gradient headline, tapered
 * golden divider, champagne-gold part subtitle, and tilted torn-paper taped photo card).
 */
export function createSamplePosterThumbnailPreset(
  format: "9x16" | "16x9" = "9x16"
): Partial<ThumbnailConfig> {
  const isPortrait = format === "9x16";
  return {
    layout: "poster-card",
    bgMode: "gradient",
    bgGradientType: "radial",
    bgGradientStart: "#8A1019",
    bgGradientEnd: "#3E0409",
    bgColor: "#5C0910",
    bgAtmosphere: true,
    bgAtmosphereOpacity: 0.7,
    scrimStyle: "center-radial",
    dimOpacity: 0.12,
    blurPx: 0,
    positionY: "center",
    offsetX: 0,
    offsetY: 0,
    align: "center",
    fontFamily: "Alexandria",
    titleWeight: 900,
    subtitleFontFamily: "Alexandria",
    subtitleWeight: 700,
    titleSize: isPortrait ? 132 : 84,
    subtitleSize: isPortrait ? 58 : 38,
    lineHeight: 1.18,
    letterSpacing: 0,
    titleRotation: 0,
    textColor: "#FFD639",
    subtitleColor: "#F3D37A",
    accentColor: "#FFD639",
    strokeColor: "#3D0509",
    strokeWidth: 0,
    shadowStrength: 0.68,
    titleGlowColor: "#FFB820",
    titleGlowBlur: 28,
    titleGradientEnabled: true,
    titleGradientTop: "#FFE868",
    titleGradientBottom: "#F09B0E",
    showDivider: true,
    dividerColor: "#FFD94A",
    dividerWidthPct: 54,
    titleBoxEnabled: false,
    showLogo: true,
    logoScalePct: isPortrait ? 30 : 16,
    showFrameBorder: false,
    cardFrameStyle: "torn-paper",
    cardTapeEnabled: true,
    cardTapeColor: "#D6AE91",
    cardBorderColor: "#F2EAE0",
    cardTiltDeg: 1.8,
    cardWidthPct: isPortrait ? 82 : 44,
    cardAspect: "16:10",
    cardOffsetY: 0,
    cardImageScale: 1,
    cardImageCropX: 0,
    cardImageCropY: 0,
    cardGrayscale: false
  };
}

export const DEFAULT_EVIDENCE_WALL_CONFIG: ProfileEvidenceWallConfig = {
  surface: "dark-slate",
  pattern: "zigzag",
  threadMode: "draw-live",
  threadColor: "#D92027",
  threadWidth: 6,
  showCrossLinks: true,
  showStickyNotes: true,
  cameraTravelSec: 0.8,
  cameraPullback: 0.72,
  focusZoom: 1.05,
  showIntroOverview: true
};

export type ProfileStarterRecipeId =
  | "cinematic-shorts"
  | "evidence-board"
  | "investigation-wall"
  | "corkboard-dossier"
  | "ottoman-parchment"
  | "noir-crime-dossier"
  | "al-ajil-explainer"
  | "kufi-brutalist-editorial"
  | "editorial-explainer"
  | "minimal-arabic"
  | "news-breaking";

export interface ProfileStarterRecipe {
  id: ProfileStarterRecipeId;
  label: string;
  summary: string;
  framingMode: ProfileMediaFramingMode;
  accent: string;
}

export const PROFILE_STARTER_RECIPES: ProfileStarterRecipe[] = [
  {
    id: "cinematic-shorts",
    label: "Cinematic Arabic Shorts",
    summary: "Full-bleed footage, balanced dark scrim, bold Cairo karaoke captions & animated logo outro",
    framingMode: "full-bleed",
    accent: "#F5C518"
  },
  {
    id: "evidence-board",
    label: "Documentary Evidence Board",
    summary: "Ribbed desk backdrop, pinned Polaroid photo stack, torn-paper karaoke captions & RTL progress bar",
    framingMode: "polaroid",
    accent: "#E5A93C"
  },
  {
    id: "investigation-wall",
    label: "Investigation Wall (Red Thread)",
    summary: "2D detective wall with red yarn linking pinned clues, sweeping camera pan & torn-paper captions",
    framingMode: "evidence-wall",
    accent: "#DC2626"
  },
  {
    id: "corkboard-dossier",
    label: "Corkboard Conspiracy",
    summary: "Real photographic corkboard with full red-thread web, yellow sticky notes, Polaroids & camera glide",
    framingMode: "evidence-wall",
    accent: "#D97706"
  },
  {
    id: "ottoman-parchment",
    label: "المخطوطة — Ottoman Parchment",
    summary: "Real aged parchment paper, gold-framed cards, Amiri & El Messiri type, Hijaz oud BGM & paper-flip SFX",
    framingMode: "framed-card",
    accent: "#D4A43C"
  },
  {
    id: "noir-crime-dossier",
    label: "الملف السري — Noir Crime Dossier",
    summary: "Real concrete-slate wall, tilted crimson inset frames, karaoke box pills & dossier stamp SFX",
    framingMode: "inset",
    accent: "#E11D48"
  },
  {
    id: "al-ajil-explainer",
    label: "العاجل — High-Impact News",
    summary: "Full-bleed visuals, strong bottom fade, brushed dark metal slides, Changa bold-stroke & amber pills",
    framingMode: "full-bleed",
    accent: "#FACC15"
  },
  {
    id: "kufi-brutalist-editorial",
    label: "الخط الكوفي — Brutalist Editorial",
    summary: "Real tactile rag paper, thick ink borders, Noto Kufi & Alexandria black karaoke boxes & crisp clicks",
    framingMode: "framed-card",
    accent: "#141413"
  },
  {
    id: "editorial-explainer",
    label: "Editorial Framed Explainer",
    summary: "Framed rounded media cards over halftone dark canvas, cyan editorial pill captions & clean CTA outro",
    framingMode: "framed-card",
    accent: "#38BDF8"
  },
  {
    id: "minimal-arabic",
    label: "Minimalist Arabic Essay",
    summary: "Soft inset media framing, refined El Messiri & Tajawal typography, minimal shadow underline captions",
    framingMode: "inset",
    accent: "#EAB308"
  },
  {
    id: "news-breaking",
    label: "Breaking / Investigative Desk",
    summary: "High-contrast crimson & amber palette, corner channel tag, bold stroke captions & breaking banner cover",
    framingMode: "full-bleed",
    accent: "#EF4444"
  }
];

function isLegacyMontasironProfile(raw: Partial<BrandProfile>): boolean {
  const id = (raw.id || "").toLowerCase();
  const handle = (raw.handle || "").toLowerCase();
  const nameAr = raw.nameAr || "";
  return (
    id.includes("montasron") ||
    id.includes("muntasirun") ||
    handle.includes("muntasirun") ||
    nameAr.includes("المنتصرون")
  );
}

/**
 * Seamlessly upgrades any v1 (or partial v2) BrandProfile into a fully populated,
 * orthogonal v2 composable profile — preserving 100% visual parity for existing
 * workspace profiles such as `montasron-cinematic.json` and `al-muntasirun.json`.
 */
export function normalizeProfile(rawInput: Partial<BrandProfile> | null | undefined): BrandProfile {
  const raw: Partial<BrandProfile> = rawInput ? JSON.parse(JSON.stringify(rawInput)) : {};
  const legacyLayout = raw.layout;
  const legacyMontasiron = isLegacyMontasironProfile(raw);

  const rawColor: Partial<BrandProfile["color"]> = raw.color || {};
  const color: BrandProfile["color"] = {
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

  const rawTypo: Partial<BrandProfile["typography"]> = raw.typography || {};
  const typography: BrandProfile["typography"] = {
    displayAr: "Cairo",
    bodyUi: "Cairo",
    monoTech: "JetBrains Mono",
    fallbackDisplayAr: "Amiri",
    fallbackBodyUi: "IBM Plex Sans Arabic",
    fonts: [],
    ...rawTypo
  };

  const rawBg: Partial<BrandProfile["background"]> = raw.background || {};
  const background: BrandProfile["background"] = {
    defaultSurface: "carbon",
    vignette: true,
    ...rawBg
  };

  const rawLocale: Partial<ProfileLocaleConfig> = raw.locale || {};
  const locale: ProfileLocaleConfig = {
    primary: rawLocale.primary ?? "ar",
    direction: rawLocale.direction ?? (rawLocale.primary === "en" ? "ltr" : "rtl"),
    numerals: rawLocale.numerals ?? "western"
  };

  // --- Composable Layer: Media Framing ---
  const inferredFramingMode: ProfileMediaFramingMode =
    raw.framing?.mode ??
    (legacyLayout === "evidence-board"
      ? "polaroid"
      : legacyLayout === "editorial"
        ? "framed-card"
        : "full-bleed");

  const rawFraming: Partial<ProfileMediaFraming> = raw.framing || {};
  const isBoardFraming =
    inferredFramingMode === "polaroid" || inferredFramingMode === "evidence-wall";
  const wall: ProfileEvidenceWallConfig = {
    ...DEFAULT_EVIDENCE_WALL_CONFIG,
    ...(rawFraming.wall || {})
  };
  const framing: ProfileMediaFraming = {
    mode: inferredFramingMode,
    scrimStyle:
      rawFraming.scrimStyle ??
      (isBoardFraming ? "none" : "uniform"),
    scrimOpacity:
      rawFraming.scrimOpacity ??
      (isBoardFraming
        ? 0
        : raw.cinematic?.scrimDimOpacity ?? 0.35),
    borderRadius:
      rawFraming.borderRadius ??
      (inferredFramingMode === "framed-card"
        ? 24
        : inferredFramingMode === "inset"
          ? 18
          : isBoardFraming
            ? 8
            : 0),
    borderWidth:
      rawFraming.borderWidth ??
      (inferredFramingMode === "framed-card" || inferredFramingMode === "inset" ? 2 : 0),
    borderColor: rawFraming.borderColor ?? color.borderOnDark,
    paddingPct:
      rawFraming.paddingPct ??
      (inferredFramingMode === "framed-card"
        ? 6
        : inferredFramingMode === "inset"
          ? 10
          : 0),
    shadowStrength:
      rawFraming.shadowStrength ?? (inferredFramingMode === "full-bleed" ? 0 : 0.72),
    tiltDeg: rawFraming.tiltDeg ?? (isBoardFraming ? 2.2 : 0),
    stackDepth: rawFraming.stackDepth ?? raw.board?.stackDepth ?? 3,
    wall
  };

  // --- Composable Layer: Persistent Chrome / HUD ---
  const rawLogoSrc: Partial<BrandLogoConfig> = raw.hud?.logo ?? raw.logo ?? {};
  const inferredLogoMode =
    rawLogoSrc.mode ??
    (raw.cinematic?.showTopLogo ? "builtin-montasiron" : "none");

  const logo: BrandLogoConfig = {
    mode: inferredLogoMode,
    file: rawLogoSrc.file ?? "",
    position: rawLogoSrc.position ?? "top-center",
    widthPct9x16: rawLogoSrc.widthPct9x16 ?? raw.cinematic?.topLogoWidthPct9x16 ?? 23,
    widthPct16x9: rawLogoSrc.widthPct16x9 ?? raw.cinematic?.topLogoWidthPct16x9 ?? 12,
    marginX: rawLogoSrc.marginX ?? 56,
    marginY: rawLogoSrc.marginY ?? 72,
    opacity: rawLogoSrc.opacity ?? 1
  };

  const rawPb = raw.hud?.progressBar;
  const rawTag = raw.hud?.cornerTag;
  const rawPt = raw.hud?.persistentTitle;
  const hud: ProfileHudConfig = {
    logo,
    progressBar: {
      enabled: rawPb?.enabled ?? Boolean(raw.board?.showProgressBar),
      position: rawPb?.position ?? "bottom",
      heightPx: rawPb?.heightPx ?? 8,
      color: rawPb?.color ?? color.accentPrimary,
      trackColor: rawPb?.trackColor ?? "rgba(255, 255, 255, 0.16)",
      marginY: rawPb?.marginY ?? 62
    },
    cornerTag: {
      enabled: rawTag?.enabled ?? false,
      text: rawTag?.text ?? "",
      position: rawTag?.position ?? "top-right",
      style: rawTag?.style ?? "pill",
      opacity: rawTag?.opacity ?? 0.9
    },
    persistentTitle: {
      ...DEFAULT_PERSISTENT_TITLE_CONFIG,
      color: color.accentPrimary || DEFAULT_PERSISTENT_TITLE_CONFIG.color,
      glowColor: color.accentPrimary || DEFAULT_PERSISTENT_TITLE_CONFIG.glowColor,
      accentLineColor: color.accentPrimary || DEFAULT_PERSISTENT_TITLE_CONFIG.accentLineColor,
      ...(rawPt || {})
    }
  };

  // --- Composable Layer: Outro ---
  const rawOutro: Partial<ProfileOutroConfig> = raw.outro || {};
  const inferredOutroMode: ProfileOutroMode =
    rawOutro.mode ?? (legacyMontasiron ? "builtin-montasiron" : "logo-cta");
  const rawSocials = rawOutro.socials;
  const outro: ProfileOutroConfig = {
    mode: inferredOutroMode,
    autoAppend: rawOutro.autoAppend ?? Boolean(raw.cinematic?.autoAppendOutro),
    durationSec: rawOutro.durationSec ?? raw.cinematic?.outroDurationSec ?? 3.5,
    transparentBg:
      rawOutro.transparentBg ??
      (raw.cinematic?.outroTransparentBg ?? inferredFramingMode === "full-bleed"),
    dimOpacity: rawOutro.dimOpacity ?? raw.cinematic?.outroDimOpacity ?? 0.55,
    blurPx: rawOutro.blurPx ?? raw.cinematic?.outroBlurPx ?? 4,
    ctaText: rawOutro.ctaText ?? "",
    showHandle: rawOutro.showHandle ?? true,
    showTagline: rawOutro.showTagline ?? true,
    socials: {
      ...DEFAULT_OUTRO_SOCIALS_CONFIG,
      ...(rawSocials || {}),
      items: Array.isArray(rawSocials?.items)
        ? rawSocials.items.map((it) => ({ ...it }))
        : DEFAULT_OUTRO_SOCIALS_CONFIG.items.map((it) => ({ ...it }))
    }
  };

  // --- Composable Layer: Motion & Pacing ---
  const rawMotion: Partial<ProfileMotionConfig> = raw.motion || {};
  const motion: ProfileMotionConfig = {
    defaultMotion: rawMotion.defaultMotion ?? "zoom-in-slow",
    alternateMotion: rawMotion.alternateMotion ?? true,
    defaultTransition: rawMotion.defaultTransition ?? "none",
    defaultTransitionDuration: rawMotion.defaultTransitionDuration ?? 0.35,
    targetSceneSec: rawMotion.targetSceneSec ?? raw.cinematic?.targetSceneSec ?? 3.5
  };

  // --- Captions ---
  const rawCap: Partial<BrandProfile["captions"]> = raw.captions || {};
  const captions: BrandProfile["captions"] = {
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
    highlightOpacity: 1,
    highlightRadius: 10,
    animation: "fade-slide",
    uppercase: false,
    pillBg: "rgba(16, 18, 24, 0.88)",
    pillText: "#FAF4E8",
    upcomingText: "#9C9284",
    highlightBg: color.accentPrimary,
    highlightText: color.accentPrimary,
    strokeColor: "#0C0C0B",
    maxWordsPerBeat: 5,
    zone9x16: { top: 680, left: 80, width: 920, height: 520 },
    zone16x9: { top: 760, left: 180, width: 1560, height: 220 },
    ...rawCap
  };

  // --- Safe Zones ---
  const rawSz9: Partial<BrandProfile["safeZones"]["9x16"]> = raw.safeZones?.["9x16"] || {};
  const rawSz16: Partial<BrandProfile["safeZones"]["16x9"]> = raw.safeZones?.["16x9"] || {};
  const safeZones: BrandProfile["safeZones"] = {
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

  // --- Audio ---
  const rawAudio: Partial<NonNullable<BrandProfile["audio"]>> = raw.audio || {};
  const audio: NonNullable<BrandProfile["audio"]> = {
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

  // --- Thumbnail Defaults ---
  const rawThumb: Partial<ThumbnailConfig> = raw.thumbnailDefaults || {};
  const thumbnailDefaults: Partial<ThumbnailConfig> = {
    layout:
      rawThumb.layout ??
      (framing.mode === "polaroid" || framing.mode === "evidence-wall"
        ? "evidence-dossier"
        : framing.mode === "framed-card"
          ? "editorial-box"
          : "cinematic"),
    scrimStyle: rawThumb.scrimStyle ?? "center-radial",
    dimOpacity: rawThumb.dimOpacity ?? 0.42,
    highlightStyle: rawThumb.highlightStyle ?? "text-color",
    showLogo: rawThumb.showLogo ?? logo.mode !== "none",
    showFrameBorder: rawThumb.showFrameBorder ?? false,
    ...rawThumb
  };

  const derivedLayout: BrandProfile["layout"] =
    framing.mode === "polaroid" || framing.mode === "evidence-wall"
      ? "evidence-board"
      : framing.mode === "framed-card"
        ? "editorial"
        : "cinematic-video";

  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    id: raw.id || "custom-profile",
    name: raw.name || "Custom Profile",
    nameAr: raw.nameAr || "",
    taglineAr: raw.taglineAr || "",
    handle: raw.handle || "@itar",
    tagline: raw.tagline || "",
    description: raw.description || "",
    layout: derivedLayout,
    locale,
    color,
    typography,
    background,
    framing,
    hud,
    outro,
    motion,
    thumbnailDefaults,
    // Keep legacy mirrors in sync so older tools or scripts stay compatible
    logo: { ...logo },
    board: {
      enabled: framing.mode === "polaroid",
      showLogo: logo.mode !== "none",
      showProgressBar: hud.progressBar.enabled,
      stackDepth: framing.stackDepth
    },
    cinematic: {
      showTopLogo: logo.mode !== "none",
      topLogoWidthPct9x16: logo.widthPct9x16 ?? 23,
      topLogoWidthPct16x9: logo.widthPct16x9 ?? 12,
      scrimDimOpacity: framing.scrimOpacity,
      outroDurationSec: outro.durationSec,
      outroDimOpacity: outro.dimOpacity,
      outroBlurPx: outro.blurPx,
      targetSceneSec: motion.targetSceneSec,
      autoAppendOutro: outro.autoAppend,
      outroTransparentBg: outro.transparentBg
    },
    captions,
    safeZones,
    audio
  };
}

/**
 * Prepares a normalized v2 profile JSON object ready for disk persistence,
 * keeping legacy mirrors synchronized with the composable v2 layers.
 */
export function prepareProfileForSave(profile: BrandProfile): BrandProfile {
  return normalizeProfile({ ...profile, schemaVersion: PROFILE_SCHEMA_VERSION });
}

/**
 * Creates a brand-new v2 composable profile from a starter recipe.
 */
export function createProfileFromRecipe(
  recipeId: ProfileStarterRecipeId,
  id: string,
  name: string
): BrandProfile {
  const base = normalizeProfile({
    schemaVersion: PROFILE_SCHEMA_VERSION,
    id,
    name: name.trim() || "New Profile",
    handle: "@itar"
  });

  if (recipeId === "cinematic-shorts") {
    base.framing = {
      mode: "full-bleed",
      scrimStyle: "bottom-fade",
      scrimOpacity: 0.36,
      borderRadius: 0,
      borderWidth: 0,
      paddingPct: 0,
      shadowStrength: 0,
      tiltDeg: 0,
      stackDepth: 3
    };
    base.typography.displayAr = "Cairo";
    base.typography.bodyUi = "Cairo";
    base.captions.style = "karaoke-box";
    base.captions.fontWeight = 800;
    base.captions.highlightMode = "pill";
    base.captions.highlightBg = "#F5C518";
    base.captions.highlightText = "#0C0C0B";
    base.captions.pillBg = "rgba(12, 13, 18, 0.84)";
    base.outro!.mode = "logo-cta";
    base.outro!.transparentBg = true;
    base.motion!.defaultMotion = "zoom-in-slow";
    base.motion!.defaultTransition = "crossfade";
    base.motion!.defaultTransitionDuration = 0.25;
    base.thumbnailDefaults = {
      layout: "youtube-impact",
      highlightStyle: "marker-pill",
      dimOpacity: 0.42,
      scrimStyle: "center-radial",
      showLogo: true,
      showFrameBorder: false
    };
  } else if (recipeId === "evidence-board") {
    base.background.ribbedBoard = true;
    base.framing = {
      mode: "polaroid",
      scrimStyle: "none",
      scrimOpacity: 0,
      borderRadius: 8,
      borderWidth: 0,
      paddingPct: 6,
      shadowStrength: 0.82,
      tiltDeg: 1.6,
      stackDepth: 3
    };
    base.hud!.progressBar.enabled = true;
    base.color.accentPrimary = "#E5A93C";
    base.color.accentSecondary = "#B83227";
    base.typography.displayAr = "Amiri";
    base.typography.bodyUi = "IBM Plex Sans Arabic";
    base.captions.style = "torn-paper";
    base.captions.fontSize9x16 = 62;
    base.captions.pillBg = "#FBF7EE";
    base.captions.pillText = "#171513";
    base.captions.highlightBg = "#E5A93C";
    base.captions.highlightText = "#171513";
    base.outro!.mode = "logo-cta";
    base.outro!.transparentBg = false;
    base.thumbnailDefaults = {
      layout: "evidence-dossier",
      highlightStyle: "text-color",
      dimOpacity: 0.36,
      showFrameBorder: false
    };
  } else if (recipeId === "investigation-wall") {
    base.color.carbon = "#141720";
    base.color.carbonElevated = "#1F2432";
    base.color.accentPrimary = "#F5C518";
    base.color.accentSecondary = "#D92027";
    base.color.paperCard = "#FAF5E8";
    base.background.vignette = true;
    base.framing = {
      mode: "evidence-wall",
      scrimStyle: "none",
      scrimOpacity: 0,
      borderRadius: 6,
      borderWidth: 0,
      paddingPct: 0,
      shadowStrength: 0.8,
      tiltDeg: 3.2,
      stackDepth: 1,
      wall: {
        surface: "dark-slate",
        pattern: "zigzag",
        threadMode: "draw-live",
        threadColor: "#D92027",
        threadWidth: 6,
        showCrossLinks: true,
        showStickyNotes: true,
        cameraTravelSec: 0.8,
        cameraPullback: 0.72,
        focusZoom: 1.05,
        showIntroOverview: true
      }
    };
    base.hud!.progressBar = {
      enabled: true,
      position: "bottom",
      heightPx: 6,
      color: "#D92027",
      trackColor: "rgba(255, 255, 255, 0.16)",
      marginY: 46
    };
    base.hud!.cornerTag = {
      enabled: true,
      text: "ملف التحقيق",
      position: "top-right",
      style: "pill",
      opacity: 0.92
    };
    base.typography.displayAr = "Amiri";
    base.typography.bodyUi = "Alexandria";
    base.captions.style = "torn-paper";
    base.captions.fontSize9x16 = 66;
    base.captions.pillBg = "#F4EEDC";
    base.captions.pillText = "#141413";
    base.captions.highlightBg = "#F5C518";
    base.captions.highlightText = "#141413";
    base.captions.zone9x16 = { top: 1415, left: 44, width: 992, height: 310 };
    base.motion!.defaultTransition = "none";
    base.outro!.transparentBg = true;
    base.audio!.enableSfx = true;
    base.thumbnailDefaults = {
      layout: "evidence-dossier",
      highlightStyle: "marker-pill",
      accentColor: "#D92027",
      dimOpacity: 0.38,
      showFrameBorder: false
    };
  } else if (recipeId === "corkboard-dossier") {
    base.color.carbon = "#6E4B2E";
    base.color.carbonElevated = "#855C3A";
    base.color.accentPrimary = "#F5C518";
    base.color.accentSecondary = "#C81E28";
    base.color.paperCard = "#FAF4E6";
    base.background.vignette = true;
    base.framing = {
      mode: "evidence-wall",
      scrimStyle: "none",
      scrimOpacity: 0,
      borderRadius: 6,
      borderWidth: 0,
      paddingPct: 0,
      shadowStrength: 0.78,
      tiltDeg: 3.6,
      stackDepth: 1,
      wall: {
        surface: "cork",
        pattern: "web",
        threadMode: "full-web",
        threadColor: "#C81E28",
        threadWidth: 6,
        showCrossLinks: true,
        showStickyNotes: true,
        cameraTravelSec: 0.85,
        cameraPullback: 0.68,
        focusZoom: 1.05,
        showIntroOverview: true
      }
    };
    base.hud!.progressBar = {
      enabled: true,
      position: "bottom",
      heightPx: 6,
      color: "#F5C518",
      trackColor: "rgba(0, 0, 0, 0.28)",
      marginY: 46
    };
    base.typography.displayAr = "Amiri";
    base.typography.bodyUi = "IBM Plex Sans Arabic";
    base.captions.style = "torn-paper";
    base.captions.fontSize9x16 = 66;
    base.captions.pillBg = "#FAF4E6";
    base.captions.pillText = "#1C140D";
    base.captions.highlightBg = "#F5C518";
    base.captions.highlightText = "#1C140D";
    base.captions.zone9x16 = { top: 1415, left: 44, width: 992, height: 310 };
    base.motion!.defaultTransition = "none";
    base.outro!.transparentBg = true;
    base.audio!.enableSfx = true;
    base.thumbnailDefaults = {
      layout: "evidence-dossier",
      highlightStyle: "text-color",
      dimOpacity: 0.35,
      showFrameBorder: false
    };
  } else if (recipeId === "ottoman-parchment") {
    base.nameAr = "المخطوطة";
    base.color.carbon = "#201710";
    base.color.carbonElevated = "#322419";
    base.color.accentPrimary = "#D4A43C";
    base.color.paperCard = "#F7EEDB";
    base.background.texture = "tex_parchment_paper.jpg";
    base.background.textureOpacity = 0.44;
    base.background.fullBackground = false;
    base.background.ribbedBoard = false;
    base.framing = {
      mode: "framed-card",
      scrimStyle: "bottom-fade",
      scrimOpacity: 0.26,
      borderRadius: 8,
      borderWidth: 2,
      borderColor: "#C9A45C",
      paddingPct: 7,
      shadowStrength: 0.78,
      tiltDeg: 0,
      stackDepth: 1
    };
    base.hud!.cornerTag = { enabled: true, text: "أرشيف", position: "top-right", style: "pill", opacity: 0.92 };
    base.hud!.progressBar = { enabled: true, position: "bottom", heightPx: 5, color: "#D4A43C", trackColor: "rgba(244,233,212,0.18)", marginY: 48 };
    base.typography.displayAr = "Amiri";
    base.typography.bodyUi = "El Messiri";
    base.captions.style = "torn-paper";
    base.captions.pillBg = "#F4E9D4";
    base.captions.pillText = "#1D130B";
    base.captions.highlightBg = "#D4A43C";
    base.captions.highlightText = "#1D130B";
    base.motion!.defaultTransition = "crossfade";
    base.motion!.defaultTransitionDuration = 0.45;
    base.motion!.targetSceneSec = 4.0;
    base.audio!.defaultBgm = "bgm_historical_oud_ambient.mp3";
    base.audio!.enableSfx = true;
    base.audio!.defaultSfx = ["sfx_paper_flip.m4a"];
    base.thumbnailDefaults = { layout: "evidence-dossier", highlightStyle: "text-color", accentColor: "#D4A43C", dimOpacity: 0.4, showFrameBorder: true };
  } else if (recipeId === "noir-crime-dossier") {
    base.nameAr = "الملف السري";
    base.color.carbon = "#0C0E12";
    base.color.carbonElevated = "#161A22";
    base.color.accentPrimary = "#E11D48";
    base.background.texture = "tex_noir_concrete_slate.jpg";
    base.background.textureOpacity = 0.36;
    base.background.fullBackground = false;
    base.background.ribbedBoard = false;
    base.framing = {
      mode: "inset",
      scrimStyle: "radial",
      scrimOpacity: 0.24,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: "rgba(225, 29, 72, 0.55)",
      paddingPct: 9,
      shadowStrength: 0.85,
      tiltDeg: -1.2,
      stackDepth: 1
    };
    base.hud!.cornerTag = { enabled: true, text: "وثيقة سرية", position: "top-right", style: "pill", opacity: 0.94 };
    base.hud!.progressBar = { enabled: true, position: "top", heightPx: 5, color: "#E11D48", trackColor: "rgba(255,255,255,0.12)", marginY: 32 };
    base.typography.displayAr = "Cairo";
    base.typography.bodyUi = "IBM Plex Sans Arabic";
    base.captions.style = "karaoke-box";
    base.captions.pillBg = "rgba(10, 12, 16, 0.88)";
    base.captions.highlightBg = "#E11D48";
    base.captions.highlightText = "#FFFFFF";
    base.captions.highlightMode = "pill";
    base.captions.animation = "pop";
    base.motion!.defaultMotion = "zoom-in";
    base.motion!.defaultTransition = "fade-black";
    base.motion!.defaultTransitionDuration = 0.3;
    base.audio!.defaultBgm = "bgm_dark_ambient_mystery.mp3";
    base.audio!.enableSfx = true;
    base.audio!.defaultSfx = ["sfx_stamp_dossier.m4a", "sfx_camera_shutter.m4a"];
    base.thumbnailDefaults = { layout: "evidence-dossier", highlightStyle: "marker-pill", accentColor: "#E11D48", dimOpacity: 0.48, showFrameBorder: true };
  } else if (recipeId === "al-ajil-explainer") {
    base.nameAr = "العاجل";
    base.color.carbon = "#0A0D14";
    base.color.accentPrimary = "#FACC15";
    base.color.accentSecondary = "#38BDF8";
    base.background.texture = "tex_broadcast_dark_metal.jpg";
    base.background.textureOpacity = 0.28;
    base.framing = {
      mode: "full-bleed",
      scrimStyle: "bottom-fade",
      scrimOpacity: 0.68,
      borderRadius: 0,
      borderWidth: 0,
      paddingPct: 0,
      shadowStrength: 0,
      tiltDeg: 0,
      stackDepth: 1
    };
    base.hud!.cornerTag = { enabled: true, text: "تحليل عاجل", position: "top-right", style: "pill", opacity: 0.96 };
    base.hud!.progressBar = { enabled: true, position: "top", heightPx: 6, color: "#FACC15", trackColor: "rgba(255,255,255,0.16)", marginY: 28 };
    base.typography.displayAr = "Changa";
    base.typography.bodyUi = "Cairo";
    base.captions.style = "bold-stroke";
    base.captions.fontWeight = 800;
    base.captions.strokeWidth = 6;
    base.captions.highlightMode = "pill";
    base.captions.highlightBg = "#FACC15";
    base.captions.highlightText = "#090B10";
    base.captions.animation = "pop";
    base.motion!.defaultMotion = "zoom-in";
    base.motion!.defaultTransition = "slide-left";
    base.motion!.defaultTransitionDuration = 0.24;
    base.motion!.targetSceneSec = 2.6;
    base.audio!.defaultBgm = "bgm_documentary_suspense.mp3";
    base.audio!.enableSfx = true;
    base.audio!.defaultSfx = ["sfx_whoosh_fast.m4a", "sfx_ding_reveal.m4a"];
    base.thumbnailDefaults = { layout: "breaking-banner", highlightStyle: "marker-pill", accentColor: "#FACC15", dimOpacity: 0.45 };
  } else if (recipeId === "kufi-brutalist-editorial") {
    base.nameAr = "الخط الكوفي";
    base.color.carbon = "#EFECE4";
    base.color.carbonElevated = "#E2DDD1";
    base.color.inkOnDark = "#FAF6EE";
    base.color.accentPrimary = "#F5C518";
    base.background.defaultSurface = "paper";
    base.background.texture = "tex_editorial_rag_paper.jpg";
    base.background.textureOpacity = 1;
    base.background.fullBackground = true;
    base.background.ribbedBoard = false;
    base.background.vignette = false;
    base.framing = {
      mode: "framed-card",
      scrimStyle: "none",
      scrimOpacity: 0,
      borderRadius: 4,
      borderWidth: 5,
      borderColor: "#141413",
      paddingPct: 7,
      shadowStrength: 0.42,
      tiltDeg: 0,
      stackDepth: 1
    };
    base.hud!.cornerTag = { enabled: true, text: "رأي وتحليل", position: "top-right", style: "pill", opacity: 1 };
    base.hud!.progressBar = { enabled: true, position: "bottom", heightPx: 7, color: "#141413", trackColor: "rgba(20,20,19,0.14)", marginY: 44 };
    base.typography.displayAr = "Noto Kufi Arabic";
    base.typography.bodyUi = "Alexandria";
    base.captions.style = "karaoke-box";
    base.captions.fontWeight = 800;
    base.captions.pillBg = "#141413";
    base.captions.pillText = "#FAF6EE";
    base.captions.highlightBg = "#F5C518";
    base.captions.highlightText = "#141413";
    base.captions.highlightMode = "pill";
    base.captions.pillRadius = 4;
    base.captions.animation = "none";
    base.motion!.defaultTransition = "none";
    base.motion!.targetSceneSec = 2.5;
    base.audio!.defaultBgm = "bgm_investigative_minimal.mp3";
    base.audio!.enableSfx = true;
    base.audio!.defaultSfx = ["sfx_click_crisp.m4a", "sfx_pop_bubble.m4a"];
    base.thumbnailDefaults = { layout: "editorial-box", highlightStyle: "marker-pill", accentColor: "#F5C518", dimOpacity: 0.36, showFrameBorder: true };
  } else if (recipeId === "editorial-explainer") {
    base.color.carbon = "#0B0D12";
    base.color.carbonElevated = "#151923";
    base.color.accentPrimary = "#38BDF8";
    base.color.accentSecondary = "#F59E0B";
    base.background.halftoneGrid = true;
    base.framing = {
      mode: "framed-card",
      scrimStyle: "bottom-fade",
      scrimOpacity: 0.24,
      borderRadius: 24,
      borderWidth: 2,
      borderColor: "rgba(56, 189, 248, 0.35)",
      paddingPct: 6,
      shadowStrength: 0.75,
      tiltDeg: 0,
      stackDepth: 2
    };
    base.hud!.progressBar = {
      enabled: true,
      position: "top",
      heightPx: 6,
      color: "#38BDF8",
      trackColor: "rgba(255, 255, 255, 0.12)",
      marginY: 28
    };
    base.typography.displayAr = "Alexandria";
    base.typography.bodyUi = "Almarai";
    base.captions.style = "editorial-pill";
    base.captions.fontSize9x16 = 66;
    base.captions.pillBg = "rgba(15, 23, 42, 0.90)";
    base.captions.highlightBg = "#38BDF8";
    base.captions.highlightText = "#0F172A";
    base.motion!.defaultTransition = "slide-left";
    base.motion!.defaultTransitionDuration = 0.3;
    base.thumbnailDefaults = {
      layout: "editorial-box",
      highlightStyle: "text-color",
      dimOpacity: 0.45,
      showFrameBorder: true
    };
  } else if (recipeId === "minimal-arabic") {
    base.color.carbon = "#0E0F12";
    base.color.accentPrimary = "#EAB308";
    base.framing = {
      mode: "inset",
      scrimStyle: "radial",
      scrimOpacity: 0.22,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: "rgba(250, 244, 232, 0.16)",
      paddingPct: 10,
      shadowStrength: 0.65,
      tiltDeg: 0,
      stackDepth: 1
    };
    base.typography.displayAr = "El Messiri";
    base.typography.bodyUi = "Tajawal";
    base.captions.style = "minimal-shadow";
    base.captions.highlightMode = "underline";
    base.captions.fontSize9x16 = 72;
    base.captions.highlightBg = "#EAB308";
    base.captions.highlightText = "#FAF4E8";
    base.motion!.defaultMotion = "zoom-in-slow";
    base.motion!.defaultTransition = "crossfade";
    base.thumbnailDefaults = {
      layout: "minimal-top",
      highlightStyle: "underline",
      dimOpacity: 0.35
    };
  } else if (recipeId === "news-breaking") {
    base.color.carbon = "#0A0A0D";
    base.color.accentPrimary = "#EF4444";
    base.color.accentSecondary = "#F59E0B";
    base.framing = {
      mode: "full-bleed",
      scrimStyle: "bottom-fade",
      scrimOpacity: 0.44,
      borderRadius: 0,
      borderWidth: 0,
      paddingPct: 0,
      shadowStrength: 0,
      tiltDeg: 0,
      stackDepth: 1
    };
    base.hud!.cornerTag = {
      enabled: true,
      text: "تحقيق خاص",
      position: "top-right",
      style: "pill",
      opacity: 0.95
    };
    base.hud!.progressBar = {
      enabled: true,
      position: "bottom",
      heightPx: 6,
      color: "#EF4444",
      trackColor: "rgba(255, 255, 255, 0.18)",
      marginY: 42
    };
    base.typography.displayAr = "Changa";
    base.typography.bodyUi = "Cairo";
    base.captions.style = "bold-stroke";
    base.captions.fontWeight = 800;
    base.captions.strokeWidth = 6;
    base.captions.highlightMode = "pill";
    base.captions.highlightBg = "#EF4444";
    base.captions.highlightText = "#FFFFFF";
    base.motion!.defaultTransition = "flash";
    base.motion!.defaultTransitionDuration = 0.18;
    base.thumbnailDefaults = {
      layout: "breaking-banner",
      highlightStyle: "marker-pill",
      accentColor: "#EF4444",
      dimOpacity: 0.45
    };
  }

  return normalizeProfile(base);
}
