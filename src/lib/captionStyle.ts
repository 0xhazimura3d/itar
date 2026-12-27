import type { BrandProfile, CaptionBeat } from "./types";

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
  if (!beat) return { ...base, highlightEnabled: true };
  const over: Partial<ResolvedCaptionStyle> = {};
  for (const key of CAPTION_OVERRIDE_KEYS) copyOverride(beat, key, over);
  return { ...base, ...over };
}

/** Patch that wipes every style override back to the profile defaults. */
export function clearCaptionOverrides(): Partial<CaptionBeat> {
  const out: Record<string, undefined> = {};
  for (const key of CAPTION_OVERRIDE_KEYS) out[key] = undefined;
  return out as Partial<CaptionBeat>;
}
