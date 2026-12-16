use std::collections::hash_map::RandomState;
use std::collections::HashMap;
use std::hash::{BuildHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use tokio::fs::File;
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt, SeekFrom};
use tokio::net::{TcpListener, TcpStream};
use tokio::process::ChildStdin;
use tokio::sync::{Mutex, RwLock};

use crate::ffmpeg::new_ffmpeg_command;

pub fn generate_session_token() -> String {
    let mut parts = String::with_capacity(64);
    for i in 0..4u64 {
        let mut h = RandomState::new().build_hasher();
        i.hash(&mut h);
        std::process::id().hash(&mut h);
        if let Ok(d) = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) {
            d.as_nanos().hash(&mut h);
        }
        parts.push_str(&format!("{:016x}", h.finish()));
    }
    parts
}

fn allowed_cors_origin(origin: Option<&str>) -> &'static str {
    match origin {
        Some("http://localhost:1420") => "http://localhost:1420",
        Some("http://127.0.0.1:1420") => "http://127.0.0.1:1420",
        Some("tauri://localhost") => "tauri://localhost",
        Some("http://tauri.localhost") => "http://tauri.localhost",
        Some("https://tauri.localhost") => "https://tauri.localhost",
        _ => "http://tauri.localhost",
    }
}

pub struct ExportPipes {
    pub stdin_map: Mutex<HashMap<String, Arc<Mutex<ChildStdin>>>>,
}

impl ExportPipes {
    pub fn new() -> Self {
        Self {
            stdin_map: Mutex::new(HashMap::new()),
        }
    }

    pub async fn insert(&self, job_id: String, stdin: ChildStdin) {
        let mut guard = self.stdin_map.lock().await;
        guard.insert(job_id, Arc::new(Mutex::new(stdin)));
    }

    pub async fn get(&self, job_id: &str) -> Option<Arc<Mutex<ChildStdin>>> {
        let guard = self.stdin_map.lock().await;
        guard.get(job_id).cloned()
    }

    pub async fn remove(&self, job_id: &str) -> Option<Arc<Mutex<ChildStdin>>> {
        let mut guard = self.stdin_map.lock().await;
        guard.remove(job_id)
    }
}

pub struct MediaServerState {
    pub allowed_roots: RwLock<Vec<PathBuf>>,
    pub export_pipes: Arc<ExportPipes>,
    pub auth_token: String,
}

impl MediaServerState {
    pub fn new(initial_root: PathBuf, export_pipes: Arc<ExportPipes>, auth_token: String) -> Self {
        Self {
            allowed_roots: RwLock::new(vec![initial_root]),
            export_pipes,
            auth_token,
        }
    }

    pub async fn set_root(&self, root: PathBuf) {
        let canonical = std::fs::canonicalize(&root).unwrap_or(root);
        let mut roots = self.allowed_roots.write().await;
        if !roots.contains(&canonical) {
            roots.push(canonical);
        }
    }

    pub async fn is_path_allowed(&self, requested: &Path) -> bool {
        let Ok(canonical) = std::fs::canonicalize(requested) else {
            return false;
        };
        let roots = self.allowed_roots.read().await;
        roots.iter().any(|root| {
            let canon_root = std::fs::canonicalize(root).unwrap_or_else(|_| root.clone());
            canonical.starts_with(&canon_root)
        })
    }
}

pub async fn start_media_server(state: Arc<MediaServerState>) -> std::io::Result<u16> {
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let port = listener.local_addr()?.port();

    tokio::spawn(async move {
        loop {
            let Ok((stream, _)) = listener.accept().await else {
                continue;
            };
            let st = Arc::clone(&state);
            tokio::spawn(async move {
                let _ = handle_connection(stream, st).await;
            });
        }
    });

    Ok(port)
}

