use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};
use std::thread::JoinHandle;
use std::time::Duration;

use windows::Graphics::Capture::{
    GraphicsCaptureAccess, GraphicsCaptureAccessKind, GraphicsCaptureSession,
};
use windows::Security::Authorization::AppCapabilityAccess::AppCapabilityAccessStatus;
use windows::Win32::UI::Shell::SHQueryUserNotificationState;

use super::item;

const BORDERLESS_MIN_BUILD: u32 = 20348;
const WATCH_INTERVAL: Duration = Duration::from_millis(40);
const REAPPLY_EVERY: u32 = 6;
const REAPPLY_TICKS: u32 = REAPPLY_EVERY * 3;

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

pub fn disable(session: &GraphicsCaptureSession) -> bool {
    let build = windows_version::OsVersion::current().build;

    if build < BORDERLESS_MIN_BUILD {
        report(build, "unsupported_build", None);
        return false;
    }

    let access = ACCESS.get_or_init(|| access_label(request_access()));
    let setter = session.SetIsBorderRequired(false).err();

    report(build, access, setter.as_ref());

    access == "allowed" && setter.is_none()
}

fn presentation_state() -> i32 {
    unsafe { SHQueryUserNotificationState() }
        .map(|state| state.0)
        .unwrap_or(-1)
}

fn remove_again(session: &GraphicsCaptureSession) {
    let _ = session.SetIsBorderRequired(true);
    let _ = session.SetIsBorderRequired(false);
}

fn ticks_after(previous: i32, current: i32, remaining: u32) -> u32 {
    if previous != current {
        REAPPLY_TICKS
    } else {
        remaining.saturating_sub(1)
    }
}

fn reapplies(pending: u32) -> bool {
    pending > 0 && pending % REAPPLY_EVERY == 0
}

pub struct Watcher {
    stopped: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Watcher {
    pub fn stop(mut self) {
        self.stopped.store(true, Ordering::Relaxed);

        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

impl Drop for Watcher {
    fn drop(&mut self) {
        self.stopped.store(true, Ordering::Relaxed);
    }
}

pub fn watch(session: &GraphicsCaptureSession) -> Watcher {
    let stopped = Arc::new(AtomicBool::new(false));
    let flag = stopped.clone();
    let session = session.clone();

    let thread = std::thread::Builder::new()
        .name("capture-border".into())
        .spawn(move || {
            item::join_multithreaded_apartment();

            let mut state = presentation_state();
            let mut remaining = 0;

            while !flag.load(Ordering::Relaxed) {
                std::thread::sleep(WATCH_INTERVAL);

                let current = presentation_state();
                let pending = ticks_after(state, current, remaining);

                if reapplies(pending) {
                    remove_again(&session);
                }

                state = current;
                remaining = pending;
            }
        })
        .ok();

    Watcher { stopped, thread }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_change_of_presentation_state_schedules_repeated_removal() {
        assert_eq!(ticks_after(5, 3, 0), REAPPLY_TICKS);
        assert_eq!(ticks_after(3, 2, 1), REAPPLY_TICKS);
    }

    #[test]
    fn a_steady_state_counts_the_schedule_down_to_nothing() {
        assert_eq!(ticks_after(3, 3, 3), 2);
        assert_eq!(ticks_after(3, 3, 1), 0);
        assert_eq!(ticks_after(3, 3, 0), 0);
    }

    #[test]
    fn the_border_is_removed_at_once_and_twice_more_while_the_schedule_runs() {
        let removals = (0..=REAPPLY_TICKS).filter(|tick| reapplies(*tick)).count();

        assert!(reapplies(REAPPLY_TICKS));
        assert!(!reapplies(REAPPLY_TICKS - 1));
        assert!(!reapplies(0));
        assert_eq!(removals, 3);
    }
}
