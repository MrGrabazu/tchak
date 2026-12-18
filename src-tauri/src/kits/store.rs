//! Where kits live on disk, the catalog of kits that can be downloaded, and the downloads.
//!
//! Kits are never shipped with the app: they are downloaded on request from their author's
//! official address, kept whole (every microphone, every layer) in the app's data folder, and
//! can be deleted at any time. Kits already on the disk can also be added (used in place).

use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

/// A kit that can be downloaded. Only these addresses are ever downloaded.
pub struct CatalogKit {
    pub id: &'static str,
    pub name: &'static str,
    pub author: &'static str,
    pub license: &'static str,
    pub homepage: &'static str,
    pub url: &'static str,
    /// Size of the download as announced by the author, in bytes.
    pub approx_bytes: u64,
}

pub const CATALOG: [CatalogKit; 4] = [
    CatalogKit {
        id: "virtuosity-drums",
        name: "Virtuosity Drums",
        author: "Versilian Studios",
        license: "CC0 1.0",
        homepage: "https://versilian-studios.com/virtuosity-drums/",
        url: "https://versilian-studios.com/Distro/Virtuosity_Drums_v0.925.zip",
        approx_bytes: 1_100_000_000,
    },
    CatalogKit {
        id: "big-rusty-drums",
        name: "Big Rusty Drums",
        author: "Karoryfer Lecords",
        license: "CC0 1.0",
        homepage: "https://shop.karoryfer.com/pages/free-big-rusty-drums",
        url: "https://github.com/sfzinstruments/karoryfer.big-rusty-drums/releases/download/v1.100/Big_Rusty_Drums_1100.zip",
        approx_bytes: 2_300_000_000,
    },
    CatalogKit {
        id: "unruly-drums",
        name: "Unruly Drums",
        author: "Karoryfer Lecords",
        license: "CC0 1.0",
        homepage: "https://shop.karoryfer.com/pages/free-unruly-drums",
        url: "https://github.com/sfzinstruments/karoryfer.unruly-drums/releases/download/v1.100/Unruly_Drums_1100.zip",
        approx_bytes: 2_000_000_000,
    },
    CatalogKit {
        id: "gogodze-phu-vol-2",
        name: "Gogodze Phu Vol. II",
        author: "Karoryfer Lecords",
        license: "CC0 1.0",
        homepage: "https://shop.karoryfer.com/pages/free-gogodze-phu-vol-ii",
        url: "https://github.com/sfzinstruments/karoryfer.gogodze-phu-vol-ii/releases/download/v1.001/Karoryfer_Gogodze_Phu_vol_II.v1.001.zip",
        approx_bytes: 133_000_000,
    },
];

pub fn catalog_kit(id: &str) -> Option<&'static CatalogKit> {
    CATALOG.iter().find(|k| k.id == id)
}

/// What is written next to a kit's files (`tchak-kit.json`), or kept for a kit added from the
/// disk (`custom-kits.json`).
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KitInfo {
    pub id: String,
    pub name: String,
    pub author: String,
    pub license: String,
    pub homepage: String,
    /// Folder of the kit's files.
    pub path: PathBuf,
    /// Added from the disk (used in place; deleting it only forgets it).
    pub custom: bool,
}

const INFO_FILE: &str = "tchak-kit.json";
const CUSTOM_FILE: &str = "custom-kits.json";

pub fn kit_dir(root: &Path, id: &str) -> PathBuf {
    root.join(id)
}

/// Every kit: downloaded ones (folders of `root` with an info file) and added ones.
pub fn installed(root: &Path) -> Vec<KitInfo> {
    let mut kits: Vec<KitInfo> = fs::read_dir(root)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| fs::read(entry.path().join(INFO_FILE)).ok())
        .filter_map(|bytes| serde_json::from_slice(&bytes).ok())
        .collect();
    kits.extend(custom_kits(root));
    kits.sort_by_key(|k| k.name.to_lowercase());
    kits
}

