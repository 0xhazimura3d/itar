use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EpisodeSummary {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub format: String,
    pub profile_id: String,
    pub duration: f64,
    pub scene_count: usize,
    pub filled_scene_count: usize,
    pub visual_count: usize,
    pub export_count: usize,
    pub has_audio: bool,
    pub has_srt: bool,
    pub created_at: String,
    pub modified_ms: u64,
    pub thumbnail_path: Option<String>,
    pub thumbnail_is_video: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetFile {
    pub name: String,
    pub path: String,
    pub kind: String, // "image" | "video" | "audio" | "font" | "srt"
    pub size_bytes: u64,
    pub modified_ms: u64,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub is_external: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceOverview {
    pub workspace_path: String,
    pub server_port: u16,
    pub server_token: String,
    pub episodes: Vec<EpisodeSummary>,
    pub profiles: Vec<Value>,
    pub fonts: Vec<AssetFile>,
    pub music: Vec<AssetFile>,
    pub sfx: Vec<AssetFile>,
    pub textures: Vec<AssetFile>,
    pub logos: Vec<AssetFile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectExportsGroup {
    pub episode_id: String,
    pub slug: String,
    pub title: String,
    pub format: String,
    pub profile_id: String,
    pub exports: Vec<AssetFile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedEpisode {
    pub episode_id: String,
    pub episode_dir: String,
    pub storyboard: Value,
    pub audio_files: Vec<AssetFile>,
    pub srt_files: Vec<AssetFile>,
    pub visual_files: Vec<AssetFile>,
    pub export_files: Vec<AssetFile>,
    pub active_audio_path: Option<String>,
    pub active_srt_text: Option<String>,
    pub active_srt_name: Option<String>,
}

pub fn default_workspace_path() -> PathBuf {
    let app_data_candidate = dirs::data_local_dir().map(|d| d.join("Itar"));

    // 1. If the app-data workspace already exists, prefer it
    if let Some(ref p) = app_data_candidate {
        if p.exists() {
            return p.clone();
        }
    }

    // 2. Preserve backward compatibility for existing installs in localized Videos or ~/Videos
    let mut video_roots: Vec<PathBuf> = Vec::new();
    if let Some(v) = dirs::video_dir() {
        video_roots.push(v);
    }
    if let Some(home) = dirs::home_dir() {
        let fallback_videos = home.join("Videos");
        if !video_roots.contains(&fallback_videos) {
            video_roots.push(fallback_videos);
        }
    }
    for vroot in &video_roots {
        for existing in ["Itar", "vidstudio", "ai-videos"] {
            let candidate = vroot.join(existing);
            if candidate.exists() {
                return candidate;
            }
        }
    }

    // 3. Fresh installs: store in OS local app-data so deleting/cleaning Videos never wipes projects
    if let Some(p) = app_data_candidate {
        return p;
    }
    if let Some(v) = video_roots.into_iter().next() {
        return v.join("Itar");
    }
    if let Some(home) = dirs::home_dir() {
        return home.join(".itar");
    }
    PathBuf::from(".")
}

fn seed_default_profiles_if_empty(root: &Path) {
    let profiles_dir = root.join("_brand/profiles");
    let has_any = fs::read_dir(&profiles_dir)
        .ok()
        .map(|entries| {
            entries
                .flatten()
                .any(|e| e.path().extension().and_then(|s| s.to_str()) == Some("json"))
        })
        .unwrap_or(false);
    if has_any {
        return;
    }

    let starters: [(&str, Value); 3] = [
        (
            "cinematic-short.json",
            serde_json::json!({
                "id": "cinematic-short",
                "name": "Cinematic Video",
                "handle": "@itar",
                "description": "Full-bleed footage with subtle dark scrim and centered bold captions",
                "layout": "cinematic-video",
                "color": {
                    "carbon": "#0C0C0B",
                    "carbonElevated": "#181715",
                    "carbonSubtle": "#262421",
                    "paper": "#FAF4E8",
                    "paperWarm": "#EFE5D5",
                    "paperCard": "#FCF8F0",
                    "inkOnDark": "#FAF4E8",
                    "inkOnDarkSecondary": "#D8CFC0",
                    "inkOnDarkMuted": "#9C9284",
                    "inkOnLight": "#141413",
                    "inkOnLightSecondary": "#4A4843",
                    "inkOnLightMuted": "#76726A",
                    "accentPrimary": "#F5C518",
                    "accentSecondary": "#C4222B",
                    "borderOnDark": "rgba(250, 244, 232, 0.22)",
                    "borderOnLight": "rgba(20, 20, 19, 0.18)"
                },
                "typography": {
                    "displayAr": "Amiri",
                    "bodyUi": "IBM Plex Sans Arabic",
                    "monoTech": "JetBrains Mono",
                    "fallbackDisplayAr": "Georgia",
                    "fallbackBodyUi": "Inter",
                    "fonts": []
                },
                "background": {
                    "defaultSurface": "carbon",
                    "vignette": true
                },
                "cinematic": {
                    "showTopLogo": false,
                    "topLogoWidthPct9x16": 23,
                    "topLogoWidthPct16x9": 12,
                    "scrimDimOpacity": 0.35,
                    "outroDurationSec": 3.5,
                    "outroDimOpacity": 0.55,
                    "outroBlurPx": 4,
                    "targetSceneSec": 3.5,
                    "autoAppendOutro": false,
                    "outroTransparentBg": true
                },
                "captions": {
                    "style": "cinematic-center",
                    "fontSize9x16": 84,
                    "fontSize16x9": 48,
                    "pillBg": "rgba(20, 20, 19, 0.88)",
                    "pillText": "#FAF4E8",
                    "highlightBg": "#F5C518",
                    "highlightText": "#F5C518",
                    "strokeColor": "#0C0C0B",
                    "maxWordsPerBeat": 5,
                    "zone9x16": { "top": 620, "left": 80, "width": 920, "height": 680 }
                },
                "safeZones": {
                    "9x16": { "width": 1080, "height": 1920, "fps": 30, "top": 280, "bottom": 520, "left": 80, "right": 80 },
                    "16x9": { "width": 1920, "height": 1080, "fps": 30, "top": 64, "bottom": 120, "left": 96, "right": 96 }
                }
            }),
        ),
        (
            "evidence-board.json",
            serde_json::json!({
                "id": "evidence-board",
                "name": "Evidence Board",
                "handle": "@itar",
                "description": "Documentary desk aesthetic with Polaroids, paper highlights, and progress bar",
                "layout": "evidence-board",
                "color": {
                    "carbon": "#121110",
                    "carbonElevated": "#1E1C1A",
                    "carbonSubtle": "#2D2926",
                    "paper": "#F6EFE2",
                    "paperWarm": "#EAE0CE",
                    "paperCard": "#FBF7EE",
                    "inkOnDark": "#F6EFE2",
                    "inkOnDarkSecondary": "#CFC6B8",
                    "inkOnDarkMuted": "#978F82",
                    "inkOnLight": "#171513",
                    "inkOnLightSecondary": "#49443E",
                    "inkOnLightMuted": "#777067",
                    "accentPrimary": "#E5A93C",
                    "accentSecondary": "#B83227",
                    "borderOnDark": "rgba(246, 239, 226, 0.22)",
                    "borderOnLight": "rgba(23, 21, 19, 0.18)"
                },
                "typography": {
                    "displayAr": "Amiri",
                    "bodyUi": "IBM Plex Sans Arabic",
                    "monoTech": "JetBrains Mono",
                    "fallbackDisplayAr": "Georgia",
                    "fallbackBodyUi": "Inter",
                    "fonts": []
                },
                "background": {
                    "defaultSurface": "carbon",
                    "ribbedBoard": true,
                    "vignette": true
                },
                "board": {
                    "enabled": true,
                    "showLogo": false,
                    "showProgressBar": true,
                    "stackDepth": 3
                },
                "captions": {
                    "style": "torn-paper",
                    "fontSize9x16": 62,
                    "fontSize16x9": 44,
                    "pillBg": "#FBF7EE",
                    "pillText": "#171513",
                    "highlightBg": "#E5A93C",
                    "highlightText": "#171513",
                    "strokeColor": "#121110",
                    "maxWordsPerBeat": 5
                },
                "safeZones": {
                    "9x16": { "width": 1080, "height": 1920, "fps": 30, "top": 280, "bottom": 520, "left": 80, "right": 80 },
                    "16x9": { "width": 1920, "height": 1080, "fps": 30, "top": 64, "bottom": 120, "left": 96, "right": 96 }
                }
            }),
        ),
        (
            "editorial-cards.json",
            serde_json::json!({
                "id": "editorial-cards",
                "name": "Editorial Explainer",
                "handle": "@itar",
                "description": "Clean high-contrast typography cards with editorial pill captions",
                "layout": "editorial",
                "color": {
                    "carbon": "#0B0D12",
                    "carbonElevated": "#151923",
                    "carbonSubtle": "#232938",
                    "paper": "#F8FAFC",
                    "paperWarm": "#E2E8F0",
                    "paperCard": "#FFFFFF",
                    "inkOnDark": "#F8FAFC",
                    "inkOnDarkSecondary": "#CBD5E1",
                    "inkOnDarkMuted": "#94A3B8",
                    "inkOnLight": "#0F172A",
                    "inkOnLightSecondary": "#334155",
                    "inkOnLightMuted": "#64748B",
                    "accentPrimary": "#38BDF8",
                    "accentSecondary": "#F59E0B",
                    "borderOnDark": "rgba(248, 250, 252, 0.16)",
                    "borderOnLight": "rgba(15, 23, 42, 0.14)"
                },
                "typography": {
                    "displayAr": "IBM Plex Sans Arabic",
                    "bodyUi": "IBM Plex Sans Arabic",
                    "monoTech": "JetBrains Mono",
                    "fallbackDisplayAr": "Inter",
                    "fallbackBodyUi": "Inter",
                    "fonts": []
                },
                "background": {
                    "defaultSurface": "carbon",
                    "halftoneGrid": true,
                    "vignette": true
                },
                "captions": {
                    "style": "editorial-pill",
                    "fontSize9x16": 64,
                    "fontSize16x9": 44,
                    "pillBg": "rgba(15, 23, 42, 0.90)",
                    "pillText": "#F8FAFC",
                    "highlightBg": "#38BDF8",
                    "highlightText": "#0F172A",
                    "strokeColor": "#0B0D12",
                    "maxWordsPerBeat": 5
                },
                "safeZones": {
                    "9x16": { "width": 1080, "height": 1920, "fps": 30, "top": 280, "bottom": 520, "left": 80, "right": 80 },
                    "16x9": { "width": 1920, "height": 1080, "fps": 30, "top": 64, "bottom": 120, "left": 96, "right": 96 }
                }
            }),
        ),
    ];

    for (filename, value) in starters {
        let dest = profiles_dir.join(filename);
        if let Ok(pretty) = serde_json::to_string_pretty(&value) {
            let _ = fs::write(dest, pretty);
        }
    }
}

pub fn ensure_workspace_dirs(root: &Path) -> Result<(), String> {
    for sub in [
        "projects",
        "_brand/profiles",
        "_brand/fonts",
        "_brand/logos",
        "_assets/music",
        "_assets/sfx",
        "_assets/textures",
    ] {
        fs::create_dir_all(root.join(sub))
            .map_err(|e| format!("Failed creating {sub}: {e}"))?;
    }
    seed_default_profiles_if_empty(root);
    Ok(())
}

fn resolve_bundled_resources_dir(app_resource_dir: Option<&Path>) -> Option<PathBuf> {
    if let Some(dir) = app_resource_dir {
        let nested = dir.join("resources");
        if nested.join("fonts").is_dir()
            || nested.join("music").is_dir()
            || nested.join("sfx").is_dir()
            || nested.join("textures").is_dir()
            || nested.join("profiles").is_dir()
        {
            return Some(nested);
        }
        if dir.join("fonts").is_dir()
            || dir.join("music").is_dir()
            || dir.join("sfx").is_dir()
            || dir.join("textures").is_dir()
            || dir.join("profiles").is_dir()
        {
            return Some(dir.to_path_buf());
        }
    }
    let dev_candidate = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources");
    if dev_candidate.is_dir() {
        return Some(dev_candidate);
    }
    None
}

pub fn seed_bundled_assets(root: &Path, app_resource_dir: Option<&Path>) {
    let Some(res_dir) = resolve_bundled_resources_dir(app_resource_dir) else {
        return;
    };
    let manifest_path = root.join(".itar-seeded.json");
    let mut seeded: HashSet<String> = fs::read_to_string(&manifest_path)
        .ok()
        .and_then(|txt| serde_json::from_str::<HashSet<String>>(&txt).ok())
        .unwrap_or_default();

    let mut changed = false;
    let mappings: [(&str, &str, Option<&str>); 5] = [
        ("fonts", "_brand/fonts", Some("font")),
        ("music", "_assets/music", Some("audio")),
        ("sfx", "_assets/sfx", Some("audio")),
        ("textures", "_assets/textures", Some("image")),
        ("profiles", "_brand/profiles", None),
    ];

    for (src_sub, dst_sub, expected_kind) in mappings {
        let src_dir = res_dir.join(src_sub);
        let Ok(entries) = fs::read_dir(&src_dir) else {
            continue;
        };
        let dst_dir = root.join(dst_sub);
        let _ = fs::create_dir_all(&dst_dir);

        for entry in entries.flatten() {
            let src_path = entry.path();
            if !src_path.is_file() {
                continue;
            }
            let Some(fname) = src_path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if fname.starts_with('.') {
                continue;
            }
            if let Some(kind) = expected_kind {
                if classify_file(&src_path) != Some(kind) {
                    continue;
                }
            } else if !fname.to_ascii_lowercase().ends_with(".json") {
                continue;
            }
            let key = format!("{src_sub}/{fname}");
            if seeded.contains(&key) {
                continue;
            }
            let dst_path = dst_dir.join(fname);
            if !dst_path.exists() {
                if fs::copy(&src_path, &dst_path).is_ok() {
                    seeded.insert(key);
                    changed = true;
                }
            } else {
                // Already present in workspace — mark as seeded so we don't re-check or overwrite
                seeded.insert(key);
                changed = true;
            }
        }
    }

    if changed {
        if let Ok(pretty) = serde_json::to_string_pretty(&seeded) {
            let _ = fs::write(&manifest_path, pretty);
        }
    }
}

fn collect_exports_recursive(base: &Path, dir: &Path, out: &mut Vec<AssetFile>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(fname) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if fname.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            collect_exports_recursive(base, &path, out);
        } else if path.is_file() {
            if let Some(kind) = classify_file(&path) {
                if kind == "video" || kind == "image" {
                    let meta = entry.metadata().ok();
                    let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
                    let modified_ms = meta
                        .and_then(|m| m.modified().ok())
                        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                        .map(|d| d.as_millis() as u64)
                        .unwrap_or(0);
                    let rel_name = path
                        .strip_prefix(base)
                        .ok()
                        .map(|p| p.to_string_lossy().replace('\\', "/"))
                        .unwrap_or_else(|| fname.to_string());
                    out.push(AssetFile {
                        name: rel_name,
                        path: path.to_string_lossy().into_owned(),
                        kind: kind.to_string(),
                        size_bytes,
                        modified_ms,
                        is_external: false,
                    });
                }
            }
        }
    }
}

const EXPORT_HISTORY_FILE: &str = ".itar-export-history.json";

fn load_export_history(exports_dir: &Path) -> Vec<String> {
    let manifest = exports_dir.join(EXPORT_HISTORY_FILE);
    fs::read_to_string(&manifest)
        .ok()
        .and_then(|txt| serde_json::from_str::<Vec<String>>(&txt).ok())
        .unwrap_or_default()
}

fn save_export_history(exports_dir: &Path, entries: &[String]) {
    let _ = fs::create_dir_all(exports_dir);
    let manifest = exports_dir.join(EXPORT_HISTORY_FILE);
    if entries.is_empty() {
        let _ = fs::remove_file(&manifest);
        return;
    }
    if let Ok(pretty) = serde_json::to_string_pretty(entries) {
        let _ = fs::write(&manifest, pretty);
    }
}

pub fn list_exports_recursive(exports_dir: &Path) -> Vec<AssetFile> {
    let mut items = Vec::new();
    if exports_dir.is_dir() {
        collect_exports_recursive(exports_dir, exports_dir, &mut items);
    }
    // Newest exports first, falling back to name ascending
    items.sort_by(|a, b| {
        b.modified_ms
            .cmp(&a.modified_ms)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    items
}

/// Lists all exports inside `<episode>/07_exports/` PLUS any still-existing external
/// exports recorded in `.itar-export-history.json` (pruning stale missing entries).
pub fn list_episode_exports_with_history(ep_dir: &Path) -> Vec<AssetFile> {
    let exports_dir = ep_dir.join("07_exports");
    let mut items = list_exports_recursive(&exports_dir);

    let mut seen: HashSet<PathBuf> = items
        .iter()
        .filter_map(|a| fs::canonicalize(&a.path).ok())
        .collect();

    let history = load_export_history(&exports_dir);
    if !history.is_empty() {
        let mut kept: Vec<String> = Vec::with_capacity(history.len());
        let mut pruned = false;

        for raw in history {
            let p = PathBuf::from(&raw);
            let Ok(canon) = fs::canonicalize(&p) else {
                pruned = true;
                continue;
            };
            if !canon.is_file() {
                pruned = true;
                continue;
            }
            let Some(kind) = classify_file(&canon) else {
                pruned = true;
                continue;
            };
            if kind != "video" && kind != "image" {
                pruned = true;
                continue;
            }
            let canon_str = canon.to_string_lossy().into_owned();
            if !kept.contains(&canon_str) {
                kept.push(canon_str.clone());
            } else {
                pruned = true;
            }
            if !seen.insert(canon.clone()) {
                continue;
            }
            let meta = fs::metadata(&canon).ok();
            let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            let modified_ms = meta
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            let name = canon
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("export")
                .to_string();
            items.push(AssetFile {
                name,
                path: canon_str,
                kind: kind.to_string(),
                size_bytes,
                modified_ms,
                is_external: true,
            });
        }

        if pruned {
            save_export_history(&exports_dir, &kept);
        }
    }

    items.sort_by(|a, b| {
        b.modified_ms
            .cmp(&a.modified_ms)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    items
}

/// Records an exported file saved outside `<episode>/07_exports/` in the project's
/// `.itar-export-history.json` manifest so it remains visible & playable in Itar.
pub fn record_episode_export(
    root: &Path,
    episode_id: &str,
    exported_path: &str,
) -> Result<(), String> {
    if episode_id.is_empty()
        || episode_id.contains('/')
        || episode_id.contains('\\')
        || episode_id.contains("..")
        || episode_id.starts_with('.')
    {
        return Err("Invalid episode identifier".to_string());
    }
    let ep_dir = root.join("projects").join(episode_id);
    if !ep_dir.is_dir() {
        return Err(format!("Episode not found: {episode_id}"));
    }
    let exports_dir = ep_dir.join("07_exports");
    let _ = fs::create_dir_all(&exports_dir);
    let canon_exports = fs::canonicalize(&exports_dir).unwrap_or_else(|_| exports_dir.clone());
    let target = PathBuf::from(exported_path);
    let canon_target = fs::canonicalize(&target)
        .map_err(|e| format!("Exported file not found: {e}"))?;
    if !canon_target.is_file() {
        return Err("Exported path is not a file".to_string());
    }
    // Files inside 07_exports/ are discovered automatically by recursive scan
    if canon_target.starts_with(&canon_exports) {
        return Ok(());
    }

    let canon_str = canon_target.to_string_lossy().into_owned();
    let mut history = load_export_history(&exports_dir);
    history.retain(|p| p != &canon_str);
    history.insert(0, canon_str);
    history.truncate(200);
    save_export_history(&exports_dir, &history);
    Ok(())
}

fn classify_file(path: &Path) -> Option<&'static str> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "mp4" | "mov" | "webm" | "mkv" | "m4v" => Some("video"),
        "jpg" | "jpeg" | "png" | "webp" | "gif" | "svg" => Some("image"),
        "mp3" | "m4a" | "wav" | "aac" | "ogg" | "flac" => Some("audio"),
        "ttf" | "otf" | "woff" | "woff2" => Some("font"),
        "srt" => Some("srt"),
        _ => None,
    }
}

fn list_dir_assets(dir: &Path, filter_kinds: &[&str]) -> Vec<AssetFile> {
    let mut items = Vec::new();
    let Ok(entries) = fs::read_dir(dir) else {
        return items;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name.starts_with('.') {
            continue;
        }
        if let Some(kind) = classify_file(&path) {
            if filter_kinds.is_empty() || filter_kinds.contains(&kind) {
                let meta = entry.metadata().ok();
                let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
                let modified_ms = meta
                    .and_then(|m| m.modified().ok())
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_millis() as u64)
                    .unwrap_or(0);
                items.push(AssetFile {
                    name: name.to_string(),
                    path: path.to_string_lossy().into_owned(),
                    kind: kind.to_string(),
                    size_bytes,
                    modified_ms,
                    is_external: false,
                });
            }
        }
    }
    items.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    items
}

fn file_modified_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn pick_episode_thumbnail(
    ep_dir: &Path,
    sb: Option<&Value>,
    visual_files: &[AssetFile],
    export_files: &[AssetFile],
) -> (Option<String>, bool) {
    // 0. Prefer an exported custom thumbnail PNG (or custom thumbnail background media) if configured
    if let Some(s) = sb {
        if let Some(thumb) = s["meta"]["thumbnail"].as_object() {
            if let Some(exported) = thumb.get("exportedFile").and_then(|v| v.as_str()) {
                let name = exported.trim();
                if !name.is_empty() {
                    let candidate = ep_dir.join("07_exports").join(name);
                    if candidate.is_file() {
                        return (Some(candidate.to_string_lossy().into_owned()), false);
                    }
                }
            }
            if thumb.get("bgMode").and_then(|v| v.as_str()) == Some("media") {
                if let Some(mf) = thumb.get("bgMediaFile").and_then(|v| v.as_str()) {
                    let name = mf.trim();
                    if !name.is_empty() && !name.to_ascii_lowercase().ends_with(".svg") {
                        if let Some(asset) = visual_files.iter().find(|f| f.name == name) {
                            return (Some(asset.path.clone()), asset.kind == "video");
                        }
                        let direct = ep_dir.join("03_ai-visuals").join(name);
                        if direct.is_file() {
                            let is_vid = classify_file(&direct) == Some("video");
                            return (Some(direct.to_string_lossy().into_owned()), is_vid);
                        }
                    }
                }
            }
        }
    }

    // 1. Prefer the first scene's non-SVG media file if it exists on disk
    if let Some(s) = sb {
        if let Some(scenes) = s["scenes"].as_array() {
            for scene in scenes {
                let mf = scene["mediaFile"].as_str().unwrap_or("").trim();
                if mf.is_empty() || mf.to_ascii_lowercase().ends_with(".svg") {
                    continue;
                }
                if let Some(asset) = visual_files.iter().find(|f| f.name == mf) {
                    return (Some(asset.path.clone()), asset.kind == "video");
                }
                let direct = ep_dir.join("03_ai-visuals").join(mf);
                if direct.is_file() {
                    let is_vid = classify_file(&direct) == Some("video");
                    return (Some(direct.to_string_lossy().into_owned()), is_vid);
                }
            }
        }
    }

    // 2. Fallback to first non-SVG image or video in 03_ai-visuals
    if let Some(asset) = visual_files
        .iter()
        .find(|f| !f.name.to_ascii_lowercase().ends_with(".svg"))
    {
        return (Some(asset.path.clone()), asset.kind == "video");
    }

    // 3. Fallback to any exported image or video in 07_exports
    if let Some(asset) = export_files.first() {
        return (Some(asset.path.clone()), asset.kind == "video");
    }

    (None, false)
}

pub fn scan_workspace(
    root: &Path,
    server_port: u16,
    server_token: &str,
    app_resource_dir: Option<&Path>,
) -> Result<WorkspaceOverview, String> {
    ensure_workspace_dirs(root)?;
    seed_bundled_assets(root, app_resource_dir);

    // 1. Scan brand profiles
    let mut profiles: Vec<Value> = Vec::new();
    let profiles_dir = root.join("_brand/profiles");
    if let Ok(entries) = fs::read_dir(&profiles_dir) {
        let mut paths: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.extension().and_then(|s| s.to_str()) == Some("json"))
            .collect();
        paths.sort();
        for p in paths {
            if let Ok(txt) = fs::read_to_string(&p) {
                if let Ok(val) = serde_json::from_str::<Value>(&txt) {
                    profiles.push(val);
                }
            }
        }
    }

    // 2. Scan episodes
    let mut episodes: Vec<EpisodeSummary> = Vec::new();
    let projects_dir = root.join("projects");
    if let Ok(entries) = fs::read_dir(&projects_dir) {
        let mut dirs_vec: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                p.is_dir()
                    && p.file_name()
                        .and_then(|n| n.to_str())
                        .map(|n| !n.starts_with('_') && !n.starts_with('.'))
                        .unwrap_or(false)
            })
            .collect();
        dirs_vec.sort();
        dirs_vec.reverse(); // Newest episode first

        for ep_dir in dirs_vec {
            let Some(ep_id) = ep_dir.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let sb_path = ep_dir.join("storyboard.json");
            let sb: Option<Value> = fs::read_to_string(&sb_path)
                .ok()
                .and_then(|t| serde_json::from_str(&t).ok());

            let audio_files = list_dir_assets(&ep_dir.join("02_audio"), &["audio"]);
            let srt_files = list_dir_assets(&ep_dir.join("01_script-srt"), &["srt"]);
            let visual_files = list_dir_assets(&ep_dir.join("03_ai-visuals"), &["image", "video"]);
            let export_files = list_episode_exports_with_history(&ep_dir);
            let visual_count = visual_files
                .iter()
                .filter(|f| !f.name.to_ascii_lowercase().ends_with(".svg"))
                .count();
            let export_count = export_files.len();

            let modified_ms = {
                let sb_mtime = file_modified_ms(&sb_path);
                let dir_mtime = file_modified_ms(&ep_dir);
                sb_mtime.max(dir_mtime)
            };

            let (thumbnail_path, thumbnail_is_video) =
                pick_episode_thumbnail(&ep_dir, sb.as_ref(), &visual_files, &export_files);

            let (
                slug,
                title,
                format,
                profile_id,
                duration,
                scene_count,
                filled_scene_count,
                created_at,
            ) = if let Some(ref s) = sb {
                let scenes = s["scenes"].as_array();
                let sc = scenes.map(|a| a.len()).unwrap_or(0);
                let filled = scenes
                    .map(|a| {
                        a.iter()
                            .filter(|item| {
                                let t = item["type"].as_str().unwrap_or("media-slot");
                                if t != "media-slot" && t != "pinned-photo" {
                                    return true;
                                }
                                let mf = item["mediaFile"].as_str().unwrap_or("");
                                !mf.is_empty() && !mf.ends_with(".svg")
                            })
                            .count()
                    })
                    .unwrap_or(0);
                let series_title = s["meta"]["seriesTitle"].as_str().unwrap_or("").trim();
                let brand_title = s["meta"]["brandTitle"].as_str().unwrap_or("").trim();
                let resolved_title = if !series_title.is_empty() {
                    series_title.to_string()
                } else if !brand_title.is_empty() {
                    brand_title.to_string()
                } else {
                    String::new()
                };
                (
                    s["slug"].as_str().unwrap_or(ep_id).to_string(),
                    resolved_title,
                    s["format"].as_str().unwrap_or("9x16").to_string(),
                    s["profileId"].as_str().unwrap_or("ai-editorial").to_string(),
                    s["duration"].as_f64().unwrap_or(0.0),
                    sc,
                    filled,
                    s["createdAt"].as_str().unwrap_or("").to_string(),
                )
            } else {
                (
                    ep_id.to_string(),
                    String::new(),
                    "9x16".to_string(),
                    "ai-editorial".to_string(),
                    0.0,
                    0,
                    0,
                    String::new(),
                )
            };

            episodes.push(EpisodeSummary {
                id: ep_id.to_string(),
                slug,
                title,
                format,
                profile_id,
                duration,
                scene_count,
                filled_scene_count,
                visual_count,
                export_count,
                has_audio: !audio_files.is_empty(),
                has_srt: !srt_files.is_empty(),
                created_at,
                modified_ms,
                thumbnail_path,
                thumbnail_is_video,
            });
        }
    }

    // Most recently modified projects first, falling back to episode id descending
    episodes.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms).then_with(|| b.id.cmp(&a.id)));

    let fonts = list_dir_assets(&root.join("_brand/fonts"), &["font"]);
    let music = list_dir_assets(&root.join("_assets/music"), &["audio"]);
    let sfx = list_dir_assets(&root.join("_assets/sfx"), &["audio"]);
    let textures = list_dir_assets(&root.join("_assets/textures"), &["image"]);
    let logos = list_dir_assets(&root.join("_brand/logos"), &["image"]);

    Ok(WorkspaceOverview {
        workspace_path: root.to_string_lossy().into_owned(),
        server_port,
        server_token: server_token.to_string(),
        episodes,
        profiles,
        fonts,
        music,
        sfx,
        textures,
        logos,
    })
}

