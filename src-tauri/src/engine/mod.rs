//! Audio engine: sample-accurate drum playback with cpal.
//!
//! The page keeps the musical rules and sends a flat list of events (`Program`); the audio
//! thread (`processor`) owns the clock and plays every event at its exact frame. Live hits
//! (pads, keys) are played with a constant delay of one audio block, and the tick the player
//! heard when striking is computed from the audio clock, for recording.

mod bank_format;
pub mod mixer;
pub mod processor;
pub mod timeline;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use processor::{Clock, Command, Garbage, Processor};
use rtrb::{Consumer, Producer, RingBuffer};
use serde::{Deserialize, Serialize};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};
use timeline::{Event, Program};

/// Audio block asked for (about 2.7 ms at 48 kHz): live hits are delayed by one block.
const PREFERRED_BLOCK_FRAMES: u32 = 128;

/// How often the playhead is sent to the page.
const POSITION_INTERVAL: Duration = Duration::from_millis(16);

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineInfo {
    pub device: String,
    pub sample_rate: u32,
    pub channels: u16,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStatus {
    pub sample_rate: u32,
    /// Frames per audio block (the delay of live hits).
    pub block_frames: usize,
    /// Time from a block being computed to it reaching the speakers, in milliseconds.
    pub output_latency_ms: f64,
}

pub struct Engine {
    commands: Mutex<Producer<Command>>,
    clock: Arc<Mutex<Clock>>,
    info: EngineInfo,
    /// Sound played by each MIDI note (electronic kit), set by the page.
    pad_sounds: Mutex<[Option<u16>; 128]>,
}

impl Engine {
    fn send(&self, command: Command) -> Result<(), String> {
        let mut commands = self.commands.lock().map_err(|e| e.to_string())?;
        commands
            .push(command)
            .map_err(|_| "Audio engine is not responding".to_string())
    }

    pub fn send_bank(&self, bank: mixer::Bank, clicks: bool) -> Result<(), String> {
        self.send(Command::Bank {
            bank: Box::new(bank),
            clicks,
        })
    }

    pub fn sample_rate(&self) -> u32 {
        self.info.sample_rate
    }

    fn clock(&self) -> Clock {
        *self.clock.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Plays a live hit as soon as possible (constant delay) and returns the tick the player
    /// heard at `struck` (None when stopped).
    pub fn hit(&self, sound: u16, velocity: u8, struck: Instant) -> Option<f64> {
        let clock = self.clock();
        let frame = clock.hit_frame(Instant::now());
        let _ = self.send(Command::Hit {
            sound,
            velocity,
            frame: Some(frame),
        });
        clock.heard_tick(struck)
    }

    /// Sound of a MIDI note, if the page assigned one.
    pub fn pad_sound(&self, note: u8) -> Option<u16> {
        self.pad_sounds
            .lock()
            .ok()?
            .get(note as usize)
            .copied()
            .flatten()
    }
}

/// The engine, once started. Shared with the MIDI input thread.
#[derive(Default, Clone)]
pub struct EngineState(pub Arc<Mutex<Option<Arc<Engine>>>>);

impl EngineState {
    pub fn get(&self) -> Option<Arc<Engine>> {
        self.0.lock().ok()?.clone()
    }

    fn engine(&self) -> Result<Arc<Engine>, String> {
        self.get()
            .ok_or_else(|| "Audio engine is not started".to_string())
    }
}

/// Opens the default output device on a thread of its own (which keeps the stream alive) and
/// returns once it plays.
fn open_output(processor_parts: ProcessorParts) -> Result<EngineInfo, String> {
    let (ready, wait) = mpsc::channel::<Result<EngineInfo, String>>();
    std::thread::Builder::new()
        .name("tchak-audio".into())
        .spawn(move || {
            let result = (|| -> Result<(cpal::Stream, EngineInfo), String> {
                let host = cpal::default_host();
                let device = host
                    .default_output_device()
                    .ok_or("No audio output device")?;
                let supported = device.default_output_config().map_err(|e| e.to_string())?;
                let mut config: cpal::StreamConfig = supported.config();
                let info = EngineInfo {
                    device: device.to_string(),
                    sample_rate: config.sample_rate,
                    channels: config.channels,
                };
                let channels = config.channels as usize;
                // Only the audio thread ever locks it: the lock is never contended, and a
                // failed attempt at a small block size can hand it to the next attempt.
                let processor =
                    Arc::new(Mutex::new(processor_parts.build(config.sample_rate as f64)));
                let format = supported.sample_format();
                let build = |config: cpal::StreamConfig| {
                    let processor = processor.clone();
                    let on_error = |e| eprintln!("Audio output error: {e}");
                    match format {
                        cpal::SampleFormat::I16 => {
                            let mut scratch = vec![0.0f32; 16_384 * channels];
                            device.build_output_stream(
                                config,
                                move |data: &mut [i16], info: &cpal::OutputCallbackInfo| {
                                    let Ok(mut processor) = processor.try_lock() else {
                                        return;
                                    };
                                    let now = Instant::now();
                                    let latency = latency_of(info);
                                    let chunk = scratch.len() - scratch.len() % channels;
                                    for part in data.chunks_mut(chunk) {
                                        let buffer = &mut scratch[..part.len()];
                                        processor.process(buffer, channels, now, latency);
                                        for (o, x) in part.iter_mut().zip(buffer.iter()) {
                                            *o = (x.clamp(-1.0, 1.0) * i16::MAX as f32) as i16;
                                        }
                                    }
                                },
                                on_error,
                                None,
                            )
                        }
                        _ => device.build_output_stream(
                            config,
                            move |data: &mut [f32], info: &cpal::OutputCallbackInfo| {
                                if let Ok(mut processor) = processor.try_lock() {
                                    processor.process(
                                        data,
                                        channels,
                                        Instant::now(),
                                        latency_of(info),
                                    );
                                }
                            },
                            on_error,
                            None,
                        ),
                    }
                };
                // Smallest block the device accepts (lower delay for live hits), else its own.
                let small = match supported.buffer_size() {
                    cpal::SupportedBufferSize::Range { min, max } => {
                        Some(PREFERRED_BLOCK_FRAMES.clamp(*min, *max))
                    }
                    _ => None,
                };
                // (Windows in shared mode usually imposes its own period, often 10 ms.)
                let stream = small
                    .and_then(|frames| {
                        config.buffer_size = cpal::BufferSize::Fixed(frames);
                        build(config).ok()
                    })
                    .map(Ok)
                    .unwrap_or_else(|| {
                        config.buffer_size = cpal::BufferSize::Default;
                        build(config)
                    })
                    .map_err(|e| e.to_string())?;
                stream.play().map_err(|e| e.to_string())?;
                Ok((stream, info))
            })();
            match result {
                Ok((stream, info)) => {
                    let _ = ready.send(Ok(info));
                    // Keep the stream (and this thread) alive for the life of the app.
                    let _stream = stream;
                    loop {
                        std::thread::park();
                    }
                }
                Err(e) => {
                    let _ = ready.send(Err(e));
                }
            }
        })
        .map_err(|e| e.to_string())?;
    wait.recv().map_err(|e| e.to_string())?
}

fn latency_of(info: &cpal::OutputCallbackInfo) -> Duration {
    let t = info.timestamp();
    t.playback.duration_since(t.callback)
}

/// What the audio thread's processor is made of, built once the sample rate is known.
struct ProcessorParts {
    commands: Consumer<Command>,
    garbage: Producer<Garbage>,
    clock: Arc<Mutex<Clock>>,
}

impl ProcessorParts {
    fn build(self, sample_rate: f64) -> Processor {
        if let Ok(mut clock) = self.clock.lock() {
            *clock = Clock::new(sample_rate);
        }
        Processor::new(sample_rate, self.commands, self.garbage, self.clock)
    }
}

/// Frees what the audio thread hands back, and sends the playhead to the page.
fn spawn_position_thread(app: AppHandle, clock: Arc<Mutex<Clock>>, mut garbage: Consumer<Garbage>) {
    let _ = std::thread::Builder::new()
        .name("tchak-position".into())
        .spawn(move || {
            let mut was_playing = false;
            loop {
                while let Ok(item) = garbage.pop() {
                    drop(item);
                }
                let snapshot = *clock.lock().unwrap_or_else(|e| e.into_inner());
                if snapshot.playing {
                    let _ = app.emit("engine-position", snapshot.heard_tick(Instant::now()));
                } else if was_playing {
                    // Stopped by the page, or at the end of a song: the page decides what to show.
                    let _ = app.emit("engine-stopped", snapshot.ended);
                }
                was_playing = snapshot.playing;
                std::thread::sleep(POSITION_INTERVAL);
            }
        });
}

// ---------- commands ----------

/// Starts the engine (once); returns the output device and format.
#[tauri::command]
pub fn engine_start(app: AppHandle, state: State<EngineState>) -> Result<EngineInfo, String> {
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(engine) = slot.as_ref() {
        return Ok(engine.info.clone());
    }
    let (commands, command_consumer) = RingBuffer::new(1024);
    let (garbage, garbage_consumer) = RingBuffer::new(256);
    let clock = Arc::new(Mutex::new(Clock::new(48_000.0)));
    let info = open_output(ProcessorParts {
        commands: command_consumer,
        garbage,
        clock: clock.clone(),
    })?;
    spawn_position_thread(app, clock.clone(), garbage_consumer);
    let engine = Arc::new(Engine {
        commands: Mutex::new(commands),
        clock,
        info: info.clone(),
        pad_sounds: Mutex::new([None; 128]),
    });
    *slot = Some(engine);
    Ok(info)
}

/// Replaces the kit sounds, or the metronome clicks with the header `x-bank: clicks`
/// (binary bank, see `bank_format`).
#[tauri::command]
pub fn engine_load_sounds(
    request: tauri::ipc::Request,
    state: State<EngineState>,
) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected a binary sound bank".into());
    };
    let clicks = request
        .headers()
        .get("x-bank")
        .is_some_and(|v| v.as_bytes() == b"clicks");
    let bank = bank_format::parse_bank(bytes)?;
    state.engine()?.send_bank(bank, clicks)
}

