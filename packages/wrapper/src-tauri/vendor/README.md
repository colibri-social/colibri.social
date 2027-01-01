# Vendored crates

## wry

`wry/` is wry 0.57.0 from crates.io, the version `Cargo.lock` resolves, with the changes below. `Cargo.toml` points at it through `[patch.crates-io]`.

`src/android/kotlin/RustWebView.kt` overrides `onCreateInputConnection`. The override advertises the MIME types registered with `ViewCompat.setOnReceiveContentListener` through `EditorInfoCompat.setContentMimeTypes`, and wraps the connection with `InputConnectionCompat.createWrapper`, so keyboard content such as Gboard's clipboard images reaches `performReceiveContent`. Chromium's WebView doesn't do this on its own, so the keyboard otherwise hides image suggestions in the composer.

`src/webview2/mod.rs` and `src/lib.rs` strip WebView2's browser features so the Windows app behaves like a native one:

- Browser accelerator keys are off by default, which removes print, find, reload, zoom, caret browsing and the other Edge shortcuts. Text editing shortcuts keep working.
- The context menu keeps only editing, emoji and spelling items, plus Inspect when devtools are enabled.
- A download with no app handler opens the native Save dialog instead of the Edge download flyout.
- Password autosave, SmartScreen reputation checks and the built-in error page are off.
- Microphone, camera and notification requests from `tauri.localhost` are allowed without the Edge permission prompt.
- `window.close()` posts `WM_CLOSE` to the top-level window, so tauri closes the whole window. Upstream destroys only wry's container window, which leaves a popout as an empty, unresponsive frame.

The `user_agent` attribute is a product token that wry appends to the webview's default user agent, so engine and OS detection keep working. `src/wkwebview/mod.rs` adds it to `applicationNameForUserAgent`. `src/webview2/mod.rs` and `src/android/main_pipe.rs` read the default user agent and set it again with the token at the end.

To update wry, copy the new release from the cargo registry into `wry/`, reapply these changes, and bump the version here and in `Cargo.lock`.

## tauri-runtime-cef

`tauri-runtime-cef/` is the SableClient fork at rev `b83d02a135781b8d73d8d12d70a590d5063180a1`, the rev `Cargo.toml` names, without `examples/` and the Nix flake. `Cargo.toml` points at it through `[patch."https://github.com/SableClient/tauri-runtime-cef"]`.

The Wayland backend sets the window icon. `WindowBuilder::icon` keeps the RGBA data on `AppWindowAttrs`, and `src/wayland/window.rs` turns it into a CEF `Image` for `set_window_icon` and `set_window_app_icon` when the window is created and on `WindowMessage::SetIcon`. Without it, Chromium sends its own logo through `xdg-toplevel-icon-v1`, and KDE Plasma shows that logo for the window.

The Wayland backend sets the Wayland app ID to the executable name, so it matches the `StartupWMClass` of the installed `.desktop` file and the desktop shows the app's name and icon. It writes the ID as a string that CEF owns, because cef-rs turns an owned `CefString` into an empty string when it writes `LinuxWindowProperties` back.

`src/wayland/window.rs` reads the window size from `Window::bounds` and applies `set_size` through `Window::set_size`, so `tauri-plugin-window-state` saves and restores the size. Window positions stay unsupported on Wayland.

The fork also strips Chrome's browser features from the Linux app:

- `src/cef_impl/client/command.rs` adds a `CommandHandler` that swallows every Chrome command except clipboard, editing, spelling and emoji commands, plus devtools commands when devtools are enabled. It also hides the Chrome app menu, page action icons and toolbar buttons.
- `src/cef_impl/client/keyboard.rs` marks more Chrome accelerators as browser shortcuts, such as F1, F3, F7, F10, Ctrl+U, Ctrl+D, Ctrl+E, Ctrl+K, the zoom keys, Ctrl+Shift+Delete/Q/A/M/B, Alt+Home and Alt+F/E. The page still receives these keys.
- `src/cef_impl/client/context_menu.rs` keeps only the menu items that `command.rs` allows.
- `src/cef_impl/client/download.rs` opens the native Save dialog when the app has no download handler.
- `src/cef_impl/request_context.rs` turns off printing, autofill, the password manager, translation and the download bubble through Chrome preferences.
- `src/webview.rs` injects a script that cancels Ctrl+wheel zoom when zoom hotkeys are disabled.

On X11, `src/window.rs` calls `AppWindow::release_pointer_grab` from `src/platform/linux/window.rs` before `drag_window` and `drag_resize_window`. It runs `XUngrabPointer` on Chromium's X display. The button press lands in Chromium's child window, so Chromium's connection holds the pointer grab, and winit only ungrabs its own connection. Muffin and Mutter can't grab the pointer while Chromium holds it, so they ignore `_NET_WM_MOVERESIZE` and the window doesn't move or resize.

`src/popup.rs` adopts opener-linked popups into tauri windows. A window built with the URL `about:blank#<label>`, where `<label>` is its own label, starts without a browser and registers as a popup target. When the page calls `window.open` with that URL, `on_before_popup` in `src/cef_impl/client/life_span.rs` hands the popup a client for the waiting window. On X11 the popup is created as a child of that window. On Wayland, `on_popup_browser_view_created` in `src/wayland/window.rs` places the popup's browser view in a new top-level window. Chromium creates the popup itself, so the opener can script its document. `on_after_created` reports the popup browser, and `Message::PopupReady` attaches it to the window and registers its scheme handlers. The Wayland backend in `src/wayland/mod.rs` holds a list of windows and counts live browsers, so popout windows can exist next to the main window. Closing a popout window's browser closes its window, on both backends.

The fork also implements the tauri-runtime 2.12 traits: `RuntimeHandle` returns a `Result` from `primary_monitor`, `monitor_from_point` and `available_monitors`, `WindowDispatch::set_fullscreen_on_monitor` moves the window to the given position and makes it fullscreen, and `WindowBuilder::no_redirection_bitmap` does nothing.

`CefConfig::user_agent_suffix` adds a product token to the user agent of every webview. `src/runtime.rs` passes it to CEF as `user_agent_product`, after `Chrome/<major>.0.0.0`.

The Chrome command IDs come from Chromium's `chrome/app/chrome_command_ids.h`. Check them against the Chromium version of a new CEF release.

To update the fork, copy the new rev from `~/.cargo/git/checkouts/` into `tauri-runtime-cef/`, reapply these changes, the icon change, the app ID and size changes, the X11 pointer ungrab and the tauri-runtime 2.12 changes, and bump the rev here and in `Cargo.toml`.
