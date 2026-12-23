import { describe, expect, it } from "bun:test";
import {
  fillTextCenteredY,
  fillTextOnBaseline,
  getAlphabeticBaselineOffset,
  resolveStabilizedTextRun,
  strokeTextOnBaseline
} from "./arabicText";

function createMockCtx(overrides?: Partial<CanvasRenderingContext2D>) {
  const calls: Array<{ op: "fill" | "stroke"; text: string; x: number; y: number; maxW?: number; baseline: string }> = [];
  const ctx = {
    font: '700 48px "Cairo", "Tajawal", sans-serif',
    textBaseline: "middle" as CanvasTextBaseline,
    textAlign: "center" as CanvasTextAlign,
    direction: "rtl" as CanvasDirection,
    measureText: (s: string) => ({
      width: s === " " ? 12 : s.length * 20,
      actualBoundingBoxAscent: 36,
      actualBoundingBoxDescent: 10
    }),
    fillText(text: string, x: number, y: number, maxW?: number) {
      calls.push({ op: "fill", text, x, y, maxW, baseline: this.textBaseline });
    },
    strokeText(text: string, x: number, y: number, maxW?: number) {
      calls.push({ op: "stroke", text, x, y, maxW, baseline: this.textBaseline });
    },
    ...overrides
  } as unknown as CanvasRenderingContext2D;

  return { ctx, calls };
}

describe("Arabic Harakat & Alphabetic Baseline Stabilizer", () => {
  it("computes a constant alphabetic baseline offset independent of per-word harakat", () => {
    const { ctx } = createMockCtx();
    // (ascent 36 - descent 10) / 2 = 13
    const off = getAlphabeticBaselineOffset(ctx, 48);
    expect(off).toBe(13);
    // Preserves caller textBaseline
    expect(ctx.textBaseline).toBe("middle");
  });

  it("pads RTL words ending in harakat symmetrically and compensates X for center, right, and left alignments", () => {
    const { ctx } = createMockCtx({ textAlign: "center", direction: "rtl" });
    const centerRun = resolveStabilizedTextRun(ctx, "إِلَّا", 540);
    expect(centerRun).toEqual({ text: " إِلَّا ", x: 540, maxWidth: undefined });

    ctx.textAlign = "right";
    const rightRun = resolveStabilizedTextRun(ctx, "الْغَرَقُ", 900, 400);
    expect(rightRun).toEqual({ text: " الْغَرَقُ ", x: 912, maxWidth: 424 });

    ctx.textAlign = "left";
    const leftRun = resolveStabilizedTextRun(ctx, "حَتَّىٰ", 120);
    expect(leftRun).toEqual({ text: " حَتَّىٰ ", x: 108, maxWidth: undefined });
  });

  it("leaves pure LTR Latin strings untouched while locking them to alphabetic baseline", () => {
    const { ctx, calls } = createMockCtx({ textAlign: "left", direction: "ltr" });
    const run = resolveStabilizedTextRun(ctx, "EPISODE 09", 100);
    expect(run).toEqual({ text: "EPISODE 09", x: 100, maxWidth: undefined });

    fillTextCenteredY(ctx, "EPISODE 09", 100, 500, 48);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      op: "fill",
      text: "EPISODE 09",
      x: 100,
      y: 513,
      maxW: undefined,
      baseline: "alphabetic"
    });
    expect(ctx.textBaseline).toBe("middle");
  });

  it("keeps every word in a vocalized Quranic phrase on the exact same baseline Y", () => {
    const { ctx, calls } = createMockCtx({ textAlign: "center", direction: "rtl" });
    const words = "حَتَّىٰ إِذَا أَدْرَكَهُ الْغَرَقُ قَالَ آمَنتُ أَنَّهُ لَا إِلَٰهَ إِلَّا الَّذِي".split(/\s+/);
    const baseY = 960 + getAlphabeticBaselineOffset(ctx, 48);

    words.forEach((w, idx) => {
      strokeTextOnBaseline(ctx, w, 900 - idx * 70, baseY);
      fillTextOnBaseline(ctx, w, 900 - idx * 70, baseY);
    });

    expect(calls.length).toBe(words.length * 2);
    for (const c of calls) {
      expect(c.y).toBe(973);
      expect(c.baseline).toBe("alphabetic");
      expect(c.text.startsWith(" ")).toBe(true);
      expect(c.text.endsWith(" ")).toBe(true);
    }
  });
});
