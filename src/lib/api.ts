import { invoke } from "@tauri-apps/api/core";
import type {
  AssetFile,
  BrandProfile,
  DependencyStatus,
  LoadedEpisode,
  MediaProbe,
  ProjectExportsGroup,
  Storyboard,
  UpdateCheckResult,
  VideoPreviewInfo,
  WaveformData,
  WorkspaceOverview
} from "./types";

let activeServerToken = "";

export function setMediaServerToken(token: string) {
  activeServerToken = token || "";
}

export function pathBasename(path: string | null | undefined, fallback = ""): string {
  if (!path) return fallback;
  const parts = path.replace(/[\\/]+$/, "").split(/[\\/]/);
  return parts[parts.length - 1] || fallback;
}

export function joinPath(base: string, ...segments: string[]): string {
  const sep = base.includes("\\") && !base.includes("/") ? "\\" : "/";
  const cleanBase = base.replace(/[\\/]+$/, "");
  const cleanSegs = segments.map((s) => s.replace(/^[\\/]+|[\\/]+$/g, "")).filter(Boolean);
  return [cleanBase, ...cleanSegs].join(sep);
}

export interface HardwareEncoderInfo {
  available: boolean;
  codec: string;
  label: string;
  vaapiDevice?: string | null;
}

export interface ExportClipFrames {
  dir: string;
  startSec: number;
  endSec: number;
  fps: number;
  frameCount: number;
}

export interface ExportBgmSpan {
  startSec: number;
  endSec: number;
  startVolume: number;
  endVolume: number;
}

export interface ExportStartRequest {
  outputPath: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  quality: "draft" | "looks" | "delivery";
  useHardwareEncoder?: boolean;
  voPath?: string | null;
  bgmPath?: string | null;
  bgmVolume: number;
  bgmEnvelope?: ExportBgmSpan[];
  sfxCues: Array<{ path: string; startSec: number; volume: number }>;
}

export interface ExportFinishResult {
  outputPath: string;
  sizeBytes: number;
}

export const api = {
  checkDependencies: () => invoke<DependencyStatus>("cmd_check_dependencies"),

  getAppVersion: () => invoke<string>("cmd_get_app_version"),

  checkForUpdates: () => invoke<UpdateCheckResult>("cmd_check_for_updates"),

  openExternalUrl: (url: string) => invoke<void>("cmd_open_external_url", { url }),

  getWorkspaceOverview: (workspacePath?: string) =>
    invoke<WorkspaceOverview>("get_workspace_overview", {
      workspacePath: workspacePath || null
    }),

  loadEpisode: (episodeId: string) =>
    invoke<LoadedEpisode>("cmd_load_episode", { episodeId }),

  saveStoryboard: (episodeId: string, storyboard: Storyboard) =>
    invoke<void>("cmd_save_storyboard", { episodeId, storyboard }),

  saveBrandProfile: (profile: BrandProfile) =>
    invoke<void>("cmd_save_brand_profile", { profile }),

  deleteBrandProfile: (profileId: string) =>
    invoke<void>("cmd_delete_brand_profile", { profileId }),

  listEpisodeExports: (episodeId: string) =>
    invoke<AssetFile[]>("cmd_list_episode_exports", { episodeId }),

  listAllExports: () =>
    invoke<ProjectExportsGroup[]>("cmd_list_all_exports"),

  recordEpisodeExport: (episodeId: string, outputPath: string) =>
    invoke<void>("cmd_record_episode_export", { episodeId, outputPath }),

  deleteExportFile: (episodeId: string, filePath: string) =>
    invoke<void>("cmd_delete_export_file", { episodeId, filePath }),

  openFileInOs: (path: string) =>
    invoke<void>("cmd_open_file_in_os", { path }),

  createEpisode: (
    slug: string,
    format: "9x16" | "16x9",
    profileId: string,
    blank = true,
    fps = 30
  ) =>
    invoke<string>("cmd_create_episode", { slug, format, profileId, blank, fps }),

  deleteEpisode: (episodeId: string) =>
    invoke<void>("cmd_delete_episode", { episodeId }),

  duplicateEpisode: (episodeId: string) =>
    invoke<string>("cmd_duplicate_episode", { episodeId }),

  openFolder: (path: string) =>
    invoke<void>("cmd_open_folder", { path }),

  importMediaFile: (
    episodeId: string,
    sourcePath: string,
    subdir: "01_script-srt" | "02_audio" | "03_ai-visuals",
    customName?: string
  ) =>
    invoke<AssetFile>("cmd_import_media_file", {
      episodeId,
      sourcePath,
      subdir,
      customName: customName || null
    }),

  importWorkspaceAsset: (
    category: "music" | "sfx" | "textures" | "fonts" | "logos",
    sourcePath: string
  ) =>
    invoke<AssetFile>("cmd_import_workspace_asset", {
      category,
      sourcePath
    }),

  listVideosInFolder: (folderPath: string) =>
    invoke<AssetFile[]>("cmd_list_videos_in_folder", { folderPath }),

  saveDroppedFile: (
    episodeId: string,
    subdir: "01_script-srt" | "02_audio" | "03_ai-visuals",
    fileName: string,
    bytes: number[]
  ) =>
    invoke<AssetFile>("cmd_save_dropped_file", {
      episodeId,
      subdir,
      fileName,
      bytes
    }),

  readTextFile: (path: string) => invoke<string>("cmd_read_text_file", { path }),

  probeMedia: (path: string) => invoke<MediaProbe>("cmd_probe_media", { path }),

  extractWaveform: (path: string, peaksCount = 5000) =>
    invoke<WaveformData>("cmd_extract_waveform", { path, peaksCount }),

  masterAudio: (episodeId: string, inputPath: string) =>
    invoke<AssetFile>("cmd_master_audio", { episodeId, inputPath }),

  sliceVideo: (
    episodeId: string,
    inputPath: string,
    startSec: number,
    endSec: number,
    outputName: string
  ) =>
    invoke<AssetFile>("cmd_slice_video", {
      episodeId,
      inputPath,
      startSec,
      endSec,
      outputName
    }),

  prepareVideoPreview: (path: string) =>
    invoke<VideoPreviewInfo>("cmd_prepare_video_preview", { path }),

  detectHardwareEncoder: () =>
    invoke<HardwareEncoderInfo>("cmd_detect_hardware_encoder"),

  prepareExportVideoFrames: (
    path: string,
    startSec: number,
    endSec: number,
    fps: number,
    maxWidth: number
  ) =>
    invoke<ExportClipFrames>("cmd_prepare_export_video_frames", {
      path,
      startSec,
      endSec,
      fps,
      maxWidth
    }),

  startExport: (request: ExportStartRequest) =>
    invoke<string>("cmd_start_export", { request }),

  finishExport: (jobId: string) =>
    invoke<ExportFinishResult>("cmd_finish_export", { jobId }),

  cancelExport: (jobId: string) =>
    invoke<void>("cmd_cancel_export", { jobId }),

  saveSnapshotPng: (episodeId: string, fileName: string, pngBytes: number[]) =>
    invoke<string>("cmd_save_snapshot_png", { episodeId, fileName, pngBytes }),

  sendSystemNotification: (title: string, body: string, isError = false) =>
    invoke<void>("cmd_send_system_notification", { title, body, isError })
};

