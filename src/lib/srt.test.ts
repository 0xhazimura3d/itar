import { describe, expect, test } from "bun:test";
import {
  bootstrapScenesFromCaptions,
  buildTimedWords,
  formatHumanDuration,
  formatTimecodeMs,
  parseSrt,
  parseTimecodeMs,
  srtToCaptions
} from "./srt";

describe("SRT & Millisecond Timecode Utils", () => {
  test("formats and parses millisecond timecodes accurately", () => {
    expect(formatTimecodeMs(0)).toBe("00:00.000");
    expect(formatTimecodeMs(12.345)).toBe("00:12.345");
    expect(formatTimecodeMs(65.007)).toBe("01:05.007");
    expect(parseTimecodeMs("01:05.007")).toBe(65.007);
    expect(parseTimecodeMs("12.345")).toBe(12.345);
  });

  test("formats durations into compact human-readable strings", () => {
    expect(formatHumanDuration(0)).toBe("0s");
    expect(formatHumanDuration(-5)).toBe("0s");
    expect(formatHumanDuration(0.6)).toBe("0.6s");
    expect(formatHumanDuration(13)).toBe("13s");
    expect(formatHumanDuration(59.6)).toBe("1m");
    expect(formatHumanDuration(65)).toBe("1m05s");
    expect(formatHumanDuration(120)).toBe("2m");
    expect(formatHumanDuration(133)).toBe("2m13s");
    expect(formatHumanDuration(3600)).toBe("1h");
    expect(formatHumanDuration(3725)).toBe("1h02m05s");
  });

  test("parses Arabic RTL SRT and splits into kinetic beats", () => {
    const sample = `1
00:00:00,000 --> 00:00:03,025
الله سبحانه وتعالى حينما حكى ما يفعله الأحبار والرهبان

2
00:00:03,025 --> 00:00:06,500
لأنهم استُحفظوا كتاب الله فحرفوه`;

    const raw = parseSrt(sample);
    expect(raw.length).toBe(2);
    expect(raw[0].start).toBe(0);
    expect(raw[0].end).toBe(3.025);

    const beats = srtToCaptions(raw, 4);
    expect(beats.length).toBeGreaterThanOrEqual(3);
    expect(beats[0].words?.length).toBeGreaterThan(0);
    expect(beats[beats.length - 1].end).toBe(6.5);
  });

  test("preserves original SRT cue splitting and gaps when preserveOriginalSplitting is enabled", () => {
    const sample = `1
00:00:00,000 --> 00:00:03,000
الله سبحانه وتعالى حينما حكى ما يفعله الأحبار والرهبان

2
00:00:03,400 --> 00:00:06,500
لأنهم استُحفظوا كتاب الله فحرفوه`;

    const raw = parseSrt(sample);
    expect(raw.length).toBe(2);

    // Default behavior splits long cues and bridges 0.4s gap
    const autoSplit = srtToCaptions(raw, 4);
    expect(autoSplit.length).toBeGreaterThan(2);
    expect(autoSplit[autoSplit.length - 2].end).toBe(autoSplit[autoSplit.length - 1].start);

    // Preserved behavior keeps 1:1 cues and original 0.4s gap intact
    const preserved = srtToCaptions(raw, 4, { preserveOriginalSplitting: true });
    expect(preserved.length).toBe(2);
    expect(preserved[0].start).toBe(0);
    expect(preserved[0].end).toBe(3);
    expect(preserved[0].text).toBe(raw[0].text);
    expect(preserved[1].start).toBe(3.4);
    expect(preserved[1].end).toBe(6.5);
    expect(preserved[0].words?.length).toBe(9);
  });

  test("preserves locked scenes when re-bootstrapping from captions", () => {
    const captions = srtToCaptions(
      parseSrt(`1\n00:00:00,000 --> 00:00:04,000\nسطر أول للتجربة\n\n2\n00:00:04,000 --> 00:00:08,000\nسطر ثاني للتجربة`),
      5
    );
    const lockedScene = {
      id: "locked-01",
      type: "media-slot" as const,
      start: 0,
      end: 4,
      locked: true,
      mediaFile: "hero.mp4"
    };
    const { scenes } = bootstrapScenesFromCaptions(captions, [lockedScene], undefined, 8);
    expect(scenes.some((s) => s.id === "locked-01" && s.mediaFile === "hero.mp4")).toBe(true);
    expect(scenes.length).toBe(2);
  });

  test("builds contiguous monotonic spoken word timings for Arabic captions", () => {
    const timed = buildTimedWords("حماس تقول أنها تؤمن", 1.0, 3.0);
    expect(timed.length).toBe(4);
    expect(timed[0].start).toBe(1.0);
    expect(timed[timed.length - 1].end).toBe(3.0);
    for (let i = 0; i < timed.length; i++) {
      expect(timed[i].end).toBeGreaterThan(timed[i].start);
      if (i > 0) expect(timed[i].start).toBe(timed[i - 1].end);
    }
  });
});