/// An event as the page sends it: `[tick, sound, velocity]`.
type EventDto = (f64, u16, u8);

fn events(list: Vec<EventDto>) -> Vec<Event> {
    let mut events: Vec<Event> = list
        .into_iter()
        .filter(|(tick, _, _)| tick.is_finite())
        .map(|(tick, sound, velocity)| Event {
            tick,
            sound,
            velocity: velocity.clamp(1, 127),
        })
        .collect();
    events.sort_by(|a, b| a.tick.total_cmp(&b.tick));
    events
}

#[derive(Deserialize)]
pub struct ProgramDto {
    tempo: f64,
    total: f64,
    looping: bool,
    events: Vec<EventDto>,
}

/// What to play (applied at once, even while playing).
#[tauri::command]
pub fn engine_program(program: ProgramDto, state: State<EngineState>) -> Result<(), String> {
    let total = program.total.max(0.0);
    let mut list = events(program.events);
    list.retain(|e| e.tick >= 0.0 && e.tick < total);
    let program = Program {
        tempo: program.tempo.clamp(1.0, 2000.0),
        total,
        looping: program.looping,
        events: list,
    };
    state.engine()?.send(Command::Program(Box::new(program)))
}

#[tauri::command]
pub fn engine_play(
    count_in: Vec<EventDto>,
    count_in_ticks: f64,
    state: State<EngineState>,
) -> Result<(), String> {
    let mut list = events(count_in);
    list.retain(|e| e.tick < 0.0);
    state.engine()?.send(Command::Play {
        count_in: list,
        count_in_ticks: count_in_ticks.max(0.0),
    })
}