pub fn load_episode(root: &Path, episode_id: &str) -> Result<LoadedEpisode, String> {
    let ep_dir = root.join("projects").join(episode_id);
    if !ep_dir.is_dir() {
        return Err(format!("Episode directory not found: {episode_id}"));
    }

    let sb_path = ep_dir.join("storyboard.json");
    let storyboard: Value = if sb_path.exists() {
        let txt =
            fs::read_to_string(&sb_path).map_err(|e| format!("Failed reading storyboard: {e}"))?;
        serde_json::from_str(&txt).map_err(|e| format!("Invalid storyboard JSON: {e}"))?
    } else {
        serde_json::json!({
            "schemaVersion": 1,
            "episodeId": episode_id,
            "slug": episode_id,
            "createdAt": chrono::Utc::now().format("%Y-%m-%d").to_string(),
            "format": "9x16",
            "profileId": "cinematic-short",
            "fps": 30,
            "duration": 15.0,
            "meta": {
                "seriesTitle": "",
                "partBadge": "",
                "brandTitle": "",
                "brandSubtitle": ""
            },
            "settings": {
                "showSafeZones": false,
                "enableCaptions": true,
                "enableBgm": true,
                "enableSfx": true,
                "bgmFile": "",
                "bgmVolume": 0.2,
                "sfxVolume": 0.35
            },
            "scenes": [],
            "captions": []
        })
    };

    let audio_files = list_dir_assets(&ep_dir.join("02_audio"), &["audio"]);
    let srt_files = list_dir_assets(&ep_dir.join("01_script-srt"), &["srt"]);
    let visual_files = list_dir_assets(&ep_dir.join("03_ai-visuals"), &["image", "video"]);
    let export_files = list_episode_exports_with_history(&ep_dir);

    // Prefer mastered voiceover file if present, otherwise first audio file
    let active_audio_path = audio_files
        .iter()
        .find(|f| {
            let n = f.name.to_lowercase();
            n.contains("master") || n.contains("vo_")
        })
        .or_else(|| audio_files.first())
        .map(|f| f.path.clone());

    let preferred_srt_name = storyboard["sourceSrt"].as_str().unwrap_or("");
    let chosen_srt = srt_files
        .iter()
        .find(|f| f.name == preferred_srt_name)
        .or_else(|| srt_files.first());

    let active_srt_name = chosen_srt.map(|f| f.name.clone());
    let active_srt_text = chosen_srt.and_then(|f| fs::read_to_string(&f.path).ok());

    Ok(LoadedEpisode {
        episode_id: episode_id.to_string(),
        episode_dir: ep_dir.to_string_lossy().into_owned(),
        storyboard,
        audio_files,
        srt_files,
        visual_files,
        export_files,
        active_audio_path,
        active_srt_text,
        active_srt_name,
    })
}

