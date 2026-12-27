import { SUBTITLE_PATHS, TITLE_NOON_PATH, TITLE_STATIC_PATHS } from "./brandOutroPaths";

export const BRAND_OUTRO_DURATION = 2.0;

interface StringCfg {
  idx: number;
  cx: number;
  attachY: number;
  ybFinal: number;
  lowFinal: readonly [number, number, number, number];
  cutD: number;
  cutY: number;
  tCut: number;
}

// Comet trajectory constants (exact match to montasiron-mena-red-animated.html)
const LAND_X = 414.0;
const LAND_Y = 865.0;
const ANGLE_DEG = -32.8;
const ANGLE_RAD = (ANGLE_DEG * Math.PI) / 180;
const UX = Math.cos(ANGLE_RAD);
const UY = Math.sin(ANGLE_RAD);

const COMET_T0 = 0.5;
const COMET_T1 = 1.08;
const COMET_D0 = 2150.0;
const COMET_POW = 2.25;

const SUB_T0 = 1.1;
const SUB_DUR = 0.62;
const SUB_MASK_X = 220;
const SUB_MASK_Y = 1220;
const SUB_MASK_W = 1640;
const SUB_MASK_H = 220;

const RAW_STRINGS = [
  { idx: 1, cx: 664.5, attachY: 942, ybFinal: 587.0, lowFinal: [660.5, 767.0, 648.0, 825.0] as const },
  { idx: 2, cx: 873.0, attachY: 970, ybFinal: 419.0, lowFinal: [872.0, 639.0, 855.5, 826.0] as const },
  { idx: 3, cx: 1085.5, attachY: 1038, ybFinal: 247.0, lowFinal: [1078.5, 505.0, 1067.5, 827.0] as const }
];

const STRINGS_CFG: readonly StringCfg[] = RAW_STRINGS.map((s) => {
  const cutD = (s.cx - LAND_X) / UX;
  const cutY = LAND_Y + cutD * UY;
  const uCut = 1 - Math.pow(cutD / COMET_D0, 1 / COMET_POW);
  const tCut = COMET_T0 + uCut * (COMET_T1 - COMET_T0);
  return { ...s, cutD, cutY, tCut };
});

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);

function springRecoil(dt: number, freq = 18.0, damp = 7.5): number {
  if (dt <= 0) return 0;
  return 1 - Math.exp(-damp * dt) * Math.cos(freq * dt);
}

// Lazily initialized Path2D & offscreen sprite caches
let cachedTitleStaticPaths: Path2D[] | null = null;
let cachedTitleNoonPath: Path2D | null = null;
let cachedSubtitlePaths: Path2D[] | null = null;

function ensurePaths() {
  if (!cachedTitleStaticPaths) {
    cachedTitleStaticPaths = TITLE_STATIC_PATHS.map((d) => new Path2D(d));
    cachedTitleNoonPath = new Path2D(TITLE_NOON_PATH);
    cachedSubtitlePaths = SUBTITLE_PATHS.map((d) => new Path2D(d));
  }
}

// Cached comet trail sprite in SVG user space (x: -100..1700, y: -260..250)
const TRAIL_OX = -100;
const TRAIL_OY = -260;
const TRAIL_W = 1800;
const TRAIL_H = 510;
const SPRITE_SCALE = 0.75; // crisp 1350x383 offscreen sprite for 2048-space comet trail

let cachedTrailCanvas: HTMLCanvasElement | null = null;
let cachedHeadCanvas: HTMLCanvasElement | null = null;
let cachedSparkCanvas: HTMLCanvasElement | null = null;
let cachedSubtitleCanvas: HTMLCanvasElement | null = null;

function makeLinearGrad(
  ctx: CanvasRenderingContext2D,
  x2: number,
  stops: ReadonlyArray<[number, string]>
): CanvasGradient {
  const g = ctx.createLinearGradient(0, 0, x2, 0);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  return g;
}

