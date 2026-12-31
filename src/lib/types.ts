export interface BrandFont {
  family: string;
  file: string;
  weight: number;
  optional?: boolean;
}

export interface SafeZoneSpec {
  width: number;
  height: number;
  fps: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface BrandBoardConfig {
  enabled?: boolean;
  brandTitle?: string;
  brandSubtitle?: string;
  showLogo?: boolean;
  showProgressBar?: boolean;
  stackDepth?: number;
}

export interface BrandCinematicConfig {
  showTopLogo?: boolean;
  topLogoWidthPct9x16?: number;
  topLogoWidthPct16x9?: number;
  scrimDimOpacity?: number;
  outroDurationSec?: number;
  outroDimOpacity?: number;
  outroBlurPx?: number;
  targetSceneSec?: number;
  autoAppendOutro?: boolean;
  outroTransparentBg?: boolean;
}

export type BrandLogoMode = "none" | "builtin-montasiron" | "custom-image";
export type BrandLogoPosition =
  | "top-center"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export interface BrandLogoConfig {
  mode?: BrandLogoMode;
  file?: string; // filename inside _brand/logos/
  position?: BrandLogoPosition;
  widthPct9x16?: number;
  widthPct16x9?: number;
  marginX?: number;
  marginY?: number;
  opacity?: number;
}

export type ProfileMediaFramingMode =
  | "full-bleed"
  | "framed-card"
  | "polaroid"
  | "inset"
  | "evidence-wall";
export type ProfileScrimStyle = "uniform" | "bottom-fade" | "radial" | "none";

export type EvidenceWallSurface = "cork" | "dark-slate" | "crimson-board" | "profile-bg";
export type EvidenceWallPattern = "zigzag" | "timeline" | "web" | "diagonal";
export type EvidenceWallThreadMode = "draw-live" | "full-web";

export interface ProfileEvidenceWallConfig {
  surface: EvidenceWallSurface;
  pattern: EvidenceWallPattern;
  threadMode: EvidenceWallThreadMode;
  threadColor: string;
  threadWidth: number; // 3..14 px
  showCrossLinks: boolean;
  showStickyNotes: boolean;
  cameraTravelSec: number; // 0.3..2.0 s
  cameraPullback: number; // 0.50..0.95 (mid-pan zoom factor)
  focusZoom: number; // 1.0..1.18 (gentle zoom while dwelling on pin)
  showIntroOverview: boolean;
}

export interface ProfileMediaFraming {
  mode: ProfileMediaFramingMode;
  scrimStyle: ProfileScrimStyle;
  scrimOpacity: number; // 0..0.9
  borderRadius: number; // 0..48 px
  borderWidth: number; // 0..16 px
  borderColor?: string;
  paddingPct: number; // 0..18 %
  shadowStrength: number; // 0..1
  tiltDeg: number; // -6..6 deg
  stackDepth: number; // 1..5
  wall?: ProfileEvidenceWallConfig;
}

export interface ProfileProgressBarConfig {
  enabled: boolean;
  position: "bottom" | "top";
  heightPx: number; // 3..16
  color?: string;
  trackColor?: string;
  marginY: number; // 12..140 px
}

export interface ProfileCornerTagConfig {
  enabled: boolean;
  text?: string;
  position: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  style: "pill" | "minimal";
  opacity: number; // 0.1..1
}

export type PersistentTitlePosition =
  | "below-logo"
  | "top-center"
  | "bottom-center"
  | "top-left"
  | "top-right";

export interface PersistentTitleConfig {
  enabled?: boolean;
  /** Optional override text; when blank, inherits episode cover/series title */
  text?: string;
  fontFamily?: string;
  fontWeight?: number;
  fontSize9x16?: number;
  fontSize16x9?: number;
  color?: string;
  strokeColor?: string;
  strokeWidth?: number;
  shadowOpacity?: number;
  glowColor?: string;
  glowBlur?: number;
  position?: PersistentTitlePosition;
  offsetX?: number;
  offsetY?: number;
  opacity?: number;
  showAccentLine?: boolean;
  accentLineColor?: string;
  maxWidthPct?: number;
}

export interface ProfileHudConfig {
  logo: BrandLogoConfig;
  progressBar: ProfileProgressBarConfig;
  cornerTag: ProfileCornerTagConfig;
  persistentTitle?: PersistentTitleConfig;
}

export type SocialPlatformId =
  | "youtube"
  | "tiktok"
  | "instagram"
  | "x"
  | "facebook"
  | "telegram"
  | "whatsapp"
  | "snapchat"
  | "threads"
  | "linkedin"
  | "reddit"
  | "discord"
  | "twitch"
  | "spotify"
  | "website"
  | "podcast";

export type SocialIconStyle =
  | "brand-circle"
  | "brand-rounded"
  | "glass-circle"
  | "outline-circle"
  | "solid-accent"
  | "monochrome-clean"
  | "pill-handle";

export type SocialIconAnimation = "stagger-pop" | "slide-up" | "fade" | "none";
export type SocialIconLayout = "row" | "grid-2" | "stacked";

export interface OutroSocialItem {
  platform: SocialPlatformId;
  handle?: string;
}

export interface OutroSocialConfig {
  enabled: boolean;
  items: OutroSocialItem[];
  style: SocialIconStyle;
  layout: SocialIconLayout;
  animation: SocialIconAnimation;
  sizePx: number;
  gapPx: number;
  showHandles: boolean;
  sharedHandle?: string;
  headerText?: string;
  color?: string;
  offsetY?: number;
  delaySec?: number;
}

export type ProfileOutroMode = "none" | "logo-cta" | "builtin-montasiron";

export interface ProfileOutroConfig {
  mode: ProfileOutroMode;
  autoAppend: boolean;
  durationSec: number;
  transparentBg: boolean;
  dimOpacity: number;
  blurPx: number;
  ctaText?: string;
  showHandle: boolean;
  showTagline: boolean;
  socials?: OutroSocialConfig;
}

export interface ProfileMotionConfig {
  defaultMotion: MotionPreset;
  alternateMotion: boolean;
  defaultTransition: TransitionType;
  defaultTransitionDuration: number;
  targetSceneSec: number;
}

export interface ProfileLocaleConfig {
  primary: "ar" | "en";
  direction: "rtl" | "ltr";
  numerals: "western" | "arabic-indic";
}

export type CaptionStyle =
  | "editorial-pill"
  | "bold-stroke"
  | "torn-paper"
  | "cinematic-center"
  | "karaoke-box"
  | "minimal-shadow";

export type CaptionHighlightMode = "color" | "pill" | "underline";
export type CaptionAnimationMode =
  | "fade-slide"
  | "pop"
  | "scale-bounce"
  | "blur-reveal"
  | "slide-up-mask"
  | "typewriter"
  | "lyrics-queue"
  | "none";

export interface BrandProfile {
  schemaVersion?: number;
  id: string;
  name: string;
  nameAr?: string;
  taglineAr?: string;
  handle: string;
  tagline?: string;
  description?: string;
  /** Legacy compatibility hint — rendering is driven by composable v2 layers */
  layout?: "editorial" | "evidence-board" | "cinematic-video";
  locale?: ProfileLocaleConfig;
  color: {
    carbon: string;
    carbonElevated: string;
    carbonSubtle: string;
    paper: string;
    paperWarm: string;
    paperCard: string;
    inkOnDark: string;
    inkOnDarkSecondary: string;
    inkOnDarkMuted: string;
    inkOnLight: string;
    inkOnLightSecondary: string;
    inkOnLightMuted: string;
    accentPrimary: string;
    accentSecondary: string;
    borderOnDark: string;
    borderOnLight: string;
  };
  typography: {
    displayAr: string;
    bodyUi: string;
    monoTech: string;
    fallbackDisplayAr?: string;
    fallbackBodyUi?: string;
    fonts: BrandFont[];
  };
  background: {
    defaultSurface: "carbon" | "paper";
    texture?: string;
    cleanTexture?: string;
    fullBackground?: boolean;
    textureOpacity?: number;
    ribbedBoard?: boolean;
    halftoneGrid?: boolean;
    vignette?: boolean;
  };
  /** Composable v2 Media Framing Layer */
  framing?: ProfileMediaFraming;
  /** Composable v2 Persistent Chrome / HUD Layer */
  hud?: ProfileHudConfig;
  /** Composable v2 Bookend Outro Layer */
  outro?: ProfileOutroConfig;
  /** Composable v2 Motion & Editorial Pacing Layer */
  motion?: ProfileMotionConfig;
  /** Composable v2 Default Thumbnail Recipe */
  thumbnailDefaults?: Partial<ThumbnailConfig>;
  /** Legacy mirrored fields for v1 compatibility */
  logo?: BrandLogoConfig;
  board?: BrandBoardConfig;
  cinematic?: BrandCinematicConfig;
  captions: {
    style: CaptionStyle;
    fontSize9x16: number;
    fontSize16x9: number;
    fontWeight?: number;
    lineHeight?: number;
    letterSpacing?: number;
    strokeWidth?: number;
    shadowBlur?: number;
    shadowOpacity?: number;
    pillRadius?: number;
    pillPaddingX?: number;
    pillPaddingY?: number;
    /** Enable spoken word-by-word highlight window on any caption style (defaults true on torn-paper & karaoke-box) */
    wordHighlightEnabled?: boolean;
    highlightMode?: CaptionHighlightMode;
    /** Opacity of the highlight background window/bar (0..1, default 1) */
    highlightOpacity?: number;
    /** Corner radius of the word highlight pill window in px (0..28, default 10) */
    highlightRadius?: number;
    animation?: CaptionAnimationMode;
    uppercase?: boolean;
    pillBg: string;
    pillText: string;
    upcomingText?: string;
    highlightBg: string;
    highlightText: string;
    strokeColor: string;
    maxWordsPerBeat?: number;
    zone9x16?: { top: number; left: number; width: number; height: number };
    zone16x9?: { top: number; left: number; width: number; height: number };
  };
  safeZones: {
    "9x16": SafeZoneSpec;
    "16x9": SafeZoneSpec;
  };
  audio?: {
    voTargetLufs?: number;
    voTruePeakDb?: number;
    bgmUnderVoVolume?: number;
    bgmIntroOutroVolume?: number;
    sfxVolume?: number;
    enableSfx?: boolean;
    defaultBgm?: string;
    defaultSfx?: string[];
  };
}

export type SceneType =
  | "media-slot"
  | "hook-title"
  | "quote-card"
  | "stat-callout"
  | "comparison-split"
  | "outro-cta"
  | "board-intro"
  | "pinned-photo"
  | "dossier-card"
  | "document-highlight"
  | "brand-outro";

export type MotionPreset =
  | "zoom-in"
  | "zoom-in-slow"
  | "zoom-out"
  | "pan-left"
  | "pan-right"
  | "static";

export type TransitionType =
  | "none"
  | "crossfade"
  | "fade-black"
  | "slide-left"
  | "slide-right"
  | "slide-up"
  | "zoom-blur"
  | "wipe-left"
  | "flash";

export interface DocumentHighlightMark {
  start: number;
  end: number;
  text?: string;
  topPct?: number;
  rightPct?: number;
  widthPct?: number;
  heightPct?: number;
}

export interface SceneProps {
  // Direct framing controls (100% compatible extension)
  cropX?: number; // -500..500 px offset in canvas coords
  cropY?: number; // -500..500 px offset in canvas coords
  cropScale?: number; // 0.5..3.0 multiplier
  dimOpacity?: number; // per-scene scrim override
  // Video trimming (compatible with ai-videos sliceStart/sliceEnd)
  sliceSource?: string;
  sliceStart?: number;
  sliceEnd?: number;
  trimStart?: number;
  trimEnd?: number;
  playbackRate?: number;
  // Badges & cards
  badgeNum?: string;
  badgeText?: string;
  showBadge?: boolean;
  // Editorial & Evidence Board card fields
  title?: string;
  subtitle?: string;
  kicker?: string;
  quote?: string;
  author?: string;
  statValue?: string;
  statLabel?: string;
  leftTitle?: string;
  leftBody?: string;
  rightTitle?: string;
  rightBody?: string;
  ctaText?: string;
  caption?: string;
  dateBadge?: string;
  bullets?: string[];
  excerpt?: string;
  source?: string;
  highlights?: DocumentHighlightMark[];
  [key: string]: unknown;
}

export interface SceneItem {
  id: string;
  type: SceneType;
  start: number; // seconds with millisecond precision (e.g. 3.025)
  end: number;
  locked?: boolean;
  surface?: "carbon" | "paper";
  label?: string;
  cueText?: string;
  motion?: MotionPreset;
  mediaFile?: string;
  hideCaptions?: boolean;
  sfx?: string;
  bgmMuted?: boolean;
  bgmVolume?: number; // 0..1 per-scene BGM volume override (undefined = inherit global)
  transition?: TransitionType;
  transitionDuration?: number;
  props?: SceneProps;
}

export interface CaptionWord {
  word: string;
  start: number;
  end: number;
}

export interface CaptionBeat {
  id: string;
  start: number; // seconds with ms precision
  end: number;
  text: string;
  highlight?: string;
  words?: CaptionWord[];
  offsetX?: number;
  offsetY?: number;
  fontSizeOverride?: number;
  // --- Per-caption style overrides (undefined = inherit profile captions) ---
  style?: CaptionStyle;
  fontFamily?: string;
  fontWeight?: number;
  /** Main caption text color (profile: pillText) */
  pillText?: string;
  /** Caption box / pill background (profile: pillBg) */
  pillBg?: string;
  /** Dim color for not-yet-spoken words (profile: upcomingText) */
  upcomingText?: string;
  /** Kill switch for word highlight / karaoke pill on this beat only */
  highlightEnabled?: boolean;
  highlightMode?: CaptionHighlightMode;
  highlightBg?: string;
  highlightText?: string;
  strokeColor?: string;
  strokeWidth?: number;
  lineHeight?: number;
  letterSpacing?: number;
  uppercase?: boolean;
  animation?: CaptionAnimationMode;
}

export type ThumbnailBgMode = "frame0" | "media" | "image" | "solid" | "gradient";
export type ThumbnailGradientType = "linear" | "radial";
export type ThumbnailScrimStyle = "uniform" | "bottom-fade" | "center-radial" | "top-bottom";
/**
 * Where a single cover element (badge / subtitle / logo) sits.
 * `block` = default stacked flow inside the text lockup; every other value
 * pins the element to a 3x3 anchor on the canvas with pixel offsets.
 */
export type ThumbnailElementAnchor =
  | "block"
  | "top-left"
  | "top-center"
  | "top-right"
  | "center-left"
  | "center"
  | "center-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export interface ThumbnailElementPlacement {
  anchor: ThumbnailElementAnchor;
  offsetX: number;
  offsetY: number;
}
export type ThumbnailLayout =
  | "cinematic"
  | "poster-card"
  | "editorial-box"
  | "magazine-bottom"
  | "evidence-dossier"
  | "youtube-impact"
  | "breaking-banner"
  | "split-card"
  | "minimal-top";
