use tauri::{AppHandle, Manager, Runtime, menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem}, tray::TrayIconBuilder};

pub fn system_tray<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()>
{
    let banner = MenuItemBuilder::with_id("banner", "Colibri Social").enabled(false).build(app)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let show = MenuItemBuilder::with_id("show", "Show").build(app)?;
    let hide = MenuItemBuilder::with_id("hide", "Hide").build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Quit Colibri").build(app)?;
    println!("Printing Assets:");
    for asset in app.asset_resolver().iter() {
        println!("{asset:?}")
    }
    let menu = MenuBuilder::new(app).items(&[&banner, &separator, &show, &hide, &separator, &quit]).build()?;
    let _tray = TrayIconBuilder::new()
        .menu(&menu)
        .icon(app.default_window_icon().unwrap().clone())
        .on_menu_event(move |app, event| {
            let _ = match event.id().as_ref() {
                "show" => show_window(app),
                "hide" => hide_window(app),
                "quit" => {
                    app.exit(0);
                    Ok(())
                }
                _ => Ok(())
            };
        })
        .build(app)?;

    Ok(())
}

pub fn show_window<R: Runtime>(app: &AppHandle<R>) -> Result<(), tauri::Error> {
	#[cfg(target_os = "macos")]
	{
		use tauri::ActivationPolicy;
		let _ = app.set_activation_policy(ActivationPolicy::Regular);
	}

	let window = app.get_webview_window("main").ok_or_else(|| tauri::Error::WebviewNotFound)?;
	window.show().and_then(|_| window.set_focus())
}

pub fn hide_window<R: Runtime>(app: &AppHandle<R>) -> Result<(), tauri::Error> {
	let window = app.get_webview_window("main").ok_or_else(|| tauri::Error::WebviewNotFound)?;
	window.hide()?;

	#[cfg(target_os = "macos")]
	{
		use tauri::ActivationPolicy;
		let _ = app.set_activation_policy(ActivationPolicy::Accessory);
	}

	Ok(())
}
