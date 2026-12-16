use crate::media_server::ExportPipes;
use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::UNIX_EPOCH;
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DependencyStatus {
    pub ffmpeg_available: bool,
    pub ffprobe_available: bool,
    pub ffmpeg_version: Option<String>,
    pub ffmpeg_path: String,
    pub ffprobe_path: String,
}

pub fn resolve_binary(name: &str) -> PathBuf {
    #[cfg(target_os = "windows")]
    let exe_name = format!("{name}.exe");
    #[cfg(not(target_os = "windows"))]
    let exe_name = name.to_string();

    // 1. Check alongside the running executable (supports bundled binaries)
    if let Ok(curr_exe) = std::env::current_exe() {
        if let Some(dir) = curr_exe.parent() {
            let beside = dir.join(&exe_name);
            if beside.is_file() {
                return beside;
            }
            let bin_sub = dir.join("bin").join(&exe_name);
            if bin_sub.is_file() {
                return bin_sub;
            }
        }
    }

    // 2. Check common system install paths (especially helpful for GUI apps on macOS/Linux)
    #[cfg(not(target_os = "windows"))]
    {
        for dir in ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"] {
            let candidate = Path::new(dir).join(&exe_name);
            if candidate.is_file() {
                return candidate;
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        if let Ok(pf) = std::env::var("ProgramFiles") {
            let candidate = Path::new(&pf).join("ffmpeg").join("bin").join(&exe_name);
            if candidate.is_file() {
                return candidate;
            }
        }
    }

    // 3. Fallback to PATH lookup
    PathBuf::from(exe_name)
}

pub fn new_ffmpeg_command(bin: &str) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(resolve_binary(bin));
    #[cfg(target_os = "windows")]
    {
        // CREATE_NO_WINDOW (0x08000000) prevents flashing console windows on Windows
        cmd.creation_flags(0x08000000);
    }
    cmd
}