export type ThumbnailCardFrameStyle = "torn-paper" | "polaroid" | "clean-rounded" | "none";
export type ThumbnailCardAspect = "16:10" | "4:3" | "16:9" | "1:1";
export type ThumbnailPositionY = "top" | "center" | "bottom";
export type ThumbnailAlign = "center" | "right" | "left";
export type ThumbnailHighlightStyle = "text-color" | "marker-pill" | "underline";

export interface ThumbnailConfig {
  enabled?: boolean;
  layout?: ThumbnailLayout;
  title?: string;
  highlightText?: string;
  highlightStyle?: ThumbnailHighlightStyle;
  highlightTextColor?: string;
  subtitle?: string;
  badgeText?: string;
  bgMode?: ThumbnailBgMode;
  bgMediaFile?: string;
  /** Workspace image file used when bgMode === "image" */
  bgImageFile?: string;
  bgVideoTimeSec?: number;
  bgColor?: string;
  bgGradientStart?: string;
  bgGradientEnd?: string;
  bgGradientAngle?: number;
  bgGradientType?: ThumbnailGradientType;
  bgScale?: number;
  bgCropX?: number;
  bgCropY?: number;
  gradeBrightness?: number; // 0.5..1.8 (1.0 default)
  gradeContrast?: number; // 0.5..1.8 (1.0 default)
  gradeSaturation?: number; // 0..2.0 (1.0 default)
  gradeTintColor?: string;
  gradeTintOpacity?: number; // 0..0.75
  gradeGrain?: number; // 0..0.4
  gradeVignette?: number; // 0..1.0
  scrimStyle?: ThumbnailScrimStyle;
  dimOpacity?: number;
  blurPx?: number;
  positionY?: ThumbnailPositionY;
  offsetX?: number;
  offsetY?: number;
  align?: ThumbnailAlign;
  fontFamily?: string;
  titleWeight?: number;
  subtitleFontFamily?: string;
  subtitleWeight?: number;
  titleSize?: number;
  subtitleSize?: number;
  badgeSize?: number;
  lineHeight?: number;
  letterSpacing?: number;
  titleRotation?: number; // -15..15 deg
  textColor?: string;
  subtitleColor?: string;
  accentColor?: string;
  badgeBgColor?: string;
  badgeTextColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  shadowStrength?: number;
  titleGlowColor?: string;
  titleGlowBlur?: number;
  /** Vertical gradient fill on cover title letters (e.g. luminous gold-to-amber) */
  titleGradientEnabled?: boolean;
  titleGradientTop?: string;
  titleGradientBottom?: string;
  /** Tapered accent divider line between headline and subtitle */
  showDivider?: boolean;
  dividerColor?: string;
  dividerWidthPct?: number;
  /** Subtle vertical light streaks & floating dust particles over background */
  bgAtmosphere?: boolean;
  bgAtmosphereOpacity?: number;
  /** Featured inset photo card settings (for poster-card layout) */
  cardImageFile?: string;
  cardFrameStyle?: ThumbnailCardFrameStyle;
  cardTapeEnabled?: boolean;
  cardTapeColor?: string;
  cardBorderColor?: string;
  cardTiltDeg?: number;
  cardWidthPct?: number;
  cardAspect?: ThumbnailCardAspect;
  cardOffsetY?: number;
  cardImageScale?: number;
  cardImageCropX?: number;
  cardImageCropY?: number;
  cardGrayscale?: boolean;
  titleBoxEnabled?: boolean;
  titleBoxColor?: string;
  titleBoxOpacity?: number;
  titleBoxRadius?: number;
  showLogo?: boolean;
  logoScalePct?: number;
  /** Pin the brand logo to a canvas anchor instead of its profile position */
  logoPlacement?: ThumbnailElementPlacement;
  /** Pin the badge pill to a canvas anchor instead of the stacked lockup */
  badgePlacement?: ThumbnailElementPlacement;
  /** Pin the subtitle line to a canvas anchor instead of the stacked lockup */
  subtitlePlacement?: ThumbnailElementPlacement;
  showFrameBorder?: boolean;
  /** Optional export pixel size (undefined/0 = native storyboard size) */
  exportWidth?: number;
  exportHeight?: number;
  exportedFile?: string;
}

