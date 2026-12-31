import type {
  BrandProfile,
  Storyboard,
  ThumbnailAlign,
  ThumbnailBgMode,
  ThumbnailCardAspect,
  ThumbnailCardFrameStyle,
  ThumbnailConfig,
  ThumbnailElementPlacement,
  ThumbnailGradientType,
  ThumbnailHighlightStyle,
  ThumbnailLayout,
  ThumbnailPositionY,
  ThumbnailScrimStyle
} from "../types";
import {
  fillTextCenteredY,
  fillTextOnBaseline,
  getAlphabeticBaselineOffset,
  strokeTextOnBaseline
} from "./arabicText";
import { drawProfileLogo, profileLogoRect, type RenderContextData } from "./canvasRenderer";
import { isVideoFilename, type MediaCache } from "./mediaCache";

export interface ResolvedThumbnailConfig {
  enabled: boolean;
  layout: ThumbnailLayout;
  title: string;
  highlightText: string;
  highlightStyle: ThumbnailHighlightStyle;
  highlightTextColor: string;
  subtitle: string;
  badgeText: string;
  bgMode: ThumbnailBgMode;
  bgMediaFile: string;
  bgImageFile: string;
  bgVideoTimeSec: number;
  bgColor: string;
  bgGradientStart: string;
  bgGradientEnd: string;
  bgGradientAngle: number;
  bgGradientType: ThumbnailGradientType;
  bgScale: number;
  bgCropX: number;
  bgCropY: number;
  gradeBrightness: number;
  gradeContrast: number;
  gradeSaturation: number;
  gradeTintColor: string;
  gradeTintOpacity: number;
  gradeGrain: number;
  gradeVignette: number;
  scrimStyle: ThumbnailScrimStyle;
  dimOpacity: number;
  blurPx: number;
  positionY: ThumbnailPositionY;
  offsetX: number;
  offsetY: number;
  align: ThumbnailAlign;
  fontFamily: string;
  titleWeight: number;
  subtitleFontFamily: string;
  subtitleWeight: number;
  titleSize: number;
  subtitleSize: number;
  badgeSize: number;
  lineHeight: number;
  letterSpacing: number;
  titleRotation: number;
  textColor: string;
  subtitleColor: string;
  accentColor: string;
  badgeBgColor: string;
  badgeTextColor: string;
  strokeColor: string;
  strokeWidth: number;
  shadowStrength: number;
  titleGlowColor: string;
  titleGlowBlur: number;
  titleGradientEnabled: boolean;
  titleGradientTop: string;
  titleGradientBottom: string;
  showDivider: boolean;
  dividerColor: string;
  dividerWidthPct: number;
  bgAtmosphere: boolean;
  bgAtmosphereOpacity: number;
  cardImageFile: string;
  cardFrameStyle: ThumbnailCardFrameStyle;
  cardTapeEnabled: boolean;
  cardTapeColor: string;
  cardBorderColor: string;
  cardTiltDeg: number;
  cardWidthPct: number;
  cardAspect: ThumbnailCardAspect;
  cardOffsetY: number;
  cardImageScale: number;
  cardImageCropX: number;
  cardImageCropY: number;
  cardGrayscale: boolean;
  titleBoxEnabled: boolean;
  titleBoxColor: string;
  titleBoxOpacity: number;
  titleBoxRadius: number;
  showLogo: boolean;
  logoScalePct: number;
  logoPlacement: ThumbnailElementPlacement;
  badgePlacement: ThumbnailElementPlacement;
  subtitlePlacement: ThumbnailElementPlacement;
  showFrameBorder: boolean;
  /** Optional export pixel size (0 = native storyboard size) */
  exportWidth: number;
  exportHeight: number;
  exportedFile: string;
}

const BLOCK_PLACEMENT: ThumbnailElementPlacement = { anchor: "block", offsetX: 0, offsetY: 0 };

function resolvePlacement(
  raw: ThumbnailElementPlacement | undefined
): ThumbnailElementPlacement {
  if (!raw) return BLOCK_PLACEMENT;
  return {
    anchor: raw.anchor ?? "block",
    offsetX: clamp(raw.offsetX ?? 0, -1200, 1200),
    offsetY: clamp(raw.offsetY ?? 0, -1200, 1200)
  };
}

/**
 * Top-left of `size` when pinned to a 3x3 canvas anchor (with margins),
 * used to place individual cover elements independently.
 */
