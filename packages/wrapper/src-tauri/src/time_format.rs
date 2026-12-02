use serde::Serialize;
use tauri::{AppHandle, Runtime};

use crate::native_error::NativeError;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemTimeFormat {
    locale: Option<String>,
    hour12: Option<bool>,
}

#[cfg(any(not(target_os = "android"), test))]
fn language_tag(raw: &str) -> Option<String> {
    let base = raw.split(['@', '.']).next().unwrap_or_default().trim();

    if base.is_empty() || base.eq_ignore_ascii_case("C") || base.eq_ignore_ascii_case("POSIX") {
        return None;
    }

    Some(base.replace('_', "-"))
}

#[cfg(any(target_os = "macos", target_os = "ios"))]
mod platform {
    use std::ffi::{c_char, CStr};

    use super::{language_tag, SystemTimeFormat};

    unsafe extern "C" {
        fn colibri_time_format(hour12: *mut bool) -> *mut c_char;
        fn free(pointer: *mut c_char);
    }

    pub fn read() -> SystemTimeFormat {
        let mut hour12 = false;
        let raw = unsafe { colibri_time_format(&mut hour12) };

        if raw.is_null() {
            return SystemTimeFormat {
                locale: None,
                hour12: Some(hour12),
            };
        }

        let identifier = unsafe { CStr::from_ptr(raw) }
            .to_string_lossy()
            .into_owned();

        unsafe { free(raw) };

        SystemTimeFormat {
            locale: language_tag(&identifier),
            hour12: Some(hour12),
        }
    }
}

#[cfg(windows)]
mod platform {
    use windows::core::PCWSTR;
    use windows::Win32::Globalization::{
        GetLocaleInfoEx, GetUserDefaultLocaleName, LOCALE_SSHORTTIME,
    };

    use super::{language_tag, SystemTimeFormat};

    fn wide(buffer: &[u16], written: i32) -> Option<String> {
        if written <= 1 {
            return None;
        }

        Some(String::from_utf16_lossy(&buffer[..written as usize - 1]))
    }

    pub fn read() -> SystemTimeFormat {
        let mut name = [0u16; 85];
        let mut pattern = [0u16; 80];
        let name_len = unsafe { GetUserDefaultLocaleName(&mut name) };

        let pattern_len =
            unsafe { GetLocaleInfoEx(PCWSTR::null(), LOCALE_SSHORTTIME, Some(&mut pattern)) };

        let hour12 = wide(&pattern, pattern_len)
            .map(|pattern| pattern.contains('h') && !pattern.contains('H'));

        SystemTimeFormat {
            locale: wide(&name, name_len).and_then(|name| language_tag(&name)),
            hour12,
        }
    }
}

#[cfg(target_os = "linux")]
mod platform {
    use super::{language_tag, SystemTimeFormat};

    pub fn read() -> SystemTimeFormat {
        let locale = ["LC_ALL", "LC_TIME", "LANG"]
            .iter()
            .filter_map(|key| std::env::var(key).ok())
            .find(|value| !value.is_empty())
            .and_then(|value| language_tag(&value));

        SystemTimeFormat {
            locale,
            hour12: None,
        }
    }
}

#[cfg(target_os = "android")]
async fn read_android<R: Runtime>(app: &AppHandle<R>) -> Result<SystemTimeFormat, NativeError> {
    use jni::objects::{JString, JValue};

    crate::android_jni::on_activity(app, move |env, activity| {
        let result = (|| -> jni::errors::Result<SystemTimeFormat> {
            let hour24 = env
                .call_static_method(
                    "android/text/format/DateFormat",
                    "is24HourFormat",
                    "(Landroid/content/Context;)Z",
                    &[JValue::Object(activity)],
                )?
                .z()?;

            let locale = env
                .call_static_method(
                    "java/util/Locale",
                    "getDefault",
                    "()Ljava/util/Locale;",
                    &[],
                )?
                .l()?;

            let tag = env
                .call_method(&locale, "toLanguageTag", "()Ljava/lang/String;", &[])?
                .l()?;

            let tag: String = env.get_string(&JString::from(tag))?.into();

            Ok(SystemTimeFormat {
                locale: Some(tag).filter(|tag| !tag.is_empty() && tag != "und"),
                hour12: Some(!hour24),
            })
        })();

        result.map_err(|error| crate::android_jni::clear_exception(env, error))
    })
    .await
}

#[tauri::command]
pub async fn system_time_format<R: Runtime>(
    app: AppHandle<R>,
) -> Result<SystemTimeFormat, NativeError> {
    #[cfg(target_os = "android")]
    {
        read_android(&app).await
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = app;

        Ok(platform::read())
    }
}

#[cfg(test)]
mod tests {
    use super::language_tag;

    #[test]
    fn converts_posix_and_apple_identifiers() {
        assert_eq!(language_tag("en_US.UTF-8").as_deref(), Some("en-US"));
        assert_eq!(language_tag("de_DE@rg=dezzzz").as_deref(), Some("de-DE"));
        assert_eq!(language_tag("en-GB").as_deref(), Some("en-GB"));
        assert_eq!(language_tag("C.UTF-8"), None);
        assert_eq!(language_tag("POSIX"), None);
        assert_eq!(language_tag(""), None);
    }
}
