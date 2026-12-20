import type {
  BrandLogoConfig,
  BrandProfile,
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

export type ProfileStarterRecipeId =
  | "cinematic-shorts"
  | "evidence-board"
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
  const framing: ProfileMediaFraming = {
    mode: inferredFramingMode,
    scrimStyle:
      rawFraming.scrimStyle ??
      (inferredFramingMode === "polaroid" ? "none" : "uniform"),
    scrimOpacity:
      rawFraming.scrimOpacity ??
      (inferredFramingMode === "polaroid"
        ? 0
        : raw.cinematic?.scrimDimOpacity ?? 0.35),
    borderRadius:
      rawFraming.borderRadius ??
      (inferredFramingMode === "framed-card"
        ? 24
        : inferredFramingMode === "inset"
          ? 18
          : inferredFramingMode === "polaroid"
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
    tiltDeg: rawFraming.tiltDeg ?? (inferredFramingMode === "polaroid" ? 1.5 : 0),
    stackDepth: rawFraming.stackDepth ?? raw.board?.stackDepth ?? 3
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
    }
  };

  // --- Composable Layer: Outro ---
  const rawOutro: Partial<ProfileOutroConfig> = raw.outro || {};
  const inferredOutroMode: ProfileOutroMode =
    rawOutro.mode ?? (legacyMontasiron ? "builtin-montasiron" : "logo-cta");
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
    showTagline: rawOutro.showTagline ?? true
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
      (framing.mode === "polaroid"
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
    framing.mode === "polaroid"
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
