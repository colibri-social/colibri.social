use tauri::Manager;

macro_rules! diag {
    ($($arg:tt)*) => {{
        use std::io::Write as _;
        let _ = writeln!(std::io::stderr(), $($arg)*);
    }};
}

#[cfg(target_os = "android")]
mod android_jni;
#[cfg(any(target_os = "macos", target_os = "ios"))]
mod apns;
#[cfg(target_os = "macos")]
mod app_menu;
#[cfg(any(target_os = "linux", all(test, unix)))]
mod appimage_env;
#[cfg(target_os = "linux")]
mod cef_profile;
#[cfg(desktop)]
mod desktop_settings;
mod distribution;
#[cfg(target_os = "linux")]
mod linux_cef;
#[cfg(target_os = "macos")]
mod macos_media;
#[cfg(desktop)]
mod notifications;
mod open_external;
#[cfg(desktop)]
mod popout;
mod push;
#[cfg(desktop)]
mod quit_guard;
#[cfg(any(target_os = "android", test))]
mod received_files;
mod save_file;
#[cfg(desktop)]
#[cfg_attr(
    not(any(target_os = "macos", target_os = "windows", target_os = "linux")),
    allow(dead_code)
)]
mod screen_capture;
mod telemetry;
mod time_format;
#[cfg(desktop)]
mod titlebar;
#[cfg(all(desktop, feature = "updater"))]
mod update_restart;
#[cfg(windows)]
mod webview2_check;

#[cfg(target_os = "linux")]
pub type AppRuntime = tauri_runtime_cef::CefRuntime<tauri::EventLoopMessage>;
#[cfg(not(target_os = "linux"))]
pub type AppRuntime = tauri::Wry;

const USER_AGENT: &str = concat!("Colibri/", env!("COLIBRI_VERSION"));

fn build_main_window(app: &tauri::AppHandle<AppRuntime>) -> tauri::Result<()> {
    let Some(config) = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .cloned()
    else {
        return Ok(());
    };

    let builder = tauri::WebviewWindowBuilder::from_config(app, &config)?.user_agent(USER_AGENT);

    #[cfg(all(desktop, not(target_os = "linux")))]
    let builder = popout::attach(builder, app);

    builder.build()?;

    Ok(())
}

#[cfg(desktop)]
const WINDOW_STATE_FLAGS: tauri_plugin_window_state::StateFlags =
    tauri_plugin_window_state::StateFlags::all()
        .difference(tauri_plugin_window_state::StateFlags::DECORATIONS);

pub mod native_error {
    #[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
    pub enum NativeErrorCode {
        Cancelled,
        Unsupported,
        InvalidRequest,
        PermissionDenied,
        Failed,
    }

    #[derive(Debug, serde::Serialize)]
    pub struct NativeError {
        pub code: NativeErrorCode,
        pub message: String,
    }

    impl NativeError {
        pub fn new(code: NativeErrorCode, message: impl Into<String>) -> Self {
            Self {
                code,
                message: message.into(),
            }
        }

        pub fn cancelled() -> Self {
            Self::new(NativeErrorCode::Cancelled, "the sign-in window was closed")
        }

        pub fn unsupported() -> Self {
            Self::new(
                NativeErrorCode::Unsupported,
                "native web authentication is not available on this platform",
            )
        }

        pub fn invalid_request(message: impl Into<String>) -> Self {
            Self::new(NativeErrorCode::InvalidRequest, message)
        }

        pub fn failed(message: impl Into<String>) -> Self {
            Self::new(NativeErrorCode::Failed, message)
        }

        pub fn from_platform_message(message: &str) -> Self {
            match message {
                "canceled" => Self::cancelled(),
                "invalid authorization url" => Self::invalid_request(message),
                _ => Self::failed(message),
            }
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn a_closed_window_is_cancelled_rather_than_a_failure() {
            assert_eq!(
                NativeError::from_platform_message("canceled").code,
                NativeErrorCode::Cancelled
            );
        }

        #[test]
        fn a_bad_url_is_the_callers_mistake() {
            assert_eq!(
                NativeError::from_platform_message("invalid authorization url").code,
                NativeErrorCode::InvalidRequest
            );
        }

        #[test]
        fn anything_else_is_a_failure() {
            assert_eq!(
                NativeError::from_platform_message("authentication failed").code,
                NativeErrorCode::Failed
            );
        }

        #[test]
        fn the_code_serializes_as_its_name() {
            let json = serde_json::to_string(&NativeError::cancelled()).expect("serializes");
            assert!(json.contains("\"code\":\"Cancelled\""), "{json}");
        }
    }
}

#[cfg(any(target_os = "macos", target_os = "ios"))]
mod web_auth {
    use std::ffi::{c_char, c_void, CStr, CString};
    use std::sync::mpsc;

    use crate::native_error::NativeError;

