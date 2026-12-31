import { open } from "@tauri-apps/plugin-dialog";
import { relaunch } from "@tauri-apps/plugin-process";
import { check as checkNativeUpdater, type Update } from "@tauri-apps/plugin-updater";
import { api, joinPath, mediaUrl, pathBasename, setMediaServerToken } from "./api";
import {
  buildBgmEnvelope,
  clampBgmVolume,
  DEFAULT_BGM_FADE_SEC,
  DEFAULT_BGM_VOLUME,
  evaluateBgmEnvelope,
  hasSceneBgmOverride,
  type BgmSpan
} from "./bgm";
import {
  createSamplePosterThumbnailPreset,
  normalizeProfile,
  prepareProfileForSave
} from "./profileModel";
import {
  bootstrapScenesFromCaptions,
  buildTimedWords,
  parseSrt,
  roundMs,
  srtToCaptions
} from "./srt";
import type {
  AssetFile,
  BrandProfile,
  CaptionBeat,
  DependencyStatus,
  ExportProgress,
  LoadedEpisode,
  MediaProbe,
  PersistentTitleConfig,
  SceneItem,
  SceneProps,
  SceneType,
  Storyboard,
  ThumbnailConfig,
  TransitionType,
  UpdateCheckResult,
  VideoPreviewInfo,
  WaveformData,
  WorkspaceOverview
} from "./types";
import { isVideoFilename } from "./renderer/mediaCache";

const MAX_HISTORY = 80;
const RECENT_STORAGE_KEY = "itar:recent-opened-v1";
const WORKSPACE_STORAGE_KEY = "itar:last-workspace-v1";
const SKIPPED_UPDATE_KEY = "itar:skipped-update-v1";
const LAST_SCENE_TYPE_KEY = "itar:last-scene-type-v1";
const PRESERVE_SRT_SPLITTING_KEY = "itar:preserve-srt-splitting-v1";

const VALID_SCENE_TYPES = new Set<SceneType>([
  "media-slot",
  "hook-title",
  "quote-card",
  "stat-callout",
  "comparison-split",
  "outro-cta",
  "board-intro",
  "pinned-photo",
  "dossier-card",
  "document-highlight",
  "brand-outro"
]);

function loadLastSceneType(): SceneType {
  if (typeof window === "undefined") return "media-slot";
  try {
    const raw = window.localStorage.getItem(LAST_SCENE_TYPE_KEY) as SceneType | null;
    if (raw && VALID_SCENE_TYPES.has(raw)) return raw;
  } catch {
    // ignore
  }
  return "media-slot";
}

function saveLastSceneType(type: SceneType) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_SCENE_TYPE_KEY, type);
  } catch {
    // ignore
  }
}

function loadPreserveSrtSplitting(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PRESERVE_SRT_SPLITTING_KEY) === "1";
  } catch {
    return false;
  }
}

function savePreserveSrtSplitting(preserve: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PRESERVE_SRT_SPLITTING_KEY, preserve ? "1" : "0");
  } catch {
    // ignore
  }
}

function loadSkippedUpdate(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(SKIPPED_UPDATE_KEY) || "";
  } catch {
    return "";
  }
}

function saveSkippedUpdate(ver: string) {
  if (typeof window === "undefined") return;
  try {
    if (ver) window.localStorage.setItem(SKIPPED_UPDATE_KEY, ver);
    else window.localStorage.removeItem(SKIPPED_UPDATE_KEY);
  } catch {
    // ignore
  }
}

function loadSavedWorkspace(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const val = window.localStorage.getItem(WORKSPACE_STORAGE_KEY)?.trim();
    return val || undefined;
  } catch {
    return undefined;
  }
}

function saveWorkspacePath(path: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, path);
  } catch {
    // ignore
  }
}

function loadRecentOpened(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveRecentOpened(map: Record<string, number>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota / storage failures
  }
}

export const DEFAULT_BRAND_PROFILE: BrandProfile = normalizeProfile({
  id: "default-cinematic",
  name: "Cinematic Short",
  handle: "@itar",
  layout: "cinematic-video"
});

const FONT_WEIGHT_SUFFIXES: ReadonlyArray<[RegExp, number]> = [
  [/[-_\s]?extrabold$/i, 800],
  [/[-_\s]?ultrabold$/i, 800],
  [/[-_\s]?semibold$/i, 600],
  [/[-_\s]?demibold$/i, 600],
  [/[-_\s]?extralight$/i, 200],
  [/[-_\s]?ultralight$/i, 200],
  [/[-_\s]?black$/i, 900],
  [/[-_\s]?heavy$/i, 900],
  [/[-_\s]?bold$/i, 700],
  [/[-_\s]?medium$/i, 500],
  [/[-_\s]?regular$/i, 400],
  [/[-_\s]?light$/i, 300],
  [/[-_\s]?thin$/i, 100]
];

const KNOWN_FONT_NAMES: Record<string, string> = {
  ibmplexsansarabic: "IBM Plex Sans Arabic",
  notokufiarabic: "Noto Kufi Arabic",
  notosansarabic: "Noto Sans Arabic",
  notonaskharabic: "Noto Naskh Arabic",
  readexpro: "Readex Pro",
  reemkufi: "Reem Kufi",
  arefruqaa: "Aref Ruqaa",
  elmessiri: "El Messiri",
  jetbrainsmono: "JetBrains Mono",
  milandisplay: "Milan Display Black",
  arbfonstsmilandisplay: "Milan Display Black"
};