export interface EpisodeMeta {
  seriesTitle?: string;
  partBadge?: string;
  brandTitle?: string;
  brandSubtitle?: string;
  thumbnail?: ThumbnailConfig;
  persistentTitle?: PersistentTitleConfig;
}

export interface EpisodeSettings {
  showSafeZones: boolean;
  enableCaptions: boolean;
  preserveSrtSplitting?: boolean;
  enableBgm: boolean;
  enableSfx: boolean;
  bgmFile: string;
  bgmVolume: number;
  bgmFadeSec?: number;
  sfxVolume: number;
}

export interface Storyboard {
  schemaVersion: number;
  episodeId: string;
  slug: string;
  createdAt: string;
  format: "9x16" | "16x9";
  profileId: string;
  fps: number;
  duration: number;
  sourceSrt?: string;
  meta: EpisodeMeta;
  settings: EpisodeSettings;
  scenes: SceneItem[];
  captions: CaptionBeat[];
}

export interface EpisodeSummary {
  id: string;
  slug: string;
  title: string;
  format: string;
  profileId: string;
  duration: number;
  sceneCount: number;
  filledSceneCount: number;
  visualCount: number;
  exportCount: number;
  hasAudio: boolean;
  hasSrt: boolean;
  createdAt: string;
  modifiedMs: number;
  thumbnailPath?: string | null;
  thumbnailIsVideo: boolean;
}

