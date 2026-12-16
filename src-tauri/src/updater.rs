use serde::{Deserialize, Serialize};
use std::path::Path;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub status: String, // "available" | "up-to-date" | "unconfigured" | "error"
    pub current_version: String,
    pub latest_version: Option<String>,
    pub release_name: Option<String>,
    pub release_notes: Option<String>,
    pub published_at: Option<String>,
    pub release_url: Option<String>,
    pub download_url: Option<String>,
    pub asset_name: Option<String>,
    pub package_kind: String,
    pub can_self_update: bool,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
}

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    name: Option<String>,
    body: Option<String>,
    html_url: String,
    published_at: Option<String>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

pub fn current_app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

const DEFAULT_GITHUB_REPO: &str = "0xhazimura3d/itar";

fn configured_github_repo() -> Option<String> {
    if let Ok(v) = std::env::var("ITAR_GITHUB_REPO") {
        let trimmed = v.trim();
        if !trimmed.is_empty() && trimmed.contains('/') {
            return Some(trimmed.to_string());
        }
    }
    if let Some(v) = option_env!("ITAR_GITHUB_REPO") {
        let trimmed = v.trim();
        if !trimmed.is_empty() && trimmed.contains('/') {
            return Some(trimmed.to_string());
        }
    }
    if !DEFAULT_GITHUB_REPO.is_empty() && DEFAULT_GITHUB_REPO.contains('/') {
        return Some(DEFAULT_GITHUB_REPO.to_string());
    }
    None
}

fn parse_semver(raw: &str) -> Option<(u64, u64, u64, bool)> {
    let cleaned = raw.trim().trim_start_matches(['v', 'V']);
    let (core, is_pre) = match cleaned.split_once('-') {
        Some((c, _)) => (c, true),
        None => (cleaned, false),
    };
    let core = core.split('+').next().unwrap_or(core);
    let mut parts = core.split('.');
    let major: u64 = parts.next()?.parse().ok()?;
    let minor: u64 = parts.next().unwrap_or("0").parse().ok()?;
    let patch: u64 = parts.next().unwrap_or("0").parse().ok()?;
    Some((major, minor, patch, is_pre))
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    let Some((c_maj, c_min, c_pat, c_pre)) = parse_semver(current) else {
        return false;
    };
    let Some((l_maj, l_min, l_pat, l_pre)) = parse_semver(latest) else {
        return false;
    };
    match (l_maj, l_min, l_pat).cmp(&(c_maj, c_min, c_pat)) {
        std::cmp::Ordering::Greater => true,
        std::cmp::Ordering::Less => false,
        std::cmp::Ordering::Equal => c_pre && !l_pre,
    }
}

fn detect_preferred_package_kind() -> &'static str {
    #[cfg(target_os = "windows")]
    {
        return "exe";
    }
    #[cfg(target_os = "macos")]
    {
        return "dmg";
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if std::env::var_os("APPIMAGE").is_some() {
            return "appimage";
        }
        if Path::new("/etc/fedora-release").exists()
            || Path::new("/etc/redhat-release").exists()
            || Path::new("/etc/SuSE-release").exists()
        {
            return "rpm";
        }
        if Path::new("/etc/debian_version").exists() {
            return "deb";
        }
        "appimage"
    }
}

fn pick_best_asset<'a>(
    assets: &'a [GithubAsset],
    preferred: &str,
) -> (Option<&'a GithubAsset>, &'static str) {
    let find_ext = |ext: &str| {
        assets
            .iter()
            .find(|a| a.name.to_ascii_lowercase().ends_with(ext))
    };

    let order: &[(&str, &str)] = match preferred {
        "exe" => &[(".exe", "exe"), (".msi", "msi")],
        "dmg" => &[(".dmg", "dmg")],
        "rpm" => &[(".rpm", "rpm"), (".appimage", "appimage")],
        "deb" => &[(".deb", "deb"), (".appimage", "appimage")],
        _ => &[(".appimage", "appimage"), (".deb", "deb"), (".rpm", "rpm")],
    };

    for (ext, kind) in order {
        if let Some(asset) = find_ext(ext) {
            return (Some(asset), kind);
        }
    }
    (None, "release")
}

fn supports_native_self_update() -> bool {
    #[cfg(any(target_os = "windows", target_os = "macos"))]
    {
        return true;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        // On Linux, Tauri's in-place updater supports AppImage; .deb/.rpm use package managers
        std::env::var_os("APPIMAGE").is_some()
    }
}

