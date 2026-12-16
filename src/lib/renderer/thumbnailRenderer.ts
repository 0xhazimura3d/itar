import type {
  BrandProfile,
  Storyboard,
  ThumbnailAlign,
  ThumbnailBgMode,
  ThumbnailConfig,
  ThumbnailLayout,
  ThumbnailPositionY,
  ThumbnailScrimStyle
} from "../types";
import { drawMontasironTopLogo } from "./brandOutroRenderer";
import { isVideoFilename, type MediaCache } from "./mediaCache";
import type { RenderContextData } from "./canvasRenderer";

export interface ResolvedThumbnailConfig {
  enabled: boolean;
  layout: ThumbnailLayout;
  title: string;
  highlightText: string;
  subtitle: string;
  badgeText: string;
  bgMode: ThumbnailBgMode;
  bgMediaFile: string;
  bgVideoTimeSec: number;
  bgColor: string;
  bgScale: number;
  bgCropX: number;
  bgCropY: number;
  scrimStyle: ThumbnailScrimStyle;
  dimOpacity: number;
  blurPx: number;
  positionY: ThumbnailPositionY;
  offsetY: number;
  align: ThumbnailAlign;
  fontFamily: string;
  titleSize: number;
  subtitleSize: number;
  lineHeight: number;
  textColor: string;
  accentColor: string;
  strokeColor: string;
  strokeWidth: number;
  shadowStrength: number;
  showLogo: boolean;
  showFrameBorder: boolean;
  exportedFile: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const RTL_RE = /[\u0590-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

let blurScratchCanvas: HTMLCanvasElement | null = null;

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

export function resolveThumbnailConfig(
  storyboard: Storyboard,
  profile: BrandProfile,
  showCoverFrame0Fallback = false
): ResolvedThumbnailConfig {
  const isPortrait = storyboard.format === "9x16";
  const raw: ThumbnailConfig = storyboard.meta?.thumbnail ?? {};
  const title = (raw.title ?? storyboard.meta?.seriesTitle ?? "").trim();
  const badgeText = (raw.badgeText ?? storyboard.meta?.partBadge ?? "").trim();

  return {
    enabled: raw.enabled ?? showCoverFrame0Fallback,
    layout: raw.layout ?? "cinematic",
    title,
    highlightText: (raw.highlightText ?? "").trim(),
    subtitle: (raw.subtitle ?? "").trim(),
    badgeText,
    bgMode: raw.bgMode ?? "frame0",
    bgMediaFile: raw.bgMediaFile ?? "",
    bgVideoTimeSec: raw.bgVideoTimeSec ?? 0.5,
    bgColor: raw.bgColor ?? profile.color.carbon ?? "#0C0C0B",
    bgScale: clamp(raw.bgScale ?? 1.0, 0.5, 3.0),
    bgCropX: clamp(raw.bgCropX ?? 0, -500, 500),
    bgCropY: clamp(raw.bgCropY ?? 0, -500, 500),
    scrimStyle: raw.scrimStyle ?? "center-radial",
    dimOpacity: clamp(raw.dimOpacity ?? 0.42, 0, 0.92),
    blurPx: clamp(raw.blurPx ?? 0, 0, 24),
    positionY: raw.positionY ?? "center",
    offsetY: clamp(raw.offsetY ?? 0, -450, 450),
    align: raw.align ?? "center",
    fontFamily: raw.fontFamily ?? (profile.typography?.bodyUi || "IBM Plex Sans Arabic"),
    titleSize: clamp(raw.titleSize ?? (isPortrait ? 88 : 66), 32, 160),
    subtitleSize: clamp(raw.subtitleSize ?? (isPortrait ? 38 : 28), 18, 84),
    lineHeight: clamp(raw.lineHeight ?? 1.24, 0.95, 1.65),
    textColor: raw.textColor ?? profile.captions?.pillText ?? "#FAF4E8",
    accentColor: raw.accentColor ?? profile.color.accentPrimary ?? "#F5C518",
    strokeColor: raw.strokeColor ?? profile.captions?.strokeColor ?? "#0C0C0B",
    strokeWidth: clamp(raw.strokeWidth ?? 4, 0, 16),
    shadowStrength: clamp(raw.shadowStrength ?? 0.85, 0, 1),
    showLogo: raw.showLogo ?? Boolean(profile.cinematic?.showTopLogo),
    showFrameBorder: raw.showFrameBorder ?? false,
    exportedFile: raw.exportedFile ?? ""
  };
}

export function shouldRenderThumbnail(data: RenderContextData, timeSec: number): boolean {
  if (data.forceThumbnailPreview) return true;
  const cfg = resolveThumbnailConfig(data.storyboard, data.profile, Boolean(data.showCoverFrame0));
  if (!cfg.enabled || timeSec >= 0.04) return false;
  // Render at frame 0 if enabled AND user customized content or non-default bg/frame
  return Boolean(
    cfg.title ||
      cfg.subtitle ||
      cfg.badgeText ||
      cfg.bgMode !== "frame0" ||
      cfg.showFrameBorder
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
  return `${weight} ${Math.round(size)}px "${family}", "IBM Plex Sans Arabic", "Amiri", "Inter", sans-serif`;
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
  if (!cfg.bgMediaFile) return null;
  if (isVideoFilename(cfg.bgMediaFile)) {
    const preview = data.videoPreviews?.[cfg.bgMediaFile];
    if (preview && data.resolveFileUrl && preview.frameCount > 0) {
      const dur = Math.max(0.1, data.mediaDurations?.[cfg.bgMediaFile] || preview.duration || 1);
      const t = ((cfg.bgVideoTimeSec % dur) + dur) % dur;
      const idx = Math.max(1, Math.min(preview.frameCount, Math.floor(t * preview.fps) + 1));
      const frameUrl = data.resolveFileUrl(`${preview.dir}/f_${String(idx).padStart(5, "0")}.jpg`);
      return cache.getVideoCachedFrame(cfg.bgMediaFile, frameUrl);
    }
    return null;
  }
  const url = data.resolveVisualUrl(cfg.bgMediaFile);
  if (!url) return null;
  const cached = cache.getImage(url);
  return cached && cached.loaded && !cached.error ? cached.el : null;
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
    // center-radial cinematic vignette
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

  // Crisp corner brackets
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
  align: ThumbnailAlign,
  textColor: string,
  accentColor: string,
  strokeColor: string,
  strokeWidth: number,
  highlightTokens: Set<string>
) {
  const isRtl = RTL_RE.test(line);
  const words = line.split(/\s+/).filter(Boolean);
  const hasMatch =
    highlightTokens.size > 0 && words.some((w) => highlightTokens.has(normalizeToken(w)));

  if (!hasMatch) {
    ctx.direction = isRtl ? "rtl" : "ltr";
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    if (strokeWidth > 0) {
      ctx.lineWidth = strokeWidth * 2;
      ctx.lineJoin = "round";
      ctx.strokeStyle = strokeColor;
      ctx.strokeText(line, anchorX, y);
    }
    ctx.fillStyle = textColor;
    ctx.fillText(line, anchorX, y);
    return;
  }

  const spaceW = ctx.measureText(" ").width;
  const widths = words.map((w) => ctx.measureText(w).width);
  const totalW = widths.reduce((sum, w) => sum + w, 0) + spaceW * Math.max(0, words.length - 1);

  let startLeft = anchorX - totalW / 2;
  if (align === "left") startLeft = anchorX;
  else if (align === "right") startLeft = anchorX - totalW;

  ctx.textBaseline = "middle";
  ctx.direction = isRtl ? "rtl" : "ltr";

  if (isRtl) {
    // Place words from right edge to left edge
    let cursorX = startLeft + totalW;
    ctx.textAlign = "right";
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const isHi = highlightTokens.has(normalizeToken(w));
      if (strokeWidth > 0) {
        ctx.lineWidth = strokeWidth * 2;
        ctx.lineJoin = "round";
        ctx.strokeStyle = strokeColor;
        ctx.strokeText(w, cursorX, y);
      }
      ctx.fillStyle = isHi ? accentColor : textColor;
      ctx.fillText(w, cursorX, y);
      cursorX -= widths[i] + spaceW;
    }
  } else {
    let cursorX = startLeft;
    ctx.textAlign = "left";
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const isHi = highlightTokens.has(normalizeToken(w));
      if (strokeWidth > 0) {
        ctx.lineWidth = strokeWidth * 2;
        ctx.lineJoin = "round";
        ctx.strokeStyle = strokeColor;
        ctx.strokeText(w, cursorX, y);
      }
      ctx.fillStyle = isHi ? accentColor : textColor;
      ctx.fillText(w, cursorX, y);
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

  // 1. Background layer (solid, custom media, or existing frame 0 with optional blur)
  if (cfg.bgMode === "solid") {
    ctx.save();
    ctx.fillStyle = cfg.bgColor;
    ctx.fillRect(0, 0, width, height);
    // Subtle atmospheric radial accent glow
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
  } else if (cfg.bgMode === "media") {
    ctx.save();
    ctx.fillStyle = cfg.bgColor;
    ctx.fillRect(0, 0, width, height);
    const img = resolveThumbnailMediaImage(cfg, data, cache);
    if (img && img.naturalWidth > 0) {
      if (cfg.blurPx > 0.2) {
        ctx.filter = `blur(${cfg.blurPx.toFixed(1)}px)`;
      }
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
  } else if (cfg.blurPx > 0.2) {
    // Blur the existing Frame 0 background cleanly via offscreen copy
    const scratch = getBlurScratch(ctx.canvas.width, ctx.canvas.height);
    const sctx = scratch.getContext("2d");
    if (sctx) {
      sctx.clearRect(0, 0, scratch.width, scratch.height);
      sctx.drawImage(ctx.canvas, 0, 0);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.filter = `blur(${cfg.blurPx.toFixed(1)}px)`;
      // Slight overscan prevents dark transparent blur edge halo
      const pad = Math.ceil(cfg.blurPx * 2);
      ctx.drawImage(
        scratch,
        -pad,
        -pad,
        scratch.width + pad * 2,
        scratch.height + pad * 2
      );
      ctx.restore();
    }
  }

  // 2. Scrim / Lighting overlay
  drawScrim(ctx, width, height, cfg.scrimStyle, cfg.dimOpacity);

  // 3. Optional Frame Border
  if (cfg.showFrameBorder) {
    drawFrameBorder(ctx, width, height, cfg.accentColor, isPortrait);
  }

  // 4. Optional Persistent Montasiron Top Logo
  if (cfg.showLogo) {
    const pct = isPortrait
      ? profile.cinematic?.topLogoWidthPct9x16 ?? 23
      : profile.cinematic?.topLogoWidthPct16x9 ?? 12;
    drawMontasironTopLogo(ctx, width, height, pct);
  }

  // 5. Text & Layout Lockup
  const hasAnyText = Boolean(cfg.title || cfg.subtitle || cfg.badgeText);
  if (!hasAnyText) return;

  const sidePad = isPortrait ? 92 : 140;
  const maxTextW =
    cfg.layout === "editorial-box" || cfg.layout === "evidence-dossier"
      ? width - sidePad * 2 - 72
      : width - sidePad * 2;

  const titleFont = buildFont(cfg.fontFamily, 800, cfg.titleSize);
  const subFont = buildFont(cfg.fontFamily, 600, cfg.subtitleSize);
  const badgeFontSize = Math.round(clamp(cfg.subtitleSize * 0.78, 18, 42));
  const badgeFont = buildFont(cfg.fontFamily, 700, badgeFontSize);

  ctx.save();
  ctx.font = titleFont;
  const titleLines = cfg.title ? wrapMultilineText(ctx, cfg.title, maxTextW) : [];
  const titleLineH = cfg.titleSize * cfg.lineHeight;
  const titleBlockH = titleLines.length * titleLineH;

  ctx.font = subFont;
  const subLines = cfg.subtitle ? wrapMultilineText(ctx, cfg.subtitle, maxTextW) : [];
  const subLineH = cfg.subtitleSize * 1.32;
  const subBlockH = subLines.length * subLineH;

  ctx.font = badgeFont;
  const badgePadX = isPortrait ? 30 : 24;
  const badgeH = cfg.badgeText ? Math.round(badgeFontSize * 1.75) : 0;
  const badgeW = cfg.badgeText ? Math.min(maxTextW, ctx.measureText(cfg.badgeText).width + badgePadX * 2) : 0;

  const gapBadge = cfg.badgeText && (titleLines.length || subLines.length) ? Math.round(cfg.titleSize * 0.34) : 0;
  const gapSub = titleLines.length && subLines.length ? Math.round(cfg.subtitleSize * 0.75) : 0;
  const totalBlockH = badgeH + gapBadge + titleBlockH + gapSub + subBlockH;

  // Vertical anchor Y (center of block)
  let blockCenterY = height * 0.5;
  if (cfg.positionY === "top") {
    blockCenterY = (cfg.showLogo ? height * 0.29 : height * 0.22) + totalBlockH * 0.25;
  } else if (cfg.positionY === "bottom") {
    blockCenterY = height - (isPortrait ? 310 : 145) - totalBlockH / 2;
  }
  blockCenterY += cfg.offsetY;

  const topY = blockCenterY - totalBlockH / 2;
  let anchorX = width / 2;
  if (cfg.align === "right") anchorX = width - sidePad;
  else if (cfg.align === "left") anchorX = sidePad;

  const highlightTokens = parseHighlightTokens(cfg.highlightText);

  // Layout-specific card / container behind text
  if (cfg.layout === "editorial-box") {
    const padX = isPortrait ? 48 : 56;
    const padY = isPortrait ? 46 : 38;
    const cardW = width - sidePad * 2 + 24;
    const cardH = totalBlockH + padY * 2;
    const cardX = (width - cardW) / 2;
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

    // Accent bar on top edge
    ctx.globalAlpha = 1;
    ctx.fillStyle = cfg.accentColor;
    drawRoundedRectPath(ctx, cardX + cardW * 0.28, cardY - 4, cardW * 0.44, 8, 4);
    ctx.fill();
    ctx.restore();

    if (cfg.align === "right") anchorX = cardX + cardW - padX;
    else if (cfg.align === "left") anchorX = cardX + padX;
  } else if (cfg.layout === "magazine-bottom") {
    // Accent vertical rail or horizontal bar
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
      drawRoundedRectPath(ctx, width / 2 - barW / 2, topY - 22, barW, 8, 4);
      ctx.fill();
    }
    ctx.restore();
  } else if (cfg.layout === "evidence-dossier") {
    const padX = isPortrait ? 44 : 52;
    const padY = isPortrait ? 40 : 34;
    const stripW = width - sidePad * 2 + 24;
    const stripH = totalBlockH + padY * 2;
    const stripX = (width - stripW) / 2;
    const stripY = topY - padY;

    ctx.save();
    ctx.translate(width / 2, stripY + stripH / 2);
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
  }

  let cursorY = topY;

  // Draw Badge Pill
  if (cfg.badgeText) {
    ctx.save();
    let badgeX = anchorX - badgeW / 2;
    if (cfg.align === "right") badgeX = anchorX - badgeW;
    else if (cfg.align === "left") badgeX = anchorX;

    const isDossier = cfg.layout === "evidence-dossier";
    const pillBg = isDossier ? profile.color.accentSecondary || "#B83227" : cfg.accentColor;
    const pillInk = isDossier ? "#FAF4E8" : "#0C0C0B";

    if (cfg.shadowStrength > 0.01) {
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.45 * cfg.shadowStrength).toFixed(2)})`;
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 4;
    }
    drawRoundedRectPath(ctx, badgeX, cursorY, badgeW, badgeH, isDossier ? 8 : 999);
    ctx.fillStyle = pillBg;
    ctx.fill();
    ctx.shadowColor = "transparent";

    ctx.font = badgeFont;
    ctx.direction = RTL_RE.test(cfg.badgeText) ? "rtl" : "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = pillInk;
    ctx.fillText(cfg.badgeText, badgeX + badgeW / 2, cursorY + badgeH / 2 + 1);
    ctx.restore();

    cursorY += badgeH + gapBadge;
  }

  // Draw Title Lines
  if (titleLines.length > 0) {
    const isDossier = cfg.layout === "evidence-dossier";
    const effectiveTitleColor = isDossier ? profile.color.inkOnLight || "#141413" : cfg.textColor;
    const effectiveHighlightColor = isDossier
      ? profile.color.accentSecondary || "#B83227"
      : cfg.accentColor;
    const effectiveStroke = isDossier ? 0 : cfg.strokeWidth;

    ctx.save();
    ctx.font = titleFont;
    if (!isDossier && cfg.shadowStrength > 0.01) {
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.9 * cfg.shadowStrength).toFixed(2)})`;
      ctx.shadowBlur = 24 * cfg.shadowStrength;
      ctx.shadowOffsetY = 6 * cfg.shadowStrength;
    }

    for (let i = 0; i < titleLines.length; i++) {
      const lineY = cursorY + i * titleLineH + titleLineH / 2;
      drawHighlightedLine(
        ctx,
        titleLines[i],
        anchorX,
        lineY,
        cfg.align,
        effectiveTitleColor,
        effectiveHighlightColor,
        cfg.strokeColor,
        effectiveStroke,
        highlightTokens
      );
    }
    ctx.restore();
    cursorY += titleBlockH + gapSub;
  }

  // Draw Subtitle Lines
  if (subLines.length > 0) {
    const isDossier = cfg.layout === "evidence-dossier";
    const subColor = isDossier
      ? profile.color.inkOnLightSecondary || "#49443E"
      : cfg.textColor;
    ctx.save();
    ctx.font = subFont;
    ctx.globalAlpha = isDossier ? 0.92 : 0.88;
    if (!isDossier && cfg.shadowStrength > 0.01) {
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.82 * cfg.shadowStrength).toFixed(2)})`;
      ctx.shadowBlur = 16 * cfg.shadowStrength;
      ctx.shadowOffsetY = 3 * cfg.shadowStrength;
    }

    for (let i = 0; i < subLines.length; i++) {
      const lineY = cursorY + i * subLineH + subLineH / 2;
      drawHighlightedLine(
        ctx,
        subLines[i],
        anchorX,
        lineY,
        cfg.align,
        subColor,
        cfg.accentColor,
        cfg.strokeColor,
        isDossier ? 0 : Math.min(2.5, cfg.strokeWidth * 0.6),
        new Set()
      );
    }
    ctx.restore();
  }

  ctx.restore();
}
