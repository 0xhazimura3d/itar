import { buildTimedWords } from "../srt";
import { isWordHighlightEnabled, mergeCaptionStyle, type ResolvedCaptionStyle } from "../captionStyle";
import type {
  BrandLogoConfig,
  BrandLogoMode,
  BrandProfile,
  CaptionBeat,
  SceneItem,
  Storyboard,
  VideoPreviewInfo
} from "../types";
import {
  fillTextCenteredY,
  fillTextOnBaseline,
  getAlphabeticBaselineOffset,
  strokeTextOnBaseline
} from "./arabicText";
import {
  drawMontasironBrandOutro,
  drawMontasironTopLogo,
  montasironTopLogoRect
} from "./brandOutroRenderer";
import { clearEvidenceWallCaches, drawEvidenceWallFrame } from "./evidenceWallRenderer";
import { getImageDrawable, isVideoFilename, type MediaCache } from "./mediaCache";
import {
  drawThumbnailOverlay,
  resolveThumbnailConfig,
  shouldRenderThumbnail
} from "./thumbnailRenderer";
import { drawOutroSocialIcons } from "./socialIcons";
import type { PersistentTitlePosition } from "../types";

export interface RenderContextData {
  storyboard: Storyboard;
  profile: BrandProfile;
  width: number;
  height: number;
  fps: number;
  duration: number;
  resolveVisualUrl: (mediaFile: string | undefined) => string;
  resolveTextureUrl: (textureName: string | undefined) => string;
  resolveLogoUrl?: (logoFile: string | undefined) => string;
  /** Turns an absolute path into a local HTTP file URL (used for cached JPEG video frames) */
  resolveFileUrl?: (absPath: string) => string;
  isPlaying: boolean;
  playbackRate: number;
  showSafeZones: boolean;
  showSelectionGuides?: boolean;
  selectedSceneId?: string | null;
  selectedCaptionId?: string | null;
  showCoverFrame0?: boolean;
  /** When true, renders the customized thumbnail overlay regardless of playhead time */
  forceThumbnailPreview?: boolean;
  /** Pre-decoded image for thumbnail background video during export / PNG snapshot */
  overrideThumbnailImage?: HTMLImageElement | null;
  /** Pre-decoded image for poster-card cover inset image during export / PNG snapshot */
  overrideThumbnailCardImage?: HTMLImageElement | null;
  isExport?: boolean;
  /** FFmpeg-decoded video frame image for 100% reliable Canvas2D drawing (export / snapshot) */
  overrideVideoImage?: HTMLImageElement | null;
  /** Per-scene FFmpeg-decoded video frames (used during transitions between two videos in export) */
  overrideVideoImages?: Record<string, HTMLImageElement | null>;
  /** Optional resolver returning absolute file path for a visual filename */
  resolveVisualPath?: (mediaFile: string | undefined) => string | null;
  /** Optional map of probed media durations (seconds) for exact loop wrapping */
  mediaDurations?: Record<string, number>;
  /** Pre-decoded JPEG filmstrip cache info per video filename */
  videoPreviews?: Record<string, VideoPreviewInfo>;
  /** Videos currently decoding their first-time preview cache */
  preparingVideos?: Record<string, boolean>;
}

const AUTO_HIDE_CAPTION_TYPES = new Set([
  "board-intro",
  "document-highlight",
  "brand-outro"
]);

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const c = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

// Reusable offscreen compositing buffers for smooth scene transitions (zero per-frame allocations)
let prevTransitionCanvas: HTMLCanvasElement | null = null;
let nextTransitionCanvas: HTMLCanvasElement | null = null;

// High-impact offscreen layer caches so software Cairo (Linux WebKitGTK) doesn't recompute
// expensive Gaussian shadowBlurs, radial gradients, and static stacked Polaroids every frame.
const MAX_SPRITE_CACHE = 16;
const tornPaperCache = new Map<string, { canvas: HTMLCanvasElement; pad: number }>();
const polaroidFrameCache = new Map<string, { canvas: HTMLCanvasElement; pad: number }>();
const polaroidVignetteCache = new Map<string, HTMLCanvasElement>();
const pushpinCache = new Map<string, { canvas: HTMLCanvasElement; pad: number }>();
const framedShadowCache = new Map<string, { canvas: HTMLCanvasElement; pad: number }>();

let backdropCacheKey = "";
let backdropCacheCanvas: HTMLCanvasElement | null = null;

let pinnedStackBaseKey = "";
let pinnedStackBaseCanvas: HTMLCanvasElement | null = null;

function setBoundedCache<T>(map: Map<string, T>, key: string, value: T, limit = MAX_SPRITE_CACHE) {
  if (map.size >= limit) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
  map.set(key, value);
}

function makeOffscreenCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/** Clears cached offscreen layers (call after export completes to free RAM). */
export function clearRendererLayerCaches() {
  tornPaperCache.clear();
  polaroidFrameCache.clear();
  polaroidVignetteCache.clear();
  pushpinCache.clear();
  framedShadowCache.clear();
  backdropCacheKey = "";
  backdropCacheCanvas = null;
  pinnedStackBaseKey = "";
  pinnedStackBaseCanvas = null;
  clearEvidenceWallCaches();
}

function ensureTransitionBuffers(width: number, height: number): [HTMLCanvasElement, HTMLCanvasElement] {
  if (!prevTransitionCanvas) prevTransitionCanvas = document.createElement("canvas");
  if (!nextTransitionCanvas) nextTransitionCanvas = document.createElement("canvas");
  if (prevTransitionCanvas.width !== width || prevTransitionCanvas.height !== height) {
    prevTransitionCanvas.width = width;
    prevTransitionCanvas.height = height;
  }
  if (nextTransitionCanvas.width !== width || nextTransitionCanvas.height !== height) {
    nextTransitionCanvas.width = width;
    nextTransitionCanvas.height = height;
  }
  return [prevTransitionCanvas, nextTransitionCanvas];
}

function getBodyFont(
  profile: BrandProfile,
  weight = 700,
  sizePx = 56,
  familyOverride?: string
): string {
  const list = [
    familyOverride,
    profile.typography?.bodyUi,
    profile.typography?.fallbackBodyUi,
    "Tajawal",
    "Amiri",
    "IBM Plex Sans Arabic",
    "sans-serif"
  ]
    .filter((f, idx, arr): f is string => Boolean(f) && arr.indexOf(f) === idx)
    .map((f) => (f === "sans-serif" ? f : `"${f}"`))
    .join(", ");
  return `${weight} ${Math.round(sizePx)}px ${list}`;
}

function getDisplayFont(profile: BrandProfile, weight = 700, sizePx = 72): string {
  const list = [
    profile.typography?.displayAr,
    profile.typography?.fallbackDisplayAr,
    "Amiri",
    "Tajawal",
    "IBM Plex Sans Arabic",
    "serif"
  ]
    .filter((f, idx, arr): f is string => Boolean(f) && arr.indexOf(f) === idx)
    .map((f) => (f === "serif" ? f : `"${f}"`))
    .join(", ");
  return `${weight} ${Math.round(sizePx)}px ${list}`;
}

function getMonoFont(profile: BrandProfile, weight = 700, sizePx = 28): string {
  const f = profile.typography?.monoTech || "JetBrains Mono";
  return `${weight} ${Math.round(sizePx)}px "${f}", monospace`;
}

function parseHexLuminance(hex: string): number {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length !== 6) return 0.5;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export interface ProfileLogoRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function profileLogoMode(profile: BrandProfile): BrandLogoMode {
  const logoCfg = profile.hud?.logo ?? profile.logo;
  return logoCfg?.mode ?? (profile.cinematic?.showTopLogo ? "builtin-montasiron" : "none");
}

function profileLogoPct(
  data: RenderContextData,
  scaleOverridePct?: number,
  mode: BrandLogoMode = "none"
): { pct: number; isPortrait: boolean; logoCfg: BrandLogoConfig | undefined } {
  const { profile, storyboard } = data;
  const isPortrait = storyboard.format === "9x16";
  const logoCfg = profile.hud?.logo ?? profile.logo;
  const inherited =
    mode === "custom-image"
      ? (isPortrait ? logoCfg?.widthPct9x16 : logoCfg?.widthPct16x9) ?? (isPortrait ? 24 : 14)
      : isPortrait
        ? logoCfg?.widthPct9x16 ?? profile.cinematic?.topLogoWidthPct9x16 ?? 23
        : logoCfg?.widthPct16x9 ?? profile.cinematic?.topLogoWidthPct16x9 ?? 12;
  const pct = clamp(scaleOverridePct ?? inherited, 4, 65);
  return { pct, isPortrait, logoCfg };
}

/**
 * Canvas-space rect the brand logo occupies at its default position.
 * Used to relocate the logo on cover thumbnails via a translation delta.
 */
export function profileLogoRect(
  data: RenderContextData,
  cache: MediaCache,
  scaleOverridePct?: number
): ProfileLogoRect | null {
  const { width, height, profile } = data;
  const mode = profileLogoMode(profile);
  if (mode === "none") return null;

  const { pct, isPortrait, logoCfg } = profileLogoPct(data, scaleOverridePct, mode);
  if (mode === "builtin-montasiron") {
    return montasironTopLogoRect(width, height, pct);
  }
  if (mode === "custom-image" && logoCfg?.file && data.resolveLogoUrl) {
    const url = data.resolveLogoUrl(logoCfg.file);
    if (!url) return null;
    const cached = cache.getImage(url);
    if (!cached || !cached.loaded || cached.error || !cached.el.naturalWidth) return null;

    const drawW = (width * pct) / 100;
    const drawH = drawW * (cached.el.naturalHeight / cached.el.naturalWidth);
    const marginX = logoCfg.marginX ?? (isPortrait ? 56 : 72);
    const marginY = logoCfg.marginY ?? (isPortrait ? 72 : 48);
    const pos = logoCfg.position ?? "top-center";

    let x = (width - drawW) / 2;
    let y = marginY;
    if (pos === "top-left") {
      x = marginX;
    } else if (pos === "top-right") {
      x = width - marginX - drawW;
    } else if (pos === "bottom-left") {
      x = marginX;
      y = height - marginY - drawH;
    } else if (pos === "bottom-right") {
      x = width - marginX - drawW;
      y = height - marginY - drawH;
    }
    return { x, y, w: drawW, h: drawH };
  }
  return null;
}

