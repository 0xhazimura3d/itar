import type { SceneItem } from "./types";

export const DEFAULT_BGM_VOLUME = 0.2;
export const DEFAULT_BGM_FADE_SEC = 0.3;
export const BGM_END_FADEOUT_SEC = 1.2;

export interface BgmSpan {
  startSec: number;
  endSec: number;
  startVolume: number;
  endVolume: number;
}

const EPS = 0.0005;

export function clampBgmVolume(vol: number): number {
  if (!Number.isFinite(vol)) return DEFAULT_BGM_VOLUME;
  return Math.max(0, Math.min(1, vol));
}

export function clampBgmFadeSec(fadeSec: number | undefined): number {
  if (typeof fadeSec !== "number" || !Number.isFinite(fadeSec)) return DEFAULT_BGM_FADE_SEC;
  return Math.max(0, Math.min(2.5, fadeSec));
}

export function hasSceneBgmOverride(scene: Pick<SceneItem, "bgmMuted" | "bgmVolume">): boolean {
  return Boolean(scene.bgmMuted) || typeof scene.bgmVolume === "number";
}

export function resolveSceneBgmVolume(
  scene: Pick<SceneItem, "bgmMuted" | "bgmVolume"> | null | undefined,
  globalVolume: number
): number {
  const base = clampBgmVolume(globalVolume);
  if (!scene) return base;
  if (scene.bgmMuted) return 0;
  if (typeof scene.bgmVolume === "number" && Number.isFinite(scene.bgmVolume)) {
    return clampBgmVolume(scene.bgmVolume);
  }
  return base;
}

interface FlatSegment {
  start: number;
  end: number;
  volume: number;
}

/**
 * Builds a contiguous, non-overlapping piecewise-linear volume envelope covering [0, duration].
 *
 * Volume decreases (e.g. fading into a muted or quieter scene) ramp down just BEFORE the scene
 * cut so the target scene starts cleanly at its lower/muted level. Volume increases ramp up right
 * AFTER the scene cut so a muted/quiet scene never gets BGM bleeding in early.
 */
