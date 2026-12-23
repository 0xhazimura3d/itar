/**
 * Deterministic Arabic + Harakat (Diacritics) Canvas2D Baseline & Run Stabilizer.
 *
 * Solves two cross-engine Arabic typography bugs (especially prominent on Linux WebKit2GTK / Cairo):
 * 1. `ctx.textBaseline = "middle"` computes vertical centering per text run's ink bounding box,
 *    causing individual words or lines with tall top harakat (fatha/shadda/superscript alef) or
 *    deep descenders/kasra to jump up and down unevenly off a straight line.
 *    -> We instead lock every word and line onto a constant `"alphabetic"` baseline derived once
 *       from the font's canonical letter body `(ascent - descent) / 2`.
 * 2. In WebKit2GTK's `ComplexTextController`, an isolated RTL word ending in a non-spacing
 *    combining harakat mark places that mark at `glyph[0]` in visual RTL order and shifts the
 *    entire run's vertical origin by `glyph[0].y_offset` (e.g. `الْغَرَقُ`, `أَدْرَكَهُ`, `لَا`, `إِلَّا`).
 *    -> Padding RTL runs symmetrically with regular ASCII spaces (`" " + text + " "`) ensures
 *       `glyph[0]` is always `U+0020` (`y_offset = 0`) in the active font's `cmap`, keeping
 *       100% of words locked onto one razor-straight baseline while compensating `x` for any `textAlign`.
 */

const RTL_RUN_RE = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const CANONICAL_BASELINE_SAMPLE = " ابتثجحخدذرزسشصضطظعغفقكلمنهوي Hx ";

const baselineOffsetCache = new Map<string, number>();
const spaceWidthCache = new Map<string, number>();
const MAX_FONT_METRICS_CACHE = 128;

function setBoundedMetric(map: Map<string, number>, key: string, val: number) {
  if (map.size >= MAX_FONT_METRICS_CACHE) {
    const first = map.keys().next().value;
    if (first !== undefined) map.delete(first);
  }
  map.set(key, val);
}

/**
 * Returns the constant vertical offset `deltaY` from a desired visual center `centerY`
 * to the font's `"alphabetic"` baseline (`baselineY = centerY + deltaY`).
 */
export function getAlphabeticBaselineOffset(
  ctx: CanvasRenderingContext2D,
  fontSize: number
): number {
  const fontKey = `${ctx.font}|${Math.round(fontSize * 10)}`;
  const cached = baselineOffsetCache.get(fontKey);
  if (cached !== undefined) return cached;

  let offset = fontSize * 0.32;
  try {
    const prevBaseline = ctx.textBaseline;
    ctx.textBaseline = "alphabetic";
    const m = ctx.measureText(CANONICAL_BASELINE_SAMPLE);
    ctx.textBaseline = prevBaseline;

    if (
      m &&
      typeof m.actualBoundingBoxAscent === "number" &&
      typeof m.actualBoundingBoxDescent === "number" &&
      Number.isFinite(m.actualBoundingBoxAscent) &&
      Number.isFinite(m.actualBoundingBoxDescent) &&
      m.actualBoundingBoxAscent + m.actualBoundingBoxDescent > 0
    ) {
      const raw = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      offset = Math.max(fontSize * 0.14, Math.min(fontSize * 0.48, raw));
    }
  } catch {
    // Keep safe proportional fallback in headless/mock environments
  }

  setBoundedMetric(baselineOffsetCache, fontKey, offset);
  return offset;
}

function getSpaceWidth(ctx: CanvasRenderingContext2D): number {
  const fontKey = ctx.font;
  const cached = spaceWidthCache.get(fontKey);
  if (cached !== undefined) return cached;
  let w = 0;
  try {
    w = ctx.measureText(" ").width || 0;
  } catch {
    w = 0;
  }
  setBoundedMetric(spaceWidthCache, fontKey, w);
  return w;
}

/**
 * Prepares stabilized `(drawText, drawX, drawMaxWidth)` for `"alphabetic"` baseline drawing,
 * neutralizing WebKit2GTK's trailing-harakat vertical shift without altering horizontal alignment.
 */
export function resolveStabilizedTextRun(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  maxWidth?: number
): { text: string; x: number; maxWidth?: number } {
  if (!text || !RTL_RUN_RE.test(text)) {
    return { text, x, maxWidth };
  }

  const padded = ` ${text} `;
  const spaceW = getSpaceWidth(ctx);
  const align = ctx.textAlign || "start";
  const isRtlDir = ctx.direction === "rtl";

  let drawX = x;
  if (align === "right" || (align === "start" && isRtlDir) || (align === "end" && !isRtlDir)) {
    drawX = x + spaceW;
  } else if (
    align === "left" ||
    (align === "start" && !isRtlDir) ||
    (align === "end" && isRtlDir)
  ) {
    drawX = x - spaceW;
  }
  // For align === "center", symmetric 1-space padding on both sides leaves center X unchanged.

  const drawMaxW = typeof maxWidth === "number" ? maxWidth + spaceW * 2 : undefined;
  return { text: padded, x: drawX, maxWidth: drawMaxW };
}

export function fillTextOnBaseline(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  baselineY: number,
  maxWidth?: number
) {
  if (!text) return;
  const prevBaseline = ctx.textBaseline;
  ctx.textBaseline = "alphabetic";
  const run = resolveStabilizedTextRun(ctx, text, x, maxWidth);
  if (typeof run.maxWidth === "number") {
    ctx.fillText(run.text, run.x, baselineY, run.maxWidth);
  } else {
    ctx.fillText(run.text, run.x, baselineY);
  }
  ctx.textBaseline = prevBaseline;
}

export function strokeTextOnBaseline(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  baselineY: number,
  maxWidth?: number
) {
  if (!text) return;
  const prevBaseline = ctx.textBaseline;
  ctx.textBaseline = "alphabetic";
  const run = resolveStabilizedTextRun(ctx, text, x, maxWidth);
  if (typeof run.maxWidth === "number") {
    ctx.strokeText(run.text, run.x, baselineY, run.maxWidth);
  } else {
    ctx.strokeText(run.text, run.x, baselineY);
  }
  ctx.textBaseline = prevBaseline;
}

export function fillTextCenteredY(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  centerY: number,
  fontSize: number,
  maxWidth?: number
) {
  const baselineY = centerY + getAlphabeticBaselineOffset(ctx, fontSize);
  fillTextOnBaseline(ctx, text, x, baselineY, maxWidth);
}

export function strokeTextCenteredY(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  centerY: number,
  fontSize: number,
  maxWidth?: number
) {
  const baselineY = centerY + getAlphabeticBaselineOffset(ctx, fontSize);
  strokeTextOnBaseline(ctx, text, x, baselineY, maxWidth);
}
