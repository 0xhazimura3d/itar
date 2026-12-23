import { DEFAULT_EVIDENCE_WALL_CONFIG } from "../profileModel";
import type {
  BrandProfile,
  EvidenceWallPattern,
  EvidenceWallSurface,
  ProfileEvidenceWallConfig,
  SceneItem
} from "../types";
import { fillTextCenteredY } from "./arabicText";
import type { RenderContextData } from "./canvasRenderer";
import { getImageDrawable, isVideoFilename, type MediaCache } from "./mediaCache";

export interface WallNode {
  index: number;
  sceneIndex: number;
  scene: SceneItem;
  wx: number;
  wy: number;
  deg: number;
  cardW: number;
  cardH: number;
  pinX: number;
  pinY: number;
}

export interface WallLink {
  from: WallNode;
  to: WallNode;
  isPrimary: boolean;
  stepIndex: number; // node index that activates this link in draw-live mode
}

export interface WallCameraState {
  x: number;
  y: number;
  zoom: number;
  rollRad: number;
  activeNodeIndex: number;
  travelProgress: number; // 0..1 while traveling into activeNodeIndex, 1 while dwelling
  inTravel: boolean;
  isOutroOverview: boolean;
}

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

function seededRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function isRtlText(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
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

function drawCoverImage(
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
  if (!srcW || !srcH) return;
  const coverScale = Math.max(destW / srcW, destH / srcH) * Math.max(0.25, scale);
  const drawW = srcW * coverScale;
  const drawH = srcH * coverScale;
  const dx = destX + (destW - drawW) / 2 + offsetX;
  const dy = destY + (destH - drawH) / 2 + offsetY;
  ctx.drawImage(source, dx, dy, drawW, drawH);
}

function resolveWallConfig(profile: BrandProfile): ProfileEvidenceWallConfig {
  return {
    ...DEFAULT_EVIDENCE_WALL_CONFIG,
    ...(profile.framing?.wall || {})
  };
}

/**
 * Deterministically arranges all non-outro storyboard scenes on a 2D virtual evidence wall.
 * Supports zigzag, chronological timeline, radial central web, and diagonal board patterns,
 * plus per-scene manual pin offsets (`scene.props.boardX` / `boardY`).
 */
export function computeEvidenceWallLayout(
  scenes: SceneItem[],
  format: "9x16" | "16x9",
  pattern: EvidenceWallPattern,
  baseTiltDeg = 3.2
): { nodes: WallNode[]; links: WallLink[] } {
  const isPortrait = format === "9x16";
  const cardW = isPortrait ? 740 : 780;
  const cardH = isPortrait ? 770 : 540;
  const tilt = clamp(Math.abs(baseTiltDeg || 3.2), 0, 7);

  const nodes: WallNode[] = [];
  let nodeIdx = 0;

  for (let sIdx = 0; sIdx < scenes.length; sIdx++) {
    const scene = scenes[sIdx];
    if (scene.type === "brand-outro") continue;

    const r1 = seededRand(nodeIdx * 13.7 + 1.3) - 0.5;
    const r2 = seededRand(nodeIdx * 29.1 + 7.9) - 0.5;
    const r3 = seededRand(nodeIdx * 43.3 + 2.1) - 0.5;

    let wx = 0;
    let wy = 0;

    if (pattern === "timeline") {
      wx = nodeIdx * (cardW * 1.38) + r1 * 80;
      wy = (nodeIdx % 2 === 0 ? -1 : 1) * (cardH * 0.28) + r2 * 90;
    } else if (pattern === "web") {
      if (nodeIdx === 0) {
        wx = 0;
        wy = 0;
      } else {
        const ring = Math.floor((nodeIdx - 1) / 6);
        const posInRing = (nodeIdx - 1) % 6;
        const angle = (posInRing / 6) * Math.PI * 2 + ring * 0.52 - Math.PI * 0.35;
        const rx = (cardW * 1.48) * (1 + ring * 0.88);
        const ry = (cardH * 1.28) * (1 + ring * 0.88);
        wx = Math.cos(angle) * rx + r1 * 90;
        wy = Math.sin(angle) * ry + r2 * 90;
      }
    } else if (pattern === "diagonal") {
      const stepX = cardW * 1.28;
      const stepY = cardH * 0.62;
      wx = nodeIdx * stepX + r1 * 70;
      wy = -nodeIdx * stepY + (nodeIdx % 2 === 0 ? 110 : -110) + r2 * 70;
    } else {
      // "zigzag" (classic investigative wall snaking right & alternating up/down)
      const stepX = cardW * 1.32;
      const bandY = cardH * 0.56;
      wx = nodeIdx * stepX + r1 * 85;
      wy = (nodeIdx % 2 === 0 ? -bandY : bandY) + r2 * 95;
    }

    // Apply optional per-scene Inspector manual offset
    wx += Number(scene.props?.boardX) || 0;
    wy += Number(scene.props?.boardY) || 0;

    const sign = nodeIdx % 2 === 0 ? -1 : 1;
    const deg = tilt > 0.05 ? sign * (tilt * 0.55 + Math.abs(r3) * tilt * 0.9) : 0;

    // Exact world-space position of the 3D pushpin at top-center of rotated card
    const pinLocalY = -cardH / 2 + (isPortrait ? 20 : 16);
    const rad = (deg * Math.PI) / 180;
    const pinX = wx - Math.sin(rad) * pinLocalY;
    const pinY = wy + Math.cos(rad) * pinLocalY;

    nodes.push({
      index: nodeIdx,
      sceneIndex: sIdx,
      scene,
      wx,
      wy,
      deg,
      cardW,
      cardH,
      pinX,
      pinY
    });
    nodeIdx++;
  }

  const links: WallLink[] = [];
  for (let i = 1; i < nodes.length; i++) {
    links.push({
      from: nodes[i - 1],
      to: nodes[i],
      isPrimary: true,
      stepIndex: i
    });
    // Cross-links for authentic conspiracy web feel
    if (pattern === "web" && i >= 2) {
      links.push({
        from: nodes[0],
        to: nodes[i],
        isPrimary: false,
        stepIndex: i
      });
    } else if (i >= 2 && i % 2 === 0) {
      links.push({
        from: nodes[i - 2],
        to: nodes[i],
        isPrimary: false,
        stepIndex: i
      });
    }
  }

  return { nodes, links };
}

/**
 * Computes smooth deterministic virtual 2D camera state `(x, y, zoom, roll)` at `timeSec`.
 */
export function computeWallCamera(
  nodes: WallNode[],
  allScenes: SceneItem[],
  timeSec: number,
  width: number,
  height: number,
  wall: ProfileEvidenceWallConfig,
  isPlayingOrExport: boolean
): WallCameraState {
  if (nodes.length === 0) {
    return {
      x: 0,
      y: 0,
      zoom: 1,
      rollRad: 0,
      activeNodeIndex: 0,
      travelProgress: 1,
      inTravel: false,
      isOutroOverview: false
    };
  }

  const activeSceneIdx = allScenes.findIndex((s) => timeSec >= s.start && timeSec < s.end);
  const activeScene =
    activeSceneIdx !== -1
      ? allScenes[activeSceneIdx]
      : allScenes[allScenes.length - 1] ?? null;

  // Brand Outro: pull back from last clue to reveal the full connected board web!
  if (activeScene?.type === "brand-outro") {
    const last = nodes[nodes.length - 1];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.wx - n.cardW * 0.65);
      maxX = Math.max(maxX, n.wx + n.cardW * 0.65);
      minY = Math.min(minY, n.wy - n.cardH * 0.65);
      maxY = Math.max(maxY, n.wy + n.cardH * 0.65);
    }
    const spanW = Math.max(1200, maxX - minX);
    const spanH = Math.max(1000, maxY - minY);
    const fitZoom = clamp(Math.min((width * 0.9) / spanW, (height * 0.78) / spanH), 0.24, 0.72);
    const overviewX = (minX + maxX) / 2;
    const overviewY = (minY + maxY) / 2;
    const localSec = Math.max(0, timeSec - activeScene.start);
    const p = easeInOutCubic(clamp(localSec / 1.1, 0, 1));
    return {
      x: lerp(last.wx, overviewX, p),
      y: lerp(last.wy, overviewY, p),
      zoom: lerp(1, fitZoom, p),
      rollRad: 0,
      activeNodeIndex: nodes.length - 1,
      travelProgress: 1,
      inTravel: false,
      isOutroOverview: true
    };
  }

  // Locate active node corresponding to current scene (or nearest prior node)
  let nodeIdx = nodes.findIndex((n) => timeSec >= n.scene.start && timeSec < n.scene.end);
  if (nodeIdx === -1) {
    nodeIdx = nodes.length - 1;
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].scene.start <= timeSec) nodeIdx = i;
    }
  }

  const cur = nodes[nodeIdx];
  const localSec = Math.max(0, timeSec - cur.scene.start);
  const sceneDur = Math.max(0.1, cur.scene.end - cur.scene.start);
  const travelSec = clamp(
    Math.min(wall.cameraTravelSec ?? 0.8, sceneDur * 0.55),
    0.2,
    2.2
  );
  const pullbackZoom = clamp(wall.cameraPullback ?? 0.72, 0.48, 0.96);
  const focusZoom = clamp(wall.focusZoom ?? 1.05, 1.0, 1.2);

  // Scene 0 optional dramatic zoom-in from a wider view of the board
  if (nodeIdx === 0 && wall.showIntroOverview && isPlayingOrExport && localSec < Math.min(1.15, sceneDur * 0.45)) {
    const introDur = Math.min(1.15, sceneDur * 0.45);
    const p = easeOutCubic(clamp(localSec / introDur, 0, 1));
    const peekTarget = nodes.length > 1 ? nodes[1] : cur;
    const startX = lerp(cur.wx, peekTarget.wx, 0.32);
    const startY = lerp(cur.wy, peekTarget.wy, 0.32);
    return {
      x: lerp(startX, cur.wx, p),
      y: lerp(startY, cur.wy, p),
      zoom: lerp(Math.min(0.64, pullbackZoom), 1.0, p),
      rollRad: lerp(-0.015, 0, p),
      activeNodeIndex: 0,
      travelProgress: p,
      inTravel: true,
      isOutroOverview: false
    };
  }

  // Pin-to-pin travel glide: zoom out -> pan along red thread -> settle onto next clue!
  if (nodeIdx > 0 && localSec < travelSec) {
    const prev = nodes[nodeIdx - 1];
    const rawP = clamp(localSec / travelSec, 0, 1);
    const p = easeInOutCubic(rawP);
    const arcPullback = Math.sin(rawP * Math.PI);
    const startZoom = lerp(focusZoom, 1.0, p);
    const zoom = lerp(startZoom, pullbackZoom, arcPullback);
    const dirSign = cur.wx >= prev.wx ? 1 : -1;
    const rollRad = dirSign * arcPullback * 0.014;
    return {
      x: lerp(prev.wx, cur.wx, p),
      y: lerp(prev.wy, cur.wy, p),
      zoom,
      rollRad,
      activeNodeIndex: nodeIdx,
      travelProgress: rawP,
      inTravel: true,
      isOutroOverview: false
    };
  }

  // Dwelling on focused clue: gentle documentary Ken Burns zoom-in + subtle drift
  const dwellStart = nodeIdx > 0 ? travelSec : 0;
  const dwellSpan = Math.max(0.1, sceneDur - dwellStart);
  const dwellP = clamp((localSec - dwellStart) / dwellSpan, 0, 1);
  const isStatic = cur.scene.motion === "static";
  const zoom = isStatic ? 1.0 : lerp(1.0, focusZoom, dwellP);
  const driftX = isStatic ? 0 : Math.sin(dwellP * Math.PI * 0.7) * (nodeIdx % 2 === 0 ? 12 : -12);
  const driftY = isStatic ? 0 : lerp(4, -10, dwellP);

  return {
    x: cur.wx + driftX,
    y: cur.wy + driftY,
    zoom,
    rollRad: 0,
    activeNodeIndex: nodeIdx,
    travelProgress: 1,
    inTravel: false,
    isOutroOverview: false
  };
}

