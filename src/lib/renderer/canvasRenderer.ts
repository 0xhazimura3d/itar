import { buildTimedWords } from "../srt";
import type { BrandProfile, CaptionBeat, SceneItem, Storyboard, VideoPreviewInfo } from "../types";
import { isVideoFilename, type MediaCache } from "./mediaCache";

export interface RenderContextData {
  storyboard: Storyboard;
  profile: BrandProfile;
  width: number;
  height: number;
  fps: number;
  duration: number;
  resolveVisualUrl: (mediaFile: string | undefined) => string;
  resolveTextureUrl: (textureName: string | undefined) => string;
  /** Turns an absolute path into a local HTTP file URL (used for cached JPEG video frames) */
  resolveFileUrl?: (absPath: string) => string;
  isPlaying: boolean;
  playbackRate: number;
  showSafeZones: boolean;
  showSelectionGuides?: boolean;
  selectedSceneId?: string | null;
  selectedCaptionId?: string | null;
  showCoverFrame0?: boolean;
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

// Reusable offscreen compositing buffers for smooth scene transitions (zero per-frame allocations)
let prevTransitionCanvas: HTMLCanvasElement | null = null;
let nextTransitionCanvas: HTMLCanvasElement | null = null;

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

function getBodyFont(profile: BrandProfile, weight = 700, sizePx = 56): string {
  const list = [
    profile.typography?.bodyUi,
    profile.typography?.fallbackBodyUi,
    "IBM Plex Sans Arabic",
    "Amiri",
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

  if (activeScene.type === "media-slot") {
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

  const pushScene = (sc: SceneItem, sampleTime: number) => {
    let target = sc;
    if (
      sc.type === "brand-outro" &&
      (data.profile.layout === "cinematic-video" || data.profile.cinematic?.outroTransparentBg)
    ) {
      const prev = [...scenes].reverse().find((s) => s.start < sc.start && s.mediaFile);
      if (prev) target = prev;
    }
    if (!target.mediaFile) return;
    const url = data.resolveVisualUrl(target.mediaFile);
    if (!url) return;
    const absPath = data.resolveVisualPath?.(target.mediaFile) ?? "";
    const clipDur = data.mediaDurations?.[target.mediaFile];
    items.push({
      sceneId: target.id,
      mediaFile: target.mediaFile,
      absPath,
      url,
      isVideo: isVideoFilename(target.mediaFile),
      videoTimeSec: computeVideoLocalTime(target, sampleTime, clipDur)
    });
  };

  pushScene(active, timeSec);

  const transType = active.transition || "none";
  const transDur = Math.max(0.05, Math.min(active.transitionDuration ?? 0.35, (active.end - active.start) * 0.85));
  const localSec = timeSec - active.start;
  if (transType !== "none" && localSec >= 0 && localSec < transDur && resolvedIdx > 0) {
    const prevScene = scenes[resolvedIdx - 1];
    pushScene(prevScene, Math.min(prevScene.end - 0.001, timeSec));
  }

  return items;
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

function drawEvidenceBoardBackdrop(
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
      drawCoverSource(ctx, img.el, img.el.naturalWidth, img.el.naturalHeight, 0, 0, width, height);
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
}

function drawBrandCometLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  title: string,
  subtitle: string,
  profile: BrandProfile,
  animProgress = 1,
  extendStringsToTop = true
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const p = clamp(animProgress, 0, 1);
  const dropY = (1 - easeOutCubic(clamp(p / 0.45, 0, 1))) * -260;
  const cometP = easeOutCubic(clamp((p - 0.25) / 0.45, 0, 1));
  const subP = easeOutCubic(clamp((p - 0.55) / 0.4, 0, 1));

  // Hanging strings reaching to top of frame
  const topY = extendStringsToTop ? -y / Math.max(0.1, scale) - 20 : -110;
  ctx.strokeStyle = "rgba(239, 229, 221, 0.85)";
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  const stringXs = [-52, 0, 52];
  for (let i = 0; i < stringXs.length; i++) {
    const sx = stringXs[i];
    const bottomY = dropY - 12 + i * 6;
    ctx.beginPath();
    ctx.moveTo(sx, topY);
    ctx.lineTo(sx, bottomY);
    ctx.stroke();
  }

  // Diagonal golden comet
  if (cometP > 0.01) {
    const startX = 140;
    const startY = -58;
    const endX = lerp(startX, -98, cometP);
    const endY = lerp(startY, 24, cometP);

    const trailGrad = ctx.createLinearGradient(startX, startY, endX, endY);
    trailGrad.addColorStop(0, "rgba(245, 197, 24, 0)");
    trailGrad.addColorStop(0.5, "rgba(245, 166, 35, 0.55)");
    trailGrad.addColorStop(0.88, "rgba(255, 224, 102, 0.95)");
    trailGrad.addColorStop(1, "rgba(255, 252, 232, 1)");

    ctx.save();
    ctx.strokeStyle = trailGrad;
    ctx.lineWidth = 14;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // Glowing comet head
    const glow = ctx.createRadialGradient(endX, endY, 1, endX, endY, 28);
    glow.addColorStop(0, "rgba(255, 254, 240, 1)");
    glow.addColorStop(0.4, "rgba(255, 212, 66, 0.85)");
    glow.addColorStop(1, "rgba(245, 197, 24, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(endX, endY, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Main Arabic Brand Title
  ctx.save();
  ctx.translate(0, dropY);
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = getDisplayFont(profile, 700, 62);
  ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = "#F5EFE6";
  ctx.fillText(title || profile.nameAr || "المنتصرون", 0, 32);

  // Subtitle
  if (subtitle) {
    ctx.globalAlpha = subP;
    ctx.translate((1 - subP) * 90, 0);
    ctx.font = getBodyFont(profile, 700, 26);
    ctx.fillStyle = profile.color.accentPrimary || "#F5C518";
    ctx.shadowBlur = 12;
    ctx.fillText(subtitle, 0, 86);
  }
  ctx.restore();
  ctx.restore();
}

function resolveCachedVideoFrameImg(
  scene: SceneItem,
  data: RenderContextData,
  cache: MediaCache,
  timeSec: number
): HTMLImageElement | null {
  const perSceneImg = data.overrideVideoImages?.[scene.id];
  if (perSceneImg && perSceneImg.naturalWidth > 0) {
    return perSceneImg;
  }
  if (data.overrideVideoImage && data.overrideVideoImage.naturalWidth > 0) {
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
  for (let ahead = 1; ahead <= 4; ahead++) {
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
  const isCinematic = profile.layout === "cinematic-video";
  const sceneDur = Math.max(0.05, scene.end - scene.start);
  const progress = clamp((timeSec - scene.start) / sceneDur, 0, 1);

  const url = data.resolveVisualUrl(scene.mediaFile);
  const isVid = isVideoFilename(scene.mediaFile);

  ctx.fillStyle = profile.color.carbon || "#0C0C0B";
  ctx.fillRect(0, 0, width, height);

  // Ken Burns motion
  let kbScale = 1;
  let kbX = 0;
  let kbY = 0;
  switch (scene.motion || "zoom-in") {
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
          0,
          0,
          width,
          height,
          finalScale,
          finalX,
          finalY
        );
      } else if (scene.mediaFile && data.preparingVideos?.[scene.mediaFile]) {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(245, 197, 24, 0.78)";
        ctx.font = getMonoFont(profile, 700, isPortrait ? 30 : 24);
        ctx.fillText(`DECODING VIDEO PREVIEW: ${scene.mediaFile}...`, width / 2, height / 2);
      }
    } else {
      const img = cache.getImage(url);
      if (img?.loaded) {
        drawCoverSource(
          ctx,
          img.el,
          img.el.naturalWidth,
          img.el.naturalHeight,
          0,
          0,
          width,
          height,
          finalScale,
          finalX,
          finalY
        );
      }
    }
    ctx.restore();
  } else {
    // Clean visual placeholder card when slot has no media assigned yet
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, "#171920");
    grad.addColorStop(1, "#0e1015");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.strokeStyle = "rgba(245, 197, 24, 0.22)";
    ctx.setLineDash([14, 10]);
    ctx.lineWidth = 3;
    const pad = isPortrait ? 90 : 140;
    ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
    ctx.setLineDash([]);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(250, 244, 232, 0.45)";
    ctx.font = getMonoFont(profile, 700, isPortrait ? 34 : 28);
    ctx.fillText(`DROP MEDIA HERE • ${scene.id.toUpperCase()}`, width / 2, height / 2 - 40);

    if (scene.label || scene.cueText) {
      ctx.direction = "rtl";
      ctx.fillStyle = "rgba(250, 244, 232, 0.72)";
      ctx.font = getBodyFont(profile, 600, isPortrait ? 40 : 32);
      const lines = wrapTextLines(ctx, scene.cueText || scene.label || "", width - pad * 2.5).slice(0, 3);
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, width / 2, height / 2 + 30 + idx * (isPortrait ? 56 : 44));
      });
    }
    ctx.restore();
  }

