use windows::core::{w, PCWSTR};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::{
    MessageBoxW, IDYES, MB_ICONERROR, MB_SETFOREGROUND, MB_YESNO, SW_SHOWNORMAL,
};

pub fn ensure_runtime() -> bool {
    let Err(error) = tauri::webview_version() else {
        return true;
    };

    #[cfg(feature = "sentry")]
    sentry::capture_message(
        &format!("WebView2 runtime unavailable: {error}"),
        sentry::Level::Warning,
    );

    #[cfg(not(feature = "sentry"))]
    let _ = error;

    let choice = unsafe {
        MessageBoxW(
            None,
            w!("Colibri needs the Microsoft Edge WebView2 Runtime, which isn't installed on this PC.\n\nDownload it now? After it's installed, open Colibri again."),
            w!("Colibri can't start"),
            MB_YESNO | MB_ICONERROR | MB_SETFOREGROUND,
        )
    };

    if choice == IDYES {
        unsafe {
            ShellExecuteW(
                None,
                w!("open"),
                w!("https://go.microsoft.com/fwlink/p/?LinkId=2124703"),
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            );
        }
    }

    false
}
