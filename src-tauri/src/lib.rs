//! Native side of Tchak. MVP: window and file dialogs only.
//! v2: audio engine (cpal), MIDI input (midir), .mid read/write (midly).

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Tchak");
}
