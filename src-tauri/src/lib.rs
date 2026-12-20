mod ffmpeg;
mod media_server;
mod updater;
mod workspace;

use ffmpeg::{
    check_dependencies, extract_waveform, master_audio_lufs, prepare_video_preview, probe_media,
    slice_video_clip, DependencyStatus, ExportFinishResult, ExportManager, ExportStartRequest,
    MediaProbe, VideoPreviewInfo, WaveformData,
};
use media_server::{generate_session_token, start_media_server, ExportPipes, MediaServerState};
use serde_json::Value;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{Manager, State};
use tokio::sync::RwLock;
use updater::{check_for_updates, current_app_version, open_https_url, UpdateCheckResult};
use workspace::{
    create_episode, default_workspace_path, delete_brand_profile, delete_episode,
    delete_export_file, duplicate_episode, import_file_into_episode, import_workspace_asset,
    list_all_exports, list_episode_exports, load_episode, save_brand_profile, save_dropped_bytes,
    save_storyboard, scan_workspace, AssetFile, LoadedEpisode, ProjectExportsGroup,
    WorkspaceOverview,
};

struct AppState {
    workspace_root: RwLock<PathBuf>,
    resource_dir: RwLock<Option<PathBuf>>,
    server_port: u16,
    server_token: String,
    media_server_state: Arc<MediaServerState>,
    export_manager: Arc<ExportManager>,
    exported_dirs: RwLock<Vec<PathBuf>>,
}

#[tauri::command]
async fn cmd_check_dependencies() -> Result<DependencyStatus, String> {
    Ok(check_dependencies().await)
}

#[tauri::command]
fn cmd_get_app_version() -> String {
    current_app_version().to_string()
}

#[tauri::command]
async fn cmd_check_for_updates() -> Result<UpdateCheckResult, String> {
    Ok(check_for_updates().await)
}

#[tauri::command]
fn cmd_open_external_url(url: String) -> Result<(), String> {
    open_https_url(&url)
}

#[tauri::command]
async fn get_workspace_overview(
    state: State<'_, AppState>,
    workspace_path: Option<String>,
) -> Result<WorkspaceOverview, String> {
    let res_dir = state.resource_dir.read().await.clone();
    if let Some(p) = workspace_path.filter(|s| !s.trim().is_empty()) {
        let pb = PathBuf::from(p);
        let overview = scan_workspace(&pb, state.server_port, &state.server_token, res_dir.as_deref())?;
        *state.workspace_root.write().await = pb.clone();
        state.media_server_state.set_root(pb).await;
        return Ok(overview);
    }

    let current = state.workspace_root.read().await.clone();
    match scan_workspace(&current, state.server_port, &state.server_token, res_dir.as_deref()) {
        Ok(overview) => {
            state.media_server_state.set_root(current).await;
            Ok(overview)
        }
        Err(primary_err) => {
            let fallback = default_workspace_path();
            if fallback != current {
                if let Ok(overview) =
                    scan_workspace(&fallback, state.server_port, &state.server_token, res_dir.as_deref())
                {
                    *state.workspace_root.write().await = fallback.clone();
                    state.media_server_state.set_root(fallback).await;
                    return Ok(overview);
                }
            }
            Err(primary_err)
        }
    }
}

#[tauri::command]
async fn cmd_load_episode(
    state: State<'_, AppState>,
    episode_id: String,
) -> Result<LoadedEpisode, String> {
    let root = state.workspace_root.read().await.clone();
    load_episode(&root, &episode_id)
}

#[tauri::command]
async fn cmd_save_storyboard(
    state: State<'_, AppState>,
    episode_id: String,
    storyboard: Value,
) -> Result<(), String> {
    let root = state.workspace_root.read().await.clone();
    save_storyboard(&root, &episode_id, &storyboard)
}

#[tauri::command]
async fn cmd_save_brand_profile(
    state: State<'_, AppState>,
    profile: Value,
) -> Result<(), String> {
    let root = state.workspace_root.read().await.clone();
    save_brand_profile(&root, &profile)
}

