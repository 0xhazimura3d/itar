export interface CachedImage {
  el: HTMLImageElement;
  loaded: boolean;
  error: boolean;
}

export interface CachedVideo {
  el: HTMLVideoElement;
  loaded: boolean;
  error: boolean;
  lastRequestedTime: number;
}

const VIDEO_EXT_RE = /\.(mp4|mov|webm|mkv|m4v)$/i;

export function isVideoFilename(name: string | undefined): boolean {
  return Boolean(name && VIDEO_EXT_RE.test(name));
}

export class MediaCache {
  private images = new Map<string, CachedImage>();
  private videos = new Map<string, CachedVideo>();
  private lastVideoFrame = new Map<string, HTMLImageElement>();
  private onAssetLoaded?: () => void;

  constructor(onAssetLoaded?: () => void) {
    this.onAssetLoaded = onAssetLoaded;
  }

  getImage(url: string): CachedImage | null {
    if (!url) return null;
    const existing = this.images.get(url);
    if (existing) return existing;

    const img = new Image();
    img.crossOrigin = "anonymous";
    const entry: CachedImage = { el: img, loaded: false, error: false };
    this.images.set(url, entry);

    img.onload = () => {
      entry.loaded = true;
      this.onAssetLoaded?.();
    };
    img.onerror = () => {
      entry.error = true;
    };
    img.src = url;
    return entry;
  }

  /**
   * Returns the exact cached JPEG frame for a video clip if already loaded,
   * or falls back to the most recently loaded frame of that clip (zero black flash!)
   * while prefetching upcoming frames for silky playback.
   */
  getVideoCachedFrame(
    mediaKey: string,
    frameUrl: string,
    prefetchUrls: string[] = []
  ): HTMLImageElement | null {
    const entry = this.getImage(frameUrl);
    for (const pu of prefetchUrls) {
      this.getImage(pu);
    }
    if (entry?.loaded && entry.el.naturalWidth > 0) {
      this.lastVideoFrame.set(mediaKey, entry.el);
      return entry.el;
    }
    return this.lastVideoFrame.get(mediaKey) ?? null;
  }

  getVideo(url: string): CachedVideo | null {
    if (!url) return null;
    const existing = this.videos.get(url);
    if (existing) return existing;

    const vid = document.createElement("video");
    vid.crossOrigin = "anonymous";
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = "auto";

    const entry: CachedVideo = {
      el: vid,
      loaded: false,
      error: false,
      lastRequestedTime: -1
    };
    this.videos.set(url, entry);

    vid.onloadeddata = () => {
      entry.loaded = true;
      this.onAssetLoaded?.();
    };
    vid.onseeked = () => {
      this.onAssetLoaded?.();
    };
    vid.onerror = () => {
      entry.error = true;
    };
    vid.src = url;
    vid.load();
    return entry;
  }

  /**
   * Syncs a video element during live playback or scrubbing.
   */
  syncVideoLive(url: string, targetSec: number, isPlaying: boolean, playbackRate = 1): HTMLVideoElement | null {
    const entry = this.getVideo(url);
    if (!entry || entry.error) return null;
    const vid = entry.el;
    if (!entry.loaded || vid.readyState < 2) return null;

    const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 10;
    const wrapped = ((targetSec % dur) + dur) % dur;

    if (isPlaying) {
      if (vid.playbackRate !== playbackRate) vid.playbackRate = playbackRate;
      const drift = Math.abs(vid.currentTime - wrapped);
      if (drift > 0.25) {
        vid.currentTime = wrapped;
      }
      if (vid.paused) {
        vid.play().catch(() => {});
      }
    } else {
      if (!vid.paused) vid.pause();
      if (Math.abs(vid.currentTime - wrapped) > 0.015 && !vid.seeking) {
        vid.currentTime = wrapped;
      }
    }
    return vid;
  }

  /**
   * Deterministic frame-accurate seek for MP4 export.
   */
  async seekVideoExact(url: string, targetSec: number): Promise<HTMLVideoElement | null> {
    const entry = this.getVideo(url);
    if (!entry) return null;
    const vid = entry.el;

    if (!entry.loaded && !entry.error) {
      await new Promise<void>((resolve) => {
        const done = () => {
          vid.removeEventListener("loadeddata", done);
          vid.removeEventListener("error", done);
          resolve();
        };
        vid.addEventListener("loadeddata", done, { once: true });
        vid.addEventListener("error", done, { once: true });
        setTimeout(done, 4000);
      });
    }
    if (entry.error || vid.readyState < 2) return null;
    if (!vid.paused) vid.pause();

    const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 10;
    const wrapped = Math.max(0, Math.min(dur - 0.005, ((targetSec % dur) + dur) % dur));

    if (Math.abs(vid.currentTime - wrapped) < 0.006) {
      return vid;
    }

    await new Promise<void>((resolve) => {
      const done = () => {
        vid.removeEventListener("seeked", done);
        resolve();
      };
      vid.addEventListener("seeked", done, { once: true });
      vid.currentTime = wrapped;
      setTimeout(done, 800);
    });
    return vid;
  }

  async ensureImageLoaded(url: string): Promise<HTMLImageElement | null> {
    const entry = this.getImage(url);
    if (!entry) return null;
    if (entry.loaded) return entry.el;
    if (entry.error) return null;
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      entry.el.addEventListener("load", done, { once: true });
      entry.el.addEventListener("error", done, { once: true });
      setTimeout(done, 3000);
    });
    return entry.loaded ? entry.el : null;
  }

  pauseAllVideos() {
    for (const v of this.videos.values()) {
      if (!v.el.paused) v.el.pause();
    }
  }

  clear() {
    this.pauseAllVideos();
    this.images.clear();
    this.videos.clear();
    this.lastVideoFrame.clear();
  }
}