async fn handle_connection(
    mut stream: TcpStream,
    state: Arc<MediaServerState>,
) -> std::io::Result<()> {
    // Read HTTP headers up to \r\n\r\n
    let mut header_buf = Vec::with_capacity(4096);
    let mut tmp = [0u8; 2048];
    let header_end;
    loop {
        let n = stream.read(&mut tmp).await?;
        if n == 0 {
            return Ok(());
        }
        header_buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = find_subsequence(&header_buf, b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if header_buf.len() > 65536 {
            send_simple(&mut stream, "413 Payload Too Large", "Headers too large", "http://tauri.localhost").await?;
            return Ok(());
        }
    }

    let header_str = String::from_utf8_lossy(&header_buf[..header_end]);
    let mut lines = header_str.lines();
    let request_line = match lines.next() {
        Some(l) => l,
        None => return Ok(()),
    };
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let raw_target = parts.next().unwrap_or("/");

    let mut headers: HashMap<String, String> = HashMap::new();
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }

    let cors_origin = allowed_cors_origin(headers.get("origin").map(|s| s.as_str()));

    if method == "OPTIONS" {
        let resp = format!(
            "HTTP/1.1 204 No Content\r\n\
             Access-Control-Allow-Origin: {cors_origin}\r\n\
             Vary: Origin\r\n\
             Access-Control-Allow-Methods: GET, HEAD, POST, OPTIONS\r\n\
             Access-Control-Allow-Headers: Content-Type, Range, X-Itar-Token\r\n\
             Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length\r\n\
             Content-Length: 0\r\n\
             Connection: close\r\n\r\n"
        );
        stream.write_all(resp.as_bytes()).await?;
        return Ok(());
    }

    let (path_part, query_part) = raw_target.split_once('?').unwrap_or((raw_target, ""));
    let query = parse_query(query_part);

    // Require per-session secret token on all media & export endpoints
    let provided_token = query
        .get("token")
        .map(|s| s.as_str())
        .or_else(|| headers.get("x-itar-token").map(|s| s.as_str()));
    if provided_token != Some(state.auth_token.as_str()) {
        send_simple(&mut stream, "401 Unauthorized", "Invalid or missing session token", cors_origin).await?;
        return Ok(());
    }

    if method == "POST" && path_part == "/export/frame" {
        let content_length: usize = headers
            .get("content-length")
            .and_then(|v| v.parse().ok())
            .unwrap_or(0);
        let Some(job_id) = query.get("job") else {
            send_simple(&mut stream, "400 Bad Request", "Missing job", cors_origin).await?;
            return Ok(());
        };
        let Some(pipe_arc) = state.export_pipes.get(job_id).await else {
            send_simple(&mut stream, "404 Not Found", "Export job not found", cors_origin).await?;
            return Ok(());
        };

        let mut body = Vec::with_capacity(content_length);
        let extra = &header_buf[header_end..];
        let take_extra = extra.len().min(content_length);
        body.extend_from_slice(&extra[..take_extra]);

        while body.len() < content_length {
            let remaining = content_length - body.len();
            let mut chunk = vec![0u8; remaining.min(65536)];
            let n = stream.read(&mut chunk).await?;
            if n == 0 {
                break;
            }
            body.extend_from_slice(&chunk[..n]);
        }

        let mut stdin = pipe_arc.lock().await;
        if let Err(e) = stdin.write_all(&body).await {
            send_simple(
                &mut stream,
                "500 Internal Server Error",
                &format!("Pipe write failed: {e}"),
                cors_origin,
            )
            .await?;
            return Ok(());
        }
        send_simple(&mut stream, "200 OK", "ok", cors_origin).await?;
        return Ok(());
    }

    if method == "GET" && path_part == "/video-stream" {
        let Some(raw_path) = query.get("path") else {
            send_simple(&mut stream, "400 Bad Request", "Missing path", cors_origin).await?;
            return Ok(());
        };
        let requested = PathBuf::from(raw_path);
        let Ok(canonical) = std::fs::canonicalize(&requested) else {
            send_simple(&mut stream, "404 Not Found", "File not found", cors_origin).await?;
            return Ok(());
        };

        if !state.is_path_allowed(&canonical).await || !canonical.is_file() {
            send_simple(&mut stream, "403 Forbidden", "Access denied", cors_origin).await?;
            return Ok(());
        }

        let start_sec: f64 = query
            .get("start")
            .and_then(|v| v.parse::<f64>().ok())
            .unwrap_or(0.0_f64)
            .max(0.0);
        let rate: f64 = query
            .get("rate")
            .and_then(|v| v.parse::<f64>().ok())
            .unwrap_or(1.0_f64)
            .clamp(0.25, 4.0);
        let max_w: u32 = query
            .get("w")
            .and_then(|v| v.parse::<u32>().ok())
            .unwrap_or(640)
            .clamp(128, 1920);
        let fps: u32 = query
            .get("fps")
            .and_then(|v| v.parse::<u32>().ok())
            .unwrap_or(24)
            .clamp(8, 30);

        let mut cmd = new_ffmpeg_command("ffmpeg");
        cmd.kill_on_drop(true);
        cmd.args([
            "-v",
            "error",
            "-readrate",
            &format!("{rate:.3}"),
            "-stream_loop",
            "-1",
            "-ss",
            &format!("{start_sec:.3}"),
            "-i",
        ]);
        cmd.arg(&canonical);
        cmd.args([
            "-an",
            "-vf",
            &format!("scale='min({max_w},iw)':-2,fps={fps}"),
            "-f",
            "mpjpeg",
            "-q:v",
            "4",
            "pipe:1",
        ]);
        cmd.stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());

        let Ok(mut child) = cmd.spawn() else {
            send_simple(
                &mut stream,
                "500 Internal Server Error",
                "Failed starting video stream",
                cors_origin,
            )
            .await?;
            return Ok(());
        };
        let Some(mut stdout) = child.stdout.take() else {
            let _ = child.kill().await;
            return Ok(());
        };

        let resp_hdr = format!(
            "HTTP/1.1 200 OK\r\n\
             Content-Type: multipart/x-mixed-replace; boundary=ffmpeg\r\n\
             Cache-Control: no-store, no-cache\r\n\
             Access-Control-Allow-Origin: {cors_origin}\r\n\
             Vary: Origin\r\n\
             Connection: close\r\n\r\n"
        );
        if stream.write_all(resp_hdr.as_bytes()).await.is_err() {
            let _ = child.kill().await;
            return Ok(());
        }

        let mut buf = vec![0u8; 32768];
        loop {
            match stdout.read(&mut buf).await {
                Ok(0) => break,
                Ok(n) => {
                    if stream.write_all(&buf[..n]).await.is_err() {
                        break;
                    }
                }
                Err(_) => break,
            }
        }

        let _ = child.kill().await;
        let _ = child.wait().await;
        return Ok(());
    }

    if method == "GET" && path_part == "/video-frame" {
        let Some(raw_path) = query.get("path") else {
            send_simple(&mut stream, "400 Bad Request", "Missing path", cors_origin).await?;
            return Ok(());
        };
        let requested = PathBuf::from(raw_path);
        let Ok(canonical) = std::fs::canonicalize(&requested) else {
            send_simple(&mut stream, "404 Not Found", "File not found", cors_origin).await?;
            return Ok(());
        };

        if !state.is_path_allowed(&canonical).await || !canonical.is_file() {
            send_simple(&mut stream, "403 Forbidden", "Access denied", cors_origin).await?;
            return Ok(());
        }

        let t_sec: f64 = query
            .get("t")
            .and_then(|v| v.parse::<f64>().ok())
            .unwrap_or(0.0_f64)
            .max(0.0);
        let max_w: Option<u32> = query.get("w").and_then(|v| v.parse().ok());

        let jpg_bytes = extract_video_frame_jpeg(&canonical, t_sec, max_w).await;
        match jpg_bytes {
            Ok(bytes) if !bytes.is_empty() => {
                let resp_hdr = format!(
                    "HTTP/1.1 200 OK\r\n\
                     Content-Type: image/jpeg\r\n\
                     Content-Length: {}\r\n\
                     Access-Control-Allow-Origin: {cors_origin}\r\n\
                     Vary: Origin\r\n\
                     Cache-Control: public, max-age=60\r\n\
                     Connection: close\r\n\r\n",
                    bytes.len()
                );
                stream.write_all(resp_hdr.as_bytes()).await?;
                stream.write_all(&bytes).await?;
            }
            _ => {
                send_simple(
                    &mut stream,
                    "500 Internal Server Error",
                    "Frame extract failed",
                    cors_origin,
                )
                .await?;
            }
        }
        return Ok(());
    }

    if (method == "GET" || method == "HEAD") && path_part == "/file" {
        let is_head = method == "HEAD";
        let Some(raw_path) = query.get("path") else {
            send_simple(&mut stream, "400 Bad Request", "Missing path", cors_origin).await?;
            return Ok(());
        };
        let requested = PathBuf::from(raw_path);
        let Ok(canonical) = std::fs::canonicalize(&requested) else {
            send_simple(&mut stream, "404 Not Found", "File not found", cors_origin).await?;
            return Ok(());
        };

        if !state.is_path_allowed(&canonical).await || !canonical.is_file() {
            send_simple(&mut stream, "403 Forbidden", "Access denied", cors_origin).await?;
            return Ok(());
        }

        let Ok(mut file) = File::open(&canonical).await else {
            send_simple(&mut stream, "404 Not Found", "Cannot open file", cors_origin).await?;
            return Ok(());
        };
        let meta = file.metadata().await?;
        let file_len = meta.len();
        let mime = guess_mime(&canonical);

        if let Some(range_hdr) = headers.get("range") {
            if let Some((start, end)) = parse_range(range_hdr, file_len) {
                let chunk_len = end - start + 1;
                file.seek(SeekFrom::Start(start)).await?;
                let resp_hdr = format!(
                    "HTTP/1.1 206 Partial Content\r\n\
                     Content-Type: {mime}\r\n\
                     Content-Length: {chunk_len}\r\n\
                     Content-Range: bytes {start}-{end}/{file_len}\r\n\
                     Accept-Ranges: bytes\r\n\
                     Access-Control-Allow-Origin: {cors_origin}\r\n\
                     Vary: Origin\r\n\
                     Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length\r\n\
                     Cache-Control: no-cache\r\n\
                     Connection: close\r\n\r\n"
                );
                stream.write_all(resp_hdr.as_bytes()).await?;
                if !is_head {
                    copy_exact_len(&mut file, &mut stream, chunk_len).await?;
                }
                return Ok(());
            }
        }

        let resp_hdr = format!(
            "HTTP/1.1 200 OK\r\n\
             Content-Type: {mime}\r\n\
             Content-Length: {file_len}\r\n\
             Accept-Ranges: bytes\r\n\
             Access-Control-Allow-Origin: {cors_origin}\r\n\
             Vary: Origin\r\n\
             Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length\r\n\
             Cache-Control: no-cache\r\n\
             Connection: close\r\n\r\n"
        );
        stream.write_all(resp_hdr.as_bytes()).await?;
        if !is_head {
            copy_exact_len(&mut file, &mut stream, file_len).await?;
        }
        return Ok(());
    }

    send_simple(&mut stream, "404 Not Found", "Not found", cors_origin).await?;
    Ok(())
}

