//! MIDI input (electronic drum kit), with midir.
//!
//! One input is open at a time. Every message it receives is sent to the page as an
//! `midi-message` event holding the raw bytes; the page maps notes to kit elements.

use midir::{Ignore, MidiInput, MidiInputConnection};
use std::sync::Mutex;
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

/// Opens the input with this name (closing the previous one).
#[tauri::command]
pub fn midi_connect(app: AppHandle, state: State<MidiState>, name: String) -> Result<(), String> {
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
                let _ = app.emit("midi-message", message.to_vec());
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
