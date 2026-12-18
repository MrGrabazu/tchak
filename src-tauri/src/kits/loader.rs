//! Turns an SFZ program into a sound bank for the engine: one sound per MIDI note, samples
//! decoded (WAV, FLAC) in parallel and converted to the output sample rate.

use super::sfz::{self, Region};
use crate::engine::mixer::{Bank, Sample, Sound, Zone};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

/// Decoded audio: interleaved floats in [-1, 1].
pub struct Audio {
    pub channels: usize,
    pub sample_rate: u32,
    pub data: Vec<f32>,
}

pub fn decode(path: &Path) -> Result<Audio, String> {
    let fail = |e: &dyn std::fmt::Display| format!("{}: {e}", path.display());
    let extension = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase);
    match extension.as_deref() {
        Some("wav") => {
            let mut reader = hound::WavReader::open(path).map_err(|e| fail(&e))?;
            let spec = reader.spec();
            let data = match spec.sample_format {
                hound::SampleFormat::Float => reader
                    .samples::<f32>()
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|e| fail(&e))?,
                hound::SampleFormat::Int => {
                    let scale = 1.0 / (1u64 << (spec.bits_per_sample - 1)) as f32;
                    reader
                        .samples::<i32>()
                        .map(|s| s.map(|v| v as f32 * scale))
                        .collect::<Result<Vec<_>, _>>()
                        .map_err(|e| fail(&e))?
                }
            };
            Ok(Audio {
                channels: spec.channels as usize,
                sample_rate: spec.sample_rate,
                data,
            })
        }
        Some("flac") => {
            let mut reader = claxon::FlacReader::open(path).map_err(|e| fail(&e))?;
            let info = reader.streaminfo();
            let scale = 1.0 / (1u64 << (info.bits_per_sample - 1)) as f32;
            let data = reader
                .samples()
                .map(|s| s.map(|v| v as f32 * scale))
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| fail(&e))?;
            Ok(Audio {
                channels: info.channels as usize,
                sample_rate: info.sample_rate,
                data,
            })
        }
        _ => Err(fail(&"unsupported audio format (WAV and FLAC only)")),
    }
}

/// Converts to `rate` with cubic (Hermite) interpolation: no audible change for the small
/// conversions of drum kits (44.1 ↔ 48 kHz).
pub fn resample(audio: &Audio, rate: u32) -> Vec<f32> {
    if audio.sample_rate == rate || audio.data.is_empty() {
        return audio.data.clone();
    }
    let ch = audio.channels.max(1);
    let frames = audio.data.len() / ch;
    let step = audio.sample_rate as f64 / rate as f64;
    let out_frames = ((frames as f64) / step).floor() as usize;
    let at = |frame: isize, c: usize| -> f32 {
        let f = frame.clamp(0, frames as isize - 1) as usize;
        audio.data[f * ch + c]
    };
    let mut out = Vec::with_capacity(out_frames * ch);
    for i in 0..out_frames {
        let pos = i as f64 * step;
        let base = pos.floor() as isize;
        let t = (pos - base as f64) as f32;
        for c in 0..ch {
            let (y0, y1, y2, y3) = (
                at(base - 1, c),
                at(base, c),
                at(base + 1, c),
                at(base + 2, c),
            );
            let a = -0.5 * y0 + 1.5 * y1 - 1.5 * y2 + 0.5 * y3;
            let b = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3;
            let c1 = -0.5 * y0 + 0.5 * y2;
            out.push(((a * t + b) * t + c1) * t + y1);
        }
    }
    out
}

/// Notes a kit may leave empty, and the note to play instead (General MIDI neighbours).
const FALLBACKS: [(u8, u8); 12] = [
    (35, 36),
    (40, 38),
    (37, 38),
    (41, 43),
    (45, 47),
    (48, 50),
    (22, 42),
    (26, 46),
    (52, 49),
    (55, 49),
    (57, 49),
    (59, 51),
];