pub fn save_storyboard(root: &Path, episode_id: &str, storyboard: &Value) -> Result<(), String> {
    let ep_dir = root.join("projects").join(episode_id);
    if !ep_dir.is_dir() {
        return Err(format!("Episode not found: {episode_id}"));
    }
    let sb_path = ep_dir.join("storyboard.json");
    let tmp_path = ep_dir.join("storyboard.json.tmp");
    let pretty = serde_json::to_string_pretty(storyboard)
        .map_err(|e| format!("Failed serializing storyboard: {e}"))?;
    fs::write(&tmp_path, pretty).map_err(|e| format!("Failed writing temp storyboard: {e}"))?;
    fs::rename(&tmp_path, &sb_path).map_err(|e| format!("Failed committing storyboard: {e}"))?;
    Ok(())
}

pub fn save_brand_profile(root: &Path, profile: &Value) -> Result<(), String> {
    let id = profile["id"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| "Brand profile missing id".to_string())?;
    let safe_id: String = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if safe_id.is_empty() {
        return Err("Invalid brand profile id".to_string());
    }
    let path = root
        .join("_brand/profiles")
        .join(format!("{safe_id}.json"));
    let pretty = serde_json::to_string_pretty(profile)
        .map_err(|e| format!("Failed serializing brand profile: {e}"))?;
    fs::write(&path, pretty).map_err(|e| format!("Failed saving brand profile: {e}"))?;
    Ok(())
}