function renderBlurredGroup(
  target: CanvasRenderingContext2D,
  w: number,
  h: number,
  ox: number,
  oy: number,
  scale: number,
  stdDevSvg: number,
  draw: (gctx: CanvasRenderingContext2D) => void,
  alpha = 1
) {
  const tmp = document.createElement("canvas");
  tmp.width = w;
  tmp.height = h;
  const tctx = tmp.getContext("2d");
  if (!tctx) return;
  tctx.save();
  tctx.scale(scale, scale);
  tctx.translate(-ox, -oy);
  draw(tctx);
  tctx.restore();

  target.save();
  target.globalAlpha = alpha;
  if (stdDevSvg > 0) {
    target.filter = `blur(${(stdDevSvg * scale).toFixed(2)}px)`;
  }
  target.drawImage(tmp, 0, 0);
  target.restore();
}

function getTrailCanvas(): HTMLCanvasElement {
  if (cachedTrailCanvas) return cachedTrailCanvas;
  const cw = Math.ceil(TRAIL_W * SPRITE_SCALE);
  const ch = Math.ceil(TRAIL_H * SPRITE_SCALE);
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // 1. Soft comet trail cone (blur stdDeviation=26)
  renderBlurredGroup(ctx, cw, ch, TRAIL_OX, TRAIL_OY, SPRITE_SCALE, 26, (g) => {
    g.fillStyle = makeLinearGrad(g, 1580, [
      [0, "rgba(255, 234, 133, 0.72)"],
      [0.22, "rgba(247, 190, 44, 0.48)"],
      [0.52, "rgba(227, 154, 34, 0.24)"],
      [0.8, "rgba(216, 125, 28, 0.09)"],
      [1, "rgba(216, 125, 28, 0)"]
    ]);
    g.beginPath();
    g.moveTo(0, -38);
    g.lineTo(1580, -165);
    g.lineTo(1580, 150);
    g.lineTo(0, 38);
    g.closePath();
    g.fill();
  });

  // 2. Comet trail beams (blur stdDeviation=6)
  renderBlurredGroup(ctx, cw, ch, TRAIL_OX, TRAIL_OY, SPRITE_SCALE, 6, (g) => {
    const gradGold = makeLinearGrad(g, 1560, [
      [0, "rgba(255, 246, 196, 0.92)"],
      [0.2, "rgba(253, 212, 66, 0.76)"],
      [0.48, "rgba(236, 169, 38, 0.42)"],
      [0.76, "rgba(223, 134, 31, 0.15)"],
      [1, "rgba(223, 134, 31, 0)"]
    ]);
    const gradAmber = makeLinearGrad(g, 1480, [
      [0, "rgba(255, 220, 102, 0.72)"],
      [0.3, "rgba(235, 167, 38, 0.46)"],
      [0.64, "rgba(220, 132, 32, 0.18)"],
      [1, "rgba(220, 132, 32, 0)"]
    ]);

    const beams: ReadonlyArray<[number, number, number, CanvasGradient, number, number]> = [
      [-26, 1480, -130, gradAmber, 28, 0.22],
      [-14, 1540, -68, gradGold, 32, 0.34],
      [-3, 1580, -16, gradGold, 34, 0.42],
      [8, 1520, 28, gradGold, 30, 0.36],
      [19, 1440, 78, gradAmber, 26, 0.24],
      [28, 1340, 125, gradAmber, 22, 0.16]
    ];

    g.lineCap = "round";
    for (const [y1, x2, y2, grad, lw, op] of beams) {
      g.globalAlpha = op;
      g.strokeStyle = grad;
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(0, y1);
      g.lineTo(x2, y2);
      g.stroke();
    }
  });

  // 3. Comet trail streaks (24 streaks, blur stdDeviation=0.8)
  renderBlurredGroup(ctx, cw, ch, TRAIL_OX, TRAIL_OY, SPRITE_SCALE, 0.8, (g) => {
    const gradCore = makeLinearGrad(g, 1560, [
      [0, "rgba(255, 253, 232, 1)"],
      [0.2, "rgba(255, 236, 130, 0.94)"],
      [0.46, "rgba(245, 191, 44, 0.60)"],
      [0.74, "rgba(227, 141, 32, 0.22)"],
      [1, "rgba(227, 141, 32, 0)"]
    ]);
    const gradBright = makeLinearGrad(g, 1540, [
      [0, "rgba(255, 247, 200, 0.96)"],
      [0.24, "rgba(255, 217, 74, 0.82)"],
      [0.52, "rgba(234, 164, 36, 0.46)"],
      [0.8, "rgba(219, 130, 30, 0.16)"],
      [1, "rgba(219, 130, 30, 0)"]
    ]);
    const gradGold = makeLinearGrad(g, 1500, [
      [0, "rgba(255, 233, 133, 0.86)"],
      [0.3, "rgba(240, 178, 41, 0.62)"],
      [0.64, "rgba(223, 136, 31, 0.26)"],
      [1, "rgba(223, 136, 31, 0)"]
    ]);
    const gradSoft = makeLinearGrad(g, 1400, [
      [0, "rgba(255, 210, 87, 0.68)"],
      [0.38, "rgba(229, 151, 36, 0.38)"],
      [0.76, "rgba(216, 125, 30, 0.14)"],
      [1, "rgba(216, 125, 30, 0)"]
    ]);
    const gradHot = makeLinearGrad(g, 920, [
      [0, "rgba(255, 254, 242, 1)"],
      [0.3, "rgba(255, 242, 163, 0.88)"],
      [0.68, "rgba(247, 194, 52, 0.36)"],
      [1, "rgba(247, 194, 52, 0)"]
    ]);

    const streaks: ReadonlyArray<[number, number, number, CanvasGradient, number, number]> = [
      [-30, 1380, -158, gradSoft, 3.2, 0.26],
      [-26, 1450, -132, gradGold, 4.0, 0.38],
      [-22, 1490, -108, gradGold, 3.2, 0.44],
      [-19, 1520, -88, gradGold, 4.8, 0.58],
      [-15, 1540, -70, gradBright, 3.0, 0.62],
      [-12, 1560, -54, gradBright, 4.6, 0.78],
      [-9, 1520, -38, gradCore, 3.2, 0.85],
      [-6, 1580, -25, gradCore, 5.2, 0.92],
      [-3, 1500, -12, gradCore, 3.0, 0.88],
      [0, 1560, 0, gradCore, 5.5, 0.96],
      [3, 1490, 11, gradCore, 3.2, 0.88],
      [6, 1540, 23, gradBright, 4.8, 0.86],
      [9, 1460, 36, gradBright, 3.0, 0.76],
      [12, 1480, 50, gradBright, 4.4, 0.68],
      [16, 1420, 66, gradGold, 3.4, 0.56],
      [19, 1380, 84, gradGold, 4.2, 0.46],
      [23, 1320, 104, gradSoft, 3.0, 0.36],
      [27, 1240, 126, gradSoft, 3.5, 0.24],
      [-11, 720, -28, gradHot, 3.0, 0.82],
      [-7, 860, -16, gradHot, 4.0, 0.94],
      [-2, 920, -4, gradHot, 5.2, 0.98],
      [3, 840, 8, gradHot, 4.2, 0.92],
      [8, 760, 21, gradHot, 3.2, 0.82],
      [13, 640, 36, gradHot, 2.6, 0.65]
    ];

    g.lineCap = "round";
    for (const [y1, x2, y2, grad, lw, op] of streaks) {
      g.globalAlpha = op;
      g.strokeStyle = grad;
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(0, y1);
      g.lineTo(x2, y2);
      g.stroke();
    }
  });

  // 4. Hot inner trail core polygon (blur stdDeviation=6, opacity=0.68)
  renderBlurredGroup(
    ctx,
    cw,
    ch,
    TRAIL_OX,
    TRAIL_OY,
    SPRITE_SCALE,
    6,
    (g) => {
      g.fillStyle = makeLinearGrad(g, 920, [
        [0, "rgba(255, 254, 242, 1)"],
        [0.3, "rgba(255, 242, 163, 0.88)"],
        [0.68, "rgba(247, 194, 52, 0.36)"],
        [1, "rgba(247, 194, 52, 0)"]
      ]);
      g.beginPath();
      g.moveTo(0, -24);
      g.lineTo(460, -10);
      g.lineTo(460, 10);
      g.lineTo(0, 24);
      g.closePath();
      g.fill();
    },
    0.68
  );

  cachedTrailCanvas = canvas;
  return canvas;
}