    type WebAuthCallback = extern "C" fn(*const c_char, *const c_char, *mut c_void);

    unsafe extern "C" {
        fn colibri_start_web_auth(
            url: *const c_char,
            scheme: *const c_char,
            callback: WebAuthCallback,
            ctx: *mut c_void,
        );
        fn colibri_cancel_web_auth();
    }

    extern "C" fn on_web_auth_done(url: *const c_char, error: *const c_char, ctx: *mut c_void) {
        let sender = unsafe { Box::from_raw(ctx as *mut mpsc::Sender<Result<String, String>>) };
        let result = if url.is_null() {
            Err(if error.is_null() {
                "authentication failed".to_string()
            } else {
                unsafe { CStr::from_ptr(error) }
                    .to_string_lossy()
                    .into_owned()
            })
        } else {
            Ok(unsafe { CStr::from_ptr(url) }
                .to_string_lossy()
                .into_owned())
        };
        let _ = sender.send(result);
    }

    #[tauri::command]
    pub async fn start_web_auth(url: String, scheme: String) -> Result<String, NativeError> {
        let c_url = CString::new(url).map_err(|e| NativeError::invalid_request(e.to_string()))?;
        let c_scheme =
            CString::new(scheme).map_err(|e| NativeError::invalid_request(e.to_string()))?;
        let (tx, rx) = mpsc::channel::<Result<String, String>>();
        let ctx = Box::into_raw(Box::new(tx)) as *mut c_void;
        unsafe { colibri_start_web_auth(c_url.as_ptr(), c_scheme.as_ptr(), on_web_auth_done, ctx) };
        let outcome = tauri::async_runtime::spawn_blocking(move || {
            rx.recv().unwrap_or(Err("canceled".to_string()))
        })
        .await
        .map_err(|e| NativeError::failed(e.to_string()))?;

        outcome.map_err(|message| NativeError::from_platform_message(&message))
    }

    #[tauri::command]
    pub fn cancel_web_auth() {
        unsafe { colibri_cancel_web_auth() };
    }
}

#[cfg(not(any(target_os = "macos", target_os = "ios")))]
mod web_auth {
    use crate::native_error::NativeError;

    #[tauri::command]
    pub async fn start_web_auth(_url: String, _scheme: String) -> Result<String, NativeError> {
        Err(NativeError::unsupported())
    }