#[tauri::command]
pub fn engine_stop(state: State<EngineState>) -> Result<(), String> {
    state.engine()?.send(Command::Stop)
}

/// A live hit from the page (key, click). `age_ms`: time since the key was pressed, so the
/// tick returned is the one heard at that moment.
#[tauri::command]
pub fn engine_hit(
    sound: u16,
    velocity: u8,
    age_ms: f64,
    state: State<EngineState>,
) -> Result<Option<f64>, String> {
    let age = Duration::from_secs_f64((age_ms.max(0.0) / 1000.0).min(1.0));
    let struck = Instant::now().checked_sub(age).unwrap_or_else(Instant::now);
    Ok(state.engine()?.hit(sound, velocity.clamp(1, 127), struck))
}

/// Sound of each MIDI note (128 entries, null = no sound), for the electronic kit.
#[tauri::command]
pub fn engine_pad_sounds(
    sounds: Vec<Option<u16>>,
    state: State<EngineState>,
) -> Result<(), String> {
    let engine = state.engine()?;
    let mut pads = engine.pad_sounds.lock().map_err(|e| e.to_string())?;
    for (note, pad) in pads.iter_mut().enumerate() {
        *pad = sounds.get(note).copied().flatten();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Opens the real default output (no sound is played) and checks that the audio thread
    /// runs, the clock advances and the latency is measured. Needs a sound card:
    /// `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn runs_on_the_default_output() {
        let (_commands, command_consumer) = RingBuffer::new(16);
        let (garbage, _garbage) = RingBuffer::new(16);
        let clock = Arc::new(Mutex::new(Clock::new(48_000.0)));
        let info = open_output(ProcessorParts {
            commands: command_consumer,
            garbage,
            clock: clock.clone(),
        })
        .expect("default output opens");
        std::thread::sleep(Duration::from_millis(500));
        let c = *clock.lock().unwrap();
        println!(
            "{} · {} Hz · {} ch · block {} frames ({:.1} ms) · output latency {:.1} ms · {} frames played",
            info.device,
            info.sample_rate,
            info.channels,
            c.block_frames,
            c.block_frames as f64 / info.sample_rate as f64 * 1000.0,
            c.output_latency.as_secs_f64() * 1000.0,
            c.block_frame
        );
        assert!(c.block_frames > 0);
        // Half a second of audio has been computed (give or take a few blocks).
        assert!(c.block_frame as f64 > info.sample_rate as f64 * 0.3);
    }
}

#[tauri::command]
pub fn engine_status(state: State<EngineState>) -> Result<EngineStatus, String> {
    let engine = state.engine()?;
    let clock = engine.clock();
    Ok(EngineStatus {
        sample_rate: engine.info.sample_rate,
        block_frames: clock.block_frames,
        output_latency_ms: clock.output_latency.as_secs_f64() * 1000.0,
    })
}