fn custom_kits(root: &Path) -> Vec<KitInfo> {
    fs::read(root.join(CUSTOM_FILE))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn save_custom_kits(root: &Path, kits: &[KitInfo]) -> Result<(), String> {
    fs::create_dir_all(root).map_err(|e| e.to_string())?;
    let json = serde_json::to_vec_pretty(kits).map_err(|e| e.to_string())?;
    fs::write(root.join(CUSTOM_FILE), json).map_err(|e| e.to_string())
}

/// Adds a kit from the disk: the folder of the chosen `.sfz` file, used in place.
pub fn add_custom(root: &Path, sfz_file: &Path) -> Result<KitInfo, String> {
    if !sfz_file
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("sfz"))
    {
        return Err("Choose an .sfz file".into());
    }
    let folder = sfz_file.parent().ok_or("Invalid kit path")?.to_path_buf();
    let name = folder
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "Kit".into());
    let mut kits = custom_kits(root);
    if let Some(existing) = kits.iter().find(|k| k.path == folder) {
        return Ok(existing.clone());
    }
    let kit = KitInfo {
        // Unique even after other kits were forgotten.
        id: format!(
            "custom-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0, |d| d.as_nanos())
        ),
        name,
        author: String::new(),
        license: String::new(),
        homepage: String::new(),
        path: folder,
        custom: true,
    };
    kits.push(kit.clone());
    save_custom_kits(root, &kits)?;
    Ok(kit)
}

/// Deletes a downloaded kit's files, or forgets a kit added from the disk (its files stay).
pub fn delete(root: &Path, id: &str) -> Result<(), String> {
    let mut customs = custom_kits(root);
    if customs.iter().any(|k| k.id == id) {
        customs.retain(|k| k.id != id);
        return save_custom_kits(root, &customs);
    }
    if catalog_kit(id).is_none() {
        return Err(format!("Unknown kit: {id}"));
    }
    for path in [kit_dir(root, id), partial_file(root, id)] {
        if path.is_dir() {
            fs::remove_dir_all(&path).map_err(|e| e.to_string())?;
        } else if path.exists() {
            fs::remove_file(&path).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// Size of a folder on disk, in bytes.
pub fn disk_size(path: &Path) -> u64 {
    fs::read_dir(path)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| match entry.file_type() {
            Ok(t) if t.is_dir() => disk_size(&entry.path()),
            Ok(_) => entry.metadata().map_or(0, |m| m.len()),
            Err(_) => 0,
        })
        .sum()
}

/// The kit's programs: `.sfz` files that are not included by another one (relative paths,
/// sorted).
pub fn programs(kit: &Path) -> Vec<String> {
    let mut files = Vec::new();
    collect_sfz(kit, &mut files);
    let included: Vec<String> = files
        .iter()
        .filter_map(|f| fs::read(f).ok())
        .flat_map(|bytes| {
            String::from_utf8_lossy(&bytes)
                .lines()
                .filter_map(|l| l.trim().strip_prefix("#include"))
                .map(|rest| {
                    let name = rest.trim().trim_matches('"').replace('\\', "/");
                    name.rsplit('/').next().unwrap_or("").to_ascii_lowercase()
                })
                .collect::<Vec<_>>()
        })
        .collect();
    let mut programs: Vec<String> = files
        .iter()
        .filter(|f| {
            let name = f
                .file_name()
                .map(|n| n.to_string_lossy().to_ascii_lowercase());
            !name.is_some_and(|n| included.contains(&n))
        })
        .filter_map(|f| f.strip_prefix(kit).ok())
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .collect();
    programs.sort();
    programs
}

fn collect_sfz(dir: &Path, out: &mut Vec<PathBuf>) {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_sfz(&path, out);
        } else if path
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("sfz"))
        {
            out.push(path);
        }
    }
}