async fn extract_video_frame_jpeg(
    path: &Path,
    t_sec: f64,
    max_w: Option<u32>,
) -> std::io::Result<Vec<u8>> {
    let run_once = |seek_t: f64| {
        let path_buf = path.to_path_buf();
        async move {
            let mut cmd = new_ffmpeg_command("ffmpeg");
            cmd.args(["-v", "error", "-ss", &format!("{seek_t:.3}"), "-i"]);
            cmd.arg(&path_buf);
            cmd.args(["-frames:v", "1"]);
            if let Some(w) = max_w {
                let clamped = w.clamp(64, 2160);
                cmd.args(["-vf", &format!("scale='min({clamped},iw)':-2")]);
            }
            cmd.args(["-f", "image2", "-vcodec", "mjpeg", "-q:v", "2", "pipe:1"]);
            let out = cmd.output().await?;
            Ok::<Vec<u8>, std::io::Error>(out.stdout)
        }
    };

    let bytes = run_once(t_sec).await?;
    if !bytes.is_empty() || t_sec <= 0.01 {
        return Ok(bytes);
    }
    // Fallback to frame 0 if requested timestamp exceeded clip duration
    run_once(0.0).await
}

async fn copy_exact_len(
    file: &mut File,
    stream: &mut TcpStream,
    mut remaining: u64,
) -> std::io::Result<()> {
    let mut buf = vec![0u8; 65536];
    while remaining > 0 {
        let to_read = (remaining as usize).min(buf.len());
        let n = file.read(&mut buf[..to_read]).await?;
        if n == 0 {
            break;
        }
        stream.write_all(&buf[..n]).await?;
        remaining -= n as u64;
    }
    Ok(())
}

