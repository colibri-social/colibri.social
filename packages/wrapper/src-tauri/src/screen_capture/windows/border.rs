use std::sync::OnceLock;

use windows::Graphics::Capture::{
    GraphicsCaptureAccess, GraphicsCaptureAccessKind, GraphicsCaptureSession,
};
use windows::Security::Authorization::AppCapabilityAccess::AppCapabilityAccessStatus;

const BORDERLESS_MIN_BUILD: u32 = 20348;

static ACCESS: OnceLock<String> = OnceLock::new();

fn request_access() -> windows::core::Result<AppCapabilityAccessStatus> {
    GraphicsCaptureAccess::RequestAccessAsync(GraphicsCaptureAccessKind::Borderless)?.join()
}

fn access_label(access: windows::core::Result<AppCapabilityAccessStatus>) -> String {
    match access {
        Ok(AppCapabilityAccessStatus::Allowed) => "allowed".into(),
        Ok(AppCapabilityAccessStatus::DeniedByUser) => "denied_by_user".into(),
        Ok(AppCapabilityAccessStatus::DeniedBySystem) => "denied_by_system".into(),
        Ok(AppCapabilityAccessStatus::NotDeclaredByApp) => "not_declared_by_app".into(),
        Ok(AppCapabilityAccessStatus::UserPromptRequired) => "user_prompt_required".into(),
        Ok(other) => format!("status_{}", other.0),
        Err(error) => format!("request_failed_{:#010x}", error.code().0),
    }
}

pub fn disable(session: &GraphicsCaptureSession) {
    let build = windows_version::OsVersion::current().build;

    if build < BORDERLESS_MIN_BUILD {
        report(build, "unsupported_build", None);
        return;
    }

    let access = ACCESS.get_or_init(|| access_label(request_access()));
    let setter = session.SetIsBorderRequired(false).err();

    report(build, access, setter.as_ref());
}

#[cfg(feature = "sentry")]
fn report(build: u32, access: &str, setter: Option<&windows::core::Error>) {
    static REPORTED: std::sync::Once = std::sync::Once::new();

    if access == "allowed" && setter.is_none() {
        sentry::add_breadcrumb(sentry::Breadcrumb {
            category: Some("capture".into()),
            message: Some(format!("windows capture border removed on build {build}")),
            level: sentry::Level::Info,
            ..Default::default()
        });

        return;
    }

    REPORTED.call_once(|| {
        sentry::with_scope(
            |scope| {
                scope.set_tag("windows.build", build);
                scope.set_tag("capture.borderless_access", access);

                if let Some(error) = setter {
                    scope.set_tag(
                        "capture.set_border_error",
                        format!("{:#010x}", error.code().0),
                    );
                }
            },
            || sentry::capture_message("windows capture border", sentry::Level::Warning),
        );
    });
}

#[cfg(not(feature = "sentry"))]
fn report(_build: u32, _access: &str, _setter: Option<&windows::core::Error>) {}
