use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_http::reqwest;

use crate::native_error::NativeError;

#[cfg(target_os = "android")]
mod android;
pub mod persist;

const FALLBACK_NAME: &str = "download";
const FALLBACK_TYPE: &str = "application/octet-stream";
const STAGING_FOLDER: &str = "downloads";

static STAGED_COUNT: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, PartialEq, Eq, serde::Serialize)]
pub struct SavedFile {
    name: String,
    r#type: String,
    destination: Option<String>,
    reveal: Option<String>,
}

struct Staged {
    dir: PathBuf,
    file: PathBuf,
}

impl Staged {
    fn rename(&mut self, name: &str) -> Result<(), NativeError> {
        let file = self.dir.join(name);
        if file != self.file {
            std::fs::rename(&self.file, &file).map_err(failed)?;
            self.file = file;
        }
        Ok(())
    }
}

impl Drop for Staged {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

pub fn safe_name(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            c if c.is_control() => '-',
            c => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_start_matches('.').trim();
    if trimmed.is_empty() {
        FALLBACK_NAME.to_string()
    } else {
        trimmed.chars().take(180).collect()
    }
}

fn valid_mime(raw: &str) -> Option<String> {
    let value = raw.split(';').next()?.trim().to_ascii_lowercase();
    let mut parts = value.splitn(2, '/');
    let valid = |part: Option<&str>| {
        part.is_some_and(|part| {
            !part.is_empty()
                && part
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || "!#$&^_.+-".contains(c))
        })
    };
    if valid(parts.next()) && valid(parts.next()) {
        Some(value)
    } else {
        None
    }
}

pub fn resolve_mime(requested: Option<&str>, header: Option<&str>) -> String {
    let specific = |value: Option<&str>| {
        value
            .and_then(valid_mime)
            .filter(|value| value != FALLBACK_TYPE)
    };
    specific(requested)
        .or_else(|| specific(header))
        .unwrap_or_else(|| FALLBACK_TYPE.to_string())
}

fn extension_for(mime: &str) -> Option<&'static str> {
    Some(match mime {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/gif" => "gif",
        "image/webp" => "webp",
        "image/avif" => "avif",
        "video/mp4" => "mp4",
        "video/webm" => "webm",
        "video/quicktime" => "mov",
        "audio/mpeg" => "mp3",
        "audio/mp4" => "m4a",
        "audio/aac" => "aac",
        "audio/ogg" => "ogg",
        "audio/wav" => "wav",
        "audio/flac" => "flac",
        "application/pdf" => "pdf",
        "application/zip" => "zip",
        "text/plain" => "txt",
        _ => return None,
    })
}

fn has_extension(name: &str) -> bool {
    name.rsplit_once('.').is_some_and(|(stem, extension)| {
        !stem.is_empty()
            && (2..=5).contains(&extension.len())
            && extension.chars().all(|c| c.is_ascii_alphanumeric())
    })
}

pub fn file_name(raw: Option<&str>, mime: &str) -> String {
    let name = safe_name(raw.unwrap_or_default());
    match extension_for(mime) {
        Some(extension) if !has_extension(&name) => format!("{name}.{extension}"),
        _ => name,
    }
}

pub fn parse_source(raw: &str) -> Result<reqwest::Url, NativeError> {
    let url = reqwest::Url::parse(raw)
        .map_err(|_| NativeError::invalid_request("the download link is not valid"))?;
    match url.scheme() {
        "https" | "http" => Ok(url),
        _ => Err(NativeError::invalid_request(
            "only web links can be downloaded",
        )),
    }
}

fn failed(error: impl std::fmt::Display) -> NativeError {
    NativeError::failed(error.to_string())
}

fn stage<R: Runtime>(app: &AppHandle<R>, name: &str) -> Result<Staged, NativeError> {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_nanos())
        .unwrap_or_default();
    let count = STAGED_COUNT.fetch_add(1, Ordering::Relaxed);
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(failed)?
        .join(STAGING_FOLDER)
        .join(format!("{stamp}-{count}"));
    std::fs::create_dir_all(&dir).map_err(failed)?;
    let file = dir.join(name);
    Ok(Staged { dir, file })
}

const PROGRESS_STEPS: u64 = 100;

#[derive(Clone, serde::Serialize)]
pub struct DownloadProgress {
    received: u64,
    total: Option<u64>,
}

fn progress_sender(channel: Channel<DownloadProgress>) -> impl FnMut(usize, Option<u64>) {
    let mut last_step = None;
    move |received, total| {
        let received = received as u64;
        let step = total
            .filter(|total| *total > 0)
            .map_or(received >> 20, |total| {
                received.min(total) * PROGRESS_STEPS / total
            });
        if last_step == Some(step) {
            return;
        }
        last_step = Some(step);
        let _ = channel.send(DownloadProgress { received, total });
    }
}

