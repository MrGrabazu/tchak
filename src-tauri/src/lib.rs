//! Native side of Tchak: window, file dialogs, file read/write, MIDI input and the audio
//! engine.

mod engine;
mod kits;
mod midi;

use std::path::Path;
use tauri::{Emitter, Manager};

/// Files the app is allowed to read and write: projects, MIDI and MusicXML exports.
const ALLOWED_EXTENSIONS: [&str; 4] = ["tchak", "mid", "midi", "musicxml"];

fn check_extension(path: &str) -> Result<(), String> {
    let ext = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase());
    match ext {
        Some(e) if ALLOWED_EXTENSIONS.contains(&e.as_str()) => Ok(()),
        _ => Err(format!("Unsupported file type: {path}")),
    }
}

/// Reads a project file chosen by the user.
#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    check_extension(&path)?;
    std::fs::read_to_string(&path).map_err(|e| e.to_string())
}

/// Reads a MIDI file chosen by the user (MIDI import). The bytes reach the page as an
/// `ArrayBuffer`, without JSON encoding.
#[tauri::command]
fn read_binary_file(path: String) -> Result<tauri::ipc::Response, String> {
    check_extension(&path)?;
    std::fs::read(&path)
        .map(tauri::ipc::Response::new)
        .map_err(|e| e.to_string())
}

/// Writes a project or MIDI file chosen by the user.
#[tauri::command]
fn write_file(path: String, contents: Vec<u8>) -> Result<(), String> {
    check_extension(&path)?;
    std::fs::write(&path, contents).map_err(|e| e.to_string())
}

/// The `.tchak` file in a command line (Windows passes the file double-clicked in Explorer).
/// The first argument is the program itself.
fn project_arg<I: IntoIterator<Item = String>>(args: I) -> Option<String> {
    args.into_iter()
        .skip(1)
        .find(|arg| arg.to_ascii_lowercase().ends_with(".tchak"))
}

/// Project file the app was opened with, if any.
#[tauri::command]
fn startup_file() -> Option<String> {
    project_arg(std::env::args())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // First: a second launch (another double-click) is handed to the running window.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            if let Some(path) = project_arg(args) {
                let _ = app.emit("open-file", path);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(midi::MidiState::default())
        .manage(engine::EngineState::default())
        .manage(kits::KitsState::default())
        .invoke_handler(tauri::generate_handler![
            read_text_file,
            read_binary_file,
            write_file,
            startup_file,
            midi::midi_inputs,
            midi::midi_connect,
            midi::midi_disconnect,
            engine::engine_start,
            engine::engine_load_sounds,
            engine::engine_program,
            engine::engine_play,
            engine::engine_stop,
            engine::engine_hit,
            engine::engine_pad_sounds,
            engine::engine_status,
            kits::kits_list,
            kits::kit_download,
            kits::kit_cancel,
            kits::kit_delete,
            kits::kit_add,
            kits::kit_load,
            kits::kit_unload
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tchak");
}

#[cfg(test)]
mod tests {
    use super::{check_extension, project_arg};

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn finds_the_project_in_the_command_line() {
        assert_eq!(
            project_arg(args(&["tchak.exe", "C:\\songs\\Groove.TCHAK"])),
            Some("C:\\songs\\Groove.TCHAK".to_string())
        );
        assert_eq!(project_arg(args(&["tchak.exe"])), None);
        assert_eq!(
            project_arg(args(&["tchak.exe", "--flag", "notes.txt"])),
            None
        );
        // The program path is never taken for a project.
        assert_eq!(project_arg(args(&["weird.tchak"])), None);
    }

    #[test]
    fn accepts_project_and_midi_files() {
        assert!(check_extension("C:/songs/groove.tchak").is_ok());
        assert!(check_extension("/home/me/groove.MID").is_ok());
        assert!(check_extension("groove.midi").is_ok());
        assert!(check_extension("groove.musicxml").is_ok());
    }

    #[test]
    fn rejects_other_files() {
        assert!(check_extension("C:/Windows/system.ini").is_err());
        assert!(check_extension("no_extension").is_err());
    }
}
