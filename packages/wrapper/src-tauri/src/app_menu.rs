use tauri::menu::{Menu, MenuEvent, MenuItem, MenuItemKind, PredefinedMenuItem};
use tauri::{AppHandle, Emitter, Runtime};

const SETTINGS_ID: &str = "colibri-open-settings";
const SETTINGS_EVENT: &str = "colibri-open-settings";
const SETTINGS_POSITION: usize = 1;

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let menu = Menu::default(app)?;
    let settings = MenuItem::with_id(app, SETTINGS_ID, "Settings...", true, Some("CmdOrCtrl+,"))?;
    let separator = PredefinedMenuItem::separator(app)?;
    if let Some(MenuItemKind::Submenu(app_menu)) = menu.items()?.into_iter().next() {
        app_menu.insert_items(&[&separator, &settings], SETTINGS_POSITION)?;
    }
    Ok(menu)
}

pub fn handle<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    if event.id() != SETTINGS_ID {
        return;
    }
    if let Err(error) = crate::desktop_settings::show_window(app) {
        diag!("showing the window from the menu failed: {error}");
    }
    if let Err(error) = app.emit(SETTINGS_EVENT, ()) {
        diag!("opening settings from the menu failed: {error}");
    }
}
