use tauri::{AppHandle, Manager, ResourceId, Runtime, Webview};
use tauri_plugin_updater::Update;

use crate::native_error::{NativeError, NativeErrorCode};

#[tauri::command]
pub fn update_installs_on_restart() -> bool {
    installs_on_restart()
}

#[tauri::command]
pub async fn update_stage<R: Runtime>(
    webview: Webview<R>,
    rid: ResourceId,
) -> Result<(), NativeError> {
    if !installs_on_restart() {
        return Err(NativeError::new(
            NativeErrorCode::Unsupported,
            "this install applies updates in the background",
        ));
    }
    let update: Update = webview
        .resources_table()
        .get::<Update>(rid)
        .map_err(|error| NativeError::invalid_request(error.to_string()))?
        .as_ref()
        .clone();
    let bytes = update
        .download(|_, _| {}, || {})
        .await
        .map_err(|error| NativeError::failed(error.to_string()))?;
    let folder = webview
        .app_handle()
        .path()
        .app_cache_dir()
        .map_err(|error| NativeError::failed(error.to_string()))?
        .join("updates");
    staging::stage(update, &bytes, &folder).map_err(|error| NativeError::failed(error.to_string()))
}

#[cfg(target_os = "linux")]
#[tauri::command]
pub fn update_take_failure<R: Runtime>(app: AppHandle<R>) -> Option<staging::InstallFailure> {
    let cache = app.path().app_cache_dir().ok()?;

    staging::take_failure(&cache)
}

#[cfg(not(target_os = "linux"))]
#[tauri::command]
pub fn update_take_failure() -> Option<()> {
    None
}

#[cfg(target_os = "linux")]
pub fn discard_stale<R: Runtime>(app: &AppHandle<R>) {
    if let Ok(cache) = app.path().app_cache_dir() {
        staging::discard(&cache.join("updates"));
    }
}

#[tauri::command]
pub fn restart_app<R: Runtime>(app: AppHandle<R>) {
    #[cfg(target_os = "linux")]
    {
        let env = app.env();
        match tauri::process::current_binary(&env) {
            Ok(program) => {
                staging::plan_relaunch(program, env.args_os.into_iter().skip(1).collect());
                app.exit(0);
                return;
            }
            Err(error) => diag!("could not resolve the binary to relaunch: {error}"),
        }
    }
    app.request_restart();
}

#[cfg(target_os = "linux")]
pub fn after_exit() {
    staging::after_exit();
}

#[cfg(target_os = "linux")]
fn installs_on_restart() -> bool {
    use tauri::utils::config::BundleType;
    matches!(
        tauri::utils::platform::bundle_type(),
        Some(BundleType::Deb | BundleType::Rpm)
    )
}

#[cfg(not(target_os = "linux"))]
fn installs_on_restart() -> bool {
    false
}

#[cfg(target_os = "linux")]
mod staging {
    use std::ffi::OsString;
    use std::fs::{self, OpenOptions};
    use std::io::{self, Write};
    use std::os::unix::fs::OpenOptionsExt;
    use std::path::{Path, PathBuf};
    use std::process::{Command, Output, Stdio};
    use std::sync::Mutex;

    use serde::{Deserialize, Serialize};
    use sha2::{Digest, Sha256};
    use tauri::utils::config::BundleType;
    use tauri_plugin_updater::Update;

    const FAILURE_FILE: &str = "update-failure.json";
    const DETAIL_LINES: usize = 4;
    const DETAIL_CHARS: usize = 600;
    const PKEXEC_DISMISSED: i32 = 126;
    const PKEXEC_NOT_AUTHORIZED: i32 = 127;

    #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
    #[serde(rename_all = "camelCase")]
    pub enum FailureReason {
        Dismissed,
        NotAuthorized,
        Failed,
    }

    #[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
    #[serde(rename_all = "camelCase")]
    pub struct InstallFailure {
        pub version: String,
        pub reason: FailureReason,
        pub detail: String,
    }

    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    enum Package {
        Rpm,
        Deb,
    }

    impl Package {
        fn current() -> Option<Self> {
            match tauri::utils::platform::bundle_type() {
                Some(BundleType::Rpm) => Some(Self::Rpm),
                Some(BundleType::Deb) => Some(Self::Deb),
                _ => None,
            }
        }

