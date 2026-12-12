use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use windows::core::Interface;
use windows::Win32::Graphics::Direct3D11::ID3D11Device;
use windows::Win32::Graphics::Dxgi::IDXGIDevice;

pub const SAMPLE_EVERY: u64 = 30;

const BLACK_LUMA: u8 = 20;
const ZEROED_CHROMA: u8 = 64;
const BLACK_FOR: Duration = Duration::from_secs(5);
const FIRST_FRAME_WITHIN: Duration = Duration::from_secs(5);
const FAILED_CONVERSIONS: u64 = 30;
const GRID_COLUMNS: usize = 16;
const GRID_ROWS: usize = 9;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Picture {
    pub max_luma: u8,
    pub mean_chroma: u8,
}

impl Picture {
    fn black(self) -> bool {
        self.max_luma <= BLACK_LUMA
    }

    fn zeroed(self) -> bool {
        self.mean_chroma < ZEROED_CHROMA
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Problem {
    NoFrames,
    ConversionFailing,
    Black { zeroed: bool },
}

impl Problem {
    fn label(self) -> &'static str {
        match self {
            Problem::NoFrames => "no_frames",
            Problem::ConversionFailing => "conversion_failing",
            Problem::Black { zeroed: true } => "zeroed",
            Problem::Black { zeroed: false } => "black",
        }
    }
}

pub fn inspect(nv12: &[u8], width: usize, height: usize) -> Option<Picture> {
    let luma_len = width.checked_mul(height)?;

    if width < 2 || height < 2 || nv12.len() < luma_len + luma_len / 2 {
        return None;
    }

    let mut max_luma = 0u8;
    let mut chroma_sum = 0u64;
    let mut chroma_count = 0u64;

    for row in 0..GRID_ROWS {
        let y = (row * 2 + 1) * height / (GRID_ROWS * 2);

        for column in 0..GRID_COLUMNS {
            let x = (column * 2 + 1) * width / (GRID_COLUMNS * 2);

            max_luma = max_luma.max(nv12[y * width + x]);

            let chroma = luma_len + (y / 2) * width + (x & !1);

            chroma_sum += u64::from(nv12[chroma]) + u64::from(nv12[chroma + 1]);
            chroma_count += 2;
        }
    }

    Some(Picture {
        max_luma,
        mean_chroma: (chroma_sum / chroma_count.max(1)) as u8,
    })
}

#[derive(Default)]
struct Tally {
    arrived: u64,
    converted: u64,
    failed: u64,
    black_since: Option<Instant>,
    reported: bool,
}

impl Tally {
    fn flag(&mut self, problem: Option<Problem>) -> Option<Problem> {
        if self.reported {
            return None;
        }

        self.reported = problem.is_some();

        problem
    }

    fn arrived(&mut self) {
        self.arrived += 1;
    }

    fn converted(&mut self, ok: bool) -> (bool, Option<Problem>) {
        if ok {
            self.converted += 1;

            return ((self.converted - 1) % SAMPLE_EVERY == 0, None);
        }

        self.failed += 1;

        let failing = self.converted == 0 && self.failed >= FAILED_CONVERSIONS;

        (
            false,
            self.flag(failing.then_some(Problem::ConversionFailing)),
        )
    }

    fn sampled(&mut self, picture: Picture, now: Instant) -> Option<Problem> {
        if !picture.black() {
            self.black_since = None;

            return None;
        }

        let since = *self.black_since.get_or_insert(now);
        let black = now.duration_since(since) >= BLACK_FOR;

        self.flag(black.then_some(Problem::Black {
            zeroed: picture.zeroed(),
        }))
    }