async fn send_simple(
    stream: &mut TcpStream,
    status: &str,
    body: &str,
    cors_origin: &str,
) -> std::io::Result<()> {
    let resp = format!(
        "HTTP/1.1 {status}\r\n\
         Content-Type: text/plain; charset=utf-8\r\n\
         Content-Length: {}\r\n\
         Access-Control-Allow-Origin: {cors_origin}\r\n\
         Vary: Origin\r\n\
         Connection: close\r\n\r\n{body}",
        body.len()
    );
    stream.write_all(resp.as_bytes()).await
}

fn find_subsequence(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack.windows(needle.len()).position(|w| w == needle)
}

fn parse_query(q: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for pair in q.split('&') {
        if pair.is_empty() {
            continue;
        }
        let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
        let dk = percent_encoding::percent_decode_str(k)
            .decode_utf8_lossy()
            .into_owned();
        let dv = percent_encoding::percent_decode_str(v)
            .decode_utf8_lossy()
            .into_owned();
        map.insert(dk, dv);
    }
    map
}

fn parse_range(header: &str, file_len: u64) -> Option<(u64, u64)> {
    if file_len == 0 {
        return None;
    }
    let range = header.strip_prefix("bytes=")?;
    let first = range.split(',').next()?.trim();
    let (start_s, end_s) = first.split_once('-')?;
    if start_s.is_empty() {
        let suffix: u64 = end_s.parse().ok()?;
        let start = file_len.saturating_sub(suffix);
        Some((start, file_len - 1))
    } else {
        let start: u64 = start_s.parse().ok()?;
        if start >= file_len {
            return None;
        }
        let end = if end_s.is_empty() {
            file_len - 1
        } else {
            end_s.parse::<u64>().ok()?.min(file_len - 1)
        };
        if end < start {
            return None;
        }
        Some((start, end))
    }
}