export function drawProfileLogo(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  cache: MediaCache,
  scaleOverridePct?: number
) {
  const { width, height, profile } = data;
  const logoCfg = profile.hud?.logo ?? profile.logo;

  const effectiveMode = profileLogoMode(profile);
  if (effectiveMode === "none") return;

  const opacity = clamp(logoCfg?.opacity ?? 1, 0, 1);
  if (opacity <= 0.01) return;

  if (effectiveMode === "builtin-montasiron") {
    const { pct } = profileLogoPct(data, scaleOverridePct, effectiveMode);
    ctx.save();
    ctx.globalAlpha = opacity;
    drawMontasironTopLogo(ctx, width, height, pct);
    ctx.restore();
    return;
  }

  if (effectiveMode === "custom-image" && logoCfg?.file && data.resolveLogoUrl) {
    const url = data.resolveLogoUrl(logoCfg.file);
    if (!url) return;
    const cached = cache.getImage(url);
    if (!cached || !cached.loaded || cached.error || !cached.el.naturalWidth) return;

    const rect = profileLogoRect(data, cache, scaleOverridePct);
    if (!rect) return;

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 3;
    ctx.drawImage(cached.el, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
  }
}

export function computeVideoLocalTime(
  scene: SceneItem,
  timeSec: number,
  clipDuration?: number
): number {
  const local = Math.max(0, timeSec - scene.start);
  const rate = Number(scene.props?.playbackRate) || 1;
  const trimStart = Number(scene.props?.trimStart) || 0;
  const trimEnd = Number(scene.props?.trimEnd) || 0;
  if (trimEnd > trimStart + 0.05) {
    const span = trimEnd - trimStart;
    return trimStart + ((local * rate) % span);
  }
  const raw = trimStart + local * rate;
  if (clipDuration && clipDuration > 0.05) {
    return raw % clipDuration;
  }
  return raw;
}

export interface VideoUnderlayState {
  mediaFile: string;
  absPath: string;
  url: string;
  scene: SceneItem;
  videoTimeSec: number;
  cropX: number;
  cropY: number;
  cropScale: number;
  blurPx: number;
  playbackRate: number;
}

/**
 * Resolves whether the current frame should display a full-bleed DOM <video> underlay
 * (for silky hardware-accelerated live preview on Linux WebKitGTK).
 */
export function getVideoUnderlayState(
  data: RenderContextData,
  timeSec: number
): VideoUnderlayState | null {
  const { storyboard, profile } = data;
  const scenes = storyboard.scenes;
  const sceneIdx = scenes.findIndex((s) => timeSec >= s.start && timeSec < s.end);
  const activeScene =
    sceneIdx !== -1 ? scenes[sceneIdx] : scenes.length > 0 ? scenes[scenes.length - 1] : null;
  if (!activeScene) return null;

  let targetScene: SceneItem | null = null;
  let blurPx = 0;

  if (activeScene.type === "media-slot" || activeScene.type === "pinned-photo") {
    targetScene = activeScene;
  } else if (
    activeScene.type === "brand-outro" &&
    (profile.layout === "cinematic-video" || Boolean(profile.cinematic?.outroTransparentBg))
  ) {
    const prev = [...scenes]
      .reverse()
      .find((s) => s.start < activeScene.start && s.mediaFile);
    if (prev) {
      targetScene = prev;
      const localSec = Math.max(0, timeSec - activeScene.start);
      const blend = easeOutCubic(clamp(localSec / 0.45, 0, 1));
      blurPx = lerp(0, profile.cinematic?.outroBlurPx ?? 4, blend);
    }
  }

  if (!targetScene || !targetScene.mediaFile || !isVideoFilename(targetScene.mediaFile)) {
    return null;
  }

  const url = data.resolveVisualUrl(targetScene.mediaFile);
  const absPath = data.resolveVisualPath?.(targetScene.mediaFile) ?? "";
  if (!url) return null;

  const clipDur = data.mediaDurations?.[targetScene.mediaFile];
  return {
    mediaFile: targetScene.mediaFile,
    absPath,
    url,
    scene: targetScene,
    videoTimeSec: computeVideoLocalTime(targetScene, timeSec, clipDur),
    cropX: Number(targetScene.props?.cropX) || 0,
    cropY: Number(targetScene.props?.cropY) || 0,
    cropScale: Number(targetScene.props?.cropScale) || 1,
    blurPx,
    playbackRate: Number(targetScene.props?.playbackRate) || 1
  };
}

/**
 * Resolves the active visual media URL and video time at `timeSec` (used by export pre-seeker).
 */
export function getActiveMediaAtTime(
  data: RenderContextData,
  timeSec: number
): { mediaFile: string; absPath: string; url: string; isVideo: boolean; videoTimeSec: number } | null {
  const { storyboard } = data;
  const active =
    storyboard.scenes.find((s) => timeSec >= s.start && timeSec < s.end) ??
    storyboard.scenes[storyboard.scenes.length - 1];
  if (!active) return null;

  // If brand-outro over video, find last media-slot behind it
  let targetScene = active;
  if (active.type === "brand-outro" && (data.profile.layout === "cinematic-video" || data.profile.cinematic?.outroTransparentBg)) {
    const prev = [...storyboard.scenes]
      .reverse()
      .find((s) => s.start < active.start && s.mediaFile);
    if (prev) targetScene = prev;
  }

  if (!targetScene.mediaFile) return null;
  const url = data.resolveVisualUrl(targetScene.mediaFile);
  if (!url) return null;
  const absPath = data.resolveVisualPath?.(targetScene.mediaFile) ?? "";
  const isVideo = isVideoFilename(targetScene.mediaFile);
  const clipDur = data.mediaDurations?.[targetScene.mediaFile];
  return {
    mediaFile: targetScene.mediaFile,
    absPath,
    url,
    isVideo,
    videoTimeSec: computeVideoLocalTime(targetScene, timeSec, clipDur)
  };
}

/**
 * Resolves ALL media needed at `timeSec` (1 scene normally, or 2 scenes during an incoming transition).
 */
export function getTransitionMediaAtTime(
  data: RenderContextData,
  timeSec: number
): Array<{
  sceneId: string;
  mediaFile: string;
  absPath: string;
  url: string;
  isVideo: boolean;
  videoTimeSec: number;
}> {
  const { storyboard } = data;
  const scenes = storyboard.scenes;
  const sceneIdx = scenes.findIndex((s) => timeSec >= s.start && timeSec < s.end);
  const active =
    sceneIdx !== -1 ? scenes[sceneIdx] : scenes.length > 0 ? scenes[scenes.length - 1] : null;
  if (!active) return [];

  const resolvedIdx = sceneIdx !== -1 ? sceneIdx : Math.max(0, scenes.length - 1);
  const items: Array<{
    sceneId: string;
    mediaFile: string;
    absPath: string;
    url: string;
    isVideo: boolean;
    videoTimeSec: number;
  }> = [];

  const pushedIds = new Set<string>();
  const pushScene = (sc: SceneItem, sampleTime: number) => {
    let target = sc;
    if (
      sc.type === "brand-outro" &&
      (data.profile.layout === "cinematic-video" || data.profile.cinematic?.outroTransparentBg)
    ) {
      const prev = [...scenes].reverse().find((s) => s.start < sc.start && s.mediaFile);
      if (prev) target = prev;
    }
    if (!target.mediaFile || pushedIds.has(target.id)) return;
    const url = data.resolveVisualUrl(target.mediaFile);
    if (!url) return;
    const absPath = data.resolveVisualPath?.(target.mediaFile) ?? "";
    const clipDur = data.mediaDurations?.[target.mediaFile];
    pushedIds.add(target.id);
    items.push({
      sceneId: target.id,
      mediaFile: target.mediaFile,
      absPath,
      url,
      isVideo: isVideoFilename(target.mediaFile),
      videoTimeSec: computeVideoLocalTime(target, sampleTime, clipDur)
    });
  };

  const pushPinnedStack = (idx: number, sampleTime: number) => {
    const stackDepth = clamp(data.profile.framing?.stackDepth ?? data.profile.board?.stackDepth ?? 3, 1, 5);
    const stack = getPinnedPhotoStack(scenes, idx, stackDepth);
    for (let i = 0; i < stack.length; i++) {
      const entry = stack[i];
      const isTop = i === stack.length - 1;
      const t = isTop ? sampleTime : Math.max(entry.scene.start, entry.scene.end - 0.001);
      pushScene(entry.scene, t);
    }
  };

  if (active.type === "pinned-photo") {
    pushPinnedStack(resolvedIdx, timeSec);
  } else {
    pushScene(active, timeSec);
  }

  const transType = active.transition || "none";
  const transDur = Math.max(0.05, Math.min(active.transitionDuration ?? 0.35, (active.end - active.start) * 0.85));
  const localSec = timeSec - active.start;
  if (transType !== "none" && localSec >= 0 && localSec < transDur && resolvedIdx > 0) {
    const prevScene = scenes[resolvedIdx - 1];
    const prevSample = Math.min(prevScene.end - 0.001, timeSec);
    if (prevScene.type === "pinned-photo") {
      pushPinnedStack(resolvedIdx - 1, prevSample);
    } else {
      pushScene(prevScene, prevSample);
    }
  }

  return items;
}

const PINNED_STACK_POSES: Array<{ deg: number; dx: number; dy: number }> = [
  { deg: -4.2, dx: -18, dy: -8 },
  { deg: 3.6, dx: 20, dy: 6 },
  { deg: -1.6, dx: -6, dy: 14 },
  { deg: 4.5, dx: -14, dy: 4 },
  { deg: -3.2, dx: 16, dy: -6 },
  { deg: 1.9, dx: 4, dy: 12 }
];

function getPinnedPhotoStack(
  scenes: SceneItem[],
  sceneIndex: number,
  maxDepth = 3
): Array<{ scene: SceneItem; index: number; pose: { deg: number; dx: number; dy: number } }> {
  const stack: Array<{ scene: SceneItem; index: number; pose: { deg: number; dx: number; dy: number } }> = [];
  const cap = Math.max(1, maxDepth);
  for (let i = sceneIndex; i >= 0 && stack.length < cap; i--) {
    const sc = scenes[i];
    if (!sc || sc.type !== "pinned-photo") break;
    stack.unshift({
      scene: sc,
      index: i,
      pose: PINNED_STACK_POSES[i % PINNED_STACK_POSES.length]
    });
  }
  return stack;
}

function drawCoverSource(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  destX: number,
  destY: number,
  destW: number,
  destH: number,
  scale = 1,
  offsetX = 0,
  offsetY = 0
) {
  if (srcW <= 0 || srcH <= 0) return;
  const coverScale = Math.max(destW / srcW, destH / srcH) * scale;
  const drawW = srcW * coverScale;
  const drawH = srcH * coverScale;
  const dx = destX + (destW - drawW) / 2 + offsetX;
  const dy = destY + (destH - drawH) / 2 + offsetY;
  ctx.drawImage(source, dx, dy, drawW, drawH);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${line} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

function getEvidenceBoardBackdropKey(
  data: RenderContextData,
  cache: MediaCache,
  useCleanTexture = false
): string {
  const { width, height, profile } = data;
  const baseDark = profile.color.carbon || "#4B0C13";
  const baseGlow = profile.color.carbonElevated || "#6E1520";
  const texName = useCleanTexture
    ? profile.background?.cleanTexture || profile.background?.texture
    : profile.background?.texture;
  const texUrl = texName ? data.resolveTextureUrl(texName) : "";
  const img = texUrl ? cache.getImage(texUrl) : null;
  const loaded = img?.loaded ? 1 : 0;
  return `${width}x${height}|${baseDark}|${baseGlow}|${texUrl}|${loaded}|${profile.background?.fullBackground ? 1 : 0}|${profile.background?.ribbedBoard !== false ? 1 : 0}|${(profile.background?.textureOpacity ?? 0.35).toFixed(2)}`;
}

function drawEvidenceBoardBackdropRaw(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  cache: MediaCache,
  useCleanTexture = false
) {
  const { width, height, profile } = data;
  const baseDark = profile.color.carbon || "#4B0C13";
  const baseGlow = profile.color.carbonElevated || "#6E1520";
  const texName = useCleanTexture
    ? profile.background?.cleanTexture || profile.background?.texture
    : profile.background?.texture;

  ctx.fillStyle = baseDark;
  ctx.fillRect(0, 0, width, height);

  if (texName && profile.background?.fullBackground) {
    const url = data.resolveTextureUrl(texName);
    const img = cache.getImage(url);
    if (img?.loaded) {
      const d = getImageDrawable(img);
      drawCoverSource(ctx, d.source, d.width, d.height, 0, 0, width, height);
      return;
    }
  }

  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.42,
    width * 0.05,
    width * 0.5,
    height * 0.45,
    Math.max(width, height) * 0.72
  );
  grad.addColorStop(0, baseGlow);
  grad.addColorStop(0.6, baseDark);
  grad.addColorStop(1, "#1a0407");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle ribbed texture lines
  if (profile.background?.ribbedBoard !== false) {
    ctx.fillStyle = "rgba(255, 235, 235, 0.03)";
    for (let x = 0; x < width; x += 14) {
      ctx.fillRect(x, 0, 2, height);
    }
    ctx.fillStyle = "rgba(0, 0, 0, 0.09)";
    for (let x = 2; x < width; x += 14) {
      ctx.fillRect(x, 0, 2, height);
    }
  }

  // Optional blended background texture overlay (when not fullBackground)
  if (texName && !profile.background?.fullBackground) {
    const url = data.resolveTextureUrl(texName);
    const img = cache.getImage(url);
    if (img?.loaded) {
      const d = getImageDrawable(img);
      ctx.save();
      ctx.globalAlpha = clamp(profile.background?.textureOpacity ?? 0.35, 0, 1);
      drawCoverSource(ctx, d.source, d.width, d.height, 0, 0, width, height);
      ctx.restore();
    }
  }
}

function drawEvidenceBoardBackdrop(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  cache: MediaCache,
  useCleanTexture = false
) {
  const key = getEvidenceBoardBackdropKey(data, cache, useCleanTexture);
  if (key === backdropCacheKey && backdropCacheCanvas) {
    ctx.drawImage(backdropCacheCanvas, 0, 0);
    return;
  }
  const off =
    backdropCacheCanvas &&
    backdropCacheCanvas.width === data.width &&
    backdropCacheCanvas.height === data.height
      ? backdropCacheCanvas
      : makeOffscreenCanvas(data.width, data.height);
  const octx = off?.getContext("2d");
  if (off && octx) {
    octx.clearRect(0, 0, off.width, off.height);
    drawEvidenceBoardBackdropRaw(octx, data, cache, useCleanTexture);
    backdropCacheCanvas = off;
    backdropCacheKey = key;
    ctx.drawImage(off, 0, 0);
  } else {
    drawEvidenceBoardBackdropRaw(ctx, data, cache, useCleanTexture);
  }
}

function resolveCachedVideoFrameImg(
  scene: SceneItem,
  data: RenderContextData,
  cache: MediaCache,
  timeSec: number,
  allowGlobalOverride = true
): HTMLImageElement | null {
  const perSceneImg = data.overrideVideoImages?.[scene.id];
  if (perSceneImg && perSceneImg.naturalWidth > 0) {
    return perSceneImg;
  }
  if (allowGlobalOverride && data.overrideVideoImage && data.overrideVideoImage.naturalWidth > 0) {
    return data.overrideVideoImage;
  }
  const mf = scene.mediaFile;
  if (!mf) return null;
  const preview = data.videoPreviews?.[mf];
  if (!preview || !data.resolveFileUrl || preview.frameCount <= 0) return null;

  const clipDur = data.mediaDurations?.[mf] || preview.duration;
  const localVidTime = computeVideoLocalTime(scene, timeSec, clipDur);
  const rawIdx = Math.floor(localVidTime * preview.fps) + 1;
  const frameIdx = Math.max(1, Math.min(preview.frameCount, rawIdx));

  const frameUrl = (idx: number) =>
    data.resolveFileUrl!(`${preview.dir}/f_${String(idx).padStart(5, "0")}.jpg`);

  const prefetch: string[] = [];
  for (let ahead = 1; ahead <= 6; ahead++) {
    const nextIdx = ((frameIdx - 1 + ahead) % preview.frameCount) + 1;
    prefetch.push(frameUrl(nextIdx));
  }
  return cache.getVideoCachedFrame(mf, frameUrl(frameIdx), prefetch);
}

function drawMediaScene(
  ctx: CanvasRenderingContext2D,
  scene: SceneItem,
  data: RenderContextData,
  cache: MediaCache,
  timeSec: number,
  extraDimOpacity?: number,
  extraBlurPx = 0
) {
  const { width, height, profile, storyboard } = data;
  const isPortrait = storyboard.format === "9x16";
  const framing = profile.framing;
  const framingMode = framing?.mode ?? (profile.layout === "editorial" ? "framed-card" : "full-bleed");
  const isFramed = framingMode === "framed-card" || framingMode === "inset";
  const sceneDur = Math.max(0.05, scene.end - scene.start);
  const progress = clamp((timeSec - scene.start) / sceneDur, 0, 1);

  const url = data.resolveVisualUrl(scene.mediaFile);
  const isVid = isVideoFilename(scene.mediaFile);

  if (isFramed) {
    drawEvidenceBoardBackdrop(ctx, data, cache, false);
  } else {
    ctx.fillStyle = profile.color.carbon || "#0C0C0B";
    ctx.fillRect(0, 0, width, height);
  }

  // Compute media box geometry (full-bleed vs framed-card / inset)
  const padPct = isFramed ? clamp(framing?.paddingPct ?? (framingMode === "inset" ? 10 : 6), 0, 20) : 0;
  const padX = Math.round((width * padPct) / 100);
  const topPad = isFramed
    ? Math.round(isPortrait ? Math.max(padX * 1.4, 150) : Math.max(padX * 0.9, 64))
    : 0;
  const botPad = isFramed
    ? Math.round(isPortrait ? Math.max(padX * 2.2, 240) : Math.max(padX * 1.1, 84))
    : 0;
  const boxX = padX;
  const boxY = topPad;
  const boxW = Math.max(120, width - padX * 2);
  const boxH = Math.max(120, height - topPad - botPad);
  const radius = isFramed ? clamp(framing?.borderRadius ?? 22, 0, 64) : 0;
  const tiltDeg = isFramed ? clamp(framing?.tiltDeg ?? 0, -6, 6) : 0;
  const shadowStr = isFramed ? clamp(framing?.shadowStrength ?? 0.72, 0, 1) : 0;

  // Ken Burns motion
  let kbScale = 1;
  let kbX = 0;
  let kbY = 0;
  switch (scene.motion || profile.motion?.defaultMotion || "zoom-in") {
    case "zoom-in-slow":
      kbScale = lerp(1.02, 1.09, progress);
      kbY = lerp(0, -10, progress);
      break;
    case "zoom-out":
      kbScale = lerp(1.14, 1.02, progress);
      kbY = lerp(-8, 0, progress);
      break;
    case "pan-left":
      kbScale = 1.12;
      kbX = lerp(28, -28, progress);
      break;
    case "pan-right":
      kbScale = 1.12;
      kbX = lerp(-28, 28, progress);
      break;
    case "static":
      kbScale = 1;
      break;
    case "zoom-in":
    default:
      kbScale = lerp(1.03, 1.15, progress);
      kbY = lerp(0, -16, progress);
      break;
  }

  // Direct framing controls from canvas/inspector
  const userScale = Number(scene.props?.cropScale) || 1;
  const userX = Number(scene.props?.cropX) || 0;
  const userY = Number(scene.props?.cropY) || 0;

  ctx.save();
  if (isFramed && Math.abs(tiltDeg) > 0.05) {
    ctx.translate(boxX + boxW / 2, boxY + boxH / 2);
    ctx.rotate((tiltDeg * Math.PI) / 180);
    ctx.translate(-(boxX + boxW / 2), -(boxY + boxH / 2));
  }

  if (isFramed && shadowStr > 0.01) {
    const bgFill = profile.color.carbonElevated || "#14161D";
    const sKey = `${boxW}|${boxH}|${radius}|${shadowStr.toFixed(2)}|${bgFill}`;
    let cachedShadow = framedShadowCache.get(sKey);
    if (!cachedShadow) {
      const blurPx = Math.round(46 * shadowStr);
      const offY = Math.round(16 * shadowStr);
      const pad = blurPx + offY + 12;
      const off = makeOffscreenCanvas(boxW + pad * 2, boxH + pad * 2);
      const octx = off?.getContext("2d");
      if (off && octx) {
        octx.shadowColor = `rgba(0, 0, 0, ${(0.72 * shadowStr).toFixed(2)})`;
        octx.shadowBlur = blurPx;
        octx.shadowOffsetY = offY;
        octx.fillStyle = bgFill;
        drawRoundedRect(octx, pad, pad, boxW, boxH, radius);
        octx.fill();
        cachedShadow = { canvas: off, pad };
        setBoundedCache(framedShadowCache, sKey, cachedShadow, 8);
      }
    }
    if (cachedShadow) {
      ctx.drawImage(cachedShadow.canvas, boxX - cachedShadow.pad, boxY - cachedShadow.pad);
    } else {
      ctx.save();
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.72 * shadowStr).toFixed(2)})`;
      ctx.shadowBlur = Math.round(46 * shadowStr);
      ctx.shadowOffsetY = Math.round(16 * shadowStr);
      ctx.fillStyle = bgFill;
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
      ctx.fill();
      ctx.restore();
    }
  }

  if (isFramed) {
    ctx.save();
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
    ctx.clip();
  }

  if (url) {
    ctx.save();
    if (extraBlurPx > 0.2) {
      ctx.filter = `blur(${extraBlurPx.toFixed(1)}px)`;
    }
    const finalScale = (isVid ? 1 : kbScale) * userScale * (extraBlurPx > 0.2 ? 1.04 : 1);
    const finalX = (isVid ? 0 : kbX) + userX;
    const finalY = (isVid ? 0 : kbY) + userY;

    if (isVid) {
      const frameImg = resolveCachedVideoFrameImg(scene, data, cache, timeSec);
      if (frameImg) {
        drawCoverSource(
          ctx,
          frameImg,
          frameImg.naturalWidth,
          frameImg.naturalHeight,
          boxX,
          boxY,
          boxW,
          boxH,
          finalScale,
          finalX,
          finalY
        );
      } else if (scene.mediaFile && data.preparingVideos?.[scene.mediaFile]) {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(245, 197, 24, 0.78)";
        ctx.font = getMonoFont(profile, 700, isPortrait ? 30 : 24);
        ctx.fillText(`DECODING VIDEO PREVIEW: ${scene.mediaFile}...`, boxX + boxW / 2, boxY + boxH / 2);
      }
    } else {
      const img = cache.getImage(url);
      if (img?.loaded) {
        const d = getImageDrawable(img);
        drawCoverSource(
          ctx,
          d.source,
          d.width,
          d.height,
          boxX,
          boxY,
          boxW,
          boxH,
          finalScale,
          finalX,
          finalY
        );
      }
    }
    ctx.restore();
  } else {
    // Clean visual placeholder card when slot has no media assigned yet
    const grad = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    grad.addColorStop(0, "#171920");
    grad.addColorStop(1, "#0e1015");
    ctx.fillStyle = grad;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    ctx.save();
    ctx.strokeStyle = "rgba(245, 197, 24, 0.22)";
    ctx.setLineDash([14, 10]);
    ctx.lineWidth = 3;
    const pad = isFramed ? 36 : isPortrait ? 90 : 140;
    ctx.strokeRect(boxX + pad, boxY + pad, boxW - pad * 2, boxH - pad * 2);
    ctx.setLineDash([]);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(250, 244, 232, 0.45)";
    ctx.font = getMonoFont(profile, 700, isPortrait ? 30 : 26);
    ctx.fillText(`DROP MEDIA HERE • ${scene.id.toUpperCase()}`, boxX + boxW / 2, boxY + boxH / 2 - 36);

    if (scene.label || scene.cueText) {
      const placeholderSize = isPortrait ? 36 : 30;
      ctx.direction = "rtl";
      ctx.fillStyle = "rgba(250, 244, 232, 0.72)";
      ctx.font = getBodyFont(profile, 600, placeholderSize);
      const lines = wrapTextLines(ctx, scene.cueText || scene.label || "", Math.max(200, boxW - pad * 2.2)).slice(0, 3);
      lines.forEach((ln, idx) => {
        fillTextCenteredY(ctx, ln, boxX + boxW / 2, boxY + boxH / 2 + 28 + idx * (isPortrait ? 50 : 42), placeholderSize);
      });
    }
    ctx.restore();
  }

  // Composable Readability Scrims
  const baseDim =
    typeof extraDimOpacity === "number"
      ? extraDimOpacity
      : typeof scene.props?.dimOpacity === "number"
      ? scene.props.dimOpacity
      : framing?.scrimOpacity ?? profile.cinematic?.scrimDimOpacity ?? 0.35;
  const scrimStyle = framing?.scrimStyle ?? "uniform";

  if (scrimStyle !== "none" && baseDim > 0.005) {
    if (scrimStyle === "uniform") {
      ctx.fillStyle = `rgba(10, 10, 10, ${clamp(baseDim, 0, 0.92).toFixed(3)})`;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      if (!isFramed) {
        const topH = isPortrait ? 440 : 220;
        const topGrad = ctx.createLinearGradient(0, 0, 0, topH);
        topGrad.addColorStop(0, "rgba(8, 8, 8, 0.52)");
        topGrad.addColorStop(0.55, "rgba(8, 8, 8, 0.14)");
        topGrad.addColorStop(1, "rgba(8, 8, 8, 0)");
        ctx.fillStyle = topGrad;
        ctx.fillRect(0, 0, width, topH);
      }
    } else if (scrimStyle === "bottom-fade") {
      const botGrad = ctx.createLinearGradient(0, boxY, 0, boxY + boxH);
      botGrad.addColorStop(0, `rgba(10, 10, 10, ${(baseDim * 0.2).toFixed(3)})`);
      botGrad.addColorStop(0.5, `rgba(10, 10, 10, ${(baseDim * 0.55).toFixed(3)})`);
      botGrad.addColorStop(1, `rgba(10, 10, 10, ${Math.min(0.95, baseDim * 1.55).toFixed(3)})`);
      ctx.fillStyle = botGrad;
      ctx.fillRect(boxX, boxY, boxW, boxH);
    } else if (scrimStyle === "radial") {
      const maxR = Math.hypot(boxW, boxH) * 0.62;
      const rad = ctx.createRadialGradient(
        boxX + boxW / 2,
        boxY + boxH / 2,
        maxR * 0.14,
        boxX + boxW / 2,
        boxY + boxH / 2,
        maxR
      );
      rad.addColorStop(0, `rgba(8, 8, 8, ${(baseDim * 0.45).toFixed(3)})`);
      rad.addColorStop(0.65, `rgba(8, 8, 8, ${(baseDim * 0.9).toFixed(3)})`);
      rad.addColorStop(1, `rgba(8, 8, 8, ${Math.min(0.95, baseDim * 1.35).toFixed(3)})`);
      ctx.fillStyle = rad;
      ctx.fillRect(boxX, boxY, boxW, boxH);
    }
  }

  if (isFramed) {
    ctx.restore(); // exit rounded clip
    const bw = clamp(framing?.borderWidth ?? 0, 0, 16);
    if (bw > 0) {
      ctx.save();
      ctx.strokeStyle = framing?.borderColor || profile.color.borderOnDark || "rgba(255,255,255,0.22)";
      ctx.lineWidth = bw;
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();

  // Optional corner badge
  if (scene.props?.showBadge && scene.props?.badgeText) {
    const sz = profile.safeZones[storyboard.format];
    const localSec = timeSec - scene.start;
    const badgeAlpha = easeOutCubic(clamp(localSec / 0.26, 0, 1));
    ctx.save();
    ctx.globalAlpha = badgeAlpha;
    ctx.direction = "rtl";
    const text = String(scene.props.badgeText);
    const num = scene.props.badgeNum ? String(scene.props.badgeNum) : "";
    ctx.font = getBodyFont(profile, 600, 28);
    const textW = ctx.measureText(text).width;
    const numW = num ? 52 : 0;
    const boxW = textW + numW + 52;
    const boxH = 56;
    const bx = width - (sz?.right || 80) - 16 - boxW;
    const by = (sz?.top || 120) + 36 - (1 - badgeAlpha) * 14;

    ctx.fillStyle = "rgba(20, 20, 19, 0.88)";
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.fillStyle = profile.color.accentPrimary || "#F5C518";
    ctx.fillRect(bx + boxW - 6, by, 6, boxH);
    ctx.fillStyle = profile.color.paper || "#FAF4E8";
    ctx.textAlign = "right";
    fillTextCenteredY(ctx, text, bx + boxW - 22, by + boxH / 2, 28);
    if (num) {
      ctx.font = getMonoFont(profile, 700, 26);
      ctx.fillStyle = profile.color.accentPrimary || "#F5C518";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(num, bx + 18, by + boxH / 2);
    }
    ctx.restore();
  }
}

const RTL_CHAR_RE = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LATIN_CHAR_RE = /[A-Za-z]/;

function isRtlText(text: string, fallbackRtl = false): boolean {
  if (RTL_CHAR_RE.test(text)) return true;
  if (LATIN_CHAR_RE.test(text)) return false;
  return fallbackRtl;
}

function isEpisodeRtl(storyboard: Storyboard): boolean {
  for (const c of storyboard.captions) {
    if (RTL_CHAR_RE.test(c.text)) return true;
  }
  for (const s of storyboard.scenes) {
    if (
      RTL_CHAR_RE.test(String(s.props?.caption || "")) ||
      RTL_CHAR_RE.test(String(s.cueText || "")) ||
      RTL_CHAR_RE.test(String(s.props?.title || "")) ||
      RTL_CHAR_RE.test(String(s.label || ""))
    ) {
      return true;
    }
  }
  return RTL_CHAR_RE.test(storyboard.meta?.seriesTitle || "") || RTL_CHAR_RE.test(storyboard.meta?.brandTitle || "");
}

function computeKenBurns(
  motion: SceneItem["motion"],
  progress: number,
  amplitude = 1
): { scale: number; x: number; y: number } {
  switch (motion || "zoom-in") {
    case "zoom-in-slow":
      return {
        scale: lerp(1.02, 1.09, progress),
        x: 0,
        y: lerp(0, -10 * amplitude, progress)
      };
    case "zoom-out":
      return {
        scale: lerp(1.14, 1.02, progress),
        x: 0,
        y: lerp(-8 * amplitude, 0, progress)
      };
    case "pan-left":
      return {
        scale: 1.12,
        x: lerp(28 * amplitude, -28 * amplitude, progress),
        y: 0
      };
    case "pan-right":
      return {
        scale: 1.12,
        x: lerp(-28 * amplitude, 28 * amplitude, progress),
        y: 0
      };
    case "static":
      return { scale: 1, x: 0, y: 0 };
    case "zoom-in":
    default:
      return {
        scale: lerp(1.03, 1.15, progress),
        x: 0,
        y: lerp(0, -16 * amplitude, progress)
      };
  }
}

function tornEdgeOffset(index: number, seed: number, maxAmp: number): number {
  const n1 = Math.sin(index * 1.91 + seed * 3.17) * 0.55;
  const n2 = Math.cos(index * 4.73 + seed * 1.31) * 0.3;
  const n3 = Math.sin(index * 9.37 + seed * 7.13) * 0.15;
  return (n1 + n2 + n3) * maxAmp;
}

function traceTornRectangularPaperPath(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  outset = 0
) {
  const hw = w / 2 + outset;
  const hh = h / 2 + outset;
  // Smooth wavy deckled top & bottom torn edges with clean straight vertical sides (matches reference look)
  const hStep = 24;
  const hCount = Math.max(12, Math.round((hw * 2) / hStep));

  ctx.beginPath();
  // Top torn edge (left -> right)
  for (let i = 0; i <= hCount; i++) {
    const t = i / hCount;
    const x = -hw + t * (hw * 2);
    const edgeFade = i === 0 || i === hCount ? 0.25 : 1;
    const jag = tornEdgeOffset(i, seed + 1.1, 7.2) * edgeFade;
    const y = -hh + jag;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }

  // Clean straight right side
  const brJag = tornEdgeOffset(0, seed + 11.3, 7.2) * 0.25;
  ctx.lineTo(hw, hh + brJag);

  // Bottom torn edge (right -> left)
  for (let i = 1; i <= hCount; i++) {
    const t = i / hCount;
    const x = hw - t * (hw * 2);
    const edgeFade = i === hCount ? 0.25 : 1;
    const jag = tornEdgeOffset(i, seed + 11.3, 7.6) * edgeFade;
    ctx.lineTo(x, hh + jag);
  }

  // Clean straight left side closes back to start
  ctx.closePath();
}

function drawTornRectangularPaperRaw(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  paperBg: string,
  seed: number
) {
  // Deep soft drop shadow behind the torn paper sheet
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 14;
  traceTornRectangularPaperPath(ctx, w, h, seed, 0);
  ctx.fillStyle = paperBg;
  ctx.fill();
  ctx.restore();

  // Warm cream-to-parchment vertical gradient clipped inside the torn silhouette
  ctx.save();
  traceTornRectangularPaperPath(ctx, w, h, seed, 0);
  ctx.save();
  ctx.clip();
  const paperGrad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  paperGrad.addColorStop(0, "rgba(255, 253, 245, 0.45)");
  paperGrad.addColorStop(0.45, "rgba(255, 250, 238, 0.08)");
  paperGrad.addColorStop(1, "rgba(155, 132, 92, 0.24)");
  ctx.fillStyle = paperGrad;
  ctx.fillRect(-w / 2 - 12, -h / 2 - 12, w + 24, h + 24);

  const edgeVignette = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  edgeVignette.addColorStop(0, "rgba(110, 88, 56, 0.08)");
  edgeVignette.addColorStop(0.06, "rgba(110, 88, 56, 0)");
  edgeVignette.addColorStop(0.94, "rgba(110, 88, 56, 0)");
  edgeVignette.addColorStop(1, "rgba(110, 88, 56, 0.08)");
  ctx.fillStyle = edgeVignette;
  ctx.fillRect(-w / 2 - 12, -h / 2 - 12, w + 24, h + 24);
  ctx.restore();

  // Subtle crisp top highlight along paper edge
  ctx.strokeStyle = "rgba(255, 252, 244, 0.35)";
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();
}

function drawTornRectangularPaper(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  paperBg: string,
  seed: number
) {
  const rw = Math.round(w);
  const rh = Math.round(h);
  const key = `${rw}|${rh}|${paperBg}|${seed.toFixed(3)}`;
  let cached = tornPaperCache.get(key);
  if (!cached) {
    const pad = 76;
    const off = makeOffscreenCanvas(rw + pad * 2, rh + pad * 2);
    const octx = off?.getContext("2d");
    if (off && octx) {
      octx.translate(rw / 2 + pad, rh / 2 + pad);
      drawTornRectangularPaperRaw(octx, rw, rh, paperBg, seed);
      cached = { canvas: off, pad };
      setBoundedCache(tornPaperCache, key, cached, 16);
    }
  }
  if (cached) {
    ctx.drawImage(cached.canvas, -rw / 2 - cached.pad, -rh / 2 - cached.pad);
  } else {
    drawTornRectangularPaperRaw(ctx, w, h, paperBg, seed);
  }
}

function drawRedPushpinRaw(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  pinColor?: string
) {
  const baseRed = pinColor || "#CC1F28";
  ctx.save();
  ctx.translate(x, y);

  // Soft directional cast shadow on the polaroid paper
  ctx.save();
  ctx.translate(radius * 0.34, radius * 0.44);
  ctx.scale(1.18, 0.88);
  const shadowGrad = ctx.createRadialGradient(0, 0, radius * 0.15, 0, 0, radius * 1.15);
  shadowGrad.addColorStop(0, "rgba(0, 0, 0, 0.52)");
  shadowGrad.addColorStop(0.65, "rgba(0, 0, 0, 0.24)");
  shadowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Tiny needle contact shadow & metallic glint beneath the pin base
  ctx.fillStyle = "rgba(20, 8, 8, 0.65)";
  ctx.beginPath();
  ctx.arc(radius * 0.08, radius * 0.18, radius * 0.18, 0, Math.PI * 2);
  ctx.fill();

  // Outer lower plastic collar / flange
  const flangeGrad = ctx.createRadialGradient(
    -radius * 0.22,
    -radius * 0.25,
    radius * 0.1,
    0,
    0,
    radius
  );
  flangeGrad.addColorStop(0, "#E8383F");
  flangeGrad.addColorStop(0.65, baseRed);
  flangeGrad.addColorStop(1, "#6E0C12");
  ctx.fillStyle = flangeGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  // Subtle rim highlight on collar
  ctx.strokeStyle = "rgba(255, 190, 190, 0.26)";
  ctx.lineWidth = Math.max(1.2, radius * 0.07);
  ctx.stroke();

  // Raised 3D pushpin dome head (offset slightly up-left for perspective)
  const headX = -radius * 0.1;
  const headY = -radius * 0.14;
  const headR = radius * 0.74;

  // Inner neck shadow under dome
  ctx.fillStyle = "rgba(70, 6, 10, 0.42)";
  ctx.beginPath();
  ctx.arc(headX + radius * 0.1, headY + radius * 0.14, headR * 1.02, 0, Math.PI * 2);
  ctx.fill();

  const domeGrad = ctx.createRadialGradient(
    headX - headR * 0.34,
    headY - headR * 0.36,
    headR * 0.08,
    headX,
    headY,
    headR
  );
  domeGrad.addColorStop(0, "#FF7A7A");
  domeGrad.addColorStop(0.28, "#E82B33");
  domeGrad.addColorStop(0.78, "#B8141C");
  domeGrad.addColorStop(1, "#700A10");
  ctx.fillStyle = domeGrad;
  ctx.beginPath();
  ctx.arc(headX, headY, headR, 0, Math.PI * 2);
  ctx.fill();

  // Subtle molded inner ring on pushpin cap
  ctx.strokeStyle = "rgba(255, 225, 225, 0.24)";
  ctx.lineWidth = Math.max(1, radius * 0.055);
  ctx.beginPath();
  ctx.arc(headX, headY, headR * 0.72, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp glossy specular highlight
  ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
  ctx.beginPath();
  ctx.ellipse(
    headX - headR * 0.3,
    headY - headR * 0.32,
    headR * 0.28,
    headR * 0.17,
    -Math.PI / 5,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Soft bottom-right reflected bounce light
  ctx.fillStyle = "rgba(255, 160, 160, 0.26)";
  ctx.beginPath();
  ctx.arc(headX + headR * 0.28, headY + headR * 0.32, headR * 0.16, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawRedPushpin(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  pinColor?: string
) {
  const baseRed = pinColor || "#CC1F28";
  const key = `${Math.round(radius * 2)}|${baseRed}`;
  let cached = pushpinCache.get(key);
  if (!cached) {
    const pad = Math.ceil(radius * 2.2) + 4;
    const off = makeOffscreenCanvas(pad * 2, pad * 2);
    const octx = off?.getContext("2d");
    if (off && octx) {
      drawRedPushpinRaw(octx, pad, pad, radius, baseRed);
      cached = { canvas: off, pad };
      setBoundedCache(pushpinCache, key, cached, 8);
    }
  }
  if (cached) {
    ctx.drawImage(cached.canvas, x - cached.pad, y - cached.pad);
  } else {
    drawRedPushpinRaw(ctx, x, y, radius, baseRed);
  }
}

const IGNORED_DEFAULT_LABELS = new Set([
  "pinned-photo",
  "pinned photo",
  "evidence polaroid",
  "media-slot",
  "new visual slot",
  "document-highlight",
  "dossier-card",
  "board-intro",
  "hook-title",
  "quote-card",
  "stat-callout",
  "comparison-split",
  "outro-cta",
  "brand-outro"
]);

function isIgnoredSceneLabel(text: string): boolean {
  const clean = text.trim().toLowerCase();
  if (!clean) return true;
  if (IGNORED_DEFAULT_LABELS.has(clean)) return true;
  return /^(scene|slot)[\s_-]*\d+$/i.test(clean);
}

function computePolaroidMediaMotion(
  motion: SceneItem["motion"],
  progress: number
): { scale: number; x: number; y: number } {
  switch (motion || "zoom-in-slow") {
    case "zoom-in":
      return {
        scale: lerp(1.03, 1.2, progress),
        x: 0,
        y: lerp(0, -14, progress)
      };
    case "zoom-out":
      return {
        scale: lerp(1.2, 1.03, progress),
        x: 0,
        y: lerp(-12, 0, progress)
      };
    case "pan-left":
      return {
        scale: 1.15,
        x: lerp(30, -30, progress),
        y: 0
      };
    case "pan-right":
      return {
        scale: 1.15,
        x: lerp(-30, 30, progress),
        y: 0
      };
    case "static":
      return { scale: 1, x: 0, y: 0 };
    case "zoom-in-slow":
    default:
      return {
        scale: lerp(1.02, 1.14, progress),
        x: 0,
        y: lerp(0, -10, progress)
      };
  }
}

function drawSinglePolaroidCard(
  ctx: CanvasRenderingContext2D,
  scene: SceneItem,
  pose: { deg: number; dx: number; dy: number },
  depthFromTop: number,
  data: RenderContextData,
  cache: MediaCache,
  sampleTime: number
) {
  const { width, height, profile, storyboard } = data;
  const isPortrait = storyboard.format === "9x16";
  const isTopCard = depthFromTop === 0;

  const localSec = Math.max(0, sampleTime - scene.start);
  const dur = Math.max(0.05, scene.end - scene.start);
  const progress = isTopCard ? clamp(localSec / dur, 0, 1) : 1;
  // Keep top card immediately visible when paused at exact scene start; animate smoothly during playback/export
  const animateEnter = isTopCard && (data.isPlaying || data.isExport);
  const enter = animateEnter ? easeOutCubic(clamp(localSec / 0.34, 0, 1)) : 1;
  const pinEnter = animateEnter ? easeOutCubic(clamp((localSec - 0.1) / 0.2, 0, 1)) : 1;

  // Slow continuous polaroid rotation while active, ending cleanly at pose.deg when stacked underneath
  const isStatic = scene.motion === "static";
  const driftDir = pose.deg >= 0 ? 1 : -1;
  const startDeg = pose.deg - driftDir * 2.6;
  const currentDeg = isStatic ? pose.deg : lerp(startDeg, pose.deg, progress);
  const slowDriftScale = isStatic || !isTopCard ? 1 : lerp(0.99, 1.02, progress);

  // Position polaroid stack cleanly in upper-center so bigger bottom torn paper never collides
  const cardW = isPortrait ? 820 : 820;
  const cardH = isPortrait ? 840 : 550;
  const cx = width / 2 + pose.dx * (isPortrait ? 1 : 1.15);
  const cy = (isPortrait ? height * 0.385 : height * 0.365) + pose.dy * (isPortrait ? 1 : 0.85);

  ctx.save();
  // Top card drops gently down onto the stack like placing & pinning a new Polaroid
  const dropOffsetY = isTopCard ? (1 - enter) * -54 : 0;
  const dropScale = (isTopCard ? lerp(1.06, 1, enter) : 1 - depthFromTop * 0.014) * slowDriftScale;
  ctx.translate(cx, cy + dropOffsetY);
  ctx.rotate((currentDeg * Math.PI) / 180);
  ctx.scale(dropScale, dropScale);
  ctx.globalAlpha = isTopCard ? lerp(0.18, 1, enter) : 1;

  // Polaroid drop shadow + archival cream paper frame + sheen (pre-rendered once to avoid
  // an 89px CPU Gaussian shadowBlur over 820×840 pixels on every frame!)
  const paperCardFill = profile.color.paperCard || "#FAF5E8";
  const frameKey = `${cardW}|${cardH}|${paperCardFill}|${isTopCard ? 1 : 0}`;
  let cachedFrame = polaroidFrameCache.get(frameKey);
  if (!cachedFrame) {
    const padShadow = isTopCard ? 96 : 64;
    const off = makeOffscreenCanvas(cardW + padShadow * 2, cardH + padShadow * 2);
    const octx = off?.getContext("2d");
    if (off && octx) {
      octx.translate(cardW / 2 + padShadow, cardH / 2 + padShadow);
      octx.save();
      octx.shadowColor = isTopCard ? "rgba(0, 0, 0, 0.58)" : "rgba(0, 0, 0, 0.44)";
      octx.shadowBlur = isTopCard ? 44 : 28;
      octx.shadowOffsetX = 0;
      octx.shadowOffsetY = isTopCard ? 22 : 12;
      octx.fillStyle = paperCardFill;
      drawRoundedRect(octx, -cardW / 2, -cardH / 2, cardW, cardH, 6);
      octx.fill();
      octx.restore();

      octx.save();
      drawRoundedRect(octx, -cardW / 2, -cardH / 2, cardW, cardH, 6);
      const frameGrad = octx.createLinearGradient(0, -cardH / 2, 0, cardH / 2);
      frameGrad.addColorStop(0, "rgba(255, 255, 255, 0.28)");
      frameGrad.addColorStop(0.55, "rgba(255, 250, 240, 0)");
      frameGrad.addColorStop(1, "rgba(118, 92, 62, 0.14)");
      octx.fillStyle = frameGrad;
      octx.fill();
      octx.strokeStyle = "rgba(42, 30, 18, 0.18)";
      octx.lineWidth = 2;
      octx.stroke();
      octx.restore();

      cachedFrame = { canvas: off, pad: padShadow };
      setBoundedCache(polaroidFrameCache, frameKey, cachedFrame, 8);
    }
  }
  if (cachedFrame) {
    ctx.drawImage(
      cachedFrame.canvas,
      -cardW / 2 - cachedFrame.pad,
      -cardH / 2 - cachedFrame.pad
    );
  } else {
    ctx.save();
    ctx.shadowColor = isTopCard ? "rgba(0, 0, 0, 0.58)" : "rgba(0, 0, 0, 0.44)";
    ctx.shadowBlur = isTopCard ? 44 : 28;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = isTopCard ? 22 : 12;
    ctx.fillStyle = paperCardFill;
    drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 6);
    ctx.fill();
    ctx.restore();
  }

  // Inner photo/video viewport (classic Polaroid margins: even top/sides, thicker bottom chin)
  const pad = isPortrait ? 28 : 22;
  const topPad = isPortrait ? 34 : 26;
  const bottomChin = isPortrait ? 98 : 68;
  const photoX = -cardW / 2 + pad;
  const photoY = -cardH / 2 + topPad;
  const photoW = cardW - pad * 2;
  const photoH = cardH - topPad - bottomChin;

  ctx.save();
  ctx.beginPath();
  ctx.rect(photoX, photoY, photoW, photoH);
  ctx.clip();

  ctx.fillStyle = "#161311";
  ctx.fillRect(photoX, photoY, photoW, photoH);

  const url = data.resolveVisualUrl(scene.mediaFile);
  const isVid = isVideoFilename(scene.mediaFile);
  const userScale = Number(scene.props?.cropScale) || 1;
  const userX = Number(scene.props?.cropX) || 0;
  const userY = Number(scene.props?.cropY) || 0;
  const kb = computePolaroidMediaMotion(scene.motion || "zoom-in-slow", progress);

  if (url) {
    if (isVid) {
      const frameImg = resolveCachedVideoFrameImg(scene, data, cache, sampleTime, isTopCard);
      if (frameImg) {
        drawCoverSource(
          ctx,
          frameImg,
          frameImg.naturalWidth,
          frameImg.naturalHeight,
          photoX,
          photoY,
          photoW,
          photoH,
          kb.scale * userScale,
          kb.x + userX,
          kb.y + userY
        );
      } else if (isTopCard && scene.mediaFile && data.preparingVideos?.[scene.mediaFile]) {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(245, 197, 24, 0.8)";
        ctx.font = getMonoFont(profile, 700, isPortrait ? 24 : 20);
        ctx.fillText(`DECODING VIDEO: ${scene.mediaFile}...`, 0, photoY + photoH / 2);
      }
    } else {
      const img = cache.getImage(url);
      if (img?.loaded) {
        const d = getImageDrawable(img);
        drawCoverSource(
          ctx,
          d.source,
          d.width,
          d.height,
          photoX,
          photoY,
          photoW,
          photoH,
          kb.scale * userScale,
          kb.x + userX,
          kb.y + userY
        );
      }
    }
  } else if (isTopCard) {
    // Clean empty Polaroid film frame placeholder
    const phGrad = ctx.createLinearGradient(photoX, photoY, photoX, photoY + photoH);
    phGrad.addColorStop(0, "#1c1917");
    phGrad.addColorStop(1, "#110f0d");
    ctx.fillStyle = phGrad;
    ctx.fillRect(photoX, photoY, photoW, photoH);

    ctx.strokeStyle = "rgba(245, 197, 24, 0.22)";
    ctx.setLineDash([12, 8]);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(photoX + 36, photoY + 36, photoW - 72, photoH - 72);
    ctx.setLineDash([]);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(250, 244, 232, 0.45)";
    ctx.font = getMonoFont(profile, 700, isPortrait ? 25 : 21);
    ctx.fillText(`DROP PHOTO OR VIDEO • ${scene.id.toUpperCase()}`, 0, photoY + photoH / 2);
  }

  // Subtle inner recessed photo vignette (cached once per viewport size)
  const vigKey = `${photoW}x${photoH}`;
  let vigCanvas = polaroidVignetteCache.get(vigKey);
  if (!vigCanvas) {
    const off = makeOffscreenCanvas(photoW, photoH);
    const octx = off?.getContext("2d");
    if (off && octx) {
      const innerShade = octx.createRadialGradient(
        photoW / 2,
        photoH / 2,
        Math.min(photoW, photoH) * 0.34,
        photoW / 2,
        photoH / 2,
        Math.max(photoW, photoH) * 0.72
      );
      innerShade.addColorStop(0, "rgba(0, 0, 0, 0)");
      innerShade.addColorStop(1, "rgba(18, 12, 8, 0.24)");
      octx.fillStyle = innerShade;
      octx.fillRect(0, 0, photoW, photoH);
      vigCanvas = off;
      setBoundedCache(polaroidVignetteCache, vigKey, vigCanvas, 6);
    }
  }
  if (vigCanvas) {
    ctx.drawImage(vigCanvas, photoX, photoY);
  }
  ctx.restore();

  // Crisp inner viewport bevel hairline
  ctx.strokeStyle = "rgba(24, 16, 10, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(photoX, photoY, photoW, photoH);

  // Optional Polaroid chin note:
  // Only show explicit props.caption in the chin when an active SRT beat already occupies the bottom torn paper;
  // otherwise props.caption renders on the bottom torn paper itself.
  const hasActiveSrtHere = Boolean(
    storyboard.settings.enableCaptions &&
      storyboard.captions.some(
        (c) =>
          (sampleTime >= c.start && sampleTime < c.end) ||
          (sampleTime >= c.end && sampleTime < c.end + 0.32)
      )
  );
  const explicitPolaroidCaption = String(scene.props?.caption || "").trim();
  const dateBadge = String(scene.props?.dateBadge || "").trim();
  const chinText = hasActiveSrtHere ? explicitPolaroidCaption || dateBadge : dateBadge;

  if (chinText) {
    const chinFontSize = isPortrait ? 30 : 24;
    ctx.save();
    ctx.direction = isRtlText(chinText) ? "rtl" : "ltr";
    ctx.textAlign = "center";
    ctx.fillStyle = profile.color.inkOnLightSecondary || "#49443E";
    ctx.font = getDisplayFont(profile, 700, chinFontSize);
    fillTextCenteredY(
      ctx,
      chinText.slice(0, 52),
      0,
      cardH / 2 - bottomChin / 2 + 2,
      chinFontSize,
      cardW - pad * 2.5
    );
    ctx.restore();
  }

  // Subtle depth shading over older stacked cards so the newest top Polaroid stands out clearly
  if (depthFromTop > 0) {
    ctx.save();
    drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 6);
    ctx.fillStyle = `rgba(14, 10, 8, ${(Math.min(0.32, depthFromTop * 0.13)).toFixed(2)})`;
    ctx.fill();
    ctx.restore();
  }

  // 3D Red Pushpin at top-center pinning the Polaroid to the board
  const pinY = -cardH / 2 + (isPortrait ? 18 : 14);
  const pinRadius = isPortrait ? 23 : 19;
  if (pinEnter > 0.02) {
    ctx.save();
    ctx.globalAlpha *= pinEnter;
    const pinScale = lerp(1.25, 1, pinEnter);
    ctx.translate(0, pinY);
    ctx.scale(pinScale, pinScale);
    drawRedPushpin(ctx, 0, 0, pinRadius, "#CC1F28");
    ctx.restore();
  }

  ctx.restore();
}

function drawPinnedPhotoScene(
  ctx: CanvasRenderingContext2D,
  _scene: SceneItem,
  sceneIndex: number,
  data: RenderContextData,
  cache: MediaCache,
  timeSec: number
) {
  const { width, height, profile, storyboard } = data;
  // Stack up to 3 consecutive Evidence Polaroids on top of each other with distinct slight rotations
  const stackDepth = clamp(profile.framing?.stackDepth ?? profile.board?.stackDepth ?? 3, 1, 5);
  const stack = getPinnedPhotoStack(storyboard.scenes, sceneIndex, stackDepth);

  if (stack.length <= 1) {
    drawEvidenceBoardBackdrop(ctx, data, cache, false);
    if (stack.length === 1) {
      drawSinglePolaroidCard(ctx, stack[0].scene, stack[0].pose, 0, data, cache, timeSec);
    }
    return;
  }

  // All lower Polaroids (depthFromTop > 0) are completely static for the entire duration of the top scene.
  // Composite backdrop + all lower Polaroids ONCE into an offscreen canvas so every frame only draws
  // a single blit + the animated top Polaroid!
  const lower = stack.slice(0, stack.length - 1);
  const canCacheLower = lower.every((e) => !isVideoFilename(e.scene.mediaFile));

  if (canCacheLower) {
    const bgKey = getEvidenceBoardBackdropKey(data, cache, false);
    const lowerSig = lower
      .map((e, i) => {
        const s = e.scene;
        const depth = stack.length - 1 - i;
        const url = data.resolveVisualUrl(s.mediaFile);
        const loaded = url ? (cache.getImage(url)?.loaded ? 1 : 0) : 1;
        return `${s.id}:${s.mediaFile || ""}:${loaded}:${depth}:${s.motion || ""}:${Number(s.props?.cropX) || 0},${Number(s.props?.cropY) || 0},${Number(s.props?.cropScale) || 1}:${String(s.props?.dateBadge || "")}:${String(s.props?.caption || "")}:${e.pose.deg.toFixed(2)},${e.pose.dx},${e.pose.dy}`;
      })
      .join("|");
    const fullKey = `${bgKey}||${storyboard.format}||${profile.color.paperCard || ""}||${lowerSig}`;

    if (fullKey !== pinnedStackBaseKey || !pinnedStackBaseCanvas) {
      const off =
        pinnedStackBaseCanvas &&
        pinnedStackBaseCanvas.width === width &&
        pinnedStackBaseCanvas.height === height
          ? pinnedStackBaseCanvas
          : makeOffscreenCanvas(width, height);
      const octx = off?.getContext("2d");
      if (off && octx) {
        octx.clearRect(0, 0, width, height);
        drawEvidenceBoardBackdrop(octx, data, cache, false);
        for (let i = 0; i < lower.length; i++) {
          const entry = lower[i];
          const depthFromTop = stack.length - 1 - i;
          const sampleT = Math.max(entry.scene.start, entry.scene.end - 0.001);
          drawSinglePolaroidCard(octx, entry.scene, entry.pose, depthFromTop, data, cache, sampleT);
        }
        pinnedStackBaseCanvas = off;
        pinnedStackBaseKey = fullKey;
      }
    }

    if (pinnedStackBaseCanvas && pinnedStackBaseKey === fullKey) {
      ctx.drawImage(pinnedStackBaseCanvas, 0, 0);
      const top = stack[stack.length - 1];
      drawSinglePolaroidCard(ctx, top.scene, top.pose, 0, data, cache, timeSec);
      return;
    }
  }

  drawEvidenceBoardBackdrop(ctx, data, cache, false);
  for (let i = 0; i < stack.length; i++) {
    const entry = stack[i];
    const depthFromTop = stack.length - 1 - i;
    const sampleT =
      depthFromTop === 0
        ? timeSec
        : Math.max(entry.scene.start, entry.scene.end - 0.001);
    drawSinglePolaroidCard(ctx, entry.scene, entry.pose, depthFromTop, data, cache, sampleT);
  }
}

function drawDocumentHighlightScene(
  ctx: CanvasRenderingContext2D,
  scene: SceneItem,
  data: RenderContextData,
  cache: MediaCache,
  timeSec: number
) {
  const { width, height, profile, storyboard } = data;
  const isPortrait = storyboard.format === "9x16";
  drawEvidenceBoardBackdrop(ctx, data, cache, false);

  const localSec = Math.max(0, timeSec - scene.start);
  const enter = easeOutCubic(clamp(localSec / 0.3, 0, 1));
  const cardW = isPortrait ? 900 : 1220;
  const cardH = isPortrait ? 1020 : 680;
  const cx = width / 2;
  const cy = height * 0.5;

  ctx.save();
  ctx.translate(cx, cy + (1 - enter) * 40);
  ctx.globalAlpha = enter;

  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 36;
  ctx.fillStyle = profile.color.paperCard || "#FAF5E8";
  drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 12);
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Subtle horizontal lined paper
  ctx.strokeStyle = "rgba(30, 18, 13, 0.08)";
  ctx.lineWidth = 2;
  for (let y = -cardH / 2 + 120; y < cardH / 2 - 40; y += 68) {
    ctx.beginPath();
    ctx.moveTo(-cardW / 2 + 48, y);
    ctx.lineTo(cardW / 2 - 48, y);
    ctx.stroke();
  }

  // Excerpt text with animated golden highlight bar (RTL sweeps right->left for Arabic, LTR sweeps left->right)
  const excerpt = String(scene.props?.excerpt || scene.cueText || scene.label || "");
  const docRtl = isRtlText(excerpt, isEpisodeRtl(storyboard));
  const docFontSize = isPortrait ? 52 : 44;
  ctx.direction = docRtl ? "rtl" : "ltr";
  ctx.textAlign = docRtl ? "right" : "left";
  ctx.font = getDisplayFont(profile, 700, docFontSize);
  const docBaseOff = getAlphabeticBaselineOffset(ctx, docFontSize);
  const lines = wrapTextLines(ctx, excerpt, cardW - 140);
  const startY = -((lines.length - 1) * 76) / 2;

  const sweep = easeOutCubic(clamp((localSec - 0.25) / 0.9, 0, 1));
  const anchorX = docRtl ? cardW / 2 - 70 : -cardW / 2 + 70;
  lines.forEach((ln, idx) => {
    const ly = startY + idx * 76;
    if (idx === Math.floor(lines.length / 2)) {
      const tw = ctx.measureText(ln).width;
      const hw = tw * sweep;
      ctx.fillStyle = "rgba(245, 197, 24, 0.55)";
      const hx = docRtl ? anchorX - hw : anchorX - 6;
      ctx.fillRect(hx, ly - 32, hw + 12, 62);
    }
    ctx.fillStyle = profile.color.inkOnLight || "#1E120D";
    fillTextOnBaseline(ctx, ln, anchorX, ly + docBaseOff);
  });

  if (scene.props?.source) {
    ctx.font = getBodyFont(profile, 600, 28);
    ctx.fillStyle = profile.color.inkOnLightMuted || "#76726A";
    ctx.textAlign = docRtl ? "left" : "right";
    fillTextCenteredY(ctx, String(scene.props.source), docRtl ? -cardW / 2 + 64 : cardW / 2 - 64, cardH / 2 - 52, 28);
  }
  ctx.restore();
}

function drawEditorialCardScene(
  ctx: CanvasRenderingContext2D,
  scene: SceneItem,
  data: RenderContextData,
  cache: MediaCache,
  timeSec: number
) {
  const { width, height, profile, storyboard } = data;
  const isPortrait = storyboard.format === "9x16";
  const isLight = scene.surface === "paper";
  const localSec = Math.max(0, timeSec - scene.start);
  const enter = easeOutCubic(clamp(localSec / 0.32, 0, 1));

  if (profile.layout === "evidence-board" && (scene.type === "board-intro" || scene.type === "dossier-card")) {
    drawEvidenceBoardBackdrop(ctx, data, cache, false);
  } else {
    ctx.fillStyle = isLight ? profile.color.paper : profile.color.carbon;
    ctx.fillRect(0, 0, width, height);
  }

  const fg = isLight ? profile.color.inkOnLight : profile.color.inkOnDark;
  const muted = isLight ? profile.color.inkOnLightSecondary : profile.color.inkOnDarkSecondary;
  const accent = profile.color.accentPrimary || "#F5C518";

  ctx.save();
  ctx.globalAlpha = enter;
  ctx.translate(0, (1 - enter) * 28);
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  if (scene.type === "stat-callout") {
    const statLabelSize = isPortrait ? 58 : 48;
    ctx.fillStyle = accent;
    ctx.font = getMonoFont(profile, 700, isPortrait ? 180 : 160);
    ctx.textBaseline = "middle";
    ctx.fillText(String(scene.props?.statValue || "85%"), width / 2, height * 0.44);
    ctx.fillStyle = fg;
    ctx.font = getBodyFont(profile, 700, statLabelSize);
    const lines = wrapTextLines(ctx, String(scene.props?.statLabel || scene.label || ""), width - 180);
    lines.forEach((ln, i) => fillTextCenteredY(ctx, ln, width / 2, height * 0.56 + i * 74, statLabelSize));
  } else if (scene.type === "quote-card") {
    const quoteSize = isPortrait ? 60 : 50;
    ctx.fillStyle = accent;
    ctx.font = getDisplayFont(profile, 700, 140);
    ctx.textBaseline = "middle";
    ctx.fillText("“", width / 2, height * 0.34);
    ctx.fillStyle = fg;
    ctx.font = getDisplayFont(profile, 700, quoteSize);
    const lines = wrapTextLines(ctx, String(scene.props?.quote || scene.cueText || scene.label || ""), width - 180);
    lines.forEach((ln, i) => fillTextCenteredY(ctx, ln, width / 2, height * 0.46 + i * 82, quoteSize));
    if (scene.props?.author) {
      ctx.fillStyle = accent;
      ctx.font = getBodyFont(profile, 600, 34);
      fillTextCenteredY(ctx, `— ${scene.props.author}`, width / 2, height * 0.46 + lines.length * 82 + 40, 34);
    }
  } else {
    // hook-title, board-intro, dossier-card, comparison-split, outro-cta
    const kicker = String(scene.props?.kicker || storyboard.meta?.seriesTitle || "");
    const title = String(scene.props?.title || scene.label || scene.cueText || storyboard.slug);
    const subtitle = String(scene.props?.subtitle || scene.props?.ctaText || "");

    if (kicker) {
      const kickerSize = isPortrait ? 38 : 30;
      ctx.fillStyle = accent;
      ctx.font = getBodyFont(profile, 700, kickerSize);
      fillTextCenteredY(ctx, kicker, width / 2, height * 0.36, kickerSize);
    }

    const titleSize = isPortrait ? 78 : 66;
    ctx.fillStyle = fg;
    ctx.font = getDisplayFont(profile, 700, titleSize);
    const lines = wrapTextLines(ctx, title, width - 180).slice(0, 4);
    const baseY = height * 0.47 - ((lines.length - 1) * 96) / 2;
    lines.forEach((ln, i) => fillTextCenteredY(ctx, ln, width / 2, baseY + i * 96, titleSize));

    if (subtitle) {
      const subSize = isPortrait ? 40 : 32;
      ctx.fillStyle = muted;
      ctx.font = getBodyFont(profile, 600, subSize);
      fillTextCenteredY(ctx, subtitle, width / 2, baseY + lines.length * 96 + 44, subSize);
    }
  }

  ctx.restore();
}

function resolveTimedBeatWords(beat: CaptionBeat, rawText: string) {
  const tokens = rawText.trim().split(/\s+/).filter(Boolean);
  const existing = beat.words;
  if (
    existing &&
    existing.length === tokens.length &&
    existing.length > 0 &&
    Number.isFinite(existing[0].start) &&
    Number.isFinite(existing[existing.length - 1].end) &&
    existing[existing.length - 1].end > existing[0].start
  ) {
    return existing.map((w, i) => ({ ...w, word: tokens[i] }));
  }
  return buildTimedWords(rawText, beat.start, beat.end);
}

/**
 * Rolling vertical caption queue (Prev fading above · Main highlighted center · Next fading below).
 * Works across all caption styles, RTL/LTR, and respects Word Highlight Window settings.
 */
function drawLyricsQueueCaptions(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  timeSec: number,
  isPortrait: boolean,
  forcedTornPaper: boolean,
  isPinnedPhoto: boolean,
  baseFontSize: number
) {
  const { storyboard, profile, width, height } = data;
  const baseCap = profile.captions;
  const captions = storyboard.captions;
  if (!captions.length) return;

  const activeIdx = captions.findIndex((c) => timeSec >= c.start && timeSec < c.end);
  const animateBeat = data.isPlaying || data.isExport;

  // Handle brief gaps or intro lead-in without flashing blank
  let gapPrevIdx = -1;
  let gapNextIdx = -1;
  let gapFade = 1;
  if (activeIdx === -1) {
    if (timeSec < captions[0].start) {
      const leadIn = captions[0].start - timeSec;
      if (leadIn > 1.2) return;
      gapNextIdx = 0;
      gapFade = easeOutCubic(clamp(1 - leadIn / 1.2, 0, 1));
    } else {
      for (let i = 0; i < captions.length - 1; i++) {
        if (timeSec >= captions[i].end && timeSec < captions[i + 1].start) {
          const gapDur = captions[i + 1].start - captions[i].end;
          if (gapDur > 2.5) return;
          gapPrevIdx = i;
          gapNextIdx = i + 1;
          const intoGap = timeSec - captions[i].end;
          const beforeNext = captions[i + 1].start - timeSec;
          gapFade =
            gapDur > 1.5
              ? clamp(Math.min(1, Math.max(0.45, 1 - intoGap * 0.25 + (beforeNext < 0.6 ? 0.4 : 0))), 0.35, 1)
              : 1;
          break;
        }
      }
      if (gapPrevIdx === -1 && gapNextIdx === -1) return;
    }
  }

  const refBeat =
    activeIdx >= 0 ? captions[activeIdx] : captions[gapNextIdx >= 0 ? gapNextIdx : gapPrevIdx];
  const cap: ResolvedCaptionStyle = mergeCaptionStyle(baseCap, refBeat);
  const profileStyle = baseCap.style || "cinematic-center";
  const style = isPinnedPhoto ? "torn-paper" : (refBeat?.style ?? profileStyle);
  const isPaper = style === "torn-paper";

  const fontSize = refBeat?.fontSizeOverride || baseFontSize;
  const offsetX = refBeat?.offsetX || 0;
  const offsetY = refBeat?.offsetY || 0;
  const capWeight = clamp(cap.fontWeight ?? 700, 300, 900);

  const defaultQueueZone = isPortrait
    ? isPaper
      ? { top: 1320, left: 44, width: 992, height: 430 }
      : { top: 620, left: 72, width: 936, height: 680 }
    : isPaper
      ? { top: height - 310, left: 160, width: width - 320, height: 260 }
      : { top: 320, left: 180, width: width - 360, height: 440 };
  const zone = (isPortrait ? cap.zone9x16 : cap.zone16x9) || defaultQueueZone;

  const cx = zone.left + zone.width / 2 + offsetX;
  const cy = zone.top + zone.height / 2 + offsetY;
  const maxW = Math.max(240, zone.width - (isPaper ? 116 : 64));
  const defaultLineH = style === "cinematic-center" ? 1.4 : 1.32;
  const lineH = fontSize * clamp(cap.lineHeight ?? defaultLineH, 0.95, 1.9);

  const pillRadius = clamp(cap.pillRadius ?? 12, 0, 48);
  const pillPadX = clamp(cap.pillPaddingX ?? 34, 8, 96);
  const pillPadY = clamp(cap.pillPaddingY ?? 16, 6, 64);
  const shadowBlur = clamp(
    cap.shadowBlur ?? (style === "cinematic-center" ? 22 : style === "minimal-shadow" ? 16 : 10),
    0,
    60
  );
  const shadowOpacity = clamp(cap.shadowOpacity ?? 0.82, 0, 1);

  const profileWordHighlightOn = isWordHighlightEnabled({
    style,
    wordHighlightEnabled: cap.wordHighlightEnabled
  });
  const highlightOn = refBeat?.highlightEnabled !== false && profileWordHighlightOn;
  const hlOpacity = clamp(cap.highlightOpacity ?? 1, 0, 1);
  const hlRadius = clamp(cap.highlightRadius ?? 10, 0, 28);
  const effectiveHlMode = cap.highlightMode ?? (highlightOn ? "pill" : "color");
  const explicitStrokeW =
    typeof cap.strokeWidth === "number"
      ? cap.strokeWidth
      : style === "bold-stroke"
        ? Math.max(4, Math.round(fontSize * 0.09))
        : 0;

  const episodeRtl = isEpisodeRtl(storyboard);
  const rtl = isRtlText(refBeat.text, episodeRtl);

  const pillBgStr = (cap.pillBg || "").trim().toLowerCase();
  const hasDarkPillBg =
    pillBgStr.startsWith("rgba(20") ||
    pillBgStr.startsWith("rgba(1") ||
    pillBgStr.startsWith("rgba(0") ||
    pillBgStr.startsWith("#0") ||
    pillBgStr.startsWith("#1") ||
    pillBgStr.startsWith("#2");
  const usePaperPalette = isPaper && (forcedTornPaper || (isPinnedPhoto && hasDarkPillBg));

  const mainInk = isPaper
    ? usePaperPalette
      ? "#111111"
      : cap.pillText || profile.color.inkOnLight || "#111111"
    : cap.pillText || "#FAF4E8";
  const upcomingInk = isPaper
    ? usePaperPalette
      ? "#837C71"
      : cap.upcomingText || "#837C71"
    : cap.upcomingText || "rgba(250, 244, 232, 0.56)";
  const hlBg = cap.highlightBg || profile.color.accentPrimary || "#F6C927";
  const hlInk =
    cap.highlightText && cap.highlightText.toLowerCase() !== hlBg.toLowerCase()
      ? cap.highlightText
      : parseHexLuminance(hlBg) > 0.55
        ? "#111111"
        : "#FAF4E8";

  ctx.save();
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.font = getBodyFont(profile, capWeight, fontSize, cap.fontFamily);
  if (typeof cap.letterSpacing === "number" && cap.letterSpacing !== 0 && "letterSpacing" in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${cap.letterSpacing}px`;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const wordGap = Math.max(ctx.measureText(" ").width, Math.round(fontSize * 0.3));
  const wordPadX = Math.round(fontSize * 0.22);
  const wordPillH = Math.round(fontSize * 1.24);
  const lineBaseOff = getAlphabeticBaselineOffset(ctx, fontSize);

  type QWord = { word: string; start: number; end: number; globalIdx: number; textW: number };
  const layoutBeat = (beat: CaptionBeat | undefined) => {
    if (!beat) return null;
    const raw = cap.uppercase ? beat.text.toUpperCase() : beat.text;
    const words = resolveTimedBeatWords(beat, raw);
    const wordLines: QWord[][] = [];
    let curLine: QWord[] = [];
    let curW = 0;
    words.forEach((w, idx) => {
      const textW = ctx.measureText(w.word).width;
      const item: QWord = { ...w, globalIdx: idx, textW };
      const needed = (curLine.length > 0 ? wordGap : 0) + textW;
      if (curLine.length > 0 && curW + needed > maxW) {
        wordLines.push(curLine);
        curLine = [item];
        curW = textW;
      } else {
        curLine.push(item);
        curW += needed;
      }
    });
    if (curLine.length) wordLines.push(curLine);
    const widest = Math.max(
      120,
      ...wordLines.map((wl) => wl.reduce((s, w) => s + w.textW, 0) + wordGap * Math.max(0, wl.length - 1))
    );
    const blockH = Math.max(lineH, wordLines.length * lineH);
    return { beat, raw, words, wordLines, widest, blockH };
  };

  const prev2Layout = activeIdx >= 2 ? layoutBeat(captions[activeIdx - 2]) : null;
  const prevLayout =
    activeIdx >= 1
      ? layoutBeat(captions[activeIdx - 1])
      : gapPrevIdx >= 0
        ? layoutBeat(captions[gapPrevIdx])
        : null;
  const mainLayout = activeIdx >= 0 ? layoutBeat(captions[activeIdx]) : null;
  const nextLayout =
    activeIdx >= 0 && activeIdx + 1 < captions.length
      ? layoutBeat(captions[activeIdx + 1])
      : gapNextIdx >= 0
        ? layoutBeat(captions[gapNextIdx])
        : null;

  const boxExtraY = style === "editorial-pill" || style === "karaoke-box" ? pillPadY : 0;
  const slotGap = Math.round(fontSize * 0.52) + boxExtraY;
  const mainH = mainLayout?.blockH ?? lineH;
  const prevH = (prevLayout?.blockH ?? lineH) * 0.8;
  const nextH = (nextLayout?.blockH ?? lineH) * 0.82;
  const prev2H = (prev2Layout?.blockH ?? lineH) * 0.72;

  const prevTargetY = -(mainH / 2 + slotGap + prevH / 2);
  const nextTargetY = mainH / 2 + slotGap + nextH / 2;
  const prev2TargetY = prevTargetY - (prevH / 2 + slotGap * 0.8 + prev2H / 2);
  const nextEnterY = nextTargetY + nextH + slotGap * 0.8;

  if (isPaper) {
    const paperBg = usePaperPalette
      ? profile.color.paperCard || "#F4EEDC"
      : cap.pillBg || profile.color.paperCard || "#F4EEDC";
    const totalH =
      mainH +
      (prevLayout ? prevH + slotGap : 0) +
      (nextLayout ? nextH + slotGap : 0);
    const padY = isPortrait ? 58 : 42;
    const stripW = zone.width;
    const stripH = Math.max(isPortrait ? 310 : 210, totalH + padY * 2);
    const paperSeed = isPinnedPhoto
      ? 4.25
      : (refBeat.id || "paper").split("").reduce((a, ch) => a + ch.charCodeAt(0), 0) * 0.17 + 1.5;
    ctx.save();
    ctx.translate(cx, cy);
    drawTornRectangularPaper(ctx, stripW, stripH, paperBg, paperSeed);
    ctx.restore();
  }

  const drawSlot = (
    layout: NonNullable<ReturnType<typeof layoutBeat>>,
    relY: number,
    scale: number,
    alpha: number,
    isMain: boolean
  ) => {
    if (alpha <= 0.01) return;
    const slotCy = cy + relY;
    const slotRtl = isRtlText(layout.beat.text, episodeRtl);

    ctx.save();
    ctx.globalAlpha *= clamp(alpha, 0, 1);
    ctx.direction = slotRtl ? "rtl" : "ltr";
    ctx.translate(cx, slotCy);
    ctx.scale(scale, scale);

    if (isMain && (style === "karaoke-box" || style === "editorial-pill")) {
      const boxW = Math.min(zone.width, layout.widest + pillPadX * 2);
      const boxH = layout.wordLines.length * lineH + pillPadY * 2;
      ctx.save();
      ctx.fillStyle =
        cap.pillBg && cap.pillBg !== "transparent"
          ? cap.pillBg
          : style === "karaoke-box"
            ? "rgba(12, 13, 18, 0.84)"
            : "rgba(20, 20, 19, 0.88)";
      ctx.shadowColor = `rgba(0, 0, 0, ${(shadowOpacity * 0.6).toFixed(2)})`;
      ctx.shadowBlur = Math.max(16, shadowBlur);
      drawRoundedRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, pillRadius);
      ctx.fill();
      if (style === "editorial-pill") {
        ctx.shadowColor = "transparent";
        ctx.fillStyle = hlBg;
        const barX = slotRtl ? boxW / 2 - 7 : -boxW / 2;
        ctx.fillRect(barX, -boxH / 2 + 4, 7, boxH - 8);
      }
      ctx.restore();
    }

    let activeWordIdx = -1;
    if (isMain && layout.words.length > 0 && timeSec >= layout.beat.start - 0.001) {
      activeWordIdx = 0;
      for (let i = 0; i < layout.words.length; i++) {
        if (timeSec >= layout.words[i].start) activeWordIdx = i;
        else break;
      }
    }

    const manualHl =
      isMain && layout.beat.highlightEnabled !== false
        ? (cap.uppercase ? (layout.beat.highlight || "").toUpperCase() : layout.beat.highlight || "").trim()
        : "";
    const dimUpcoming = isMain && highlightOn && (isPaper || style === "karaoke-box");
    const startY = -((layout.wordLines.length - 1) * lineH) / 2;

    layout.wordLines.forEach((wl, li) => {
      const totalW = wl.reduce((s, w) => s + w.textW, 0) + wordGap * Math.max(0, wl.length - 1);
      let curX = slotRtl ? totalW / 2 : -totalW / 2;
      const ly = startY + li * lineH;
      const baselineY = ly + lineBaseOff;

      wl.forEach((w) => {
        const wCenterX = slotRtl ? curX - w.textW / 2 : curX + w.textW / 2;
        const isCurrent = isMain && highlightOn && w.globalIdx === activeWordIdx;
        const isManual = Boolean(manualHl && w.word.includes(manualHl));
        const isHl = isCurrent || isManual;
        const isSpoken = isMain && highlightOn && activeWordIdx >= 0 && w.globalIdx < activeWordIdx;

        if (isHl && effectiveHlMode === "pill" && hlOpacity > 0.005) {
          const wordAge = isCurrent ? Math.max(0, timeSec - w.start) : 1;
          const popP = animateBeat && isCurrent ? easeOutCubic(clamp(wordAge / 0.065, 0, 1)) : 1;
          const popScale = lerp(0.94, 1, popP);
          const pillW = w.textW + wordPadX * 2;
          ctx.save();
          ctx.globalAlpha *= hlOpacity;
          ctx.translate(wCenterX, ly);
          ctx.scale(popScale, popScale);
          ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
          ctx.shadowBlur = 10;
          ctx.shadowOffsetY = 2;
          ctx.fillStyle = hlBg;
          drawRoundedRect(ctx, -pillW / 2, -wordPillH / 2, pillW, wordPillH, hlRadius);
          ctx.fill();
          ctx.restore();
        } else if (isHl && effectiveHlMode === "underline" && hlOpacity > 0.005) {
          ctx.save();
          ctx.globalAlpha *= hlOpacity;
          ctx.shadowColor = "transparent";
          ctx.fillStyle = hlBg;
          const barH = Math.max(4, Math.round(fontSize * 0.1));
          drawRoundedRect(ctx, wCenterX - w.textW / 2, ly + fontSize * 0.44, w.textW, barH, barH / 2);
          ctx.fill();
          ctx.restore();
        }

        const useShadow = !isPaper && !(isHl && effectiveHlMode === "pill") && shadowOpacity > 0.01;
        ctx.shadowColor = useShadow ? `rgba(0, 0, 0, ${shadowOpacity.toFixed(2)})` : "transparent";
        ctx.shadowBlur = useShadow ? (isMain ? shadowBlur : Math.min(12, shadowBlur)) : 0;
        ctx.shadowOffsetY = useShadow ? (style === "minimal-shadow" ? 4 : 3) : 0;
        ctx.textAlign = "center";

        if (!isPaper && explicitStrokeW > 0 && !(isHl && effectiveHlMode === "pill")) {
          ctx.lineJoin = "round";
          ctx.lineWidth = (isMain ? explicitStrokeW : explicitStrokeW * 0.85) * 2;
          ctx.strokeStyle = cap.strokeColor || "#141413";
          strokeTextOnBaseline(ctx, w.word, wCenterX, baselineY);
        }

        ctx.fillStyle = isHl
          ? effectiveHlMode === "pill"
            ? hlInk
            : cap.highlightText || hlBg
          : dimUpcoming
            ? isSpoken
              ? mainInk
              : upcomingInk
            : mainInk;
        fillTextOnBaseline(ctx, w.word, wCenterX, baselineY);
        curX += slotRtl ? -(w.textW + wordGap) : w.textW + wordGap;
      });
    });

    ctx.restore();
  };

  if (activeIdx >= 0 && mainLayout) {
    const localSec = Math.max(0, timeSec - mainLayout.beat.start);
    const queueP = animateBeat ? easeOutCubic(clamp(localSec / 0.28, 0, 1)) : 1;

    if (prev2Layout && queueP < 0.999) {
      drawSlot(
        prev2Layout,
        lerp(prevTargetY, prev2TargetY, queueP),
        lerp(0.8, 0.7, queueP),
        0.34 * (1 - queueP),
        false
      );
    }
    if (prevLayout) {
      drawSlot(
        prevLayout,
        lerp(0, prevTargetY, queueP),
        lerp(1.0, 0.8, queueP),
        lerp(0.95, 0.34, queueP),
        false
      );
    }
    if (nextLayout) {
      drawSlot(
        nextLayout,
        lerp(nextEnterY, nextTargetY, queueP),
        lerp(0.72, 0.82, queueP),
        lerp(0, 0.38, queueP),
        false
      );
    }
    drawSlot(
      mainLayout,
      lerp(nextTargetY, 0, queueP),
      lerp(0.84, 1.0, queueP),
      lerp(0.45, 1.0, queueP),
      true
    );
  } else {
    // Gap or lead-in state: hold prev and/or next faded cleanly without flashing
    if (prevLayout) {
      drawSlot(prevLayout, prevTargetY, 0.8, 0.32 * gapFade, false);
    }
    if (nextLayout) {
      drawSlot(nextLayout, nextTargetY, 0.82, 0.38 * gapFade, false);
    }
  }

  if (
    activeIdx >= 0 &&
    data.showSelectionGuides &&
    !data.isExport &&
    data.selectedCaptionId === captions[activeIdx].id
  ) {
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#f5c518";
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]);
    ctx.strokeRect(zone.left + offsetX, zone.top + offsetY, zone.width, zone.height);
    ctx.setLineDash([]);
  }

  ctx.restore();
}