pub async fn check_for_updates() -> UpdateCheckResult {
    let current = current_app_version().to_string();
    let preferred = detect_preferred_package_kind();
    let can_self_update = supports_native_self_update();

    let Some(repo) = configured_github_repo() else {
        return UpdateCheckResult {
            status: "unconfigured".to_string(),
            current_version: current,
            latest_version: None,
            release_name: None,
            release_notes: None,
            published_at: None,
            release_url: None,
            download_url: None,
            asset_name: None,
            package_kind: preferred.to_string(),
            can_self_update,
            error: None,
        };
    };

    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .user_agent(format!("Itar/{current}"))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return UpdateCheckResult {
                status: "error".to_string(),
                current_version: current,
                latest_version: None,
                release_name: None,
                release_notes: None,
                published_at: None,
                release_url: None,
                download_url: None,
                asset_name: None,
                package_kind: preferred.to_string(),
            can_self_update,
                error: Some(format!("HTTP client init failed: {e}")),
            };
        }
    };

    let resp = match client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            return UpdateCheckResult {
                status: "error".to_string(),
                current_version: current,
                latest_version: None,
                release_name: None,
                release_notes: None,
                published_at: None,
                release_url: None,
                download_url: None,
                asset_name: None,
                package_kind: preferred.to_string(),
            can_self_update,
                error: Some(format!("Could not reach GitHub Releases: {e}")),
            };
        }
    };

    if resp.status().as_u16() == 404 {
        return UpdateCheckResult {
            status: "up-to-date".to_string(),
            current_version: current,
            latest_version: None,
            release_name: None,
            release_notes: None,
            published_at: None,
            release_url: Some(format!("https://github.com/{repo}/releases")),
            download_url: None,
            asset_name: None,
            package_kind: preferred.to_string(),
            can_self_update,
            error: None,
        };
    }

    if !resp.status().is_success() {
        return UpdateCheckResult {
            status: "error".to_string(),
            current_version: current,
            latest_version: None,
            release_name: None,
            release_notes: None,
            published_at: None,
            release_url: None,
            download_url: None,
            asset_name: None,
            package_kind: preferred.to_string(),
            can_self_update,
            error: Some(format!("GitHub API returned HTTP {}", resp.status().as_u16())),
        };
    }

    let release: GithubRelease = match resp.json().await {
        Ok(r) => r,
        Err(e) => {
            return UpdateCheckResult {
                status: "error".to_string(),
                current_version: current,
                latest_version: None,
                release_name: None,
                release_notes: None,
                published_at: None,
                release_url: None,
                download_url: None,
                asset_name: None,
                package_kind: preferred.to_string(),
            can_self_update,
                error: Some(format!("Invalid release payload: {e}")),
            };
        }
    };

    if release.draft || release.prerelease {
        return UpdateCheckResult {
            status: "up-to-date".to_string(),
            current_version: current,
            latest_version: None,
            release_name: None,
            release_notes: None,
            published_at: None,
            release_url: Some(release.html_url),
            download_url: None,
            asset_name: None,
            package_kind: preferred.to_string(),
            can_self_update,
            error: None,
        };
    }

    let latest_clean = release
        .tag_name
        .trim()
        .trim_start_matches(['v', 'V'])
        .to_string();
    let available = is_newer_version(&current, &latest_clean);
    let (best_asset, matched_kind) = pick_best_asset(&release.assets, preferred);

    UpdateCheckResult {
        status: if available {
            "available".to_string()
        } else {
            "up-to-date".to_string()
        },
        current_version: current,
        latest_version: Some(latest_clean),
        release_name: release.name.filter(|s| !s.trim().is_empty()),
        release_notes: release.body.filter(|s| !s.trim().is_empty()),
        published_at: release.published_at,
        release_url: Some(release.html_url.clone()),
        download_url: best_asset
            .map(|a| a.browser_download_url.clone())
            .or(Some(release.html_url)),
        asset_name: best_asset.map(|a| a.name.clone()),
        package_kind: matched_kind.to_string(),
        can_self_update,
        error: None,
    }
}

pub fn open_https_url(url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://github.com/")
        || trimmed.starts_with("https://objects.githubusercontent.com/")
        || trimmed.starts_with("https://release-assets.githubusercontent.com/"))
    {
        return Err("Refusing to open untrusted external URL".to_string());
    }

    #[cfg(target_os = "windows")]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        let mut c = std::process::Command::new("cmd");
        c.args(["/C", "start", "", trimmed]);
        c.creation_flags(0x08000000);
        c
    };
    #[cfg(target_os = "macos")]
    let mut cmd = {
        let mut c = std::process::Command::new("open");
        c.arg(trimmed);
        c
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut cmd = {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(trimmed);
        c
    };

    cmd.spawn()
        .map_err(|e| format!("Failed launching browser: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_semver_comparison() {
        assert!(is_newer_version("0.1.0", "0.2.0"));
        assert!(is_newer_version("0.1.0", "v0.1.1"));
        assert!(is_newer_version("0.9.9", "1.0.0"));
        assert!(is_newer_version("0.2.0-beta.1", "0.2.0"));
        assert!(!is_newer_version("0.2.0", "0.2.0"));
        assert!(!is_newer_version("0.2.0", "0.1.9"));
        assert!(!is_newer_version("1.0.0", "1.0.0-rc.1"));
    }
}
