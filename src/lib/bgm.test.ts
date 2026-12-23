import { describe, expect, test } from "bun:test";
import {
  buildBgmEnvelope,
  evaluateBgmEnvelope,
  hasAudibleBgm,
  resolveSceneBgmVolume
} from "./bgm";

describe("Per-scene BGM Envelope", () => {
  test("resolves inherited, custom, and muted scene volumes", () => {
    expect(resolveSceneBgmVolume({}, 0.2)).toBe(0.2);
    expect(resolveSceneBgmVolume({ bgmVolume: 0.55 }, 0.2)).toBe(0.55);
    expect(resolveSceneBgmVolume({ bgmMuted: true, bgmVolume: 0.55 }, 0.2)).toBe(0);
    expect(resolveSceneBgmVolume({ bgmVolume: 1.8 }, 0.2)).toBe(1);
    expect(resolveSceneBgmVolume({ bgmVolume: -0.2 }, 0.2)).toBe(0);
  });

  test("collapses uniform scenes into a single flat span", () => {
    const spans = buildBgmEnvelope(
      [
        { start: 0, end: 5 },
        { start: 5, end: 10 },
        { start: 10, end: 15 }
      ],
      15,
      0.25,
      0.3
    );
    expect(spans).toEqual([
      { startSec: 0, endSec: 15, startVolume: 0.25, endVolume: 0.25 }
    ]);
  });

  test("keeps muted scenes 100% silent while smoothing fade-down before and fade-up after", () => {
    const spans = buildBgmEnvelope(
      [
        { start: 0, end: 5 },
        { start: 5, end: 10, bgmMuted: true },
        { start: 10, end: 15, bgmVolume: 0.5 }
      ],
      15,
      0.2,
      0.4
    );

    // Scene 1 flat region
    expect(evaluateBgmEnvelope(spans, 2.0, 15, 0)).toBeCloseTo(0.2, 4);
    // Halfway through fade-down before muted scene (4.6 -> 5.0)
    expect(evaluateBgmEnvelope(spans, 4.8, 15, 0)).toBeCloseTo(0.1, 4);
    // Entire muted scene [5.0, 10.0] is completely silent
    expect(evaluateBgmEnvelope(spans, 5.0, 15, 0)).toBeCloseTo(0, 5);
    expect(evaluateBgmEnvelope(spans, 7.5, 15, 0)).toBeCloseTo(0, 5);
    expect(evaluateBgmEnvelope(spans, 9.999, 15, 0)).toBeCloseTo(0, 5);
    // Halfway through fade-up after muted scene (10.0 -> 10.4)
    expect(evaluateBgmEnvelope(spans, 10.2, 15, 0)).toBeCloseTo(0.25, 4);
    // Scene 3 flat region
    expect(evaluateBgmEnvelope(spans, 12.0, 15, 0)).toBeCloseTo(0.5, 4);
  });

  test("clamps ramps to half-duration on short loud islands between muted scenes", () => {
    const spans = buildBgmEnvelope(
      [
        { start: 0, end: 2, bgmMuted: true },
        { start: 2, end: 2.4, bgmVolume: 0.6 },
        { start: 2.4, end: 5, bgmMuted: true }
      ],
      5,
      0.2,
      0.5
    );

    expect(evaluateBgmEnvelope(spans, 1.9, 5, 0)).toBeCloseTo(0, 5);
    // Peak right at the midpoint 2.2s
    expect(evaluateBgmEnvelope(spans, 2.2, 5, 0)).toBeCloseTo(0.6, 4);
    expect(evaluateBgmEnvelope(spans, 2.1, 5, 0)).toBeCloseTo(0.3, 4);
    expect(evaluateBgmEnvelope(spans, 2.3, 5, 0)).toBeCloseTo(0.3, 4);
    expect(evaluateBgmEnvelope(spans, 2.4, 5, 0)).toBeCloseTo(0, 5);
  });

  test("handles zero fade (hard cuts) and end-of-episode tail fade-out", () => {
    const spans = buildBgmEnvelope(
      [
        { start: 0, end: 5, bgmVolume: 0.4 },
        { start: 5, end: 10, bgmVolume: 0.8 }
      ],
      10,
      0.2,
      0
    );

    expect(evaluateBgmEnvelope(spans, 4.99, 10, 1.2)).toBeCloseTo(0.4, 4);
    expect(evaluateBgmEnvelope(spans, 5.01, 10, 1.2)).toBeCloseTo(0.8, 4);
    // Halfway through 1.2s tail fade (8.8 -> 10.0 => at 9.4s factor is 0.5)
    expect(evaluateBgmEnvelope(spans, 9.4, 10, 1.2)).toBeCloseTo(0.4, 4);
    expect(evaluateBgmEnvelope(spans, 10.0, 10, 1.2)).toBeCloseTo(0, 4);
  });

  test("detects when all scenes are muted vs when one scene boosts from 0 global", () => {
    const allMuted = buildBgmEnvelope(
      [
        { start: 0, end: 5, bgmMuted: true },
        { start: 5, end: 10, bgmMuted: true }
      ],
      10,
      0.2,
      0.3
    );
    expect(hasAudibleBgm(allMuted)).toBe(false);

    const boosted = buildBgmEnvelope(
      [
        { start: 0, end: 5 },
        { start: 5, end: 10, bgmVolume: 0.35 }
      ],
      10,
      0,
      0.3
    );
    expect(hasAudibleBgm(boosted)).toBe(true);
    expect(evaluateBgmEnvelope(boosted, 2, 10, 0)).toBeCloseTo(0, 5);
    expect(evaluateBgmEnvelope(boosted, 7, 10, 0)).toBeCloseTo(0.35, 4);
  });
});