        fn extension(self) -> &'static str {
            match self {
                Self::Rpm => "rpm",
                Self::Deb => "deb",
            }
        }

        fn install_args(self, file: &Path) -> Vec<OsString> {
            let mut args: Vec<OsString> = match self {
                Self::Rpm => vec!["rpm".into(), "-U".into(), "--nosignature".into()],
                Self::Deb => vec!["dpkg".into(), "-i".into()],
            };

            args.push(file.into());

            args
        }
    }

    struct Staged {
        update: Update,
        package: Package,
        folder: PathBuf,
        file: PathBuf,
        digest: [u8; 32],
    }

    struct Relaunch {
        program: PathBuf,
        args: Vec<OsString>,
    }

    static STAGED: Mutex<Option<Staged>> = Mutex::new(None);
    static RELAUNCH: Mutex<Option<Relaunch>> = Mutex::new(None);

    fn take<T>(slot: &Mutex<Option<T>>) -> Option<T> {
        slot.lock().ok().and_then(|mut value| value.take())
    }

    fn digest_of(bytes: &[u8]) -> [u8; 32] {
        Sha256::digest(bytes).into()
    }

    fn failure_path(cache: &Path) -> PathBuf {
        cache.join(FAILURE_FILE)
    }

    pub fn discard(folder: &Path) {
        if let Err(error) = fs::remove_dir_all(folder) {
            if error.kind() != io::ErrorKind::NotFound {
                diag!("could not remove {}: {error}", folder.display());
            }
        }
    }

    pub fn stage(update: Update, bytes: &[u8], folder: &Path) -> io::Result<()> {
        let package = Package::current().ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::Unsupported,
                "this install is not a deb or rpm package",
            )
        })?;

        if let Ok(mut staged) = STAGED.lock() {
            staged.take();
        }

        discard(folder);
        fs::create_dir_all(folder)?;

        let file = folder.join(format!(
            "colibri-social-{}.{}",
            update.version,
            package.extension()
        ));

        OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&file)?
            .write_all(bytes)?;

        let staged = Staged {
            update,
            package,
            folder: folder.to_path_buf(),
            file,
            digest: digest_of(bytes),
        };

        if let Ok(mut slot) = STAGED.lock() {
            *slot = Some(staged);
        }

        Ok(())
    }

    pub fn plan_relaunch(program: PathBuf, args: Vec<OsString>) {
        if let Ok(mut relaunch) = RELAUNCH.lock() {
            *relaunch = Some(Relaunch { program, args });
        }
    }

    fn detail_from(stderr: &[u8]) -> String {
        let text = String::from_utf8_lossy(stderr);
        let lines: Vec<&str> = text
            .lines()
            .map(str::trim)
            .filter(|line| !line.is_empty())
            .collect();
        let tail = lines[lines.len().saturating_sub(DETAIL_LINES)..].join("\n");

        tail.chars().take(DETAIL_CHARS).collect()
    }

    fn classify(output: &Output) -> Option<(FailureReason, String)> {
        if output.status.success() {
            return None;
        }

        let reason = match output.status.code() {
            Some(PKEXEC_DISMISSED) => FailureReason::Dismissed,
            Some(PKEXEC_NOT_AUTHORIZED) => FailureReason::NotAuthorized,
            _ => FailureReason::Failed,
        };

        Some((reason, detail_from(&output.stderr)))
    }

    fn install(staged: &Staged) -> Option<(FailureReason, String)> {
        let bytes = match fs::read(&staged.file) {
            Ok(bytes) => bytes,
            Err(error) => return Some((FailureReason::Failed, error.to_string())),
        };

        if digest_of(&bytes) != staged.digest {
            return Some((
                FailureReason::Failed,
                "the downloaded update changed on disk".into(),
            ));
        }

        let output = Command::new("pkexec")
            .args(staged.package.install_args(&staged.file))
            .stdin(Stdio::null())
            .output();

        match output {
            Ok(output) => classify(&output),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Some((
                FailureReason::NotAuthorized,
                "pkexec is not installed".into(),
            )),
            Err(error) => Some((FailureReason::Failed, error.to_string())),
        }
    }

    fn record_failure(cache: &Path, failure: &InstallFailure) {
        let written = serde_json::to_vec(failure)
            .map_err(io::Error::other)
            .and_then(|json| fs::write(failure_path(cache), json));

        if let Err(error) = written {
            diag!("could not record the failed update: {error}");
        }
    }

    pub fn take_failure(cache: &Path) -> Option<InstallFailure> {
        let path = failure_path(cache);
        let json = fs::read(&path).ok()?;

        if let Err(error) = fs::remove_file(&path) {
            diag!("could not remove {}: {error}", path.display());
        }

        serde_json::from_slice(&json).ok()
    }

    pub fn after_exit() {
        let Some(relaunch) = take(&RELAUNCH) else {
            return;
        };

        if let Some(staged) = take(&STAGED) {
            let version = staged.update.version.clone();

            match install(&staged) {
                None => diag!("installed update {version}"),
                Some((reason, detail)) => {
                    diag!(
                        "could not install update {version} ({reason:?}), relaunching the current version: {detail}"
                    );

                    if let Some(cache) = staged.folder.parent() {
                        record_failure(
                            cache,
                            &InstallFailure {
                                version,
                                reason,
                                detail,
                            },
                        );
                    }
                }
            }

            discard(&staged.folder);
        }

        crate::linux_cef::release_instance_socket();

        if let Err(error) = Command::new(&relaunch.program).args(&relaunch.args).spawn() {
            diag!("could not relaunch {}: {error}", relaunch.program.display());
        }
    }

    #[cfg(test)]
    mod tests {
        use std::os::unix::process::ExitStatusExt;
        use std::process::ExitStatus;

        use super::*;

        fn output(code: i32, stderr: &str) -> Output {
            Output {
                status: ExitStatus::from_raw(code << 8),
                stdout: Vec::new(),
                stderr: stderr.as_bytes().to_vec(),
            }
        }

        fn scratch(name: &str) -> PathBuf {
            let folder =
                std::env::temp_dir().join(format!("colibri-{name}-{}", std::process::id()));

            fs::create_dir_all(&folder).unwrap();

            folder
        }

        #[test]
        fn digest_detects_changed_bytes() {
            assert_eq!(digest_of(b"package"), digest_of(b"package"));
            assert_ne!(digest_of(b"package"), digest_of(b"packagf"));
        }

        #[test]
        fn discard_ignores_a_missing_folder() {
            let folder =
                std::env::temp_dir().join(format!("colibri-missing-{}", std::process::id()));

            discard(&folder);
            assert!(!folder.exists());
        }

        #[test]
        fn rpm_installs_without_a_gpg_check() {
            let args = Package::Rpm.install_args(Path::new("/cache/update.rpm"));

            assert_eq!(args, ["rpm", "-U", "--nosignature", "/cache/update.rpm"]);
        }

        #[test]
        fn deb_installs_with_dpkg() {
            let args = Package::Deb.install_args(Path::new("/cache/update.deb"));

            assert_eq!(args, ["dpkg", "-i", "/cache/update.deb"]);
        }

        #[test]
        fn pkexec_exit_codes_map_to_reasons() {
            assert_eq!(classify(&output(0, "")), None);
            assert_eq!(
                classify(&output(126, "")).map(|(reason, _)| reason),
                Some(FailureReason::Dismissed)
            );
            assert_eq!(
                classify(&output(127, "")).map(|(reason, _)| reason),
                Some(FailureReason::NotAuthorized)
            );
            assert_eq!(
                classify(&output(1, "")).map(|(reason, _)| reason),
                Some(FailureReason::Failed)
            );
        }

        #[test]
        fn detail_keeps_the_last_stderr_lines() {
            let stderr = "one\n\ntwo\nthree\nfour\nfive\n";

            assert_eq!(detail_from(stderr.as_bytes()), "two\nthree\nfour\nfive");
        }

        #[test]
        fn failure_round_trips_once() {
            let cache = scratch("failure");

            let failure = InstallFailure {
                version: "1.2.3".into(),
                reason: FailureReason::Failed,
                detail: "error: package not signed".into(),
            };

            record_failure(&cache, &failure);
            assert_eq!(take_failure(&cache), Some(failure));
            assert_eq!(take_failure(&cache), None);

            discard(&cache);
        }
    }
}

#[cfg(not(target_os = "linux"))]
mod staging {
    use std::io;
    use std::path::Path;

    use tauri_plugin_updater::Update;

    pub fn stage(_update: Update, _bytes: &[u8], _folder: &Path) -> io::Result<()> {
        Ok(())
    }
}