function drawCaptionsLayer(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  timeSec: number,
  hidden: boolean,
  activeScene?: SceneItem | null
) {
  const { width, height, profile, storyboard } = data;
  const baseCap = profile.captions;
  const isPortrait = storyboard.format === "9x16";

  if (hidden) return;

  const isPinnedPhoto = activeScene?.type === "pinned-photo";
  const profileStyle = baseCap.style || "cinematic-center";
  const forcedTornPaper = isPinnedPhoto && profileStyle !== "torn-paper";
  // Style hint used while locating the active beat (the beat itself may override it below)
  const styleHint = isPinnedPhoto ? "torn-paper" : profileStyle;

  const rawBaseFontSize = isPortrait ? baseCap.fontSize9x16 || 60 : baseCap.fontSize16x9 || 42;
  const baseFontSize = forcedTornPaper
    ? Math.min(rawBaseFontSize, isPortrait ? 60 : 44)
    : rawBaseFontSize;

  const captionsEnabled = Boolean(storyboard.settings.enableCaptions && storyboard.captions.length > 0);
  const active = captionsEnabled
    ? storyboard.captions.find((c) => timeSec >= c.start && timeSec < c.end)
    : undefined;
  let nearSrtBeat: CaptionBeat | undefined = active;
  if (!nearSrtBeat && captionsEnabled && styleHint === "torn-paper") {
    for (let i = storyboard.captions.length - 1; i >= 0; i--) {
      const c = storyboard.captions[i];
      if (timeSec >= c.end && timeSec < c.end + 0.16) {
        nearSrtBeat = c;
        break;
      }
    }
  }

  // On Evidence Polaroid scenes:
  // - If there is no active SRT beat at timeSec, always allow an explicit user-typed Polaroid Caption
  //   (props.caption) so newly added Polaroids with a manual caption work even if SRT exists elsewhere.
  // - Only fall back to cueText / custom label when the episode does NOT have SRT captions enabled,
  //   so scene-level notes never flash during pauses between SRT beats.
  let fallbackPolaroidBeat: CaptionBeat | undefined;
  if (!nearSrtBeat && isPinnedPhoto && activeScene) {
    const explicitCap = String(activeScene.props?.caption || "").trim();
    const rawCue = !captionsEnabled ? String(activeScene.cueText || "").trim() : "";
    const safeCue = isIgnoredSceneLabel(rawCue) ? "" : rawCue;
    const rawLabel = !captionsEnabled ? String(activeScene.label || "").trim() : "";
    const safeLabel = isIgnoredSceneLabel(rawLabel) ? "" : rawLabel;
    const text = explicitCap || safeCue || safeLabel;
    if (text) {
      fallbackPolaroidBeat = {
        id: `polaroid-cap-${activeScene.id}`,
        start: activeScene.start,
        end: activeScene.end,
        text
      };
    }
  }

  const nearBeat = nearSrtBeat || fallbackPolaroidBeat;
  const resolvedAnimHint = nearBeat?.animation ?? baseCap.animation ?? "fade-slide";
  if (
    resolvedAnimHint === "lyrics-queue" &&
    captionsEnabled &&
    (!fallbackPolaroidBeat || nearSrtBeat)
  ) {
    drawLyricsQueueCaptions(
      ctx,
      data,
      timeSec,
      isPortrait,
      forcedTornPaper,
      isPinnedPhoto,
      baseFontSize
    );
    return;
  }

  // On Evidence Polaroid scenes, keep the torn rectangular paper permanently visible at the bottom
  // even during gaps between caption beats or before captions are entered.
  if (!nearBeat && !isPinnedPhoto) return;

  // Profile caption style + this beat's overrides (font, colors, spacing, highlight, ...)
  const cap: ResolvedCaptionStyle = mergeCaptionStyle(baseCap, nearBeat);
  const style = isPinnedPhoto ? "torn-paper" : (nearBeat?.style ?? profileStyle);
  const animMode = cap.animation ?? "fade-slide";
  const profileWordHighlightOn = isWordHighlightEnabled({
    style,
    wordHighlightEnabled: cap.wordHighlightEnabled
  });
  const highlightOn = nearBeat?.highlightEnabled ?? profileWordHighlightOn;
  const hlOpacity = clamp(cap.highlightOpacity ?? 1, 0, 1);
  const hlRadius = clamp(cap.highlightRadius ?? 10, 0, 28);

  const isFallbackStaticBeat = Boolean(fallbackPolaroidBeat && !nearSrtBeat);
  const fontSize = nearBeat?.fontSizeOverride || baseFontSize;
  const offsetX = nearBeat?.offsetX || 0;
  const offsetY = nearBeat?.offsetY || 0;

  const localSec = nearBeat ? Math.max(0, timeSec - nearBeat.start) : 1;
  const remSec = nearBeat ? nearBeat.end - timeSec : 1;
  const animateBeat = data.isPlaying || data.isExport;
  const enterP = nearBeat && animateBeat ? easeOutCubic(clamp(localSec / 0.14, 0, 1)) : 1;
  const exitP =
    active && animateBeat && style !== "torn-paper" && animMode !== "none"
      ? clamp(remSec / 0.1, 0, 1)
      : 1;
  const blurEnterP = nearBeat && animateBeat ? easeOutCubic(clamp(localSec / 0.24, 0, 1)) : 1;
  const blurExitP = active && animateBeat ? clamp(remSec / 0.14, 0, 1) : 1;
  const animBlurPx =
    animMode === "blur-reveal" && animateBeat
      ? (1 - blurEnterP) * 12 + (1 - blurExitP) * 6
      : 0;
  const textAlpha =
    animMode === "none"
      ? 1
      : animMode === "blur-reveal"
        ? animateBeat
          ? Math.min(blurEnterP, blurExitP)
          : 1
        : animMode === "typewriter"
          ? animateBeat
            ? exitP
            : 1
          : style === "torn-paper"
            ? lerp(0.45, 1, enterP)
            : Math.min(animateBeat ? lerp(0.15, 1, enterP) : 1, exitP);

  const isTypewriter = animMode === "typewriter";
  const isSlideUpMask = animMode === "slide-up-mask";
  const maskRevealP = isSlideUpMask && animateBeat ? easeOutCubic(clamp(localSec / 0.22, 0, 1)) : 1;
  const showTypewriterWords = (wordStart: number): { visible: boolean; alpha: number; dy: number } => {
    if (!isTypewriter) return { visible: true, alpha: 1, dy: 0 };
    // When paused right at beat start (e.g. clicking a beat in SRT tab), show the full beat cleanly
    if (!animateBeat && nearBeat && timeSec <= nearBeat.start + 0.02) {
      return { visible: true, alpha: 1, dy: 0 };
    }
    if (timeSec < wordStart - 0.005) return { visible: false, alpha: 0, dy: 0 };
    const p = animateBeat ? easeOutCubic(clamp((timeSec - wordStart) / 0.09, 0, 1)) : 1;
    return { visible: true, alpha: p, dy: (1 - p) * 10 };
  };

  ctx.save();
  // Keep torn paper solid on Evidence Polaroid scenes; animate text alpha cleanly inside it
  ctx.globalAlpha = isPinnedPhoto && style === "torn-paper" ? 1 : textAlpha;
  const episodeRtl = isEpisodeRtl(storyboard);
  const rtl = nearBeat ? isRtlText(nearBeat.text, episodeRtl) : episodeRtl;
  ctx.direction = rtl ? "rtl" : "ltr";

  if (style === "torn-paper") {
    const defaultTornZone = isPortrait
      ? { top: 1360, left: 44, width: 992, height: 390 }
      : { top: height - 285, left: 180, width: width - 360, height: 225 };
    const profileZone = isPortrait ? cap.zone9x16 : cap.zone16x9;
    const zoneIsNearBottom =
      profileZone &&
      (isPortrait ? profileZone.top >= 1220 : profileZone.top >= height - 340);
    const zone = isPinnedPhoto
      ? zoneIsNearBottom
        ? profileZone
        : defaultTornZone
      : profileZone || defaultTornZone;

    // Validate beat.words against beat.text & timing window; rebuild automatically if missing or stale
    const resolveBeatWords = (beat: CaptionBeat) => {
      const expectedTokens = beat.text.trim().split(/\s+/).filter(Boolean);
      const existing = beat.words;
      if (
        existing &&
        existing.length === expectedTokens.length &&
        existing.length > 0 &&
        Number.isFinite(existing[0].start) &&
        Number.isFinite(existing[existing.length - 1].end) &&
        existing[0].start >= beat.start - 0.15 &&
        existing[existing.length - 1].end <= beat.end + 0.15 &&
        existing[existing.length - 1].end > existing[0].start
      ) {
        return existing;
      }
      return buildTimedWords(beat.text, beat.start, beat.end);
    };

    const words = nearBeat ? resolveBeatWords(nearBeat) : [];

    // Zero-flicker active spoken word index (works for BOTH SRT beats AND Polaroid Caption beats!)
    let activeWordIdx = -1;
    if (nearBeat && words.length > 0 && timeSec >= nearBeat.start - 0.001) {
      activeWordIdx = 0;
      for (let i = 0; i < words.length; i++) {
        if (timeSec >= words[i].start) {
          activeWordIdx = i;
        } else {
          break;
        }
      }
    }

    ctx.font = getBodyFont(profile, cap.fontWeight ?? 700, fontSize, cap.fontFamily);
    ctx.textBaseline = "middle";
    // Natural word spacing (tight gold pill extends around the active word without adding huge gaps everywhere)
    const wordGap = Math.round(fontSize * 0.36);
    const pillPadX = Math.round(fontSize * 0.24);
    const pillH = Math.round(fontSize * 1.32);
    const stripW = zone.width;
    const maxLineW = Math.max(240, stripW - 116);

    // Group words into wrapped lines preserving each word's global index
    type IndexedWord = { word: string; start: number; end: number; globalIdx: number; textW: number };
    const wordLines: IndexedWord[][] = [];
    let currentLine: IndexedWord[] = [];
    let lineW = 0;
    words.forEach((w, idx) => {
      const textW = ctx.measureText(w.word).width;
      const item: IndexedWord = { ...w, globalIdx: idx, textW };
      const needed = (currentLine.length > 0 ? wordGap : 0) + textW;
      if (currentLine.length > 0 && lineW + needed > maxLineW) {
        wordLines.push(currentLine);
        currentLine = [item];
        lineW = textW;
      } else {
        currentLine.push(item);
        lineW += needed;
      }
    });
    if (currentLine.length) wordLines.push(currentLine);

    const lineStep = fontSize * 1.48;
    const padY = isPortrait ? 68 : 48;
    const minStripH = isPortrait ? 295 : 190;
    const stripH = Math.max(minStripH, wordLines.length * lineStep + padY * 2);

    const cx = zone.left + zone.width / 2 + offsetX;
    const cy = zone.top + zone.height / 2 + offsetY + (isPinnedPhoto ? 0 : (1 - enterP) * 14);

    const pillBgStr = (cap.pillBg || "").trim().toLowerCase();
    const hasDarkPillBg =
      pillBgStr.startsWith("rgba(20") ||
      pillBgStr.startsWith("rgba(1") ||
      pillBgStr.startsWith("rgba(0") ||
      pillBgStr.startsWith("#0") ||
      pillBgStr.startsWith("#1") ||
      pillBgStr.startsWith("#2");
    const usePaperPalette = forcedTornPaper || (isPinnedPhoto && hasDarkPillBg);

    const paperBg = usePaperPalette
      ? profile.color.paperCard || "#F4EEDC"
      : cap.pillBg || profile.color.paperCard || "#F4EEDC";
    const spokenInk = usePaperPalette
      ? "#111111"
      : cap.pillText || profile.color.inkOnLight || "#111111";
    const upcomingInk = usePaperPalette
      ? "#837C71"
      : cap.upcomingText || "#837C71";
    const hlBg = cap.highlightBg || "#F6C927";
    const hlText =
      cap.highlightText && cap.highlightText.toLowerCase() !== hlBg.toLowerCase()
        ? cap.highlightText
        : parseHexLuminance(hlBg) > 0.55
          ? "#111111"
          : "#FAF4E8";
    const tornHlMode = cap.highlightMode ?? "pill";

    const paperSeed = isPinnedPhoto
      ? 4.25
      : (nearBeat?.id || "paper")
          .split("")
          .reduce((acc, ch) => acc + ch.charCodeAt(0), 0) *
          0.17 +
        1.5;

    ctx.save();
    ctx.translate(cx, cy);
    // Keep torn rectangular paper cleanly horizontal (like reference)

    // Torn rectangular paper at bottom
    drawTornRectangularPaper(ctx, stripW, stripH, paperBg, paperSeed);

    if (wordLines.length > 0) {
      ctx.save();
      ctx.globalAlpha *= textAlpha;
      const startY = -((wordLines.length - 1) * lineStep) / 2;
      const tornBaseOff = getAlphabeticBaselineOffset(ctx, fontSize);

      wordLines.forEach((wl, li) => {
        const totalW = wl.reduce((acc, w) => acc + w.textW, 0) + wordGap * (wl.length - 1);
        // RTL draws right-to-left; LTR draws left-to-right
        let cursorX = rtl ? totalW / 2 : -totalW / 2;
        const ly = startY + li * lineStep;
        const baselineY = ly + tornBaseOff;

        wl.forEach((w) => {
          const wordCenterX = rtl ? cursorX - w.textW / 2 : cursorX + w.textW / 2;
          const isCurrent = highlightOn && w.globalIdx === activeWordIdx;
          const isSpoken = highlightOn && activeWordIdx >= 0 && w.globalIdx < activeWordIdx;

          if (isCurrent && tornHlMode === "pill" && hlOpacity > 0.005) {
            const wordAge = Math.max(0, timeSec - w.start);
            const popP = animateBeat ? easeOutCubic(clamp(wordAge / 0.065, 0, 1)) : 1;
            const popScale = lerp(0.94, 1, popP);
            const pillW = w.textW + pillPadX * 2;

            ctx.save();
            ctx.globalAlpha *= hlOpacity;
            ctx.translate(wordCenterX, ly);
            ctx.scale(popScale, popScale);
            ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
            ctx.shadowBlur = 10;
            ctx.shadowOffsetY = 2;
            ctx.fillStyle = hlBg;
            drawRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, hlRadius);
            ctx.fill();
            ctx.restore();
          } else if (isCurrent && tornHlMode === "underline" && hlOpacity > 0.005) {
            ctx.save();
            ctx.globalAlpha *= hlOpacity;
            ctx.fillStyle = hlBg;
            const barH = Math.max(4, Math.round(fontSize * 0.1));
            drawRoundedRect(ctx, wordCenterX - w.textW / 2, ly + fontSize * 0.44, w.textW, barH, barH / 2);
            ctx.fill();
            ctx.restore();
          }

          ctx.fillStyle = !highlightOn
            ? spokenInk
            : isCurrent
              ? tornHlMode === "pill"
                ? hlText
                : cap.highlightText || hlBg
              : isSpoken
                ? spokenInk
                : upcomingInk;
          ctx.textAlign = "center";
          fillTextOnBaseline(ctx, w.word, wordCenterX, baselineY);
          cursorX += rtl ? -(w.textW + wordGap) : w.textW + wordGap;
        });
      });
      ctx.restore();
    }

    ctx.restore();

    if (
      nearBeat &&
      !isFallbackStaticBeat &&
      data.showSelectionGuides &&
      !data.isExport &&
      data.selectedCaptionId === nearBeat.id
    ) {
      ctx.save();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "#f5c518";
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 6]);
      ctx.strokeRect(
        cx - stripW / 2,
        cy - stripH / 2,
        stripW,
        stripH
      );
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.restore();
    return;
  }

  if (!nearBeat) {
    ctx.restore();
    return;
  }

  // Compute anchor center for cinematic-center / bold-stroke / editorial-pill / karaoke-box / minimal-shadow
  const zone = isPortrait
    ? cap.zone9x16 || (style === "cinematic-center"
        ? { top: 620, left: 80, width: 920, height: 680 }
        : { top: 1090, left: 100, width: 880, height: 260 })
    : cap.zone16x9 || (style === "cinematic-center"
        ? { top: 340, left: 180, width: width - 360, height: 400 }
        : { top: height - 240, left: 192, width: width - 384, height: 140 });

  const animOffsetY = animMode === "fade-slide" ? (1 - enterP) * 14 : 0;
  const bounceP = animMode === "scale-bounce" && animateBeat ? easeOutBack(clamp(localSec / 0.24, 0, 1)) : 1;
  const animScale =
    animMode === "pop"
      ? lerp(0.88, 1, enterP)
      : animMode === "scale-bounce"
        ? lerp(0.72, 1, bounceP)
        : animMode === "blur-reveal" && animateBeat
          ? lerp(1.06, 1, blurEnterP)
          : 1;

  const cx = zone.left + zone.width / 2 + offsetX;
  const cy = zone.top + zone.height / 2 + offsetY + animOffsetY;

  const capWeight = clamp(cap.fontWeight ?? 700, 300, 900);
  const rawText = cap.uppercase ? nearBeat.text.toUpperCase() : nearBeat.text;

  ctx.save();
  if (animBlurPx > 0.2 && "filter" in ctx) {
    ctx.filter = `blur(${animBlurPx.toFixed(1)}px)`;
  }
  if (Math.abs(animScale - 1) > 0.001) {
    ctx.translate(cx, cy);
    ctx.scale(animScale, animScale);
    ctx.translate(-cx, -cy);
  }
  ctx.font = getBodyFont(profile, capWeight, fontSize, cap.fontFamily);
  if (typeof cap.letterSpacing === "number" && cap.letterSpacing !== 0 && "letterSpacing" in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${cap.letterSpacing}px`;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const maxW = Math.max(240, zone.width - 40);
  const lines = wrapTextLines(ctx, rawText, maxW);
  const defaultLineH = style === "cinematic-center" ? 1.44 : 1.32;
  const lineH = fontSize * clamp(cap.lineHeight ?? defaultLineH, 0.95, 2.0);
  const totalTextH = lines.length * lineH;

  const pillRadius = clamp(cap.pillRadius ?? 12, 0, 48);
  const pillPadX = clamp(cap.pillPaddingX ?? 34, 8, 96);
  const pillPadY = clamp(cap.pillPaddingY ?? 18, 6, 64);
  const shadowBlur = clamp(
    cap.shadowBlur ?? (style === "cinematic-center" ? 22 : style === "minimal-shadow" ? 16 : 10),
    0,
    60
  );
  const shadowOpacity = clamp(cap.shadowOpacity ?? 0.82, 0, 1);
  const highlightMode = cap.highlightMode ?? (style === "karaoke-box" ? "pill" : "color");

  if (style === "karaoke-box") {
    // Active-word karaoke inside a sleek translucent dark box
    const resolveWords = (beat: CaptionBeat) => {
      const tokens = rawText.trim().split(/\s+/).filter(Boolean);
      const existing = beat.words;
      if (
        existing &&
        existing.length === tokens.length &&
        existing.length > 0 &&
        Number.isFinite(existing[0].start) &&
        Number.isFinite(existing[existing.length - 1].end) &&
        existing[existing.length - 1].end > existing[0].start
      ) {
        return existing.map((w, i) => ({ ...w, word: tokens[i] }));
      }
      return buildTimedWords(rawText, beat.start, beat.end);
    };
    const words = resolveWords(nearBeat);
    let activeWordIdx = 0;
    for (let i = 0; i < words.length; i++) {
      if (timeSec >= words[i].start) activeWordIdx = i;
      else break;
    }

    const wordGap = Math.round(fontSize * 0.34);
    const wordPadX = Math.round(fontSize * 0.22);
    const wordPillH = Math.round(fontSize * 1.24);
    type KWord = { word: string; start: number; end: number; globalIdx: number; textW: number };
    const wordLines: KWord[][] = [];
    let curLine: KWord[] = [];
    let curW = 0;
    words.forEach((w, idx) => {
      const textW = ctx.measureText(w.word).width;
      const item: KWord = { ...w, globalIdx: idx, textW };
      const needed = (curLine.length > 0 ? wordGap : 0) + textW;
      if (curLine.length > 0 && curW + needed > maxW) {
        wordLines.push(curLine);
        curLine = [item];
        curW = textW;
      } else {
        curLine.push(item);
        curW += needed;
      }
    });
    if (curLine.length) wordLines.push(curLine);

    const widest = Math.max(
      140,
      ...wordLines.map(
        (wl) => wl.reduce((s, w) => s + w.textW, 0) + wordGap * Math.max(0, wl.length - 1)
      )
    );
    const boxW = Math.min(zone.width, widest + pillPadX * 2);
    const boxH = wordLines.length * lineH + pillPadY * 2;

    ctx.save();
    ctx.fillStyle = cap.pillBg && cap.pillBg !== "transparent" ? cap.pillBg : "rgba(12, 13, 18, 0.84)";
    ctx.shadowColor = `rgba(0, 0, 0, ${(shadowOpacity * 0.65).toFixed(2)})`;
    ctx.shadowBlur = Math.max(18, shadowBlur);
    drawRoundedRect(ctx, cx - boxW / 2, cy - boxH / 2, boxW, boxH, pillRadius);
    ctx.fill();
    ctx.restore();

    const startY = cy - ((wordLines.length - 1) * lineH) / 2;
    const karaokeBaseOff = getAlphabeticBaselineOffset(ctx, fontSize);
    const hlBg = cap.highlightBg || profile.color.accentPrimary || "#F5C518";
    const hlInk =
      cap.highlightText && cap.highlightText.toLowerCase() !== hlBg.toLowerCase()
        ? cap.highlightText
        : parseHexLuminance(hlBg) > 0.55
          ? "#0C0C0B"
          : "#FAF4E8";
    const spokenInk = cap.pillText || "#FAF4E8";
    const upcomingInk = cap.upcomingText || "rgba(250, 244, 232, 0.52)";

    wordLines.forEach((wl, li) => {
      const totalW = wl.reduce((s, w) => s + w.textW, 0) + wordGap * Math.max(0, wl.length - 1);
      let cursorX = rtl ? cx + totalW / 2 : cx - totalW / 2;
      const ly = startY + li * lineH;
      const baselineY = ly + karaokeBaseOff;

      wl.forEach((w) => {
        const tw = showTypewriterWords(w.start);
        if (!tw.visible) {
          cursorX += rtl ? -(w.textW + wordGap) : w.textW + wordGap;
          return;
        }
        const wCenterX = rtl ? cursorX - w.textW / 2 : cursorX + w.textW / 2;
        const isCurrent = highlightOn && w.globalIdx === activeWordIdx;
        const isSpoken = highlightOn && w.globalIdx < activeWordIdx;

        ctx.save();
        if (tw.alpha < 0.999) ctx.globalAlpha *= tw.alpha;
        if (tw.dy !== 0) ctx.translate(0, tw.dy);

        if (isCurrent && highlightMode === "pill" && hlOpacity > 0.005) {
          ctx.save();
          ctx.globalAlpha *= hlOpacity;
          ctx.fillStyle = hlBg;
          drawRoundedRect(
            ctx,
            wCenterX - w.textW / 2 - wordPadX,
            ly - wordPillH / 2,
            w.textW + wordPadX * 2,
            wordPillH,
            hlRadius
          );
          ctx.fill();
          ctx.restore();
        } else if (isCurrent && highlightMode === "underline" && hlOpacity > 0.005) {
          ctx.save();
          ctx.globalAlpha *= hlOpacity;
          ctx.fillStyle = hlBg;
          const barH = Math.max(4, Math.round(fontSize * 0.1));
          drawRoundedRect(ctx, wCenterX - w.textW / 2, ly + fontSize * 0.44, w.textW, barH, barH / 2);
          ctx.fill();
          ctx.restore();
        }

        ctx.fillStyle = !highlightOn
          ? spokenInk
          : isCurrent
            ? highlightMode === "pill"
              ? hlInk
              : cap.highlightText || hlBg
            : isSpoken
              ? spokenInk
              : upcomingInk;
        ctx.textAlign = "center";
        fillTextOnBaseline(ctx, w.word, wCenterX, baselineY);
        ctx.restore();
        cursorX += rtl ? -(w.textW + wordGap) : w.textW + wordGap;
      });
    });

    if (data.showSelectionGuides && !data.isExport && data.selectedCaptionId === nearBeat.id) {
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "#f5c518";
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 6]);
      ctx.strokeRect(zone.left + offsetX, zone.top + offsetY, zone.width, zone.height);
      ctx.setLineDash([]);
    }
    ctx.restore();
    ctx.restore();
    return;
  }

  const spokenHighlightOn = nearBeat.highlightEnabled !== false && profileWordHighlightOn;
  const effectiveHlMode = cap.highlightMode ?? (spokenHighlightOn ? "pill" : "color");
  const hlWord =
    nearBeat.highlightEnabled !== false
      ? (cap.uppercase ? (nearBeat.highlight || "").toUpperCase() : nearBeat.highlight || "").trim()
      : "";
  const explicitStrokeW =
    typeof cap.strokeWidth === "number"
      ? cap.strokeWidth
      : style === "bold-stroke"
        ? Math.max(4, Math.round(fontSize * 0.09))
        : 0;

  if (spokenHighlightOn || isTypewriter) {
    const words = resolveTimedBeatWords(nearBeat, rawText);

    let activeWordIdx = -1;
    if (words.length > 0 && timeSec >= nearBeat.start - 0.001) {
      activeWordIdx = 0;
      for (let i = 0; i < words.length; i++) {
        if (timeSec >= words[i].start) activeWordIdx = i;
        else break;
      }
    }

    const wordGap = Math.max(ctx.measureText(" ").width, Math.round(fontSize * 0.28));
    const wordPadX = Math.round(fontSize * 0.22);
    const wordPillH = Math.round(fontSize * 1.24);
    type SWord = { word: string; start: number; end: number; globalIdx: number; textW: number };
    const wordLines: SWord[][] = [];
    let curLine: SWord[] = [];
    let curW = 0;
    words.forEach((w, idx) => {
      const textW = ctx.measureText(w.word).width;
      const item: SWord = { ...w, globalIdx: idx, textW };
      const needed = (curLine.length > 0 ? wordGap : 0) + textW;
      if (curLine.length > 0 && curW + needed > maxW) {
        wordLines.push(curLine);
        curLine = [item];
        curW = textW;
      } else {
        curLine.push(item);
        curW += needed;
      }
    });
    if (curLine.length) wordLines.push(curLine);

    if (style === "editorial-pill") {
      const widest = Math.max(
        120,
        ...wordLines.map(
          (wl) => wl.reduce((s, w) => s + w.textW, 0) + wordGap * Math.max(0, wl.length - 1)
        )
      );
      const boxW = Math.min(zone.width, widest + pillPadX * 2);
      const boxH = wordLines.length * lineH + pillPadY * 2;
      ctx.fillStyle = cap.pillBg || "rgba(20, 20, 19, 0.88)";
      ctx.shadowColor = `rgba(0, 0, 0, ${(shadowOpacity * 0.6).toFixed(2)})`;
      ctx.shadowBlur = Math.max(16, shadowBlur);
      drawRoundedRect(ctx, cx - boxW / 2, cy - boxH / 2, boxW, boxH, pillRadius);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.fillStyle = cap.highlightBg || "#F5C518";
      const barX = rtl ? cx + boxW / 2 - 7 : cx - boxW / 2;
      ctx.fillRect(barX, cy - boxH / 2 + 4, 7, boxH - 8);
    }

    const startY = cy - ((wordLines.length - 1) * lineH) / 2;
    const lineBaseOff = getAlphabeticBaselineOffset(ctx, fontSize);
    const hlBg = cap.highlightBg || profile.color.accentPrimary || "#F5C518";
    const hlInk =
      cap.highlightText && cap.highlightText.toLowerCase() !== hlBg.toLowerCase()
        ? cap.highlightText
        : parseHexLuminance(hlBg) > 0.55
          ? "#111111"
          : "#FAF4E8";

    wordLines.forEach((wl, li) => {
      const totalW = wl.reduce((s, w) => s + w.textW, 0) + wordGap * Math.max(0, wl.length - 1);
      let curX = rtl ? cx + totalW / 2 : cx - totalW / 2;
      const ly = startY + li * lineH;
      const baselineY = ly + lineBaseOff;

      ctx.save();
      if (isSlideUpMask && maskRevealP < 0.999) {
        ctx.beginPath();
        ctx.rect(zone.left - 80, ly - lineH * 0.65, zone.width + 160, lineH * 1.3);
        ctx.clip();
        ctx.translate(0, (1 - maskRevealP) * lineH * 0.95);
      }

      wl.forEach((w) => {
        const tw = showTypewriterWords(w.start);
        if (!tw.visible) {
          curX += rtl ? -(w.textW + wordGap) : w.textW + wordGap;
          return;
        }
        const wordCenterX = rtl ? curX - w.textW / 2 : curX + w.textW / 2;
        const isCurrent = spokenHighlightOn && w.globalIdx === activeWordIdx;
        const isManualHl = Boolean(hlWord && w.word.includes(hlWord));
        const isHl = isCurrent || isManualHl;

        ctx.save();
        if (tw.alpha < 0.999) ctx.globalAlpha *= tw.alpha;
        if (tw.dy !== 0) ctx.translate(0, tw.dy);

        if (isHl && effectiveHlMode === "pill" && hlOpacity > 0.005) {
          const wordAge = isCurrent ? Math.max(0, timeSec - w.start) : 1;
          const popP = animateBeat && isCurrent ? easeOutCubic(clamp(wordAge / 0.065, 0, 1)) : 1;
          const popScale = lerp(0.94, 1, popP);
          const pillW = w.textW + wordPadX * 2;

          ctx.save();
          ctx.globalAlpha *= hlOpacity;
          ctx.translate(wordCenterX, ly);
          ctx.scale(popScale, popScale);
          ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
          ctx.shadowBlur = 10;
          ctx.shadowOffsetY = 2;
          ctx.fillStyle = hlBg;
          drawRoundedRect(ctx, -pillW / 2, -wordPillH / 2, pillW, wordPillH, hlRadius);
          ctx.fill();
          ctx.restore();
        } else if (isHl && effectiveHlMode === "underline" && hlOpacity > 0.005) {
          ctx.save();
          ctx.globalAlpha *= hlOpacity;
          ctx.shadowColor = "transparent";
          ctx.fillStyle = hlBg;
          const barH = Math.max(4, Math.round(fontSize * 0.1));
          drawRoundedRect(ctx, wordCenterX - w.textW / 2, ly + fontSize * 0.44, w.textW, barH, barH / 2);
          ctx.fill();
          ctx.restore();
        }

        ctx.shadowColor =
          !(isHl && effectiveHlMode === "pill") && shadowOpacity > 0.01
            ? `rgba(0, 0, 0, ${shadowOpacity.toFixed(2)})`
            : "transparent";
        ctx.shadowBlur = !(isHl && effectiveHlMode === "pill") ? shadowBlur : 0;
        ctx.shadowOffsetY = style === "minimal-shadow" ? 4 : 3;
        ctx.textAlign = "center";

        if (explicitStrokeW > 0 && !(isHl && effectiveHlMode === "pill")) {
          ctx.lineJoin = "round";
          ctx.lineWidth = explicitStrokeW * 2;
          ctx.strokeStyle = cap.strokeColor || "#141413";
          strokeTextOnBaseline(ctx, w.word, wordCenterX, baselineY);
        }
        ctx.fillStyle = isHl
          ? effectiveHlMode === "pill"
            ? hlInk
            : cap.highlightText || hlBg
          : cap.pillText || "#FAF4E8";
        fillTextOnBaseline(ctx, w.word, wordCenterX, baselineY);
        ctx.restore();
        curX += rtl ? -(w.textW + wordGap) : w.textW + wordGap;
      });
      ctx.restore();
    });

    if (data.showSelectionGuides && !data.isExport && data.selectedCaptionId === nearBeat.id) {
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "#f5c518";
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 6]);
      ctx.strokeRect(zone.left + offsetX, zone.top + offsetY, zone.width, zone.height);
      ctx.setLineDash([]);
    }
    ctx.restore();
    ctx.restore();
    return;
  }

  if (style === "editorial-pill") {
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 120);
    const boxW = Math.min(zone.width, widest + pillPadX * 2);
    const boxH = totalTextH + pillPadY * 2;
    ctx.fillStyle = cap.pillBg || "rgba(20, 20, 19, 0.88)";
    ctx.shadowColor = `rgba(0, 0, 0, ${(shadowOpacity * 0.6).toFixed(2)})`;
    ctx.shadowBlur = Math.max(16, shadowBlur);
    drawRoundedRect(ctx, cx - boxW / 2, cy - boxH / 2, boxW, boxH, pillRadius);
    ctx.fill();
    ctx.shadowColor = "transparent";
    // Accent start bar (right side for Arabic RTL, left side for English LTR)
    ctx.fillStyle = cap.highlightBg || "#F5C518";
    const barX = rtl ? cx + boxW / 2 - 7 : cx - boxW / 2;
    ctx.fillRect(barX, cy - boxH / 2 + 4, 7, boxH - 8);
  }

  const startY = cy - ((lines.length - 1) * lineH) / 2;
  const lineBaseOff = getAlphabeticBaselineOffset(ctx, fontSize);

  lines.forEach((ln, idx) => {
    const ly = startY + idx * lineH;
    const baselineY = ly + lineBaseOff;
    const drawWordLine = (hasHighlight: boolean) => {
      if (!hasHighlight) {
        ctx.textAlign = "center";
        if (explicitStrokeW > 0) {
          ctx.lineJoin = "round";
          ctx.lineWidth = explicitStrokeW * 2;
          ctx.strokeStyle = cap.strokeColor || "#141413";
          strokeTextOnBaseline(ctx, ln, cx, baselineY);
        }
        ctx.fillStyle = cap.pillText || "#FAF4E8";
        fillTextOnBaseline(ctx, ln, cx, baselineY);
        return;
      }

      const parts = ln.split(/\s+/);
      const spaceW = ctx.measureText(" ").width;
      const partWidths = parts.map((p) => ctx.measureText(p).width);
      const totalW = partWidths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, parts.length - 1);
      let curX = rtl ? cx + totalW / 2 : cx - totalW / 2;
      const hlBg = cap.highlightBg || "#F5C518";
      const hlTextForPill =
        cap.highlightText && cap.highlightText.toLowerCase() !== hlBg.toLowerCase()
          ? cap.highlightText
          : parseHexLuminance(hlBg) > 0.55
            ? "#0C0C0B"
            : "#FAF4E8";

      parts.forEach((word, pi) => {
        const pw = partWidths[pi];
        const isHl = word.includes(hlWord);
        const wordCenterX = rtl ? curX - pw / 2 : curX + pw / 2;

        if (isHl && highlightMode === "pill" && hlOpacity > 0.005) {
          ctx.save();
          ctx.globalAlpha *= hlOpacity;
          ctx.shadowColor = "transparent";
          ctx.fillStyle = hlBg;
          const padX = Math.round(fontSize * 0.18);
          const ph = Math.round(fontSize * 1.18);
          drawRoundedRect(ctx, wordCenterX - pw / 2 - padX, ly - ph / 2, pw + padX * 2, ph, hlRadius);
          ctx.fill();
          ctx.restore();
        } else if (isHl && highlightMode === "underline" && hlOpacity > 0.005) {
          ctx.save();
          ctx.globalAlpha *= hlOpacity;
          ctx.shadowColor = "transparent";
          ctx.fillStyle = hlBg;
          const barH = Math.max(4, Math.round(fontSize * 0.1));
          drawRoundedRect(ctx, wordCenterX - pw / 2, ly + fontSize * 0.44, pw, barH, barH / 2);
          ctx.fill();
          ctx.restore();
        }

        ctx.textAlign = "center";
        if (explicitStrokeW > 0 && !(isHl && highlightMode === "pill")) {
          ctx.lineJoin = "round";
          ctx.lineWidth = explicitStrokeW * 2;
          ctx.strokeStyle = cap.strokeColor || "#141413";
          strokeTextOnBaseline(ctx, word, wordCenterX, baselineY);
        }
        ctx.fillStyle = isHl
          ? highlightMode === "pill"
            ? hlTextForPill
            : cap.highlightText || hlBg
          : cap.pillText || "#FAF4E8";
        fillTextOnBaseline(ctx, word, wordCenterX, baselineY);
        curX += rtl ? -(pw + spaceW) : pw + spaceW;
      });
      ctx.textAlign = "center";
    };

    ctx.save();
    if (isSlideUpMask && maskRevealP < 0.999) {
      ctx.beginPath();
      ctx.rect(zone.left - 80, ly - lineH * 0.65, zone.width + 160, lineH * 1.3);
      ctx.clip();
      ctx.translate(0, (1 - maskRevealP) * lineH * 0.95);
    }
    ctx.shadowColor =
      shadowOpacity > 0.01 ? `rgba(0, 0, 0, ${shadowOpacity.toFixed(2)})` : "transparent";
    ctx.shadowBlur = shadowBlur;
    ctx.shadowOffsetY = style === "minimal-shadow" ? 4 : 3;
    drawWordLine(Boolean(hlWord && ln.includes(hlWord)));
    ctx.restore();
  });

  // Selection highlight guide on caption box when selected in preview
  if (data.showSelectionGuides && !data.isExport && data.selectedCaptionId === nearBeat.id) {
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#f5c518";
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]);
    ctx.strokeRect(
      zone.left + offsetX,
      zone.top + offsetY,
      zone.width,
      zone.height
    );
    ctx.setLineDash([]);
  }

  ctx.restore();
  ctx.restore();
}

function drawSafeZonesOverlay(ctx: CanvasRenderingContext2D, data: RenderContextData) {
  const { width, height, profile, storyboard } = data;
  const sz = profile.safeZones[storyboard.format];
  if (!sz) return;

  ctx.save();
  ctx.fillStyle = "rgba(239, 68, 68, 0.14)";
  ctx.fillRect(0, 0, width, sz.top);
  ctx.fillRect(0, height - sz.bottom, width, sz.bottom);
  ctx.fillRect(0, sz.top, sz.left, height - sz.top - sz.bottom);
  ctx.fillRect(width - sz.right, sz.top, sz.right, height - sz.top - sz.bottom);

  ctx.strokeStyle = "rgba(248, 113, 113, 0.75)";
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(sz.left, sz.top, width - sz.left - sz.right, height - sz.top - sz.bottom);
  ctx.setLineDash([]);

  ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  ctx.font = "600 22px monospace";
  ctx.textAlign = "left";
  ctx.fillText("SAFE ZONE", sz.left + 14, sz.top + 32);
  ctx.restore();
}

function drawGenericBrandOutro(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  cache: MediaCache,
  localSec: number
): number {
  const { width, height, profile, storyboard } = data;
  const isPortrait = storyboard.format === "9x16";
  const outro = profile.outro;
  const accent = profile.color.accentPrimary || "#F5C518";
  const ink = profile.color.inkOnDark || "#FAF4E8";
  const muted = profile.color.inkOnDarkSecondary || "#D8CFC0";
  const hasSocials = Boolean(outro?.socials?.enabled && (outro.socials.items?.length ?? 0) > 0);

  const logoP = easeOutCubic(clamp(localSec / 0.52, 0, 1));
  const titleP = easeOutCubic(clamp((localSec - 0.2) / 0.52, 0, 1));
  const lineP = easeOutCubic(clamp((localSec - 0.32) / 0.45, 0, 1));
  const subP = easeOutCubic(clamp((localSec - 0.48) / 0.48, 0, 1));
  const ctaP = easeOutCubic(clamp((localSec - 0.68) / 0.48, 0, 1));

  // Soft radial accent glow behind lockup
  ctx.save();
  const glowR = Math.min(width, height) * 0.48;
  const glow = ctx.createRadialGradient(width / 2, height / 2, 10, width / 2, height / 2, glowR);
  glow.addColorStop(0, "rgba(255, 255, 255, 0.08)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  const logoCfg = profile.hud?.logo ?? profile.logo;
  let customLogoImg: HTMLImageElement | null = null;
  if (logoCfg?.mode === "custom-image" && logoCfg.file && data.resolveLogoUrl) {
    const cached = cache.getImage(data.resolveLogoUrl(logoCfg.file));
    if (cached?.loaded && !cached.error && cached.el.naturalWidth > 0) {
      customLogoImg = cached.el;
    }
  }

  const brandTitle =
    storyboard.meta?.brandTitle?.trim() || profile.nameAr?.trim() || profile.name || "Itar";
  const tagline =
    (outro?.showTagline ?? true)
      ? storyboard.meta?.brandSubtitle?.trim() || profile.taglineAr?.trim() || profile.tagline?.trim() || ""
      : "";
  const handle = (outro?.showHandle ?? true) ? (profile.handle || "").trim() : "";
  const cta = (outro?.ctaText || "").trim();

  const cx = width / 2;
  let cursorY = height * (hasSocials ? (isPortrait ? 0.34 : 0.28) : isPortrait ? 0.42 : 0.36);

  // 1. Custom Logo Mark (if configured)
  if (customLogoImg) {
    const targetW = isPortrait ? width * 0.28 : width * 0.16;
    const drawW = Math.min(targetW, 340);
    const drawH = drawW * (customLogoImg.naturalHeight / customLogoImg.naturalWidth);
    const scale = lerp(0.84, 1, logoP);
    ctx.save();
    ctx.globalAlpha = logoP;
    ctx.translate(cx, cursorY - drawH * 0.15 + (1 - logoP) * 24);
    ctx.scale(scale, scale);
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 24;
    ctx.drawImage(customLogoImg, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
    cursorY += drawH * 0.55 + (isPortrait ? 52 : 38);
  }

  // 2. Brand Title
  const titleSize = isPortrait ? 94 : 74;
  ctx.save();
  ctx.globalAlpha = titleP;
  ctx.font = getDisplayFont(profile, 800, titleSize);
  ctx.direction = isRtlText(brandTitle, true) ? "rtl" : "ltr";
  ctx.textAlign = "center";
  ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = ink;
  fillTextCenteredY(ctx, brandTitle, cx, cursorY + (1 - titleP) * 26, titleSize);
  ctx.restore();
  cursorY += titleSize * 0.82;

  // 3. Animated Accent Divider Bar
  const fullBarW = isPortrait ? 220 : 200;
  const barW = Math.max(4, fullBarW * lineP);
  ctx.save();
  ctx.globalAlpha = lineP;
  ctx.fillStyle = accent;
  drawRoundedRect(ctx, cx - barW / 2, cursorY, barW, 6, 3);
  ctx.fill();
  ctx.restore();
  cursorY += isPortrait ? 56 : 42;

  // 4. Tagline
  if (tagline) {
    const tagSize = isPortrait ? 40 : 32;
    ctx.save();
    ctx.globalAlpha = subP * 0.92;
    ctx.font = getBodyFont(profile, 600, tagSize);
    ctx.direction = isRtlText(tagline, true) ? "rtl" : "ltr";
    ctx.textAlign = "center";
    ctx.fillStyle = muted;
    fillTextCenteredY(ctx, tagline, cx, cursorY + (1 - subP) * 18, tagSize);
    ctx.restore();
    cursorY += tagSize * 1.5;
  }

  // 5. CTA & Handle Pill
  const badgeLine = [cta, handle].filter(Boolean).join("  •  ");
  if (badgeLine) {
    const pillFontSize = isPortrait ? 32 : 24;
    ctx.save();
    ctx.globalAlpha = ctaP;
    ctx.font = getBodyFont(profile, 700, pillFontSize);
    ctx.direction = isRtlText(badgeLine, false) ? "rtl" : "ltr";
    const tw = ctx.measureText(badgeLine).width;
    const pillW = Math.min(width - 120, tw + 64);
    const pillH = Math.round(pillFontSize * 1.85);
    const py = cursorY + (1 - ctaP) * 20;
    ctx.fillStyle = accent;
    drawRoundedRect(ctx, cx - pillW / 2, py - pillH / 2, pillW, pillH, 999);
    ctx.fill();
    ctx.fillStyle = parseHexLuminance(accent) > 0.55 ? "#0C0C0B" : "#FAF4E8";
    ctx.textAlign = "center";
    fillTextCenteredY(ctx, badgeLine, cx, py + 1, pillFontSize);
    ctx.restore();
    cursorY += pillH * 0.72 + (isPortrait ? 44 : 32);
  } else {
    cursorY += isPortrait ? 24 : 18;
  }

  return cursorY;
}

function drawHudProgressBar(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  timeSec: number
) {
  const { width, height, profile, storyboard, duration } = data;
  const pb = profile.hud?.progressBar;
  const enabled = pb ? pb.enabled : Boolean(profile.board?.showProgressBar);
  if (!enabled) return;

  const isPortrait = storyboard.format === "9x16";
  const prog = clamp(timeSec / Math.max(0.1, duration), 0, 1);
  const marginX = isPortrait ? 60 : 72;
  const barW = width - marginX * 2;
  const barH = clamp(pb?.heightPx ?? 8, 3, 18);
  const marginY = clamp(pb?.marginY ?? (isPortrait ? 62 : 46), 8, 220);
  const barY = pb?.position === "top" ? marginY : height - marginY - barH;
  const fillW = Math.max(barH, barW * prog);
  const rtlProgress = profile.locale?.direction === "rtl" || isEpisodeRtl(storyboard);
  const fillX = rtlProgress ? marginX + barW - fillW : marginX;

  ctx.save();
  ctx.fillStyle = pb?.trackColor || "rgba(255, 255, 255, 0.16)";
  drawRoundedRect(ctx, marginX, barY, barW, barH, barH / 2);
  ctx.fill();
  ctx.fillStyle = pb?.color || profile.color.accentPrimary || "#F5C518";
  drawRoundedRect(ctx, fillX, barY, fillW, barH, barH / 2);
  ctx.fill();
  ctx.restore();
}

export interface ResolvedPersistentTitleConfig {
  enabled: boolean;
  text: string;
  fontFamily: string;
  fontWeight: number;
  fontSize9x16: number;
  fontSize16x9: number;
  fontSize: number;
  color: string;
  strokeColor: string;
  strokeWidth: number;
  shadowOpacity: number;
  glowColor: string;
  glowBlur: number;
  position: PersistentTitlePosition;
  offsetX: number;
  offsetY: number;
  opacity: number;
  showAccentLine: boolean;
  accentLineColor: string;
  maxWidthPct: number;
}

export function resolvePersistentTitleConfig(
  storyboard: Storyboard,
  profile: BrandProfile
): ResolvedPersistentTitleConfig {
  const isPortrait = storyboard.format === "9x16";
  const profPt = profile.hud?.persistentTitle;
  const epPt = storyboard.meta?.persistentTitle;

  const enabled = epPt?.enabled ?? profPt?.enabled ?? false;
  const fallbackTitle = (
    storyboard.meta?.thumbnail?.title ||
    storyboard.meta?.seriesTitle ||
    ""
  ).trim();
  const text = (epPt?.text?.trim() || profPt?.text?.trim() || fallbackTitle).trim();
  const fontFamily =
    epPt?.fontFamily?.trim() ||
    profPt?.fontFamily?.trim() ||
    profile.typography?.displayAr ||
    profile.typography?.bodyUi ||
    "Cairo";
  const fontWeight = clamp(epPt?.fontWeight ?? profPt?.fontWeight ?? 800, 400, 900);
  const fontSize9x16 = clamp(epPt?.fontSize9x16 ?? profPt?.fontSize9x16 ?? 54, 18, 140);
  const fontSize16x9 = clamp(epPt?.fontSize16x9 ?? profPt?.fontSize16x9 ?? 40, 16, 110);
  const color =
    epPt?.color?.trim() ||
    profPt?.color?.trim() ||
    profile.color.accentPrimary ||
    "#FFD639";
  const strokeColor = epPt?.strokeColor?.trim() || profPt?.strokeColor?.trim() || "#0C0C0B";
  const strokeWidth = clamp(epPt?.strokeWidth ?? profPt?.strokeWidth ?? 3, 0, 14);
  const shadowOpacity = clamp(epPt?.shadowOpacity ?? profPt?.shadowOpacity ?? 0.82, 0, 1);
  const glowColor = epPt?.glowColor?.trim() || profPt?.glowColor?.trim() || color;
  const glowBlur = clamp(epPt?.glowBlur ?? profPt?.glowBlur ?? 12, 0, 48);
  const position: PersistentTitlePosition = epPt?.position ?? profPt?.position ?? "below-logo";
  const offsetX = clamp(epPt?.offsetX ?? profPt?.offsetX ?? 0, -500, 500);
  const offsetY = clamp(epPt?.offsetY ?? profPt?.offsetY ?? 0, -600, 600);
  const opacity = clamp(epPt?.opacity ?? profPt?.opacity ?? 1, 0.05, 1);
  const showAccentLine = epPt?.showAccentLine ?? profPt?.showAccentLine ?? false;
  const accentLineColor = epPt?.accentLineColor?.trim() || profPt?.accentLineColor?.trim() || color;
  const maxWidthPct = clamp(epPt?.maxWidthPct ?? profPt?.maxWidthPct ?? 84, 30, 96);

  return {
    enabled,
    text,
    fontFamily,
    fontWeight,
    fontSize9x16,
    fontSize16x9,
    fontSize: isPortrait ? fontSize9x16 : fontSize16x9,
    color,
    strokeColor,
    strokeWidth,
    shadowOpacity,
    glowColor,
    glowBlur,
    position,
    offsetX,
    offsetY,
    opacity,
    showAccentLine,
    accentLineColor,
    maxWidthPct
  };
}

function drawHudPersistentTitle(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  cache: MediaCache
) {
  const { width, height, profile, storyboard } = data;
  const cfg = resolvePersistentTitleConfig(storyboard, profile);
  if (!cfg.enabled || !cfg.text) return;

  const isPortrait = storyboard.format === "9x16";
  const fontSize = cfg.fontSize;
  const maxW = Math.max(220, (width * cfg.maxWidthPct) / 100);
  const marginX = isPortrait ? 64 : 84;
  const rtl = isRtlText(cfg.text, profile.locale?.direction === "rtl" || isEpisodeRtl(storyboard));

  ctx.save();
  ctx.globalAlpha = cfg.opacity;
  ctx.font = `${cfg.fontWeight} ${Math.round(fontSize)}px "${cfg.fontFamily}", "${profile.typography?.displayAr || "Cairo"}", "Tajawal", "Cairo", "Amiri", sans-serif`;
  ctx.direction = rtl ? "rtl" : "ltr";

  // Support explicit line breaks + automatic wrapping
  const lines: string[] = [];
  for (const para of cfg.text.split(/\r?\n/)) {
    const wrapped = wrapTextLines(ctx, para, maxW);
    lines.push(...wrapped);
  }
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  const lineH = fontSize * 1.24;
  const totalH = lines.length * lineH;
  const maxLineW = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);

  let anchorX = width / 2;
  let align: CanvasTextAlign = "center";
  let topY = isPortrait ? 132 : 56;

  if (cfg.position === "below-logo") {
    const logoMode = profileLogoMode(profile);
    const logoRect = logoMode !== "none" ? profileLogoRect(data, cache) : null;
    if (logoRect && logoMode === "builtin-montasiron") {
      // Built-in Montasiron visual ends cleanly around y = 1440 / 2048 (~0.705) inside its square viewBox
      topY = logoRect.y + logoRect.h * 0.72 + (isPortrait ? 24 : 14);
    } else if (logoRect && (profile.hud?.logo?.position ?? "top-center") === "top-center") {
      topY = logoRect.y + logoRect.h + (isPortrait ? 26 : 16);
    } else {
      topY = isPortrait ? 148 : 58;
    }
  } else if (cfg.position === "top-center") {
    topY = isPortrait ? 110 : 48;
  } else if (cfg.position === "top-left") {
    align = "left";
    anchorX = marginX;
    topY = isPortrait ? 110 : 48;
  } else if (cfg.position === "top-right") {
    align = "right";
    anchorX = width - marginX;
    topY = isPortrait ? 110 : 48;
  } else if (cfg.position === "bottom-center") {
    topY = height - (isPortrait ? 210 : 120) - totalH;
  }

  anchorX += cfg.offsetX;
  topY += cfg.offsetY;

  ctx.textAlign = align;
  const baseOff = getAlphabeticBaselineOffset(ctx, fontSize);

  for (let i = 0; i < lines.length; i++) {
    const lineY = topY + i * lineH + lineH / 2;
    const baselineY = lineY + baseOff;

    if (cfg.strokeWidth > 0) {
      ctx.save();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = cfg.strokeWidth * 2;
      ctx.lineJoin = "round";
      ctx.strokeStyle = cfg.strokeColor;
      strokeTextOnBaseline(ctx, lines[i], anchorX, baselineY);
      ctx.restore();
    }

    ctx.save();
    if (cfg.glowBlur > 0.5) {
      ctx.shadowColor = cfg.glowColor;
      ctx.shadowBlur = cfg.glowBlur;
      ctx.shadowOffsetY = 0;
    } else if (cfg.shadowOpacity > 0.01) {
      ctx.shadowColor = `rgba(0, 0, 0, ${cfg.shadowOpacity.toFixed(2)})`;
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 4;
    }
    ctx.fillStyle = cfg.color;
    fillTextOnBaseline(ctx, lines[i], anchorX, baselineY);
    ctx.restore();
  }

  if (cfg.showAccentLine) {
    const lineW = Math.min(maxW, Math.max(120, maxLineW * 0.72));
    const ly = topY + totalH + Math.round(fontSize * 0.22);
    let lx = anchorX - lineW / 2;
    if (align === "left") lx = anchorX;
    else if (align === "right") lx = anchorX - lineW;
    ctx.save();
    const grad = ctx.createLinearGradient(lx, ly, lx + lineW, ly);
    grad.addColorStop(0, "rgba(255, 255, 255, 0)");
    grad.addColorStop(0.25, cfg.accentLineColor);
    grad.addColorStop(0.5, cfg.accentLineColor);
    grad.addColorStop(0.75, cfg.accentLineColor);
    grad.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = grad;
    ctx.shadowColor = cfg.accentLineColor;
    ctx.shadowBlur = 10;
    ctx.fillRect(lx, ly, lineW, Math.max(3, Math.round(fontSize * 0.07)));
    ctx.restore();
  }

  ctx.restore();
}

function drawHudCornerTag(ctx: CanvasRenderingContext2D, data: RenderContextData) {
  const { width, height, profile, storyboard } = data;
  const tag = profile.hud?.cornerTag;
  if (!tag?.enabled) return;
  const text = (tag.text || storyboard.meta?.partBadge || profile.handle || "").trim();
  if (!text) return;

  const isPortrait = storyboard.format === "9x16";
  const fontSize = isPortrait ? 28 : 22;
  const padX = isPortrait ? 24 : 20;
  const boxH = Math.round(fontSize * 1.8);
  const marginX = isPortrait ? 52 : 64;
  const marginY = isPortrait ? 64 : 44;

  ctx.save();
  ctx.globalAlpha = clamp(tag.opacity ?? 0.9, 0.1, 1);
  ctx.font = getBodyFont(profile, 700, fontSize);
  ctx.direction = isRtlText(text, profile.locale?.direction === "rtl") ? "rtl" : "ltr";
  const textW = ctx.measureText(text).width;
  const boxW = textW + padX * 2;

  let x = marginX;
  let y = marginY;
  if (tag.position === "top-right") x = width - marginX - boxW;
  else if (tag.position === "bottom-left") y = height - marginY - boxH;
  else if (tag.position === "bottom-right") {
    x = width - marginX - boxW;
    y = height - marginY - boxH;
  }

  if (tag.style === "pill") {
    const accent = profile.color.accentPrimary || "#F5C518";
    ctx.fillStyle = "rgba(12, 13, 18, 0.82)";
    drawRoundedRect(ctx, x, y, boxW, boxH, 999);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = profile.color.inkOnDark || "#FAF4E8";
  } else {
    ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
    ctx.shadowBlur = 10;
    ctx.fillStyle = profile.color.accentPrimary || "#F5C518";
  }

  ctx.textAlign = "center";
  fillTextCenteredY(ctx, text, x + boxW / 2, y + boxH / 2 + 1, fontSize);
  ctx.restore();
}

function renderSingleScene(
  ctx: CanvasRenderingContext2D,
  scene: SceneItem,
  sceneIndex: number,
  data: RenderContextData,
  cache: MediaCache,
  timeSec: number
) {
  const { width, height, profile, storyboard } = data;
  const scenes = storyboard.scenes;

  if (scene.type === "brand-outro") {
    const localSec = Math.max(0, timeSec - scene.start);
    const outroMode = profile.outro?.mode ?? "builtin-montasiron";
    const outroTransparent =
      profile.outro?.transparentBg ??
      (profile.layout === "cinematic-video" || Boolean(profile.cinematic?.outroTransparentBg));

    if (profile.framing?.mode === "evidence-wall" && outroTransparent) {
      drawEvidenceWallFrame(ctx, data, cache, timeSec, (s, t) =>
        resolveCachedVideoFrameImg(s, data, cache, t, false)
      );
      const blend = easeOutCubic(clamp(localSec / 0.55, 0, 1));
      const dim = lerp(0.12, profile.outro?.dimOpacity ?? 0.62, blend);
      ctx.save();
      ctx.fillStyle = `rgba(6, 7, 10, ${dim.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    } else if (outroTransparent) {
      const prevMedia = [...scenes]
        .reverse()
        .find((s) => s.start < scene.start && s.mediaFile);
      const blend = easeOutCubic(clamp(localSec / 0.45, 0, 1));
      const dim = lerp(
        profile.framing?.scrimOpacity ?? profile.cinematic?.scrimDimOpacity ?? 0.38,
        profile.outro?.dimOpacity ?? profile.cinematic?.outroDimOpacity ?? 0.55,
        blend
      );
      const blur = lerp(0, profile.outro?.blurPx ?? profile.cinematic?.outroBlurPx ?? 4, blend);
      if (prevMedia) {
        drawMediaScene(ctx, prevMedia, data, cache, timeSec, dim, blur);
      } else {
        drawEvidenceBoardBackdrop(ctx, data, cache, true);
      }
    } else {
      drawEvidenceBoardBackdrop(ctx, data, cache, true);
    }

    const hasSocials = Boolean(
      profile.outro?.socials?.enabled && (profile.outro.socials.items?.length ?? 0) > 0
    );
    if (outroMode === "builtin-montasiron") {
      const baseBox = Math.min(width, height);
      const isPortrait = storyboard.format === "9x16";
      const boxSize = hasSocials && !isPortrait ? baseBox * 0.86 : baseBox;
      const offsetX = (width - boxSize) / 2;
      const offsetY = hasSocials
        ? isPortrait
          ? (height - boxSize) / 2 - height * 0.06
          : (height - boxSize) / 2 - height * 0.1
        : (height - boxSize) / 2;

      drawMontasironBrandOutro(ctx, width, height, localSec, {
        extendStringsToTop: true,
        boxSize,
        offsetX,
        offsetY
      });

      if (hasSocials) {
        // Subtitle sits around y=1420 in 2048-space; anchor social icons gracefully underneath
        const subtitleBottomY = offsetY + boxSize * (1450 / 2048);
        const socialAnchorY = subtitleBottomY + (isPortrait ? 86 : 44);
        drawOutroSocialIcons(ctx, width, height, localSec, profile, storyboard, socialAnchorY, 1.35);
      }
    } else if (outroMode === "logo-cta") {
      const nextY = drawGenericBrandOutro(ctx, data, cache, localSec);
      if (hasSocials) {
        drawOutroSocialIcons(ctx, width, height, localSec, profile, storyboard, nextY, 0.9);
      }
    }
  } else if (profile.framing?.mode === "evidence-wall") {
    drawEvidenceWallFrame(ctx, data, cache, timeSec, (s, t) =>
      resolveCachedVideoFrameImg(s, data, cache, t, s.id === scene.id)
    );
  } else if (scene.type === "media-slot") {
    if (profile.framing?.mode === "polaroid") {
      drawPinnedPhotoScene(ctx, scene, sceneIndex, data, cache, timeSec);
    } else {
      drawMediaScene(ctx, scene, data, cache, timeSec);
    }
  } else if (scene.type === "pinned-photo") {
    drawPinnedPhotoScene(ctx, scene, sceneIndex, data, cache, timeSec);
  } else if (scene.type === "document-highlight") {
    drawDocumentHighlightScene(ctx, scene, data, cache, timeSec);
  } else {
    drawEditorialCardScene(ctx, scene, data, cache, timeSec);
  }
}