pub fn delete_brand_profile(root: &Path, profile_id: &str) -> Result<(), String> {
    let safe_id: String = profile_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if safe_id.is_empty() || safe_id != profile_id {
        return Err("Invalid brand profile id".to_string());
    }
    let profiles_dir = root.join("_brand/profiles");
    let count = fs::read_dir(&profiles_dir)
        .ok()
        .map(|entries| {
            entries
                .flatten()
                .filter(|e| e.path().extension().and_then(|s| s.to_str()) == Some("json"))
                .count()
        })
        .unwrap_or(0);
    if count <= 1 {
        return Err("Cannot delete the last remaining brand profile".to_string());
    }
    let target = profiles_dir.join(format!("{safe_id}.json"));
    if !target.is_file() {
        return Err(format!("Brand profile not found: {safe_id}"));
    }
    fs::remove_file(&target).map_err(|e| format!("Failed deleting brand profile: {e}"))?;
    Ok(())
}

pub fn list_episode_exports(root: &Path, episode_id: &str) -> Result<Vec<AssetFile>, String> {
    if episode_id.is_empty()
        || episode_id.contains('/')
        || episode_id.contains('\\')
        || episode_id.contains("..")
        || episode_id.starts_with('.')
    {
        return Err("Invalid episode identifier".to_string());
    }
    let ep_dir = root.join("projects").join(episode_id);
    if !ep_dir.is_dir() {
        return Err(format!("Episode not found: {episode_id}"));
    }
    Ok(list_episode_exports_with_history(&ep_dir))
}

