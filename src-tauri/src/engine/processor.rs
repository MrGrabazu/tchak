//! The audio thread's work for each block: apply the commands sent by the app, play the
//! timeline's events and the live hits at their frame, mix, and publish the clock.
//!
//! Real-time safe: commands arrive through a lock-free ring buffer; replaced programs and banks
//! are sent back through another one, to be freed outside the audio thread; the shared clock is
//! only updated when its lock is free (`try_lock`), never waited for.

use super::mixer::{Bank, Mixer};
use super::timeline::{block_events, remap_tick, Anchor, Event, Program};
use rtrb::{Consumer, Producer};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub enum Command {
    /// What to play (replaces the previous program, even while playing).
    Program(Box<Program>),
    /// Starts from the beginning, after the count-in (clicks at negative ticks).
    Play {
        count_in: Vec<Event>,
        count_in_ticks: f64,
    },
    Stop,
    /// Sounds to play with (cuts the sounds playing).
    Bank(Box<Bank>),
    /// A live hit (pad, key, click in the grid), played at `frame` (or as soon as possible).
    Hit {
        sound: u16,
        velocity: u8,
        frame: Option<u64>,
    },
}

/// Things the audio thread no longer needs, freed by another thread. The contents are never
/// read: they are only carried away to be dropped outside the audio thread.
#[allow(dead_code)]
pub enum Garbage {
    Program(Box<Program>),
    CountIn(Vec<Event>),
    Bank(Box<Bank>),
}

/// The audio clock, shared with the other threads (playhead, live hits, recording).
#[derive(Clone, Copy, Debug)]
pub struct Clock {
    pub sample_rate: f64,
    /// First frame of the last block rendered.
    pub block_frame: u64,
    pub block_frames: usize,
    /// When that block was asked for.
    pub block_instant: Instant,
    /// Time between a block being asked for and its first frame reaching the speakers.
    pub output_latency: Duration,
    pub playing: bool,
    /// Reached the end of a song that does not loop.
    pub ended: bool,
    pub anchor: Anchor,
}

impl Clock {
    pub fn new(sample_rate: f64) -> Self {
        Self {
            sample_rate,
            block_frame: 0,
            block_frames: 0,
            block_instant: Instant::now(),
            output_latency: Duration::ZERO,
            playing: false,
            ended: false,
            anchor: Anchor::new(0.0, 0.0, 120.0, sample_rate),
        }
    }

    fn seconds(from: Instant, to: Instant) -> f64 {
        if to >= from {
            to.duration_since(from).as_secs_f64()
        } else {
            -from.duration_since(to).as_secs_f64()
        }
    }

    /// Frame coming out of the speakers at `at`.
    pub fn heard_frame(&self, at: Instant) -> f64 {
        let first_heard = self.block_instant + self.output_latency;
        self.block_frame as f64 + Self::seconds(first_heard, at) * self.sample_rate
    }

    /// Timeline tick coming out of the speakers at `at` (negative during the count-in), or
    /// None when stopped.
    pub fn heard_tick(&self, at: Instant) -> Option<f64> {
        self.playing
            .then(|| self.anchor.tick_at(self.heard_frame(at)))
    }

    /// Frame at which a hit made at `at` is played: one block after the frame being computed
    /// then. Live hits thus have a constant delay (one block) instead of a variable one.
    pub fn hit_frame(&self, at: Instant) -> u64 {
        let computing =
            self.block_frame as f64 + Self::seconds(self.block_instant, at) * self.sample_rate;
        (computing.max(self.block_frame as f64) as u64) + self.block_frames as u64
    }
}

/// Live hits waiting for their frame.
const PENDING_HITS: usize = 64;

pub struct Processor {
    sample_rate: f64,
    commands: Consumer<Command>,
    garbage: Producer<Garbage>,
    clock: Arc<Mutex<Clock>>,
    program: Box<Program>,
    count_in: Vec<Event>,
    bank: Box<Bank>,
    mixer: Mixer,
    playing: bool,
    ended: bool,
    anchor: Anchor,
    /// Frames rendered so far.
    frame: u64,
    pending: [Option<(u64, u16, u8)>; PENDING_HITS],
}

impl Processor {
    pub fn new(
        sample_rate: f64,
        commands: Consumer<Command>,
        garbage: Producer<Garbage>,
        clock: Arc<Mutex<Clock>>,
    ) -> Self {
        Self {
            sample_rate,
            commands,
            garbage,
            clock,
            program: Box::default(),
            count_in: Vec::new(),
            bank: Box::default(),
            mixer: Mixer::new(sample_rate as f32),
            playing: false,
            ended: false,
            anchor: Anchor::new(0.0, 0.0, 120.0, sample_rate),
            frame: 0,
            pending: [None; PENDING_HITS],
        }
    }

    fn throw(&mut self, garbage: Garbage) {
        // If the bin is full (never in practice), freeing here is the lesser evil.
        let _ = self.garbage.push(garbage);
    }

