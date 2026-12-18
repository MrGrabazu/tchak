//! Sampled drum kits: catalog, downloads, kits on disk, and loading an SFZ program into the
//! audio engine. Long tasks run on threads of their own and report through events
//! (`kit-download`, `kit-load`).

pub mod loader;
pub mod sfz;
pub mod store;

use crate::engine::EngineState;
use serde::Serialize;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use store::{DownloadEvent, KitInfo};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
pub struct KitsState {
    /// Cancel flags of the downloads in progress, by kit id.
    downloads: Mutex<HashMap<String, Arc<AtomicBool>>>,
    /// Number of the latest load: an older load that finishes later is dropped.
    load_generation: AtomicU64,
}

fn kits_root(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("kits"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogEntry {
    id: &'static str,
    name: &'static str,
    author: &'static str,
    license: &'static str,
    homepage: &'static str,
    approx_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledKit {
    #[serde(flatten)]
    info: KitInfo,
    disk_bytes: u64,
    programs: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KitsList {
    catalog: Vec<CatalogEntry>,
    installed: Vec<InstalledKit>,
    downloading: Vec<String>,
}

fn describe(info: KitInfo) -> InstalledKit {
    InstalledKit {
        disk_bytes: if info.custom {
            0
        } else {
            store::disk_size(&info.path)
        },
        programs: store::programs(&info.path),
        info,
    }
}

#[tauri::command]
pub fn kits_list(app: AppHandle, state: State<KitsState>) -> Result<KitsList, String> {
    let root = kits_root(&app)?;
    let downloading = state
        .downloads
        .lock()
        .map_err(|e| e.to_string())?
        .keys()
        .cloned()
        .collect();
    Ok(KitsList {
        catalog: store::CATALOG
            .iter()
            .map(|k| CatalogEntry {
                id: k.id,
                name: k.name,
                author: k.author,
                license: k.license,
                homepage: k.homepage,
                approx_bytes: k.approx_bytes,
            })
            .collect(),
        installed: store::installed(&root).into_iter().map(describe).collect(),
        downloading,
    })
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadReport {
    id: String,
    #[serde(flatten)]
    event: DownloadEvent,
}

/// Starts downloading a catalog kit (or resumes it). Progress comes as `kit-download` events.
#[tauri::command]
pub fn kit_download(app: AppHandle, state: State<KitsState>, id: String) -> Result<(), String> {
    let kit = store::catalog_kit(&id).ok_or_else(|| format!("Unknown kit: {id}"))?;
    let root = kits_root(&app)?;
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut downloads = state.downloads.lock().map_err(|e| e.to_string())?;
        if downloads.contains_key(&id) {
            return Ok(());
        }
        downloads.insert(id.clone(), cancel.clone());
    }
    std::thread::Builder::new()
        .name(format!("tchak-download-{id}"))
        .spawn(move || {
            let send = |event: DownloadEvent| {
                let _ = app.emit(
                    "kit-download",
                    DownloadReport {
                        id: id.clone(),
                        event,
                    },
                );
            };
            let outcome = store::download(&root, kit, &cancel, &send);
            if let Ok(mut downloads) = app.state::<KitsState>().downloads.lock() {
                downloads.remove(&id);
            }
            send(match outcome {
                Ok(true) => DownloadEvent::Done,
                Ok(false) => DownloadEvent::Cancelled,
                Err(error) => DownloadEvent::Failed { error },
            });
        })
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Stops a download. What was received is kept, so it can be resumed later.
#[tauri::command]
pub fn kit_cancel(state: State<KitsState>, id: String) -> Result<(), String> {
    if let Some(cancel) = state.downloads.lock().map_err(|e| e.to_string())?.get(&id) {
        cancel.store(true, Ordering::Relaxed);
    }
    Ok(())
}

/// Deletes a downloaded kit (frees its space) or forgets a kit added from the disk.
#[tauri::command]
pub fn kit_delete(app: AppHandle, id: String) -> Result<(), String> {
    store::delete(&kits_root(&app)?, &id)
}

/// Adds a kit already on the disk, from one of its `.sfz` files.
#[tauri::command]
pub fn kit_add(app: AppHandle, path: String) -> Result<InstalledKit, String> {
    let info = store::add_custom(&kits_root(&app)?, &PathBuf::from(path))?;
    Ok(describe(info))
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "state")]
enum LoadEvent {
    Loading { done: usize, total: usize },
    Done { bytes: usize },
    Failed { error: String },
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LoadReport {
    id: String,
    program: String,
    #[serde(flatten)]
    event: LoadEvent,
}

/// Loads a program of a kit into the engine (on a thread; progress as `kit-load` events).
/// The current sounds play until the new ones are ready.
#[tauri::command]
pub fn kit_load(
    app: AppHandle,
    state: State<KitsState>,
    engines: State<EngineState>,
    id: String,
    program: String,
) -> Result<(), String> {
    let engine = engines.get().ok_or("Audio engine is not started")?;
    let root = kits_root(&app)?;
    let kit = store::installed(&root)
        .into_iter()
        .find(|k| k.id == id)
        .ok_or_else(|| format!("Kit not found: {id}"))?;
    let file = store::program_path(&kit.path, &program)?;
    let generation = state.load_generation.fetch_add(1, Ordering::SeqCst) + 1;
    std::thread::Builder::new()
        .name("tchak-kit-load".into())
        .spawn(move || {
            let send = |event: LoadEvent| {
                let _ = app.emit(
                    "kit-load",
                    LoadReport {
                        id: id.clone(),
                        program: program.clone(),
                        event,
                    },
                );
            };
            let last = AtomicU64::new(0);
            let progress = |done: usize, total: usize| {
                // About 50 updates for the whole load.
                let step = (total / 50).max(1) as u64;
                if done == total || done as u64 >= last.load(Ordering::Relaxed) + step {
                    last.store(done as u64, Ordering::Relaxed);
                    send(LoadEvent::Loading { done, total });
                }
            };
            let result = loader::load_program(&file, engine.sample_rate(), &progress);
            let current = app
                .state::<KitsState>()
                .load_generation
                .load(Ordering::SeqCst);
            if current != generation {
                return; // another load was asked for meanwhile
            }
            match result {
                Ok(bank) => {
                    let bytes = bank.sample_bytes();
                    match engine.send_bank(bank, false) {
                        Ok(()) => send(LoadEvent::Done { bytes }),
                        Err(error) => send(LoadEvent::Failed { error }),
                    }
                }
                Err(error) => send(LoadEvent::Failed { error }),
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Downloads the smallest kit of the catalog from its official address, unpacks it and
    /// loads every program. Needs the network: `cargo test -- --ignored real_kit`.
    #[test]
    #[ignore]
    fn real_kit_downloads_and_loads() {
        let root = std::env::temp_dir().join("tchak-real-kit");
        let kit = store::catalog_kit("gogodze-phu-vol-2").unwrap();
        let cancel = AtomicBool::new(false);
        let ok = store::download(&root, kit, &cancel, &|_| {}).expect("download");
        assert!(ok);
        let dir = store::kit_dir(&root, kit.id);
        println!("unpacked: {} MB", store::disk_size(&dir) / 1_000_000);
        let programs = store::programs(&dir);
        println!("programs: {programs:?}");
        assert!(!programs.is_empty());
        for program in &programs {
            let file = store::program_path(&dir, program).unwrap();
            let start = std::time::Instant::now();
            match loader::load_program(&file, 48_000, &|_, _| {}) {
                Ok(bank) => {
                    let notes: Vec<usize> = (0..128)
                        .filter(|n| !bank.sounds[*n].zones.is_empty())
                        .collect();
                    let zones: usize = bank.sounds.iter().map(|s| s.zones.len()).sum();
                    println!(
                        "{program}: {} samples, {} MB in memory, {zones} zones, notes {notes:?}, {:.1} s",
                        bank.samples.len(),
                        bank.sample_bytes() / 1_000_000,
                        start.elapsed().as_secs_f32()
                    );
                }
                Err(e) => println!("{program}: FAILED {e}"),
            }
        }
    }
}

/// Makes an older load that is still running drop its result (the page went back to the
/// built-in sounds).
#[tauri::command]
pub fn kit_unload(state: State<KitsState>) {
    state.load_generation.fetch_add(1, Ordering::SeqCst);
}
