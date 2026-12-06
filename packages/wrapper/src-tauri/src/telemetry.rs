use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Manager, Runtime};

use crate::native_error::NativeError;

const OPT_OUT_FILE: &str = "error-reports-off";

static REPORTS_ENABLED: AtomicBool = AtomicBool::new(true);

#[cfg(feature = "sentry")]
fn reports_enabled() -> bool {
    REPORTS_ENABLED.load(Ordering::Relaxed)
}

fn opted_out_in(dir: &Path) -> bool {
    dir.join(OPT_OUT_FILE).exists()
}

#[cfg(target_os = "macos")]
fn config_base() -> Option<PathBuf> {
    let home = std::env::var_os("HOME")?;

    Some(PathBuf::from(home).join("Library/Application Support"))
}

#[cfg(windows)]
fn config_base() -> Option<PathBuf> {
    std::env::var_os("APPDATA").map(PathBuf::from)
}

#[cfg(target_os = "linux")]
fn config_base() -> Option<PathBuf> {
    let xdg = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute());

    xdg.or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config")))
}

#[cfg(mobile)]
fn config_base() -> Option<PathBuf> {
    None
}

pub fn load_early(identifier: &str) {
    if let Some(base) = config_base() {
        let opted_out = opted_out_in(&base.join(identifier));

        REPORTS_ENABLED.store(!opted_out, Ordering::Relaxed);
    }
}

pub fn setup<R: Runtime>(app: &AppHandle<R>) {
    if let Ok(dir) = app.path().app_config_dir() {
        REPORTS_ENABLED.store(!opted_out_in(&dir), Ordering::Relaxed);
    }
}

#[tauri::command]
pub fn set_error_reports<R: Runtime>(app: AppHandle<R>, enabled: bool) -> Result<(), NativeError> {
    REPORTS_ENABLED.store(enabled, Ordering::Relaxed);

    let dir = app
        .path()
        .app_config_dir()
        .map_err(|error| NativeError::failed(error.to_string()))?;

    let flag = dir.join(OPT_OUT_FILE);

    if enabled {
        return match std::fs::remove_file(&flag) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => {
                Err(NativeError::failed(error.to_string()))
            }
            _ => Ok(()),
        };
    }

    std::fs::create_dir_all(&dir)
        .and_then(|()| std::fs::write(&flag, b""))
        .map_err(|error| NativeError::failed(error.to_string()))
}

#[cfg(feature = "sentry")]
pub fn init_sentry() -> Option<sentry::ClientInitGuard> {
    use std::sync::Arc;

    if !reports_enabled() {
        return None;
    }

    let dsn = std::env::var("SENTRY_DSN")
        .ok()
        .or_else(|| option_env!("SENTRY_DSN").map(str::to_owned))?;

    let environment = if cfg!(debug_assertions) {
        "development"
    } else {
        "production"
    };

    Some(sentry::init((
        dsn,
        sentry::ClientOptions {
            release: sentry::release_name!(),
            environment: Some(environment.into()),
            before_send: Some(Arc::new(|event| reports_enabled().then_some(event))),
            before_breadcrumb: Some(Arc::new(|crumb| reports_enabled().then_some(crumb))),
            ..Default::default()
        },
    )))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opt_out_follows_the_flag_file() {
        let dir = std::env::temp_dir().join(format!("colibri-telemetry-{}", std::process::id()));

        std::fs::create_dir_all(&dir).unwrap();
        assert!(!opted_out_in(&dir));

        std::fs::write(dir.join(OPT_OUT_FILE), b"").unwrap();
        assert!(opted_out_in(&dir));

        std::fs::remove_dir_all(&dir).unwrap();
    }
}
