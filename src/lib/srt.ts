import type { BrandProfile, CaptionBeat, CaptionWord, SceneItem } from "./types";

export interface RawSrtEntry {
  index: number;
  start: number;
  end: number;
  text: string;
}

export function roundMs(sec: number): number {
  return Math.round(Math.max(0, sec) * 1000) / 1000;
}

export function parseSrtTimestamp(ts: string): number {
  const m = ts.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!m) return 0;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const s = Number(m[3]);
  const ms = Number(m[4].padEnd(3, "0"));
  return roundMs(h * 3600 + min * 60 + s + ms / 1000);
}

export function formatTimecodeMs(sec: number): string {
  const clamped = Math.max(0, sec);
  const totalMs = Math.round(clamped * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

/**
 * Formats a duration in seconds into compact human-readable form (e.g. "0s", "42s", "2m13s", "1h05m12s").
 */
export function formatHumanDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0s";
  if (seconds < 1) return `${seconds.toFixed(1)}s`;
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    const mStr = String(m).padStart(2, "0");
    const sStr = String(s).padStart(2, "0");
    return s > 0 ? `${h}h${mStr}m${sStr}s` : m > 0 ? `${h}h${mStr}m` : `${h}h`;
  }
  if (m > 0) {
    return s > 0 ? `${m}m${String(s).padStart(2, "0")}s` : `${m}m`;
  }
  return `${s}s`;
}

export function parseTimecodeMs(str: string): number | null {
  const clean = str.trim();
  // Pure seconds like "12.345" or "12"
  if (/^\d+(\.\d+)?$/.test(clean)) {
    return roundMs(parseFloat(clean));
  }
  // MM:SS.mmm or HH:MM:SS.mmm
  const parts = clean.split(":");
  if (parts.length === 2) {
    const m = parseInt(parts[0], 10);
    const s = parseFloat(parts[1]);
    if (!Number.isNaN(m) && !Number.isNaN(s)) return roundMs(m * 60 + s);
  }
  if (parts.length === 3) {
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const s = parseFloat(parts[2]);
    if (!Number.isNaN(h) && !Number.isNaN(m) && !Number.isNaN(s)) {
      return roundMs(h * 3600 + m * 60 + s);
    }
  }
  return null;
}

export function parseSrt(raw: string): RawSrtEntry[] {
  const normalized = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split(/\n{2,}/);
  const entries: RawSrtEntry[] = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) continue;

    let timeIdx = 0;
    if (!lines[0].includes("-->") && lines[1]?.includes("-->")) {
      timeIdx = 1;
    }
    const timeLine = lines[timeIdx];
    const arrow = timeLine.split("-->");
    if (arrow.length !== 2) continue;

    const start = parseSrtTimestamp(arrow[0]);
    const end = parseSrtTimestamp(arrow[1]);
    const text = lines
      .slice(timeIdx + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (text && end > start) {
      entries.push({
        index: entries.length + 1,
        start,
        end,
        text
      });
    }
  }
  return entries;
}

const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const PUNCT_EDGE_RE = /[.,،؛;:!?؟…]+$/;

export function buildTimedWords(text: string, start: number, end: number): CaptionWord[] {
  const rawWords = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (rawWords.length === 0) return [];
  const totalDur = Math.max(0.05, end - start);
  const weights = rawWords.map((w) => {
    const clean = w.replace(ARABIC_DIACRITICS_RE, "").replace(/[^\p{L}\p{N}]/gu, "");
    const pauseBonus = PUNCT_EDGE_RE.test(w) ? 1.15 : 0;
    return 1.6 + Math.max(1, clean.length) * 0.85 + pauseBonus;
  });
  const sumW = weights.reduce((a, b) => a + b, 0);
  let cursor = start;

  return rawWords.map((word, idx) => {
    const share = (weights[idx] / sumW) * totalDur;
    const wEnd = idx === rawWords.length - 1 ? end : roundMs(cursor + share);
    const cw: CaptionWord = { word, start: roundMs(cursor), end: wEnd };
    cursor = wEnd;
    return cw;
  });
}