export function parseFontAssetInfo(fileName: string): { family: string; weight: number } {
  const stem = fileName.replace(/\.[^.]+$/, "");
  let weight = 400;
  let base = stem;
  for (const [re, w] of FONT_WEIGHT_SUFFIXES) {
    if (re.test(base)) {
      weight = w;
      base = base.replace(re, "");
      break;
    }
  }
  base = base.replace(/^ArbFONTS[-_\s]+/i, "").trim();
  const compact = base.replace(/[-_\s]+/g, "").toLowerCase();
  if (KNOWN_FONT_NAMES[compact]) {
    return { family: KNOWN_FONT_NAMES[compact], weight };
  }
  // Convert camel/PascalCase & separators into readable title
  const spaced = base
    .replace(/[-_]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
  return { family: spaced || stem, weight };
}

class EditorStore {
  // Top-level UX view: Home screen, Editor, or dedicated Brand Profile Studio
  activeView = $state<"home" | "editor" | "profiles">("home");
  previousView = $state<"home" | "editor">("home");
  profileStudioFocusId = $state<string | null>(null);
  newProjectModalOpen = $state(false);
  recentOpened = $state<Record<string, number>>(loadRecentOpened());
  dependencies = $state<DependencyStatus | null>(null);
  dependencyBannerDismissed = $state(false);

  // Startup & manual update checking (hybrid Tauri signed updater + GitHub Releases fallback)
  appVersion = $state("0.2.5");
  updateInfo = $state<UpdateCheckResult | null>(null);
  nativeUpdate = $state<Update | null>(null);
  checkingUpdates = $state(false);
  updateModalOpen = $state(false);
  updateBannerDismissed = $state(false);
  skippedUpdateVersion = $state(loadSkippedUpdate());
  updateInstallState = $state<"idle" | "downloading" | "installing" | "restarting" | "error">("idle");
  updateDownloadedBytes = $state(0);
  updateTotalBytes = $state(0);
  updateInstallError = $state<string | null>(null);

  hasPendingUpdate = $derived(
    Boolean(
      this.updateInfo?.status === "available" &&
        this.updateInfo.latestVersion &&
        this.updateInfo.latestVersion !== this.skippedUpdateVersion
    )
  );

  workspace = $state<WorkspaceOverview | null>(null);
  episode = $state<LoadedEpisode | null>(null);
  storyboard = $state<Storyboard | null>(null);
  waveform = $state<WaveformData | null>(null);
  mediaProbes = $state<Record<string, MediaProbe>>({});
  videoPreviews = $state<Record<string, VideoPreviewInfo>>({});
  preparingVideos = $state<Record<string, boolean>>({});
  fontsLoadedVersion = $state(0);

  // Playback & timeline state (millisecond precision)
  currentTime = $state(0);
  seekVersion = $state(0);
  isPlaying = $state(false);
  playbackRate = $state(1);
  volume = $state(1);
  muted = $state(false);
  pxPerSec = $state(90); // 12..1200 px/s
  snapEnabled = $state(true);
  previewScaleMode = $state<"fit" | "50" | "100">("fit");
  showCoverFrame0 = $state(false);
  previewingThumbnail = $state(false);
  showThumbnailGuides = $state(false);
  exportThumbnailVersion = $state(0);

  // Selection & UI state
  selectedSceneId = $state<string | null>(null);
  selectedCaptionId = $state<string | null>(null);
  lastAddedSceneType = $state<SceneType>(loadLastSceneType());
  activeLeftTab = $state<"media" | "captions" | "thumbnail" | "brand" | "exports">("media");
  loading = $state(false);
  saving = $state(false);
  fillingRandomVideos = $state(false);
  dirty = $state(false);
  brandDirty = $state(false);
  statusMessage = $state("Ready");
  errorMessage = $state<string | null>(null);

  // Audio audition preview (BGM & SFX)
  previewAudioPath = $state<string | null>(null);
  previewAudioPlaying = $state(false);
  private previewAudioEl: HTMLAudioElement | null = null;

  // Export preview modal state (shared by HomeScreen ExportsBrowser and Editor Exports tab)
  exportPreviewModal = $state<{
    open: boolean;
    episodeId: string;
    episodeTitle: string;
    files: AssetFile[];
    index: number;
  }>({
    open: false,
    episodeId: "",
    episodeTitle: "",
    files: [],
    index: 0
  });

  // Export state
  exportModalOpen = $state(false);
  exportProgress = $state<ExportProgress>({
    running: false,
    jobId: "",
    currentFrame: 0,
    totalFrames: 0,
    fps: 0,
    etaSec: 0
  });

  // Undo/redo stacks (serialized storyboard JSON)
  private undoStack = $state<string[]>([]);
  private redoStack = $state<string[]>([]);
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private loadedFontKeys = new Set<string>();

  canUndo = $derived(this.undoStack.length > 0);
  canRedo = $derived(this.redoStack.length > 0);

  activeProfile = $derived.by<BrandProfile>(() => {
    const id = this.storyboard?.profileId;
    const found = this.workspace?.profiles.find((p) => p.id === id);
    return found ?? this.workspace?.profiles[0] ?? DEFAULT_BRAND_PROFILE;
  });

  canvasSize = $derived.by(() => {
    const fmt = this.storyboard?.format ?? "9x16";
    const sz = this.activeProfile.safeZones?.[fmt];
    if (sz && sz.width && sz.height) {
      return { width: sz.width, height: sz.height, fps: this.storyboard?.fps || sz.fps || 30 };
    }
    return fmt === "16x9"
      ? { width: 1920, height: 1080, fps: this.storyboard?.fps || 30 }
      : { width: 1080, height: 1920, fps: this.storyboard?.fps || 30 };
  });

  duration = $derived.by(() => {
    const sbDur = this.storyboard?.duration ?? 0;
    const wfDur = this.waveform?.duration ?? 0;
    const maxScene = this.storyboard?.scenes.reduce((m, s) => Math.max(m, s.end), 0) ?? 0;
    const maxCap = this.storyboard?.captions.reduce((m, c) => Math.max(m, c.end), 0) ?? 0;
    return Math.max(5, roundMs(Math.max(sbDur, wfDur, maxScene, maxCap)));
  });

  nextSceneStart = $derived.by(() => {
    const scenes = this.storyboard?.scenes ?? [];
    if (scenes.length === 0) return 0;
    return roundMs(scenes.reduce((m, s) => Math.max(m, s.end), 0));
  });

  selectedScene = $derived.by<SceneItem | null>(() => {
    if (!this.storyboard || !this.selectedSceneId) return null;
    return this.storyboard.scenes.find((s) => s.id === this.selectedSceneId) ?? null;
  });

  bgmEnvelope = $derived.by<BgmSpan[]>(() => {
    if (!this.storyboard) return [];
    return buildBgmEnvelope(
      this.storyboard.scenes,
      this.duration,
      this.storyboard.settings.bgmVolume ?? DEFAULT_BGM_VOLUME,
      this.storyboard.settings.bgmFadeSec ?? DEFAULT_BGM_FADE_SEC
    );
  });

  bgmOverrideStats = $derived.by(() => {
    const scenes = this.storyboard?.scenes ?? [];
    let muted = 0;
    let customVolume = 0;
    for (const s of scenes) {
      if (s.bgmMuted) muted++;
      else if (typeof s.bgmVolume === "number") customVolume++;
    }
    return { total: muted + customVolume, muted, customVolume };
  });

  bgmVolumeAt(timeSec: number): number {
    if (!this.storyboard || !this.storyboard.settings.enableBgm) return 0;
    return evaluateBgmEnvelope(this.bgmEnvelope, timeSec, this.duration);
  }

  selectedCaption = $derived.by<CaptionBeat | null>(() => {
    if (!this.storyboard || !this.selectedCaptionId) return null;
    return this.storyboard.captions.find((c) => c.id === this.selectedCaptionId) ?? null;
  });

  activeSceneAtPlayhead = $derived.by<SceneItem | null>(() => {
    if (!this.storyboard) return null;
    const t = this.currentTime;
    return (
      this.storyboard.scenes.find((s) => t >= s.start && t < s.end) ??
      this.storyboard.scenes[this.storyboard.scenes.length - 1] ??
      null
    );
  });

  activeCaptionAtPlayhead = $derived.by<CaptionBeat | null>(() => {
    if (!this.storyboard) return null;
    const t = this.currentTime;
    return this.storyboard.captions.find((c) => t >= c.start && t < c.end) ?? null;
  });

  availableFontFamilies = $derived.by<string[]>(() => {
    const set = new Set<string>();
    for (const asset of this.workspace?.fonts ?? []) {
      const info = parseFontAssetInfo(asset.name);
      if (info.family) set.add(info.family);
    }
    for (const p of this.workspace?.profiles ?? []) {
      if (p.typography?.displayAr) set.add(p.typography.displayAr);
      if (p.typography?.bodyUi) set.add(p.typography.bodyUi);
      for (const f of p.typography?.fonts ?? []) {
        if (f.family) set.add(f.family);
      }
    }
    for (const fallback of ["Cairo", "Tajawal", "Almarai", "Amiri", "IBM Plex Sans Arabic", "JetBrains Mono"]) {
      set.add(fallback);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  });

  fileUrl(absPath: string | null | undefined): string {
    if (!absPath || !this.workspace) return "";
    return mediaUrl(this.workspace.serverPort, absPath);
  }

  resolveVisualPath(mediaFile: string | undefined): string | null {
    if (!mediaFile || !this.episode) return null;
    const direct = this.episode.visualFiles.find((f) => f.name === mediaFile);
    if (direct) return direct.path;
    return joinPath(this.episode.episodeDir, "03_ai-visuals", mediaFile);
  }

  resolveTexturePath(textureName: string | undefined): string | null {
    if (!textureName || !this.workspace) return null;
    const found = this.workspace.textures.find((t) => t.name === textureName);
    return found?.path ?? null;
  }

  resolveLogoPath(logoName: string | undefined): string | null {
    if (!logoName || !this.workspace) return null;
    const base = pathBasename(logoName);
    const found = (this.workspace.logos ?? []).find((l) => l.name === logoName || l.name === base);
    return found?.path ?? null;
  }

  toggleAudioPreview(absPath: string | null | undefined, volumeOverride?: number) {
    if (!absPath) return;
    if (this.previewAudioPlaying && this.previewAudioPath === absPath) {
      this.stopAudioPreview();
      return;
    }
    this.stopAudioPreview();
    const url = this.fileUrl(absPath);
    if (!url) return;
    const el = new Audio(url);
    const masterVol = this.muted ? 0 : this.volume;
    const v = typeof volumeOverride === "number" ? volumeOverride : 0.75;
    el.volume = Math.max(0, Math.min(1, v * masterVol));
    el.onended = () => {
      if (this.previewAudioEl === el) {
        this.previewAudioPlaying = false;
        this.previewAudioPath = null;
        this.previewAudioEl = null;
      }
    };
    this.previewAudioEl = el;
    this.previewAudioPath = absPath;
    this.previewAudioPlaying = true;
    el.play().catch(() => {
      this.previewAudioPlaying = false;
    });
  }

  stopAudioPreview() {
    if (this.previewAudioEl) {
      this.previewAudioEl.pause();
      this.previewAudioEl.src = "";
      this.previewAudioEl = null;
    }
    this.previewAudioPlaying = false;
    this.previewAudioPath = null;
  }

  openExportPreview(episodeId: string, episodeTitle: string, files: AssetFile[], index = 0) {
    if (!files.length) return;
    this.isPlaying = false;
    this.stopAudioPreview();
    this.exportPreviewModal = {
      open: true,
      episodeId,
      episodeTitle,
      files,
      index: Math.max(0, Math.min(files.length - 1, index))
    };
  }

  closeExportPreview() {
    this.exportPreviewModal = {
      ...this.exportPreviewModal,
      open: false
    };
  }

  openProfileStudio(focusProfileId?: string | null) {
    this.isPlaying = false;
    this.stopAudioPreview();
    if (this.activeView !== "profiles") {
      this.previousView = this.activeView;
    }
    this.profileStudioFocusId = focusProfileId ?? this.storyboard?.profileId ?? this.workspace?.profiles[0]?.id ?? null;
    this.activeView = "profiles";
  }

  closeProfileStudio() {
    this.stopAudioPreview();
    if (this.previousView === "editor" && this.episode && this.storyboard) {
      this.activeView = "editor";
    } else {
      this.activeView = "home";
    }
  }

  resolveBgmPath(bgmFile: string | undefined): string | null {
    if (!bgmFile || !this.workspace) return null;
    const base = pathBasename(bgmFile);
    const found = this.workspace.music.find((m) => m.name === bgmFile || m.name === base);
    return found?.path ?? null;
  }

  resolveSfxPath(sfxName: string | undefined): string | null {
    if (!sfxName || sfxName === "none" || !this.workspace) return null;
    if (sfxName === "auto") {
      const defaults = this.activeProfile.audio?.defaultSfx;
      const firstDefault = defaults?.[0];
      if (firstDefault) {
        const baseDefault = pathBasename(firstDefault);
        const match = this.workspace.sfx.find(
          (s) => s.name === firstDefault || s.name === baseDefault
        );
        if (match) return match.path;
      }
      return this.workspace.sfx[0]?.path ?? null;
    }
    const base = pathBasename(sfxName);
    const found = this.workspace.sfx.find((s) => s.name === sfxName || s.name === base);
    return found?.path ?? null;
  }

  previewSfx(sfxName: string | undefined) {
    const path = this.resolveSfxPath(sfxName || "auto");
    if (!path) return;
    const url = this.fileUrl(path);
    if (!url) return;
    const el = new Audio(url);
    const masterVol = this.muted ? 0 : this.volume;
    const sfxVol =
      this.storyboard?.settings.sfxVolume ?? this.activeProfile.audio?.sfxVolume ?? 0.35;
    el.volume = Math.max(0, Math.min(1, sfxVol * masterVol));
    el.play().catch(() => {});
  }

  private recentKey(episodeId: string): string {
    return `${this.workspace?.workspacePath ?? ""}::${episodeId}`;
  }

  getLastOpenedMs(episodeId: string): number {
    return this.recentOpened[this.recentKey(episodeId)] ?? 0;
  }

  private recordRecentOpen(episodeId: string) {
    if (!this.workspace) return;
    const key = this.recentKey(episodeId);
    const next = { ...this.recentOpened, [key]: Date.now() };
    this.recentOpened = next;
    saveRecentOpened(next);
  }

  async checkSystemDependencies() {
    try {
      this.dependencies = await api.checkDependencies();
    } catch {
      // ignore in non-tauri preview
    }
  }

  async checkForUpdates(silent = true) {
    if (this.checkingUpdates) return;
    this.checkingUpdates = true;
    try {
      const res = await api.checkForUpdates();
      this.appVersion = res.currentVersion || this.appVersion;
      this.updateInfo = res;
      this.nativeUpdate = null;

      // On Windows (.exe), macOS, and Linux AppImage, also query Tauri's signed updater manifest
      if (res.canSelfUpdate) {
        try {
          const upd = await checkNativeUpdater();
          if (upd) {
            this.nativeUpdate = upd;
            this.updateInfo = {
              ...res,
              status: "available",
              latestVersion: upd.version.replace(/^[vV]/, ""),
              releaseNotes: res.releaseNotes || upd.body || null,
              publishedAt: res.publishedAt || upd.date || null,
              error: null
            };
          }
        } catch {
          // Graceful fallback to GitHub Releases download if latest.json isn't published yet
        }
      }

      const finalStatus = this.updateInfo?.status;
      if (finalStatus === "available") {
        if (!silent) {
          this.updateBannerDismissed = false;
          this.updateModalOpen = true;
        }
      } else if (!silent) {
        if (finalStatus === "up-to-date") {
          this.statusMessage = `Itar v${this.appVersion} is up to date`;
        } else if (finalStatus === "unconfigured") {
          this.statusMessage = `Itar v${this.appVersion} (dev build — publish via GitHub Releases to enable update checks)`;
        } else if (this.updateInfo?.error) {
          this.statusMessage = `Update check failed: ${this.updateInfo.error}`;
        }
      }
    } catch (e) {
      if (!silent) {
        this.statusMessage = `Update check failed: ${e}`;
      }
    } finally {
      this.checkingUpdates = false;
    }
  }

  async installNativeUpdate() {
    if (!this.nativeUpdate) return;
    if (this.exportProgress.running) {
      this.updateInstallState = "error";
      this.updateInstallError = "Please finish or cancel the active MP4 export before updating.";
      return;
    }
    this.updateInstallState = "downloading";
    this.updateDownloadedBytes = 0;
    this.updateTotalBytes = 0;
    this.updateInstallError = null;
    try {
      if (this.dirty && this.episode && this.storyboard) {
        await this.saveNow();
      }
      await this.nativeUpdate.downloadAndInstall((event) => {
        if (event.event === "Started") {
          this.updateTotalBytes = event.data.contentLength ?? 0;
          this.updateDownloadedBytes = 0;
          this.updateInstallState = "downloading";
        } else if (event.event === "Progress") {
          this.updateDownloadedBytes += event.data.chunkLength;
        } else if (event.event === "Finished") {
          this.updateInstallState = "installing";
        }
      });
      this.updateInstallState = "restarting";
      await relaunch();
    } catch (e) {
      this.updateInstallState = "error";
      this.updateInstallError = String(e);
    }
  }

  skipCurrentUpdate() {
    const ver = this.updateInfo?.latestVersion;
    if (ver) {
      this.skippedUpdateVersion = ver;
      saveSkippedUpdate(ver);
    }
    this.updateBannerDismissed = true;
    this.updateModalOpen = false;
  }

  private applyWorkspaceOverview(ws: WorkspaceOverview): WorkspaceOverview {
    const normalized: WorkspaceOverview = {
      ...ws,
      profiles: (ws.profiles ?? []).map((p) => normalizeProfile(p))
    };
    setMediaServerToken(normalized.serverToken);
    this.workspace = normalized;
    return normalized;
  }

  async init(workspacePath?: string) {
    this.loading = true;
    this.isPlaying = false;
    this.errorMessage = null;
    try {
      void this.checkSystemDependencies();
      void api
        .getAppVersion()
        .then((v) => {
          if (v) this.appVersion = v;
        })
        .catch(() => {});
      if (!workspacePath) {
        void this.checkForUpdates(true);
      }
      const targetPath = workspacePath ?? loadSavedWorkspace();
      let ws: WorkspaceOverview;
      try {
        ws = await api.getWorkspaceOverview(targetPath);
      } catch (firstErr) {
        // If previously saved workspace no longer exists, gracefully fallback to default
        if (!workspacePath && targetPath) {
          ws = await api.getWorkspaceOverview();
        } else {
          throw firstErr;
        }
      }
      const normalizedWs = this.applyWorkspaceOverview(ws);
      saveWorkspacePath(normalizedWs.workspacePath);
      await this.loadWorkspaceFonts(normalizedWs);

      // Reset active episode when switching workspaces and land on Home screen
      if (workspacePath) {
        this.episode = null;
        this.storyboard = null;
        this.waveform = null;
        this.selectedSceneId = null;
        this.selectedCaptionId = null;
        this.dirty = false;
      }
      this.activeView = "home";
      this.statusMessage = `Loaded ${normalizedWs.workspacePath}`;
    } catch (e) {
      this.errorMessage = String(e);
    } finally {
      this.loading = false;
    }
  }

  async refreshWorkspace() {
    try {
      const ws = this.applyWorkspaceOverview(await api.getWorkspaceOverview());
      await this.loadWorkspaceFonts(ws);
    } catch (e) {
      this.errorMessage = String(e);
    }
  }

  async goHome() {
    this.isPlaying = false;
    if (this.dirty && this.episode && this.storyboard) {
      await this.saveNow();
    }
    this.activeView = "home";
    await this.refreshWorkspace();
  }

  async loadWorkspaceFonts(ws: WorkspaceOverview) {
    const port = ws.serverPort;
    const loadedPromises: Promise<void>[] = [];

    // Register fonts declared in all profiles
    for (const profile of ws.profiles) {
      for (const f of profile.typography?.fonts ?? []) {
        const asset = ws.fonts.find((af) => af.name === f.file);
        if (!asset) continue;
        const key = `${f.family}::${f.weight}::${f.file}`;
        if (this.loadedFontKeys.has(key)) continue;
        this.loadedFontKeys.add(key);

        const url = mediaUrl(port, asset.path);
        const face = new FontFace(f.family, `url("${url}")`, {
          weight: String(f.weight || 400),
          style: "normal"
        });
        loadedPromises.push(
          face
            .load()
            .then((loaded) => {
              document.fonts.add(loaded);
            })
            .catch(() => {})
        );
      }
    }

    // Also register any standalone fonts in _brand/fonts by parsed family + weight
    const familyAssetCounts = new Map<string, number>();
    const parsedAssets = ws.fonts.map((asset) => {
      const parsed = parseFontAssetInfo(asset.name);
      familyAssetCounts.set(parsed.family, (familyAssetCounts.get(parsed.family) ?? 0) + 1);
      return { asset, ...parsed };
    });

    for (const { asset, family, weight } of parsedAssets) {
      const url = mediaUrl(port, asset.path);
      // If a family only has 1 file on disk (e.g., ReemKufi-Bold.ttf or Milan-Display-Black.otf),
      // register it across common weights so Canvas2D never falls back when requesting 400/700/800.
      const weightsToRegister =
        (familyAssetCounts.get(family) ?? 1) === 1
          ? Array.from(new Set([weight, 400, 600, 700, 800, 900]))
          : [weight];

      for (const w of weightsToRegister) {
        const key = `auto::${family}::${w}::${asset.name}`;
        if (this.loadedFontKeys.has(key)) continue;
        this.loadedFontKeys.add(key);
        const face = new FontFace(family, `url("${url}")`, {
          weight: String(w),
          style: "normal"
        });
        loadedPromises.push(
          face
            .load()
            .then((loaded) => {
              document.fonts.add(loaded);
            })
            .catch(() => {})
        );
      }
    }

    await Promise.all(loadedPromises);
    this.fontsLoadedVersion++;
  }

  async openEpisode(episodeId: string) {
    this.loading = true;
    this.isPlaying = false;
    this.errorMessage = null;
    try {
      const ep = await api.loadEpisode(episodeId);
      // Normalize storyboard fields defensively
      const sb = ep.storyboard;
      sb.format = sb.format === "16x9" ? "16x9" : "9x16";
      sb.fps = sb.fps || 30;
      sb.meta = sb.meta || {};
      const rawSettings = (sb.settings || {}) as Partial<Storyboard["settings"]>;
      sb.settings = {
        showSafeZones: rawSettings.showSafeZones ?? false,
        enableCaptions: rawSettings.enableCaptions ?? true,
        preserveSrtSplitting: rawSettings.preserveSrtSplitting ?? false,
        enableBgm: rawSettings.enableBgm ?? true,
        enableSfx: rawSettings.enableSfx ?? false,
        bgmFile: rawSettings.bgmFile ?? "",
        bgmVolume: rawSettings.bgmVolume ?? DEFAULT_BGM_VOLUME,
        bgmFadeSec: rawSettings.bgmFadeSec ?? DEFAULT_BGM_FADE_SEC,
        sfxVolume: rawSettings.sfxVolume ?? 0.35
      };
      sb.scenes = Array.isArray(sb.scenes) ? sb.scenes : [];
      sb.captions = Array.isArray(sb.captions) ? sb.captions : [];

      this.episode = ep;
      this.storyboard = sb;
      this.showCoverFrame0 = Boolean(sb.meta?.thumbnail?.enabled);
      this.previewingThumbnail = false;
      this.activeView = "editor";
      this.recordRecentOpen(episodeId);
      this.currentTime = 0;
      this.selectedSceneId = sb.scenes[0]?.id ?? null;
      this.selectedCaptionId = null;
      this.undoStack = [];
      this.redoStack = [];
      this.dirty = false;
      this.waveform = null;

      // Extract waveform asynchronously if voiceover exists
      if (ep.activeAudioPath) {
        this.loadWaveform(ep.activeAudioPath);
      }

      // Probe video files asynchronously for trim UI + pre-decode active video scenes
      this.probeEpisodeVisuals(ep.visualFiles);
      this.prepareUsedVideoPreviews();
      this.statusMessage = `Opened ${episodeId}`;
    } catch (e) {
      this.errorMessage = String(e);
    } finally {
      this.loading = false;
    }
  }

  async loadWaveform(audioPath: string) {
    try {
      const wf = await api.extractWaveform(audioPath, 5000);
      this.waveform = wf;
      if (this.storyboard && wf.duration > this.storyboard.duration) {
        this.storyboard.duration = roundMs(wf.duration);
      }
    } catch (e) {
      console.warn("Waveform extraction warning:", e);
    }
  }

  async probeEpisodeVisuals(files: AssetFile[]) {
    for (const f of files) {
      if (f.kind !== "video") continue;
      if ((this.mediaProbes[f.name]?.width ?? 0) > 0) continue;
      try {
        const probe = await api.probeMedia(f.path);
        this.mediaProbes = { ...this.mediaProbes, [f.name]: probe };
      } catch {
        // ignore broken probes
      }
    }
  }

  async ensureVideoPreview(mediaFile: string | undefined) {
    if (!mediaFile || !isVideoFilename(mediaFile)) return;
    if (this.videoPreviews[mediaFile] || this.preparingVideos[mediaFile]) return;
    const absPath = this.resolveVisualPath(mediaFile);
    if (!absPath) return;

    this.preparingVideos = { ...this.preparingVideos, [mediaFile]: true };
    this.statusMessage = `Preparing preview frames for ${mediaFile}...`;
    try {
      const info = await api.prepareVideoPreview(absPath);
      this.videoPreviews = { ...this.videoPreviews, [mediaFile]: info };
      if (!this.mediaProbes[mediaFile]) {
        this.mediaProbes = {
          ...this.mediaProbes,
          [mediaFile]: {
            duration: info.duration,
            width: 0,
            height: 0,
            fps: info.fps,
            isVideo: true,
            hasAudio: false
          }
        };
      }
      this.statusMessage = `Preview ready for ${mediaFile} (${info.frameCount} frames)`;
    } catch (e) {
      this.errorMessage = `Video preview failed for ${mediaFile}: ${e}`;
    } finally {
      const next = { ...this.preparingVideos };
      delete next[mediaFile];
      this.preparingVideos = next;
    }
  }

  prepareUsedVideoPreviews() {
    if (!this.storyboard) return;
    const seen = new Set<string>();
    for (const s of this.storyboard.scenes) {
      if (s.mediaFile && isVideoFilename(s.mediaFile) && !seen.has(s.mediaFile)) {
        seen.add(s.mediaFile);
        void this.ensureVideoPreview(s.mediaFile);
      }
    }
  }

  async createNewEpisode(
    slug: string,
    format: "9x16" | "16x9",
    profileId: string,
    options?: { blank?: boolean; fps?: number }
  ) {
    this.loading = true;
    this.errorMessage = null;
    try {
      const resolvedProfileId =
        profileId || this.workspace?.profiles[0]?.id || DEFAULT_BRAND_PROFILE.id;
      const newId = await api.createEpisode(
        slug,
        format,
        resolvedProfileId,
        options?.blank ?? true,
        options?.fps ?? 30
      );
      const ws = this.applyWorkspaceOverview(await api.getWorkspaceOverview());
      await this.openEpisode(newId);
      // Inherit profile audio defaults & saved SRT preference on brand-new projects
      const prof = ws.profiles.find((p) => p.id === resolvedProfileId);
      if (this.storyboard) {
        const initPatch: Partial<Storyboard["settings"]> = {};
        if (loadPreserveSrtSplitting()) {
          initPatch.preserveSrtSplitting = true;
        }
        if (prof?.audio) {
          if (prof.audio.defaultBgm && this.resolveBgmPath(prof.audio.defaultBgm)) {
            initPatch.bgmFile = prof.audio.defaultBgm;
            initPatch.enableBgm = true;
          }
          if (typeof prof.audio.bgmUnderVoVolume === "number") {
            initPatch.bgmVolume = prof.audio.bgmUnderVoVolume;
          }
          if (typeof prof.audio.enableSfx === "boolean") {
            initPatch.enableSfx = prof.audio.enableSfx;
          }
          if (typeof prof.audio.sfxVolume === "number") {
            initPatch.sfxVolume = prof.audio.sfxVolume;
          }
        }
        if (Object.keys(initPatch).length > 0) {
          this.storyboard.settings = { ...this.storyboard.settings, ...initPatch };
          await this.saveNow();
        }
      }
      this.statusMessage = `Created ${newId}`;
    } catch (e) {
      this.errorMessage = String(e);
    } finally {
      this.loading = false;
    }
  }

  async duplicateEpisode(episodeId: string) {
    this.loading = true;
    this.errorMessage = null;
    try {
      const newId = await api.duplicateEpisode(episodeId);
      this.applyWorkspaceOverview(await api.getWorkspaceOverview());
      this.statusMessage = `Duplicated -> ${newId}`;
    } catch (e) {
      this.errorMessage = String(e);
    } finally {
      this.loading = false;
    }
  }

  async deleteEpisode(episodeId: string) {
    this.loading = true;
    this.errorMessage = null;
    try {
      await api.deleteEpisode(episodeId);
      if (this.episode?.episodeId === episodeId) {
        this.isPlaying = false;
        this.episode = null;
        this.storyboard = null;
        this.waveform = null;
        this.selectedSceneId = null;
        this.selectedCaptionId = null;
        this.dirty = false;
        this.activeView = "home";
      }
      const key = this.recentKey(episodeId);
      if (key in this.recentOpened) {
        const next = { ...this.recentOpened };
        delete next[key];
        this.recentOpened = next;
        saveRecentOpened(next);
      }
      this.applyWorkspaceOverview(await api.getWorkspaceOverview());
      this.statusMessage = `Deleted ${episodeId}`;
    } catch (e) {
      this.errorMessage = String(e);
    } finally {
      this.loading = false;
    }
  }

  private pushHistory() {
    if (!this.storyboard) return;
    const snap = JSON.stringify(this.storyboard);
    if (this.undoStack[this.undoStack.length - 1] === snap) return;
    this.undoStack = [...this.undoStack.slice(-(MAX_HISTORY - 1)), snap];
    this.redoStack = [];
  }

  undo() {
    if (!this.storyboard || this.undoStack.length === 0) return;
    const currentSnap = JSON.stringify(this.storyboard);
    const prev = this.undoStack[this.undoStack.length - 1];
    this.undoStack = this.undoStack.slice(0, -1);
    this.redoStack = [...this.redoStack, currentSnap];
    this.storyboard = JSON.parse(prev);
    this.markDirty();
    this.statusMessage = "Undid last change";
  }

  redo() {
    if (!this.storyboard || this.redoStack.length === 0) return;
    const currentSnap = JSON.stringify(this.storyboard);
    const next = this.redoStack[this.redoStack.length - 1];
    this.redoStack = this.redoStack.slice(0, -1);
    this.undoStack = [...this.undoStack, currentSnap];
    this.storyboard = JSON.parse(next);
    this.markDirty();
    this.statusMessage = "Redid change";
  }

  markDirty(autoSave = true) {
    this.dirty = true;
    if (!autoSave) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveNow();
    }, 900);
  }

  async saveNow() {
    if (!this.episode || !this.storyboard) return;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.saving = true;
    try {
      // Keep duration synced with scenes/waveform
      this.storyboard.duration = this.duration;
      await api.saveStoryboard(this.episode.episodeId, $state.snapshot(this.storyboard));
      this.dirty = false;
      this.statusMessage = "Saved storyboard.json";
    } catch (e) {
      this.errorMessage = `Save failed: ${e}`;
    } finally {
      this.saving = false;
    }
  }

  // --- Playback & Navigation (Millisecond Control) ---

  seek(sec: number) {
    this.currentTime = roundMs(Math.max(0, Math.min(this.duration, sec)));
    this.seekVersion++;
  }

  stepMs(deltaMs: number) {
    this.isPlaying = false;
    this.seek(this.currentTime + deltaMs / 1000);
  }

  stepFrames(deltaFrames: number) {
    this.isPlaying = false;
    const frameDur = 1 / this.canvasSize.fps;
    this.seek(this.currentTime + deltaFrames * frameDur);
  }

  jumpToScene(direction: -1 | 1) {
    if (!this.storyboard || this.storyboard.scenes.length === 0) {
      this.statusMessage = "No scenes on timeline";
      return;
    }
    const sorted = [...this.storyboard.scenes].sort((a, b) => a.start - b.start);
    const t = this.currentTime;

    if (direction === 1) {
      const next = sorted.find((s) => s.start > t + 0.02);
      if (next) {
        this.seek(next.start);
        this.selectScene(next.id);
        this.statusMessage = `Jumped to ${next.id} (${next.start.toFixed(3)}s)`;
      } else {
        const last = sorted[sorted.length - 1];
        this.seek(last.end);
        this.selectScene(last.id);
        this.statusMessage = "At end of last scene";
      }
    } else {
      // If playing, give a slightly larger back-threshold so clicking Previous steps cleanly to prior scene
      const backThreshold = this.isPlaying ? 0.45 : 0.05;
      const prevs = sorted.filter((s) => s.start < t - backThreshold);
      const prev = prevs[prevs.length - 1];
      if (prev) {
        this.seek(prev.start);
        this.selectScene(prev.id);
        this.statusMessage = `Jumped to ${prev.id} (${prev.start.toFixed(3)}s)`;
      } else {
        const first = sorted[0];
        this.seek(first.start);
        this.selectScene(first.id);
        this.statusMessage = "At start of first scene";
      }
    }
  }

  setZoom(nextPxPerSec: number) {
    this.pxPerSec = Math.max(12, Math.min(1200, Math.round(nextPxPerSec)));
  }

  // --- Scene Editing ---

  selectScene(id: string | null) {
    this.selectedSceneId = id;
    if (id) this.selectedCaptionId = null;
  }

  selectCaption(id: string | null) {
    this.selectedCaptionId = id;
    if (id) this.selectedSceneId = null;
  }

  updateScene(sceneId: string, patch: Partial<SceneItem>, recordHistory = true) {
    if (!this.storyboard) return;
    const idx = this.storyboard.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return;
    if (recordHistory) this.pushHistory();
    const current = this.storyboard.scenes[idx];
    const next: SceneItem = { ...current, ...patch };
    if (next.start < 0) next.start = 0;
    if (next.end <= next.start + 0.05) next.end = roundMs(next.start + 0.05);
    next.start = roundMs(next.start);
    next.end = roundMs(next.end);
    this.storyboard.scenes[idx] = next;
    this.storyboard.scenes.sort((a, b) => a.start - b.start);
    if (patch.mediaFile && isVideoFilename(patch.mediaFile)) {
      void this.ensureVideoPreview(patch.mediaFile);
    }
    this.markDirty();
  }

  updateSceneProps(sceneId: string, propsPatch: Partial<SceneProps>, recordHistory = true) {
    if (!this.storyboard) return;
    const idx = this.storyboard.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return;
    if (recordHistory) this.pushHistory();
    const current = this.storyboard.scenes[idx];
    this.storyboard.scenes[idx] = {
      ...current,
      props: { ...(current.props || {}), ...propsPatch }
    };
    this.markDirty();
  }

  beginContinuousEdit() {
    this.pushHistory();
  }

  assignMediaToScene(sceneId: string, fileName: string) {
    this.updateScene(sceneId, { mediaFile: fileName }, true);
    if (isVideoFilename(fileName)) {
      void this.ensureVideoPreview(fileName);
    }
    this.statusMessage = `Assigned ${fileName} to ${sceneId}`;
  }

  applyTransitionToAll(transition: TransitionType, transitionDuration = 0.35) {
    if (!this.storyboard) return;
    this.pushHistory();
    const dur = roundMs(Math.max(0.05, Math.min(2.0, transitionDuration)));
    this.storyboard.scenes = this.storyboard.scenes.map((s, idx) => ({
      ...s,
      transition: idx === 0 && transition !== "fade-black" && transition !== "crossfade" ? "none" : transition,
      transitionDuration: dur
    }));
    this.markDirty();
    this.statusMessage =
      transition === "none"
        ? "Cleared transitions on all scenes"
        : `Applied ${transition} (${dur.toFixed(2)}s) to all scenes`;
  }

  applySfxToAll(sfx: string) {
    if (!this.storyboard) return;
    const normalized = sfx || "auto";
    this.pushHistory();
    this.storyboard.scenes = this.storyboard.scenes.map((s) => ({
      ...s,
      sfx: normalized
    }));
    if (normalized !== "none" && !this.storyboard.settings.enableSfx) {
      this.storyboard.settings = { ...this.storyboard.settings, enableSfx: true };
    }
    this.markDirty();
    this.statusMessage =
      normalized === "none"
        ? "Cleared transition SFX on all scenes"
        : normalized === "auto"
          ? "Applied Auto (Profile Default) SFX to all scenes"
          : `Applied transition SFX "${normalized}" to all scenes`;
  }

  toggleSceneBgmMute(sceneId: string) {
    if (!this.storyboard) return;
    const scene = this.storyboard.scenes.find((s) => s.id === sceneId);
    if (!scene) return;
    const nextMuted = !scene.bgmMuted;
    this.updateScene(sceneId, { bgmMuted: nextMuted ? true : undefined });
    this.statusMessage = nextMuted
      ? `Muted BGM on ${scene.id}`
      : `Unmuted BGM on ${scene.id}`;
  }

  setSceneBgmVolume(sceneId: string, volume: number | undefined, recordHistory = true) {
    if (!this.storyboard) return;
    const patch: Partial<SceneItem> =
      typeof volume === "number"
        ? { bgmVolume: Math.round(clampBgmVolume(volume) * 100) / 100, bgmMuted: undefined }
        : { bgmVolume: undefined };
    this.updateScene(sceneId, patch, recordHistory);
  }

  resetSceneBgm(sceneId: string) {
    if (!this.storyboard) return;
    const scene = this.storyboard.scenes.find((s) => s.id === sceneId);
    if (!scene || !hasSceneBgmOverride(scene)) return;
    this.updateScene(sceneId, { bgmMuted: undefined, bgmVolume: undefined });
    this.statusMessage = `Reset ${scene.id} BGM to global level`;
  }

  applySceneBgmToAll(bgmMuted: boolean, bgmVolume?: number) {
    if (!this.storyboard) return;
    this.pushHistory();
    const cleanVol =
      typeof bgmVolume === "number" ? Math.round(clampBgmVolume(bgmVolume) * 100) / 100 : undefined;
    this.storyboard.scenes = this.storyboard.scenes.map((s) => ({
      ...s,
      bgmMuted: bgmMuted ? true : undefined,
      bgmVolume: bgmMuted ? s.bgmVolume : cleanVol
    }));
    this.markDirty();
    this.statusMessage = bgmMuted
      ? "Muted BGM on all scenes"
      : typeof cleanVol === "number"
        ? `Set BGM volume to ${Math.round(cleanVol * 100)}% on all scenes`
        : "Reset all scenes to Global BGM volume";
  }

  resetAllSceneBgm() {
    if (!this.storyboard) return;
    if (this.bgmOverrideStats.total === 0) return;
    this.pushHistory();
    this.storyboard.scenes = this.storyboard.scenes.map((s) => ({
      ...s,
      bgmMuted: undefined,
      bgmVolume: undefined
    }));
    this.markDirty();
    this.statusMessage = "Reset all scene BGM overrides to global volume";
  }

  private generateSceneId(): string {
    const existing = new Set((this.storyboard?.scenes ?? []).map((s) => s.id));
    const base = Date.now().toString(36).slice(-4);
    let candidate = `slot-${base}`;
    let suffix = 1;
    while (existing.has(candidate)) {
      candidate = `slot-${base}-${suffix++}`;
    }
    return candidate;
  }

  splitSceneAt(timeSec: number) {
    if (!this.storyboard) return;
    const t = roundMs(timeSec);
    const idx = this.storyboard.scenes.findIndex(
      (s) => t > s.start + 0.06 && t < s.end - 0.06
    );
    if (idx === -1) {
      this.statusMessage = "Move playhead inside a scene to split";
      return;
    }
    this.pushHistory();
    const orig = this.storyboard.scenes[idx];
    const newId = this.generateSceneId();

    const splitWordsAtTime = (raw: string): [string, string] => {
      const clean = raw.trim();
      if (!clean) return ["", ""];
      const timed = buildTimedWords(clean, orig.start, orig.end);
      if (timed.length <= 1) return [clean, ""];
      let splitWordIdx = timed.findIndex((w) => (w.start + w.end) / 2 >= t);
      if (splitWordIdx <= 0) splitWordIdx = 1;
      if (splitWordIdx >= timed.length) splitWordIdx = timed.length - 1;
      return [
        timed.slice(0, splitWordIdx).map((w) => w.word).join(" "),
        timed.slice(splitWordIdx).map((w) => w.word).join(" ")
      ];
    };

    const caps = this.storyboard.captions;
    let leftCue = orig.cueText || "";
    let rightCue = "";
    if (caps.length > 0) {
      const leftCaps = caps.filter((c) => {
        const mid = (c.start + c.end) / 2;
        return mid >= orig.start && mid < t;
      });
      const rightCaps = caps.filter((c) => {
        const mid = (c.start + c.end) / 2;
        return mid >= t && mid <= orig.end;
      });
      if (leftCaps.length > 0 || rightCaps.length > 0) {
        leftCue = leftCaps.map((c) => c.text).join(" ").trim();
        rightCue = rightCaps.map((c) => c.text).join(" ").trim();
      } else if (orig.cueText) {
        [leftCue, rightCue] = splitWordsAtTime(orig.cueText);
      }
    } else if (orig.cueText) {
      [leftCue, rightCue] = splitWordsAtTime(orig.cueText);
    }

    const leftProps: SceneProps = { ...(orig.props || {}) };
    const rightProps: SceneProps = { ...(orig.props || {}) };
    if (typeof orig.props?.caption === "string" && orig.props.caption.trim()) {
      const [lc, rc] = splitWordsAtTime(orig.props.caption);
      leftProps.caption = lc;
      rightProps.caption = rc;
    }

    const origLabel = (orig.label || "").trim();
    const isGenericLabel =
      !origLabel ||
      origLabel === orig.type ||
      /^(new visual slot|evidence polaroid|scene\s*\d+)$/i.test(origLabel);
    let leftLabel = orig.label;
    let rightLabel = orig.label;
    if (!isGenericLabel) {
      if (caps.length > 0 && (leftCue || rightCue)) {
        leftLabel = leftCue ? leftCue.split(/\s+/).slice(0, 5).join(" ") : origLabel;
        rightLabel = rightCue ? rightCue.split(/\s+/).slice(0, 5).join(" ") : origLabel;
      } else if (!caps.length && !orig.props?.caption) {
        const [ll, rl] = splitWordsAtTime(origLabel);
        leftLabel = ll || origLabel;
        rightLabel = rl || "";
      }
    }

    const left: SceneItem = {
      ...orig,
      end: t,
      label: leftLabel,
      cueText: leftCue,
      props: leftProps
    };
    const right: SceneItem = {
      ...orig,
      id: newId,
      start: t,
      locked: false,
      label: rightLabel,
      cueText: rightCue,
      props: rightProps
    };
    this.storyboard.scenes.splice(idx, 1, left, right);
    this.selectedSceneId = newId;
    this.markDirty();
    this.statusMessage = `Split scene at ${t.toFixed(3)}s`;
  }

  mergeSceneWithNext(sceneId: string) {
    if (!this.storyboard) return;
    const sorted = [...this.storyboard.scenes].sort((a, b) => a.start - b.start);
    const idx = sorted.findIndex((s) => s.id === sceneId);
    if (idx === -1 || idx >= sorted.length - 1) {
      this.statusMessage = "No next scene to merge with";
      return;
    }
    this.pushHistory();
    const curr = sorted[idx];
    const next = sorted[idx + 1];
    const merged: SceneItem = {
      ...curr,
      end: next.end,
      cueText: [curr.cueText, next.cueText].filter(Boolean).join(" ")
    };
    sorted.splice(idx, 2, merged);
    this.storyboard.scenes = sorted;
    this.selectedSceneId = merged.id;
    this.markDirty();
    this.statusMessage = `Merged ${curr.id} + ${next.id}`;
  }

  addSceneNext(type?: SceneType) {
    if (!this.storyboard) return;
    const resolvedType = type ?? this.lastAddedSceneType;
    const t = roundMs(this.currentTime);
    const scenes = this.storyboard.scenes;
    const playheadCovered = scenes.some((s) => t >= s.start && t < s.end - 0.02);
    if (!playheadCovered) {
      // Insert cleanly into the open gap at the current playhead so it catches captions right there!
      const nextAfter = scenes
        .filter((s) => s.start > t + 0.05)
        .sort((a, b) => a.start - b.start)[0];
      const maxDur = nextAfter ? Math.min(3.5, Math.max(0.5, roundMs(nextAfter.start - t))) : 3.0;
      this.addSceneAt(t, resolvedType, maxDur);
      return;
    }
    this.addSceneAt(this.nextSceneStart, resolvedType);
  }

  addSceneAt(timeSec: number, type: SceneType = "media-slot", durationSec = 3.0) {
    if (!this.storyboard) return;
    this.pushHistory();
    this.lastAddedSceneType = type;
    saveLastSceneType(type);
    const start = roundMs(Math.max(0, timeSec));
    const end = roundMs(start + Math.max(0.25, durationSec));
    const newId = this.generateSceneId();
    const defaultLabels: Record<SceneType, string> = {
      "media-slot": "New Visual Slot",
      "pinned-photo": "Evidence Polaroid",
      "document-highlight": "Document Highlight",
      "dossier-card": "Dossier Card",
      "board-intro": "Board Intro",
      "hook-title": "Hook Title",
      "quote-card": "Quote Card",
      "stat-callout": "Stat Callout",
      "comparison-split": "Comparison Split",
      "outro-cta": "Outro CTA",
      "brand-outro": "Brand Outro"
    };
    const overlappingCaps = this.storyboard.captions.filter(
      (c) => c.end > start + 0.02 && c.start < end - 0.02
    );
    const cueText = overlappingCaps.map((c) => c.text).join(" ").trim();
    const autoLabel = cueText ? cueText.split(/\s+/).slice(0, 5).join(" ") : defaultLabels[type] ?? "Scene";
    const item: SceneItem = {
      id: newId,
      type,
      start,
      end,
      locked: false,
      surface: this.activeProfile.background?.defaultSurface || "carbon",
      label: autoLabel,
      cueText,
      motion: this.activeProfile.motion?.defaultMotion || "zoom-in-slow",
      mediaFile: "",
      sfx: "auto",
      transition:
        this.storyboard.scenes.length > 0
          ? this.activeProfile.motion?.defaultTransition || "none"
          : "none",
      transitionDuration: this.activeProfile.motion?.defaultTransitionDuration ?? 0.35,
      props: {}
    };
    this.storyboard.scenes = [...this.storyboard.scenes, item].sort((a, b) => a.start - b.start);
    this.selectedSceneId = newId;
    this.selectedCaptionId = null;
    this.seek(start);
    this.markDirty();
    this.statusMessage = `Added ${type} (${start.toFixed(2)}s → ${end.toFixed(2)}s)`;
  }

  deleteScene(sceneId: string) {
    if (!this.storyboard) return;
    this.pushHistory();
    this.storyboard.scenes = this.storyboard.scenes.filter((s) => s.id !== sceneId);
    if (this.selectedSceneId === sceneId) {
      this.selectedSceneId = this.storyboard.scenes[0]?.id ?? null;
    }
    this.markDirty();
    this.statusMessage = `Deleted ${sceneId}`;
  }

  duplicateScene(sceneId: string) {
    if (!this.storyboard) return;
    const orig = this.storyboard.scenes.find((s) => s.id === sceneId);
    if (!orig) return;
    this.pushHistory();
    const dur = orig.end - orig.start;
    const start = orig.end;
    const end = roundMs(start + dur);
    const newId = this.generateSceneId();
    const copy: SceneItem = {
      ...orig,
      id: newId,
      start,
      end,
      locked: false,
      props: { ...(orig.props || {}) }
    };
    this.storyboard.scenes = [...this.storyboard.scenes, copy].sort((a, b) => a.start - b.start);
    this.selectedSceneId = newId;
    this.markDirty();
  }

  // --- Captions Editing ---

  updateCaption(capId: string, patch: Partial<CaptionBeat>, recordHistory = true) {
    if (!this.storyboard) return;
    const idx = this.storyboard.captions.findIndex((c) => c.id === capId);
    if (idx === -1) return;
    if (recordHistory) this.pushHistory();
    const curr = this.storyboard.captions[idx];
    const next: CaptionBeat = { ...curr, ...patch };
    next.start = roundMs(Math.max(0, next.start));
    next.end = roundMs(Math.max(next.start + 0.05, next.end));
    if (patch.text !== undefined || patch.start !== undefined || patch.end !== undefined) {
      if (patch.words === undefined) {
        next.words = buildTimedWords(next.text, next.start, next.end);
      }
    }
    this.storyboard.captions[idx] = next;
    this.storyboard.captions.sort((a, b) => a.start - b.start);
    this.markDirty();
  }

  addCaptionAt(timeSec: number) {
    if (!this.storyboard) return;
    this.pushHistory();
    const start = roundMs(Math.max(0, timeSec));
    const end = roundMs(start + 2.0);
    const id = `cap-${Date.now().toString(36).slice(-4)}`;
    const text = "نص الترجمة هنا";
    const beat: CaptionBeat = {
      id,
      start,
      end,
      text,
      words: buildTimedWords(text, start, end)
    };
    this.storyboard.captions = [...this.storyboard.captions, beat].sort((a, b) => a.start - b.start);
    if (!this.storyboard.settings.enableCaptions) {
      this.storyboard.settings = { ...this.storyboard.settings, enableCaptions: true };
    }
    this.selectedCaptionId = id;
    this.markDirty();
  }

  deleteCaption(capId: string) {
    if (!this.storyboard) return;
    this.pushHistory();
    this.storyboard.captions = this.storyboard.captions.filter((c) => c.id !== capId);
    if (this.selectedCaptionId === capId) this.selectedCaptionId = null;
    this.markDirty();
  }

  splitCaptionAt(capId: string, timeSec: number) {
    if (!this.storyboard) return;
    const idx = this.storyboard.captions.findIndex((c) => c.id === capId);
    if (idx === -1) return;
    const orig = this.storyboard.captions[idx];
    let t = roundMs(timeSec);
    if (t <= orig.start + 0.05 || t >= orig.end - 0.05) {
      // Fallback to midpoint if playhead is outside this caption
      t = roundMs((orig.start + orig.end) / 2);
      if (t <= orig.start + 0.03 || t >= orig.end - 0.03) {
        this.statusMessage = "Caption is too short to split";
        return;
      }
    }
    this.pushHistory();
    const tokens = orig.text.trim().split(/\s+/).filter(Boolean);
    const timed =
      orig.words && orig.words.length === tokens.length && orig.words.length > 0
        ? orig.words.map((w) => ({ ...w }))
        : buildTimedWords(orig.text, orig.start, orig.end);

    let splitIdx = timed.findIndex((w) => (w.start + w.end) / 2 >= t);
    if (splitIdx <= 0) splitIdx = 1;
    if (splitIdx >= timed.length) splitIdx = Math.max(1, timed.length - 1);

    const leftSlice = timed.slice(0, splitIdx);
    const rightSlice = timed.slice(splitIdx);
    const leftText = leftSlice.map((w) => w.word).join(" ") || orig.text;
    const rightText = rightSlice.map((w) => w.word).join(" ") || orig.text;
    const newId = `cap-${Date.now().toString(36).slice(-4)}`;

    const leftWords =
      leftSlice.length > 0 && leftSlice[0].start < t - 0.02
        ? leftSlice.map((w, i) => ({
            ...w,
            start: i === 0 ? orig.start : Math.min(w.start, roundMs(t - 0.01)),
            end: i === leftSlice.length - 1 ? t : Math.min(w.end, roundMs(t - 0.01))
          }))
        : buildTimedWords(leftText, orig.start, t);

    const rightWords =
      rightSlice.length > 0 && rightSlice[rightSlice.length - 1].end > t + 0.02
        ? rightSlice.map((w, i) => ({
            ...w,
            start: i === 0 ? t : Math.max(w.start, roundMs(t + 0.01)),
            end: i === rightSlice.length - 1 ? orig.end : Math.max(w.end, roundMs(t + 0.01))
          }))
        : buildTimedWords(rightText, t, orig.end);

    const left: CaptionBeat = {
      ...orig,
      end: t,
      text: leftText,
      words: leftWords
    };
    const right: CaptionBeat = {
      id: newId,
      start: t,
      end: orig.end,
      text: rightText,
      words: rightWords
    };
    this.storyboard.captions.splice(idx, 1, left, right);
    this.selectedCaptionId = newId;
    this.markDirty();
  }

  rebootstrapFromSrt(srtText: string, srtName?: string, rebuildScenes = true) {
    if (!this.storyboard) return;
    this.pushHistory();
    const raw = parseSrt(srtText);
    const maxWords = this.activeProfile.captions?.maxWordsPerBeat ?? 5;
    const preserveOriginal = Boolean(this.storyboard.settings.preserveSrtSplitting);
    const captions = srtToCaptions(raw, maxWords, {
      preserveOriginalSplitting: preserveOriginal
    });
    this.storyboard.captions = captions;
    if (captions.length > 0 && !this.storyboard.settings.enableCaptions) {
      this.storyboard.settings = { ...this.storyboard.settings, enableCaptions: true };
    }
    if (srtName) this.storyboard.sourceSrt = srtName;

    if (rebuildScenes) {
      const { scenes, duration } = bootstrapScenesFromCaptions(
        captions,
        this.storyboard.scenes,
        this.activeProfile,
        this.waveform?.duration
      );
      this.storyboard.scenes = scenes;
      this.storyboard.duration = duration;
      this.selectedSceneId = scenes[0]?.id ?? null;
    }
    this.markDirty();
    const modeLabel = preserveOriginal ? " (original SRT splitting)" : "";
    this.statusMessage = `Bootstrapped ${captions.length} captions${rebuildScenes ? " + scenes" : ""}${modeLabel}`;
  }

  setPreserveSrtSplitting(preserve: boolean) {
    savePreserveSrtSplitting(preserve);
    if (!this.storyboard) return;
    this.pushHistory();
    this.storyboard.settings = {
      ...this.storyboard.settings,
      preserveSrtSplitting: preserve
    };
    if (this.episode?.activeSrtText) {
      const raw = parseSrt(this.episode.activeSrtText);
      const maxWords = this.activeProfile.captions?.maxWordsPerBeat ?? 5;
      const captions = srtToCaptions(raw, maxWords, {
        preserveOriginalSplitting: preserve
      });
      this.storyboard.captions = captions;
      this.selectedCaptionId = null;
      this.statusMessage = preserve
        ? `Kept original SRT splitting (${captions.length} cues)`
        : `Auto-split SRT captions (≤${maxWords} words/beat → ${captions.length} beats)`;
    } else {
      this.statusMessage = preserve
        ? "Enabled original SRT splitting for next import"
        : "Enabled auto-splitting SRT captions by max words per beat";
    }
    this.markDirty();
  }

  /**
   * Closes gaps between consecutive caption beats by extending each beat's display end
   * up to the next beat's start while preserving original spoken word timings intact.
   */
  closeCaptionGaps(maxGapSec = 3.0) {
    if (!this.storyboard || this.storyboard.captions.length < 2) return;
    const sorted = [...this.storyboard.captions].sort((a, b) => a.start - b.start);
    let closed = 0;
    const updated = sorted.map((beat, idx) => {
      if (idx >= sorted.length - 1) return beat;
      const next = sorted[idx + 1];
      const gap = roundMs(next.start - beat.end);
      if (gap > 0.005 && gap <= maxGapSec) {
        closed++;
        const preservedWords =
          beat.words && beat.words.length > 0
            ? beat.words
            : buildTimedWords(beat.text, beat.start, beat.end);
        return {
          ...beat,
          end: next.start,
          words: preservedWords
        };
      }
      return beat;
    });
    if (closed === 0) {
      this.statusMessage = "No caption gaps to close";
      return;
    }
    this.pushHistory();
    this.storyboard.captions = updated;
    this.markDirty();
    this.statusMessage = `Closed ${closed} caption gap${closed === 1 ? "" : "s"} (word sync preserved)`;
  }

  // --- Settings & Brand Editing ---

  updateStoryboardMeta(patch: Partial<Storyboard["meta"]>) {
    if (!this.storyboard) return;
    this.pushHistory();
    this.storyboard.meta = { ...this.storyboard.meta, ...patch };
    this.markDirty();
  }

  updateThumbnail(patch: Partial<ThumbnailConfig>, recordHistory = true) {
    if (!this.storyboard) return;
    if (recordHistory) this.pushHistory();
    const prev = this.storyboard.meta?.thumbnail ?? {};
    const next: ThumbnailConfig = { ...prev, ...patch };
    const nextMeta: Storyboard["meta"] = {
      ...(this.storyboard.meta || {}),
      thumbnail: next
    };
    if (patch.title !== undefined) {
      nextMeta.seriesTitle = patch.title;
    }
    if (patch.badgeText !== undefined) {
      nextMeta.partBadge = patch.badgeText;
    }
    if (patch.enabled !== undefined) {
      this.showCoverFrame0 = Boolean(patch.enabled);
    }
    this.storyboard.meta = nextMeta;
    if (patch.bgMediaFile && isVideoFilename(patch.bgMediaFile)) {
      void this.ensureVideoPreview(patch.bgMediaFile);
    }
    if (patch.cardImageFile && isVideoFilename(patch.cardImageFile)) {
      void this.ensureVideoPreview(patch.cardImageFile);
    }
    this.markDirty();
  }

  applySamplePosterCover() {
    if (!this.storyboard) return;
    const preset = createSamplePosterThumbnailPreset(this.storyboard.format);
    this.updateThumbnail(preset, true);
    this.isPlaying = false;
    this.previewingThumbnail = true;
    this.statusMessage = "Applied Crimson Poster Card cover preset";
  }

  updatePersistentTitle(patch: Partial<PersistentTitleConfig>, recordHistory = true) {
    if (!this.storyboard) return;
    if (recordHistory) this.pushHistory();
    const prev = this.storyboard.meta?.persistentTitle ?? {};
    const next: PersistentTitleConfig = { ...prev, ...patch };
    this.storyboard.meta = {
      ...(this.storyboard.meta || {}),
      persistentTitle: next
    };
    this.markDirty();
  }

  resetPersistentTitle() {
    if (!this.storyboard) return;
    this.pushHistory();
    const nextMeta = { ...(this.storyboard.meta || {}) };
    delete nextMeta.persistentTitle;
    this.storyboard.meta = nextMeta;
    this.markDirty();
    this.statusMessage = "Reset persistent title to profile defaults";
  }

  setCoverFrame0(enabled: boolean) {
    this.showCoverFrame0 = enabled;
    if (this.storyboard) {
      this.updateThumbnail({ enabled }, true);
    }
  }

  resetThumbnail() {
    if (!this.storyboard) return;
    this.pushHistory();
    const keepTitle = this.storyboard.meta?.thumbnail?.title ?? this.storyboard.meta?.seriesTitle ?? "";
    const keepBadge = this.storyboard.meta?.thumbnail?.badgeText ?? this.storyboard.meta?.partBadge ?? "";
    const keepEnabled = Boolean(this.storyboard.meta?.thumbnail?.enabled ?? this.showCoverFrame0);
    this.storyboard.meta = {
      ...(this.storyboard.meta || {}),
      thumbnail: {
        enabled: keepEnabled,
        title: keepTitle,
        badgeText: keepBadge
      }
    };
    this.markDirty();
    this.statusMessage = "Reset thumbnail styling to defaults";
  }

  requestThumbnailExport() {
    this.exportThumbnailVersion++;
  }

  updateSettings(patch: Partial<Storyboard["settings"]>) {
    if (!this.storyboard) return;
    this.pushHistory();
    this.storyboard.settings = { ...this.storyboard.settings, ...patch };
    this.markDirty();
  }

  setFormat(fmt: "9x16" | "16x9") {
    if (!this.storyboard) return;
    this.pushHistory();
    this.storyboard.format = fmt;
    this.markDirty();
  }

  setProfile(profileId: string) {
    if (!this.storyboard) return;
    this.pushHistory();
    this.storyboard.profileId = profileId;
    this.markDirty();
  }

  mutateActiveProfile(mutator: (p: BrandProfile) => void) {
    if (!this.workspace) return;
    const idx = this.workspace.profiles.findIndex((p) => p.id === this.activeProfile.id);
    if (idx === -1) {
      const clone: BrandProfile = JSON.parse(JSON.stringify(this.activeProfile));
      mutator(clone);
      this.workspace.profiles = [...this.workspace.profiles, clone];
      this.brandDirty = true;
      return;
    }
    const clone: BrandProfile = JSON.parse(JSON.stringify(this.workspace.profiles[idx]));
    mutator(clone);
    this.workspace.profiles[idx] = clone;
    this.brandDirty = true;
  }

  async saveActiveProfile() {
    if (!this.workspace) return;
    try {
      const prepared = prepareProfileForSave($state.snapshot(this.activeProfile));
      await api.saveBrandProfile(prepared);
      const idx = this.workspace.profiles.findIndex((p) => p.id === prepared.id);
      if (idx >= 0) {
        const next = [...this.workspace.profiles];
        next[idx] = prepared;
        this.workspace.profiles = next;
      }
      this.brandDirty = false;
      this.statusMessage = `Saved brand profile "${prepared.name}"`;
    } catch (e) {
      this.errorMessage = `Failed saving brand profile: ${e}`;
    }
  }

  async saveProfile(profile: BrandProfile): Promise<boolean> {
    if (!this.workspace) return false;
    try {
      const clean = prepareProfileForSave($state.snapshot(profile));
      await api.saveBrandProfile(clean);
      const idx = this.workspace.profiles.findIndex((p) => p.id === clean.id);
      if (idx >= 0) {
        const next = [...this.workspace.profiles];
        next[idx] = clean;
        this.workspace.profiles = next;
      } else {
        this.workspace.profiles = [...this.workspace.profiles, clean].sort((a, b) =>
          a.name.localeCompare(b.name)
        );
      }
      if (clean.id === this.activeProfile.id) {
        this.brandDirty = false;
      }
      this.statusMessage = `Saved profile "${clean.name}" (v2)`;
      return true;
    } catch (e) {
      this.errorMessage = `Failed saving profile: ${e}`;
      return false;
    }
  }

  async deleteProfile(profileId: string): Promise<boolean> {
    if (!this.workspace) return false;
    try {
      await api.deleteBrandProfile(profileId);
      const remaining = this.workspace.profiles.filter((p) => p.id !== profileId);
      this.workspace.profiles = remaining;
      if (this.storyboard && this.storyboard.profileId === profileId && remaining[0]) {
        this.storyboard.profileId = remaining[0].id;
        this.markDirty();
      }
      this.statusMessage = `Deleted profile "${profileId}"`;
      return true;
    } catch (e) {
      this.errorMessage = `Failed deleting profile: ${e}`;
      return false;
    }
  }

  async refreshEpisodeExports() {
    if (!this.episode) return;
    try {
      const exports = await api.listEpisodeExports(this.episode.episodeId);
      this.episode = { ...this.episode, exportFiles: exports };
      if (this.workspace) {
        this.workspace = {
          ...this.workspace,
          episodes: this.workspace.episodes.map((ep) =>
            ep.id === this.episode?.episodeId ? { ...ep, exportCount: exports.length } : ep
          )
        };
      }
    } catch (e) {
      console.warn("Failed refreshing episode exports:", e);
    }
  }

  async deleteEpisodeExport(episodeId: string, filePath: string): Promise<boolean> {
    try {
      await api.deleteExportFile(episodeId, filePath);
      if (this.episode?.episodeId === episodeId) {
        await this.refreshEpisodeExports();
      } else if (this.workspace) {
        await this.refreshWorkspace();
      }
      this.statusMessage = `Deleted export ${pathBasename(filePath)}`;
      return true;
    } catch (e) {
      this.errorMessage = `Failed deleting export: ${e}`;
      return false;
    }
  }

  // --- Imports & Audio Mastering ---

  async importWorkspaceAssets(
    category: "music" | "sfx" | "textures" | "fonts" | "logos",
    paths: string[]
  ): Promise<AssetFile[]> {
    if (!this.workspace || paths.length === 0) return [];
    const imported: AssetFile[] = [];
    for (const p of paths) {
      const asset = await api.importWorkspaceAsset(category, p);
      imported.push(asset);
    }
    const ws = this.applyWorkspaceOverview(await api.getWorkspaceOverview());
    if (category === "fonts") {
      await this.loadWorkspaceFonts(ws);
    }
    const labelMap = {
      music: "BGM track",
      sfx: "SFX file",
      textures: "texture",
      fonts: "font",
      logos: "logo"
    } as const;
    this.statusMessage = `Imported ${imported.length} ${labelMap[category]}${imported.length === 1 ? "" : "s"}`;
    return imported;
  }

  async openWorkspaceSubfolder(relPath: string) {
    if (!this.workspace) return;
    try {
      await api.openFolder(joinPath(this.workspace.workspacePath, relPath));
    } catch (e) {
      this.errorMessage = `Failed opening folder: ${e}`;
    }
  }

  async importVisualFiles(paths: string[], assignToSceneId?: string) {
    if (!this.episode) return;
    let lastAsset: AssetFile | null = null;
    for (const p of paths) {
      const asset = await api.importMediaFile(this.episode.episodeId, p, "03_ai-visuals");
      lastAsset = asset;
    }
    const refreshed = await api.loadEpisode(this.episode.episodeId);
    this.episode.visualFiles = refreshed.visualFiles;
    await this.probeEpisodeVisuals(refreshed.visualFiles);
    if (lastAsset && assignToSceneId) {
      this.assignMediaToScene(assignToSceneId, lastAsset.name);
    }
    this.statusMessage = `Imported ${paths.length} visual file(s)`;
  }

  async pickAndFillRandomVideos(): Promise<number> {
    if (!this.episode?.activeAudioPath || this.fillingRandomVideos) return 0;
    try {
      const res = await open({
        directory: true,
        multiple: false,
        title: "Select Folder of Generic Videos (nature, road, weather...)"
      });
      if (typeof res === "string" && res) {
        return await this.fillTimelineWithRandomVideos(res);
      }
      return 0;
    } catch (e) {
      this.errorMessage = `Failed selecting folder: ${e}`;
      return 0;
    }
  }

  async fillTimelineWithRandomVideos(folderPath: string): Promise<number> {
    if (!this.episode || !this.storyboard) return 0;
    const episodeId = this.episode.episodeId;
    const audioPath = this.episode.activeAudioPath;
    if (!audioPath) {
      this.statusMessage = "Select an audio track before filling with random videos";
      return 0;
    }
    if (this.fillingRandomVideos) return 0;

    const isStale = () =>
      !this.episode || !this.storyboard || this.episode.episodeId !== episodeId;

    this.fillingRandomVideos = true;
    this.errorMessage = null;
    try {
      this.statusMessage = "Scanning folder for videos...";
      const allVideos = await api.listVideosInFolder(folderPath);
      if (isStale()) return 0;
      if (allVideos.length === 0) {
        this.errorMessage = "No supported video files found in the selected folder.";
        return 0;
      }

      let targetDuration = this.waveform?.duration ?? 0;
      if (targetDuration <= 0.1) {
        const audioProbe = await api.probeMedia(audioPath);
        if (isStale()) return 0;
        targetDuration = audioProbe.duration || 0;
      }
      if (targetDuration <= 0.1) {
        this.errorMessage = "Could not determine the duration of the selected audio track.";
        return 0;
      }

      if (this.storyboard.scenes.length > 0) {
        const count = this.storyboard.scenes.length;
        const ok = window.confirm(
          `Replace the ${count} existing scene${count === 1 ? "" : "s"} with random videos matching the audio track (${roundMs(targetDuration).toFixed(2)}s)?`
        );
        if (!ok || isStale()) {
          if (!isStale()) this.statusMessage = "Cancelled random video fill";
          return 0;
        }
      }

      const shuffle = <T,>(items: T[]): T[] => {
        const copy = [...items];
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
      };

      const existingByKey = new Map<string, AssetFile>();
      for (const f of this.episode.visualFiles) {
        if (f.kind === "video") {
          existingByKey.set(`${f.name.toLowerCase()}::${f.sizeBytes}`, f);
        }
      }
      const importedBySrcPath = new Map<string, AssetFile>();
      const probeBySrcPath = new Map<string, MediaProbe>();
      const newProbes: Record<string, MediaProbe> = {};
      const failedPaths = new Set<string>();

      let pool = shuffle(allVideos);
      let lastSrcPath = "";
      let cursor = 0;
      const newScenes: SceneItem[] = [];
      const defaultSurface = this.activeProfile.background?.defaultSurface || "carbon";
      const defaultTransition = this.activeProfile.motion?.defaultTransition || "crossfade";
      const defaultTransitionDuration = this.activeProfile.motion?.defaultTransitionDuration ?? 0.35;
      const captions = this.storyboard.captions ?? [];
      const batchTag = Date.now().toString(36).slice(-4);

      while (cursor < targetDuration - 0.05) {
        if (isStale()) return 0;
        const usable = allVideos.filter((v) => !failedPaths.has(v.path));
        if (usable.length === 0) {
          if (newScenes.length === 0) {
            this.errorMessage = "None of the videos in that folder could be read by FFprobe.";
            return 0;
          }
          break;
        }

        if (pool.length === 0) {
          pool = shuffle(usable);
          if (pool.length > 1 && pool[0].path === lastSrcPath) {
            [pool[0], pool[1]] = [pool[1], pool[0]];
          }
        }

        const candidate = pool.shift()!;
        if (failedPaths.has(candidate.path)) continue;

        let probe = probeBySrcPath.get(candidate.path);
        if (!probe) {
          try {
            probe = await api.probeMedia(candidate.path);
            if (isStale()) return 0;
            if (!probe || !probe.isVideo || !probe.duration || probe.duration < 0.2) {
              failedPaths.add(candidate.path);
              continue;
            }
            probeBySrcPath.set(candidate.path, probe);
          } catch {
            if (isStale()) return 0;
            failedPaths.add(candidate.path);
            continue;
          }
        }

        let imported = importedBySrcPath.get(candidate.path);
        if (!imported) {
          const existing = existingByKey.get(
            `${candidate.name.toLowerCase()}::${candidate.sizeBytes}`
          );
          if (existing) {
            imported = existing;
          } else {
            this.statusMessage = `Importing clip ${newScenes.length + 1}: ${candidate.name}...`;
            imported = await api.importMediaFile(episodeId, candidate.path, "03_ai-visuals");
            if (isStale()) return 0;
            existingByKey.set(`${imported.name.toLowerCase()}::${imported.sizeBytes}`, imported);
          }
          importedBySrcPath.set(candidate.path, imported);
        }
        newProbes[imported.name] = probe;

        const remaining = targetDuration - cursor;
        const clipDur = roundMs(Math.min(probe.duration, remaining));
        if (clipDur < 0.05) break;

        const trimStart = 0;
        const trimEnd = clipDur;

        const start = roundMs(cursor);
        const end = roundMs(cursor + clipDur);
        const stem = imported.name.replace(/\.[^.]+$/, "");
        const overlappingCaps = captions.filter(
          (c) => c.end > start + 0.02 && c.start < end - 0.02
        );
        const cueText = overlappingCaps.map((c) => c.text).join(" ").trim();

        newScenes.push({
          id: `rand-${batchTag}-${newScenes.length + 1}`,
          type: "media-slot",
          start,
          end,
          locked: false,
          surface: defaultSurface,
          label: stem,
          cueText,
          motion: "static",
          mediaFile: imported.name,
          sfx: "none",
          transition: newScenes.length === 0 ? "none" : defaultTransition,
          transitionDuration: defaultTransitionDuration,
          props: {
            trimStart,
            trimEnd
          }
        });

        lastSrcPath = candidate.path;
        cursor = end;
      }

      if (newScenes.length === 0 || isStale()) return 0;

      // Snap any sub-50ms remainder cleanly to the exact audio end
      const finalRemainder = roundMs(targetDuration - cursor);
      if (finalRemainder > 0 && finalRemainder <= 0.05) {
        const last = newScenes[newScenes.length - 1];
        last.end = roundMs(targetDuration);
        cursor = last.end;
      }

      const maxCap = captions.reduce((m, c) => Math.max(m, c.end), 0);
      const nextDuration = roundMs(Math.max(targetDuration, cursor, maxCap));

      this.isPlaying = false;
      this.pushHistory();
      this.storyboard.scenes = newScenes;
      this.storyboard.duration = nextDuration;
      this.selectedSceneId = newScenes[0].id;
      this.selectedCaptionId = null;
      if (this.currentTime > nextDuration) {
        this.seek(0);
      }

      if (Object.keys(newProbes).length > 0) {
        this.mediaProbes = { ...this.mediaProbes, ...newProbes };
      }

      const refreshed = await api.loadEpisode(episodeId);
      if (isStale()) return 0;
      this.episode.visualFiles = refreshed.visualFiles;
      await this.probeEpisodeVisuals(refreshed.visualFiles);
      if (isStale()) return 0;
      this.prepareUsedVideoPreviews();
      this.markDirty();
      this.statusMessage = `Filled timeline with ${newScenes.length} random video clip${newScenes.length === 1 ? "" : "s"} (${cursor.toFixed(2)}s)`;
      return newScenes.length;
    } catch (e) {
      if (!isStale()) {
        this.errorMessage = `Random video fill failed: ${e}`;
      }
      return 0;
    } finally {
      this.fillingRandomVideos = false;
    }
  }

  async importAudioFile(sourcePath: string) {
    if (!this.episode) return;
    const asset = await api.importMediaFile(this.episode.episodeId, sourcePath, "02_audio");
    const refreshed = await api.loadEpisode(this.episode.episodeId);
    this.episode.audioFiles = refreshed.audioFiles;
    this.episode.activeAudioPath = asset.path;
    await this.loadWaveform(asset.path);
    this.statusMessage = `Imported voiceover ${asset.name}`;
  }

  async masterCurrentAudio() {
    if (!this.episode?.activeAudioPath) return;
    this.statusMessage = "Mastering voiceover to -15 LUFS / -1.5 dBTP...";
    try {
      const mastered = await api.masterAudio(this.episode.episodeId, this.episode.activeAudioPath);
      const refreshed = await api.loadEpisode(this.episode.episodeId);
      this.episode.audioFiles = refreshed.audioFiles;
      this.episode.activeAudioPath = mastered.path;
      await this.loadWaveform(mastered.path);
      this.statusMessage = `Mastered audio -> ${mastered.name}`;
    } catch (e) {
      this.errorMessage = String(e);
    }
  }

  async importSrtFile(sourcePath: string, rebuildScenes = true) {
    if (!this.episode) return;
    const asset = await api.importMediaFile(this.episode.episodeId, sourcePath, "01_script-srt");
    const text = await api.readTextFile(asset.path);
    this.episode.activeSrtName = asset.name;
    this.episode.activeSrtText = text;
    this.rebootstrapFromSrt(text, asset.name, rebuildScenes);
  }

  async saveDroppedVisual(file: File, assignToSceneId?: string) {
    if (!this.episode) return;
    const buf = await file.arrayBuffer();
    const bytes = Array.from(new Uint8Array(buf));
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".srt")) {
      const asset = await api.saveDroppedFile(this.episode.episodeId, "01_script-srt", file.name, bytes);
      const text = await file.text();
      this.episode.activeSrtName = asset.name;
      this.episode.activeSrtText = text;
      this.rebootstrapFromSrt(text, asset.name, true);
      return;
    }
    if (/\.(mp3|m4a|wav|aac|ogg|flac)$/.test(lower)) {
      const asset = await api.saveDroppedFile(this.episode.episodeId, "02_audio", file.name, bytes);
      const refreshed = await api.loadEpisode(this.episode.episodeId);
      this.episode.audioFiles = refreshed.audioFiles;
      this.episode.activeAudioPath = asset.path;
      await this.loadWaveform(asset.path);
      this.statusMessage = `Loaded audio ${asset.name}`;
      return;
    }
    const asset = await api.saveDroppedFile(this.episode.episodeId, "03_ai-visuals", file.name, bytes);
    const refreshed = await api.loadEpisode(this.episode.episodeId);
    this.episode.visualFiles = refreshed.visualFiles;
    await this.probeEpisodeVisuals(refreshed.visualFiles);
    if (assignToSceneId) {
      this.assignMediaToScene(assignToSceneId, asset.name);
    }
    this.statusMessage = `Added ${asset.name}`;
  }
}

export const editor = new EditorStore();