/// A program path inside the kit, refused if it leaves the kit's folder.
pub fn program_path(kit: &Path, program: &str) -> Result<PathBuf, String> {
    let relative = Path::new(program);
    let safe = relative
        .components()
        .all(|c| matches!(c, Component::Normal(_)));
    if !safe || !program.to_ascii_lowercase().ends_with(".sfz") {
        return Err(format!("Invalid program: {program}"));
    }
    Ok(kit.join(relative))
}

// ---------- downloads ----------

fn partial_file(root: &Path, id: &str) -> PathBuf {
    root.join(format!("{id}.zip.part"))
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase", tag = "state")]
pub enum DownloadEvent {
    Downloading { received: u64, total: Option<u64> },
    Extracting { done: u64, total: u64 },
    Done,
    Cancelled,
    Failed { error: String },
}

/// Downloads a catalog kit (resuming a previous partial download), then unpacks it into its
/// folder. Blocking: run it on a thread of its own. `report` receives the progress.
pub fn download(
    root: &Path,
    kit: &CatalogKit,
    cancel: &AtomicBool,
    report: &dyn Fn(DownloadEvent),
) -> Result<bool, String> {
    fs::create_dir_all(root).map_err(|e| e.to_string())?;
    let part = partial_file(root, kit.id);
    let existing = fs::metadata(&part).map_or(0, |m| m.len());

    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_connect(Some(Duration::from_secs(30)))
        .build()
        .into();
    let mut request = agent.get(kit.url);
    if existing > 0 {
        request = request.header("Range", &format!("bytes={existing}-"));
    }
    let response = request.call().map_err(|e| e.to_string())?;
    let resumed = response.status().as_u16() == 206;
    let length = response
        .headers()
        .get("content-length")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<u64>().ok());
    let mut received = if resumed { existing } else { 0 };
    let total = length.map(|l| l + received);

    let mut file = fs::OpenOptions::new()
        .create(true)
        .write(true)
        .append(resumed)
        .truncate(!resumed)
        .open(&part)
        .map_err(|e| e.to_string())?;
    let mut body = response.into_body();
    let mut reader = body.with_config().limit(u64::MAX).reader();
    let mut buffer = vec![0u8; 256 * 1024];
    let mut last_report = 0u64;
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Ok(false);
        }
        let n = reader.read(&mut buffer).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        file.write_all(&buffer[..n]).map_err(|e| e.to_string())?;
        received += n as u64;
        if received - last_report >= 1 << 20 {
            last_report = received;
            report(DownloadEvent::Downloading { received, total });
        }
    }
    file.flush().map_err(|e| e.to_string())?;
    drop(file);
    if total.is_some_and(|t| received < t) {
        return Err("The download was interrupted".into());
    }

    // Unpack into a temporary folder, then move it into place.
    let target = kit_dir(root, kit.id);
    let unpacking = root.join(format!("{}.unpacking", kit.id));
    let _ = fs::remove_dir_all(&unpacking);
    extract(&part, &unpacking, cancel, report)?;
    if cancel.load(Ordering::Relaxed) {
        let _ = fs::remove_dir_all(&unpacking);
        return Ok(false);
    }
    let info = KitInfo {
        id: kit.id.into(),
        name: kit.name.into(),
        author: kit.author.into(),
        license: kit.license.into(),
        homepage: kit.homepage.into(),
        path: target.clone(),
        custom: false,
    };
    let json = serde_json::to_vec_pretty(&info).map_err(|e| e.to_string())?;
    fs::write(unpacking.join(INFO_FILE), json).map_err(|e| e.to_string())?;
    let _ = fs::remove_dir_all(&target);
    fs::rename(&unpacking, &target).map_err(|e| e.to_string())?;
    let _ = fs::remove_file(&part);
    Ok(true)
}

