import type {
  BrandProfile,
  OutroSocialConfig,
  OutroSocialItem,
  SocialIconAnimation,
  SocialIconLayout,
  SocialIconStyle,
  SocialPlatformId,
  Storyboard
} from "../types";
import { fillTextCenteredY } from "./arabicText";

export interface SocialPlatformSpec {
  id: SocialPlatformId;
  label: string;
  brandColor: string;
  /** Optional multi-stop brand gradient (e.g. Instagram) */
  brandGradient?: readonly [string, string, string];
  /** Glyph color when drawn over the official brand background */
  iconInk: string;
  /** 24x24 viewBox SVG path data strings */
  paths: readonly string[];
  fillRule?: "nonzero" | "evenodd";
}

export const SOCIAL_PLATFORMS: readonly SocialPlatformSpec[] = [
  {
    id: "youtube",
    label: "YouTube",
    brandColor: "#FF0000",
    iconInk: "#FFFFFF",
    paths: [
      "M23.5 6.19a3.02 3.02 0 0 0-2.12-2.14C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.38.55A3.02 3.02 0 0 0 .5 6.19 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.81 3.02 3.02 0 0 0 2.12 2.14c1.88.55 9.38.55 9.38.55s7.5 0 9.38-.55a3.02 3.02 0 0 0 2.12-2.14A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.81zM9.6 15.6V8.4l6.27 3.6-6.27 3.6z"
    ]
  },
  {
    id: "tiktok",
    label: "TikTok",
    brandColor: "#111113",
    iconInk: "#FFFFFF",
    paths: [
      "M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .59.04.88.13V9.4a6.34 6.34 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43V8.76a8.16 8.16 0 0 0 4.77 1.52V6.84a4.85 4.85 0 0 1-1.04-.15z"
    ]
  },
  {
    id: "instagram",
    label: "Instagram",
    brandColor: "#E1306C",
    brandGradient: ["#FEDA75", "#D62976", "#4F5BD5"],
    iconInk: "#FFFFFF",
    paths: [
      "M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.43.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23a3.7 3.7 0 0 1-.9 1.38 3.7 3.7 0 0 1-1.38.9c-.43.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.7 3.7 0 0 1-1.38-.9 3.7 3.7 0 0 1-.9-1.38c-.16-.43-.36-1.06-.41-2.23C2.17 15.58 2.16 15.2 2.16 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.43-.16 1.06-.36 2.23-.41C8.42 2.17 8.8 2.16 12 2.16M12 0C8.74 0 8.33.01 7.05.07 5.78.13 4.9.33 4.14.63a5.86 5.86 0 0 0-2.12 1.39A5.86 5.86 0 0 0 .63 4.14C.33 4.9.13 5.78.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.06 1.27.26 2.15.56 2.91.31.79.72 1.47 1.39 2.12a5.86 5.86 0 0 0 2.12 1.39c.76.3 1.64.5 2.91.56C8.33 23.99 8.74 24 12 24s3.67-.01 4.95-.07c1.27-.06 2.15-.26 2.91-.56a5.86 5.86 0 0 0 2.12-1.39 5.86 5.86 0 0 0 1.39-2.12c.3-.76.5-1.64.56-2.91.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95c-.06-1.27-.26-2.15-.56-2.91a5.86 5.86 0 0 0-1.39-2.12A5.86 5.86 0 0 0 19.86.63c-.76-.3-1.64-.5-2.91-.56C15.67.01 15.26 0 12 0z",
      "M12 5.84A6.16 6.16 0 1 0 18.16 12 6.16 6.16 0 0 0 12 5.84zm0 10.16A4 4 0 1 1 16 12a4 4 0 0 1-4 4z",
      "M19.85 5.59a1.44 1.44 0 1 1-2.88 0 1.44 1.44 0 0 1 2.88 0z"
    ]
  },
  {
    id: "x",
    label: "X (Twitter)",
    brandColor: "#141416",
    iconInk: "#FFFFFF",
    paths: [
      "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"
    ]
  },
  {
    id: "facebook",
    label: "Facebook",
    brandColor: "#1877F2",
    iconInk: "#FFFFFF",
    paths: [
      "M15.12 5.32H17V2.14A26.11 26.11 0 0 0 14.26 2c-2.72 0-4.58 1.66-4.58 4.7v2.62H6.61v3.56h3.07V22h3.68v-9.12h3.06l.46-3.56h-3.52V7.05c0-1.05.29-1.73 1.76-1.73z"
    ]
  },
  {
    id: "telegram",
    label: "Telegram",
    brandColor: "#229ED9",
    iconInk: "#FFFFFF",
    paths: [
      "M21.93 3.24a1.3 1.3 0 0 0-1.36-.19L2.27 10.22a1.15 1.15 0 0 0 .08 2.16l4.46 1.46 1.72 5.38a1.05 1.05 0 0 0 1.72.44l2.5-2.37 4.53 3.35a1.3 1.3 0 0 0 2.04-.78l2.97-15.27a1.3 1.3 0 0 0-.36-1.35zm-4.18 4.16-7.65 6.84-.3 3.19-1.22-3.95 9.17-6.08z"
    ]
  },
  {
    id: "whatsapp",
    label: "WhatsApp",
    brandColor: "#25D366",
    iconInk: "#FFFFFF",
    paths: [
      "M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.89 9.89 0 0 0 4.74 1.2h.01c5.46 0 9.91-4.45 9.91-9.91a9.85 9.85 0 0 0-2.9-7.01A9.85 9.85 0 0 0 12.04 2zm5.79 14.09c-.24.68-1.41 1.3-1.95 1.38-.5.07-1.14.1-1.84-.12-.43-.14-.98-.32-1.69-.62-2.97-1.28-4.91-4.29-5.06-4.49-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.48.27-.3.59-.37.79-.37h.57c.18 0 .43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.39-.44.52-.15.15-.3.31-.13.61.17.3.77 1.27 1.65 2.06 1.13 1.01 2.09 1.32 2.39 1.47.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.73.82 2.03.97.3.15.5.22.57.34.07.13.07.72-.17 1.4z"
    ]
  },
  {
    id: "snapchat",
    label: "Snapchat",
    brandColor: "#FFFC00",
    iconInk: "#111111",
    paths: [
      "M12.21 2.03c-2.66 0-5.16 1.42-5.93 4.19-.21.75-.16 2.17-.09 3.25-.36.14-.72.07-1.08-.05-.26-.09-.54-.14-.81-.11-.52.06-.92.42-.93.92-.01.66.64 1.05 1.26 1.27.49.17 1.15.38 1.28.76.12.35-.14.84-.38 1.25-.67 1.13-1.8 2.14-3.13 2.55-.38.12-.64.44-.59.84.08.66.86.96 1.88 1.13.34.06.51.18.61.55.12.44.23.81.66.87.48.06 1.05-.13 1.83-.13.59 0 1.24.09 1.98.54.82.5 1.68 1.1 3.23 1.1 1.56 0 2.42-.6 3.24-1.1.73-.45 1.38-.54 1.97-.54.79 0 1.35.19 1.83.13.43-.06.54-.43.66-.87.1-.37.27-.49.61-.55 1.02-.17 1.8-.47 1.88-1.13.05-.4-.21-.72-.59-.84-1.33-.41-2.46-1.42-3.13-2.55-.24-.41-.5-.9-.38-1.25.13-.38.79-.59 1.28-.76.62-.22 1.27-.61 1.26-1.27-.01-.5-.41-.86-.93-.92-.27-.03-.55.02-.81.11-.36.12-.72.19-1.08.05.07-1.08.12-2.5-.09-3.25-.77-2.77-3.27-4.19-5.93-4.19z"
    ]
  },
  {
    id: "threads",
    label: "Threads",
    brandColor: "#141416",
    iconInk: "#FFFFFF",
    paths: [
      "M16.97 11.12a6.44 6.44 0 0 0-.47-.22c-.28-2.61-1.7-4.11-4.3-4.13h-.05c-1.56 0-2.85.67-3.65 1.88l1.62 1.11c.48-.73 1.25-1.08 2.04-1.08h.03c1.09.01 1.92.34 2.27 1.66a8.63 8.63 0 0 0-2.16-.25c-2.68.02-4.4 1.56-4.36 3.74.02 1.11.49 2.1 1.32 2.79.77.64 1.78.96 2.86.92 1.44-.05 2.57-.6 3.35-1.63.56-.74.93-1.68 1.09-2.82.66.4 1.15.93 1.42 1.56.45 1.04.48 2.75-.91 4.14-1.22 1.22-2.69 1.75-4.91 1.77-2.46-.02-4.32-.81-5.53-2.34-1.14-1.44-1.73-3.5-1.75-6.13.02-2.63.61-4.69 1.75-6.13 1.21-1.53 3.07-2.32 5.53-2.34 2.48.02 4.37.82 5.62 2.38.61.76 1.08 1.7 1.4 2.8l1.9-.51c-.39-1.41-.99-2.62-1.81-3.64C17.6 2.87 15.17 1.83 12.1 1.8h-.03c-3.06.03-5.47 1.07-7.17 3.1C3.37 6.72 2.58 9.28 2.55 12.5v.02c.03 3.22.82 5.78 2.35 7.6 1.7 2.03 4.11 3.07 7.17 3.1h.03c2.74-.02 4.68-.74 6.29-2.35 2.13-2.13 2.07-4.78 1.37-6.4-.5-1.15-1.43-2.12-2.79-2.75zm-4.97 4.49c-1.18.06-2.4-.46-2.44-1.64-.03-.87.62-1.84 2.66-1.96.24-.01.47-.02.7-.02.63 0 1.22.06 1.76.18-.2 2.52-1.38 3.38-2.68 3.44z"
    ]
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    brandColor: "#0A66C2",
    iconInk: "#FFFFFF",
    paths: [
      "M6.94 5a2 2 0 1 1-4-.002 2 2 0 0 1 4 .002zM7 8.48H3V21h4V8.48zm6.32 0H9.34V21h3.94v-6.57c0-3.66 4.77-4 4.77 0V21H22v-7.93c0-6.17-7.06-5.94-8.72-2.91l.04-1.68z"
    ]
  },
  {
    id: "reddit",
    label: "Reddit",
    brandColor: "#FF4500",
    iconInk: "#FFFFFF",
    paths: [
      "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm5.82 11.41a1.55 1.55 0 0 1 .04.35c0 2.57-2.99 4.65-6.68 4.65s-6.68-2.08-6.68-4.65a1.55 1.55 0 0 1 .04-.35 1.65 1.65 0 0 1-.82-1.42 1.66 1.66 0 0 1 2.8-1.2 8.1 8.1 0 0 1 4.4-1.38l.84-3.95a.35.35 0 0 1 .41-.27l2.79.59a1.18 1.18 0 1 1-.15.69l-2.43-.52-.74 3.49a8.06 8.06 0 0 1 4.35 1.38 1.66 1.66 0 0 1 2.8 1.2c0 .6-.33 1.13-.82 1.42zM8.5 13.05a1.18 1.18 0 1 0 0 2.36 1.18 1.18 0 0 0 0-2.36zm7 0a1.18 1.18 0 1 0 0 2.36 1.18 1.18 0 0 0 0-2.36zm-.9 3.6c-.76.76-2.04.82-2.6.82-.56 0-1.84-.06-2.6-.82a.32.32 0 0 1 .45-.45c.48.48 1.49.65 2.15.65.66 0 1.67-.17 2.15-.65a.32.32 0 0 1 .45.45z"
    ],
    fillRule: "evenodd"
  },
  {
    id: "discord",
    label: "Discord",
    brandColor: "#5865F2",
    iconInk: "#FFFFFF",
    paths: [
      "M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52.07.07 0 0 0-.08.04c-.21.38-.45.87-.61 1.26a18.27 18.27 0 0 0-5.48 0c-.16-.39-.41-.88-.62-1.26a.08.08 0 0 0-.08-.04 19.74 19.74 0 0 0-4.89 1.52.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-2a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.89.08.08 0 0 1-.01-.13c.13-.09.25-.19.37-.29a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08.01c.12.1.24.2.37.29a.08.08 0 0 1-.01.13c-.6.35-1.22.65-1.87.89a.08.08 0 0 0-.04.11c.36.7.77 1.37 1.23 2a.08.08 0 0 0 .08.03 19.83 19.83 0 0 0 6-3.03.08.08 0 0 0 .03-.06c.5-5.18-.84-9.68-3.55-13.66a.06.06 0 0 0-.03-.03zM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42zm7.97 0c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42z"
    ]
  },
  {
    id: "twitch",
    label: "Twitch",
    brandColor: "#9146FF",
    iconInk: "#FFFFFF",
    paths: [
      "M4.26 2L2 5.43v13.86h5.14V22l2.74-2.71h4.12L22 11.43V2H4.26zm15.86 8.57l-3.43 3.43h-4.12l-2.74 2.71V14H6.14V3.86h13.98v6.71zM16.69 6.57h-1.85v5.14h1.85V6.57zm-5.14 0H9.7v5.14h1.85V6.57z"
    ]
  },
  {
    id: "spotify",
    label: "Spotify",
    brandColor: "#1DB954",
    iconInk: "#FFFFFF",
    paths: [
      "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.59 14.42a.62.62 0 0 1-.86.21c-2.35-1.44-5.31-1.76-8.8-.96a.62.62 0 1 1-.28-1.22c3.81-.87 7.09-.5 9.73 1.11.29.18.38.56.21.86zm1.22-2.72a.78.78 0 0 1-1.07.26c-2.69-1.65-6.79-2.13-9.97-1.17a.78.78 0 1 1-.45-1.49c3.63-1.1 8.15-.57 11.23 1.33.37.23.49.71.26 1.07zm.11-2.83c-3.22-1.91-8.54-2.09-11.62-1.15a.93.93 0 1 1-.54-1.79c3.53-1.07 9.41-.86 13.11 1.34a.93.93 0 0 1-.95 1.6z"
    ]
  },
  {
    id: "website",
    label: "Website",
    brandColor: "#0EA5E9",
    iconInk: "#FFFFFF",
    paths: [
      "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.93 6h-2.95a15.65 15.65 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.93 8zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14a7.9 7.9 0 0 1 0-4h3.38a16.5 16.5 0 0 0-.14 2c0 .68.05 1.35.14 2H4.26zm.81 2h2.95c.32 1.25.78 2.45 1.38 3.56A7.99 7.99 0 0 1 5.07 16zm2.95-8H5.07a7.99 7.99 0 0 1 4.33-3.56A15.65 15.65 0 0 0 8.02 8zM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66a14.7 14.7 0 0 1-.16-2c0-.68.06-1.35.16-2h4.68c.1.65.16 1.32.16 2s-.06 1.35-.16 2zm.26 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56zM16.36 14c.09-.65.14-1.32.14-2s-.05-1.35-.14-2h3.38a7.9 7.9 0 0 1 0 4h-3.38z"
    ]
  },
  {
    id: "podcast",
    label: "Podcast",
    brandColor: "#8B5CF6",
    iconInk: "#FFFFFF",
    paths: [
      "M12 2a9 9 0 0 0-5.14 16.39.85.85 0 0 0 .97-1.4A7.3 7.3 0 1 1 16.17 17a.85.85 0 1 0 .97 1.4A9 9 0 0 0 12 2zm0 3.7a5.3 5.3 0 0 0-3.23 9.5.85.85 0 0 0 1.03-1.35 3.6 3.6 0 1 1 4.4 0 .85.85 0 1 0 1.03 1.35A5.3 5.3 0 0 0 12 5.7zm0 3.1a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zm-1.4 5.95a1.4 1.4 0 0 1 2.8 0l.48 5.28a1.4 1.4 0 0 1-1.39 1.52h-.98a1.4 1.4 0 0 1-1.39-1.52l.48-5.28z"
    ]
  }
];