    fn deadline(&mut self) -> Option<Problem> {
        let silent = self.arrived == 0;

        self.flag(silent.then_some(Problem::NoFrames))
    }
}

#[derive(Debug, Clone, Default)]
pub struct CaptureContext {
    pub kind: &'static str,
    pub driver: &'static str,
    pub adapter: String,
    pub vendor: String,
    pub driver_version: String,
    pub sink: &'static str,
    pub target_size: (u32, u32),
}

pub struct FrameHealth {
    tally: Mutex<Tally>,
    context: CaptureContext,
}

pub struct Deadline {
    _stop: Sender<()>,
}

impl FrameHealth {
    pub fn new(context: CaptureContext) -> Arc<Self> {
        Arc::new(Self {
            tally: Mutex::new(Tally::default()),
            context,
        })
    }

    pub fn watch(self: &Arc<Self>) -> Deadline {
        let (stop, stopped) = mpsc::channel::<()>();
        let health = Arc::clone(self);

        let _ = std::thread::Builder::new()
            .name("capture-frame-health".into())
            .spawn(move || {
                if let Err(RecvTimeoutError::Timeout) = stopped.recv_timeout(FIRST_FRAME_WITHIN) {
                    health.with(Tally::deadline);
                }
            });

        Deadline { _stop: stop }
    }

    pub fn arrived(&self) {
        if let Ok(mut tally) = self.tally.lock() {
            tally.arrived();
        }
    }

    pub fn converted(&self, ok: bool) -> bool {
        let Ok(mut tally) = self.tally.lock() else {
            return false;
        };

        let (sample, problem) = tally.converted(ok);

        drop(tally);
        self.report(problem);

        sample
    }

    pub fn sampled(&self, nv12: &[u8]) {
        let (width, height) = self.context.target_size;

        let Some(picture) = inspect(nv12, width as usize, height as usize) else {
            return;
        };

        self.with(|tally| tally.sampled(picture, Instant::now()));
    }

    fn with(&self, step: impl FnOnce(&mut Tally) -> Option<Problem>) {
        let problem = self
            .tally
            .lock()
            .ok()
            .and_then(|mut tally| step(&mut tally));

        self.report(problem);
    }

