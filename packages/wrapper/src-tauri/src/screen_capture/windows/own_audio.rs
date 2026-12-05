#[cfg(feature = "sentry")]
use super::sessions::{self, OwnAudioTree};

#[cfg(feature = "sentry")]
pub fn report() {
    let Some(tree) = sessions::current_own_audio_tree() else {
        return;
    };

    let build = windows_version::OsVersion::current().build;

    send(build, tree);
}

#[cfg(not(feature = "sentry"))]
pub fn report() {}

#[cfg(feature = "sentry")]
fn excludable(tree: OwnAudioTree) -> bool {
    tree.webviews_in_tree > 0 && tree.sessions_in_tree > 0
}

#[cfg(feature = "sentry")]
fn send(build: u32, tree: OwnAudioTree) {
    static REPORTED: std::sync::Once = std::sync::Once::new();

    if excludable(tree) {
        sentry::add_breadcrumb(sentry::Breadcrumb {
            category: Some("capture".into()),
            message: Some(format!(
                "colibri audio is inside its own process tree on build {build}"
            )),
            level: sentry::Level::Info,
            ..Default::default()
        });

        return;
    }

    REPORTED.call_once(|| {
        sentry::with_scope(
            |scope| {
                scope.set_tag("windows.build", build);
                scope.set_tag("capture.webviews_in_tree", tree.webviews_in_tree);
                scope.set_tag("capture.sessions_in_tree", tree.sessions_in_tree);

                scope.set_tag(
                    "capture.webview_sessions_outside_tree",
                    tree.webview_sessions_outside_tree,
                );
            },
            || sentry::capture_message("windows capture own audio", sentry::Level::Warning),
        );
    });
}