function compositeSceneTransition(
  ctx: CanvasRenderingContext2D,
  prevBuf: HTMLCanvasElement,
  nextBuf: HTMLCanvasElement,
  transition: NonNullable<SceneItem["transition"]>,
  rawProgress: number,
  width: number,
  height: number
) {
  const p = easeInOutCubic(rawProgress);

  ctx.save();
  switch (transition) {
    case "crossfade": {
      ctx.drawImage(prevBuf, 0, 0);
      ctx.globalAlpha = p;
      ctx.drawImage(nextBuf, 0, 0);
      break;
    }
    case "fade-black": {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, width, height);
      if (rawProgress < 0.5) {
        ctx.globalAlpha = 1 - easeInOutCubic(rawProgress * 2);
        ctx.drawImage(prevBuf, 0, 0);
      } else {
        ctx.globalAlpha = easeInOutCubic((rawProgress - 0.5) * 2);
        ctx.drawImage(nextBuf, 0, 0);
      }
      break;
    }
    case "slide-left": {
      const shift = Math.round(width * p);
      ctx.drawImage(prevBuf, -shift, 0);
      ctx.drawImage(nextBuf, width - shift, 0);
      break;
    }
    case "slide-right": {
      const shift = Math.round(width * p);
      ctx.drawImage(prevBuf, shift, 0);
      ctx.drawImage(nextBuf, shift - width, 0);
      break;
    }
    case "slide-up": {
      const shift = Math.round(height * p);
      ctx.drawImage(prevBuf, 0, -shift);
      ctx.drawImage(nextBuf, 0, height - shift);
      break;
    }
    case "zoom-blur": {
      // Outgoing zooms slightly in & dissolves out; incoming settles from 0.90 -> 1.0
      const outScale = lerp(1.0, 1.16, p);
      const inScale = lerp(0.9, 1.0, p);
      const blurPx = Math.sin(rawProgress * Math.PI) * 8;

      ctx.save();
      ctx.globalAlpha = 1 - p;
      if (blurPx > 0.4) ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
      ctx.translate(width / 2, height / 2);
      ctx.scale(outScale, outScale);
      ctx.drawImage(prevBuf, -width / 2, -height / 2);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = p;
      if (blurPx > 0.4) ctx.filter = `blur(${(blurPx * 0.7).toFixed(1)}px)`;
      ctx.translate(width / 2, height / 2);
      ctx.scale(inScale, inScale);
      ctx.drawImage(nextBuf, -width / 2, -height / 2);
      ctx.restore();
      break;
    }
    case "wipe-left": {
      ctx.drawImage(prevBuf, 0, 0);
      const edgeX = Math.round(width * (1 - p));
      ctx.save();
      ctx.beginPath();
      ctx.rect(edgeX, 0, width - edgeX, height);
      ctx.clip();
      ctx.drawImage(nextBuf, 0, 0);
      ctx.restore();

      // Subtle golden seam highlight
      const seamAlpha = Math.sin(rawProgress * Math.PI) * 0.65;
      if (seamAlpha > 0.02) {
        const g = ctx.createLinearGradient(edgeX - 18, 0, edgeX + 18, 0);
        g.addColorStop(0, "rgba(245, 197, 24, 0)");
        g.addColorStop(0.5, `rgba(245, 197, 24, ${seamAlpha.toFixed(3)})`);
        g.addColorStop(1, "rgba(245, 197, 24, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(edgeX - 18, 0, 36, height);
      }
      break;
    }
    case "flash": {
      if (rawProgress < 0.45) {
        ctx.drawImage(prevBuf, 0, 0);
      } else {
        ctx.drawImage(nextBuf, 0, 0);
      }
      const flashAlpha = Math.pow(Math.sin(rawProgress * Math.PI), 1.6) * 0.92;
      ctx.fillStyle = `rgba(255, 250, 232, ${flashAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
      break;
    }
    default:
      ctx.drawImage(nextBuf, 0, 0);
  }
  ctx.restore();
}

/**
 * Deterministic 100% WYSIWYG Canvas2D frame renderer (shared by live preview AND MP4 export).
 */
export function renderFrame(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  timeSec: number,
  cache: MediaCache
) {
  const { width, height, profile, storyboard } = data;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = profile.color.carbon || "#0C0C0B";
  ctx.fillRect(0, 0, width, height);

  const scenes = storyboard.scenes;
  const thumbnailActive = shouldRenderThumbnail(data, timeSec);
  if (thumbnailActive) {
    const thumbCfg = resolveThumbnailConfig(storyboard, profile, Boolean(data.showCoverFrame0));
    if (thumbCfg.bgMode === "frame0") {
      const firstScene = scenes[0];
      if (firstScene) {
        renderSingleScene(ctx, firstScene, 0, data, cache, 0);
      } else {
        drawEvidenceBoardBackdrop(ctx, data, cache, false);
      }
    }
    drawThumbnailOverlay(ctx, data, cache);
    if (data.showSafeZones && !data.isExport) {
      drawSafeZonesOverlay(ctx, data);
    }
    return;
  }
  const sceneIdx = scenes.findIndex((s) => timeSec >= s.start && timeSec < s.end);
  const activeScene =
    sceneIdx !== -1 ? scenes[sceneIdx] : scenes.length > 0 ? scenes[scenes.length - 1] : null;
  const resolvedIdx = sceneIdx !== -1 ? sceneIdx : Math.max(0, scenes.length - 1);

  if (activeScene) {
    const isEvidenceWall = profile.framing?.mode === "evidence-wall";
    const transType = isEvidenceWall ? "none" : activeScene.transition || "none";
    const sceneDur = Math.max(0.05, activeScene.end - activeScene.start);
    const transDur = Math.max(0.05, Math.min(activeScene.transitionDuration ?? 0.35, sceneDur * 0.85));
    const localSec = timeSec - activeScene.start;
    const inTransition = transType !== "none" && localSec >= 0 && localSec < transDur;

    if (inTransition) {
      const [prevBuf, nextBuf] = ensureTransitionBuffers(width, height);
      const pctx = prevBuf.getContext("2d");
      const nctx = nextBuf.getContext("2d");
      if (pctx && nctx) {
        pctx.clearRect(0, 0, width, height);
        pctx.fillStyle = profile.color.carbon || "#0C0C0B";
        pctx.fillRect(0, 0, width, height);
        if (resolvedIdx > 0) {
          const prevScene = scenes[resolvedIdx - 1];
          // Sample outgoing scene at its end/continuation cleanly
          renderSingleScene(pctx, prevScene, resolvedIdx - 1, data, cache, Math.min(prevScene.end - 0.001, timeSec));
        }

        nctx.clearRect(0, 0, width, height);
        nctx.fillStyle = profile.color.carbon || "#0C0C0B";
        nctx.fillRect(0, 0, width, height);
        renderSingleScene(nctx, activeScene, resolvedIdx, data, cache, timeSec);

        compositeSceneTransition(ctx, prevBuf, nextBuf, transType, localSec / transDur, width, height);
      } else {
        renderSingleScene(ctx, activeScene, resolvedIdx, data, cache, timeSec);
      }
    } else {
      renderSingleScene(ctx, activeScene, resolvedIdx, data, cache, timeSec);
    }
  }

  // Composable Persistent Chrome / HUD Layer (works for ANY profile, hidden during brand-outro)
  if (activeScene?.type !== "brand-outro") {
    const logoCfg = profile.hud?.logo ?? profile.logo;
    const hasLogo =
      (logoCfg?.mode && logoCfg.mode !== "none") ||
      (!logoCfg?.mode && Boolean(profile.cinematic?.showTopLogo));
    if (hasLogo) {
      drawProfileLogo(ctx, data, cache);
    }
    drawHudPersistentTitle(ctx, data, cache);
    drawHudProgressBar(ctx, data, timeSec);
    drawHudCornerTag(ctx, data);
  }

  // Captions layer
  const hideCaptions = Boolean(
    activeScene && (activeScene.hideCaptions || AUTO_HIDE_CAPTION_TYPES.has(activeScene.type))
  );
  drawCaptionsLayer(ctx, data, timeSec, hideCaptions, activeScene);

  // Safe zones overlay (preview only)
  if (data.showSafeZones && !data.isExport) {
    drawSafeZonesOverlay(ctx, data);
  }
}
