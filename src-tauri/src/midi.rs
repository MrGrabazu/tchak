//! MIDI input (electronic drum kit), with midir.
//!
//! One input is open at a time. Pads are played at once by the audio engine (the page tells it
//! which sound each note plays); every message is also sent to the page as a `midi-message`
//! event, for recording, step input and the settings screen.

use crate::engine::EngineState;
use midir::{Ignore, MidiInput, MidiInputConnection};
use serde::Serialize;
use std::sync::Mutex;
use std::time::Instant;
use tauri::{AppHandle, Emitter, State};

const CLIENT_NAME: &str = "Tchak";

/// The open input, if any. Dropping the connection closes it.
#[derive(Default)]
pub struct MidiState {
    connection: Mutex<Option<MidiInputConnection<()>>>,
}

fn new_input() -> Result<MidiInput, String> {
    let mut input = MidiInput::new(CLIENT_NAME).map_err(|e| e.to_string())?;
    // Clock, active sensing and sysex are of no use to a drum part.
    input.ignore(Ignore::All);
    Ok(input)
}

/// Names of the MIDI inputs plugged in.
#[tauri::command]
pub fn midi_inputs() -> Result<Vec<String>, String> {
    let input = new_input()?;
    Ok(input
        .ports()
        .iter()
        .filter_map(|port| input.port_name(port).ok())
        .collect())
}

/// A message sent to the page. Pads are played by the audio engine right here (no round trip
/// through the page); `heard_tick` is the timeline tick the player heard when striking.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct MidiMessage {
    data: Vec<u8>,
    /// The engine played the pad's sound.
    played: bool,
    heard_tick: Option<f64>,
}

/// Plays a note-on through the engine, if the page gave the note a sound.
fn play_pad(engines: &EngineState, message: &[u8], struck: Instant) -> (bool, Option<f64>) {
    let [status, note, velocity] = message else {
        return (false, None);
    };
    if status & 0xf0 != 0x90 || *velocity == 0 {
        return (false, None);
    }
    let Some(engine) = engines.get() else {
        return (false, None);
    };
    match engine.pad_sound(*note) {
        Some(sound) => (true, engine.hit(sound, *velocity, struck)),
        None => (false, None),
    }
}

/// Opens the input with this name (closing the previous one).
#[tauri::command]
pub fn midi_connect(
    app: AppHandle,
    state: State<MidiState>,
    engines: State<EngineState>,
    name: String,
) -> Result<(), String> {
    let engines = engines.inner().clone();
    let mut slot = state.connection.lock().map_err(|e| e.to_string())?;
    if let Some(previous) = slot.take() {
        previous.close();
    }
    let input = new_input()?;
    let port = input
        .ports()
        .into_iter()
        .find(|port| input.port_name(port).ok().as_deref() == Some(name.as_str()))
        .ok_or_else(|| format!("MIDI input not found: {name}"))?;
    let connection = input
        .connect(
            &port,
            "tchak-input",
            move |_stamp, message, _| {
                let struck = Instant::now();
                let (played, heard_tick) = play_pad(&engines, message, struck);
                let _ = app.emit(
                    "midi-message",
                    MidiMessage {
                        data: message.to_vec(),
                        played,
                        heard_tick,
                    },
                );
            },
            (),
        )
        .map_err(|e| e.to_string())?;
    *slot = Some(connection);
    Ok(())
}

/// Closes the open input, if any.
#[tauri::command]
pub fn midi_disconnect(state: State<MidiState>) -> Result<(), String> {
    let mut slot = state.connection.lock().map_err(|e| e.to_string())?;
    if let Some(previous) = slot.take() {
        previous.close();
    }
    Ok(())
}