export const SOCIAL_PLATFORM_MAP: Readonly<Record<SocialPlatformId, SocialPlatformSpec>> =
  SOCIAL_PLATFORMS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<SocialPlatformId, SocialPlatformSpec>
  );

export const SOCIAL_STYLE_OPTIONS: Array<{ value: SocialIconStyle; label: string }> = [
  { value: "brand-circle", label: "Brand Circles" },
  { value: "brand-rounded", label: "Brand Rounded Squares" },
  { value: "glass-circle", label: "Frosted Glass Circles" },
  { value: "outline-circle", label: "Minimal Outline Rings" },
  { value: "solid-accent", label: "Brand Accent Badges" },
  { value: "monochrome-clean", label: "Clean Floating Glyphs" },
  { value: "pill-handle", label: "Handle Pills" }
];

export const SOCIAL_LAYOUT_OPTIONS: Array<{ value: SocialIconLayout; label: string }> = [
  { value: "row", label: "Horizontal Row" },
  { value: "grid-2", label: "2-Column Grid" },
  { value: "stacked", label: "Vertical Stack" }
];

export const SOCIAL_ANIMATION_OPTIONS: Array<{ value: SocialIconAnimation; label: string }> = [
  { value: "stagger-pop", label: "Stagger Spring Pop" },
  { value: "slide-up", label: "Stagger Slide Up" },
  { value: "fade", label: "Smooth Fade In" },
  { value: "none", label: "Static (Instant)" }
];