function anchorTopLeft(
  anchor: string,
  width: number,
  height: number,
  w: number,
  h: number,
  marginX: number,
  marginY: number
): { x: number; y: number } {
  const col = anchor.endsWith("left") ? 0 : anchor.endsWith("right") ? 2 : 1;
  const row = anchor.startsWith("top") ? 0 : anchor.startsWith("bottom") ? 2 : 1;
  const x = col === 0 ? marginX : col === 2 ? width - marginX - w : (width - w) / 2;
  const y = row === 0 ? marginY : row === 2 ? height - marginY - h : (height - h) / 2;
  return { x, y };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const RTL_RE = /[\u0590-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

let blurScratchCanvas: HTMLCanvasElement | null = null;
let grainTileCanvas: HTMLCanvasElement | null = null;

function getBlurScratch(w: number, h: number): HTMLCanvasElement {
  if (!blurScratchCanvas) {
    blurScratchCanvas = document.createElement("canvas");
  }
  if (blurScratchCanvas.width !== w || blurScratchCanvas.height !== h) {
    blurScratchCanvas.width = w;
    blurScratchCanvas.height = h;
  }
  return blurScratchCanvas;
}

function getGrainTile(): HTMLCanvasElement {
  if (grainTileCanvas) return grainTileCanvas;
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = 160;
  const gctx = c.getContext("2d");
  if (gctx) {
    const img = gctx.createImageData(160, 160);
    let seed = 1337;
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const v = (seed & 0xff);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    gctx.putImageData(img, 0, 0);
  }
  grainTileCanvas = c;
  return c;
}

function hexLuminance(hex: string): number {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length !== 6) return 0.5;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length !== 6) return `rgba(12, 13, 18, ${alpha.toFixed(3)})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

export function resolveThumbnailConfig(
  storyboard: Storyboard,
  profile: BrandProfile,
  showCoverFrame0Fallback = false
): ResolvedThumbnailConfig {
  const isPortrait = storyboard.format === "9x16";
  // Inherit profile thumbnail defaults underneath per-episode overrides
  const raw: ThumbnailConfig = {
    ...(profile.thumbnailDefaults ?? {}),
    ...(storyboard.meta?.thumbnail ?? {})
  };
  const layout: ThumbnailLayout = raw.layout ?? "cinematic";
  const isPoster = layout === "poster-card";
  const title = (raw.title ?? storyboard.meta?.seriesTitle ?? "").trim();
  const badgeText = (raw.badgeText ?? storyboard.meta?.partBadge ?? "").trim();
  const accent = raw.accentColor ?? (isPoster ? "#FFD639" : profile.color.accentPrimary ?? "#F5C518");
  const defaultTitleFont =
    raw.fontFamily ??
    (isPoster ? "Alexandria" : profile.typography?.displayAr || profile.typography?.bodyUi || "Cairo");
  const subtitleSize = clamp(
    raw.subtitleSize ?? (isPoster ? (isPortrait ? 58 : 38) : isPortrait ? 38 : 28),
    16,
    96
  );
  const logoCfg = profile.hud?.logo ?? profile.logo;

  return {
    enabled: raw.enabled ?? showCoverFrame0Fallback,
    layout,
    title,
    highlightText: (raw.highlightText ?? "").trim(),
    highlightStyle: raw.highlightStyle ?? "text-color",
    highlightTextColor:
      raw.highlightTextColor ?? (hexLuminance(accent) > 0.55 ? "#0C0C0B" : "#FAF4E8"),
    subtitle: (raw.subtitle ?? "").trim(),
    badgeText,
    bgMode: raw.bgMode ?? (isPoster ? "gradient" : "frame0"),
    bgMediaFile: raw.bgMediaFile ?? "",
    bgImageFile: raw.bgImageFile ?? "",
    bgVideoTimeSec: raw.bgVideoTimeSec ?? 0.5,
    bgColor: raw.bgColor ?? (isPoster ? "#5C0910" : profile.color.carbon ?? "#0C0C0B"),
    bgGradientStart:
      raw.bgGradientStart ?? (isPoster ? "#8A1019" : profile.color.carbon || "#101423"),
    bgGradientEnd:
      raw.bgGradientEnd ?? (isPoster ? "#3E0409" : profile.color.accentSecondary || "#3B0D18"),
    bgGradientAngle: clamp(raw.bgGradientAngle ?? 135, 0, 360),
    bgGradientType: raw.bgGradientType ?? (isPoster ? "radial" : "linear"),
    bgScale: clamp(raw.bgScale ?? 1.0, 0.5, 3.0),
    bgCropX: clamp(raw.bgCropX ?? 0, -500, 500),
    bgCropY: clamp(raw.bgCropY ?? 0, -500, 500),
    gradeBrightness: clamp(raw.gradeBrightness ?? 1.0, 0.5, 1.8),
    gradeContrast: clamp(raw.gradeContrast ?? 1.0, 0.5, 1.8),
    gradeSaturation: clamp(raw.gradeSaturation ?? 1.0, 0, 2.0),
    gradeTintColor: raw.gradeTintColor ?? accent,
    gradeTintOpacity: clamp(raw.gradeTintOpacity ?? 0, 0, 0.75),
    gradeGrain: clamp(raw.gradeGrain ?? 0, 0, 0.4),
    gradeVignette: clamp(raw.gradeVignette ?? 0, 0, 1.0),
    scrimStyle: raw.scrimStyle ?? "center-radial",
    dimOpacity: clamp(raw.dimOpacity ?? (isPoster ? 0.12 : 0.42), 0, 0.92),
    blurPx: clamp(raw.blurPx ?? 0, 0, 24),
    positionY: raw.positionY ?? "center",
    offsetX: clamp(raw.offsetX ?? 0, -450, 450),
    offsetY: clamp(raw.offsetY ?? 0, -450, 450),
    align: raw.align ?? "center",
    fontFamily: defaultTitleFont,
    titleWeight: clamp(raw.titleWeight ?? (isPoster ? 900 : 800), 400, 900),
    subtitleFontFamily: raw.subtitleFontFamily ?? "",
    subtitleWeight: clamp(raw.subtitleWeight ?? (isPoster ? 700 : 600), 400, 900),
    titleSize: clamp(
      raw.titleSize ?? (isPoster ? (isPortrait ? 132 : 84) : isPortrait ? 88 : 66),
      24,
      180
    ),
    subtitleSize,
    badgeSize: clamp(raw.badgeSize ?? Math.round(clamp(subtitleSize * 0.78, 18, 42)), 14, 64),
    lineHeight: clamp(raw.lineHeight ?? (isPoster ? 1.18 : 1.24), 0.95, 1.8),
    letterSpacing: clamp(raw.letterSpacing ?? 0, -4, 16),
    titleRotation: clamp(raw.titleRotation ?? 0, -15, 15),
    textColor: raw.textColor ?? (isPoster ? "#FFD639" : profile.captions?.pillText ?? "#FAF4E8"),
    subtitleColor: raw.subtitleColor ?? (isPoster ? "#F3D37A" : ""),
    accentColor: accent,
    badgeBgColor: raw.badgeBgColor ?? "",
    badgeTextColor: raw.badgeTextColor ?? "",
    strokeColor: raw.strokeColor ?? profile.captions?.strokeColor ?? "#0C0C0B",
    strokeWidth: clamp(raw.strokeWidth ?? (isPoster ? 0 : 4), 0, 18),
    shadowStrength: clamp(raw.shadowStrength ?? (isPoster ? 0.68 : 0.85), 0, 1),
    titleGlowColor: raw.titleGlowColor ?? (isPoster ? "#FFB820" : accent),
    titleGlowBlur: clamp(raw.titleGlowBlur ?? (isPoster ? 28 : 0), 0, 60),
    titleGradientEnabled: raw.titleGradientEnabled ?? isPoster,
    titleGradientTop: raw.titleGradientTop ?? "#FFE868",
    titleGradientBottom: raw.titleGradientBottom ?? "#F09B0E",
    showDivider: raw.showDivider ?? isPoster,
    dividerColor: raw.dividerColor ?? "#FFD94A",
    dividerWidthPct: clamp(raw.dividerWidthPct ?? 54, 15, 95),
    bgAtmosphere: raw.bgAtmosphere ?? isPoster,
    bgAtmosphereOpacity: clamp(raw.bgAtmosphereOpacity ?? 0.7, 0, 1),
    cardImageFile: raw.cardImageFile ?? "",
    cardFrameStyle: raw.cardFrameStyle ?? "torn-paper",
    cardTapeEnabled: raw.cardTapeEnabled ?? true,
    cardTapeColor: raw.cardTapeColor ?? "#D6AE91",
    cardBorderColor: raw.cardBorderColor ?? "#F2EAE0",
    cardTiltDeg: clamp(raw.cardTiltDeg ?? 1.8, -12, 12),
    cardWidthPct: clamp(raw.cardWidthPct ?? (isPortrait ? 82 : 44), 30, 94),
    cardAspect: raw.cardAspect ?? "16:10",
    cardOffsetY: clamp(raw.cardOffsetY ?? 0, -320, 320),
    cardImageScale: clamp(raw.cardImageScale ?? 1.0, 0.5, 3.0),
    cardImageCropX: clamp(raw.cardImageCropX ?? 0, -450, 450),
    cardImageCropY: clamp(raw.cardImageCropY ?? 0, -450, 450),
    cardGrayscale: Boolean(raw.cardGrayscale),
    titleBoxEnabled: Boolean(raw.titleBoxEnabled),
    titleBoxColor: raw.titleBoxColor ?? "#0C0D12",
    titleBoxOpacity: clamp(raw.titleBoxOpacity ?? 0.75, 0, 1),
    titleBoxRadius: clamp(raw.titleBoxRadius ?? 20, 0, 48),
    showLogo:
      raw.showLogo ??
      Boolean(
        (logoCfg?.mode && logoCfg.mode !== "none") || profile.cinematic?.showTopLogo
      ),
    logoScalePct: clamp(
      raw.logoScalePct ??
        (isPoster
          ? isPortrait
            ? 30
            : 16
          : isPortrait
            ? logoCfg?.widthPct9x16 ?? profile.cinematic?.topLogoWidthPct9x16 ?? 23
            : logoCfg?.widthPct16x9 ?? profile.cinematic?.topLogoWidthPct16x9 ?? 12),
      6,
      60
    ),
    logoPlacement: resolvePlacement(raw.logoPlacement),
    badgePlacement: resolvePlacement(raw.badgePlacement),
    subtitlePlacement: resolvePlacement(raw.subtitlePlacement),
    showFrameBorder: raw.showFrameBorder ?? false,
    exportWidth: Math.max(0, Math.round(raw.exportWidth || 0)),
    exportHeight: Math.max(0, Math.round(raw.exportHeight || 0)),
    exportedFile: raw.exportedFile ?? ""
  };
}

export function shouldRenderThumbnail(data: RenderContextData, timeSec: number): boolean {
  if (data.forceThumbnailPreview) return true;
  const cfg = resolveThumbnailConfig(data.storyboard, data.profile, Boolean(data.showCoverFrame0));
  if (!cfg.enabled || timeSec >= 0.04) return false;
  return Boolean(
    cfg.title ||
      cfg.subtitle ||
      cfg.badgeText ||
      cfg.bgMode !== "frame0" ||
      cfg.showFrameBorder ||
      cfg.layout === "poster-card"
  );
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function buildFont(family: string, weight: number, size: number): string {
  return `${weight} ${Math.round(size)}px "${family}", "Tajawal", "Cairo", "Amiri", "IBM Plex Sans Arabic", "Inter", sans-serif`;
}

function buildFilterChain(cfg: ResolvedThumbnailConfig): string {
  const parts: string[] = [];
  if (Math.abs(cfg.gradeBrightness - 1) > 0.01) {
    parts.push(`brightness(${cfg.gradeBrightness.toFixed(2)})`);
  }
  if (Math.abs(cfg.gradeContrast - 1) > 0.01) {
    parts.push(`contrast(${cfg.gradeContrast.toFixed(2)})`);
  }
  if (Math.abs(cfg.gradeSaturation - 1) > 0.01) {
    parts.push(`saturate(${cfg.gradeSaturation.toFixed(2)})`);
  }
  if (cfg.blurPx > 0.2) {
    parts.push(`blur(${cfg.blurPx.toFixed(1)}px)`);
  }
  return parts.length ? parts.join(" ") : "none";
}

function wrapMultilineText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const result: string[] = [];
  const paragraphs = text.split(/\r?\n/);
  for (const rawPara of paragraphs) {
    const words = rawPara.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let cur = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${cur} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        cur = candidate;
      } else {
        result.push(cur);
        cur = words[i];
      }
    }
    result.push(cur);
  }
  return result;
}

function normalizeToken(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/^[\s"'`.,!?؟،؛:()[\]{}«»\-–—]+|[\s"'`.,!?؟،؛:()[\]{}«»\-–—]+$/g, "");
}