#[tauri::command]
async fn cmd_delete_brand_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<(), String> {
    let root = state.workspace_root.read().await.clone();
    delete_brand_profile(&root, &profile_id)
}

#[tauri::command]
async fn cmd_list_episode_exports(
    state: State<'_, AppState>,
    episode_id: String,
) -> Result<Vec<AssetFile>, String> {
    let root = state.workspace_root.read().await.clone();
    list_episode_exports(&root, &episode_id)
}

#[tauri::command]
async fn cmd_list_all_exports(
    state: State<'_, AppState>,
) -> Result<Vec<ProjectExportsGroup>, String> {
    let root = state.workspace_root.read().await.clone();
    list_all_exports(&root)
}

#[tauri::command]
async fn cmd_delete_export_file(
    state: State<'_, AppState>,
    episode_id: String,
    file_path: String,
) -> Result<(), String> {
    let root = state.workspace_root.read().await.clone();
    delete_export_file(&root, &episode_id, &file_path)
}

#[tauri::command]
async fn cmd_open_file_in_os(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.is_file() {
        return Err("File does not exist".to_string());
    }
    let in_workspace = state.media_server_state.is_path_allowed(&target).await;
    let in_exported = {
        let canon_target = std::fs::canonicalize(&target).unwrap_or_else(|_| target.clone());
        let dirs = state.exported_dirs.read().await;
        dirs.iter().any(|d| {
            let canon_d = std::fs::canonicalize(d).unwrap_or_else(|_| d.clone());
            canon_target.starts_with(&canon_d)
        })
    };
    if !in_workspace && !in_exported {
        return Err("Refusing to open file outside workspace or export destinations".to_string());
    }

    #[cfg(target_os = "windows")]
    let mut cmd = {
        let mut c = std::process::Command::new("cmd");
        c.args(["/C", "start", ""]);
        c.arg(&target);
        c
    };
    #[cfg(target_os = "macos")]
    let mut cmd = {
        let mut c = std::process::Command::new("open");
        c.arg(&target);
        c
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut cmd = {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(&target);
        c
    };

    cmd.spawn()
        .map_err(|e| format!("Failed opening file: {e}"))?;
    Ok(())
}

#[tauri::command]
async fn cmd_create_episode(
    state: State<'_, AppState>,
    slug: String,
    format: String,
    profile_id: String,
    blank: Option<bool>,
    fps: Option<u32>,
) -> Result<String, String> {
    let root = state.workspace_root.read().await.clone();
    create_episode(
        &root,
        &slug,
        &format,
        &profile_id,
        blank.unwrap_or(false),
        fps.unwrap_or(30),
    )
}

#[tauri::command]
async fn cmd_delete_episode(
    state: State<'_, AppState>,
    episode_id: String,
) -> Result<(), String> {
    let root = state.workspace_root.read().await.clone();
    delete_episode(&root, &episode_id)
}

#[tauri::command]
async fn cmd_duplicate_episode(
    state: State<'_, AppState>,
    episode_id: String,
) -> Result<String, String> {
    let root = state.workspace_root.read().await.clone();
    duplicate_episode(&root, &episode_id)
}

#[tauri::command]
async fn cmd_open_folder(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let requested = PathBuf::from(&path);
    let target = if requested.is_file() {
        requested
            .parent()
            .map(|p| p.to_path_buf())
            .unwrap_or(requested)
    } else {
        requested
    };
    if !target.exists() {
        return Err("Folder does not exist".to_string());
    }
    let in_workspace = state.media_server_state.is_path_allowed(&target).await;
    let in_exported = {
        let canon_target = std::fs::canonicalize(&target).unwrap_or_else(|_| target.clone());
        let dirs = state.exported_dirs.read().await;
        dirs.iter().any(|d| {
            let canon_d = std::fs::canonicalize(d).unwrap_or_else(|_| d.clone());
            canon_target.starts_with(&canon_d)
        })
    };
    if !in_workspace && !in_exported {
        return Err("Refusing to open path outside workspace or export destinations".to_string());
    }

    #[cfg(target_os = "windows")]
    let mut cmd = {
        let mut c = std::process::Command::new("explorer");
        c.arg(&target);
        c
    };
    #[cfg(target_os = "macos")]
    let mut cmd = {
        let mut c = std::process::Command::new("open");
        c.arg(&target);
        c
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut cmd = {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(&target);
        c
    };

    cmd.spawn()
        .map_err(|e| format!("Failed opening folder: {e}"))?;
    Ok(())
}

#[tauri::command]
async fn cmd_import_media_file(
    state: State<'_, AppState>,
    episode_id: String,
    source_path: String,
    subdir: String,
    custom_name: Option<String>,
) -> Result<AssetFile, String> {
    let root = state.workspace_root.read().await.clone();
    import_file_into_episode(&root, &episode_id, &source_path, &subdir, custom_name)
}

#[tauri::command]
async fn cmd_import_workspace_asset(
    state: State<'_, AppState>,
    category: String,
    source_path: String,
) -> Result<AssetFile, String> {
    let root = state.workspace_root.read().await.clone();
    import_workspace_asset(&root, &category, &source_path)
}

#[tauri::command]
async fn cmd_save_dropped_file(
    state: State<'_, AppState>,
    episode_id: String,
    subdir: String,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<AssetFile, String> {
    let root = state.workspace_root.read().await.clone();
    save_dropped_bytes(&root, &episode_id, &subdir, &file_name, &bytes)
}

#[tauri::command]
async fn cmd_read_text_file(path: String) -> Result<String, String> {
    tokio::fs::read_to_string(&path)
        .await
        .map_err(|e| format!("Failed reading file: {e}"))
}

#[tauri::command]
async fn cmd_probe_media(path: String) -> Result<MediaProbe, String> {
    probe_media(&path).await
}

#[tauri::command]
async fn cmd_extract_waveform(
    path: String,
    peaks_count: Option<usize>,
) -> Result<WaveformData, String> {
    extract_waveform(&path, peaks_count.unwrap_or(4000)).await
}

#[tauri::command]
async fn cmd_master_audio(
    state: State<'_, AppState>,
    episode_id: String,
    input_path: String,
) -> Result<AssetFile, String> {
    let root = state.workspace_root.read().await.clone();
    let out_dir = root.join("projects").join(&episode_id).join("02_audio");
    tokio::fs::create_dir_all(&out_dir)
        .await
        .map_err(|e| format!("Failed creating audio dir: {e}"))?;
    let out_path = out_dir.join("vo_mastered.m4a");
    master_audio_lufs(&input_path, &out_path.to_string_lossy()).await?;
    let meta = tokio::fs::metadata(&out_path)
        .await
        .map_err(|e| format!("Mastered audio missing: {e}"))?;
    let modified_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Ok(AssetFile {
        name: "vo_mastered.m4a".to_string(),
        path: out_path.to_string_lossy().into_owned(),
        kind: "audio".to_string(),
        size_bytes: meta.len(),
        modified_ms,
    })
}

#[tauri::command]
async fn cmd_slice_video(
    state: State<'_, AppState>,
    episode_id: String,
    input_path: String,
    start_sec: f64,
    end_sec: f64,
    output_name: String,
) -> Result<AssetFile, String> {
    let root = state.workspace_root.read().await.clone();
    let out_dir = root.join("projects").join(&episode_id).join("03_ai-visuals");
    let out_path = out_dir.join(&output_name);
    slice_video_clip(&input_path, start_sec, end_sec, &out_path.to_string_lossy()).await?;
    let meta = tokio::fs::metadata(&out_path)
        .await
        .map_err(|e| format!("Sliced video missing: {e}"))?;
    let modified_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Ok(AssetFile {
        name: output_name,
        path: out_path.to_string_lossy().into_owned(),
        kind: "video".to_string(),
        size_bytes: meta.len(),
        modified_ms,
    })
}

#[tauri::command]
async fn cmd_prepare_video_preview(
    state: State<'_, AppState>,
    path: String,
) -> Result<VideoPreviewInfo, String> {
    let root = state.workspace_root.read().await.clone();
    prepare_video_preview(&root, &path).await
}

#[tauri::command]
async fn cmd_start_export(
    state: State<'_, AppState>,
    request: ExportStartRequest,
) -> Result<String, String> {
    if let Some(parent) = PathBuf::from(&request.output_path).parent() {
        let mut dirs = state.exported_dirs.write().await;
        let p = parent.to_path_buf();
        if !dirs.contains(&p) {
            dirs.push(p);
        }
    }
    state.export_manager.start_job(request).await
}

#[tauri::command]
async fn cmd_finish_export(
    state: State<'_, AppState>,
    job_id: String,
) -> Result<ExportFinishResult, String> {
    state.export_manager.finish_job(&job_id).await
}

#[tauri::command]
async fn cmd_cancel_export(
    state: State<'_, AppState>,
    job_id: String,
) -> Result<(), String> {
    state.export_manager.cancel_job(&job_id).await
}

#[tauri::command]
async fn cmd_save_snapshot_png(
    state: State<'_, AppState>,
    episode_id: String,
    file_name: String,
    png_bytes: Vec<u8>,
) -> Result<String, String> {
    let root = state.workspace_root.read().await.clone();
    let out_dir = root.join("projects").join(&episode_id).join("07_exports");
    tokio::fs::create_dir_all(&out_dir)
        .await
        .map_err(|e| format!("Failed creating export dir: {e}"))?;
    let out_path = out_dir.join(file_name);
    tokio::fs::write(&out_path, png_bytes)
        .await
        .map_err(|e| format!("Failed writing snapshot: {e}"))?;
    Ok(out_path.to_string_lossy().into_owned())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_root = default_workspace_path();
    let server_token = generate_session_token();
    let export_pipes = Arc::new(ExportPipes::new());
    let media_server_state = Arc::new(MediaServerState::new(
        initial_root.clone(),
        Arc::clone(&export_pipes),
        server_token.clone(),
    ));
    let export_manager = Arc::new(ExportManager::new(Arc::clone(&export_pipes)));

    let rt = tokio::runtime::Runtime::new().expect("Failed creating tokio runtime");
    let server_port = rt
        .block_on(start_media_server(Arc::clone(&media_server_state)))
        .expect("Failed starting local media server");

    // Keep background runtime alive for the local media server
    std::mem::forget(rt);

    let app_state = AppState {
        workspace_root: RwLock::new(initial_root),
        resource_dir: RwLock::new(None),
        server_port,
        server_token,
        media_server_state,
        export_manager,
        exported_dirs: RwLock::new(Vec::new()),
    };

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init());

    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .manage(app_state)
        .setup(|app| {
            if let Ok(res_dir) = app.path().resource_dir() {
                let state = app.state::<AppState>();
                let mut guard = state.resource_dir.blocking_write();
                *guard = Some(res_dir);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                let state = window.state::<AppState>();
                let em = Arc::clone(&state.export_manager);
                tauri::async_runtime::spawn(async move {
                    em.cancel_all_jobs().await;
                });
            }
        })
        .invoke_handler(tauri::generate_handler![
            cmd_check_dependencies,
            cmd_get_app_version,
            cmd_check_for_updates,
            cmd_open_external_url,
            get_workspace_overview,
            cmd_load_episode,
            cmd_save_storyboard,
            cmd_save_brand_profile,
            cmd_delete_brand_profile,
            cmd_list_episode_exports,
            cmd_list_all_exports,
            cmd_delete_export_file,
            cmd_open_file_in_os,
            cmd_create_episode,
            cmd_delete_episode,
            cmd_duplicate_episode,
            cmd_open_folder,
            cmd_import_media_file,
            cmd_import_workspace_asset,
            cmd_save_dropped_file,
            cmd_read_text_file,
            cmd_probe_media,
            cmd_extract_waveform,
            cmd_master_audio,
            cmd_slice_video,
            cmd_prepare_video_preview,
            cmd_start_export,
            cmd_finish_export,
            cmd_cancel_export,
            cmd_save_snapshot_png,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