export function parentFolderName(path: string | undefined | null, fallback = "Custom"): string {
  if (!path) return fallback;
  const cleaned = path.replace(/[\\/]+$/, "");
  const sep = Math.max(cleaned.lastIndexOf("/"), cleaned.lastIndexOf("\\"));
  if (sep <= 0) return fallback;
  const parent = cleaned.slice(0, sep);
  const pSep = Math.max(parent.lastIndexOf("/"), parent.lastIndexOf("\\"));
  return (pSep >= 0 ? parent.slice(pSep + 1) : parent) || fallback;
}

function tokenParam(): string {
  return activeServerToken ? `&token=${encodeURIComponent(activeServerToken)}` : "";
}

export function mediaUrl(serverPort: number, absPath: string): string {
  return `http://127.0.0.1:${serverPort}/file?path=${encodeURIComponent(absPath)}${tokenParam()}`;
}

export function videoFrameUrl(
  serverPort: number,
  absPath: string,
  timeSec: number,
  maxWidth?: number
): string {
  const t = Math.max(0, Math.round(timeSec * 1000) / 1000);
  const wParam = maxWidth ? `&w=${Math.round(maxWidth)}` : "";
  return `http://127.0.0.1:${serverPort}/video-frame?path=${encodeURIComponent(absPath)}&t=${t}${wParam}${tokenParam()}`;
}

export function videoStreamUrl(
  serverPort: number,
  absPath: string,
  startSec: number,
  rate = 1,
  maxWidth = 640,
  fps = 24,
  nonce = 0
): string {
  const s = Math.max(0, Math.round(startSec * 1000) / 1000);
  const r = Math.max(0.25, Math.min(4, Math.round(rate * 100) / 100));
  return `http://127.0.0.1:${serverPort}/video-stream?path=${encodeURIComponent(absPath)}&start=${s}&rate=${r}&w=${Math.round(maxWidth)}&fps=${Math.round(fps)}&n=${nonce}${tokenParam()}`;
}

export async function postExportFrame(
  serverPort: number,
  jobId: string,
  rgbaBuffer: ArrayBuffer
): Promise<void> {
  // Use a CORS simple request (no custom headers, text/plain) so the WebView never
  // wastes an OPTIONS preflight roundtrip per frame. Session token is authenticated via ?token=.
  const res = await fetch(
    `http://127.0.0.1:${serverPort}/export/frame?job=${encodeURIComponent(jobId)}${tokenParam()}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "text/plain"
      },
      body: rgbaBuffer
    }
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Frame pipe failed (${res.status}): ${txt}`);
  }
}

export async function postExportRepeat(
  serverPort: number,
  jobId: string,
  count: number
): Promise<void> {
  if (count <= 0) return;
  const res = await fetch(
    `http://127.0.0.1:${serverPort}/export/repeat?job=${encodeURIComponent(jobId)}&count=${Math.round(count)}${tokenParam()}`,
    {
      method: "POST"
    }
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Frame repeat failed (${res.status}): ${txt}`);
  }
}