export function buildBgmEnvelope(
  scenes: ReadonlyArray<Pick<SceneItem, "start" | "end" | "bgmMuted" | "bgmVolume">>,
  durationSec: number,
  globalVolume: number,
  fadeSec = DEFAULT_BGM_FADE_SEC
): BgmSpan[] {
  const duration = Math.max(0.05, Number.isFinite(durationSec) ? durationSec : 0.05);
  const baseVol = clampBgmVolume(globalVolume);
  const fade = clampBgmFadeSec(fadeSec);

  const sorted = [...scenes].sort((a, b) => a.start - b.start);
  const raw: FlatSegment[] = [];
  let cursor = 0;

  for (const scene of sorted) {
    const sStart = Math.max(0, Math.min(duration, scene.start));
    const sEnd = Math.max(sStart, Math.min(duration, scene.end));
    if (sEnd <= cursor + EPS) continue;

    if (sStart > cursor + EPS) {
      raw.push({ start: cursor, end: sStart, volume: baseVol });
    }
    const segStart = Math.max(cursor, sStart);
    if (sEnd > segStart + EPS) {
      raw.push({
        start: segStart,
        end: sEnd,
        volume: resolveSceneBgmVolume(scene, baseVol)
      });
      cursor = sEnd;
    }
  }

  if (cursor < duration - EPS) {
    raw.push({ start: cursor, end: duration, volume: baseVol });
  }

  if (raw.length === 0) {
    return [{ startSec: 0, endSec: duration, startVolume: baseVol, endVolume: baseVol }];
  }

  // Merge adjacent segments with effectively identical volume
  const merged: FlatSegment[] = [];
  for (const seg of raw) {
    const prev = merged[merged.length - 1];
    if (prev && Math.abs(prev.volume - seg.volume) < EPS) {
      prev.end = seg.end;
    } else {
      merged.push({ ...seg });
    }
  }

  if (fade <= 0.001 || merged.length === 1) {
    return merged.map((seg) => ({
      startSec: seg.start,
      endSec: seg.end,
      startVolume: seg.volume,
      endVolume: seg.volume
    }));
  }

  const spans: BgmSpan[] = [];
  for (let i = 0; i < merged.length; i++) {
    const seg = merged[i];
    const segDur = seg.end - seg.start;
    if (segDur <= EPS) continue;

    const prevVol = i > 0 ? merged[i - 1].volume : seg.volume;
    const nextVol = i < merged.length - 1 ? merged[i + 1].volume : seg.volume;

    // Fade UP occurs at the beginning of the louder segment
    const hasInRamp = i > 0 && seg.volume > prevVol + EPS;
    // Fade DOWN occurs at the end of the louder segment
    const hasOutRamp = i < merged.length - 1 && nextVol < seg.volume - EPS;

    const maxEdgeDur = hasInRamp && hasOutRamp ? segDur * 0.5 : segDur;
    const inDur = hasInRamp ? Math.min(fade, maxEdgeDur) : 0;
    const outDur = hasOutRamp ? Math.min(fade, maxEdgeDur) : 0;

    if (inDur > EPS) {
      spans.push({
        startSec: seg.start,
        endSec: seg.start + inDur,
        startVolume: prevVol,
        endVolume: seg.volume
      });
    }

    const midStart = seg.start + inDur;
    const midEnd = seg.end - outDur;
    if (midEnd > midStart + EPS) {
      spans.push({
        startSec: midStart,
        endSec: midEnd,
        startVolume: seg.volume,
        endVolume: seg.volume
      });
    }

    if (outDur > EPS) {
      spans.push({
        startSec: seg.end - outDur,
        endSec: seg.end,
        startVolume: seg.volume,
        endVolume: nextVol
      });
    }
  }

  if (spans.length === 0) {
    return [{ startSec: 0, endSec: duration, startVolume: baseVol, endVolume: baseVol }];
  }

  return spans;
}

/**
 * Evaluates the BGM envelope at a given time (in seconds), optionally including the
 * end-of-video fade-out so live preview matches FFmpeg export.
 */
export function evaluateBgmEnvelope(
  spans: ReadonlyArray<BgmSpan>,
  timeSec: number,
  durationSec: number,
  endFadeOutSec = BGM_END_FADEOUT_SEC
): number {
  if (spans.length === 0) return 0;
  const t = Math.max(0, Number.isFinite(timeSec) ? timeSec : 0);

  let vol = spans[spans.length - 1].endVolume;
  if (t <= spans[0].startSec) {
    vol = spans[0].startVolume;
  } else {
    // Binary search for the span containing t
    let lo = 0;
    let hi = spans.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const s = spans[mid];
      if (t < s.startSec) {
        hi = mid - 1;
      } else if (t >= s.endSec && mid < spans.length - 1) {
        lo = mid + 1;
      } else {
        const len = s.endSec - s.startSec;
        if (len <= EPS || Math.abs(s.endVolume - s.startVolume) < EPS) {
          vol = s.startVolume;
        } else {
          const frac = Math.max(0, Math.min(1, (t - s.startSec) / len));
          vol = s.startVolume + (s.endVolume - s.startVolume) * frac;
        }
        break;
      }
    }
  }

  // Apply end-of-episode tail fade-out (matching FFmpeg afade=t=out)
  if (endFadeOutSec > 0 && durationSec > 0) {
    const fadeStart = Math.max(0, durationSec - endFadeOutSec);
    if (t > fadeStart) {
      const actualFadeDur = Math.max(0.001, durationSec - fadeStart);
      const tailFactor = Math.max(0, Math.min(1, 1 - (t - fadeStart) / actualFadeDur));
      vol *= tailFactor;
    }
  }

  return Math.max(0, Math.min(1, vol));
}

export function hasAudibleBgm(spans: ReadonlyArray<BgmSpan>): boolean {
  return spans.some((s) => s.startVolume > 0.001 || s.endVolume > 0.001);
}