const cachedPaths = new Map<SocialPlatformId, Path2D[]>();

function getPlatformPaths(id: SocialPlatformId): Path2D[] {
  let list = cachedPaths.get(id);
  if (!list) {
    const spec = SOCIAL_PLATFORM_MAP[id];
    list = spec ? spec.paths.map((d) => new Path2D(d)) : [];
    cachedPaths.set(id, list);
  }
  return list;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t, 0, 1);
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeOutBack = (t: number) => {
  const c = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
};

const RTL_RE = /[\u0590-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function hexLuminance(hex: string): number {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length !== 6) return 0.5;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawPlatformGlyph(
  ctx: CanvasRenderingContext2D,
  platform: SocialPlatformId,
  cx: number,
  cy: number,
  glyphPx: number,
  ink: string
) {
  const spec = SOCIAL_PLATFORM_MAP[platform];
  if (!spec) return;
  const paths = getPlatformPaths(platform);
  const scale = glyphPx / 24;
  ctx.save();
  ctx.translate(cx - glyphPx / 2, cy - glyphPx / 2);
  ctx.scale(scale, scale);

  // Subtle signature chromatic offset on TikTok when drawn on dark brand circle
  if (platform === "tiktok" && ink.toLowerCase() === "#ffffff") {
    ctx.save();
    ctx.translate(-0.7, -0.5);
    ctx.fillStyle = "rgba(37, 244, 238, 0.85)";
    for (const p of paths) ctx.fill(p, spec.fillRule ?? "nonzero");
    ctx.restore();

    ctx.save();
    ctx.translate(0.7, 0.5);
    ctx.fillStyle = "rgba(254, 44, 85, 0.85)";
    for (const p of paths) ctx.fill(p, spec.fillRule ?? "nonzero");
    ctx.restore();
  }

  ctx.fillStyle = ink;
  for (const p of paths) {
    ctx.fill(p, spec.fillRule ?? "nonzero");
  }
  ctx.restore();
}

function drawBadgeFill(
  ctx: CanvasRenderingContext2D,
  spec: SocialPlatformSpec,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  style: SocialIconStyle,
  accent: string,
  customColor: string
): string {
  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, radius);

  if (style === "brand-circle" || style === "brand-rounded") {
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;
    if (spec.brandGradient) {
      const g = ctx.createLinearGradient(x, y + h, x + w, y);
      g.addColorStop(0, spec.brandGradient[0]);
      g.addColorStop(0.5, spec.brandGradient[1]);
      g.addColorStop(1, spec.brandGradient[2]);
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = spec.brandColor;
    }
    ctx.fill();
    // Subtle crisp rim on dark badges (X, TikTok, Threads) so they pop on dark outros
    if (hexLuminance(spec.brandColor) < 0.12 && !spec.brandGradient) {
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
    return spec.iconInk;
  }

  if (style === "glass-circle") {
    ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = "rgba(20, 20, 24, 0.68)";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.26)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    return customColor || "#FAF4E8";
  }

  if (style === "outline-circle") {
    ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
    ctx.fill();
    ctx.strokeStyle = customColor || accent;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.restore();
    return customColor || "#FAF4E8";
  }

  if (style === "solid-accent") {
    ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;
    const bg = customColor || accent;
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.restore();
    return hexLuminance(bg) > 0.55 ? "#0C0C0B" : "#FAF4E8";
  }

  ctx.restore();
  return customColor || "#FAF4E8";
}

