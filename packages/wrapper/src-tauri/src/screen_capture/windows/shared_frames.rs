use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc;
use std::time::Duration;

use tauri::Webview;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Environment12, ICoreWebView2SharedBuffer, ICoreWebView2_17,
    COREWEBVIEW2_SHARED_BUFFER_ACCESS_READ_ONLY,
};
use windows::core::{Interface, HSTRING};

pub const SLOTS: u32 = 6;

const OPEN_TIMEOUT: Duration = Duration::from_secs(2);
const SCRIPT_KIND: &str = "colibri-screen-frames";

struct Mapping {
    buffer: ICoreWebView2SharedBuffer,
    memory: *mut u8,
}

unsafe impl Send for Mapping {}

pub struct SharedFrames {
    webview: Webview,
    mapping: Option<Mapping>,
    memory: *mut u8,
    frame_size: usize,
    next: AtomicU32,
}

unsafe impl Send for SharedFrames {}
unsafe impl Sync for SharedFrames {}

pub fn frame_size(width: u32, height: u32) -> usize {
    width as usize * height as usize * 3 / 2
}

fn slot_after(sequence: u32) -> u8 {
    (sequence % SLOTS) as u8
}

fn script_data(width: u32, height: u32) -> String {
    serde_json::json!({
        "kind": SCRIPT_KIND,
        "width": width,
        "height": height,
        "slots": SLOTS,
    })
    .to_string()
}

fn map(
    platform: &tauri::webview::PlatformWebview,
    width: u32,
    height: u32,
) -> windows::core::Result<Mapping> {
    let environment = platform
        .environment()
        .cast::<ICoreWebView2Environment12>()?;
    let view = unsafe { platform.controller().CoreWebView2() }?.cast::<ICoreWebView2_17>()?;
    let size = frame_size(width, height) as u64 * u64::from(SLOTS);
    let buffer = unsafe { environment.CreateSharedBuffer(size) }?;
    let mut memory: *mut u8 = std::ptr::null_mut();

    unsafe { buffer.Buffer(&mut memory) }?;

    if memory.is_null() {
        return Err(windows::core::Error::empty());
    }

    unsafe {
        view.PostSharedBufferToScript(
            &buffer,
            COREWEBVIEW2_SHARED_BUFFER_ACCESS_READ_ONLY,
            &HSTRING::from(script_data(width, height)),
        )
    }?;

    Ok(Mapping { buffer, memory })
}

impl SharedFrames {
    pub fn open(webview: &Webview, width: u32, height: u32) -> Option<Self> {
        let (sender, receiver) = mpsc::channel();

        webview
            .with_webview(move |platform| {
                let _ = sender.send(map(&platform, width, height).ok());
            })
            .ok()?;

        let mapping = receiver.recv_timeout(OPEN_TIMEOUT).ok().flatten()?;

        Some(Self {
            webview: webview.clone(),
            memory: mapping.memory,
            mapping: Some(mapping),
            frame_size: frame_size(width, height),
            next: AtomicU32::new(0),
        })
    }

    pub fn write(&self, fill: impl FnOnce(&mut [u8]) -> bool) -> Option<u8> {
        let slot = slot_after(self.next.fetch_add(1, Ordering::Relaxed));

        let target = unsafe {
            std::slice::from_raw_parts_mut(
                self.memory.add(usize::from(slot) * self.frame_size),
                self.frame_size,
            )
        };

        fill(target).then_some(slot)
    }
}

impl Drop for SharedFrames {
    fn drop(&mut self) {
        let Some(mapping) = self.mapping.take() else {
            return;
        };

        let _ = self.webview.run_on_main_thread(move || {
            let owned = mapping;
            let _ = unsafe { owned.buffer.Close() };
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_frame_holds_a_full_luma_plane_and_half_as_much_chroma() {
        assert_eq!(frame_size(1920, 1080), 1920 * 1080 * 3 / 2);
        assert_eq!(frame_size(2560, 1440), 5_529_600);
    }

    #[test]
    fn slots_are_used_in_turn_and_wrap_around() {
        let slots: Vec<u8> = (0..SLOTS + 2).map(slot_after).collect();

        assert_eq!(slots, vec![0, 1, 2, 3, 4, 5, 0, 1]);
    }

    #[test]
    fn the_page_is_told_the_layout_of_the_buffer() {
        let data: serde_json::Value = serde_json::from_str(&script_data(2560, 1440)).unwrap();

        assert_eq!(data["kind"], SCRIPT_KIND);
        assert_eq!(data["width"], 2560);
        assert_eq!(data["height"], 1440);
        assert_eq!(data["slots"], SLOTS);
    }
}