/// Loads an SFZ program at `sample_rate`. `progress(done, total)` is called as samples load.
pub fn load_program(
    sfz_file: &Path,
    sample_rate: u32,
    progress: &(dyn Fn(usize, usize) + Sync),
) -> Result<Bank, String> {
    let regions = sfz::parse(sfz_file, &sfz::Disk)?;
    if regions.is_empty() {
        return Err(format!("No playable sound in {}", sfz_file.display()));
    }

    // Each (file, start offset) is decoded once, even when several regions use it.
    let mut keys: Vec<(PathBuf, u64)> = Vec::new();
    let mut index_of: HashMap<(PathBuf, u64), usize> = HashMap::new();
    for r in &regions {
        let key = (r.sample.clone(), r.offset);
        if !index_of.contains_key(&key) {
            index_of.insert(key.clone(), keys.len());
            keys.push(key);
        }
    }

    let total = keys.len();
    let next = AtomicUsize::new(0);
    let done = AtomicUsize::new(0);
    let decoded: Mutex<Vec<Option<Sample>>> = Mutex::new((0..total).map(|_| None).collect());
    let errors: Mutex<Vec<String>> = Mutex::new(Vec::new());
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get());
    std::thread::scope(|scope| {
        for _ in 0..threads {
            scope.spawn(|| loop {
                let i = next.fetch_add(1, Ordering::Relaxed);
                if i >= total {
                    break;
                }
                let (path, offset) = &keys[i];
                match decode(path) {
                    Ok(audio) => {
                        let channels = audio.channels.clamp(1, 2);
                        let mut data = resample(&audio, sample_rate);
                        if audio.channels > 2 {
                            // Keep the first two channels.
                            data = data
                                .chunks(audio.channels)
                                .flat_map(|f| f[..2].to_vec())
                                .collect();
                        }
                        let skip = (*offset as f64 * sample_rate as f64 / audio.sample_rate as f64)
                            as usize
                            * channels;
                        let sample = Sample::from_f32(channels, &data[skip.min(data.len())..]);
                        decoded.lock().unwrap()[i] = Some(sample);
                    }
                    Err(e) => errors.lock().unwrap().push(e),
                }
                progress(done.fetch_add(1, Ordering::Relaxed) + 1, total);
            });
        }
    });

    let decoded = decoded.into_inner().unwrap();
    let errors = errors.into_inner().unwrap();
    if decoded.iter().all(Option::is_none) {
        return Err(errors
            .first()
            .cloned()
            .unwrap_or_else(|| "No sample could be read".into()));
    }
    if !errors.is_empty() {
        eprintln!(
            "{} sample(s) could not be read, first: {}",
            errors.len(),
            errors[0]
        );
    }

    // Samples that failed are left out; the bank keeps a compact list.
    let mut samples = Vec::new();
    let mut new_index = vec![usize::MAX; total];
    for (i, sample) in decoded.into_iter().enumerate() {
        if let Some(sample) = sample {
            new_index[i] = samples.len();
            samples.push(sample);
        }
    }

    let mut sounds = vec![Sound::default(); 128];
    for region in &regions {
        let index = new_index[index_of[&(region.sample.clone(), region.offset)]];
        if index == usize::MAX {
            continue;
        }
        for key in region.lo_key..=region.hi_key {
            sounds[key as usize].zones.push(zone_of(region, index));
        }
    }
    for (empty, instead) in FALLBACKS {
        if sounds[empty as usize].zones.is_empty() {
            sounds[empty as usize] = sounds[instead as usize].clone();
        }
    }
    Ok(Bank::new(sounds, samples))
}

fn zone_of(r: &Region, sample: usize) -> Zone {
    Zone {
        sample,
        lo_velocity: r.lo_velocity,
        hi_velocity: r.hi_velocity,
        seq_length: r.seq_length,
        seq_position: r.seq_position,
        lo_rand: r.lo_rand,
        hi_rand: r.hi_rand,
        gain: r.gain,
        velocity_curve: r.velocity_curve,
        group: r.group,
        off_by: r.off_by,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_wav(path: &Path, rate: u32, values: &[i16]) {
        let spec = hound::WavSpec {
            channels: 1,
            sample_rate: rate,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        };
        let mut w = hound::WavWriter::create(path, spec).unwrap();
        for v in values {
            w.write_sample(*v).unwrap();
        }
        w.finalize().unwrap();
    }

    #[test]
    fn resamples_a_ramp_smoothly() {
        let audio = Audio {
            channels: 1,
            sample_rate: 44_100,
            data: (0..441).map(|i| i as f32 / 441.0).collect(),
        };
        let out = resample(&audio, 48_000);
        assert_eq!(out.len(), 480);
        // A straight line stays a straight line.
        for (i, y) in out.iter().enumerate().take(470).skip(2) {
            let expected = i as f32 * (44_100.0 / 48_000.0) / 441.0;
            assert!((y - expected).abs() < 1e-4, "{i}: {y} vs {expected}");
        }
    }

    #[test]
    fn loads_a_program_from_disk() {
        let dir = std::env::temp_dir().join(format!("tchak-kit-test-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("samples")).unwrap();
        write_wav(&dir.join("samples/kick.wav"), 48_000, &[16384, 0, 0, 0]);
        write_wav(&dir.join("samples/snare.wav"), 48_000, &[8192, 8192]);
        std::fs::write(
            dir.join("kit.sfz"),
            "<control> default_path=samples/\n\
             <region> key=36 sample=kick.wav\n\
             <region> key=38 sample=snare.wav\n\
             <region> key=39 sample=missing.wav\n",
        )
        .unwrap();
        let calls = AtomicUsize::new(0);
        let bank = load_program(&dir.join("kit.sfz"), 48_000, &|_, _| {
            calls.fetch_add(1, Ordering::Relaxed);
        })
        .unwrap();
        assert_eq!(bank.sounds.len(), 128);
        assert_eq!(bank.samples.len(), 2);
        assert_eq!(bank.sounds[36].zones.len(), 1);
        // 35 (acoustic bass drum) falls back to the kick; the missing sample is left out.
        assert_eq!(bank.sounds[35].zones.len(), 1);
        assert!(bank.sounds[39].zones.is_empty());
        assert_eq!(calls.load(Ordering::Relaxed), 3);
        assert_eq!(bank.samples[bank.sounds[36].zones[0].sample].data[0], 16384);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
