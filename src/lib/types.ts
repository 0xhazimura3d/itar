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

export interface BrandProfile {
  id: string;
  name: string;
  nameAr?: string;
  taglineAr?: string;
  handle: string;
  tagline?: string;
  description?: string;
  layout?: "editorial" | "evidence-board" | "cinematic-video";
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
  board?: BrandBoardConfig;
  cinematic?: BrandCinematicConfig;
  captions: {
    style: "editorial-pill" | "bold-stroke" | "torn-paper" | "cinematic-center";
    fontSize9x16: number;
    fontSize16x9: number;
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
}

export type ThumbnailBgMode = "frame0" | "media" | "solid";
export type ThumbnailScrimStyle = "uniform" | "bottom-fade" | "center-radial" | "top-bottom";
export type ThumbnailLayout = "cinematic" | "editorial-box" | "magazine-bottom" | "evidence-dossier";
export type ThumbnailPositionY = "top" | "center" | "bottom";
export type ThumbnailAlign = "center" | "right" | "left";

export interface ThumbnailConfig {
  enabled?: boolean;
  layout?: ThumbnailLayout;
  title?: string;
  highlightText?: string;
  subtitle?: string;
  badgeText?: string;
  bgMode?: ThumbnailBgMode;
  bgMediaFile?: string;
  bgVideoTimeSec?: number;
  bgColor?: string;
  bgScale?: number;
  bgCropX?: number;
  bgCropY?: number;
  scrimStyle?: ThumbnailScrimStyle;
  dimOpacity?: number;
  blurPx?: number;
  positionY?: ThumbnailPositionY;
  offsetY?: number;
  align?: ThumbnailAlign;
  fontFamily?: string;
  titleSize?: number;
  subtitleSize?: number;
  lineHeight?: number;
  textColor?: string;
  accentColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  shadowStrength?: number;
  showLogo?: boolean;
  showFrameBorder?: boolean;
  exportedFile?: string;
}

export interface EpisodeMeta {
  seriesTitle?: string;
  partBadge?: string;
  brandTitle?: string;
  brandSubtitle?: string;
  thumbnail?: ThumbnailConfig;
}

export interface EpisodeSettings {
  showSafeZones: boolean;
  enableCaptions: boolean;
  enableBgm: boolean;
  enableSfx: boolean;
  bgmFile: string;
  bgmVolume: number;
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