// ============================================================================
// Offscreen Sprite & Tile Caches (Zero Per-Frame ShadowBlur -> Blazing Fast!)
// ============================================================================

const boardTileCache = new Map<string, HTMLCanvasElement>();
const wallCardSpriteCache = new Map<string, { canvas: HTMLCanvasElement; pad: number }>();
const wallVignetteCache = new Map<string, HTMLCanvasElement>();
const wallPinSpriteCache = new Map<string, { canvas: HTMLCanvasElement; pad: number }>();

export function clearEvidenceWallCaches() {
  boardTileCache.clear();
  wallCardSpriteCache.clear();
  wallVignetteCache.clear();
  wallPinSpriteCache.clear();
}

function makeOffscreen(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

function getBoardTile(
  surface: EvidenceWallSurface,
  profile: BrandProfile,
  data: RenderContextData,
  cache: MediaCache
): HTMLCanvasElement | null {
  const realTexName =
    surface === "cork"
      ? "tex_corkboard_real.jpg"
      : surface === "dark-slate"
        ? "tex_noir_concrete_slate.jpg"
        : profile.background?.texture || "";
  const texUrl = realTexName ? data.resolveTextureUrl(realTexName) : "";
  const texEntry = texUrl ? cache.getImage(texUrl) : null;
  const texLoaded = texEntry?.loaded ? 1 : 0;
  const key = `${surface}|${profile.color.carbon}|${profile.color.carbonElevated}|${texUrl}|${texLoaded}`;
  const existing = boardTileCache.get(key);
  if (existing) return existing;

  const size = 512;
  const c = makeOffscreen(size, size);
  const ctx = c?.getContext("2d");
  if (!c || !ctx) return null;

  if (surface === "cork") {
    if (texEntry?.loaded) {
      // Real CC0 photographed corkboard material!
      const d = getImageDrawable(texEntry);
      drawCoverImage(ctx, d.source, d.width, d.height, 0, 0, size, size);
      // Slight warm studio balance so Polaroids pop crisply
      ctx.fillStyle = "rgba(42, 24, 10, 0.14)";
      ctx.fillRect(0, 0, size, size);
    } else {
      // Fallback procedural cork while real photo loads
      ctx.fillStyle = "#8C623D";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 420; i++) {
        const x = seededRand(i * 3.1) * size;
        const y = seededRand(i * 7.7 + 4) * size;
        const r = 6 + seededRand(i * 11.3) * 26;
        const tone = seededRand(i * 5.9);
        ctx.fillStyle =
          tone < 0.35
            ? "rgba(74, 46, 24, 0.22)"
            : tone < 0.72
              ? "rgba(166, 122, 78, 0.22)"
              : "rgba(196, 152, 104, 0.16)";
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (surface === "crimson-board") {
    const base = profile.color.carbon || "#4B0C13";
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);
    // Subtle ribbed crimson investigation wall
    ctx.fillStyle = "rgba(255, 232, 232, 0.035)";
    for (let x = 0; x < size; x += 16) ctx.fillRect(x, 0, 2, size);
    ctx.fillStyle = "rgba(0, 0, 0, 0.12)";
    for (let x = 2; x < size; x += 16) ctx.fillRect(x, 0, 2, size);
    // Faint grid hairlines
    ctx.strokeStyle = "rgba(250, 244, 232, 0.045)";
    ctx.lineWidth = 1;
    for (let g = 0; g < size; g += 128) {
      ctx.beginPath();
      ctx.moveTo(g + 0.5, 0);
      ctx.lineTo(g + 0.5, size);
      ctx.moveTo(0, g + 0.5);
      ctx.lineTo(size, g + 0.5);
      ctx.stroke();
    }
  } else if (surface === "profile-bg") {
    ctx.fillStyle = profile.color.carbon || "#141720";
    ctx.fillRect(0, 0, size, size);
    if (texEntry?.loaded) {
      const d = getImageDrawable(texEntry);
      drawCoverImage(ctx, d.source, d.width, d.height, 0, 0, size, size);
    } else {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
      ctx.lineWidth = 1;
      for (let g = 0; g < size; g += 128) {
        ctx.beginPath();
        ctx.moveTo(g + 0.5, 0);
        ctx.lineTo(g + 0.5, size);
        ctx.moveTo(0, g + 0.5);
        ctx.lineTo(size, g + 0.5);
        ctx.stroke();
      }
    }
  } else {
    // "dark-slate" detective tactical wall (uses real photographed concrete-slate texture when loaded!)
    ctx.fillStyle = "#141821";
    ctx.fillRect(0, 0, size, size);
    if (texEntry?.loaded) {
      const d = getImageDrawable(texEntry);
      ctx.save();
      ctx.globalAlpha = 0.28;
      drawCoverImage(ctx, d.source, d.width, d.height, 0, 0, size, size);
      ctx.restore();
    }
    // Subtle architectural grid + crosshairs
    ctx.strokeStyle = "rgba(226, 232, 240, 0.055)";
    ctx.lineWidth = 1;
    for (let g = 0; g < size; g += 128) {
      ctx.beginPath();
      ctx.moveTo(g + 0.5, 0);
      ctx.lineTo(g + 0.5, size);
      ctx.moveTo(0, g + 0.5);
      ctx.lineTo(size, g + 0.5);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(245, 197, 24, 0.12)";
    ctx.lineWidth = 1.5;
    for (let gx = 64; gx < size; gx += 128) {
      for (let gy = 64; gy < size; gy += 128) {
        ctx.beginPath();
        ctx.moveTo(gx - 7, gy);
        ctx.lineTo(gx + 7, gy);
        ctx.moveTo(gx, gy - 7);
        ctx.lineTo(gx, gy + 7);
        ctx.stroke();
      }
    }
  }

  if (boardTileCache.size >= 8) {
    const first = boardTileCache.keys().next().value;
    if (first) boardTileCache.delete(first);
  }
  boardTileCache.set(key, c);
  return c;
}

function getWallVignette(width: number, height: number): HTMLCanvasElement | null {
  const key = `${width}x${height}`;
  const existing = wallVignetteCache.get(key);
  if (existing) return existing;
  const c = makeOffscreen(width, height);
  const ctx = c?.getContext("2d");
  if (!c || !ctx) return null;
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.42,
    Math.min(width, height) * 0.22,
    width * 0.5,
    height * 0.46,
    Math.max(width, height) * 0.78
  );
  grad.addColorStop(0, "rgba(0, 0, 0, 0)");
  grad.addColorStop(0.65, "rgba(0, 0, 0, 0.18)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0.62)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  wallVignetteCache.set(key, c);
  return c;
}

function getPushpinSprite(radius: number, color: string): { canvas: HTMLCanvasElement; pad: number } | null {
  const key = `${Math.round(radius * 2)}|${color}`;
  const existing = wallPinSpriteCache.get(key);
  if (existing) return existing;
  const pad = Math.ceil(radius * 2.4) + 4;
  const c = makeOffscreen(pad * 2, pad * 2);
  const ctx = c?.getContext("2d");
  if (!c || !ctx) return null;

  ctx.translate(pad, pad);
  // Cast shadow
  ctx.save();
  ctx.translate(radius * 0.36, radius * 0.48);
  ctx.scale(1.18, 0.88);
  const sh = ctx.createRadialGradient(0, 0, radius * 0.15, 0, 0, radius * 1.15);
  sh.addColorStop(0, "rgba(0,0,0,0.55)");
  sh.addColorStop(0.65, "rgba(0,0,0,0.24)");
  sh.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Outer plastic collar
  const flange = ctx.createRadialGradient(-radius * 0.22, -radius * 0.25, radius * 0.1, 0, 0, radius);
  flange.addColorStop(0, "#F4434A");
  flange.addColorStop(0.65, color);
  flange.addColorStop(1, "#5C090E");
  ctx.fillStyle = flange;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  // Raised glossy cap
  const hx = -radius * 0.1;
  const hy = -radius * 0.14;
  const hr = radius * 0.72;
  const dome = ctx.createRadialGradient(hx - hr * 0.34, hy - hr * 0.36, hr * 0.08, hx, hy, hr);
  dome.addColorStop(0, "#FF8585");
  dome.addColorStop(0.32, "#E82B33");
  dome.addColorStop(0.8, "#B4131B");
  dome.addColorStop(1, "#690A10");
  ctx.fillStyle = dome;
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.fill();

  // Glossy specular highlight
  ctx.fillStyle = "rgba(255, 255, 255, 0.74)";
  ctx.beginPath();
  ctx.ellipse(hx - hr * 0.28, hy - hr * 0.3, hr * 0.26, hr * 0.16, -Math.PI / 5, 0, Math.PI * 2);
  ctx.fill();

  const res = { canvas: c, pad };
  wallPinSpriteCache.set(key, res);
  return res;
}

function drawStickyNote(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  profile: BrandProfile,
  tiltDeg: number
) {
  const noteW = 166;
  const noteH = 92;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((tiltDeg * Math.PI) / 180);

  // Soft shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
  ctx.fillRect(-noteW / 2 + 5, -noteH / 2 + 8, noteW, noteH);

  // Yellow sticky paper gradient
  const grad = ctx.createLinearGradient(0, -noteH / 2, 0, noteH / 2);
  grad.addColorStop(0, "#F9E682");
  grad.addColorStop(1, "#EED158");
  ctx.fillStyle = grad;
  ctx.fillRect(-noteW / 2, -noteH / 2, noteW, noteH);

  // Top tape strip
  ctx.fillStyle = "rgba(255, 255, 255, 0.38)";
  ctx.fillRect(-28, -noteH / 2 - 7, 56, 16);

  ctx.direction = isRtlText(text) ? "rtl" : "ltr";
  ctx.textAlign = "center";
  ctx.fillStyle = "#291E0B";
  const fontFam = profile.typography?.bodyUi || "Cairo";
  ctx.font = `700 24px "${fontFam}", "Tajawal", "Amiri", "IBM Plex Sans Arabic", sans-serif`;
  fillTextCenteredY(ctx, text.slice(0, 22), 0, 4, 24, noteW - 22);
  ctx.restore();
}

function buildWallCardSprite(
  node: WallNode,
  data: RenderContextData,
  cache: MediaCache,
  wall: ProfileEvidenceWallConfig
): { canvas: HTMLCanvasElement; pad: number } | null {
  const { profile, storyboard } = data;
  const isPortrait = storyboard.format === "9x16";
  const { cardW, cardH, scene } = node;
  const isVid = isVideoFilename(scene.mediaFile);
  const url = data.resolveVisualUrl(scene.mediaFile);
  const imgEntry = !isVid && url ? cache.getImage(url) : null;
  const imgLoaded = imgEntry?.loaded ? 1 : 0;

  const paperBg = profile.color.paperCard || "#FAF5E8";
  const dateBadge = String(scene.props?.dateBadge || "").trim();
  const stickyText = String(scene.props?.stickyNote || dateBadge || `#${String(node.index + 1).padStart(2, "0")}`).trim();
  const chinText = String(scene.props?.caption || scene.label || "").trim();
  const userScale = Number(scene.props?.cropScale) || 1;
  const userX = Number(scene.props?.cropX) || 0;
  const userY = Number(scene.props?.cropY) || 0;

  const spriteKey = [
    node.index,
    scene.id,
    scene.type,
    scene.mediaFile || "",
    isVid ? "vid" : imgLoaded,
    cardW,
    cardH,
    paperBg,
    wall.showStickyNotes ? stickyText : "",
    chinText,
    userScale.toFixed(2),
    Math.round(userX),
    Math.round(userY),
    wall.threadColor
  ].join("|");

  const existing = wallCardSpriteCache.get(spriteKey);
  if (existing) return existing;

  const pad = 88;
  const off = makeOffscreen(cardW + pad * 2, cardH + pad * 2);
  const ctx = off?.getContext("2d");
  if (!off || !ctx) return null;

  ctx.translate(cardW / 2 + pad, cardH / 2 + pad);

  // 1. Soft Polaroid drop shadow (computed ONCE per card sprite!)
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.56)";
  ctx.shadowBlur = 38;
  ctx.shadowOffsetX = 4;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = paperBg;
  drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 6);
  ctx.fill();
  ctx.restore();

  // 2. Archival paper sheen & hairline border
  ctx.save();
  drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 6);
  const sheen = ctx.createLinearGradient(0, -cardH / 2, 0, cardH / 2);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0.30)");
  sheen.addColorStop(0.5, "rgba(255, 250, 240, 0)");
  sheen.addColorStop(1, "rgba(118, 92, 62, 0.16)");
  ctx.fillStyle = sheen;
  ctx.fill();
  ctx.strokeStyle = "rgba(38, 26, 16, 0.22)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // 3. Inner photo viewport (or archival dossier note for non-media scenes)
  const sidePad = isPortrait ? 26 : 22;
  const topPad = isPortrait ? 34 : 26;
  const chinH = isPortrait ? 90 : 66;
  const photoX = -cardW / 2 + sidePad;
  const photoY = -cardH / 2 + topPad;
  const photoW = cardW - sidePad * 2;
  const photoH = cardH - topPad - chinH;

  ctx.save();
  ctx.beginPath();
  ctx.rect(photoX, photoY, photoW, photoH);
  ctx.clip();

  if (scene.mediaFile && !isVid) {
    ctx.fillStyle = "#141210";
    ctx.fillRect(photoX, photoY, photoW, photoH);
    if (imgEntry?.loaded) {
      const d = getImageDrawable(imgEntry);
      drawCoverImage(ctx, d.source, d.width, d.height, photoX, photoY, photoW, photoH, userScale, userX, userY);
    }
  } else if (!scene.mediaFile) {
    // Styled lined archival dossier card for text/quote/stat/document scenes
    ctx.fillStyle = "#F3E8D2";
    ctx.fillRect(photoX, photoY, photoW, photoH);
    ctx.strokeStyle = "rgba(40, 28, 18, 0.09)";
    ctx.lineWidth = 1.5;
    for (let y = photoY + 72; y < photoY + photoH - 20; y += 54) {
      ctx.beginPath();
      ctx.moveTo(photoX + 24, y);
      ctx.lineTo(photoX + photoW - 24, y);
      ctx.stroke();
    }
    const bodyTxt = String(
      scene.props?.excerpt || scene.props?.quote || scene.props?.headline || scene.cueText || scene.label || `EVIDENCE #${node.index + 1}`
    ).trim();
    const bodySize = isPortrait ? 44 : 36;
    ctx.direction = isRtlText(bodyTxt) ? "rtl" : "ltr";
    ctx.textAlign = "center";
    ctx.fillStyle = "#1E140E";
    const disp = profile.typography?.displayAr || "Amiri";
    ctx.font = `700 ${bodySize}px "${disp}", "Amiri", "Cairo", serif`;
    // Simple 3-line wrap
    const words = bodyTxt.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let curLine = "";
    for (const w of words) {
      const cand = curLine ? `${curLine} ${w}` : w;
      if (ctx.measureText(cand).width <= photoW - 64) curLine = cand;
      else {
        if (curLine) lines.push(curLine);
        curLine = w;
      }
      if (lines.length >= 4) break;
    }
    if (curLine && lines.length < 4) lines.push(curLine);
    const lh = isPortrait ? 60 : 50;
    const sy = photoY + photoH / 2 - ((lines.length - 1) * lh) / 2;
    lines.forEach((ln, idx) => fillTextCenteredY(ctx, ln, 0, sy + idx * lh, bodySize, photoW - 56));
  } else {
    // Video placeholder base (live video frame is drawn on top during render)
    ctx.fillStyle = "#141210";
    ctx.fillRect(photoX, photoY, photoW, photoH);
  }

  // Subtle recessed inner vignette
  const vig = ctx.createRadialGradient(
    photoX + photoW / 2,
    photoY + photoH / 2,
    Math.min(photoW, photoH) * 0.34,
    photoX + photoW / 2,
    photoY + photoH / 2,
    Math.max(photoW, photoH) * 0.72
  );
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(16, 10, 6, 0.24)");
  ctx.fillStyle = vig;
  ctx.fillRect(photoX, photoY, photoW, photoH);
  ctx.restore();

  // Inner bevel hairline
  ctx.strokeStyle = "rgba(24, 16, 10, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(photoX, photoY, photoW, photoH);

  // 4. Polaroid chin label (date/caption or clean index tag)
  if (chinText) {
    const chinSize = isPortrait ? 28 : 22;
    ctx.save();
    ctx.direction = isRtlText(chinText) ? "rtl" : "ltr";
    ctx.textAlign = "center";
    ctx.fillStyle = profile.color.inkOnLightSecondary || "#494037";
    const disp = profile.typography?.displayAr || "Amiri";
    ctx.font = `700 ${chinSize}px "${disp}", "Amiri", "Cairo", serif`;
    fillTextCenteredY(ctx, chinText.slice(0, 44), 0, cardH / 2 - chinH / 2 + 2, chinSize, cardW - sidePad * 2.4);
    ctx.restore();
  }

  // 5. Optional corner yellow sticky note
  if (wall.showStickyNotes && stickyText) {
    const noteSide = node.index % 2 === 0 ? 1 : -1;
    drawStickyNote(
      ctx,
      noteSide * (cardW / 2 - 48),
      -cardH / 2 + 52,
      stickyText,
      profile,
      noteSide * 6.5
    );
  }

  // 6. 3D Red Pushpin at top-center
  const pinY = -cardH / 2 + (isPortrait ? 20 : 16);
  const pinR = isPortrait ? 22 : 18;
  const pinSprite = getPushpinSprite(pinR, wall.threadColor || "#CC1F28");
  if (pinSprite) {
    ctx.drawImage(pinSprite.canvas, -pinSprite.pad, pinY - pinSprite.pad);
  }

  const result = { canvas: off, pad };
  if (wallCardSpriteCache.size >= 40) {
    const first = wallCardSpriteCache.keys().next().value;
    if (first) wallCardSpriteCache.delete(first);
  }
  wallCardSpriteCache.set(spriteKey, result);
  return result;
}