    fn report(&self, problem: Option<Problem>) {
        if let Some(problem) = problem {
            send(problem, &self.context);
        }
    }
}

pub fn adapter_context(device: &ID3D11Device) -> (String, String, String) {
    let unknown = || {
        (
            "unknown".to_string(),
            "unknown".to_string(),
            "unknown".to_string(),
        )
    };

    let Ok(adapter) = device
        .cast::<IDXGIDevice>()
        .and_then(|dxgi| unsafe { dxgi.GetAdapter() })
    else {
        return unknown();
    };

    let Ok(description) = (unsafe { adapter.GetDesc() }) else {
        return unknown();
    };

    let name = String::from_utf16_lossy(&description.Description)
        .trim_end_matches('\0')
        .to_string();

    let version = unsafe { adapter.CheckInterfaceSupport(&IDXGIDevice::IID) }
        .map(|raw| driver_version(raw as u64))
        .unwrap_or_else(|_| "unknown".to_string());

    (name, format!("{:#06x}", description.VendorId), version)
}

fn driver_version(raw: u64) -> String {
    format!(
        "{}.{}.{}.{}",
        raw >> 48,
        (raw >> 32) & 0xffff,
        (raw >> 16) & 0xffff,
        raw & 0xffff
    )
}

fn packaged() -> bool {
    std::env::current_exe()
        .map(|path| {
            path.to_string_lossy()
                .to_ascii_lowercase()
                .contains("\\windowsapps\\")
        })
        .unwrap_or(false)
}

#[cfg(feature = "sentry")]
fn send(problem: Problem, context: &CaptureContext) {
    let build = windows_version::OsVersion::current().build;

    sentry::with_scope(
        |scope| {
            scope.set_tag("windows.build", build);
            scope.set_tag("capture.problem", problem.label());
            scope.set_tag("capture.kind", context.kind);
            scope.set_tag("capture.driver", context.driver);
            scope.set_tag("capture.adapter", &context.adapter);
            scope.set_tag("capture.vendor", &context.vendor);
            scope.set_tag("capture.driver_version", &context.driver_version);
            scope.set_tag("capture.sink", context.sink);
            scope.set_tag("capture.packaged", packaged());

            scope.set_tag(
                "capture.size",
                format!("{}x{}", context.target_size.0, context.target_size.1),
            );
        },
        || sentry::capture_message("windows capture black frames", sentry::Level::Warning),
    );
}

#[cfg(not(feature = "sentry"))]
fn send(problem: Problem, context: &CaptureContext) {
    let _ = (problem.label(), context, packaged());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn frame(width: usize, height: usize, luma: u8, chroma: u8) -> Vec<u8> {
        let mut nv12 = vec![luma; width * height];

        nv12.extend(std::iter::repeat(chroma).take(width * height / 2));

        nv12
    }

    #[test]
    fn a_black_frame_has_studio_black_luma_and_neutral_chroma() {
        let picture = inspect(&frame(64, 36, 16, 128), 64, 36).unwrap();

        assert!(picture.black());
        assert!(!picture.zeroed());
    }

    #[test]
    fn a_frame_the_converter_never_wrote_reads_as_zeroed() {
        let picture = inspect(&frame(64, 36, 0, 0), 64, 36).unwrap();

        assert!(picture.black());
        assert!(picture.zeroed());
    }

    #[test]
    fn one_bright_spot_on_the_grid_keeps_a_frame_from_reading_as_black() {
        let mut nv12 = frame(64, 36, 16, 128);
        let y = 36 / 18;
        let x = 64 / 32;

        nv12[y * 64 + x] = 200;

        assert!(!inspect(&nv12, 64, 36).unwrap().black());
    }

    #[test]
    fn a_short_buffer_is_not_inspected() {
        assert_eq!(inspect(&[0u8; 10], 64, 36), None);
    }

    #[test]
    fn black_frames_are_reported_once_they_last() {
        let mut tally = Tally::default();
        let start = Instant::now();
        let black = Picture {
            max_luma: 16,
            mean_chroma: 128,
        };

        assert_eq!(tally.sampled(black, start), None);
        assert_eq!(tally.sampled(black, start + Duration::from_secs(2)), None);

        assert_eq!(
            tally.sampled(black, start + BLACK_FOR),
            Some(Problem::Black { zeroed: false })
        );

        assert_eq!(tally.sampled(black, start + BLACK_FOR * 2), None);
    }

    #[test]
    fn a_lit_frame_restarts_the_black_window() {
        let mut tally = Tally::default();
        let start = Instant::now();
        let black = Picture {
            max_luma: 16,
            mean_chroma: 128,
        };
        let lit = Picture {
            max_luma: 180,
            mean_chroma: 128,
        };

        tally.sampled(black, start);
        tally.sampled(lit, start + Duration::from_secs(3));

        assert_eq!(tally.sampled(black, start + BLACK_FOR), None);
    }

    #[test]
    fn the_first_converted_frame_and_every_thirtieth_after_it_are_sampled() {
        let mut tally = Tally::default();

        let sampled = (0..61).filter(|_| tally.converted(true).0).count();

        assert_eq!(sampled, 3);
    }

    #[test]
    fn a_converter_that_never_succeeds_is_reported() {
        let mut tally = Tally::default();

        let problems: Vec<_> = (0..FAILED_CONVERSIONS)
            .filter_map(|_| tally.converted(false).1)
            .collect();

        assert_eq!(problems, vec![Problem::ConversionFailing]);
    }

    #[test]
    fn a_capture_without_frames_is_reported_at_the_deadline() {
        let mut silent = Tally::default();
        let mut busy = Tally::default();

        busy.arrived();

        assert_eq!(silent.deadline(), Some(Problem::NoFrames));
        assert_eq!(busy.deadline(), None);
    }

    #[test]
    fn driver_versions_read_as_four_parts() {
        let raw = (32u64 << 48) | (0u64 << 32) | (15u64 << 16) | 6094;

        assert_eq!(driver_version(raw), "32.0.15.6094");
    }
}