    #[tauri::command]
    pub fn cancel_web_auth() {}
}

#[cfg(all(desktop, feature = "updater"))]
fn updater_disabled() -> bool {
    std::env::var("COLIBRI_DISABLE_UPDATER").is_ok_and(|value| value == "1")
        || std::env::args().any(|arg| arg == "--no-update-check")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    if let linux_cef::Launch::Handled = linux_cef::bootstrap() {
        return;
    }

    let context = tauri::generate_context!();

    telemetry::load_early(&context.config().identifier);

    #[cfg(feature = "sentry")]
    let _sentry = telemetry::init_sentry();

    #[cfg(windows)]
    if !webview2_check::ensure_runtime() {
        return;
    }

    let mut builder = tauri::Builder::<AppRuntime>::new();

    #[cfg(target_os = "ios")]
    {
        builder = builder
            .plugin(tauri_plugin_ios_webview_insets::init())
            .plugin(tauri_plugin_keyboard_inset::init())
            .plugin(tauri_plugin_keyboard_inset::init_save_file())
            .plugin(tauri_plugin_keyboard_inset::init_display_geometry())
            .plugin(tauri_plugin_keyboard_inset::init_call_kit())
            .plugin(tauri_plugin_keyboard_inset::init_distribution());
    }

    // The single-instance plugin must be the first one registered. With the
    // `deep-link` feature it also forwards deep links opened while the app is
    // already running to the deep-link plugin.
    #[cfg(desktop)]
    {
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
                // On Windows and Linux a second launch lands here. macOS normally
                // reuses the running instance and sends `RunEvent::Reopen`
                // instead, but route both through the same restore path.
                if let Err(error) = desktop_settings::show_window(app) {
                    diag!("could not show the main window: {error}");
                }

                #[cfg(any(target_os = "linux", windows))]
                if _argv.len() != 2 {
                    use tauri_plugin_deep_link::DeepLinkExt;
                    if let Some(url) = _argv.iter().find(|arg| {
                        arg.starts_with("social.colibri:")
                            || arg.starts_with("social.colibri.spaces:")
                    }) {
                        app.deep_link()
                            .handle_cli_arguments([String::new(), url.clone()].into_iter());
                    }
                }
            }))
            .plugin(
                tauri_plugin_window_state::Builder::default()
                    .with_state_flags(WINDOW_STATE_FLAGS)
                    .with_filter(|label| !popout::is_popout(label))
                    .build(),
            )
            .plugin(tauri_plugin_dialog::init())
            .manage(titlebar::Titlebar::default())
            .manage(screen_capture::CaptureState::default())
            .manage(save_file::persist::SavedFiles::default());

        #[cfg(feature = "updater")]
        {
            if !updater_disabled() {
                builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
            }
            builder = builder.plugin(tauri_plugin_fs::init());
        }
    }

    #[cfg(target_os = "macos")]
    {
        builder = builder
            .menu(app_menu::build)
            .on_menu_event(app_menu::handle);
    }

    #[cfg(mobile)]
    {
        builder = builder.plugin(tauri_plugin_haptics::init());
    }

    #[cfg(target_os = "android")]
    {
        builder = builder
            .plugin(tauri_plugin_fcm::init())
            .register_asynchronous_uri_scheme_protocol(
                received_files::SCHEME,
                received_files::serve,
            );
    }

    let app = builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![
            web_auth::start_web_auth,
            web_auth::cancel_web_auth,
            save_file::save_url,
            open_external::open_external_url,
            time_format::system_time_format,
            distribution::distribution_channel,
            telemetry::set_error_reports,
            #[cfg(desktop)]
            save_file::open_media_url,
            #[cfg(desktop)]
            save_file::persist::reveal_saved_file,
            #[cfg(any(target_os = "macos", target_os = "ios"))]
            apns::apns_register,
            #[cfg(any(target_os = "macos", target_os = "ios"))]
            apns::apns_remove_delivered,
            #[cfg(target_os = "ios")]
            apns::activation::apns_take_activation,
            push::push_set_live,
            push::push_dismiss_read,
            #[cfg(desktop)]
            titlebar::titlebar_init,
            #[cfg(desktop)]
            titlebar::titlebar_set_snap_rect,
            #[cfg(desktop)]
            titlebar::titlebar_clear_snap_rect,
            #[cfg(desktop)]
            titlebar::titlebar_set_title,
            #[cfg(desktop)]
            titlebar::titlebar_show_system_menu,
            #[cfg(desktop)]
            titlebar::titlebar_set_native_decorations,
            #[cfg(desktop)]
            screen_capture::screen_capture_supported,
            #[cfg(desktop)]
            screen_capture::screen_capture_list_sources,
            #[cfg(desktop)]
            screen_capture::screen_capture_start,
            #[cfg(desktop)]
            screen_capture::screen_capture_start_audio,
            #[cfg(desktop)]
            screen_capture::screen_capture_stop,
            #[cfg(desktop)]
            screen_capture::screen_capture_permission,
            #[cfg(desktop)]
            screen_capture::screen_capture_open_settings,
            #[cfg(desktop)]
            screen_capture::screen_capture_picker,
            #[cfg(desktop)]
            screen_capture::screen_capture_prepare_display,
            #[cfg(desktop)]
            screen_capture::screen_capture_list_audio_apps,
            #[cfg(desktop)]
            notifications::native_notify_supported,
            #[cfg(desktop)]
            notifications::native_notify,
            #[cfg(desktop)]
            notifications::native_notify_dismiss,
            #[cfg(desktop)]
            notifications::native_notify_cache_avatar,
            #[cfg(desktop)]
            notifications::native_notify_take_activation,
            #[cfg(desktop)]
            notifications::native_notify_clear_all,
            #[cfg(desktop)]
            quit_guard::ready_to_exit,
            #[cfg(desktop)]
            desktop_settings::desktop_get_settings,
            #[cfg(desktop)]
            desktop_settings::desktop_set_settings,
            #[cfg(desktop)]
            popout::popout_fullscreen,
            #[cfg(target_os = "linux")]
            popout::popout_prepare,
            #[cfg(all(desktop, feature = "updater"))]
            update_restart::update_installs_on_restart,
            #[cfg(all(desktop, feature = "updater"))]
            update_restart::update_stage,
            #[cfg(all(desktop, feature = "updater"))]
            update_restart::restart_app,
            #[cfg(all(desktop, feature = "updater"))]
            update_restart::update_take_failure
        ])
        .register_uri_scheme_protocol("capture-thumb", |ctx, request| {
            let not_found = || {
                tauri::http::Response::builder()
                    .status(404)
                    .body(Vec::new())
                    .unwrap()
            };

            #[cfg(desktop)]
            {
                use tauri::Manager as _;
                let id = request.uri().path().trim_start_matches('/').to_string();
                let state = ctx.app_handle().state::<screen_capture::CaptureState>();
                if let Some(bytes) = state.thumbnail(&id) {
                    return tauri::http::Response::builder()
                        .header("Content-Type", "image/png")
                        .header("Cache-Control", "no-store")
                        .header("Access-Control-Allow-Origin", "*")
                        .body(bytes)
                        .unwrap();
                }
            }

            #[cfg(not(desktop))]
            let _ = (ctx, request);

            not_found()
        })
        .setup(|app| {
            telemetry::setup(app.handle());
            build_main_window(app.handle())?;

            // Packaged Linux builds (.deb, .rpm, Nix) ship a desktop entry for
            // these schemes, and registering at runtime would override it. Only
            // AppImages and dev builds need it.
            #[cfg(target_os = "linux")]
            let register_deep_links = should_register_deep_links_at_runtime(
                cfg!(debug_assertions),
                std::env::var_os("APPIMAGE").as_deref(),
            );
            #[cfg(windows)]
            let register_deep_links = true;

            #[cfg(any(target_os = "linux", windows))]
            if register_deep_links {
                use tauri_plugin_deep_link::DeepLinkExt;
                if let Err(error) = app.deep_link().register_all() {
                    diag!("deep-link scheme registration failed: {error}");
                }
            }
            #[cfg(target_os = "linux")]
            linux_cef::attach(app.handle());
            #[cfg(all(target_os = "linux", feature = "updater"))]
            update_restart::discard_stale(app.handle());

            #[cfg(desktop)]
            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "macos")]
                macos_media::enable_media(&window);

                titlebar::setup(&window);
            }

            #[cfg(desktop)]
            if let Err(error) = desktop_settings::system_tray(app.handle()) {
                diag!("failed to register system-tray: {error}");
            }

            #[cfg(desktop)]
            notifications::setup(app.handle());

            #[cfg(target_os = "ios")]
            apns::activation::setup(app.handle());

            #[cfg(target_os = "macos")]
            apns::setup();

            #[cfg(target_os = "macos")]
            quit_guard::install_terminate_guard(app.handle());

            Ok(())
        })
        .on_window_event(|_window, _event| {
            #[cfg(desktop)]
            if let tauri::WindowEvent::CloseRequested { api, .. } = _event {
                use crate::desktop_settings::{hide_window, should_close_window};

                // Check for "close to tray"
                if should_close_window(_window) {
                    api.prevent_close();
                    let _ = hide_window(_window.app_handle());
                    return;
                }

                if _window.label() == "main" && !quit_guard::released() {
                    api.prevent_close();
                    quit_guard::hold(_window.app_handle());
                }
            }

            #[cfg(desktop)]
            if let tauri::WindowEvent::Destroyed = _event {
                if _window.label() == "main" {
                    popout::close_all(_window.app_handle());
                }
            }
        })
        .build(context);

    let app = match app {
        Ok(app) => app,
        Err(error) => {
            diag!(
                "Colibri could not start: {error}. Reinstall Colibri, or run the AppImage file itself."
            );

            std::process::exit(1);
        }
    };

    let on_event = |_app: &tauri::AppHandle<AppRuntime>, _event: tauri::RunEvent| {
        // Open from finder, spotlight, etc. on MacOS
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = &_event {
            if let Err(error) = desktop_settings::show_window(_app) {
                diag!("could not reopen the main window: {error}");
            }
        }
        #[cfg(target_os = "linux")]
        if let tauri::RunEvent::ExitRequested { code: Some(_), .. } = &_event {
            use tauri_plugin_window_state::AppHandleExt;
            if let Err(error) = _app.save_window_state(WINDOW_STATE_FLAGS) {
                diag!("could not save the window state: {error}");
            }
        }
        #[cfg(desktop)]
        if let tauri::RunEvent::ExitRequested {
            code: None, api, ..
        } = &_event
        {
            if !quit_guard::released() {
                api.prevent_exit();
                quit_guard::hold(_app);
            }
        }
    };

    #[cfg(all(target_os = "linux", feature = "updater"))]
    {
        app.run_return(on_event);
        update_restart::after_exit();
    }
    #[cfg(not(all(target_os = "linux", feature = "updater")))]
    app.run(on_event);
}

#[cfg(any(target_os = "linux", test))]
fn should_register_deep_links_at_runtime(
    debug_assertions: bool,
    appimage: Option<&std::ffi::OsStr>,
) -> bool {
    debug_assertions || appimage.is_some_and(|value| !value.is_empty())
}

#[cfg(test)]
mod tests {
    use std::ffi::OsStr;

    use super::should_register_deep_links_at_runtime;

    #[test]
    fn registers_deep_links_for_debug_and_appimage_builds() {
        assert!(should_register_deep_links_at_runtime(true, None));
        assert!(should_register_deep_links_at_runtime(
            false,
            Some(OsStr::new("/home/user/Applications/Colibri.AppImage")),
        ));
    }

    #[test]
    fn skips_runtime_deep_link_registration_for_packaged_linux_builds() {
        assert!(!should_register_deep_links_at_runtime(false, None));
        assert!(!should_register_deep_links_at_runtime(
            false,
            Some(OsStr::new("")),
        ));
    }
}