const HEAD_HALF = 160;
const HEAD_SCALE = 1.0;

function getHeadCanvas(): HTMLCanvasElement {
  if (cachedHeadCanvas) return cachedHeadCanvas;
  const size = HEAD_HALF * 2 * HEAD_SCALE;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // 1. Head halo (r=68, #ffc93c, opacity=0.58, blur stdDeviation=20)
  renderBlurredGroup(
    ctx,
    size,
    size,
    -HEAD_HALF,
    -HEAD_HALF,
    HEAD_SCALE,
    20,
    (g) => {
      g.fillStyle = "#ffc93c";
      g.beginPath();
      g.arc(0, 0, 68, 0, Math.PI * 2);
      g.fill();
    },
    0.58
  );

  // 2. Head core (r=54, radialGradient cx=46% cy=48% r=54%, blur stdDeviation=4)
  renderBlurredGroup(ctx, size, size, -HEAD_HALF, -HEAD_HALF, HEAD_SCALE, 4, (g) => {
    const cx = -54 + 108 * 0.46; // -4.32
    const cy = -54 + 108 * 0.48; // -2.16
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, 108 * 0.54);
    grad.addColorStop(0, "rgba(255, 253, 242, 1)");
    grad.addColorStop(0.62, "rgba(255, 244, 196, 1)");
    grad.addColorStop(0.86, "rgba(255, 225, 117, 0.92)");
    grad.addColorStop(1, "rgba(245, 180, 40, 0)");
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, 54, 0, Math.PI * 2);
    g.fill();
  });

  // 3. Head center (cx=-2, cy=1, r=41, #fff8d6, opacity=0.97)
  ctx.save();
  ctx.scale(HEAD_SCALE, HEAD_SCALE);
  ctx.translate(HEAD_HALF, HEAD_HALF);
  ctx.globalAlpha = 0.97;
  ctx.fillStyle = "#fff8d6";
  ctx.beginPath();
  ctx.arc(-2, 1, 41, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  cachedHeadCanvas = canvas;
  return canvas;
}

