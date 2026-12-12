#[cfg(not(target_os = "linux"))]
use tauri::webview::{NewWindowFeatures, NewWindowResponse};
#[cfg(not(target_os = "linux"))]
use tauri::Url;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::native_error::NativeError;
use crate::AppRuntime;

const LABEL_PREFIX: &str = "popout-";
const MAX_LABEL_LEN: usize = 64;
const MIN_WIDTH: f64 = 320.0;
const MIN_HEIGHT: f64 = 180.0;
const DEFAULT_TITLE: &str = "Colibri";

pub fn is_popout(label: &str) -> bool {
    label.starts_with(LABEL_PREFIX)
        && label.len() <= MAX_LABEL_LEN
        && label
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-')
}

#[cfg(not(target_os = "linux"))]
pub fn attach<'a>(
    builder: WebviewWindowBuilder<'a, AppRuntime, AppHandle<AppRuntime>>,
    app: &AppHandle<AppRuntime>,
) -> WebviewWindowBuilder<'a, AppRuntime, AppHandle<AppRuntime>> {
    let app = app.clone();

    builder.on_new_window(move |url, features| open(&app, url, features))
}

pub fn close_all(app: &AppHandle<AppRuntime>) {
    for (label, window) in app.webview_windows() {
        if is_popout(&label) {
            let _ = window.destroy();
        }
    }
}

#[tauri::command]
pub fn popout_fullscreen(
    app: AppHandle<AppRuntime>,
    label: String,
    fullscreen: Option<bool>,
) -> Result<bool, NativeError> {
    if !is_popout(&label) {
        return Err(NativeError::invalid_request("not a popout window"));
    }

    let window = app
        .get_webview_window(&label)
        .ok_or_else(|| NativeError::invalid_request("the popout window is closed"))?;

    if let Some(next) = fullscreen {
        window
            .set_fullscreen(next)
            .map_err(|e| NativeError::failed(e.to_string()))?;
    }

    window
        .is_fullscreen()
        .map_err(|e| NativeError::failed(e.to_string()))
}

fn builder<'a>(
    app: &'a AppHandle<AppRuntime>,
    label: String,
    url: WebviewUrl,
) -> WebviewWindowBuilder<'a, AppRuntime, AppHandle<AppRuntime>> {
    WebviewWindowBuilder::new(app, label, url)
        .title(DEFAULT_TITLE)
        .min_inner_size(MIN_WIDTH, MIN_HEIGHT)
        .on_document_title_changed(|window, title| {
            if !title.is_empty() {
                let _ = window.set_title(&title);
            }
        })
}

#[cfg(target_os = "linux")]
#[tauri::command]
pub async fn popout_prepare(
    app: AppHandle<AppRuntime>,
    label: String,
    width: f64,
    height: f64,
) -> Result<(), NativeError> {
    if !is_popout(&label) {
        return Err(NativeError::invalid_request("not a popout window"));
    }

    if app.get_webview_window(&label).is_some() {
        return Err(NativeError::invalid_request("the popout window already exists"));
    }

    let url = format!("about:blank#{label}")
        .parse()
        .map_err(|_| NativeError::invalid_request("invalid popout label"))?;

    builder(&app, label, WebviewUrl::External(url))
        .inner_size(width.max(MIN_WIDTH), height.max(MIN_HEIGHT))
        .build()
        .map_err(|e| NativeError::failed(e.to_string()))?;

    Ok(())
}

#[cfg(not(target_os = "linux"))]
fn popout_label(url: &Url) -> Option<String> {
    if url.scheme() != "about" || url.path() != "blank" || url.query().is_some() {
        return None;
    }

    url.fragment()
        .filter(|label| is_popout(label))
        .map(str::to_string)
}

#[cfg(not(target_os = "linux"))]
fn open(
    app: &AppHandle<AppRuntime>,
    url: Url,
    features: NewWindowFeatures,
) -> NewWindowResponse<AppRuntime> {
    let Some(label) = popout_label(&url) else {
        return NewWindowResponse::Deny;
    };

    if app.get_webview_window(&label).is_some() {
        return NewWindowResponse::Deny;
    }

    let built = builder(app, label, WebviewUrl::External(url))
        .window_features(features)
        .build();

    match built {
        Ok(window) => NewWindowResponse::Create { window },
        Err(error) => {
            diag!("could not open a popout window: {error}");

            NewWindowResponse::Deny
        }
    }
}