export interface SrtToCaptionsOptions {
  /** When true, keeps each original SRT cue and its timestamps intact without word-count splitting or gap bridging. */
  preserveOriginalSplitting?: boolean;
}

/**
 * Converts raw SRT entries into CaptionBeats.
 * By default splits long cues by `maxWordsPerBeat` and bridges brief pauses (<= 0.6s);
 * set `options.preserveOriginalSplitting = true` to keep original SRT cues 1:1.
 */
export function srtToCaptions(
  entries: RawSrtEntry[],
  maxWordsPerBeat = 5,
  options?: SrtToCaptionsOptions
): CaptionBeat[] {
  const beats: CaptionBeat[] = [];
  const preserveOriginal = Boolean(options?.preserveOriginalSplitting);
  const limit = Math.max(2, maxWordsPerBeat);

  for (const entry of entries) {
    const words = entry.text.split(/\s+/).filter(Boolean);
    if (preserveOriginal || words.length <= limit) {
      beats.push({
        id: `cap-${String(beats.length + 1).padStart(3, "0")}`,
        start: entry.start,
        end: entry.end,
        text: entry.text,
        words: buildTimedWords(entry.text, entry.start, entry.end)
      });
      continue;
    }

    const totalChunks = Math.ceil(words.length / limit);
    const chunkSize = Math.ceil(words.length / totalChunks);
    const allTimed = buildTimedWords(entry.text, entry.start, entry.end);

    for (let i = 0; i < words.length; i += chunkSize) {
      const slice = allTimed.slice(i, i + chunkSize);
      if (!slice.length) continue;
      const chunkText = slice.map((w) => w.word).join(" ");
      beats.push({
        id: `cap-${String(beats.length + 1).padStart(3, "0")}`,
        start: slice[0].start,
        end: slice[slice.length - 1].end,
        text: chunkText,
        words: slice
      });
    }
  }

  // Bridge brief natural breath pauses (<= 0.6s) between consecutive beats by extending
  // each beat's display end to the next beat's start while keeping word timestamps untouched
  // so spoken highlights stay locked to audio without blank flashes on the caption track.
  if (!preserveOriginal) {
    for (let i = 0; i < beats.length - 1; i++) {
      const gap = beats[i + 1].start - beats[i].end;
      if (gap > 0 && gap <= 0.6) {
        beats[i].end = beats[i + 1].start;
      }
    }
  }

  return beats;
}

/**
 * Generates draft visual slots aligned to caption boundaries (~targetSceneSec each),
 * preserving any locked scenes from the existing storyboard!
 */
