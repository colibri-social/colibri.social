use std::collections::VecDeque;
use std::sync::OnceLock;
use std::time::{Duration, Instant};

const AUDIO_SAMPLE_RATE: i64 = 48_000;

fn origin() -> Instant {
    static ORIGIN: OnceLock<Instant> = OnceLock::new();
    *ORIGIN.get_or_init(Instant::now)
}

pub fn now_micros() -> i64 {
    origin().elapsed().as_micros() as i64
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub fn micros_before(delay: Duration) -> i64 {
    now_micros() - delay.as_micros() as i64
}

pub fn audio_duration_micros(frames: u32) -> i64 {
    i64::from(frames) * 1_000_000 / AUDIO_SAMPLE_RATE
}

pub fn audio_start_micros(frames: u32) -> i64 {
    now_micros() - audio_duration_micros(frames)
}

const STAMP_BACKLOG: usize = 64;

#[derive(Default)]
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub struct StampQueue {
    pending: VecDeque<(i64, i64)>,
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
impl StampQueue {
    pub fn push(&mut self, timestamp_micros: i64, captured_micros: i64) {
        self.pending.push_back((timestamp_micros, captured_micros));
        while self.pending.len() > STAMP_BACKLOG {
            self.pending.pop_front();
        }
    }

    pub fn take(&mut self, timestamp_micros: i64) -> i64 {
        let mut found = None;
        while let Some(&(timestamp, captured)) = self.pending.front() {
            if timestamp > timestamp_micros {
                break;
            }
            self.pending.pop_front();
            if timestamp == timestamp_micros {
                found = Some(captured);
            }
        }
        found.unwrap_or_else(now_micros)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_clock_never_runs_backwards() {
        let first = now_micros();
        let second = now_micros();
        assert!(second >= first);
    }

    #[test]
    fn a_buffer_of_audio_started_its_duration_ago() {
        assert_eq!(audio_duration_micros(480), 10_000);
        assert_eq!(audio_duration_micros(48_000), 1_000_000);
        assert!(audio_start_micros(4_800) <= now_micros() - 100_000);
    }

    #[test]
    fn an_encoded_frame_gets_the_stamp_of_its_input() {
        let mut queue = StampQueue::default();
        queue.push(0, 100);
        queue.push(33_333, 200);
        queue.push(66_666, 300);

        assert_eq!(queue.take(33_333), 200);
        assert_eq!(queue.take(66_666), 300);
    }

    #[test]
    fn a_frame_without_a_stamp_falls_back_to_now() {
        let mut queue = StampQueue::default();
        queue.push(10, 5);

        assert!(queue.take(20) > 5);
        assert!(queue.pending.is_empty());
    }

    #[test]
    fn the_queue_forgets_frames_the_encoder_dropped() {
        let mut queue = StampQueue::default();
        for frame in 0..100 {
            queue.push(frame, frame * 10);
        }

        assert_eq!(queue.pending.len(), STAMP_BACKLOG);
        assert_eq!(queue.take(99), 990);
    }
}
