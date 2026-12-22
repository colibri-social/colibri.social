use std::path::PathBuf;
use std::sync::atomic::Ordering;

use tauri::{AppHandle, Manager, Runtime};

use super::{failed, SavedFile, Staged, FALLBACK_NAME, STAGED_COUNT};
use crate::native_error::NativeError;

#[cfg(any(desktop, test))]
const REMEMBERED_FILES: usize = 20;

#[cfg(any(desktop, test))]
#[derive(Default)]
pub struct SavedFiles {
    entries: std::sync::Mutex<std::collections::VecDeque<(String, PathBuf)>>,
}

#[cfg(any(desktop, test))]
impl SavedFiles {
    fn remember(&self, path: PathBuf) -> String {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|elapsed| elapsed.as_nanos())
            .unwrap_or_default();
        let id = format!("{stamp}-{}", STAGED_COUNT.fetch_add(1, Ordering::Relaxed));
        let mut entries = self
            .entries
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        entries.push_back((id.clone(), path));
        while entries.len() > REMEMBERED_FILES {
            entries.pop_front();
        }
        id
    }

    fn find(&self, id: &str) -> Option<PathBuf> {
        self.entries
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .iter()
            .find(|(key, _)| key == id)
            .map(|(_, path)| path.clone())
    }
}

#[cfg(desktop)]
#[tauri::command]
pub fn reveal_saved_file<R: Runtime>(app: AppHandle<R>, id: String) -> Result<(), NativeError> {
    use tauri_plugin_opener::OpenerExt;
    let path = app
        .state::<SavedFiles>()
        .find(&id)
        .ok_or_else(|| NativeError::invalid_request("the saved file is unknown"))?;
    if !path.exists() {
        return Err(NativeError::failed("the saved file no longer exists"));
    }
    let revealed = app.opener().reveal_item_in_dir(&path).map_err(failed);
    #[cfg(target_os = "linux")]
    let revealed = revealed.or_else(|_| {
        let folder = path
            .parent()
            .ok_or_else(|| NativeError::failed("the saved file has no folder"))?;
        crate::open_external::open_path(&app, folder)
    });
    revealed
}

fn staged_name(staged: &Staged) -> String {
    staged
        .file
        .file_name()
        .map(|value| value.to_string_lossy().into_owned())
        .unwrap_or_else(|| FALLBACK_NAME.to_string())
}

#[cfg(desktop)]
pub(super) async fn persist<R: Runtime>(
    app: &AppHandle<R>,
    staged: &Staged,
    mime: String,
) -> Result<Option<SavedFile>, NativeError> {
    use tauri_plugin_dialog::DialogExt;
    let name = staged_name(staged);
    let Some(target) = app
        .dialog()
        .file()
        .set_file_name(&name)
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let path = target.into_path().map_err(failed)?;
    if std::fs::rename(&staged.file, &path).is_err() {
        std::fs::copy(&staged.file, &path).map_err(failed)?;
    }
    let saved_name = path
        .file_name()
        .map(|value| value.to_string_lossy().into_owned())
        .unwrap_or(name);
    let reveal = app.state::<SavedFiles>().remember(path);
    Ok(Some(SavedFile {
        name: saved_name,
        r#type: mime,
        destination: None,
        reveal: Some(reveal),
    }))
}

#[cfg(target_os = "android")]
pub(super) async fn persist<R: Runtime>(
    app: &AppHandle<R>,
    staged: &Staged,
    mime: String,
) -> Result<Option<SavedFile>, NativeError> {
    let name = staged_name(staged);
    let source = staged.file.clone();
    let worker_mime = mime.clone();
    let saved = crate::android_jni::on_worker(app, move |env, activity| {
        super::android::save_to_media_store(env, activity, &name, &worker_mime, &source)
    })
    .await?;
    Ok(Some(SavedFile {
        name: saved,
        r#type: mime,
        destination: None,
        reveal: None,
    }))
}

#[cfg(target_os = "ios")]
pub(super) async fn persist<R: Runtime>(
    app: &AppHandle<R>,
    staged: &Staged,
    mime: String,
) -> Result<Option<SavedFile>, NativeError> {
    use crate::native_error::NativeErrorCode;
    use tauri::plugin::mobile::PluginInvokeError;
    use tauri_plugin_keyboard_inset::{SaveFile, SaveRequest};

    let request = SaveRequest {
        path: staged.file.to_string_lossy().into_owned(),
        name: staged_name(staged),
        r#type: mime.clone(),
    };
    match app.state::<SaveFile<R>>().save(request).await {
        Ok(saved) => Ok(Some(SavedFile {
            name: saved.name,
            r#type: mime,
            destination: saved.destination,
            reveal: None,
        })),
        Err(PluginInvokeError::InvokeRejected(rejection)) => {
            let message = rejection.message.unwrap_or_default();
            Err(match rejection.code.as_deref() {
                Some("Cancelled") => NativeError::new(NativeErrorCode::Cancelled, message),
                Some("PermissionDenied") => {
                    NativeError::new(NativeErrorCode::PermissionDenied, message)
                }
                _ => NativeError::failed(message),
            })
        }
        Err(error) => Err(failed(error)),
    }
}

#[cfg(test)]
mod tests {
    use super::{SavedFiles, REMEMBERED_FILES};

    #[test]
    fn finds_remembered_files_by_id() {
        let files = SavedFiles::default();
        let id = files.remember("/tmp/photo.png".into());
        assert_eq!(files.find(&id), Some("/tmp/photo.png".into()));
        assert_eq!(files.find("unknown"), None);
    }

    #[test]
    fn forgets_the_oldest_files_past_the_cap() {
        let files = SavedFiles::default();
        let first = files.remember("/tmp/first.png".into());
        let ids: Vec<String> = (0..REMEMBERED_FILES)
            .map(|index| files.remember(format!("/tmp/{index}.png").into()))
            .collect();
        assert_eq!(files.find(&first), None);
        assert!(ids.iter().all(|id| files.find(id).is_some()));
    }
}