pub fn list_all_exports(root: &Path) -> Result<Vec<ProjectExportsGroup>, String> {
    let projects_dir = root.join("projects");
    let mut groups: Vec<ProjectExportsGroup> = Vec::new();
    let Ok(entries) = fs::read_dir(&projects_dir) else {
        return Ok(groups);
    };
    for entry in entries.flatten() {
        let ep_dir = entry.path();
        if !ep_dir.is_dir() {
            continue;
        }
        let Some(ep_id) = ep_dir.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if ep_id.starts_with('_') || ep_id.starts_with('.') {
            continue;
        }
        let exports = list_episode_exports_with_history(&ep_dir);
        if exports.is_empty() {
            continue;
        }
        let sb: Option<Value> = fs::read_to_string(ep_dir.join("storyboard.json"))
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok());
        let slug = sb
            .as_ref()
            .and_then(|s| s["slug"].as_str())
            .unwrap_or(ep_id)
            .to_string();
        let title = sb
            .as_ref()
            .and_then(|s| {
                let st = s["meta"]["seriesTitle"].as_str().unwrap_or("").trim();
                let bt = s["meta"]["brandTitle"].as_str().unwrap_or("").trim();
                if !st.is_empty() {
                    Some(st.to_string())
                } else if !bt.is_empty() {
                    Some(bt.to_string())
                } else {
                    None
                }
            })
            .unwrap_or_default();
        let format = sb
            .as_ref()
            .and_then(|s| s["format"].as_str())
            .unwrap_or("9x16")
            .to_string();
        let profile_id = sb
            .as_ref()
            .and_then(|s| s["profileId"].as_str())
            .unwrap_or("cinematic-short")
            .to_string();
        groups.push(ProjectExportsGroup {
            episode_id: ep_id.to_string(),
            slug,
            title,
            format,
            profile_id,
            exports,
        });
    }
    groups.sort_by(|a, b| {
        let a_latest = a.exports.first().map(|e| e.modified_ms).unwrap_or(0);
        let b_latest = b.exports.first().map(|e| e.modified_ms).unwrap_or(0);
        b_latest
            .cmp(&a_latest)
            .then_with(|| b.episode_id.cmp(&a.episode_id))
    });
    Ok(groups)
}