/// Unpacks a ZIP archive. Entries that would land outside `dest` are skipped.
pub fn extract(
    archive: &Path,
    dest: &Path,
    cancel: &AtomicBool,
    report: &dyn Fn(DownloadEvent),
) -> Result<(), String> {
    let file = fs::File::open(archive).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipArchive::new(std::io::BufReader::new(file))
        .map_err(|e| format!("The downloaded file is not a valid archive: {e}"))?;
    let total = zip.len() as u64;
    for i in 0..zip.len() {
        if cancel.load(Ordering::Relaxed) {
            return Ok(());
        }
        let mut entry = zip.by_index(i).map_err(|e| e.to_string())?;
        let Some(relative) = entry.enclosed_name() else {
            continue;
        };
        let out = dest.join(relative);
        if entry.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = out.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut file = fs::File::create(&out).map_err(|e| e.to_string())?;
            std::io::copy(&mut entry, &mut file).map_err(|e| e.to_string())?;
        }
        if i % 50 == 0 {
            report(DownloadEvent::Extracting {
                done: i as u64,
                total,
            });
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("tchak-store-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn finds_programs_but_not_included_files() {
        let kit = temp("programs");
        fs::create_dir_all(kit.join("Programs/mappings")).unwrap();
        fs::write(
            kit.join("Programs/01-basic.sfz"),
            "#include \"mappings/kick.sfz\"\n",
        )
        .unwrap();
        fs::write(kit.join("Programs/02-full.sfz"), "<region> sample=a.wav").unwrap();
        fs::write(
            kit.join("Programs/mappings/kick.sfz"),
            "<region> sample=k.wav",
        )
        .unwrap();
        assert_eq!(
            programs(&kit),
            vec!["Programs/01-basic.sfz", "Programs/02-full.sfz"]
        );
        fs::remove_dir_all(&kit).unwrap();
    }

    #[test]
    fn program_paths_stay_inside_the_kit() {
        let kit = Path::new("kits/a");
        assert!(program_path(kit, "Programs/kit.sfz").is_ok());
        assert!(program_path(kit, "../b/kit.sfz").is_err());
        assert!(program_path(kit, "C:/Windows/kit.sfz").is_err());
        assert!(program_path(kit, "Programs/kit.wav").is_err());
    }

    #[test]
    fn adds_lists_and_forgets_a_kit_from_the_disk() {
        let root = temp("custom-root");
        let elsewhere = temp("custom-kit");
        fs::write(elsewhere.join("kit.sfz"), "").unwrap();
        let kit = add_custom(&root, &elsewhere.join("kit.sfz")).unwrap();
        assert!(kit.custom);
        // Adding the same folder twice gives the same kit.
        assert_eq!(
            add_custom(&root, &elsewhere.join("kit.sfz")).unwrap().id,
            kit.id
        );
        assert_eq!(installed(&root).len(), 1);
        delete(&root, &kit.id).unwrap();
        assert!(installed(&root).is_empty());
        // Its files are left alone.
        assert!(elsewhere.join("kit.sfz").exists());
        assert!(add_custom(&root, &elsewhere.join("kit.wav")).is_err());
        fs::remove_dir_all(&root).unwrap();
        fs::remove_dir_all(&elsewhere).unwrap();
    }

    #[test]
    fn deletes_a_downloaded_kit() {
        let root = temp("delete");
        let dir = kit_dir(&root, "gogodze-phu-vol-2");
        fs::create_dir_all(dir.join("Samples")).unwrap();
        fs::write(dir.join("Samples/a.wav"), [0u8; 10]).unwrap();
        assert_eq!(disk_size(&dir), 10);
        delete(&root, "gogodze-phu-vol-2").unwrap();
        assert!(!dir.exists());
        assert!(delete(&root, "not-a-kit").is_err());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn the_catalog_only_points_to_official_https_addresses() {
        for kit in &CATALOG {
            assert!(kit.url.starts_with("https://"), "{}", kit.id);
            assert!(kit.homepage.starts_with("https://"), "{}", kit.id);
            assert_eq!(kit.license, "CC0 1.0");
        }
    }
}
