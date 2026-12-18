//! The musical timeline, as the audio thread sees it: which events fall in a block of frames.
//!
//! The page compiles the musical rules (swing, metronome, count-in, song order, mute/solo) into
//! a flat list of events in ticks (`Program`). This module only maps ticks to frames, at the
//! sample, and finds the events of each block. Nothing here allocates.
//!
//! An event is played at the frame nearest to its exact position. That frame depends only on
//! the event's tick (never on block boundaries), so no event is ever played twice or missed.

/// Ticks per quarter note (same as the page's model).
pub const PPQ: f64 = 960.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Event {
    /// Absolute position in ticks (inside one run for a program; negative for the count-in).
    pub tick: f64,
    /// Index of the sound in the loaded bank.
    pub sound: u16,
    /// MIDI velocity, 1–127.
    pub velocity: u8,
}

/// What to play: one run of the sequence.
#[derive(Clone, Debug, Default)]
pub struct Program {
    /// Quarter notes per minute.
    pub tempo: f64,
    /// Length of one run, in ticks.
    pub total: f64,
    /// Start again at the end of the run.
    pub looping: bool,
    /// Sorted by tick; every tick in `[0, total)`.
    pub events: Vec<Event>,
}

/// Linear mapping between frames and ticks, re-anchored when the tempo or the length changes.
#[derive(Clone, Copy, Debug)]
pub struct Anchor {
    pub frame: f64,
    pub tick: f64,
    pub ticks_per_frame: f64,
}

impl Anchor {
    pub fn new(frame: f64, tick: f64, tempo: f64, sample_rate: f64) -> Self {
        Self {
            frame,
            tick,
            ticks_per_frame: ticks_per_frame(tempo, sample_rate),
        }
    }

    pub fn tick_at(&self, frame: f64) -> f64 {
        self.tick + (frame - self.frame) * self.ticks_per_frame
    }

    pub fn frame_of(&self, tick: f64) -> f64 {
        self.frame + (tick - self.tick) / self.ticks_per_frame
    }
}

pub fn ticks_per_frame(tempo: f64, sample_rate: f64) -> f64 {
    tempo.max(1.0) * PPQ / 60.0 / sample_rate
}

/// The frame an event is played at: the nearest one to its exact position.
fn frame_index(anchor: &Anchor, tick: f64) -> f64 {
    (anchor.frame_of(tick) + 0.5).floor()
}

/// Index of the first event at or after `tick` (events sorted by tick).
fn lower_bound(events: &[Event], tick: f64) -> usize {
    events.partition_point(|e| e.tick < tick)
}

/// Calls `emit(offset, event)` for every event heard in the block `[first, first + frames)`,
/// in order. `count_in` holds the count-in clicks (negative ticks), played before tick 0.
pub fn block_events(
    anchor: &Anchor,
    program: &Program,
    count_in: &[Event],
    first: u64,
    frames: usize,
    mut emit: impl FnMut(usize, &Event),
) {
    if frames == 0 {
        return;
    }
    let start = first as f64;
    let end = start + frames as f64;
    // Candidates come from a slightly wider tick range; each one is then kept only if its own
    // frame is in the block. The frame of an event depends on its tick alone, never on where
    // blocks start, so every event is played once, at the same frame, whatever the block size.
    let lo = anchor.tick_at(start - 1.0);
    let hi = anchor.tick_at(end + 1.0);
    let mut play = |tick: f64, event: &Event| {
        let frame = frame_index(anchor, tick);
        if frame >= start && frame < end {
            emit((frame - start) as usize, event);
        }
    };

    // Count-in (negative ticks).
    if lo < 0.0 {
        let to = hi.min(0.0);
        for event in &count_in[lower_bound(count_in, lo)..] {
            if event.tick >= to {
                break;
            }
            play(event.tick, event);
        }
    }

    // The sequence, run after run when looping.
    let total = program.total;
    let from = lo.max(0.0);
    if hi <= from || total <= 0.0 {
        return;
    }
    let (first_run, last_run) = if program.looping {
        ((from / total).floor() as i64, (hi / total).floor() as i64)
    } else {
        (0, 0)
    };
    for run in first_run..=last_run {
        let base = run as f64 * total;
        let local_from = (from - base).max(0.0);
        let local_to = (hi - base).min(total);
        if local_to <= local_from {
            continue;
        }
        for event in &program.events[lower_bound(&program.events, local_from)..] {
            if event.tick >= local_to {
                break;
            }
            play(base + event.tick, event);
        }
    }
}

