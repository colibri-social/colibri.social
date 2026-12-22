use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

#[cfg(target_os = "ios")]
use tauri::{
    plugin::{mobile::PluginInvokeError, PluginHandle},
    Manager,
};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_keyboard_inset);

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_save_file);

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_display_geometry);

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_call_kit);

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_distribution);

#[derive(Debug, serde::Serialize)]
pub struct SaveRequest {
    pub path: String,
    pub name: String,
    pub r#type: String,
}

#[derive(Debug, serde::Deserialize)]
pub struct SavedToDevice {
    pub name: String,
    pub destination: Option<String>,
}

#[cfg(target_os = "ios")]
pub struct SaveFile<R: Runtime>(PluginHandle<R>);

#[cfg(target_os = "ios")]
impl<R: Runtime> SaveFile<R> {
    pub async fn save(&self, request: SaveRequest) -> Result<SavedToDevice, PluginInvokeError> {
        self.0.run_mobile_plugin_async("saveFile", request).await
    }
}

#[derive(Debug, serde::Deserialize)]
pub struct InstallSource {
    pub store: bool,
}

#[cfg(target_os = "ios")]
pub struct Distribution<R: Runtime>(PluginHandle<R>);

#[cfg(target_os = "ios")]
impl<R: Runtime> Distribution<R> {
    pub async fn install_source(&self) -> Result<InstallSource, PluginInvokeError> {
        self.0.run_mobile_plugin_async("isStore", ()).await
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("keyboard-inset")
        .setup(|_app, api| {
            #[cfg(target_os = "ios")]
            api.register_ios_plugin(init_plugin_keyboard_inset)?;
            Ok(())
        })
        .build()
}

pub fn init_display_geometry<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("display-geometry")
        .setup(|_app, _api| {
            #[cfg(target_os = "ios")]
            _api.register_ios_plugin(init_plugin_display_geometry)?;
            Ok(())
        })
        .build()
}

pub fn init_save_file<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("save-file")
        .setup(|_app, _api| {
            #[cfg(target_os = "ios")]
            {
                let handle = _api.register_ios_plugin(init_plugin_save_file)?;
                _app.manage(SaveFile(handle));
            }
            Ok(())
        })
        .build()
}

pub fn init_call_kit<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("call-kit")
        .setup(|_app, api| {
            #[cfg(target_os = "ios")]
            api.register_ios_plugin(init_plugin_call_kit)?;
            Ok(())
        })
        .build()
}

pub fn init_distribution<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("distribution")
        .setup(|_app, _api| {
            #[cfg(target_os = "ios")]
            {
                let handle = _api.register_ios_plugin(init_plugin_distribution)?;
                _app.manage(Distribution(handle));
            }
            Ok(())
        })
        .build()
}