pub fn delete_export_file(root: &Path, episode_id: &str, file_path: &str) -> Result<(), String> {
    if episode_id.is_empty()
        || episode_id.contains('/')
        || episode_id.contains('\\')
        || episode_id.contains("..")
        || episode_id.starts_with('.')
    {
        return Err("Invalid episode identifier".to_string());
    }
    let exports_dir = root.join("projects").join(episode_id).join("07_exports");
    let canon_exports = fs::canonicalize(&exports_dir).ok();
    let target = PathBuf::from(file_path);
    let canon_target = fs::canonicalize(&target)
        .map_err(|e| format!("Export file not found: {e}"))?;
    if !canon_target.is_file() {
        return Err("Target export is not a file".to_string());
    }

    let in_default_exports = canon_exports
        .as_ref()
        .map(|ce| canon_target.starts_with(ce))
        .unwrap_or(false);

    let mut history = load_export_history(&exports_dir);
    let canon_str = canon_target.to_string_lossy().into_owned();
    let in_recorded_history = history
        .iter()
        .any(|p| fs::canonicalize(p).ok().as_ref() == Some(&canon_target) || p == &canon_str);

    if !in_default_exports && !in_recorded_history {
        return Err(
            "Refusing to delete file outside project 07_exports folder or recorded export history"
                .to_string(),
        );
    }

    fs::remove_file(&canon_target).map_err(|e| format!("Failed deleting export file: {e}"))?;
    if in_recorded_history {
        history.retain(|p| {
            p != &canon_str && fs::canonicalize(p).ok().as_ref() != Some(&canon_target)
        });
        save_export_history(&exports_dir, &history);
    }
    Ok(())
}

pub fn create_episode(
    root: &Path,
    slug: &str,
    format: &str,
    profile_id: &str,
    blank: bool,
    fps: u32,
) -> Result<String, String> {
    ensure_workspace_dirs(root)?;
    let projects_dir = root.join("projects");
    let mut max_num: u32 = 0;
    if let Ok(entries) = fs::read_dir(&projects_dir) {
        for entry in entries.flatten() {
            if let Some(name) = entry.file_name().to_str() {
                if let Some(prefix) = name.split('_').next() {
                    if let Ok(n) = prefix.parse::<u32>() {
                        if n > max_num {
                            max_num = n;
                        }
                    }
                }
            }
        }
    }

    let clean_slug: String = slug
        .trim()
        .to_lowercase()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else if c.is_whitespace() {
                '-'
            } else {
                '_'
            }
        })
        .collect();
    let final_slug = if clean_slug.is_empty() {
        "untitled-project".to_string()
    } else {
        clean_slug
    };
    let date_str = chrono::Utc::now().format("%Y-%m-%d").to_string();
    let ep_id = format!("{:03}_{}_{}", max_num + 1, date_str, final_slug);
    let ep_dir = projects_dir.join(&ep_id);

    for sub in [
        "01_script-srt",
        "02_audio",
        "03_ai-visuals",
        "04_motion-storyboards",
        "07_exports",
    ] {
        fs::create_dir_all(ep_dir.join(sub))
            .map_err(|e| format!("Failed creating episode subdir {sub}: {e}"))?;
    }

    let initial_scenes = if blank {
        serde_json::json!([])
    } else {
        serde_json::json!([
            {
                "id": "slot-01",
                "type": "media-slot",
                "start": 0.0,
                "end": 5.0,
                "locked": false,
                "surface": "carbon",
                "label": "Opening Scene",
                "cueText": "",
                "motion": "zoom-in-slow",
                "mediaFile": "",
                "sfx": "auto",
                "props": {}
            }
        ])
    };

    let safe_fps = match fps {
        24 | 25 | 30 | 50 | 60 => fps,
        _ => 30,
    };

    let sb = serde_json::json!({
        "schemaVersion": 1,
        "episodeId": ep_id,
        "slug": final_slug,
        "createdAt": date_str,
        "format": if format == "16x9" { "16x9" } else { "9x16" },
        "profileId": profile_id,
        "fps": safe_fps,
        "duration": 15.0,
        "sourceSrt": "",
        "meta": {
            "seriesTitle": "",
            "partBadge": "",
            "brandTitle": "",
            "brandSubtitle": ""
        },
        "settings": {
            "showSafeZones": false,
            "enableCaptions": true,
            "enableBgm": true,
            "enableSfx": false,
            "bgmFile": "",
            "bgmVolume": 0.2,
            "sfxVolume": 0.35
        },
        "scenes": initial_scenes,
        "captions": []
    });

    save_storyboard(root, &ep_id, &sb)?;
    Ok(ep_id)
}

pub fn delete_episode(root: &Path, episode_id: &str) -> Result<(), String> {
    if episode_id.is_empty()
        || episode_id.contains('/')
        || episode_id.contains('\\')
        || episode_id.contains("..")
        || episode_id.starts_with('.')
    {
        return Err("Invalid episode identifier".to_string());
    }
    let projects_dir = root.join("projects");
    let ep_dir = projects_dir.join(episode_id);
    if !ep_dir.is_dir() {
        return Err(format!("Project not found: {episode_id}"));
    }
    let canon_projects = fs::canonicalize(&projects_dir)
        .map_err(|e| format!("Failed resolving projects directory: {e}"))?;
    let canon_ep = fs::canonicalize(&ep_dir)
        .map_err(|e| format!("Failed resolving project directory: {e}"))?;
    if canon_ep.parent() != Some(canon_projects.as_path()) {
        return Err("Refusing to delete directory outside workspace projects".to_string());
    }
    fs::remove_dir_all(&canon_ep).map_err(|e| format!("Failed deleting project: {e}"))?;
    Ok(())
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("Failed creating {}: {e}", dst.display()))?;
    let entries = fs::read_dir(src).map_err(|e| format!("Failed reading {}: {e}", src.display()))?;
    for entry in entries.flatten() {
        let src_path = entry.path();
        let dst_path = dst.join(entry.file_name());
        if src_path.is_dir() {
            copy_dir_recursive(&src_path, &dst_path)?;
        } else if src_path.is_file() {
            fs::copy(&src_path, &dst_path)
                .map_err(|e| format!("Failed copying {}: {e}", src_path.display()))?;
        }
    }
    Ok(())
}