    fn apply(&mut self, command: Command) {
        let start = self.frame as f64 - 0.5;
        match command {
            Command::Program(program) => {
                if self.playing {
                    let now = self.anchor.tick_at(start);
                    let tick = remap_tick(now, &self.program, &program);
                    self.anchor = Anchor::new(start, tick, program.tempo, self.sample_rate);
                }
                let old = std::mem::replace(&mut self.program, program);
                self.throw(Garbage::Program(old));
            }
            Command::Play {
                count_in,
                count_in_ticks,
            } => {
                let old = std::mem::replace(&mut self.count_in, count_in);
                self.throw(Garbage::CountIn(old));
                self.anchor = Anchor::new(
                    start + 0.5,
                    -count_in_ticks,
                    self.program.tempo,
                    self.sample_rate,
                );
                self.playing = true;
                self.ended = false;
            }
            Command::Stop => {
                self.playing = false;
                self.ended = false;
            }
            Command::Bank(bank) => {
                self.mixer.silence();
                self.pending = [None; PENDING_HITS];
                let old = std::mem::replace(&mut self.bank, bank);
                self.throw(Garbage::Bank(old));
            }
            Command::Hit {
                sound,
                velocity,
                frame,
            } => {
                let at = frame.unwrap_or(self.frame);
                if let Some(slot) = self.pending.iter_mut().find(|p| p.is_none()) {
                    *slot = Some((at, sound, velocity));
                }
            }
        }
    }