  // Readability scrims
  const baseDim =
    typeof extraDimOpacity === "number"
      ? extraDimOpacity
      : typeof scene.props?.dimOpacity === "number"
      ? scene.props.dimOpacity
      : profile.cinematic?.scrimDimOpacity ?? 0.38;

  if (isCinematic) {
    ctx.fillStyle = `rgba(10, 10, 10, ${clamp(baseDim, 0, 0.92).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);

    // Top vignette for logo legibility
    const topH = isPortrait ? 460 : 240;
    const topGrad = ctx.createLinearGradient(0, 0, 0, topH);
    topGrad.addColorStop(0, "rgba(8, 8, 8, 0.56)");
    topGrad.addColorStop(0.55, "rgba(8, 8, 8, 0.18)");
    topGrad.addColorStop(1, "rgba(8, 8, 8, 0)");
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, width, topH);

    // Subtle center radial scrim
    const rad = ctx.createRadialGradient(
      width / 2,
      height / 2,
      width * 0.08,
      width / 2,
      height / 2,
      width * 0.65
    );
    rad.addColorStop(0, "rgba(8, 8, 8, 0.32)");
    rad.addColorStop(1, "rgba(8, 8, 8, 0)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, width, height);
  } else {
    const topH = isPortrait ? 420 : 220;
    const topGrad = ctx.createLinearGradient(0, 0, 0, topH);
    topGrad.addColorStop(0, "rgba(14, 14, 13, 0.72)");
    topGrad.addColorStop(1, "rgba(14, 14, 13, 0)");
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, width, topH);

    const botH = isPortrait ? 760 : 340;
    const botGrad = ctx.createLinearGradient(0, height - botH, 0, height);
    botGrad.addColorStop(0, "rgba(14, 14, 13, 0)");
    botGrad.addColorStop(0.45, "rgba(14, 14, 13, 0.5)");
    botGrad.addColorStop(1, "rgba(14, 14, 13, 0.9)");
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, height - botH, width, botH);
  }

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
    ctx.textBaseline = "middle";
    ctx.fillText(text, bx + boxW - 22, by + boxH / 2);
    if (num) {
      ctx.font = getMonoFont(profile, 700, 26);
      ctx.fillStyle = profile.color.accentPrimary || "#F5C518";
      ctx.textAlign = "left";
      ctx.fillText(num, bx + 18, by + boxH / 2);
    }
    ctx.restore();
  }
}

function drawPinnedPhotoScene(
  ctx: CanvasRenderingContext2D,
  scene: SceneItem,
  sceneIndex: number,
  data: RenderContextData,
  cache: MediaCache,
  timeSec: number
) {
  const { width, height, profile, storyboard } = data;
  const isPortrait = storyboard.format === "9x16";
  drawEvidenceBoardBackdrop(ctx, data, cache, false);

  const localSec = Math.max(0, timeSec - scene.start);
  const enter = easeOutCubic(clamp(localSec / 0.34, 0, 1));
  const tiltDeg = (sceneIndex % 2 === 0 ? -1 : 1) * (2.2 + (sceneIndex % 3) * 0.6);

  const cardW = isPortrait ? 830 : 940;
  const cardH = isPortrait ? 860 : 620;
  const cx = width / 2;
  const cy = isPortrait ? height * 0.45 : height * 0.48;

  ctx.save();
  ctx.translate(cx, cy + (1 - enter) * 70);
  ctx.rotate((tiltDeg * Math.PI) / 180);
  ctx.scale(lerp(0.92, 1, enter), lerp(0.92, 1, enter));
  ctx.globalAlpha = enter;

  // Polaroid drop shadow & cream paper frame
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 22;
  ctx.fillStyle = profile.color.paperCard || "#FAF5E8";
  drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 10);
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Inner photo viewport
  const pad = 28;
  const captionArea = 104;
  const photoX = -cardW / 2 + pad;
  const photoY = -cardH / 2 + pad;
  const photoW = cardW - pad * 2;
  const photoH = cardH - pad - captionArea;

  ctx.save();
  ctx.beginPath();
  ctx.rect(photoX, photoY, photoW, photoH);
  ctx.clip();

  ctx.fillStyle = "#1c1816";
  ctx.fillRect(photoX, photoY, photoW, photoH);

  const url = data.resolveVisualUrl(scene.mediaFile);
  const userScale = Number(scene.props?.cropScale) || 1;
  const userX = Number(scene.props?.cropX) || 0;
  const userY = Number(scene.props?.cropY) || 0;
  const dur = Math.max(0.05, scene.end - scene.start);
  const progress = clamp(localSec / dur, 0, 1);
  const kb = scene.motion === "static" ? 1 : lerp(1.01, 1.08, progress);

  if (url) {
    if (isVideoFilename(scene.mediaFile)) {
      const frameImg = resolveCachedVideoFrameImg(scene, data, cache, timeSec);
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
          userScale,
          userX,
          userY
        );
      }
    } else {
      const img = cache.getImage(url);
      if (img?.loaded) {
        drawCoverSource(ctx, img.el, img.el.naturalWidth, img.el.naturalHeight, photoX, photoY, photoW, photoH, kb * userScale, userX, userY);
      }
    }
  }
  ctx.restore();

  // Red pushpin at top center
  const pinY = -cardH / 2 + 16;
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.arc(3, pinY + 5, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = profile.color.accentSecondary || "#C4222B";
  ctx.beginPath();
  ctx.arc(0, pinY, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.arc(-5, pinY - 5, 5, 0, Math.PI * 2);
  ctx.fill();

  // Caption line below photo
  const capText = String(scene.props?.caption || scene.label || "");
  if (capText) {
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = profile.color.inkOnLight || "#1E120D";
    ctx.font = getDisplayFont(profile, 700, 36);
    ctx.fillText(capText.slice(0, 46), 0, cardH / 2 - captionArea / 2 + 4);
  }
  ctx.restore();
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

  // Excerpt text with animated golden highlight bar
  const excerpt = String(scene.props?.excerpt || scene.cueText || scene.label || "");
  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.font = getDisplayFont(profile, 700, isPortrait ? 52 : 44);
  const lines = wrapTextLines(ctx, excerpt, cardW - 140);
  const startY = -((lines.length - 1) * 76) / 2;

  const sweep = easeOutCubic(clamp((localSec - 0.25) / 0.9, 0, 1));
  lines.forEach((ln, idx) => {
    const ly = startY + idx * 76;
    if (idx === Math.floor(lines.length / 2)) {
      const tw = ctx.measureText(ln).width;
      const hw = tw * sweep;
      ctx.fillStyle = "rgba(245, 197, 24, 0.55)";
      ctx.fillRect(cardW / 2 - 70 - hw, ly - 32, hw + 12, 62);
    }
    ctx.fillStyle = profile.color.inkOnLight || "#1E120D";
    ctx.fillText(ln, cardW / 2 - 70, ly);
  });

  if (scene.props?.source) {
    ctx.font = getBodyFont(profile, 600, 28);
    ctx.fillStyle = profile.color.inkOnLightMuted || "#76726A";
    ctx.textAlign = "left";
    ctx.fillText(String(scene.props.source), -cardW / 2 + 64, cardH / 2 - 52);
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
    ctx.fillStyle = accent;
    ctx.font = getMonoFont(profile, 700, isPortrait ? 180 : 160);
    ctx.fillText(String(scene.props?.statValue || "85%"), width / 2, height * 0.44);
    ctx.fillStyle = fg;
    ctx.font = getBodyFont(profile, 700, isPortrait ? 58 : 48);
    const lines = wrapTextLines(ctx, String(scene.props?.statLabel || scene.label || ""), width - 180);
    lines.forEach((ln, i) => ctx.fillText(ln, width / 2, height * 0.56 + i * 74));
  } else if (scene.type === "quote-card") {
    ctx.fillStyle = accent;
    ctx.font = getDisplayFont(profile, 700, 140);
    ctx.fillText("“", width / 2, height * 0.34);
    ctx.fillStyle = fg;
    ctx.font = getDisplayFont(profile, 700, isPortrait ? 60 : 50);
    const lines = wrapTextLines(ctx, String(scene.props?.quote || scene.cueText || scene.label || ""), width - 180);
    lines.forEach((ln, i) => ctx.fillText(ln, width / 2, height * 0.46 + i * 82));
    if (scene.props?.author) {
      ctx.fillStyle = accent;
      ctx.font = getBodyFont(profile, 600, 34);
      ctx.fillText(`— ${scene.props.author}`, width / 2, height * 0.46 + lines.length * 82 + 40);
    }
  } else {
    // hook-title, board-intro, dossier-card, comparison-split, outro-cta
    const kicker = String(scene.props?.kicker || storyboard.meta?.seriesTitle || "");
    const title = String(scene.props?.title || scene.label || scene.cueText || storyboard.slug);
    const subtitle = String(scene.props?.subtitle || scene.props?.ctaText || "");

    if (kicker) {
      ctx.fillStyle = accent;
      ctx.font = getBodyFont(profile, 700, isPortrait ? 38 : 30);
      ctx.fillText(kicker, width / 2, height * 0.36);
    }

    ctx.fillStyle = fg;
    ctx.font = getDisplayFont(profile, 700, isPortrait ? 78 : 66);
    const lines = wrapTextLines(ctx, title, width - 180).slice(0, 4);
    const baseY = height * 0.47 - ((lines.length - 1) * 96) / 2;
    lines.forEach((ln, i) => ctx.fillText(ln, width / 2, baseY + i * 96));

    if (subtitle) {
      ctx.fillStyle = muted;
      ctx.font = getBodyFont(profile, 600, isPortrait ? 40 : 32);
      ctx.fillText(subtitle, width / 2, baseY + lines.length * 96 + 44);
    }
  }

  ctx.restore();
}

function drawCaptionsLayer(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  timeSec: number,
  hidden: boolean
) {
  const { width, height, profile, storyboard } = data;
  const cap = profile.captions;
  const isPortrait = storyboard.format === "9x16";

  const coverTitle = data.showCoverFrame0 && timeSec < 0.04 ? (storyboard.meta?.seriesTitle || "").trim() : "";
  if (hidden && !coverTitle) return;
  if (!coverTitle && (!storyboard.settings.enableCaptions || !storyboard.captions.length)) return;

  const style = cap.style || "cinematic-center";
  const baseFontSize = isPortrait ? cap.fontSize9x16 || 60 : cap.fontSize16x9 || 42;

  if (coverTitle) {
    ctx.save();
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = getBodyFont(profile, 700, isPortrait ? 88 : 64);
    ctx.fillStyle = cap.pillText || "#FAF4E8";
    ctx.shadowColor = "rgba(0,0,0,0.88)";
    ctx.shadowBlur = 24;
    const lines = wrapTextLines(ctx, coverTitle, width - 160);
    const y0 = height / 2 - ((lines.length - 1) * 110) / 2;
    lines.forEach((ln, i) => ctx.fillText(ln, width / 2, y0 + i * 110));
    ctx.restore();
    return;
  }

  const active = storyboard.captions.find((c) => timeSec >= c.start && timeSec < c.end);
  const nearBeat =
    active ||
    (style === "torn-paper"
      ? storyboard.captions.find((c) => timeSec >= c.end && timeSec < c.end + 0.32)
      : undefined);

  if (!nearBeat) return;

  const fontSize = nearBeat.fontSizeOverride || baseFontSize;
  const offsetX = nearBeat.offsetX || 0;
  const offsetY = nearBeat.offsetY || 0;

  const localSec = timeSec - nearBeat.start;
  const remSec = nearBeat.end - timeSec;
  const enterP = easeOutCubic(clamp(localSec / 0.15, 0, 1));
  const exitP = active ? clamp(remSec / 0.09, 0, 1) : 1;
  const alpha = Math.min(enterP, exitP);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.direction = "rtl";

  if (style === "torn-paper") {
    const zone = isPortrait
      ? cap.zone9x16 || { top: 1410, left: 44, width: 992, height: 320 }
      : cap.zone16x9 || { top: height - 250, left: 220, width: width - 440, height: 185 };

    const cx = zone.left + zone.width / 2 + offsetX;
    const cy = zone.top + zone.height / 2 + offsetY;
    const stripW = zone.width;
    const stripH = isPortrait ? 250 : 148;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((-1.1 * Math.PI) / 180);

    // Torn-paper polygon
    ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = cap.pillBg || "#F4EBDA";
    ctx.beginPath();
    const halfW = stripW / 2;
    const halfH = stripH / 2;
    ctx.moveTo(-halfW, -halfH + 4);
    for (let x = -halfW + 30; x <= halfW; x += 34) {
      const jag = ((Math.abs(Math.round(x)) * 17) % 10) - 5;
      ctx.lineTo(x, -halfH + jag);
    }
    ctx.lineTo(halfW, halfH - 4);
    for (let x = halfW - 30; x >= -halfW; x -= 34) {
      const jag = ((Math.abs(Math.round(x)) * 13) % 10) - 5;
      ctx.lineTo(x, halfH + jag);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = "transparent";

    // Karaoke words inside paper strip
    const words =
      nearBeat.words && nearBeat.words.length > 0
        ? nearBeat.words
        : buildTimedWords(nearBeat.text, nearBeat.start, nearBeat.end);

    ctx.font = getBodyFont(profile, 700, fontSize);
    ctx.textBaseline = "middle";
    const gap = 16;
    const maxLineW = stripW - 92;

    // Group words into wrapped lines
    const wordLines: Array<typeof words> = [];
    let currentLine: typeof words = [];
    let lineW = 0;
    for (const w of words) {
      const ww = ctx.measureText(w.word).width + 20;
      if (currentLine.length > 0 && lineW + gap + ww > maxLineW) {
        wordLines.push(currentLine);
        currentLine = [w];
        lineW = ww;
      } else {
        currentLine.push(w);
        lineW += (currentLine.length > 1 ? gap : 0) + ww;
      }
    }
    if (currentLine.length) wordLines.push(currentLine);

    const lineStep = fontSize * 1.48;
    const startY = -((wordLines.length - 1) * lineStep) / 2;

    wordLines.forEach((wl, li) => {
      const widths = wl.map((w) => ctx.measureText(w.word).width + 20);
      const totalW = widths.reduce((a, b) => a + b, 0) + gap * (wl.length - 1);
      // RTL: draw from right to left
      let cursorX = totalW / 2;
      const ly = startY + li * lineStep;

      wl.forEach((w, wi) => {
        const ww = widths[wi];
        const wordCenterX = cursorX - ww / 2;
        const isCurrent = active && timeSec >= w.start && timeSec < w.end;
        const isSpoken = timeSec >= w.end;

        if (isCurrent) {
          ctx.fillStyle = cap.highlightBg || "#F5C518";
          drawRoundedRect(ctx, wordCenterX - ww / 2, ly - fontSize * 0.62, ww, fontSize * 1.24, 8);
          ctx.fill();
        }

        ctx.fillStyle = isCurrent
          ? cap.highlightText || "#1E120D"
          : isSpoken
          ? cap.pillText || "#1E120D"
          : cap.upcomingText || "#8B8074";
        ctx.textAlign = "center";
        ctx.fillText(w.word, wordCenterX, ly);
        cursorX -= ww + gap;
      });
    });

    ctx.restore();
    ctx.restore();
    return;
  }

  // Compute anchor center for cinematic-center / bold-stroke / editorial-pill
  const zone = isPortrait
    ? cap.zone9x16 || (style === "cinematic-center"
        ? { top: 620, left: 80, width: 920, height: 680 }
        : { top: 1090, left: 100, width: 880, height: 260 })
    : cap.zone16x9 || (style === "cinematic-center"
        ? { top: 340, left: 180, width: width - 360, height: 400 }
        : { top: height - 240, left: 192, width: width - 384, height: 140 });

  const cx = zone.left + zone.width / 2 + offsetX;
  const cy = zone.top + zone.height / 2 + offsetY + (1 - enterP) * 12;

  ctx.font = getBodyFont(profile, 700, fontSize);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const maxW = Math.max(240, zone.width - 40);
  const lines = wrapTextLines(ctx, nearBeat.text, maxW);
  const lineH = fontSize * (style === "cinematic-center" ? 1.44 : 1.32);
  const totalTextH = lines.length * lineH;

  if (style === "editorial-pill") {
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 120);
    const boxW = Math.min(zone.width, widest + 68);
    const boxH = totalTextH + 34;
    ctx.fillStyle = cap.pillBg || "rgba(20, 20, 19, 0.88)";
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 28;
    drawRoundedRect(ctx, cx - boxW / 2, cy - boxH / 2, boxW, boxH, 10);
    ctx.fill();
    ctx.shadowColor = "transparent";
    // Gold RTL start bar
    ctx.fillStyle = cap.highlightBg || "#F5C518";
    ctx.fillRect(cx + boxW / 2 - 7, cy - boxH / 2 + 4, 7, boxH - 8);
  }

  const startY = cy - ((lines.length - 1) * lineH) / 2;
  const hlWord = (nearBeat.highlight || "").trim();

  lines.forEach((ln, idx) => {
    const ly = startY + idx * lineH;
    if (style === "bold-stroke") {
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(8, fontSize * 0.18);
      ctx.strokeStyle = cap.strokeColor || "#141413";
      ctx.shadowColor = "rgba(0, 0, 0, 0.8)";
      ctx.shadowBlur = 14;
      ctx.strokeText(ln, cx, ly);
      ctx.fillStyle = cap.pillText || "#F4EFE6";
      ctx.fillText(ln, cx, ly);
    } else {
      ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
      ctx.shadowBlur = style === "cinematic-center" ? 22 : 8;
      ctx.shadowOffsetY = 3;
      if (hlWord && ln.includes(hlWord)) {
        // Draw word-by-word to tint the highlighted word cleanly in RTL
        const parts = ln.split(/\s+/);
        const spaceW = ctx.measureText(" ").width;
        const partWidths = parts.map((p) => ctx.measureText(p).width);
        const totalW = partWidths.reduce((a, b) => a + b, 0) + spaceW * (parts.length - 1);
        let curX = cx + totalW / 2;
        parts.forEach((word, pi) => {
          const pw = partWidths[pi];
          const isHl = word.includes(hlWord);
          ctx.fillStyle = isHl
            ? cap.highlightText || cap.highlightBg || "#F5C518"
            : cap.pillText || "#FAF4E8";
          ctx.textAlign = "right";
          ctx.fillText(word, curX, ly);
          curX -= pw + spaceW;
        });
        ctx.textAlign = "center";
      } else {
        ctx.fillStyle = cap.pillText || "#FAF4E8";
        ctx.fillText(ln, cx, ly);
      }
    }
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

function renderSingleScene(
  ctx: CanvasRenderingContext2D,
  scene: SceneItem,
  sceneIndex: number,
  data: RenderContextData,
  cache: MediaCache,
  timeSec: number
) {
  const { width, height, profile, storyboard } = data;
  const isPortrait = storyboard.format === "9x16";
  const isCinematic = profile.layout === "cinematic-video";
  const scenes = storyboard.scenes;

  if (scene.type === "brand-outro") {
    const localSec = Math.max(0, timeSec - scene.start);
    const outroTransparent = isCinematic || Boolean(profile.cinematic?.outroTransparentBg);
    if (outroTransparent) {
      const prevMedia = [...scenes]
        .reverse()
        .find((s) => s.start < scene.start && s.mediaFile);
      const blend = easeOutCubic(clamp(localSec / 0.45, 0, 1));
      const dim = lerp(
        profile.cinematic?.scrimDimOpacity ?? 0.38,
        profile.cinematic?.outroDimOpacity ?? 0.55,
        blend
      );
      const blur = lerp(0, profile.cinematic?.outroBlurPx ?? 4, blend);
      if (prevMedia) {
        drawMediaScene(ctx, prevMedia, data, cache, timeSec, dim, blur);
      }
    } else {
      drawEvidenceBoardBackdrop(ctx, data, cache, true);
    }

    const animP = clamp(localSec / 2.0, 0, 1);
    drawBrandCometLogo(
      ctx,
      width / 2,
      height * 0.47,
      isPortrait ? 1.55 : 1.4,
      storyboard.meta?.brandTitle || profile.nameAr || profile.name,
      storyboard.meta?.brandSubtitle || profile.taglineAr || profile.handle || "",
      profile,
      animP,
      true
    );
  } else if (scene.type === "media-slot") {
    drawMediaScene(ctx, scene, data, cache, timeSec);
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
  const { width, height, profile, storyboard, duration } = data;
  const isPortrait = storyboard.format === "9x16";
  const isCinematic = profile.layout === "cinematic-video";
  const isEvidence = profile.layout === "evidence-board";

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = profile.color.carbon || "#0C0C0B";
  ctx.fillRect(0, 0, width, height);

  const scenes = storyboard.scenes;
  const sceneIdx = scenes.findIndex((s) => timeSec >= s.start && timeSec < s.end);
  const activeScene =
    sceneIdx !== -1 ? scenes[sceneIdx] : scenes.length > 0 ? scenes[scenes.length - 1] : null;
  const resolvedIdx = sceneIdx !== -1 ? sceneIdx : Math.max(0, scenes.length - 1);

  if (activeScene) {
    const transType = activeScene.transition || "none";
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

  // Persistent Cinematic Top-Center Logo (except during brand-outro)
  if (isCinematic && profile.cinematic?.showTopLogo && activeScene?.type !== "brand-outro") {
    const pct = isPortrait
      ? profile.cinematic.topLogoWidthPct9x16 ?? 23
      : profile.cinematic.topLogoWidthPct16x9 ?? 12;
    const logoScale = (pct / 23) * (isPortrait ? 0.66 : 0.56);
    drawBrandCometLogo(
      ctx,
      width / 2,
      isPortrait ? 112 : 68,
      logoScale,
      storyboard.meta?.brandTitle || profile.nameAr || "",
      storyboard.meta?.brandSubtitle || profile.taglineAr || "",
      profile,
      1,
      true
    );
  }

  // Evidence Board persistent progress bar & top badge
  if (isEvidence && profile.board?.showProgressBar && activeScene?.type !== "brand-outro") {
    const prog = clamp(timeSec / Math.max(0.1, duration), 0, 1);
    const barW = width - 120;
    const barY = isPortrait ? 1850 : height - 46;
    ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
    drawRoundedRect(ctx, 60, barY, barW, 8, 4);
    ctx.fill();
    ctx.fillStyle = profile.color.accentPrimary || "#F5C518";
    drawRoundedRect(ctx, 60, barY, Math.max(8, barW * prog), 8, 4);
    ctx.fill();
  }

  // Captions layer
  const hideCaptions = Boolean(
    activeScene && (activeScene.hideCaptions || AUTO_HIDE_CAPTION_TYPES.has(activeScene.type))
  );
  drawCaptionsLayer(ctx, data, timeSec, hideCaptions);

  // Safe zones overlay (preview only)
  if (data.showSafeZones && !data.isExport) {
    drawSafeZonesOverlay(ctx, data);
  }
}