function resolveBodyFont(profile: BrandProfile, weight: number, sizePx: number): string {
  const f = profile.typography?.bodyUi || "Cairo";
  return `${weight} ${Math.round(sizePx)}px "${f}", "Tajawal", "Cairo", "Inter", sans-serif`;
}

/**
 * Renders animated social media icons in any Brand Outro (Montasiron OR Generic Logo+CTA).
 */
export function drawOutroSocialIcons(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  localSec: number,
  profile: BrandProfile,
  storyboard: Storyboard,
  anchorY: number,
  defaultDelaySec = 1.15
) {
  const cfg: OutroSocialConfig | undefined = profile.outro?.socials;
  if (!cfg || !cfg.enabled || !cfg.items || cfg.items.length === 0) return;

  const validItems: OutroSocialItem[] = cfg.items.filter((it) => Boolean(SOCIAL_PLATFORM_MAP[it.platform]));
  if (validItems.length === 0) return;

  const isPortrait = storyboard.format === "9x16";
  const accent = profile.color.accentPrimary || "#F5C518";
  const customColor = (cfg.color || "").trim();
  const scaleFactor = isPortrait ? 1 : 0.82;
  const sizePx = Math.round(clamp(cfg.sizePx || 58, 32, 96) * scaleFactor);
  const gapPx = Math.round(clamp(cfg.gapPx || 22, 10, 52) * scaleFactor);
  const style = cfg.style || "brand-circle";
  const layout = cfg.layout || "row";
  const anim = cfg.animation || "stagger-pop";
  const delaySec = typeof cfg.delaySec === "number" ? clamp(cfg.delaySec, 0, 5) : defaultDelaySec;
  const headerText = (cfg.headerText || "").trim();
  const fallbackHandle = (cfg.sharedHandle || profile.handle || "").trim();
  const showHandles = Boolean(cfg.showHandles);
  const isPillMode = style === "pill-handle";

  const cx = width / 2;
  let curY = anchorY + (cfg.offsetY ?? 0);

  // Header entrance animation
  const headerDt = localSec - Math.max(0, delaySec - 0.14);
  const headerP = anim === "none" ? 1 : easeOutCubic(clamp(headerDt / 0.34, 0, 1));
  if (headerText) {
    if (headerP > 0.01) {
      const hdrSize = Math.round((isPortrait ? 30 : 23) * (sizePx / (58 * scaleFactor) * 0.35 + 0.65));
      ctx.save();
      ctx.globalAlpha = headerP * 0.88;
      ctx.font = resolveBodyFont(profile, 600, hdrSize);
      ctx.direction = RTL_RE.test(headerText) ? "rtl" : "ltr";
      ctx.textAlign = "center";
      ctx.fillStyle = profile.color.inkOnDarkSecondary || "#D8CFC0";
      ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
      ctx.shadowBlur = 12;
      fillTextCenteredY(ctx, headerText, cx, curY + (1 - headerP) * 12, hdrSize);
      ctx.restore();
    }
    curY += Math.round(isPortrait ? 46 : 36);
  }

  const labelFontSize = Math.round(clamp(sizePx * 0.42, 17, 32));
  ctx.save();
  ctx.font = resolveBodyFont(profile, 700, labelFontSize);

  interface PlacedItem {
    item: OutroSocialItem;
    spec: SocialPlatformSpec;
    index: number;
    x: number; // center X
    y: number; // center Y
    w: number;
    h: number;
    label: string;
  }

  const measureItem = (it: OutroSocialItem): { w: number; h: number; label: string } => {
    const label = (it.handle || (isPillMode ? fallbackHandle || SOCIAL_PLATFORM_MAP[it.platform].label : "")).trim();
    if (isPillMode) {
      const pillH = Math.round(sizePx * 0.94);
      const tw = label ? ctx.measureText(label).width : 0;
      const pillW = Math.min(width - 120, Math.round(pillH + (tw > 0 ? tw + 28 : 16)));
      return { w: pillW, h: pillH, label };
    }
    const perItemHandle = showHandles && Boolean(it.handle?.trim());
    if (perItemHandle && layout !== "row") {
      const tw = ctx.measureText(it.handle!.trim()).width;
      return { w: Math.min(width - 120, sizePx + 18 + tw), h: sizePx, label: it.handle!.trim() };
    }
    return { w: sizePx, h: sizePx, label: it.handle?.trim() || "" };
  };

  const measured = validItems.map((item, index) => ({
    item,
    spec: SOCIAL_PLATFORM_MAP[item.platform],
    index,
    ...measureItem(item)
  }));

  // Arrange into rows according to layout
  const maxRowW = width - (isPortrait ? 110 : 220);
  const rows: Array<typeof measured> = [];

  if (layout === "stacked") {
    for (const m of measured) rows.push([m]);
  } else if (layout === "grid-2") {
    for (let i = 0; i < measured.length; i += 2) {
      rows.push(measured.slice(i, i + 2));
    }
  } else {
    // Auto-wrapping horizontal row
    let curRow: typeof measured = [];
    let curW = 0;
    for (const m of measured) {
      const needed = (curRow.length > 0 ? gapPx : 0) + m.w;
      if (curRow.length > 0 && curW + needed > maxRowW) {
        rows.push(curRow);
        curRow = [m];
        curW = m.w;
      } else {
        curRow.push(m);
        curW += needed;
      }
    }
    if (curRow.length > 0) rows.push(curRow);
  }

  const placed: PlacedItem[] = [];
  const rowGap = Math.round(gapPx * 0.85);
  let blockY = curY;

  for (const row of rows) {
    const rowH = Math.max(...row.map((r) => r.h));
    const totalW = row.reduce((s, r) => s + r.w, 0) + gapPx * Math.max(0, row.length - 1);
    let rx = cx - totalW / 2;
    for (const r of row) {
      placed.push({
        item: r.item,
        spec: r.spec,
        index: r.index,
        x: rx + r.w / 2,
        y: blockY + rowH / 2,
        w: r.w,
        h: r.h,
        label: r.label
      });
      rx += r.w + gapPx;
    }
    blockY += rowH + rowGap;
  }

  // Draw each social icon item with staggered animation
  const staggerStep = 0.085;
  for (const p of placed) {
    const itemDt = localSec - (delaySec + p.index * staggerStep);
    if (anim !== "none" && itemDt <= 0) continue;

    let alpha = 1;
    let scale = 1;
    let dy = 0;

    if (anim === "stagger-pop") {
      const u = clamp(itemDt / 0.38, 0, 1);
      alpha = clamp(u / 0.35, 0, 1);
      scale = lerp(0.42, 1, easeOutBack(u));
      dy = lerp(16, 0, easeOutCubic(u));
    } else if (anim === "slide-up") {
      const u = clamp(itemDt / 0.34, 0, 1);
      alpha = easeOutCubic(u);
      dy = lerp(26, 0, easeOutCubic(u));
    } else if (anim === "fade") {
      const u = clamp(itemDt / 0.36, 0, 1);
      alpha = easeOutCubic(u);
    }

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(p.x, p.y + dy);
    if (Math.abs(scale - 1) > 0.001) ctx.scale(scale, scale);

    if (isPillMode) {
      // Sleek capsule pill with brand circle icon on the left + handle label on the right
      const halfW = p.w / 2;
      const halfH = p.h / 2;
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 5;
      drawRoundedRectPath(ctx, -halfW, -halfH, p.w, p.h, 999);
      ctx.fillStyle = "rgba(18, 18, 22, 0.78)";
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      const badgeD = Math.round(p.h * 0.76);
      const badgeX = -halfW + (p.h - badgeD) / 2;
      const badgeY = -badgeD / 2;
      const glyphInk = drawBadgeFill(
        ctx,
        p.spec,
        badgeX,
        badgeY,
        badgeD,
        badgeD,
        badgeD / 2,
        "brand-circle",
        accent,
        customColor
      );
      drawPlatformGlyph(ctx, p.spec.id, badgeX + badgeD / 2, 0, badgeD * 0.56, glyphInk);

      if (p.label) {
        ctx.font = resolveBodyFont(profile, 700, labelFontSize);
        ctx.direction = RTL_RE.test(p.label) ? "rtl" : "ltr";
        ctx.textAlign = "left";
        ctx.fillStyle = customColor || "#FAF4E8";
        fillTextCenteredY(ctx, p.label, badgeX + badgeD + 12, 1, labelFontSize);
      }
    } else if (style === "monochrome-clean") {
      ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      drawPlatformGlyph(ctx, p.spec.id, 0, 0, sizePx * 0.78, customColor || "#FAF4E8");
    } else {
      const radius = style === "brand-rounded" ? Math.round(sizePx * 0.28) : sizePx / 2;
      const hasSideLabel = showHandles && layout !== "row" && Boolean(p.label);
      const badgeCenterX = hasSideLabel ? -p.w / 2 + sizePx / 2 : 0;

      const glyphInk = drawBadgeFill(
        ctx,
        p.spec,
        badgeCenterX - sizePx / 2,
        -sizePx / 2,
        sizePx,
        sizePx,
        radius,
        style,
        accent,
        customColor
      );
      drawPlatformGlyph(ctx, p.spec.id, badgeCenterX, 0, sizePx * 0.54, glyphInk);

      if (hasSideLabel) {
        ctx.font = resolveBodyFont(profile, 600, labelFontSize);
        ctx.direction = RTL_RE.test(p.label) ? "rtl" : "ltr";
        ctx.textAlign = "left";
        ctx.fillStyle = profile.color.inkOnDark || "#FAF4E8";
        ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
        ctx.shadowBlur = 10;
        fillTextCenteredY(ctx, p.label, badgeCenterX + sizePx / 2 + 14, 1, labelFontSize);
      }
    }

    ctx.restore();
  }

  // Optional shared handle pill/line beneath icon row (when not in pill-handle mode and no side handles)
  const hasAnyPerItemSideHandle = showHandles && layout !== "row" && placed.some((p) => Boolean(p.label));
  if (showHandles && !isPillMode && !hasAnyPerItemSideHandle && fallbackHandle) {
    const handleDelay = delaySec + Math.min(placed.length, 6) * staggerStep * 0.65;
    const handleDt = localSec - handleDelay;
    const hp = anim === "none" ? 1 : easeOutCubic(clamp(handleDt / 0.36, 0, 1));
    if (hp > 0.01) {
      const handleSize = Math.round(isPortrait ? 32 : 24);
      const hy = blockY + Math.round(isPortrait ? 18 : 14);
      ctx.save();
      ctx.globalAlpha = hp * 0.94;
      ctx.font = resolveBodyFont(profile, 700, handleSize);
      ctx.direction = RTL_RE.test(fallbackHandle) ? "rtl" : "ltr";
      ctx.textAlign = "center";
      ctx.fillStyle = profile.color.inkOnDark || "#FAF4E8";
      ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
      ctx.shadowBlur = 14;
      fillTextCenteredY(ctx, fallbackHandle, cx, hy + (1 - hp) * 14, handleSize);
      ctx.restore();
    }
  }

  ctx.restore();
}