    /// Renders one block into `out` (interleaved, `channels` per frame).
    pub fn process(
        &mut self,
        out: &mut [f32],
        channels: usize,
        now: Instant,
        output_latency: Duration,
    ) {
        while let Ok(command) = self.commands.pop() {
            self.apply(command);
        }
        let frames = out.len() / channels.max(1);
        let first = self.frame;
        let end = first + frames as u64;

        // Live hits due in this block (late ones play at once).
        for slot in &mut self.pending {
            if let Some((at, sound, velocity)) = *slot {
                if at < end {
                    let offset = at.saturating_sub(first) as usize;
                    self.mixer
                        .trigger(&mut self.bank, sound as usize, velocity, offset);
                    *slot = None;
                }
            }
        }

        if self.playing {
            let (mixer, bank) = (&mut self.mixer, &mut self.bank);
            block_events(
                &self.anchor,
                &self.program,
                &self.count_in,
                first,
                frames,
                |offset, e| {
                    mixer.trigger(bank, e.sound as usize, e.velocity, offset);
                },
            );
            if !self.program.looping && self.anchor.tick_at(end as f64 - 0.5) >= self.program.total
            {
                self.playing = false;
                self.ended = true;
            }
        }

        self.mixer.render(&self.bank, out, channels);
        self.frame = end;

        if let Ok(mut clock) = self.clock.try_lock() {
            clock.block_frame = first;
            clock.block_frames = frames;
            clock.block_instant = now;
            clock.output_latency = output_latency;
            clock.playing = self.playing;
            clock.ended = self.ended;
            clock.anchor = self.anchor;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::mixer::{Layer, Sample, Sound, MASTER_GAIN};
    use super::super::timeline::PPQ;
    use super::*;

    const RATE: f64 = 48_000.0;

    fn click_bank(sounds: usize) -> Box<Bank> {
        let click = || {
            let mut data = vec![0.0f32; 8];
            data[0] = 1.0;
            Sound {
                layers: vec![Layer {
                    max_velocity: 127,
                    variants: vec![Sample {
                        channels: 1,
                        data: data.into(),
                    }],
                }],
                velocity_curve: 0.0,
                gain: 1.0,
                group: 0,
                off_by: 0,
            }
        };
        Box::new(Bank::new((0..sounds).map(|_| click()).collect()))
    }

    struct Rig {
        processor: Processor,
        commands: Producer<Command>,
        clock: Arc<Mutex<Clock>>,
    }

    fn rig() -> Rig {
        let (commands, consumer) = rtrb::RingBuffer::new(64);
        let (garbage, _bin) = rtrb::RingBuffer::new(64);
        let clock = Arc::new(Mutex::new(Clock::new(RATE)));
        let mut processor = Processor::new(RATE, consumer, garbage, clock.clone());
        processor.apply(Command::Bank(click_bank(4)));
        Rig {
            processor,
            commands,
            clock,
        }
    }

    /// Renders `frames` frames (mono, in blocks of `block`); returns the frames with sound.
    fn run(rig: &mut Rig, frames: usize, block: usize) -> Vec<usize> {
        let mut heard = Vec::new();
        let mut done = 0;
        let mut out = vec![0.0f32; block];
        while done < frames {
            let n = block.min(frames - done);
            rig.processor
                .process(&mut out[..n], 1, Instant::now(), Duration::ZERO);
            heard.extend(
                out[..n]
                    .iter()
                    .enumerate()
                    .filter(|(_, x)| **x != 0.0)
                    .map(|(i, _)| done + i),
            );
            done += n;
        }
        heard
    }

    fn program(events: &[(f64, u16)], looping: bool, tempo: f64) -> Box<Program> {
        let mut events: Vec<Event> = events
            .iter()
            .map(|&(tick, sound)| Event {
                tick,
                sound,
                velocity: 127,
            })
            .collect();
        events.sort_by(|a, b| a.tick.total_cmp(&b.tick));
        Box::new(Program {
            tempo,
            total: 4.0 * PPQ,
            looping,
            events,
        })
    }

    #[test]
    fn plays_the_program_at_the_sample() {
        let mut rig = rig();
        rig.commands
            .push(Command::Program(program(
                &[(0.0, 0), (PPQ, 1), (PPQ / 3.0, 2)],
                false,
                120.0,
            )))
            .ok();
        rig.commands
            .push(Command::Play {
                count_in: Vec::new(),
                count_in_ticks: 0.0,
            })
            .ok();
        // Quarter = 24 000 frames, triplet eighth = 8 000.
        assert_eq!(run(&mut rig, 100_000, 480), vec![0, 8_000, 24_000]);
        let clock = *rig.clock.lock().unwrap();
        assert!(
            !clock.playing && clock.ended,
            "a song that does not loop stops at its end"
        );
        assert_eq!(MASTER_GAIN, 0.8);
    }

    #[test]
    fn count_in_then_sequence() {
        let mut rig = rig();
        rig.commands
            .push(Command::Program(program(&[(0.0, 0)], false, 120.0)))
            .ok();
        let count_in = vec![
            Event {
                tick: -PPQ * 2.0,
                sound: 3,
                velocity: 127,
            },
            Event {
                tick: -PPQ,
                sound: 3,
                velocity: 127,
            },
        ];
        rig.commands
            .push(Command::Play {
                count_in,
                count_in_ticks: PPQ * 2.0,
            })
            .ok();
        assert_eq!(run(&mut rig, 60_000, 256), vec![0, 24_000, 48_000]);
    }

    #[test]
    fn a_tempo_change_keeps_the_playhead() {
        let mut rig = rig();
        rig.commands
            .push(Command::Program(program(
                &[(0.0, 0), (2.0 * PPQ, 1)],
                true,
                120.0,
            )))
            .ok();
        rig.commands
            .push(Command::Play {
                count_in: Vec::new(),
                count_in_ticks: 0.0,
            })
            .ok();
        // One quarter at 120 bpm (24 000 frames), then the tempo doubles: the next quarter takes
        // 12 000 frames, so tick 2 × PPQ is heard at 36 000.
        assert_eq!(run(&mut rig, 24_000, 400), vec![0]);
        rig.commands
            .push(Command::Program(program(
                &[(0.0, 0), (2.0 * PPQ, 1)],
                true,
                240.0,
            )))
            .ok();
        let after = run(&mut rig, 20_000, 400);
        assert_eq!(after, vec![12_000]);
    }

    #[test]
    fn live_hits_play_at_their_frame() {
        let mut rig = rig();
        rig.commands
            .push(Command::Hit {
                sound: 0,
                velocity: 127,
                frame: Some(1_000),
            })
            .ok();
        rig.commands
            .push(Command::Hit {
                sound: 1,
                velocity: 127,
                frame: None,
            })
            .ok();
        assert_eq!(run(&mut rig, 2_000, 256), vec![0, 1_000]);
    }

    #[test]
    fn stop_silences_the_timeline() {
        let mut rig = rig();
        rig.commands
            .push(Command::Program(program(
                &[(0.0, 0), (PPQ, 1)],
                true,
                120.0,
            )))
            .ok();
        rig.commands
            .push(Command::Play {
                count_in: Vec::new(),
                count_in_ticks: 0.0,
            })
            .ok();
        run(&mut rig, 1_000, 500);
        rig.commands.push(Command::Stop).ok();
        assert!(run(&mut rig, 50_000, 500).is_empty());
    }

    #[test]
    fn the_clock_tells_the_tick_heard() {
        let clock = Clock {
            sample_rate: RATE,
            block_frame: 48_000,
            block_frames: 480,
            block_instant: Instant::now(),
            output_latency: Duration::from_millis(10),
            playing: true,
            ended: false,
            anchor: Anchor::new(0.0, 0.0, 120.0, RATE),
        };
        // Frame 48 000 reaches the speakers 10 ms after the block was asked for: at that moment
        // the tick heard is 2 quarters (48 000 frames at 120 bpm).
        let heard = clock
            .heard_tick(clock.block_instant + Duration::from_millis(10))
            .unwrap();
        assert!((heard - 2.0 * PPQ).abs() < 1e-6);
        // A hit made when the block was asked for plays one block later.
        assert_eq!(clock.hit_frame(clock.block_instant), 48_480);
    }
}
