//! Native side of Tchak. MVP: window, file dialogs and file read/write.
//! v2: audio engine (cpal), MIDI input (midir), .mid read/write (midly).

use std::path::Path;

/// Files the app is allowed to read and write: projects and MIDI exports.
const ALLOWED_EXTENSIONS: [&str; 3] = ["tchak", "mid", "midi"];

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

/// Writes a project or MIDI file chosen by the user.
#[tauri::command]
fn write_file(path: String, contents: Vec<u8>) -> Result<(), String> {
    check_extension(&path)?;
    std::fs::write(&path, contents).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![read_text_file, write_file])
        .run(tauri::generate_context!())
        .expect("error while running Tchak");
}

#[cfg(test)]
mod tests {
    use super::check_extension;

    #[test]
    fn accepts_project_and_midi_files() {
        assert!(check_extension("C:/songs/groove.tchak").is_ok());
        assert!(check_extension("/home/me/groove.MID").is_ok());
        assert!(check_extension("groove.midi").is_ok());
    }

    #[test]
    fn rejects_other_files() {
        assert!(check_extension("C:/Windows/system.ini").is_err());
        assert!(check_extension("no_extension").is_err());
    }
}