const SPARK_HALF = 64;

function getSparkCanvas(): HTMLCanvasElement {
  if (cachedSparkCanvas) return cachedSparkCanvas;
  const size = SPARK_HALF * 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  renderBlurredGroup(ctx, size, size, -SPARK_HALF, -SPARK_HALF, 1, 5, (g) => {
    g.fillStyle = "#fff7c4";
    g.beginPath();
    g.arc(0, 0, 24, 0, Math.PI * 2);
    g.fill();
  });

  ctx.save();
  ctx.translate(SPARK_HALF, SPARK_HALF);
  ctx.lineCap = "round";

  ctx.strokeStyle = "#fffbe0";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-22, -10);
  ctx.lineTo(26, 12);
  ctx.stroke();

  ctx.strokeStyle = "#ffd447";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-14, 18);
  ctx.lineTo(18, -20);
  ctx.stroke();

  ctx.strokeStyle = "#ffe57f";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-26, 6);
  ctx.lineTo(-6, 2);
  ctx.stroke();

  ctx.restore();
  cachedSparkCanvas = canvas;
  return canvas;
}

function getSubtitleScratchCanvas(pixelScale: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  scale: number;
} | null {
  const s = clamp(pixelScale, 0.35, 1.25);
  const w = Math.max(16, Math.ceil(SUB_MASK_W * s));
  const h = Math.max(16, Math.ceil(SUB_MASK_H * s));
  if (!cachedSubtitleCanvas) {
    cachedSubtitleCanvas = document.createElement("canvas");
  }
  if (cachedSubtitleCanvas.width !== w || cachedSubtitleCanvas.height !== h) {
    cachedSubtitleCanvas.width = w;
    cachedSubtitleCanvas.height = h;
  }
  const ctx = cachedSubtitleCanvas.getContext("2d");
  if (!ctx) return null;
  return { canvas: cachedSubtitleCanvas, ctx, scale: s };
}

function traceUpperStringPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  yb: number,
  k: number
) {
  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.lineTo(cx, yb);
  if (k <= 0.001) return;

  const c1x = cx;
  const c1y = yb + 3.5 * k;
  const c2x = cx + 14.0 * k;
  const c2y = yb - 0.5 * k;
  const p1x = cx + 13.0 * k;
  const p1y = yb - 14.5 * k;

  const c3x = cx + 12.0 * k;
  const c3y = yb - 24.5 * k;
  const c4x = cx - 3.5 * k;
  const c4y = yb - 23.5 * k;
  const p2x = cx - 16.5 * k;
  const p2y = yb - 14.0 * k;

  const c5x = cx - 28.5 * k;
  const c5y = yb - 5.0 * k;
  const c6x = cx - 33.5 * k;
  const c6y = yb + 1.5 * k;
  const p3x = cx - 34.0 * k;
  const p3y = yb + 9.5 * k;

  ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p1x, p1y);
  ctx.bezierCurveTo(c3x, c3y, c4x, c4y, p2x, p2y);
  ctx.bezierCurveTo(c5x, c5y, c6x, c6y, p3x, p3y);
}

export interface BrandOutroRenderOptions {
  extendStringsToTop?: boolean;
  /** Override 2048-space square size in canvas pixels (defaults to min(width, height)) */
  boxSize?: number;
  /** Override horizontal origin of the 2048 viewBox in canvas pixels */
  offsetX?: number;
  /** Override vertical origin of the 2048 viewBox in canvas pixels */
  offsetY?: number;
}

/**
 * Renders the exact animated Montasiron brand outro from
 * `montasiron-mena-red-animated.html` (viewBox 0 0 2048 2048, 2.0s animation)
 * directly onto a 2D canvas with alpha-clean compositing over any background.
 */
