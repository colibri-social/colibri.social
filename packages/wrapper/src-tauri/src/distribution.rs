use serde::Serialize;
use tauri::{AppHandle, Runtime};

use crate::native_error::NativeError;

#[derive(Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DistributionChannel {
    Store,
    Direct,
}

impl DistributionChannel {
    fn from_store(store: bool) -> Self {
        if store {
            Self::Store
        } else {
            Self::Direct
        }
    }
}

#[cfg(any(windows, test))]
fn is_store_package_path(path: &std::path::Path) -> bool {
    path.components().any(|component| {
        component
            .as_os_str()
            .to_string_lossy()
            .eq_ignore_ascii_case("WindowsApps")
    })
}

#[cfg(target_os = "macos")]
async fn detect<R: Runtime>(_app: &AppHandle<R>) -> Result<DistributionChannel, NativeError> {
    Ok(DistributionChannel::from_store(!cfg!(feature = "updater")))
}

#[cfg(windows)]
async fn detect<R: Runtime>(_app: &AppHandle<R>) -> Result<DistributionChannel, NativeError> {
    let exe = std::env::current_exe().map_err(|error| NativeError::failed(error.to_string()))?;

    Ok(DistributionChannel::from_store(is_store_package_path(&exe)))
}

#[cfg(target_os = "linux")]
async fn detect<R: Runtime>(_app: &AppHandle<R>) -> Result<DistributionChannel, NativeError> {
    Ok(DistributionChannel::Direct)
}

#[cfg(target_os = "android")]
const PLAY_STORE_PACKAGE: &str = "com.android.vending";

#[cfg(target_os = "android")]
async fn detect<R: Runtime>(app: &AppHandle<R>) -> Result<DistributionChannel, NativeError> {
    use jni::objects::{JString, JValue};

    let installer = crate::android_jni::on_worker(app, move |env, activity| {
        let result = (|| -> jni::errors::Result<Option<String>> {
            let sdk = env
                .get_static_field("android/os/Build$VERSION", "SDK_INT", "I")?
                .i()?;

            let manager = env
                .call_method(
                    activity,
                    "getPackageManager",
                    "()Landroid/content/pm/PackageManager;",
                    &[],
                )?
                .l()?;

            let package = env
                .call_method(activity, "getPackageName", "()Ljava/lang/String;", &[])?
                .l()?;

            let installer = if sdk >= 30 {
                let source = env
                    .call_method(
                        &manager,
                        "getInstallSourceInfo",
                        "(Ljava/lang/String;)Landroid/content/pm/InstallSourceInfo;",
                        &[JValue::Object(&package)],
                    )?
                    .l()?;

                env.call_method(
                    &source,
                    "getInstallingPackageName",
                    "()Ljava/lang/String;",
                    &[],
                )?
                .l()?
            } else {
                env.call_method(
                    &manager,
                    "getInstallerPackageName",
                    "(Ljava/lang/String;)Ljava/lang/String;",
                    &[JValue::Object(&package)],
                )?
                .l()?
            };

            if installer.is_null() {
                return Ok(None);
            }

            let installer = JString::from(installer);
            let name: String = env.get_string(&installer)?.into();

            Ok(Some(name))
        })();

        result.map_err(|error| crate::android_jni::clear_exception(env, error))
    })
    .await?;

    Ok(DistributionChannel::from_store(
        installer.as_deref() == Some(PLAY_STORE_PACKAGE),
    ))
}

#[cfg(target_os = "ios")]
async fn detect<R: Runtime>(app: &AppHandle<R>) -> Result<DistributionChannel, NativeError> {
    use tauri::Manager;
    use tauri_plugin_keyboard_inset::Distribution;

    let source = app
        .state::<Distribution<R>>()
        .install_source()
        .await
        .map_err(|error| NativeError::failed(error.to_string()))?;

    Ok(DistributionChannel::from_store(source.store))
}

#[tauri::command]
pub async fn distribution_channel<R: Runtime>(
    app: AppHandle<R>,
) -> Result<DistributionChannel, NativeError> {
    detect(&app).await
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::{is_store_package_path, DistributionChannel};

    #[test]
    fn finds_store_packages_by_install_folder() {
        assert!(is_store_package_path(Path::new(
            "/Program Files/WindowsApps/ColibriSocial_0.7.4.0_x64/colibri.exe"
        )));
        assert!(is_store_package_path(Path::new(
            "/program files/windowsapps/colibri/colibri.exe"
        )));
        assert!(!is_store_package_path(Path::new(
            "/Users/louis/AppData/Local/Colibri Social/colibri.exe"
        )));
        assert!(!is_store_package_path(Path::new(
            "/Users/louis/scoop/apps/colibri-social/current/colibri.exe"
        )));
    }

    #[test]
    fn maps_store_flags_to_channels() {
        assert_eq!(
            DistributionChannel::from_store(true),
            DistributionChannel::Store
        );
        assert_eq!(
            DistributionChannel::from_store(false),
            DistributionChannel::Direct
        );
    }
}