/**
 * Draws a sagging catenary red yarn curve between two pushpins with cast shadow
 * and optional De Casteljau progressive draw-live animation (`progress` in 0..1).
 */
function drawRedYarnLink(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x2: number,
  y2: number,
  color: string,
  lineWidth: number,
  progress: number,
  isPrimary: boolean
) {
  const t = clamp(progress, 0, 1);
  if (t <= 0.005) return;

  const dist = Math.hypot(x2 - x0, y2 - y0);
  const sag = clamp(dist * 0.13, 30, 185);
  const x1 = (x0 + x2) / 2;
  const y1 = (y0 + y2) / 2 + sag;

  // De Casteljau quadratic Bezier subdivision at parameter t for silky string-pull animation
  const qx1 = lerp(x0, x1, t);
  const qy1 = lerp(y0, y1, t);
  const rx1 = lerp(x1, x2, t);
  const ry1 = lerp(y1, y2, t);
  const endX = lerp(qx1, rx1, t);
  const endY = lerp(qy1, ry1, t);

  const alpha = isPrimary ? 0.96 : 0.62;
  const w = isPrimary ? lineWidth : Math.max(2.5, lineWidth * 0.68);

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // 1. Cast shadow on board surface beneath the hanging yarn
  ctx.save();
  ctx.globalAlpha = alpha * 0.42;
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = w + 2.5;
  ctx.beginPath();
  ctx.moveTo(x0 + 5, y0 + 16);
  ctx.quadraticCurveTo(qx1 + 7, qy1 + 22, endX + 5, endY + 16);
  ctx.stroke();
  ctx.restore();

  // 2. Dark outer yarn casing for crisp contrast on both cork and dark slate
  ctx.save();
  ctx.globalAlpha = alpha * 0.65;
  ctx.strokeStyle = "#2A0406";
  ctx.lineWidth = w + 2.2;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(qx1, qy1, endX, endY);
  ctx.stroke();
  ctx.restore();

  // 3. Main red yarn body
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(qx1, qy1, endX, endY);
  ctx.stroke();
  ctx.restore();

  // 4. Subtle twisted-fiber highlight strand along yarn
  ctx.save();
  ctx.globalAlpha = alpha * 0.36;
  ctx.strokeStyle = "#FFD2CC";
  ctx.lineWidth = Math.max(1.2, w * 0.32);
  ctx.setLineDash([12, 9]);
  ctx.beginPath();
  ctx.moveTo(x0, y0 - 0.8);
  ctx.quadraticCurveTo(qx1, qy1 - 0.8, endX, endY - 0.8);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/**
 * Renders the full 2D World-Space Connected Evidence Wall with camera pan/zoom,
 * tiled physical board surface, cached Polaroid sprites, and red thread links.
 */
export function drawEvidenceWallFrame(
  ctx: CanvasRenderingContext2D,
  data: RenderContextData,
  cache: MediaCache,
  timeSec: number,
  resolveVideoFrame?: (scene: SceneItem, t: number) => HTMLImageElement | null
) {
  const { width, height, profile, storyboard } = data;
  const isPortrait = storyboard.format === "9x16";
  const wall = resolveWallConfig(profile);
  const { nodes, links } = computeEvidenceWallLayout(
    storyboard.scenes,
    storyboard.format,
    wall.pattern,
    profile.framing?.tiltDeg ?? 3.2
  );

  const cam = computeWallCamera(
    nodes,
    storyboard.scenes,
    timeSec,
    width,
    height,
    wall,
    Boolean(data.isPlaying || data.isExport)
  );

  // Anchor focused clue in upper-center on 9:16 so bottom caption strip never covers the photo
  const anchorX = width * 0.5;
  const anchorY = cam.isOutroOverview
    ? height * 0.5
    : height * (isPortrait ? 0.395 : 0.44);

  // Compute visible world bounds for frustum culling
  const invZ = 1 / Math.max(0.15, cam.zoom);
  const halfVisW = width * 0.65 * invZ + 900;
  const halfVisH = height * 0.65 * invZ + 900;
  const visMinX = cam.x - halfVisW;
  const visMaxX = cam.x + halfVisW;
  const visMinY = cam.y - halfVisH;
  const visMaxY = cam.y + halfVisH;

  ctx.save();
  // Apply virtual 2D camera transform
  ctx.translate(anchorX, anchorY);
  if (Math.abs(cam.rollRad) > 0.0002) {
    ctx.rotate(cam.rollRad);
  }
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  // 1. World-space tiled physical board surface (moves 1:1 with the camera!)
  const tile = getBoardTile(wall.surface, profile, data, cache);
  if (tile) {
    const ts = tile.width;
    const startX = Math.floor(visMinX / ts) * ts;
    const endX = Math.ceil(visMaxX / ts) * ts;
    const startY = Math.floor(visMinY / ts) * ts;
    const endY = Math.ceil(visMaxY / ts) * ts;
    for (let tx = startX; tx < endX; tx += ts) {
      for (let ty = startY; ty < endY; ty += ts) {
        ctx.drawImage(tile, tx, ty);
      }
    }
  } else {
    ctx.fillStyle = profile.color.carbon || "#141821";
    ctx.fillRect(visMinX, visMinY, visMaxX - visMinX, visMaxY - visMinY);
  }

  // 2. Draw visible pinned Polaroid / dossier cards (culled to camera viewport)
  const visibleNodes: WallNode[] = [];
  for (const node of nodes) {
    if (
      node.wx + node.cardW < visMinX ||
      node.wx - node.cardW > visMaxX ||
      node.wy + node.cardH < visMinY ||
      node.wy - node.cardH > visMaxY
    ) {
      continue;
    }
    visibleNodes.push(node);
  }

  // Draw non-active cards first, active card last so it sits cleanly on top
  visibleNodes.sort((a, b) => {
    if (a.index === cam.activeNodeIndex) return 1;
    if (b.index === cam.activeNodeIndex) return -1;
    return a.index - b.index;
  });

  for (const node of visibleNodes) {
    const sprite = buildWallCardSprite(node, data, cache, wall);
    const isActive = node.index === cam.activeNodeIndex;
    ctx.save();
    ctx.translate(node.wx, node.wy);
    ctx.rotate((node.deg * Math.PI) / 180);
    if (sprite) {
      ctx.drawImage(
        sprite.canvas,
        -node.cardW / 2 - sprite.pad,
        -node.cardH / 2 - sprite.pad
      );
    }

    // If this node is a video clip, composite its live video frame inside the Polaroid viewport
    if (isVideoFilename(node.scene.mediaFile) && resolveVideoFrame) {
      const sampleT = isActive
        ? timeSec
        : Math.max(node.scene.start, node.scene.end - 0.001);
      const vidImg = resolveVideoFrame(node.scene, sampleT);
      if (vidImg && vidImg.naturalWidth > 0) {
        const sidePad = isPortrait ? 26 : 22;
        const topPad = isPortrait ? 34 : 26;
        const chinH = isPortrait ? 90 : 66;
        const photoX = -node.cardW / 2 + sidePad;
        const photoY = -node.cardH / 2 + topPad;
        const photoW = node.cardW - sidePad * 2;
        const photoH = node.cardH - topPad - chinH;
        const userScale = Number(node.scene.props?.cropScale) || 1;
        const userX = Number(node.scene.props?.cropX) || 0;
        const userY = Number(node.scene.props?.cropY) || 0;

        ctx.save();
        ctx.beginPath();
        ctx.rect(photoX, photoY, photoW, photoH);
        ctx.clip();
        drawCoverImage(
          ctx,
          vidImg,
          vidImg.naturalWidth,
          vidImg.naturalHeight,
          photoX,
          photoY,
          photoW,
          photoH,
          userScale,
          userX,
          userY
        );
        ctx.restore();
      }
    }

    // Slight atmospheric dimming on unfocused neighbor cards so the active clue pops
    if (!isActive && !cam.isOutroOverview) {
      ctx.save();
      drawRoundedRect(ctx, -node.cardW / 2, -node.cardH / 2, node.cardW, node.cardH, 6);
      ctx.fillStyle = "rgba(8, 10, 14, 0.18)";
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  // 3. Draw Red Yarn / Thread connections ABOVE the cards (anchored pin-to-pin!)
  const threadColor = wall.threadColor || "#D92027";
  const threadWidth = clamp(wall.threadWidth ?? 6, 3, 14);
  for (const link of links) {
    if (!link.isPrimary && !wall.showCrossLinks) continue;

    // Frustum cull links completely outside viewport
    const lMinX = Math.min(link.from.pinX, link.to.pinX) - 100;
    const lMaxX = Math.max(link.from.pinX, link.to.pinX) + 100;
    const lMinY = Math.min(link.from.pinY, link.to.pinY) - 100;
    const lMaxY = Math.max(link.from.pinY, link.to.pinY) + 260;
    if (lMaxX < visMinX || lMinX > visMaxX || lMaxY < visMinY || lMinY > visMaxY) {
      continue;
    }

    let progress = 1;
    if (wall.threadMode === "draw-live" && !cam.isOutroOverview) {
      if (link.stepIndex > cam.activeNodeIndex) {
        progress = 0;
      } else if (link.stepIndex === cam.activeNodeIndex) {
        progress = cam.inTravel ? easeOutCubic(cam.travelProgress) : 1;
      } else {
        progress = 1;
      }
    }

    if (progress > 0.005) {
      drawRedYarnLink(
        ctx,
        link.from.pinX,
        link.from.pinY,
        link.to.pinX,
        link.to.pinY,
        threadColor,
        threadWidth,
        progress,
        link.isPrimary
      );
    }
  }

  // 4. Re-stamp pushpin caps over yarn endpoints so strings look wrapped neatly around the pins
  const pinR = isPortrait ? 22 : 18;
  const pinSprite = getPushpinSprite(pinR, threadColor);
  if (pinSprite) {
    for (const node of visibleNodes) {
      ctx.drawImage(pinSprite.canvas, node.pinX - pinSprite.pad, node.pinY - pinSprite.pad);
    }
  }

  ctx.restore();

  // 5. Screen-space atmospheric studio vignette (cached once per canvas size)
  if (profile.background?.vignette !== false) {
    const vig = getWallVignette(width, height);
    if (vig) ctx.drawImage(vig, 0, 0);
  }
}