export function bootstrapScenesFromCaptions(
  captions: CaptionBeat[],
  existingScenes: SceneItem[],
  profile: BrandProfile | undefined,
  audioDuration?: number
): { scenes: SceneItem[]; duration: number } {
  const targetSec = profile?.motion?.targetSceneSec ?? profile?.cinematic?.targetSceneSec ?? 3.5;
  const isPolaroid =
    profile?.framing?.mode === "polaroid" ||
    (!profile?.framing && profile?.layout === "evidence-board");
  const outroEnabled = (profile?.outro?.mode ?? "logo-cta") !== "none";
  const autoOutro = outroEnabled && Boolean(profile?.outro?.autoAppend ?? profile?.cinematic?.autoAppendOutro);
  const outroDur = profile?.outro?.durationSec ?? profile?.cinematic?.outroDurationSec ?? 3.5;
  const defaultMotion = profile?.motion?.defaultMotion ?? "zoom-in-slow";
  const alternateMotion = profile?.motion?.alternateMotion ?? true;
  const defaultTransition = profile?.motion?.defaultTransition ?? "none";
  const defaultTransitionDur = profile?.motion?.defaultTransitionDuration ?? 0.35;

  const lastCapEnd = captions.length ? captions[captions.length - 1].end : 0;
  let totalDur = Math.max(lastCapEnd, audioDuration || 0, 5.0);

  // Preserve locked scenes
  const locked = existingScenes.filter((s) => s.locked);

  const generated: SceneItem[] = [];
  if (captions.length === 0) {
    generated.push({
      id: "slot-01",
      type: isPolaroid ? "pinned-photo" : "media-slot",
      start: 0,
      end: roundMs(totalDur),
      locked: false,
      surface: profile?.background?.defaultSurface || "carbon",
      label: "Scene 1",
      cueText: "",
      motion: defaultMotion,
      mediaFile: "",
      sfx: "auto",
      transition: "none",
      transitionDuration: defaultTransitionDur,
      props: {}
    });
  } else {
    let slotIdx = 1;
    let groupStart = 0;
    let groupTexts: string[] = [];

    for (let i = 0; i < captions.length; i++) {
      const cap = captions[i];
      groupTexts.push(cap.text);
      const elapsed = cap.end - groupStart;
      const isLast = i === captions.length - 1;

      if (elapsed >= targetSec || isLast) {
        const end = isLast ? roundMs(Math.max(cap.end, audioDuration || cap.end)) : cap.end;
        const cue = groupTexts.join(" ").trim();
        const label = cue.split(/\s+/).slice(0, 5).join(" ");
        const motionForSlot =
          alternateMotion && slotIdx % 2 === 0
            ? defaultMotion === "zoom-out"
              ? "zoom-in-slow"
              : "zoom-out"
            : defaultMotion;
        generated.push({
          id: `slot-${String(slotIdx).padStart(2, "0")}`,
          type: isPolaroid ? "pinned-photo" : "media-slot",
          start: roundMs(groupStart),
          end,
          locked: false,
          surface: slotIdx % 2 === 1 ? "carbon" : "paper",
          label: label || `Scene ${slotIdx}`,
          cueText: cue,
          motion: motionForSlot,
          mediaFile: "",
          sfx: "auto",
          transition: slotIdx === 1 ? "none" : defaultTransition,
          transitionDuration: defaultTransitionDur,
          props: {}
        });
        slotIdx++;
        groupStart = end;
        groupTexts = [];
      }
    }
  }

  // Merge locked scenes back in, replacing overlapping draft slots
  let merged: SceneItem[] = [];
  if (locked.length > 0) {
    merged = [...locked];
    for (const draft of generated) {
      const overlaps = locked.some((l) => draft.start < l.end - 0.05 && draft.end > l.start + 0.05);
      if (!overlaps) {
        merged.push(draft);
      }
    }
    merged.sort((a, b) => a.start - b.start);
  } else {
    merged = generated;
  }

  // Auto-append brand-outro if profile requests it and none exists
  if (autoOutro && !merged.some((s) => s.type === "brand-outro")) {
    const outroStart = merged.length ? merged[merged.length - 1].end : totalDur;
    const outroEnd = roundMs(outroStart + outroDur);
    merged.push({
      id: "brand-outro",
      type: "brand-outro",
      start: outroStart,
      end: outroEnd,
      locked: false,
      surface: "carbon",
      label: "Brand Outro",
      cueText: "",
      motion: "static",
      mediaFile: "",
      hideCaptions: true,
      sfx: "none",
      props: {}
    });
    totalDur = outroEnd;
  } else if (merged.length) {
    totalDur = Math.max(totalDur, merged[merged.length - 1].end);
  }

  return { scenes: merged, duration: roundMs(totalDur) };
}

export function exportCaptionsToSrt(captions: CaptionBeat[]): string {
  const fmt = (sec: number) => {
    const totalMs = Math.round(Math.max(0, sec) * 1000);
    const ms = totalMs % 1000;
    const totalSec = Math.floor(totalMs / 1000);
    const s = totalSec % 60;
    const m = Math.floor(totalSec / 60) % 60;
    const h = Math.floor(totalSec / 3600);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
  };
  return captions
    .map((c, i) => `${i + 1}\n${fmt(c.start)} --> ${fmt(c.end)}\n${c.text}\n`)
    .join("\n");
}