pub fn duplicate_episode(root: &Path, episode_id: &str) -> Result<String, String> {
    if episode_id.is_empty()
        || episode_id.contains('/')
        || episode_id.contains('\\')
        || episode_id.contains("..")
        || episode_id.starts_with('.')
    {
        return Err("Invalid episode identifier".to_string());
    }
    let projects_dir = root.join("projects");
    let src_dir = projects_dir.join(episode_id);
    if !src_dir.is_dir() {
        return Err(format!("Project not found: {episode_id}"));
    }

    let mut max_num: u32 = 0;
    if let Ok(entries) = fs::read_dir(&projects_dir) {
        for entry in entries.flatten() {
            if let Some(name) = entry.file_name().to_str() {
                if let Some(prefix) = name.split('_').next() {
                    if let Ok(n) = prefix.parse::<u32>() {
                        if n > max_num {
                            max_num = n;
                        }
                    }
                }
            }
        }
    }

    let sb_path = src_dir.join("storyboard.json");
    let mut sb: Value = fs::read_to_string(&sb_path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_else(|| serde_json::json!({}));

    let orig_slug = sb["slug"].as_str().unwrap_or(episode_id);
    let base_slug = orig_slug.trim_end_matches("-copy");
    let new_slug = format!("{base_slug}-copy");
    let date_str = chrono::Utc::now().format("%Y-%m-%d").to_string();
    let new_id = format!("{:03}_{}_{}", max_num + 1, date_str, new_slug);
    let dst_dir = projects_dir.join(&new_id);

    copy_dir_recursive(&src_dir, &dst_dir)?;

    if let Some(obj) = sb.as_object_mut() {
        obj.insert("episodeId".to_string(), Value::String(new_id.clone()));
        obj.insert("slug".to_string(), Value::String(new_slug));
        obj.insert("createdAt".to_string(), Value::String(date_str));
        save_storyboard(root, &new_id, &sb)?;
    }

    Ok(new_id)
}

pub fn import_file_into_episode(
    root: &Path,
    episode_id: &str,
    source_path: &str,
    subdir: &str, // "01_script-srt" | "02_audio" | "03_ai-visuals"
    custom_name: Option<String>,
) -> Result<AssetFile, String> {
    let src = PathBuf::from(source_path);
    if !src.is_file() {
        return Err(format!("Source file does not exist: {source_path}"));
    }

    let target_dir = root.join("projects").join(episode_id).join(subdir);
    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Failed creating target dir: {e}"))?;

    let orig_name = src
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("imported_file");
    let desired = custom_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| orig_name.to_string());

    let mut dest = target_dir.join(&desired);
    // Avoid overwriting an identical source file
    if let (Ok(cs), Ok(cd)) = (fs::canonicalize(&src), fs::canonicalize(&dest)) {
        if cs == cd {
            let size_bytes = fs::metadata(&dest).map(|m| m.len()).unwrap_or(0);
            let modified_ms = file_modified_ms(&dest);
            let kind = classify_file(&dest).unwrap_or("image").to_string();
            return Ok(AssetFile {
                name: desired,
                path: dest.to_string_lossy().into_owned(),
                kind,
                size_bytes,
                modified_ms,
                is_external: false,
            });
        }
    }

    // If a file with the same name exists in visuals, deduplicate cleanly
    if dest.exists() && subdir == "03_ai-visuals" {
        let stem = Path::new(&desired)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("media");
        let ext = Path::new(&desired)
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("");
        let mut idx = 2u32;
        while dest.exists() {
            let candidate = if ext.is_empty() {
                format!("{stem}_{idx}")
            } else {
                format!("{stem}_{idx}.{ext}")
            };
            dest = target_dir.join(candidate);
            idx += 1;
        }
    }

    fs::copy(&src, &dest).map_err(|e| format!("Failed copying file: {e}"))?;
    let final_name = dest
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(&desired)
        .to_string();
    let size_bytes = fs::metadata(&dest).map(|m| m.len()).unwrap_or(0);
    let modified_ms = file_modified_ms(&dest);
    let kind = classify_file(&dest).unwrap_or("image").to_string();

    Ok(AssetFile {
        name: final_name,
        path: dest.to_string_lossy().into_owned(),
        kind,
        size_bytes,
        modified_ms,
        is_external: false,
    })
}

pub fn save_dropped_bytes(
    root: &Path,
    episode_id: &str,
    subdir: &str,
    file_name: &str,
    bytes: &[u8],
) -> Result<AssetFile, String> {
    let target_dir = root.join("projects").join(episode_id).join(subdir);
    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Failed creating target dir: {e}"))?;

    let clean_name = Path::new(file_name)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("dropped.bin");

    let mut dest = target_dir.join(clean_name);
    if dest.exists() && subdir == "03_ai-visuals" {
        let stem = Path::new(clean_name)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("media");
        let ext = Path::new(clean_name)
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("");
        let mut idx = 2u32;
        while dest.exists() {
            let candidate = if ext.is_empty() {
                format!("{stem}_{idx}")
            } else {
                format!("{stem}_{idx}.{ext}")
            };
            dest = target_dir.join(candidate);
            idx += 1;
        }
    }

    fs::write(&dest, bytes).map_err(|e| format!("Failed writing file: {e}"))?;
    let final_name = dest
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(clean_name)
        .to_string();
    let modified_ms = file_modified_ms(&dest);
    let kind = classify_file(&dest).unwrap_or("image").to_string();

    Ok(AssetFile {
        name: final_name,
        path: dest.to_string_lossy().into_owned(),
        kind,
        size_bytes: bytes.len() as u64,
        modified_ms,
        is_external: false,
    })
}

pub fn import_workspace_asset(
    root: &Path,
    category: &str, // "music" | "sfx" | "textures" | "fonts" | "logos"
    source_path: &str,
) -> Result<AssetFile, String> {
    let (rel_dir, expected_kind) = match category {
        "music" => ("_assets/music", "audio"),
        "sfx" => ("_assets/sfx", "audio"),
        "textures" => ("_assets/textures", "image"),
        "fonts" => ("_brand/fonts", "font"),
        "logos" => ("_brand/logos", "image"),
        _ => return Err(format!("Unsupported workspace asset category: {category}")),
    };

    let src = PathBuf::from(source_path);
    if !src.is_file() {
        return Err(format!("Source file does not exist: {source_path}"));
    }

    if classify_file(&src) != Some(expected_kind) {
        return Err(format!(
            "Unsupported file type for {category}: {}",
            src.file_name().and_then(|n| n.to_str()).unwrap_or(source_path)
        ));
    }

    let target_dir = root.join(rel_dir);
    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Failed creating {rel_dir}: {e}"))?;

    let orig_name = src
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("asset");
    let mut dest = target_dir.join(orig_name);

    // If source is already inside the target folder, return it as-is
    if let (Ok(cs), Ok(cd)) = (fs::canonicalize(&src), fs::canonicalize(&dest)) {
        if cs == cd {
            let size_bytes = fs::metadata(&dest).map(|m| m.len()).unwrap_or(0);
            let modified_ms = file_modified_ms(&dest);
            return Ok(AssetFile {
                name: orig_name.to_string(),
                path: dest.to_string_lossy().into_owned(),
                kind: expected_kind.to_string(),
                size_bytes,
                modified_ms,
                is_external: false,
            });
        }
    }

    // Deduplicate cleanly if a different file with the same name already exists
    if dest.exists() {
        let stem = Path::new(orig_name)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("asset");
        let ext = Path::new(orig_name)
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("");
        let mut idx = 2u32;
        while dest.exists() {
            let candidate = if ext.is_empty() {
                format!("{stem}_{idx}")
            } else {
                format!("{stem}_{idx}.{ext}")
            };
            dest = target_dir.join(candidate);
            idx += 1;
        }
    }

    fs::copy(&src, &dest).map_err(|e| format!("Failed copying asset: {e}"))?;
    let final_name = dest
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(orig_name)
        .to_string();
    let size_bytes = fs::metadata(&dest).map(|m| m.len()).unwrap_or(0);
    let modified_ms = file_modified_ms(&dest);

    Ok(AssetFile {
        name: final_name,
        path: dest.to_string_lossy().into_owned(),
        kind: expected_kind.to_string(),
        size_bytes,
        modified_ms,
        is_external: false,
    })
}

const MAX_SCAN_DEPTH: usize = 32;
const MAX_SCAN_VIDEOS: usize = 10_000;

fn collect_videos_recursive(
    dir: &Path,
    visited: &mut HashSet<PathBuf>,
    out: &mut Vec<AssetFile>,
    depth: usize,
) {
    if depth > MAX_SCAN_DEPTH || out.len() >= MAX_SCAN_VIDEOS {
        return;
    }
    let canon = fs::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
    if !visited.insert(canon) {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= MAX_SCAN_VIDEOS {
            break;
        }
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            collect_videos_recursive(&path, visited, out, depth + 1);
        } else if path.is_file() && classify_file(&path) == Some("video") {
            let meta = fs::metadata(&path).ok();
            let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            let modified_ms = meta
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.push(AssetFile {
                name: name.to_string(),
                path: path.to_string_lossy().into_owned(),
                kind: "video".to_string(),
                size_bytes,
                modified_ms,
                is_external: true,
            });
        }
    }
}