async fn download_reporting(
    url: reqwest::Url,
    target: &Path,
    mut report: impl FnMut(usize, Option<u64>),
) -> Result<Option<String>, NativeError> {
    let mut response = reqwest::Client::builder()
        .user_agent(crate::USER_AGENT)
        .build()
        .map_err(failed)?
        .get(url)
        .send()
        .await
        .map_err(failed)?;
    let status = response.status();
    if !status.is_success() {
        return Err(NativeError::failed(format!(
            "the download failed with status {status}"
        )));
    }
    let header = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .map(str::to_string);
    let length = response.content_length();
    let mut output = std::io::BufWriter::new(std::fs::File::create(target).map_err(failed)?);
    let mut total = 0usize;
    while let Some(chunk) = response.chunk().await.map_err(failed)? {
        output.write_all(&chunk).map_err(failed)?;
        total += chunk.len();
        report(total, length);
    }
    output.flush().map_err(failed)?;
    if total == 0 {
        return Err(NativeError::invalid_request("the file is empty"));
    }
    Ok(header)
}

#[tauri::command]
pub async fn save_url<R: Runtime>(
    app: AppHandle<R>,
    url: String,
    name: Option<String>,
    r#type: Option<String>,
    on_progress: Channel<DownloadProgress>,
) -> Result<Option<SavedFile>, NativeError> {
    let source = parse_source(&url)?;
    let requested = r#type.as_deref().and_then(valid_mime);
    let staging_mime = resolve_mime(requested.as_deref(), None);
    let mut staged = stage(&app, &file_name(name.as_deref(), &staging_mime))?;
    let header = download_reporting(source, &staged.file, progress_sender(on_progress)).await?;
    let mime = resolve_mime(requested.as_deref(), header.as_deref());
    if mime != staging_mime {
        staged.rename(&file_name(name.as_deref(), &mime))?;
    }
    persist::persist(&app, &staged, mime).await
}

#[cfg(desktop)]
const PLAYER_FOLDER: &str = "player";

#[cfg(desktop)]
#[tauri::command]
pub async fn open_media_url<R: Runtime>(
    app: AppHandle<R>,
    url: String,
    name: Option<String>,
    r#type: Option<String>,
    on_progress: Channel<DownloadProgress>,
) -> Result<(), NativeError> {
    let source = parse_source(&url)?;
    let requested = r#type.as_deref().and_then(valid_mime);
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(failed)?
        .join(PLAYER_FOLDER);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).map_err(failed)?;
    let partial = dir.join(".partial");
    let header = download_reporting(source, &partial, progress_sender(on_progress)).await?;
    let mime = resolve_mime(requested.as_deref(), header.as_deref());
    let file = dir.join(file_name(name.as_deref(), &mime));
    std::fs::rename(&partial, &file).map_err(failed)?;
    crate::open_external::open_path(&app, &file)
}

#[cfg(test)]
mod tests {
    use super::{file_name, has_extension, parse_source, resolve_mime, safe_name};
    use crate::native_error::NativeErrorCode;

    #[test]
    fn strips_path_parts_from_names() {
        assert_eq!(safe_name("../../etc/passwd"), "-..-etc-passwd");
        assert_eq!(safe_name("  "), "download");
        assert_eq!(safe_name("photo.png"), "photo.png");
        assert_eq!(safe_name(".hidden.png"), "hidden.png");
    }

    #[test]
    fn prefers_the_requested_type() {
        assert_eq!(
            resolve_mime(Some("video/MP4"), Some("image/png")),
            "video/mp4"
        );
        assert_eq!(
            resolve_mime(Some("application/vnd.ms-excel"), None),
            "application/vnd.ms-excel"
        );
    }

    #[test]
    fn falls_back_to_the_response_type() {
        assert_eq!(
            resolve_mime(
                Some("application/octet-stream"),
                Some("image/png; charset=binary")
            ),
            "image/png"
        );
        assert_eq!(
            resolve_mime(Some("nonsense"), Some("audio/ogg")),
            "audio/ogg"
        );
        assert_eq!(
            resolve_mime(None, Some("text/plain; charset=utf-8")),
            "text/plain"
        );
    }

    #[test]
    fn uses_the_generic_type_when_nothing_is_known() {
        assert_eq!(resolve_mime(None, None), "application/octet-stream");
        assert_eq!(
            resolve_mime(Some("nonsense"), Some("")),
            "application/octet-stream"
        );
    }

    #[test]
    fn detects_extensions() {
        assert!(has_extension("photo.png"));
        assert!(has_extension("clip.webm"));
        assert!(!has_extension("photo"));
        assert!(!has_extension("photo.toolongext"));
        assert!(!has_extension(".png"));
    }

    #[test]
    fn adds_a_missing_extension_from_the_type() {
        assert_eq!(file_name(Some("photo"), "image/jpeg"), "photo.jpg");
        assert_eq!(file_name(Some("photo.png"), "image/jpeg"), "photo.png");
        assert_eq!(file_name(Some("notes"), "application/x-unknown"), "notes");
        assert_eq!(file_name(None, "video/mp4"), "download.mp4");
    }

    #[test]
    fn accepts_only_web_links() {
        assert!(parse_source("https://cdn.example.com/a.png").is_ok());
        assert!(parse_source("http://localhost:5173/a.png").is_ok());
        for raw in ["file:///etc/passwd", "blob:https://x/1", "not a url"] {
            let error = parse_source(raw).expect_err(raw);
            assert_eq!(error.code, NativeErrorCode::InvalidRequest);
        }
    }
}
