use std::{
    fs::create_dir_all,
    path::PathBuf,
    sync::{Mutex, OnceLock},
};

use serde::{Deserialize, Serialize};
use tauri::{
    image::Image,
    menu::{CheckMenuItem, IconMenuItem, MenuBuilder, MenuItemBuilder, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Listener, Manager, Runtime, Window,
};

use crate::quit_guard;

const WINDOW_DESKTOP_SETTINGS_EVENT: &str = "colibri-desktop-settings";
static DESKTOP_SETTINGS_CACHE: OnceLock<Mutex<Option<DesktopSettings>>> = OnceLock::new();

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSettings {
    #[serde(alias = "close_to_tray")]
    pub close_to_tray: bool,
}

impl Default for DesktopSettings {
    fn default() -> Self {
        Self {
            close_to_tray: false,
        }
    }
}

pub fn system_tray<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let banner = IconMenuItem::with_id(
        app,
        "banner",
        "Open Colibri",
        true,
        app.default_window_icon().cloned(),
        None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(app)?;

    let settings = get_desktop_settings(app).unwrap_or(DesktopSettings::default());

    let toggle = CheckMenuItem::with_id(
        app,
        "toggle",
        "Close to tray",
        true,
        settings.close_to_tray,
        None::<&str>,
    )?;
    let menu_toggle = toggle.clone();
    let settings_toggle = toggle.clone();
    app.listen(WINDOW_DESKTOP_SETTINGS_EVENT, move |event| {
        if let Ok(settings) = serde_json::from_str::<DesktopSettings>(event.payload()) {
            if let Err(error) = settings_toggle.set_checked(settings.close_to_tray) {
                eprintln!("failed to sync the tray toggle: {error}");
            }
        }
    });

    let quit = MenuItemBuilder::with_id("quit", "Quit").build(app)?;

    let menu = MenuBuilder::new(app)
        .items(&[&banner, &separator, &toggle, &separator, &quit])
        .build()?;
    #[allow(unused_mut)] // Mutable needed for macos build
    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .icon(Image::from_bytes(include_bytes!(
            "../icons/tray-44x44.png"
        ))?)
        .on_menu_event(move |app, event| {
            let _: Result<(), tauri::Error> = match event.id().as_ref() {
                "banner" => show_window(app),
                "toggle" => {
                    if let Ok(checked) = menu_toggle.is_checked() {
                        if let Ok(mut settings) = get_desktop_settings(app) {
                            settings.close_to_tray = checked;
                            let _ = set_desktop_settings(app, settings);
                        }
                    }
                    Ok(())
                }
                "quit" => {
                    quit_guard::hold(app);
                    Ok(())
                }
                _ => Ok(()),
            };
        });
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    {
        builder = builder
            .show_menu_on_left_click(false)
            .on_tray_icon_event(|icon, event| {
                use tauri::tray::{MouseButton, TrayIconEvent};

                match event {
                    TrayIconEvent::Click {
                        button: MouseButton::Left,
                        ..
                    } => {
                        if let Err(e) = show_window(icon.app_handle()) {
                            eprintln!("Failed to show the main window! {e}")
                        }
                    }
                    _ => (),
                }
            })
    }
    #[cfg(target_os = "macos")]
    {
        builder = builder.icon_as_template(true);
    }

    builder.build(app)?;

    Ok(())
}

fn get_desktop_settings<R: Runtime>(app: &AppHandle<R>) -> Result<DesktopSettings, tauri::Error> {
    if let Ok(guard) = DESKTOP_SETTINGS_CACHE
        .get_or_init(|| Mutex::new(None))
        .lock()
    {
        if let Some(settings) = guard.as_ref() {
            return Ok(settings.clone());
        }
    }

    let config_path = get_config_path(app)?;

    let exist_check = match std::fs::exists(&config_path) {
        Ok(x) => x,
        Err(e) => return Err(tauri::Error::from(e)),
    };

    if !exist_check {
        let settings = DesktopSettings::default();
        update_cache(settings.clone());
        return Ok(settings);
    }

    match std::fs::read_to_string(&config_path)
        .map_err(tauri::Error::from)
        .and_then(|x| serde_json::from_str::<DesktopSettings>(&x).map_err(tauri::Error::from))
    {
        Ok(x) => {
            update_cache(x.clone());
            Ok(x)
        }
        Err(e) => {
            eprintln!("WARNING: Desktop Settings file could not be read: {e}");
            set_desktop_settings(app, DesktopSettings::default())?;
            Ok(DesktopSettings::default())
        }
    }
}

fn update_cache(settings: DesktopSettings) {
    if let Ok(mut guard) = DESKTOP_SETTINGS_CACHE
        .get_or_init(|| Mutex::new(None))
        .lock()
    {
        *guard = Some(settings.clone())
    }
}

fn set_desktop_settings<R: Runtime>(
    app: &AppHandle<R>,
    settings: DesktopSettings,
) -> Result<(), tauri::Error> {
    let config_path = get_config_path(app)?;

    let json = match serde_json::to_string(&settings) {
        Ok(x) => x,
        Err(e) => return Err(tauri::Error::from(e)),
    };

    if let Err(e) = std::fs::write(config_path, json) {
        return Err(tauri::Error::from(e));
    }

    update_cache(settings.clone());
    app.emit(WINDOW_DESKTOP_SETTINGS_EVENT, settings)?;

    Ok(())
}

fn get_config_path<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, tauri::Error> {
    let mut config_path = app.path().app_config_dir()?.clone();

    if !config_path.exists() {
        create_dir_all(&config_path).map_err(|e| tauri::Error::from(e))?;
    }

    config_path.push("desktop-settings");
    config_path.set_extension("json");
    Ok(config_path)
}

pub fn show_window<R: Runtime>(app: &AppHandle<R>) -> Result<(), tauri::Error> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| tauri::Error::WebviewNotFound)?;

    // MacOS needs windows to be unminimized before set_focus() works properly
    if window.is_minimized().unwrap_or(false) {
        let _ = window.unminimize();
    }

    window.show()?;
    window.set_focus()
}

pub fn hide_window<R: Runtime>(app: &AppHandle<R>) -> Result<(), tauri::Error> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| tauri::Error::WebviewNotFound)?;
    window.hide()?;

    Ok(())
}

pub fn should_close_window<R: Runtime>(window: &Window<R>) -> bool {
    if let Ok(settings) = get_desktop_settings(window.app_handle()) {
        settings.close_to_tray && window.label() == "main"
    } else {
        false
    }
}

// Tauri Commands
#[tauri::command]
pub fn desktop_get_settings<R: Runtime>(
    app: AppHandle<R>,
) -> Result<DesktopSettings, tauri::Error> {
    get_desktop_settings(&app)
}

#[tauri::command]
pub fn desktop_set_settings<R: Runtime>(
    app: AppHandle<R>,
    settings: DesktopSettings,
) -> Result<(), tauri::Error> {
    set_desktop_settings(&app, settings)
}