export interface AssetFile {
  name: string;
  path: string;
  kind: "image" | "video" | "audio" | "font" | "srt";
  sizeBytes: number;
  modifiedMs?: number;
  /** True when exported to a custom folder outside the project's default 07_exports/ directory */
  isExternal?: boolean;
}

export interface DependencyStatus {
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ffmpegVersion?: string | null;
  ffmpegPath: string;
  ffprobePath: string;
}

export interface UpdateCheckResult {
  status: "available" | "up-to-date" | "unconfigured" | "error";
  currentVersion: string;
  latestVersion?: string | null;
  releaseName?: string | null;
  releaseNotes?: string | null;
  publishedAt?: string | null;
  releaseUrl?: string | null;
  downloadUrl?: string | null;
  assetName?: string | null;
  packageKind: string;
  canSelfUpdate: boolean;
  error?: string | null;
}

export interface WorkspaceOverview {
  workspacePath: string;
  serverPort: number;
  serverToken: string;
  episodes: EpisodeSummary[];
  profiles: BrandProfile[];
  fonts: AssetFile[];
  music: AssetFile[];
  sfx: AssetFile[];
  textures: AssetFile[];
  logos: AssetFile[];
}

export interface ProjectExportsGroup {
  episodeId: string;
  slug: string;
  title: string;
  format: string;
  profileId: string;
  exports: AssetFile[];
}

export interface LoadedEpisode {
  episodeId: string;
  episodeDir: string;
  storyboard: Storyboard;
  audioFiles: AssetFile[];
  srtFiles: AssetFile[];
  visualFiles: AssetFile[];
  exportFiles: AssetFile[];
  activeAudioPath?: string | null;
  activeSrtText?: string | null;
  activeSrtName?: string | null;
}

export interface MediaProbe {
  duration: number;
  width: number;
  height: number;
  fps: number;
  isVideo: boolean;
  hasAudio: boolean;
}

export interface VideoPreviewInfo {
  dir: string;
  fps: number;
  frameCount: number;
  duration: number;
}

export interface WaveformData {
  duration: number;
  peaks: number[];
}

export interface ExportProgress {
  running: boolean;
  jobId: string;
  currentFrame: number;
  totalFrames: number;
  fps: number;
  etaSec: number;
  outputPath?: string;
  error?: string;
}