/// Where the playhead goes when a new program replaces `old` at tick `now`: same tempo → same
/// tick; another length → same distance from the start of the current run (as the page's
/// Web Audio engine does).
pub fn remap_tick(now: f64, old: &Program, new: &Program) -> f64 {
    if now < 0.0 || old.total <= 0.0 || new.total <= 0.0 || old.total == new.total {
        return now;
    }
    let run = (now / old.total).floor();
    let position = (now - run * old.total).min(new.total - 1e-6);
    if new.looping {
        run * new.total + position
    } else {
        position
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: f64 = 48_000.0;

    fn event(tick: f64, sound: u16) -> Event {
        Event {
            tick,
            sound,
            velocity: 100,
        }
    }

    /// 120 bpm at 48 kHz: 1 tick = 25 frames, a quarter note = 24 000 frames.
    fn program(events: Vec<Event>, looping: bool) -> Program {
        Program {
            tempo: 120.0,
            total: 4.0 * PPQ,
            looping,
            events,
        }
    }

    /// Frames of every event played from frame 0, rendering in blocks of `block` frames.
    fn render(
        anchor: Anchor,
        p: &Program,
        count_in: &[Event],
        frames: u64,
        block: usize,
    ) -> Vec<(u64, u16)> {
        let mut out = Vec::new();
        let mut first = 0;
        while first < frames {
            let n = block.min((frames - first) as usize);
            block_events(&anchor, p, count_in, first, n, |offset, e| {
                out.push((first + offset as u64, e.sound))
            });
            first += n as u64;
        }
        out
    }

    #[test]
    fn places_events_at_the_exact_frame() {
        let p = program(
            vec![event(0.0, 1), event(PPQ, 2), event(PPQ * 1.5, 3)],
            false,
        );
        let anchor = Anchor::new(0.0, 0.0, 120.0, RATE);
        assert_eq!(
            render(anchor, &p, &[], 96_000, 512),
            vec![(0, 1), (24_000, 2), (36_000, 3)]
        );
    }

    #[test]
    fn same_result_whatever_the_block_size() {
        let events: Vec<Event> = (0..64).map(|i| event(i as f64 * 61.7, i as u16)).collect();
        let p = program(events, true);
        let anchor = Anchor::new(0.0, 0.0, 133.0, 44_100.0);
        let reference = render(anchor, &p, &[], 400_000, 1);
        for block in [7, 64, 128, 441, 1024, 4096] {
            assert_eq!(
                render(anchor, &p, &[], 400_000, block),
                reference,
                "block {block}"
            );
        }
        // 64 events per run, ~2.6 runs.
        assert!(reference.len() > 150);
    }

    #[test]
    fn loops_and_stops() {
        let looped = program(vec![event(0.0, 1)], true);
        let anchor = Anchor::new(0.0, 0.0, 120.0, RATE);
        // One run = 4 quarters = 96 000 frames.
        assert_eq!(
            render(anchor, &looped, &[], 200_000, 333),
            vec![(0, 1), (96_000, 1), (192_000, 1)]
        );
        let once = program(vec![event(0.0, 1)], false);
        assert_eq!(render(anchor, &once, &[], 200_000, 333), vec![(0, 1)]);
    }

    #[test]
    fn plays_the_count_in_before_tick_zero() {
        let p = program(vec![event(0.0, 1)], false);
        let count_in = [event(-2.0 * PPQ, 9), event(-PPQ, 9)];
        // Playback starts at frame 0 on tick -2 quarters.
        let anchor = Anchor::new(0.0, -2.0 * PPQ, 120.0, RATE);
        assert_eq!(
            render(anchor, &p, &count_in, 60_000, 256),
            vec![(0, 9), (24_000, 9), (48_000, 1)]
        );
    }

    #[test]
    fn remaps_the_playhead_when_the_length_changes() {
        let four = program(vec![], true);
        let two = Program {
            total: 2.0 * PPQ,
            ..program(vec![], true)
        };
        // Run 3 of four quarters, one quarter in → run 3 of two quarters, one quarter in.
        assert_eq!(
            remap_tick(3.0 * 4.0 * PPQ + PPQ, &four, &two),
            3.0 * 2.0 * PPQ + PPQ
        );
        // Past the new end: clamped inside the run.
        let past = remap_tick(3.5 * PPQ, &four, &two);
        assert!(past < 2.0 * PPQ && past > 1.99 * PPQ);
        // Count-in and same length: unchanged.
        assert_eq!(remap_tick(-100.0, &four, &two), -100.0);
        assert_eq!(remap_tick(500.0, &four, &four), 500.0);
    }
}