pub fn list_videos_in_folder(folder_path: &str) -> Result<Vec<AssetFile>, String> {
    let dir = PathBuf::from(folder_path);
    if !dir.is_dir() {
        return Err(format!("Folder does not exist: {folder_path}"));
    }
    let mut visited = HashSet::new();
    let mut videos = Vec::new();
    collect_videos_recursive(&dir, &mut visited, &mut videos, 0);
    videos.sort_by(|a, b| a.path.to_lowercase().cmp(&b.path.to_lowercase()));
    Ok(videos)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("itar_ws_{name}_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create temp dir");
        dir
    }

    #[test]
    fn test_list_videos_in_folder_recursive() {
        let root = make_temp_dir("list_videos");
        fs::create_dir_all(root.join("nature")).unwrap();
        fs::create_dir_all(root.join("weather")).unwrap();
        fs::write(root.join("road.mp4"), b"v1").unwrap();
        fs::write(root.join("nature/forest.MOV"), b"v2").unwrap();
        fs::write(root.join("weather/rain.webm"), b"v3").unwrap();
        fs::write(root.join("ignore.jpg"), b"img").unwrap();
        fs::write(root.join(".hidden.mp4"), b"hid").unwrap();
        fs::write(root.join("notes.txt"), b"txt").unwrap();

        let found = list_videos_in_folder(&root.to_string_lossy()).unwrap();
        let names: Vec<&str> = found.iter().map(|f| f.name.as_str()).collect();
        assert_eq!(names.len(), 3);
        assert!(names.contains(&"road.mp4"));
        assert!(names.contains(&"forest.MOV"));
        assert!(names.contains(&"rain.webm"));
        assert!(found.iter().all(|f| f.kind == "video" && f.is_external));

        let _ = fs::remove_dir_all(&root);
    }

    #[cfg(unix)]
    #[test]
    fn test_list_videos_in_folder_handles_symlink_cycle() {
        use std::os::unix::fs::symlink;
        let root = make_temp_dir("list_videos_symlink");
        let sub = root.join("nature");
        fs::create_dir_all(&sub).unwrap();
        fs::write(sub.join("trees.mp4"), b"v1").unwrap();
        symlink(&root, sub.join("loop_to_root")).unwrap();

        let found = list_videos_in_folder(&root.to_string_lossy()).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "trees.mp4");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn test_seed_bundled_assets_once_and_respects_deletions() {
        let root = make_temp_dir("seed");
        let res = make_temp_dir("res");
        fs::create_dir_all(res.join("fonts")).unwrap();
        fs::create_dir_all(res.join("music")).unwrap();
        fs::create_dir_all(res.join("sfx")).unwrap();
        fs::write(res.join("fonts/TestAr-Bold.ttf"), b"font-bytes").unwrap();
        fs::write(res.join("music/test_bgm.mp3"), b"bgm-bytes").unwrap();
        fs::write(res.join("sfx/test_whoosh.m4a"), b"sfx-bytes").unwrap();

        ensure_workspace_dirs(&root).unwrap();
        // Pre-create an existing file with custom content to ensure non-destructive seeding
        fs::write(root.join("_assets/music/test_bgm.mp3"), b"user-custom").unwrap();

        seed_bundled_assets(&root, Some(&res));

        assert_eq!(
            fs::read(root.join("_brand/fonts/TestAr-Bold.ttf")).unwrap(),
            b"font-bytes"
        );
        assert_eq!(
            fs::read(root.join("_assets/music/test_bgm.mp3")).unwrap(),
            b"user-custom"
        );
        assert_eq!(
            fs::read(root.join("_assets/sfx/test_whoosh.m4a")).unwrap(),
            b"sfx-bytes"
        );

        // If user deletes a seeded file, a subsequent seed must NOT re-spawn it
        fs::remove_file(root.join("_assets/sfx/test_whoosh.m4a")).unwrap();
        seed_bundled_assets(&root, Some(&res));
        assert!(!root.join("_assets/sfx/test_whoosh.m4a").exists());

        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&res);
    }

    #[test]
    fn test_recursive_exports_and_safe_delete() {
        let root = make_temp_dir("exports");
        ensure_workspace_dirs(&root).unwrap();
        let ep_id = create_episode(&root, "demo", "9x16", "cinematic-short", true, 30).unwrap();
        let exp_dir = root.join("projects").join(&ep_id).join("07_exports");
        fs::create_dir_all(exp_dir.join("9x16")).unwrap();
        let f1 = exp_dir.join("root_render.mp4");
        let f2 = exp_dir.join("9x16/nested_render.mp4");
        let f3 = exp_dir.join("thumb.png");
        fs::write(&f1, b"mp4-1").unwrap();
        fs::write(&f2, b"mp4-2").unwrap();
        fs::write(&f3, b"png-1").unwrap();

        let listed = list_episode_exports(&root, &ep_id).unwrap();
        assert_eq!(listed.len(), 3);
        assert!(listed.iter().any(|a| a.name == "9x16/nested_render.mp4"));

        let all = list_all_exports(&root).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].exports.len(), 3);

        // Deleting a file outside 07_exports must fail
        let outside = root.join("projects").join(&ep_id).join("storyboard.json");
        assert!(delete_export_file(&root, &ep_id, &outside.to_string_lossy()).is_err());

        // Deleting a valid nested export must succeed
        delete_export_file(&root, &ep_id, &f2.to_string_lossy()).unwrap();
        assert!(!f2.exists());
        assert_eq!(list_episode_exports(&root, &ep_id).unwrap().len(), 2);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn test_external_export_manifest_list_prune_and_delete() {
        let root = make_temp_dir("ext_exports");
        let ext_dir = make_temp_dir("ext_dest");
        ensure_workspace_dirs(&root).unwrap();
        let ep_id = create_episode(&root, "demo", "9x16", "cinematic-short", true, 30).unwrap();

        let ext_file = ext_dir.join("custom_render.mp4");
        let stale_file = ext_dir.join("will_vanish.mp4");
        fs::write(&ext_file, b"mp4-custom").unwrap();
        fs::write(&stale_file, b"mp4-stale").unwrap();

        record_episode_export(&root, &ep_id, &ext_file.to_string_lossy()).unwrap();
        record_episode_export(&root, &ep_id, &stale_file.to_string_lossy()).unwrap();

        // Simulate user deleting one external file outside Itar
        fs::remove_file(&stale_file).unwrap();

        let listed = list_episode_exports(&root, &ep_id).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].name, "custom_render.mp4");
        assert!(listed[0].is_external);

        // Safe delete works for recorded external export and removes it from manifest
        delete_export_file(&root, &ep_id, &listed[0].path).unwrap();
        assert!(!ext_file.exists());
        assert_eq!(list_episode_exports(&root, &ep_id).unwrap().len(), 0);

        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&ext_dir);
    }

    #[test]
    fn test_delete_brand_profile_guards_last_profile() {
        let root = make_temp_dir("profiles");
        ensure_workspace_dirs(&root).unwrap();
        // Starter profiles seed 3 profiles
        delete_brand_profile(&root, "cinematic-short").unwrap();
        delete_brand_profile(&root, "evidence-board").unwrap();
        // Attempting to delete the last remaining profile must fail
        assert!(delete_brand_profile(&root, "editorial-cards").is_err());

        let _ = fs::remove_dir_all(&root);
    }
}