export function drawMontasironBrandOutro(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  localSec: number,
  options?: BrandOutroRenderOptions
) {
  ensurePaths();

  const t = clamp(localSec, 0, BRAND_OUTRO_DURATION);
  const extendStrings = options?.extendStringsToTop ?? true;

  // Match `svg#scene { width: 100vmin; height: 100vmin; }` centered in frame unless overridden
  const boxSize = options?.boxSize ?? Math.min(width, height);
  const scale = boxSize / 2048;
  const offsetX = options?.offsetX ?? (width - boxSize) / 2;
  const offsetY = options?.offsetY ?? (height - boxSize) / 2;

  // Extend upper strings cleanly to the top edge of portrait frames (on 16:9 offsetY = 0 -> topY = -40)
  const topY = extendStrings ? Math.min(-40, -offsetY / scale - 40) : -40;
  // On tall 9:16 frames, start title descent completely above the top of the frame
  const dropDist = extendStrings ? Math.max(1260, 1260 + Math.max(0, offsetY / scale)) : 1260;

  // =========================================================================
  // PHASE 1: Threads descend "المنتصرون" from off-screen above (0.00s -> 0.62s)
  // =========================================================================
  let wordY = 0;
  let wordRot = 0;
  if (t < 0.62) {
    const u = clamp(t / 0.42, 0, 1);
    const baseDrop = -dropDist * Math.pow(1 - u, 2.6);
    let bounce = 0;
    if (t > 0.34) {
      const bt = t - 0.34;
      bounce = 22 * Math.sin(bt * 24) * Math.exp(-bt * 12.5);
    }
    wordY = baseDrop + bounce;
    wordRot = 1.1 * Math.sin(t * 14.5) * Math.exp(-t * 6.5);
  }

  // Subtle release micro-shudder when all 3 threads finish cutting
  const lastCutT = STRINGS_CFG[0].tCut; // Thread 1 is cut last
  if (t > lastCutT && t < lastCutT + 0.28) {
    const rt = t - lastCutT;
    wordY += 4.5 * Math.sin(rt * 32) * Math.exp(-rt * 16);
  }

  // Subtle cushioned dip on "ن" when the comet lands as its dot
  let noonY = 0;
  if (t > COMET_T1 - 0.02) {
    const lt = t - (COMET_T1 - 0.02);
    noonY = 7.5 * Math.sin(lt * 26) * Math.exp(-lt * 13);
  }

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  // -------------------------------------------------------------------------
  // 1. Severed Lower Strings (shown after each thread is cut)
  // -------------------------------------------------------------------------
  ctx.save();
  ctx.lineWidth = 6.5;
  ctx.lineCap = "round";
  for (const s of STRINGS_CFG) {
    if (t < s.tCut) continue;
    const dt = t - s.tCut;
    const lu = clamp(dt / 0.28, 0, 1);
    const le = easeOutCubic(lu);
    const [fx1, fy1, fx2, fy2] = s.lowFinal;
    const lx1 = lerp(s.cx, fx1, le);
    const ly1 = lerp(s.cutY + 8, fy1, le);
    const lx2 = lerp(s.cx, fx2, le);
    const ly2 = lerp(s.attachY - 12, fy2, le);

    const minY = Math.min(ly1, ly2);
    const maxY = Math.max(ly1, ly2);
    const grad = ctx.createLinearGradient(0, minY, 0, Math.max(minY + 1, maxY));
    grad.addColorStop(0, "rgba(239, 229, 221, 0.28)");
    grad.addColorStop(0.25, "rgba(239, 229, 221, 0.46)");
    grad.addColorStop(1, "rgba(239, 229, 221, 0.46)");
    ctx.strokeStyle = grad;
    ctx.beginPath();
    ctx.moveTo(lx1, ly1);
    ctx.lineTo(lx2, ly2);
    ctx.stroke();
  }
  ctx.restore();

  // -------------------------------------------------------------------------
  // 2. Upper / Intact Hanging Strings (with elastic recoil & pigtail curl)
  // -------------------------------------------------------------------------
  ctx.save();
  ctx.strokeStyle = "rgba(239, 229, 221, 0.90)";
  ctx.lineWidth = 7.4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const s of STRINGS_CFG) {
    if (t < s.tCut) {
      const intactBottomY = Math.max(topY, s.attachY + wordY);
      traceUpperStringPath(ctx, s.cx, topY, intactBottomY, 0);
      ctx.stroke();
    } else {
      const dt = t - s.tCut;
      const recoil = springRecoil(dt, 19.0, 8.2);
      const curYb = lerp(s.cutY, s.ybFinal, recoil);
      const curlProgress = clamp(springRecoil(dt, 16.0, 7.2), 0, 1.25);
      traceUpperStringPath(ctx, s.cx, topY, curYb, curlProgress);
      ctx.stroke();
    }
  }
  ctx.restore();

  // -------------------------------------------------------------------------
  // 3. Main Title: المنتصرون
  // -------------------------------------------------------------------------
  ctx.save();
  ctx.translate(0, wordY);
  if (Math.abs(wordRot) > 0.0001) {
    ctx.translate(873, 400);
    ctx.rotate((wordRot * Math.PI) / 180);
    ctx.translate(-873, -400);
  }
  ctx.fillStyle = "#eee6df";
  for (const path of cachedTitleStaticPaths!) {
    ctx.fill(path, "evenodd");
  }
  if (cachedTitleNoonPath) {
    ctx.save();
    ctx.translate(0, noonY);
    ctx.fill(cachedTitleNoonPath, "evenodd");
    ctx.restore();
  }
  ctx.restore();

  // -------------------------------------------------------------------------
  // 4. Cut Impact Sparks (flash briefly as asteroid slices each thread)
  // -------------------------------------------------------------------------
  const sparkCanvas = getSparkCanvas();
  for (const s of STRINGS_CFG) {
    if (t < s.tCut) continue;
    const dt = t - s.tCut;
    if (dt >= 0.16) continue;
    const su = dt / 0.16;
    const sScale = lerp(0.5, 2.2, easeOutCubic(su));
    const sOp = Math.pow(1 - su, 1.5);
    ctx.save();
    ctx.globalAlpha = sOp;
    ctx.translate(s.cx, s.cutY);
    ctx.scale(sScale, sScale);
    ctx.drawImage(sparkCanvas, -SPARK_HALF, -SPARK_HALF, SPARK_HALF * 2, SPARK_HALF * 2);
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 5. Landing Impact Shockwave Ring on Noon (414, 865)
  // -------------------------------------------------------------------------
  if (t >= COMET_T1 - 0.02 && t <= COMET_T1 + 0.34) {
    const lu = clamp((t - (COMET_T1 - 0.02)) / 0.34, 0, 1);
    const r = lerp(42, 165, easeOutCubic(lu));
    const op = Math.pow(1 - lu, 1.8) * 0.85;
    ctx.save();
    ctx.globalAlpha = op;
    const ringGrad = ctx.createRadialGradient(LAND_X, LAND_Y, 0, LAND_X, LAND_Y, r);
    ringGrad.addColorStop(0, "rgba(255, 254, 240, 0)");
    ringGrad.addColorStop(0.55, "rgba(255, 232, 120, 0.85)");
    ringGrad.addColorStop(0.82, "rgba(255, 193, 43, 0.4)");
    ringGrad.addColorStop(1, "rgba(255, 193, 43, 0)");
    ctx.fillStyle = ringGrad;
    ctx.beginPath();
    ctx.arc(LAND_X, LAND_Y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 6. Shooting Star / Asteroid / Comet (0.50s -> 1.08s, rests at 414, 865)
  // -------------------------------------------------------------------------
  if (t >= COMET_T0) {
    const u = clamp((t - COMET_T0) / (COMET_T1 - COMET_T0), 0, 1);
    const d = COMET_D0 * Math.pow(1 - u, COMET_POW);
    const cx = LAND_X + d * UX;
    const cy = LAND_Y + d * UY;
    const cOp = clamp((t - COMET_T0) / 0.05, 0, 1);

    const speedNorm = Math.pow(1 - u, COMET_POW - 1);
    const trailScaleX = 1.0 + 0.22 * speedNorm;
    const trailScaleY = 1.0 - 0.14 * speedNorm;
    const shimmer = 0.96 + 0.04 * Math.sin(t * 22);

    let headScale = 1.0;
    let auraScale = 1.0;
    if (t >= COMET_T1 - 0.02) {
      const lt = t - (COMET_T1 - 0.02);
      const pop = Math.sin(clamp(lt / 0.22, 0, 1) * Math.PI) * Math.exp(-lt * 5.5);
      headScale = 1.0 + 0.18 * pop;
      auraScale = 1.0 + 0.22 * pop + 0.03 * Math.sin(lt * 10);
    }

    ctx.save();
    ctx.globalAlpha = cOp;
    ctx.translate(cx, cy);
    ctx.rotate(ANGLE_RAD);

    // 6a. Comet outer aura (r=275)
    ctx.save();
    ctx.scale(auraScale, auraScale);
    const auraGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, 275);
    auraGrad.addColorStop(0, "rgba(255, 246, 196, 0.95)");
    auraGrad.addColorStop(0.18, "rgba(255, 208, 62, 0.72)");
    auraGrad.addColorStop(0.38, "rgba(235, 150, 32, 0.35)");
    auraGrad.addColorStop(0.65, "rgba(224, 123, 28, 0.12)");
    auraGrad.addColorStop(1, "rgba(224, 123, 28, 0)");
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 275, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 6b. Comet trail (cone + 6 beams + 24 streaks + hot core)
    const trailCanvas = getTrailCanvas();
    ctx.save();
    ctx.globalAlpha = cOp * shimmer;
    ctx.scale(trailScaleX, trailScaleY);
    ctx.drawImage(trailCanvas, TRAIL_OX, TRAIL_OY, TRAIL_W, TRAIL_H);
    ctx.restore();

    // 6c. Comet head (halo + core + center)
    const headCanvas = getHeadCanvas();
    ctx.save();
    ctx.scale(headScale, headScale);
    ctx.drawImage(headCanvas, -HEAD_HALF, -HEAD_HALF, HEAD_HALF * 2, HEAD_HALF * 2);
    ctx.restore();

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 7. Subtitle: الدولة العقائدية العظمى (slides right-to-left 1.10s -> 1.72s)
  // -------------------------------------------------------------------------
  if (t > SUB_T0 && cachedSubtitlePaths) {
    const u = clamp((t - SUB_T0) / SUB_DUR, 0, 1);
    const slideX = 1540 * (1 - easeOutQuart(u));
    const op = clamp(u / 0.16, 0, 1);

    const scratch = getSubtitleScratchCanvas(scale);
    if (scratch) {
      const { canvas: subCanvas, ctx: sctx, scale: subScale } = scratch;
      sctx.save();
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, subCanvas.width, subCanvas.height);

      // Draw subtitle paths shifted into mask space
      sctx.scale(subScale, subScale);
      sctx.translate(-SUB_MASK_X + slideX, -SUB_MASK_Y);
      sctx.fillStyle = "#fec41e";
      for (const path of cachedSubtitlePaths) {
        sctx.fill(path, "evenodd");
      }

      // Apply feathered right-edge reveal mask (0%..96% opaque -> 100% transparent)
      sctx.setTransform(subScale, 0, 0, subScale, 0, 0);
      sctx.globalCompositeOperation = "destination-in";
      const maskGrad = sctx.createLinearGradient(0, 0, SUB_MASK_W, 0);
      maskGrad.addColorStop(0, "rgba(255, 255, 255, 1)");
      maskGrad.addColorStop(0.96, "rgba(255, 255, 255, 1)");
      maskGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      sctx.fillStyle = maskGrad;
      sctx.fillRect(0, 0, SUB_MASK_W, SUB_MASK_H);
      sctx.restore();

      ctx.save();
      ctx.globalAlpha = op;
      ctx.drawImage(subCanvas, SUB_MASK_X, SUB_MASK_Y, SUB_MASK_W, SUB_MASK_H);
      ctx.restore();
    }
  }

  ctx.restore();
}

// Calligraphy wordmark horizontal span in 2048-space: x ≈ 310..1771 (width 1461, center 1040.5)
const WORDMARK_SVG_WIDTH = 1461;
const WORDMARK_SVG_CENTER_X = 1040.5;

/**
 * Renders the settled final-pose Montasiron logo (identical to the brand outro at t = 2.0s)
 * anchored cleanly at top-center with its 3 curly strings hanging from the top edge.
 */
export function drawMontasironTopLogo(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  wordmarkWidthPct: number
) {
  const { boxSize, offsetX, offsetY } = montasironTopLogoMetrics(width, height, wordmarkWidthPct);

  drawMontasironBrandOutro(ctx, width, height, BRAND_OUTRO_DURATION, {
    extendStringsToTop: true,
    boxSize,
    offsetX,
    offsetY
  });
}

/** Canvas-space box the top logo occupies (used to relocate the logo on covers). */
export function montasironTopLogoRect(
  width: number,
  height: number,
  wordmarkWidthPct: number
): { x: number; y: number; w: number; h: number } {
  const { boxSize, offsetX, offsetY } = montasironTopLogoMetrics(width, height, wordmarkWidthPct);
  return { x: offsetX, y: offsetY, w: boxSize, h: boxSize };
}

function montasironTopLogoMetrics(width: number, height: number, wordmarkWidthPct: number) {
  const pct = clamp(wordmarkWidthPct, 6, 60);
  const targetWordmarkPx = (width * pct) / 100;
  const scale = targetWordmarkPx / WORDMARK_SVG_WIDTH;
  const boxSize = 2048 * scale;
  const isPortrait = height > width;
  const offsetX = width / 2 - WORDMARK_SVG_CENTER_X * scale;
  const offsetY = isPortrait ? 0 : -120 * scale;
  return { boxSize, offsetX, offsetY };
}