pub async fn check_dependencies() -> DependencyStatus {
    let ffmpeg_bin = resolve_binary("ffmpeg");
    let ffprobe_bin = resolve_binary("ffprobe");

    let ffmpeg_out = new_ffmpeg_command("ffmpeg").arg("-version").output().await;
    let (ffmpeg_available, ffmpeg_version) = match ffmpeg_out {
        Ok(o) if o.status.success() => {
            let first_line = String::from_utf8_lossy(&o.stdout)
                .lines()
                .next()
                .map(|s| s.trim().to_string());
            (true, first_line)
        }
        _ => (false, None),
    };

    let ffprobe_available = matches!(
        new_ffmpeg_command("ffprobe").arg("-version").output().await,
        Ok(o) if o.status.success()
    );

    DependencyStatus {
        ffmpeg_available,
        ffprobe_available,
        ffmpeg_version,
        ffmpeg_path: ffmpeg_bin.to_string_lossy().into_owned(),
        ffprobe_path: ffprobe_bin.to_string_lossy().into_owned(),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoPreviewInfo {
    pub dir: String,
    pub fps: f64,
    pub frame_count: u32,
    pub duration: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaProbe {
    pub duration: f64,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub is_video: bool,
    pub has_audio: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaveformData {
    pub duration: f64,
    pub peaks: Vec<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportSfxCue {
    pub path: String,
    pub start_sec: f64,
    pub volume: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportStartRequest {
    pub output_path: String,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub duration_sec: f64,
    pub quality: String, // "draft" | "looks" | "delivery"
    pub vo_path: Option<String>,
    pub bgm_path: Option<String>,
    pub bgm_volume: f64,
    pub sfx_cues: Vec<ExportSfxCue>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportFinishResult {
    pub output_path: String,
    pub size_bytes: u64,
}

pub struct ActiveExport {
    pub child: Child,
    pub output_path: PathBuf,
}

pub struct ExportManager {
    pub jobs: Mutex<HashMap<String, ActiveExport>>,
    pub pipes: Arc<ExportPipes>,
}

impl ExportManager {
    pub fn new(pipes: Arc<ExportPipes>) -> Self {
        Self {
            jobs: Mutex::new(HashMap::new()),
            pipes,
        }
    }

    pub async fn start_job(&self, req: ExportStartRequest) -> Result<String, String> {
        let out_path = PathBuf::from(&req.output_path);
        if let Some(parent) = out_path.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| format!("Failed creating export directory: {e}"))?;
        }

        let job_id = format!("exp_{}", chrono::Utc::now().timestamp_millis());
        let mut cmd = new_ffmpeg_command("ffmpeg");
        cmd.arg("-y");
        cmd.arg("-hide_banner");
        cmd.arg("-loglevel").arg("error");

        // Input 0: raw RGBA video stream piped from Canvas2D
        cmd.arg("-f")
            .arg("rawvideo")
            .arg("-vcodec")
            .arg("rawvideo")
            .arg("-pix_fmt")
            .arg("rgba")
            .arg("-s")
            .arg(format!("{}x{}", req.width, req.height))
            .arg("-r")
            .arg(req.fps.to_string())
            .arg("-i")
            .arg("pipe:0");

        let mut next_idx: usize = 1;
        let mut filter_parts: Vec<String> = Vec::new();
        let mut mix_inputs: Vec<String> = Vec::new();

        // Voiceover input
        if let Some(ref vo) = req.vo_path {
            if !vo.is_empty() && Path::new(vo).exists() {
                cmd.arg("-i").arg(vo);
                filter_parts.push(format!("[{next_idx}:a]aresample=48000,volume=1.0[vo]"));
                mix_inputs.push("[vo]".to_string());
                next_idx += 1;
            }
        }

        // BGM input (looped & trimmed to duration)
        if let Some(ref bgm) = req.bgm_path {
            if !bgm.is_empty() && Path::new(bgm).exists() && req.bgm_volume > 0.001 {
                cmd.arg("-stream_loop").arg("-1").arg("-i").arg(bgm);
                let vol = req.bgm_volume.clamp(0.0, 2.0);
                let fade_start = (req.duration_sec - 1.2).max(0.0);
                filter_parts.push(format!(
                    "[{next_idx}:a]aresample=48000,atrim=0:{:.3},afade=t=out:st={:.3}:d=1.2,volume={:.4}[bgm]",
                    req.duration_sec, fade_start, vol
                ));
                mix_inputs.push("[bgm]".to_string());
                next_idx += 1;
            }
        }

        // SFX cues (cap at 48 cues to keep filtergraph lean)
        for (i, cue) in req.sfx_cues.iter().take(48).enumerate() {
            if cue.path.is_empty() || !Path::new(&cue.path).exists() || cue.volume <= 0.001 {
                continue;
            }
            cmd.arg("-i").arg(&cue.path);
            let delay_ms = (cue.start_sec.max(0.0) * 1000.0).round() as u64;
            let vol = cue.volume.clamp(0.0, 2.0);
            let label = format!("[sfx{i}]");
            filter_parts.push(format!(
                "[{next_idx}:a]aresample=48000,adelay={delay_ms}|{delay_ms}:all=1,volume={vol:.4}{label}"
            ));
            mix_inputs.push(label);
            next_idx += 1;
        }

        let has_audio = !mix_inputs.is_empty();
        if has_audio {
            if mix_inputs.len() == 1 {
                // Rename single input cleanly
                let single = mix_inputs[0].trim_matches(&['[', ']'][..]);
                filter_parts.push(format!(
                    "[{single}]atrim=0:{:.3},alimiter=limit=0.95[aout]",
                    req.duration_sec
                ));
            } else {
                let joined = mix_inputs.join("");
                filter_parts.push(format!(
                    "{joined}amix=inputs={}:duration=longest:normalize=0,atrim=0:{:.3},alimiter=limit=0.95[aout]",
                    mix_inputs.len(),
                    req.duration_sec
                ));
            }
            cmd.arg("-filter_complex").arg(filter_parts.join(";"));
            cmd.arg("-map").arg("0:v");
            cmd.arg("-map").arg("[aout]");
        } else {
            cmd.arg("-map").arg("0:v");
        }

        let (preset, crf) = match req.quality.as_str() {
            "draft" => ("ultrafast", "26"),
            "delivery" => ("medium", "17"),
            _ => ("veryfast", "21"),
        };

        cmd.arg("-c:v")
            .arg("libx264")
            .arg("-preset")
            .arg(preset)
            .arg("-crf")
            .arg(crf)
            .arg("-pix_fmt")
            .arg("yuv420p")
            .arg("-movflags")
            .arg("+faststart");

        if has_audio {
            cmd.arg("-c:a")
                .arg("aac")
                .arg("-b:a")
                .arg("192k")
                .arg("-ar")
                .arg("48000");
        }

        cmd.arg("-t").arg(format!("{:.3}", req.duration_sec));
        cmd.arg(&out_path);

        cmd.stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed spawning ffmpeg: {e}"))?;

        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Failed taking ffmpeg stdin".to_string())?;

        self.pipes.insert(job_id.clone(), stdin).await;
        self.jobs.lock().await.insert(
            job_id.clone(),
            ActiveExport {
                child,
                output_path: out_path,
            },
        );

        Ok(job_id)
    }

    pub async fn finish_job(&self, job_id: &str) -> Result<ExportFinishResult, String> {
        // Close stdin first so FFmpeg sees EOF and finalizes the MP4 moov atom
        let pipe = self.pipes.remove(job_id).await;
        drop(pipe);

        let job = self
            .jobs
            .lock()
            .await
            .remove(job_id)
            .ok_or_else(|| "Export job not found".to_string())?;

        let output = job
            .child
            .wait_with_output()
            .await
            .map_err(|e| format!("Failed waiting for ffmpeg: {e}"))?;

        if !output.status.success() {
            let err_txt = String::from_utf8_lossy(&output.stderr);
            return Err(format!("FFmpeg failed: {err_txt}"));
        }

        let meta = tokio::fs::metadata(&job.output_path)
            .await
            .map_err(|e| format!("Export file missing: {e}"))?;

        Ok(ExportFinishResult {
            output_path: job.output_path.to_string_lossy().into_owned(),
            size_bytes: meta.len(),
        })
    }

    pub async fn cancel_job(&self, job_id: &str) -> Result<(), String> {
        let pipe = self.pipes.remove(job_id).await;
        drop(pipe);
        if let Some(mut job) = self.jobs.lock().await.remove(job_id) {
            let _ = job.child.kill().await;
            let _ = job.child.wait().await;
        }
        Ok(())
    }

    pub async fn cancel_all_jobs(&self) {
        let ids: Vec<String> = self.jobs.lock().await.keys().cloned().collect();
        for id in ids {
            let _ = self.cancel_job(&id).await;
        }
    }
}

pub async fn probe_media(path: &str) -> Result<MediaProbe, String> {
    let out = new_ffmpeg_command("ffprobe")
        .args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            path,
        ])
        .output()
        .await
        .map_err(|e| format!("Failed running ffprobe: {e}"))?;

    if !out.status.success() {
        return Err(format!("ffprobe failed for {path}"));
    }

    let v: serde_json::Value =
        serde_json::from_slice(&out.stdout).map_err(|e| format!("Invalid ffprobe JSON: {e}"))?;

    let mut duration: f64 = v["format"]["duration"]
        .as_str()
        .and_then(|s| s.parse().ok())
        .unwrap_or(0.0);

    let mut width: u32 = 0;
    let mut height: u32 = 0;
    let mut fps: f64 = 30.0;
    let mut is_video = false;
    let mut has_audio = false;

    if let Some(streams) = v["streams"].as_array() {
        for s in streams {
            let codec_type = s["codec_type"].as_str().unwrap_or("");
            if codec_type == "video" {
                let codec_name = s["codec_name"].as_str().unwrap_or("");
                width = s["width"].as_u64().unwrap_or(0) as u32;
                height = s["height"].as_u64().unwrap_or(0) as u32;
                if let Some(r_str) = s["r_frame_rate"].as_str() {
                    if let Some((num, den)) = r_str.split_once('/') {
                        let n: f64 = num.parse().unwrap_or(30.0);
                        let d: f64 = den.parse().unwrap_or(1.0);
                        if d > 0.0 {
                            fps = n / d;
                        }
                    }
                }
                let ext = Path::new(path)
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                let is_img_ext = matches!(
                    ext.as_str(),
                    "jpg" | "jpeg" | "png" | "webp" | "svg" | "bmp"
                );
                let is_img_codec = matches!(codec_name, "mjpeg" | "png" | "webp" | "bmp");
                if !is_img_ext && !is_img_codec {
                    is_video = true;
                }
                if duration <= 0.0 {
                    duration = s["duration"]
                        .as_str()
                        .and_then(|d| d.parse().ok())
                        .unwrap_or(0.0);
                }
            } else if codec_type == "audio" {
                has_audio = true;
                if duration <= 0.0 {
                    duration = s["duration"]
                        .as_str()
                        .and_then(|d| d.parse().ok())
                        .unwrap_or(0.0);
                }
            }
        }
    }

    Ok(MediaProbe {
        duration,
        width,
        height,
        fps,
        is_video,
        has_audio,
    })
}

pub async fn extract_waveform(path: &str, peaks_count: usize) -> Result<WaveformData, String> {
    let probe = probe_media(path).await?;
    let sample_rate: u32 = 8000;
    let out = new_ffmpeg_command("ffmpeg")
        .args([
            "-v",
            "error",
            "-i",
            path,
            "-ac",
            "1",
            "-ar",
            &sample_rate.to_string(),
            "-f",
            "f32le",
            "pipe:1",
        ])
        .output()
        .await
        .map_err(|e| format!("Failed extracting waveform: {e}"))?;

    if !out.status.success() {
        return Err(format!(
            "Waveform extraction failed: {}",
            String::from_utf8_lossy(&out.stderr)
        ));
    }

    let bytes = &out.stdout;
    let total_samples = bytes.len() / 4;
    if total_samples == 0 {
        return Ok(WaveformData {
            duration: probe.duration,
            peaks: vec![0.0; peaks_count.max(1)],
        });
    }

    let target = peaks_count.clamp(100, 12000);
    let mut peaks = Vec::with_capacity(target);
    let samples_per_bin = (total_samples as f64) / (target as f64);

    let mut max_global: f32 = 0.0001;
    for i in 0..target {
        let start = ((i as f64) * samples_per_bin).floor() as usize;
        let end = (((i + 1) as f64) * samples_per_bin)
            .ceil()
            .min(total_samples as f64) as usize;
        let mut peak: f32 = 0.0;
        for s_idx in start..end.max(start + 1).min(total_samples) {
            let offset = s_idx * 4;
            let sample = f32::from_le_bytes([
                bytes[offset],
                bytes[offset + 1],
                bytes[offset + 2],
                bytes[offset + 3],
            ])
            .abs();
            if sample > peak {
                peak = sample;
            }
        }
        if peak > max_global {
            max_global = peak;
        }
        peaks.push(peak);
    }

    // Normalize relative to peak with soft ceiling
    let norm = max_global.max(0.05);
    for p in &mut peaks {
        *p = (*p / norm).clamp(0.0, 1.0);
    }

    let computed_dur = if probe.duration > 0.0 {
        probe.duration
    } else {
        (total_samples as f64) / (sample_rate as f64)
    };

    Ok(WaveformData {
        duration: computed_dur,
        peaks,
    })
}

pub async fn master_audio_lufs(input_path: &str, output_path: &str) -> Result<String, String> {
    let out = new_ffmpeg_command("ffmpeg")
        .args([
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            input_path,
            "-af",
            "highpass=f=75,loudnorm=I=-15:TP=-1.5:LRA=11",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            output_path,
        ])
        .output()
        .await
        .map_err(|e| format!("Failed mastering audio: {e}"))?;

    if !out.status.success() {
        return Err(format!(
            "Audio mastering failed: {}",
            String::from_utf8_lossy(&out.stderr)
        ));
    }

    Ok(output_path.to_string())
}

pub async fn slice_video_clip(
    input_path: &str,
    start_sec: f64,
    end_sec: f64,
    output_path: &str,
) -> Result<String, String> {
    let dur = (end_sec - start_sec).max(0.05);
    let out = new_ffmpeg_command("ffmpeg")
        .args([
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            &format!("{start_sec:.3}"),
            "-i",
            input_path,
            "-t",
            &format!("{dur:.3}"),
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            output_path,
        ])
        .output()
        .await
        .map_err(|e| format!("Failed slicing video: {e}"))?;

    if !out.status.success() {
        return Err(format!(
            "Video slice failed: {}",
            String::from_utf8_lossy(&out.stderr)
        ));
    }

    Ok(output_path.to_string())
}

/// Decodes a video clip once into a lightweight cached JPEG filmstrip inside
/// `<workspace>/.itar-cache/frames/<hash>/` so preview scrubbing & playback
/// run at 60fps directly on Canvas2D via standard JPEG images (100% immune
/// to Linux WebKitGTK / GStreamer / VA-API video bugs).
pub async fn prepare_video_preview(
    workspace_root: &Path,
    video_path: &str,
) -> Result<VideoPreviewInfo, String> {
    let src = PathBuf::from(video_path);
    let canonical = std::fs::canonicalize(&src).unwrap_or(src);
    let meta = tokio::fs::metadata(&canonical)
        .await
        .map_err(|e| format!("Video file missing: {e}"))?;
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let mut hasher = DefaultHasher::new();
    canonical.to_string_lossy().hash(&mut hasher);
    meta.len().hash(&mut hasher);
    mtime.hash(&mut hasher);
    let key = format!("{:016x}", hasher.finish());

    let cache_dir = workspace_root.join(".itar-cache").join("frames").join(&key);
    let meta_file = cache_dir.join("meta.json");

    // Fast path: already cached on disk
    if meta_file.exists() {
        if let Ok(txt) = tokio::fs::read_to_string(&meta_file).await {
            if let Ok(info) = serde_json::from_str::<VideoPreviewInfo>(&txt) {
                if info.frame_count > 0 && cache_dir.join("f_00001.jpg").exists() {
                    return Ok(info);
                }
            }
        }
    }

    tokio::fs::create_dir_all(&cache_dir)
        .await
        .map_err(|e| format!("Failed creating preview cache dir: {e}"))?;

    let probe = probe_media(&canonical.to_string_lossy()).await.unwrap_or(MediaProbe {
        duration: 5.0,
        width: 720,
        height: 1280,
        fps: 30.0,
        is_video: true,
        has_audio: false,
    });
    let dur = if probe.duration > 0.05 {
        probe.duration
    } else {
        5.0
    };

    // Choose smart preview FPS so short clips are silky smooth and long clips stay fast & small
    let (fps, max_w): (f64, u32) = if dur <= 20.0 {
        (15.0, 540)
    } else if dur <= 60.0 {
        (10.0, 480)
    } else if dur <= 240.0 {
        (4.0, 420)
    } else {
        ((600.0 / dur).max(1.0), 360)
    };

    let out_pattern = cache_dir.join("f_%05d.jpg");
    let vf = format!("fps={fps:.3},scale='min({max_w},iw)':-2");
    let out = new_ffmpeg_command("ffmpeg")
        .args(["-y", "-v", "error", "-i"])
        .arg(&canonical)
        .args(["-an", "-vf", &vf, "-q:v", "5"])
        .arg(&out_pattern)
        .output()
        .await
        .map_err(|e| format!("Failed running ffmpeg preview cache: {e}"))?;

    if !out.status.success() {
        return Err(format!(
            "Preview frame extraction failed: {}",
            String::from_utf8_lossy(&out.stderr)
        ));
    }

    let mut frame_count: u32 = 0;
    if let Ok(mut rd) = tokio::fs::read_dir(&cache_dir).await {
        while let Ok(Some(entry)) = rd.next_entry().await {
            if let Some(name) = entry.file_name().to_str() {
                if name.starts_with("f_") && name.ends_with(".jpg") {
                    frame_count += 1;
                }
            }
        }
    }

    if frame_count == 0 {
        return Err("FFmpeg produced 0 preview frames".to_string());
    }

    let info = VideoPreviewInfo {
        dir: cache_dir.to_string_lossy().into_owned(),
        fps,
        frame_count,
        duration: dur,
    };

    if let Ok(pretty) = serde_json::to_string(&info) {
        let _ = tokio::fs::write(&meta_file, pretty).await;
    }

    // Keep preview frame cache bounded so disk usage doesn't grow forever
    prune_preview_cache(&workspace_root.join(".itar-cache").join("frames"), 64, &key).await;

    Ok(info)
}

async fn prune_preview_cache(frames_root: &Path, max_entries: usize, keep_key: &str) {
    let Ok(mut rd) = tokio::fs::read_dir(frames_root).await else {
        return;
    };
    let mut entries: Vec<(PathBuf, u64)> = Vec::new();
    while let Ok(Some(entry)) = rd.next_entry().await {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        if path.file_name().and_then(|n| n.to_str()) == Some(keep_key) {
            continue;
        }
        let mtime = entry
            .metadata()
            .await
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        entries.push((path, mtime));
    }
    if entries.len() < max_entries {
        return;
    }
    entries.sort_by_key(|(_, mtime)| *mtime);
    let remove_count = entries.len().saturating_sub(max_entries.saturating_sub(1));
    for (dir_path, _) in entries.into_iter().take(remove_count) {
        let _ = tokio::fs::remove_dir_all(dir_path).await;
    }
}