function parseHighlightTokens(highlightText: string): Set<string> {
  const set = new Set<string>();
  for (const part of highlightText.split(/[\s,،]+/)) {
    const n = normalizeToken(part);
    if (n) set.add(n);
  }
  return set;
}

function drawCoverImageFitted(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  srcW: number,
  srcH: number,
  destW: number,
  destH: number,
  scale: number,
  cropX: number,
  cropY: number
) {
  if (srcW <= 0 || srcH <= 0) return;
  const coverScale = Math.max(destW / srcW, destH / srcH) * scale;
  const drawW = srcW * coverScale;
  const drawH = srcH * coverScale;
  const dx = (destW - drawW) / 2 + cropX;
  const dy = (destH - drawH) / 2 + cropY;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function resolveThumbnailMediaImage(
  cfg: ResolvedThumbnailConfig,
  data: RenderContextData,
  cache: MediaCache
): HTMLImageElement | null {
  if (data.overrideThumbnailImage && data.overrideThumbnailImage.naturalWidth > 0) {
    return data.overrideThumbnailImage;
  }
  const file = cfg.bgMode === "image" ? cfg.bgImageFile : cfg.bgMediaFile;
  if (!file) return null;
  if (cfg.bgMode !== "image" && isVideoFilename(file)) {
    const preview = data.videoPreviews?.[file];
    if (preview && data.resolveFileUrl && preview.frameCount > 0) {
      const dur = Math.max(0.1, data.mediaDurations?.[file] || preview.duration || 1);
      const t = ((cfg.bgVideoTimeSec % dur) + dur) % dur;
      const idx = Math.max(1, Math.min(preview.frameCount, Math.floor(t * preview.fps) + 1));
      const frameUrl = data.resolveFileUrl(`${preview.dir}/f_${String(idx).padStart(5, "0")}.jpg`);
      return cache.getVideoCachedFrame(file, frameUrl);
    }
    return null;
  }
  const url = data.resolveVisualUrl(file);
  if (!url) return null;
  const cached = cache.getImage(url);
  return cached && cached.loaded && !cached.error ? cached.el : null;
}

function resolveThumbnailCardImage(
  cfg: ResolvedThumbnailConfig,
  data: RenderContextData,
  cache: MediaCache
): HTMLImageElement | null {
  if (data.overrideThumbnailCardImage && data.overrideThumbnailCardImage.naturalWidth > 0) {
    return data.overrideThumbnailCardImage;
  }
  const explicitFile = cfg.cardImageFile.trim();
  const fallbackFile =
    explicitFile ||
    data.storyboard.scenes.find((s) => Boolean(s.mediaFile))?.mediaFile ||
    "";
  if (!fallbackFile) return null;

  if (isVideoFilename(fallbackFile)) {
    const preview = data.videoPreviews?.[fallbackFile];
    if (preview && data.resolveFileUrl && preview.frameCount > 0) {
      const dur = Math.max(0.1, data.mediaDurations?.[fallbackFile] || preview.duration || 1);
      const t = ((cfg.bgVideoTimeSec % dur) + dur) % dur;
      const idx = Math.max(1, Math.min(preview.frameCount, Math.floor(t * preview.fps) + 1));
      const frameUrl = data.resolveFileUrl(`${preview.dir}/f_${String(idx).padStart(5, "0")}.jpg`);
      return cache.getVideoCachedFrame(fallbackFile, frameUrl);
    }
    return null;
  }
  const url = data.resolveVisualUrl(fallbackFile);
  if (!url) return null;
  const cached = cache.getImage(url);
  return cached && cached.loaded && !cached.error ? cached.el : null;
}

/**
 * Subtle vertical atmospheric light streaks & glowing dust particles (inspired by cover-sample.jpg).
 */
function drawCoverAtmosphere(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opacity: number
) {
  if (opacity <= 0.01) return;
  ctx.save();

  // Deterministic PRNG so every render/export frame is 100% identical
  let seed = 42071;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Soft vertical light streaks / hairlines
  const streakCount = 26;
  for (let i = 0; i < streakCount; i++) {
    const sx = Math.round(rand() * width);
    const sy = rand() * height * 0.72;
    const len = height * (0.14 + rand() * 0.34);
    const lw = 1 + rand() * 1.4;
    const a = (0.04 + rand() * 0.11) * opacity;
    const grad = ctx.createLinearGradient(sx, sy, sx, sy + len);
    grad.addColorStop(0, "rgba(255, 226, 200, 0)");
    grad.addColorStop(0.45, `rgba(255, 226, 200, ${a.toFixed(3)})`);
    grad.addColorStop(1, "rgba(255, 226, 200, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(sx, sy, lw, len);
  }

  // 2. Pinpoint floating dust / sparkle specks
  const speckCount = 64;
  for (let i = 0; i < speckCount; i++) {
    const px = rand() * width;
    const py = rand() * height;
    const r = 0.8 + rand() * 2.2;
    const a = (0.14 + rand() * 0.42) * opacity;
    const isWarm = rand() > 0.35;
    ctx.fillStyle = isWarm
      ? `rgba(255, 238, 198, ${a.toFixed(3)})`
      : `rgba(255, 255, 255, ${(a * 0.8).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Luminous tapered horizontal golden divider line.
 */
function drawTaperedDivider(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  lineW: number,
  color: string
) {
  const x0 = cx - lineW / 2;
  const x1 = cx + lineW / 2;
  const h = 4;
  ctx.save();
  const grad = ctx.createLinearGradient(x0, y, x1, y);
  grad.addColorStop(0, "rgba(255, 217, 74, 0)");
  grad.addColorStop(0.22, color);
  grad.addColorStop(0.5, "#FFF2A6");
  grad.addColorStop(0.78, color);
  grad.addColorStop(1, "rgba(255, 217, 74, 0)");
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(cx, y, lineW / 2, h * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Traces a realistic 4-sided deckle / torn-paper border centered at (0, 0).
 */
function traceAllSidesTornPaperPath(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed = 7.3
) {
  const hw = w / 2;
  const hh = h / 2;
  const step = 12;
  const noise = (t: number, offset: number) => {
    const n1 = Math.sin(t * 0.19 + seed + offset) * 4.2;
    const n2 = Math.sin(t * 0.53 + seed * 2.1 + offset * 1.7) * 2.4;
    const n3 = Math.cos(t * 1.13 + seed * 0.7 + offset * 3.1) * 1.3;
    return n1 + n2 + n3;
  };

  ctx.beginPath();
  // Top edge (left -> right)
  ctx.moveTo(-hw, -hh + noise(0, 1));
  for (let x = -hw + step; x < hw; x += step) {
    ctx.lineTo(x, -hh + noise(x, 1));
  }
  ctx.lineTo(hw, -hh + noise(hw, 1));

  // Right edge (top -> bottom)
  for (let y = -hh + step; y < hh; y += step) {
    ctx.lineTo(hw + noise(y, 2.3), y);
  }
  ctx.lineTo(hw + noise(hh, 2.3), hh);

  // Bottom edge (right -> left)
  for (let x = hw - step; x > -hw; x -= step) {
    ctx.lineTo(x, hh + noise(x, 4.1));
  }
  ctx.lineTo(-hw, hh + noise(-hw, 4.1));

  // Left edge (bottom -> top)
  for (let y = hh - step; y > -hh; y -= step) {
    ctx.lineTo(-hw + noise(y, 5.9), y);
  }
  ctx.closePath();
}

/**
 * Draws a translucent masking-tape strip at (x, y) rotated by angleDeg.
 */
function drawMaskingTapeStrip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tapeW: number,
  tapeH: number,
  angleDeg: number,
  tapeColor: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((angleDeg * Math.PI) / 180);

  const hw = tapeW / 2;
  const hh = tapeH / 2;

  ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;

  // Slightly uneven torn tape ends
  ctx.beginPath();
  ctx.moveTo(-hw + 3, -hh);
  ctx.lineTo(hw - 2, -hh + 1);
  ctx.lineTo(hw, -hh * 0.35);
  ctx.lineTo(hw - 3, hh * 0.25);
  ctx.lineTo(hw - 1, hh);
  ctx.lineTo(-hw + 2, hh - 1);
  ctx.lineTo(-hw, hh * 0.3);
  ctx.lineTo(-hw + 3, -hh * 0.3);
  ctx.closePath();

  ctx.fillStyle = hexToRgba(tapeColor, 0.66);
  ctx.fill();

  // Subtle translucent paper tape highlight
  ctx.shadowColor = "transparent";
  const g = ctx.createLinearGradient(0, -hh, 0, hh);
  g.addColorStop(0, "rgba(255, 250, 240, 0.24)");
  g.addColorStop(0.5, "rgba(255, 250, 240, 0.04)");
  g.addColorStop(1, "rgba(60, 42, 24, 0.14)");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

function aspectRatioValue(aspect: ThumbnailCardAspect): number {
  if (aspect === "4:3") return 4 / 3;
  if (aspect === "16:9") return 16 / 9;
  if (aspect === "1:1") return 1;
  return 16 / 10;
}

/**
 * Draws the signature bottom (or side on 16:9) tilted featured photo card with
 * torn-paper / polaroid / rounded frame and optional translucent masking tape strips.
 */
function drawPosterInsetCard(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  cache: MediaCache,
  cfg: ResolvedThumbnailConfig,
  centerX: number,
  centerY: number,
  cardW: number,
  cardH: number
) {
  const frameStyle = cfg.cardFrameStyle;
  const img = resolveThumbnailCardImage(cfg, data, cache);

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate((cfg.cardTiltDeg * Math.PI) / 180);

  // Outer card frame + shadow
  const isPolaroid = frameStyle === "polaroid";
  const isTorn = frameStyle === "torn-paper";
  const isNone = frameStyle === "none";
  const padSide = isNone ? 0 : Math.round(cardW * (isTorn ? 0.036 : 0.032));
  const padTop = isNone ? 0 : padSide;
  const padBottom = isNone ? 0 : isPolaroid ? Math.round(cardH * 0.14) : padSide;

  if (!isNone) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.58)";
    ctx.shadowBlur = 42;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 18;
    ctx.fillStyle = cfg.cardBorderColor || "#F2EAE0";
    if (isTorn) {
      traceAllSidesTornPaperPath(ctx, cardW, cardH, 7.3);
      ctx.fill();
    } else {
      const r = frameStyle === "clean-rounded" ? 18 : 6;
      drawRoundedRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, r);
      ctx.fill();
    }
    ctx.restore();

    // Soft warm paper gradient sheen across frame
    ctx.save();
    if (isTorn) {
      traceAllSidesTornPaperPath(ctx, cardW, cardH, 7.3);
    } else {
      const r = frameStyle === "clean-rounded" ? 18 : 6;
      drawRoundedRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, r);
    }
    const sheen = ctx.createLinearGradient(0, -cardH / 2, 0, cardH / 2);
    sheen.addColorStop(0, "rgba(255, 255, 255, 0.25)");
    sheen.addColorStop(0.55, "rgba(255, 250, 240, 0)");
    sheen.addColorStop(1, "rgba(110, 86, 60, 0.16)");
    ctx.fillStyle = sheen;
    ctx.fill();
    ctx.restore();
  }

  // Inner photo viewport
  const photoX = -cardW / 2 + padSide;
  const photoY = -cardH / 2 + padTop;
  const photoW = Math.max(40, cardW - padSide * 2);
  const photoH = Math.max(40, cardH - padTop - padBottom);

  ctx.save();
  if (isNone) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.56)";
    ctx.shadowBlur = 38;
    ctx.shadowOffsetY = 16;
    drawRoundedRectPath(ctx, photoX, photoY, photoW, photoH, 16);
    ctx.fillStyle = "#181512";
    ctx.fill();
    ctx.shadowColor = "transparent";
  }
  drawRoundedRectPath(ctx, photoX, photoY, photoW, photoH, isNone ? 16 : frameStyle === "clean-rounded" ? 10 : 2);
  ctx.clip();

  if (img && img.naturalWidth > 0) {
    ctx.fillStyle = "#141210";
    ctx.fillRect(photoX, photoY, photoW, photoH);
    const coverScale = Math.max(photoW / img.naturalWidth, photoH / img.naturalHeight) * cfg.cardImageScale;
    const dw = img.naturalWidth * coverScale;
    const dh = img.naturalHeight * coverScale;
    const dx = photoX + (photoW - dw) / 2 + cfg.cardImageCropX;
    const dy = photoY + (photoH - dh) / 2 + cfg.cardImageCropY;
    if (cfg.cardGrayscale) {
      ctx.filter = "grayscale(1) contrast(1.12)";
    }
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.filter = "none";
  } else {
    // Atmospheric archival paper placeholder when no card image is assigned yet
    const bg = ctx.createRadialGradient(
      0,
      0,
      photoW * 0.08,
      0,
      0,
      Math.max(photoW, photoH) * 0.68
    );
    bg.addColorStop(0, "#E7E1D6");
    bg.addColorStop(1, "#C9C0B3");
    ctx.fillStyle = bg;
    ctx.fillRect(photoX, photoY, photoW, photoH);

    // Subtle editorial corner marks
    ctx.strokeStyle = "rgba(42, 34, 28, 0.22)";
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.strokeRect(photoX + 24, photoY + 24, photoW - 48, photoH - 48);
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(42, 34, 28, 0.56)";
    ctx.font = '700 24px "Tajawal", "Cairo", sans-serif';
    ctx.textAlign = "center";
    fillTextCenteredY(ctx, "اختر صورة الغلاف • Select Card Image", 0, 0, 24);
  }

  // Subtle recessed inner photo edge vignette
  const vig = ctx.createRadialGradient(
    photoX + photoW / 2,
    photoY + photoH / 2,
    Math.min(photoW, photoH) * 0.34,
    photoX + photoW / 2,
    photoY + photoH / 2,
    Math.max(photoW, photoH) * 0.72
  );
  vig.addColorStop(0, "rgba(0, 0, 0, 0)");
  vig.addColorStop(1, "rgba(20, 14, 10, 0.26)");
  ctx.fillStyle = vig;
  ctx.fillRect(photoX, photoY, photoW, photoH);
  ctx.restore();

  // Translucent masking tape strips across top-left and top-right corners (like cover-sample.jpg)
  if (cfg.cardTapeEnabled) {
    const tapeW = Math.round(cardW * 0.145);
    const tapeH = Math.round(tapeW * 0.38);
    drawMaskingTapeStrip(
      ctx,
      -cardW * 0.37,
      -cardH * 0.495,
      tapeW,
      tapeH,
      -26,
      cfg.cardTapeColor || "#D6AE91"
    );
    drawMaskingTapeStrip(
      ctx,
      cardW * 0.38,
      -cardH * 0.49,
      tapeW,
      tapeH,
      28,
      cfg.cardTapeColor || "#D6AE91"
    );
  }

  ctx.restore();
}

function drawScrim(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  style: ThumbnailScrimStyle,
  dimOpacity: number
) {
  if (dimOpacity <= 0.005) return;
  ctx.save();
  if (style === "uniform") {
    ctx.fillStyle = `rgba(0, 0, 0, ${dimOpacity.toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  } else if (style === "bottom-fade") {
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, `rgba(0, 0, 0, ${(dimOpacity * 0.12).toFixed(3)})`);
    g.addColorStop(0.42, `rgba(0, 0, 0, ${(dimOpacity * 0.42).toFixed(3)})`);
    g.addColorStop(1, `rgba(0, 0, 0, ${Math.min(0.95, dimOpacity * 1.45).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  } else if (style === "top-bottom") {
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, `rgba(0, 0, 0, ${Math.min(0.92, dimOpacity * 1.25).toFixed(3)})`);
    g.addColorStop(0.45, `rgba(0, 0, 0, ${(dimOpacity * 0.28).toFixed(3)})`);
    g.addColorStop(0.58, `rgba(0, 0, 0, ${(dimOpacity * 0.32).toFixed(3)})`);
    g.addColorStop(1, `rgba(0, 0, 0, ${Math.min(0.95, dimOpacity * 1.38).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  } else {
    const maxR = Math.hypot(width, height) * 0.62;
    const g = ctx.createRadialGradient(width / 2, height / 2, maxR * 0.12, width / 2, height / 2, maxR);
    g.addColorStop(0, `rgba(0, 0, 0, ${(dimOpacity * 0.55).toFixed(3)})`);
    g.addColorStop(0.6, `rgba(0, 0, 0, ${(dimOpacity * 0.92).toFixed(3)})`);
    g.addColorStop(1, `rgba(0, 0, 0, ${Math.min(0.96, dimOpacity * 1.38).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

function drawPostGrading(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cfg: ResolvedThumbnailConfig
) {
  // Color tint wash
  if (cfg.gradeTintOpacity > 0.005) {
    ctx.save();
    ctx.globalAlpha = cfg.gradeTintOpacity;
    ctx.fillStyle = cfg.gradeTintColor;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Extra edge vignette
  if (cfg.gradeVignette > 0.01) {
    ctx.save();
    const maxR = Math.hypot(width, height) * 0.58;
    const g = ctx.createRadialGradient(width / 2, height / 2, maxR * 0.32, width / 2, height / 2, maxR);
    g.addColorStop(0, "rgba(0, 0, 0, 0)");
    g.addColorStop(1, `rgba(0, 0, 0, ${(cfg.gradeVignette * 0.88).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Subtle film grain texture
  if (cfg.gradeGrain > 0.005) {
    ctx.save();
    ctx.globalAlpha = cfg.gradeGrain * 0.45;
    ctx.globalCompositeOperation = "overlay";
    const pattern = ctx.createPattern(getGrainTile(), "repeat");
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }
}

function drawFrameBorder(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  accentColor: string,
  isPortrait: boolean
) {
  const pad = isPortrait ? 38 : 34;
  const corner = isPortrait ? 44 : 38;
  ctx.save();
  ctx.strokeStyle = accentColor;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

  ctx.globalAlpha = 0.92;
  ctx.lineWidth = 5;
  ctx.lineCap = "square";
  const corners: ReadonlyArray<[number, number, number, number]> = [
    [pad, pad, 1, 1],
    [width - pad, pad, -1, 1],
    [pad, height - pad, 1, -1],
    [width - pad, height - pad, -1, -1]
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * corner);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + sx * corner, cy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHighlightedLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  anchorX: number,
  y: number,
  fontSize: number,
  align: ThumbnailAlign,
  textColor: string,
  accentColor: string,
  highlightTextColor: string,
  highlightStyle: ThumbnailHighlightStyle,
  strokeColor: string,
  strokeWidth: number,
  highlightTokens: Set<string>,
  textGradient?: { top: string; bottom: string } | null
) {
  const isRtl = RTL_RE.test(line);
  const words = line.split(/\s+/).filter(Boolean);
  const hasMatch =
    highlightTokens.size > 0 && words.some((w) => highlightTokens.has(normalizeToken(w)));
  const baselineY = y + getAlphabeticBaselineOffset(ctx, fontSize);

  const makeTitleFill = (): string | CanvasGradient => {
    if (!textGradient) return textColor;
    const g = ctx.createLinearGradient(0, y - fontSize * 0.52, 0, y + fontSize * 0.52);
    g.addColorStop(0, textGradient.top);
    g.addColorStop(1, textGradient.bottom);
    return g;
  };

  if (!hasMatch) {
    ctx.direction = isRtl ? "rtl" : "ltr";
    ctx.textAlign = align;
    if (strokeWidth > 0) {
      ctx.lineWidth = strokeWidth * 2;
      ctx.lineJoin = "round";
      ctx.strokeStyle = strokeColor;
      strokeTextOnBaseline(ctx, line, anchorX, baselineY);
    }
    ctx.fillStyle = makeTitleFill();
    fillTextOnBaseline(ctx, line, anchorX, baselineY);
    return;
  }

  const spaceW = ctx.measureText(" ").width;
  const widths = words.map((w) => ctx.measureText(w).width);
  const totalW = widths.reduce((sum, w) => sum + w, 0) + spaceW * Math.max(0, words.length - 1);

  let startLeft = anchorX - totalW / 2;
  if (align === "left") startLeft = anchorX;
  else if (align === "right") startLeft = anchorX - totalW;

  ctx.direction = isRtl ? "rtl" : "ltr";
  const baseFill = makeTitleFill();

  const drawWord = (w: string, wWidth: number, wordCenterX: number, isHi: boolean) => {
    if (isHi && highlightStyle === "marker-pill") {
      ctx.save();
      ctx.shadowColor = "transparent";
      const padX = Math.round(fontSize * 0.2);
      const pillH = Math.round(fontSize * 1.16);
      ctx.fillStyle = accentColor;
      drawRoundedRectPath(
        ctx,
        wordCenterX - wWidth / 2 - padX,
        y - pillH / 2,
        wWidth + padX * 2,
        pillH,
        Math.max(10, Math.round(fontSize * 0.14))
      );
      ctx.fill();
      ctx.restore();
    } else if (isHi && highlightStyle === "underline") {
      ctx.save();
      ctx.shadowColor = "transparent";
      const barH = Math.max(6, Math.round(fontSize * 0.11));
      ctx.fillStyle = accentColor;
      drawRoundedRectPath(
        ctx,
        wordCenterX - wWidth / 2,
        y + fontSize * 0.42,
        wWidth,
        barH,
        barH / 2
      );
      ctx.fill();
      ctx.restore();
    }

    ctx.textAlign = "center";
    if (strokeWidth > 0 && !(isHi && highlightStyle === "marker-pill")) {
      ctx.lineWidth = strokeWidth * 2;
      ctx.lineJoin = "round";
      ctx.strokeStyle = strokeColor;
      strokeTextOnBaseline(ctx, w, wordCenterX, baselineY);
    }

    ctx.fillStyle = isHi
      ? highlightStyle === "marker-pill"
        ? highlightTextColor
        : accentColor
      : baseFill;
    fillTextOnBaseline(ctx, w, wordCenterX, baselineY);
  };

  if (isRtl) {
    let cursorX = startLeft + totalW;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const isHi = highlightTokens.has(normalizeToken(w));
      drawWord(w, widths[i], cursorX - widths[i] / 2, isHi);
      cursorX -= widths[i] + spaceW;
    }
  } else {
    let cursorX = startLeft;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const isHi = highlightTokens.has(normalizeToken(w));
      drawWord(w, widths[i], cursorX + widths[i] / 2, isHi);
      cursorX += widths[i] + spaceW;
    }
  }
}

export function drawThumbnailOverlay(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  cache: MediaCache
) {
  const { width, height, profile, storyboard } = data;
  const isPortrait = storyboard.format === "9x16";
  const cfg = resolveThumbnailConfig(storyboard, profile, Boolean(data.showCoverFrame0));
  const filterChain = buildFilterChain(cfg);

  // 1. Background layer (solid, gradient, custom media, or existing frame 0 with optional grading/blur)
  if (cfg.bgMode === "solid") {
    ctx.save();
    ctx.fillStyle = cfg.bgColor;
    ctx.fillRect(0, 0, width, height);
    const glow = ctx.createRadialGradient(
      width / 2,
      height * 0.42,
      40,
      width / 2,
      height * 0.42,
      Math.max(width, height) * 0.65
    );
    glow.addColorStop(0, "rgba(255, 255, 255, 0.06)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0.42)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (cfg.bgMode === "gradient") {
    ctx.save();
    let grad: CanvasGradient;
    if (cfg.bgGradientType === "radial") {
      const r = Math.hypot(width, height) * 0.65;
      grad = ctx.createRadialGradient(width * 0.5, height * 0.42, r * 0.05, width * 0.5, height * 0.5, r);
    } else {
      const rad = ((cfg.bgGradientAngle - 90) * Math.PI) / 180;
      const halfDiag = Math.hypot(width, height) * 0.5;
      const dx = Math.cos(rad) * halfDiag;
      const dy = Math.sin(rad) * halfDiag;
      grad = ctx.createLinearGradient(width / 2 - dx, height / 2 - dy, width / 2 + dx, height / 2 + dy);
    }
    grad.addColorStop(0, cfg.bgGradientStart);
    grad.addColorStop(1, cfg.bgGradientEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (cfg.bgMode === "media" || cfg.bgMode === "image") {
    ctx.save();
    ctx.fillStyle = cfg.bgColor;
    ctx.fillRect(0, 0, width, height);
    const img = resolveThumbnailMediaImage(cfg, data, cache);
    if (img && img.naturalWidth > 0) {
      ctx.filter = filterChain;
      drawCoverImageFitted(
        ctx,
        img,
        img.naturalWidth,
        img.naturalHeight,
        width,
        height,
        cfg.bgScale,
        cfg.bgCropX,
        cfg.bgCropY
      );
      ctx.filter = "none";
    }
    ctx.restore();
  } else if (filterChain !== "none") {
    const scratch = getBlurScratch(ctx.canvas.width, ctx.canvas.height);
    const sctx = scratch.getContext("2d");
    if (sctx) {
      sctx.clearRect(0, 0, scratch.width, scratch.height);
      sctx.drawImage(ctx.canvas, 0, 0);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.filter = filterChain;
      const pad = Math.ceil(cfg.blurPx * 2);
      ctx.drawImage(scratch, -pad, -pad, scratch.width + pad * 2, scratch.height + pad * 2);
      ctx.restore();
    }
  }

  // 2. Scrim + Post Grading (Tint, Vignette, Grain) + Optional Atmospheric Streaks & Sparkles
  drawScrim(ctx, width, height, cfg.scrimStyle, cfg.dimOpacity);
  drawPostGrading(ctx, width, height, cfg);
  if (cfg.bgAtmosphere) {
    drawCoverAtmosphere(ctx, width, height, cfg.bgAtmosphereOpacity);
  }

  // 3. Optional Frame Border
  if (cfg.showFrameBorder) {
    drawFrameBorder(ctx, width, height, cfg.accentColor, isPortrait);
  }

  // 4. Optional Brand Logo (respects custom uploaded logo OR built-in Montasiron)
  if (cfg.showLogo) {
    const placement = cfg.logoPlacement;
    const natural =
      placement && placement.anchor !== "block"
        ? profileLogoRect(data, cache, cfg.logoScalePct)
        : null;
    if (!natural) {
      drawProfileLogo(ctx, data, cache, cfg.logoScalePct);
    } else {
      const marginX = isPortrait ? 56 : 72;
      const marginY = isPortrait ? 72 : 48;
      const target = anchorTopLeft(
        placement.anchor,
        width,
        height,
        natural.w,
        natural.h,
        marginX,
        marginY
      );
      ctx.save();
      ctx.translate(
        target.x + placement.offsetX - natural.x,
        target.y + placement.offsetY - natural.y
      );
      drawProfileLogo(ctx, data, cache, cfg.logoScalePct);
      ctx.restore();
    }
  }

  // 5. Text & Layout Lockup (+ Featured Poster Card when layout === "poster-card")
  const isPosterCard = cfg.layout === "poster-card";
  const hasAnyText = Boolean(cfg.title || cfg.subtitle || cfg.badgeText);

  if (isPosterCard && !hasAnyText) {
    const aspect = aspectRatioValue(cfg.cardAspect);
    const cardW = Math.round((width * cfg.cardWidthPct) / 100);
    const cardH = Math.round(cardW / aspect);
    drawPosterInsetCard(
      ctx,
      data,
      cache,
      cfg,
      width / 2,
      (isPortrait ? height * 0.68 : height * 0.56) + cfg.cardOffsetY,
      cardW,
      cardH
    );
    return;
  }
  if (!hasAnyText) return;

  const sidePad = isPortrait ? 88 : 132;
  const isSplit = cfg.layout === "split-card";
  const isPosterLandscape = isPosterCard && !isPortrait;
  const maxTextW =
    isPosterLandscape
      ? width * 0.45 - 56
      : isSplit && !isPortrait
        ? width * 0.46 - 80
        : cfg.layout === "editorial-box" || cfg.layout === "evidence-dossier"
          ? width - sidePad * 2 - 72
          : width - sidePad * 2;

  const titleFont = buildFont(cfg.fontFamily, cfg.titleWeight, cfg.titleSize);
  const subFontFam = cfg.subtitleFontFamily || cfg.fontFamily;
  const subFont = buildFont(subFontFam, cfg.subtitleWeight, cfg.subtitleSize);
  const badgeFont = buildFont(cfg.fontFamily, 800, cfg.badgeSize);

  ctx.save();
  if (cfg.letterSpacing !== 0 && "letterSpacing" in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${cfg.letterSpacing}px`;
  }

  ctx.font = titleFont;
  const titleLines = cfg.title ? wrapMultilineText(ctx, cfg.title, maxTextW) : [];
  const titleLineH = cfg.titleSize * cfg.lineHeight;
  const titleBlockH = titleLines.length * titleLineH;
  const maxTitleLineW = titleLines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);

  ctx.font = subFont;
  const subLines = cfg.subtitle ? wrapMultilineText(ctx, cfg.subtitle, maxTextW) : [];
  const subLineH = cfg.subtitleSize * 1.32;
  const subBlockH = subLines.length * subLineH;
  const maxSubLineW = subLines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);

  ctx.font = badgeFont;
  const badgePadX = isPortrait ? 30 : 24;
  const badgePinned = Boolean(cfg.badgeText) && cfg.badgePlacement.anchor !== "block";
  const subPinned = subLines.length > 0 && cfg.subtitlePlacement.anchor !== "block";
  const badgeDrawH = cfg.badgeText ? Math.round(cfg.badgeSize * 1.75) : 0;
  // A pinned badge does not consume space inside the stacked lockup
  const badgeH = badgePinned ? 0 : badgeDrawH;
  const badgeW = cfg.badgeText ? Math.min(maxTextW, ctx.measureText(cfg.badgeText).width + badgePadX * 2) : 0;

  const gapBadge = badgeH && (titleLines.length || subLines.length) ? Math.round(cfg.titleSize * 0.34) : 0;
  const dividerSpace = cfg.showDivider && titleLines.length > 0 ? Math.round(cfg.titleSize * 0.3) : 0;
  const gapSub =
    titleLines.length && subLines.length && !subPinned
      ? cfg.showDivider
        ? Math.round(cfg.subtitleSize * 0.55)
        : Math.round(cfg.subtitleSize * 0.72)
      : 0;
  const totalBlockH =
    badgeH + gapBadge + titleBlockH + dividerSpace + gapSub + (subPinned ? 0 : subBlockH);
  // True while at least one element still flows inside the stacked lockup
  const hasStackedElements = totalBlockH > 0;
  // Margins used when an element is pinned to a canvas anchor on its own
  const elemMarginX = isPortrait ? 88 : 132;
  const elemMarginY = isPortrait ? 128 : 88;

  // Vertical anchor Y (center of block)
  let blockCenterY = height * 0.5;
  if (isPosterCard && isPortrait) {
    // Upper-middle lockup leaving generous lower space for the tilted torn-paper photo card
    blockCenterY = height * (cfg.showLogo ? 0.415 : 0.34);
    if (cfg.positionY === "top") blockCenterY = height * (cfg.showLogo ? 0.34 : 0.25);
    else if (cfg.positionY === "bottom") blockCenterY = height * 0.5;
  } else if (isPosterLandscape) {
    blockCenterY = height * (cfg.showLogo ? 0.56 : 0.5);
  } else if (cfg.layout === "minimal-top") {
    blockCenterY = (cfg.showLogo ? height * 0.28 : height * 0.16) + totalBlockH * 0.45;
  } else if (cfg.layout === "breaking-banner") {
    blockCenterY = height - (isPortrait ? 340 : 185) - totalBlockH * 0.25;
  } else if (cfg.positionY === "top") {
    blockCenterY = (cfg.showLogo ? height * 0.29 : height * 0.22) + totalBlockH * 0.25;
  } else if (cfg.positionY === "bottom") {
    blockCenterY = height - (isPortrait ? 310 : 145) - totalBlockH / 2;
  }
  blockCenterY += cfg.offsetY;

  const topY = blockCenterY - totalBlockH / 2;
  let anchorX = width / 2 + cfg.offsetX;
  if (isPosterLandscape) {
    const isRtl = RTL_RE.test(cfg.title || cfg.subtitle || "");
    // Place headline on right for Arabic RTL, left for LTR, and tilted photo card opposite
    const textCenterX = isRtl ? width * 0.72 : width * 0.28;
    anchorX = textCenterX + cfg.offsetX;
    if (cfg.align === "right") anchorX = (isRtl ? width - 96 : width * 0.49) + cfg.offsetX;
    else if (cfg.align === "left") anchorX = (isRtl ? width * 0.51 : 96) + cfg.offsetX;
  } else if (isSplit && !isPortrait) {
    const isRtl = RTL_RE.test(cfg.title || cfg.subtitle || "");
    const panelW = width * 0.48;
    const panelX = isRtl ? width - panelW : 0;
    // Draw solid/tinted split panel backdrop
    ctx.save();
    ctx.fillStyle = hexToRgba(cfg.bgColor || "#0C0D12", 0.92);
    ctx.fillRect(panelX, 0, panelW, height);
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(isRtl ? panelX : panelX + panelW - 8, 0, 8, height);
    ctx.restore();
    anchorX = panelX + panelW / 2 + cfg.offsetX;
    if (cfg.align === "right") anchorX = panelX + panelW - 56 + cfg.offsetX;
    else if (cfg.align === "left") anchorX = panelX + 56 + cfg.offsetX;
  } else {
    if (cfg.align === "right") anchorX = width - sidePad + cfg.offsetX;
    else if (cfg.align === "left") anchorX = sidePad + cfg.offsetX;
  }

  const highlightTokens = parseHighlightTokens(cfg.highlightText);

  // Apply optional text block rotation cleanly around block center
  const rotPivotX = width / 2 + cfg.offsetX;
  const rotPivotY = blockCenterY;
  if (Math.abs(cfg.titleRotation) > 0.05) {
    ctx.translate(rotPivotX, rotPivotY);
    ctx.rotate((cfg.titleRotation * Math.PI) / 180);
    ctx.translate(-rotPivotX, -rotPivotY);
  }

  // Layout-specific containers (skipped when every element is pinned off-lockup)
  if (!hasStackedElements) {
    // no stacked lockup container to draw
  } else if (cfg.layout === "editorial-box") {
    const padX = isPortrait ? 48 : 56;
    const padY = isPortrait ? 46 : 38;
    const cardW = width - sidePad * 2 + 24;
    const cardH = totalBlockH + padY * 2;
    const cardX = (width - cardW) / 2 + cfg.offsetX;
    const cardY = topY - padY;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.58)";
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 14;
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 26);
    ctx.fillStyle = "rgba(12, 13, 18, 0.82)";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = cfg.accentColor;
    ctx.globalAlpha = 0.72;
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.fillStyle = cfg.accentColor;
    drawRoundedRectPath(ctx, cardX + cardW * 0.28, cardY - 4, cardW * 0.44, 8, 4);
    ctx.fill();
    ctx.restore();

    if (cfg.align === "right") anchorX = cardX + cardW - padX;
    else if (cfg.align === "left") anchorX = cardX + padX;
  } else if (cfg.layout === "magazine-bottom") {
    ctx.save();
    ctx.fillStyle = cfg.accentColor;
    if (cfg.align === "right") {
      drawRoundedRectPath(ctx, anchorX + 18, topY - 4, 10, totalBlockH + 8, 5);
      ctx.fill();
    } else if (cfg.align === "left") {
      drawRoundedRectPath(ctx, anchorX - 28, topY - 4, 10, totalBlockH + 8, 5);
      ctx.fill();
    } else {
      const barW = Math.min(260, width * 0.28);
      drawRoundedRectPath(ctx, anchorX - barW / 2, topY - 22, barW, 8, 4);
      ctx.fill();
    }
    ctx.restore();
  } else if (cfg.layout === "evidence-dossier") {
    const padX = isPortrait ? 44 : 52;
    const padY = isPortrait ? 40 : 34;
    const stripW = width - sidePad * 2 + 24;
    const stripH = totalBlockH + padY * 2;
    const stripX = (width - stripW) / 2 + cfg.offsetX;
    const stripY = topY - padY;

    ctx.save();
    ctx.translate(stripX + stripW / 2, stripY + stripH / 2);
    ctx.rotate((-0.8 * Math.PI) / 180);
    ctx.shadowColor = "rgba(0, 0, 0, 0.52)";
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = profile.color.paperCard || "#F6EFE2";
    ctx.beginPath();
    const hw = stripW / 2;
    const hh = stripH / 2;
    ctx.moveTo(-hw, -hh + 4);
    for (let x = -hw + 28; x <= hw; x += 32) {
      const jag = ((Math.abs(Math.round(x)) * 17) % 10) - 5;
      ctx.lineTo(x, -hh + jag);
    }
    ctx.lineTo(hw, hh - 4);
    for (let x = hw - 28; x >= -hw; x -= 32) {
      const jag = ((Math.abs(Math.round(x)) * 13) % 10) - 5;
      ctx.lineTo(x, hh + jag);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (cfg.align === "right") anchorX = stripX + stripW - padX;
    else if (cfg.align === "left") anchorX = stripX + padX;
  } else if (cfg.layout === "breaking-banner") {
    const padY = isPortrait ? 38 : 30;
    const bandY = topY - padY;
    const bandH = totalBlockH + padY * 2;
    ctx.save();
    ctx.fillStyle = "rgba(10, 11, 15, 0.88)";
    ctx.fillRect(0, bandY, width, bandH);
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(0, bandY, width, 8);
    ctx.fillRect(0, bandY + bandH - 4, width, 4);
    ctx.restore();
  } else if (cfg.layout === "minimal-top") {
    const padY = isPortrait ? 36 : 26;
    const bandH = topY + totalBlockH + padY;
    ctx.save();
    const g = ctx.createLinearGradient(0, 0, 0, bandH + 60);
    g.addColorStop(0, "rgba(8, 9, 13, 0.92)");
    g.addColorStop(0.75, "rgba(8, 9, 13, 0.72)");
    g.addColorStop(1, "rgba(8, 9, 13, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, bandH + 60);
    ctx.restore();
  } else if (cfg.layout === "split-card" && isPortrait) {
    // Bottom split card in 9:16 portrait
    const padY = 48;
    const cardY = topY - padY;
    ctx.save();
    ctx.fillStyle = hexToRgba(cfg.bgColor || "#0C0D12", 0.9);
    drawRoundedRectPath(ctx, 36, cardY, width - 72, totalBlockH + padY * 2, 28);
    ctx.fill();
    ctx.fillStyle = cfg.accentColor;
    drawRoundedRectPath(ctx, 36, cardY, width - 72, 10, 5);
    ctx.fill();
    ctx.restore();
  }

  // Optional Custom Title Backdrop Box
  if (cfg.titleBoxEnabled && hasStackedElements) {
    const contentW = Math.min(maxTextW + 72, Math.max(maxTitleLineW, maxSubLineW, badgeW) + 84);
    const padY = 32;
    let boxX = anchorX - contentW / 2;
    if (cfg.align === "right") boxX = anchorX - contentW + 34;
    else if (cfg.align === "left") boxX = anchorX - 34;
    ctx.save();
    ctx.fillStyle = hexToRgba(cfg.titleBoxColor, cfg.titleBoxOpacity);
    drawRoundedRectPath(ctx, boxX, topY - padY, contentW, totalBlockH + padY * 2, cfg.titleBoxRadius);
    ctx.fill();
    ctx.restore();
  }

  let cursorY = topY;

  // Draw Badge Pill
  if (cfg.badgeText) {
    ctx.save();
    let badgeX = anchorX - badgeW / 2;
    let badgeTopY = cursorY;
    if (badgePinned) {
      const p = anchorTopLeft(
        cfg.badgePlacement.anchor,
        width,
        height,
        badgeW,
        badgeDrawH,
        elemMarginX,
        elemMarginY
      );
      badgeX = p.x + cfg.badgePlacement.offsetX;
      badgeTopY = p.y + cfg.badgePlacement.offsetY;
    } else if (cfg.align === "right") {
      badgeX = anchorX - badgeW;
    } else if (cfg.align === "left") {
      badgeX = anchorX;
    }

    const isDossier = cfg.layout === "evidence-dossier";
    const defaultPillBg =
      cfg.layout === "breaking-banner"
        ? profile.color.accentSecondary || "#C4222B"
        : isDossier
          ? profile.color.accentSecondary || "#B83227"
          : cfg.accentColor;
    const pillBg = cfg.badgeBgColor || defaultPillBg;
    const pillInk =
      cfg.badgeTextColor || (hexLuminance(pillBg) > 0.55 ? "#0C0C0B" : "#FAF4E8");

    if (cfg.shadowStrength > 0.01) {
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.45 * cfg.shadowStrength).toFixed(2)})`;
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 4;
    }
    const radius = isDossier || cfg.layout === "breaking-banner" || cfg.layout === "youtube-impact" ? 10 : 999;
    drawRoundedRectPath(ctx, badgeX, badgeTopY, badgeW, badgeDrawH, radius);
    ctx.fillStyle = pillBg;
    ctx.fill();
    ctx.shadowColor = "transparent";

    ctx.font = badgeFont;
    ctx.direction = RTL_RE.test(cfg.badgeText) ? "rtl" : "ltr";
    ctx.textAlign = "center";
    ctx.fillStyle = pillInk;
    fillTextCenteredY(ctx, cfg.badgeText, badgeX + badgeW / 2, badgeTopY + badgeDrawH / 2 + 1, cfg.badgeSize);
    ctx.restore();

    cursorY += badgeH + gapBadge;
  }

  // Draw Title Lines
  if (titleLines.length > 0) {
    const isDossier = cfg.layout === "evidence-dossier";
    const isImpact = cfg.layout === "youtube-impact";
    const effectiveTitleColor = isDossier ? profile.color.inkOnLight || "#141413" : cfg.textColor;
    const effectiveHighlightColor = isDossier
      ? profile.color.accentSecondary || "#B83227"
      : cfg.accentColor;
    const effectiveStroke = isDossier
      ? 0
      : isImpact
        ? Math.max(cfg.strokeWidth, 6)
        : cfg.strokeWidth;
    const effectiveHlStyle: ThumbnailHighlightStyle =
      isImpact && cfg.highlightStyle === "text-color" ? "marker-pill" : cfg.highlightStyle;

    const titleGradient =
      !isDossier && cfg.titleGradientEnabled
        ? { top: cfg.titleGradientTop, bottom: cfg.titleGradientBottom }
        : null;

    ctx.save();
    ctx.font = titleFont;

    if (!isDossier && cfg.titleGlowBlur > 0.5) {
      ctx.shadowColor = cfg.titleGlowColor;
      ctx.shadowBlur = cfg.titleGlowBlur;
      ctx.shadowOffsetY = 0;
    } else if (!isDossier && cfg.shadowStrength > 0.01) {
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.92 * cfg.shadowStrength).toFixed(2)})`;
      ctx.shadowBlur = (isImpact ? 32 : 24) * cfg.shadowStrength;
      ctx.shadowOffsetY = (isImpact ? 10 : 6) * cfg.shadowStrength;
    }

    for (let i = 0; i < titleLines.length; i++) {
      const lineY = cursorY + i * titleLineH + titleLineH / 2;
      drawHighlightedLine(
        ctx,
        titleLines[i],
        anchorX,
        lineY,
        cfg.titleSize,
        cfg.align,
        effectiveTitleColor,
        effectiveHighlightColor,
        cfg.highlightTextColor,
        effectiveHlStyle,
        cfg.strokeColor,
        effectiveStroke,
        highlightTokens,
        titleGradient
      );
    }
    ctx.restore();
    cursorY += titleBlockH;

    // Optional tapered luminous golden divider line below title
    if (cfg.showDivider) {
      const divCenterX = isPosterLandscape ? (RTL_RE.test(cfg.title || "") ? width * 0.72 : width * 0.28) + cfg.offsetX : width / 2 + cfg.offsetX;
      const divW = Math.round(((isPosterLandscape ? maxTextW : width) * cfg.dividerWidthPct) / 100);
      const divY = cursorY + Math.round(dividerSpace * 0.45);
      drawTaperedDivider(ctx, divCenterX, divY, divW, cfg.dividerColor || cfg.accentColor);
      cursorY += dividerSpace;
    }

    cursorY += gapSub;
  }

  // Draw Subtitle Lines
  if (subLines.length > 0) {
    const isDossier = cfg.layout === "evidence-dossier";
    const subColor =
      cfg.subtitleColor ||
      (isDossier ? profile.color.inkOnLightSecondary || "#49443E" : cfg.textColor);
    ctx.save();
    ctx.font = subFont;
    ctx.globalAlpha = cfg.subtitleColor ? 0.96 : isDossier ? 0.92 : 0.88;
    if (!isDossier && cfg.shadowStrength > 0.01) {
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.82 * cfg.shadowStrength).toFixed(2)})`;
      ctx.shadowBlur = 16 * cfg.shadowStrength;
      ctx.shadowOffsetY = 3 * cfg.shadowStrength;
    }

    let subAnchorX = anchorX;
    let subAlign = cfg.align;
    let subTopY = cursorY;
    if (subPinned) {
      const p = anchorTopLeft(
        cfg.subtitlePlacement.anchor,
        width,
        height,
        maxSubLineW,
        subBlockH,
        elemMarginX,
        elemMarginY
      );
      subTopY = p.y + cfg.subtitlePlacement.offsetY;
      const col = cfg.subtitlePlacement.anchor.endsWith("left")
        ? 0
        : cfg.subtitlePlacement.anchor.endsWith("right")
          ? 2
          : 1;
      subAlign = col === 0 ? "left" : col === 2 ? "right" : "center";
      subAnchorX =
        col === 0
          ? elemMarginX + cfg.subtitlePlacement.offsetX
          : col === 2
            ? width - elemMarginX + cfg.subtitlePlacement.offsetX
            : width / 2 + cfg.subtitlePlacement.offsetX;
    }

    for (let i = 0; i < subLines.length; i++) {
      const lineY = subTopY + i * subLineH + subLineH / 2;
      drawHighlightedLine(
        ctx,
        subLines[i],
        subAnchorX,
        lineY,
        cfg.subtitleSize,
        subAlign,
        subColor,
        cfg.accentColor,
        cfg.highlightTextColor,
        "text-color",
        cfg.strokeColor,
        isDossier ? 0 : Math.min(2.5, cfg.strokeWidth * 0.6),
        new Set()
      );
    }
    ctx.restore();
  }

  ctx.restore();

  // 6. Featured Tilted Photo Card for `poster-card` layout
  if (isPosterCard) {
    const aspect = aspectRatioValue(cfg.cardAspect);
    if (isPortrait) {
      const cardW = Math.round((width * cfg.cardWidthPct) / 100);
      const cardH = Math.round(cardW / aspect);
      const textBottomY = topY + totalBlockH;
      const minCenterY = textBottomY + cardH / 2 + 54;
      const idealCenterY = height * 0.745;
      const maxCenterY = height - cardH / 2 - 64;
      const cardCenterY =
        clamp(Math.max(minCenterY, idealCenterY), cardH / 2 + 40, Math.max(cardH / 2 + 40, maxCenterY)) +
        cfg.cardOffsetY;
      drawPosterInsetCard(ctx, data, cache, cfg, width / 2, cardCenterY, cardW, cardH);
    } else {
      const isRtl = RTL_RE.test(cfg.title || cfg.subtitle || "");
      const cardW = Math.round((width * clamp(cfg.cardWidthPct, 28, 52)) / 100);
      const cardH = Math.min(Math.round(height * 0.68), Math.round(cardW / aspect));
      const cardCenterX = isRtl ? width * 0.27 : width * 0.73;
      const cardCenterY = height * (cfg.showLogo ? 0.57 : 0.52) + cfg.cardOffsetY;
      drawPosterInsetCard(ctx, data, cache, cfg, cardCenterX, cardCenterY, cardW, cardH);
    }
  }
}
