import type { BrandProfile, CaptionAnimationMode, CaptionBeat } from "./types";

export const CAPTION_ANIMATION_OPTIONS: ReadonlyArray<{
  value: CaptionAnimationMode;
  label: string;
}> = [
  { value: "fade-slide", label: "Fade + Slide" },
  { value: "lyrics-queue", label: "Lines Queue (Prev / Main / Next)" },
  { value: "typewriter", label: "Word-by-Word Reveal" },
  { value: "slide-up-mask", label: "Masked Slide-Up" },
  { value: "blur-reveal", label: "Cinematic Blur Reveal" },
  { value: "scale-bounce", label: "Elastic Bounce" },
  { value: "pop", label: "Pop Scale" },
  { value: "none", label: "None (Instant)" }
];

export type ProfileCaptions = BrandProfile["captions"];

/** Profile caption style with the per-beat overrides layered on top. */
export interface ResolvedCaptionStyle extends ProfileCaptions {
  /** Per-beat font family (profile default: typography.bodyUi) */
  fontFamily?: string;
  /** Per-beat font weight (profile default: captions.fontWeight) */
  fontWeight?: number;
  /** Kill switch for word highlight / karaoke pill on this beat only */
  highlightEnabled?: boolean;
}

/** Every CaptionBeat field that acts as a style override on top of the profile. */
export const CAPTION_OVERRIDE_KEYS = [
  "style",
  "fontFamily",
  "fontWeight",
  "pillText",
  "pillBg",
  "upcomingText",
  "highlightEnabled",
  "highlightMode",
  "highlightBg",
  "highlightText",
  "strokeColor",
  "strokeWidth",
  "lineHeight",
  "letterSpacing",
  "uppercase",
  "animation"
] as const satisfies readonly (keyof CaptionBeat)[];

export type CaptionOverrideKey = (typeof CAPTION_OVERRIDE_KEYS)[number];

function copyOverride<K extends CaptionOverrideKey>(
  beat: CaptionBeat,
  key: K,
  out: Partial<ResolvedCaptionStyle>
) {
  const value = beat[key];
  if (value !== undefined) {
    (out as Record<string, unknown>)[key] = value;
  }
}

/** Profile captions with every defined per-beat override applied (undefined = inherit). */
export function mergeCaptionStyle(
  base: ProfileCaptions,
  beat?: CaptionBeat | null
): ResolvedCaptionStyle {
  if (!beat) return { ...base };
  const over: Partial<ResolvedCaptionStyle> = {};
  for (const key of CAPTION_OVERRIDE_KEYS) copyOverride(beat, key, over);
  return { ...base, ...over };
}

/** Whether spoken word-by-word highlighting is enabled for a profile's caption config. */
export function isWordHighlightEnabled(captions: Pick<ProfileCaptions, "style" | "wordHighlightEnabled">): boolean {
  if (typeof captions.wordHighlightEnabled === "boolean") {
    return captions.wordHighlightEnabled;
  }
  return captions.style === "torn-paper" || captions.style === "karaoke-box";
}

/** Picks a readable contrasting ink (#111111 or #FAF4E8) for a hex background color. */
export function contrastingHighlightInk(hexBg: string): string {
  const clean = (hexBg || "").replace(/^#/, "").trim();
  if (clean.length !== 6) return "#111111";
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if ([r, g, b].some(Number.isNaN)) return "#111111";
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.55 ? "#111111" : "#FAF4E8";
}

/** Patch that wipes every style override back to the profile defaults. */
export function clearCaptionOverrides(): Partial<CaptionBeat> {
  const out: Record<string, undefined> = {};
  for (const key of CAPTION_OVERRIDE_KEYS) out[key] = undefined;
  return out as Partial<CaptionBeat>;
}