fn guess_mime(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "mkv" => "video/x-matroska",
        "mp3" => "audio/mpeg",
        "m4a" | "aac" => "audio/mp4",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "flac" => "audio/flac",
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "otf" => "font/otf",
        "ttf" => "font/ttf",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "json" => "application/json",
        "srt" | "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    #[tokio::test]
    async fn test_media_server_enforces_session_token() {
        let tmp_dir = std::env::temp_dir().join(format!("itar_test_{}", std::process::id()));
        let _ = std::fs::create_dir_all(&tmp_dir);
        let sample = tmp_dir.join("hello.txt");
        std::fs::write(&sample, b"hello itar").expect("write sample");

        let token = "test_secret_token_123".to_string();
        let state = Arc::new(MediaServerState::new(
            tmp_dir.clone(),
            Arc::new(ExportPipes::new()),
            token.clone(),
        ));
        let port = start_media_server(state).await.expect("bind");

        let encoded = percent_encoding::utf8_percent_encode(
            &sample.to_string_lossy(),
            percent_encoding::NON_ALPHANUMERIC,
        )
        .to_string();

        // 1. Without token -> 401 Unauthorized
        let mut s1 = TcpStream::connect(("127.0.0.1", port)).await.expect("connect");
        let req1 = format!(
            "GET /file?path={encoded} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
        );
        s1.write_all(req1.as_bytes()).await.expect("write");
        let mut resp1 = Vec::new();
        s1.read_to_end(&mut resp1).await.expect("read");
        assert!(String::from_utf8_lossy(&resp1).starts_with("HTTP/1.1 401 Unauthorized"));

        // 2. With valid token -> 200 OK
        let mut s2 = TcpStream::connect(("127.0.0.1", port)).await.expect("connect");
        let req2 = format!(
            "GET /file?path={encoded}&token={token} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
        );
        s2.write_all(req2.as_bytes()).await.expect("write");
        let mut resp2 = Vec::new();
        s2.read_to_end(&mut resp2).await.expect("read");
        let split = find_subsequence(&resp2, b"\r\n\r\n").expect("http headers");
        let hdr = String::from_utf8_lossy(&resp2[..split]);
        let body = &resp2[split + 4..];
        assert!(hdr.starts_with("HTTP/1.1 200 OK"), "bad hdr: {hdr}");
        assert_eq!(body, b"hello itar");

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }
}
