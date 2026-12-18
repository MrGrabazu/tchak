//! A reader for the part of the SFZ format that drum kits use.
//!
//! Supported: `#include`, `#define`, `<control>` (`default_path`, `set_ccN`), the
//! `<global>` / `<master>` / `<group>` / `<region>` hierarchy, `sample`, `key` / `lokey` /
//! `hikey`, `lovel` / `hivel`, `seq_length` / `seq_position`, `lorand` / `hirand`, `volume`,
//! `amplitude`, `amp_veltrack`, `group` / `off_by`, `offset`, `trigger`, and controller
//! conditions and levels (`loccN` / `hiccN`, `amplitude_onccN`, `volume_onccN`), evaluated
//! with the controllers' default values. Microphone levels of multi-mic kits work that way.
//!
//! Not supported (not needed to play drums from a sequencer): pitch, filters, envelopes,
//! release triggers, loops, crossfades.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// One sample of the kit and when it plays.
#[derive(Clone, Debug, PartialEq)]
pub struct Region {
    pub sample: PathBuf,
    pub lo_key: u8,
    pub hi_key: u8,
    pub lo_velocity: u8,
    pub hi_velocity: u8,
    pub seq_length: u32,
    pub seq_position: u32,
    pub lo_rand: f32,
    pub hi_rand: f32,
    /// Linear gain (from `volume`, `amplitude` and the controller levels).
    pub gain: f32,
    /// Loudness follows `(velocity / 127) ^ curve` (SFZ `amp_veltrack`: 100 % → 2).
    pub velocity_curve: f32,
    pub group: u32,
    pub off_by: u32,
    /// First frame of the sample to play.
    pub offset: u64,
}

/// Reads files for `#include`; tests use a map instead of the disk.
pub trait Source {
    fn read(&self, path: &Path) -> Result<String, String>;
}

pub struct Disk;

impl Source for Disk {
    fn read(&self, path: &Path) -> Result<String, String> {
        let bytes = std::fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
        // Some kits are saved in Latin-1: keep what can be read.
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }
}

/// Controller values for the hi-hat pedal (CC 4): 0 = open, 127 = closed, as in General
/// MIDI kits. Notes of the closed and pedal hi-hat are read with the pedal down, notes of the
/// open hi-hat with the pedal up, so kits that choose the sample with CC 4 sound right.
const HI_HAT_PEDAL_CC: usize = 4;
fn hi_hat_pedal(note: u8) -> Option<u8> {
    match note {
        22 | 42 | 44 => Some(127),
        26 | 46 => Some(0),
        _ => None,
    }
}

/// The regions of the kit, with sample paths resolved against the main file's folder.
pub fn parse(main: &Path, source: &dyn Source) -> Result<Vec<Region>, String> {
    let root = main.parent().unwrap_or(Path::new(""));
    let mut defines = HashMap::new();
    let text = preprocess(main, root, source, &mut defines, 0)?;
    let raw = read_regions(&text);

    let mut regions = Vec::new();
    for (opcodes, controls) in raw {
        regions.extend(build_regions(&opcodes, &controls, root)?);
    }
    Ok(regions)
}

/// Expands `#include` and `#define`, and removes comments.
fn preprocess(
    file: &Path,
    root: &Path,
    source: &dyn Source,
    defines: &mut HashMap<String, String>,
    depth: usize,
) -> Result<String, String> {
    if depth > 16 {
        return Err("SFZ includes are nested too deeply".into());
    }
    let text = strip_comments(&source.read(file)?);
    let mut out = String::with_capacity(text.len());
    for line in text.lines() {
        let trimmed = line.trim_start();
        if let Some(rest) = trimmed.strip_prefix("#define") {
            let mut parts = rest.split_whitespace();
            if let (Some(name), Some(value)) = (parts.next(), parts.next()) {
                defines.insert(name.to_string(), value.to_string());
            }
            continue;
        }
        let line = substitute(line, defines);
        if let Some(rest) = line.trim_start().strip_prefix("#include") {
            let name = rest.trim().trim_matches('"').replace('\\', "/");
            // Includes are relative to the main file's folder.
            let included = preprocess(&root.join(&name), root, source, defines, depth + 1)?;
            out.push_str(&included);
            out.push('\n');
            continue;
        }
        out.push_str(&line);
        out.push('\n');
    }
    Ok(out)
}

fn strip_comments(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    loop {
        let line = rest.find("//");
        let block = rest.find("/*");
        match (line, block) {
            (Some(l), b) if b.is_none_or(|b| l < b) => {
                out.push_str(&rest[..l]);
                rest = &rest[l..];
                rest = rest.find('\n').map_or("", |n| &rest[n..]);
            }
            (_, Some(b)) => {
                out.push_str(&rest[..b]);
                rest = rest[b..].find("*/").map_or("", |e| &rest[b + e + 2..]);
            }
            _ => {
                out.push_str(rest);
                return out;
            }
        }
    }
}

/// Replaces `$NAME` by its `#define` value (longest names first).
fn substitute(line: &str, defines: &HashMap<String, String>) -> String {
    if !line.contains('$') {
        return line.to_string();
    }
    let mut names: Vec<&String> = defines.keys().collect();
    names.sort_by_key(|n| std::cmp::Reverse(n.len()));
    let mut out = line.to_string();
    for name in names {
        out = out.replace(name.as_str(), &defines[name]);
    }
    out
}

type Opcodes = HashMap<String, String>;

/// Every region with the opcodes it inherits, and the `<control>` opcodes in force.
fn read_regions(text: &str) -> Vec<(Opcodes, Opcodes)> {
    let mut control = Opcodes::new();
    let mut global = Opcodes::new();
    let mut master = Opcodes::new();
    let mut group = Opcodes::new();
    let mut regions = Vec::new();

    let mut current: Option<String> = None;
    let mut body = Opcodes::new();
    let mut flush = |header: Option<&str>,
                     body: Opcodes,
                     control: &mut Opcodes,
                     global: &mut Opcodes,
                     master: &mut Opcodes,
                     group: &mut Opcodes| {
        match header {
            Some("control") => control.extend(body),
            Some("global") => {
                *global = body;
                master.clear();
                group.clear();
            }
            Some("master") => {
                *master = body;
                group.clear();
            }
            Some("group") => *group = body,
            Some("region") => {
                let mut merged = global.clone();
                merged.extend(master.clone());
                merged.extend(group.clone());
                merged.extend(body);
                regions.push((merged, control.clone()));
            }
            _ => {}
        }
    };

    let mut rest = text;
    while !rest.is_empty() {
        match rest.find('<') {
            Some(start) => {
                parse_opcodes(&rest[..start], &mut body);
                let Some(end) = rest[start..].find('>') else {
                    break;
                };
                let header = rest[start + 1..start + end].trim().to_ascii_lowercase();
                flush(
                    current.as_deref(),
                    std::mem::take(&mut body),
                    &mut control,
                    &mut global,
                    &mut master,
                    &mut group,
                );
                current = Some(header);
                rest = &rest[start + end + 1..];
            }
            None => {
                parse_opcodes(rest, &mut body);
                rest = "";
            }
        }
    }
    flush(
        current.as_deref(),
        body,
        &mut control,
        &mut global,
        &mut master,
        &mut group,
    );
    regions
}

/// Reads `name=value` pairs. A value runs until the next `name=` (so sample paths may contain
/// spaces) or the end of the line.
fn parse_opcodes(text: &str, into: &mut Opcodes) {
    for line in text.lines() {
        let mut starts = Vec::new(); // (name start, '=' position)
        let bytes = line.as_bytes();
        for (i, &b) in bytes.iter().enumerate() {
            if b != b'=' {
                continue;
            }
            let mut s = i;
            while s > 0 && (bytes[s - 1].is_ascii_alphanumeric() || bytes[s - 1] == b'_') {
                s -= 1;
            }
            let at_word_start = s == 0 || bytes[s - 1].is_ascii_whitespace();
            if s < i && at_word_start {
                starts.push((s, i));
            }
        }
        for (k, &(s, eq)) in starts.iter().enumerate() {
            let end = starts.get(k + 1).map_or(line.len(), |&(next, _)| next);
            let name = line[s..eq].to_ascii_lowercase();
            let value = line[eq + 1..end].trim().to_string();
            into.insert(name, value);
        }
    }
}

/// A key number, or a note name ("c4" = 60, "f#2", "eb3").
fn parse_key(value: &str) -> Option<u8> {
    if let Ok(n) = value.parse::<i32>() {
        return u8::try_from(n).ok().filter(|n| *n < 128);
    }
    let lower = value.to_ascii_lowercase();
    let mut chars = lower.chars();
    let base = match chars.next()? {
        'c' => 0,
        'd' => 2,
        'e' => 4,
        'f' => 5,
        'g' => 7,
        'a' => 9,
        'b' => 11,
        _ => return None,
    };
    let rest: String = chars.collect();
    let (shift, octave) = if let Some(o) = rest.strip_prefix('#') {
        (1, o)
    } else if let Some(o) = rest.strip_prefix('b') {
        (-1, o)
    } else {
        (0, rest.as_str())
    };
    let octave: i32 = octave.parse().ok()?;
    u8::try_from((octave + 1) * 12 + base + shift)
        .ok()
        .filter(|n| *n < 128)
}

fn number<T: std::str::FromStr>(o: &Opcodes, name: &str) -> Option<T> {
    o.get(name).and_then(|v| v.parse().ok())
}

/// Controller number of an opcode like `locc64` or `amplitude_oncc101` (`prefix` = "locc").
fn cc_opcodes<'a>(o: &'a Opcodes, prefix: &'a str) -> impl Iterator<Item = (usize, f32)> + 'a {
    o.iter().filter_map(move |(name, value)| {
        let cc: usize = name.strip_prefix(prefix)?.parse().ok()?;
        Some((cc, value.parse().ok()?))
    })
}

/// The region for each key it covers (controller conditions depend on the key: the hi-hat).
fn build_regions(o: &Opcodes, control: &Opcodes, root: &Path) -> Result<Vec<Region>, String> {
    let Some(sample) = o.get("sample") else {
        return Ok(Vec::new());
    };
    // Built-in generators (`*silence`, `*sine`…) are not files: nothing to play for drums.
    if sample.starts_with('*') {
        return Ok(Vec::new());
    }
    match o.get("trigger").map(|t| t.to_ascii_lowercase()) {
        None => {}
        Some(t) if t == "attack" || t == "first" => {}
        Some(_) => return Ok(Vec::new()), // release, legato…
    }
    let (lo_key, hi_key) = match o.get("key").and_then(|k| parse_key(k)) {
        Some(k) => (k, k),
        None => (
            o.get("lokey").and_then(|k| parse_key(k)).unwrap_or(0),
            o.get("hikey").and_then(|k| parse_key(k)).unwrap_or(127),
        ),
    };
    if lo_key > hi_key {
        return Ok(Vec::new());
    }

    let default_path = control.get("default_path").map_or("", String::as_str);
    let path = root.join(format!("{default_path}{sample}").replace('\\', "/"));
    let mut defaults = [0f32; 128];
    for (cc, value) in cc_opcodes(control, "set_cc") {
        if cc < 128 {
            defaults[cc] = value;
        }
    }

    let veltrack = number::<f32>(o, "amp_veltrack").unwrap_or(100.0);
    let base = Region {
        sample: path,
        lo_key,
        hi_key,
        lo_velocity: number::<u8>(o, "lovel").unwrap_or(1).clamp(1, 127),
        hi_velocity: number::<u8>(o, "hivel").unwrap_or(127).clamp(1, 127),
        seq_length: number::<u32>(o, "seq_length").unwrap_or(1).max(1),
        seq_position: number::<u32>(o, "seq_position").unwrap_or(1).max(1),
        lo_rand: number(o, "lorand").unwrap_or(0.0),
        hi_rand: number(o, "hirand").unwrap_or(1.0),
        gain: 1.0,
        velocity_curve: (2.0 * veltrack / 100.0).max(0.0),
        group: number(o, "group").unwrap_or(0),
        off_by: number(o, "off_by").unwrap_or(0),
        offset: number(o, "offset").unwrap_or(0),
    };

    // The controller conditions and levels, for one hi-hat pedal value.
    let evaluate = |pedal: Option<u8>| -> Option<f32> {
        let cc = |n: usize| match (n, pedal) {
            (HI_HAT_PEDAL_CC, Some(p)) => p as f32,
            _ => defaults.get(n).copied().unwrap_or(0.0),
        };
        let lo = cc_opcodes(o, "locc");
        let hi: HashMap<usize, f32> = cc_opcodes(o, "hicc").collect();
        let mut ccs: Vec<usize> = lo.map(|(n, _)| n).chain(hi.keys().copied()).collect();
        ccs.dedup();
        for n in ccs {
            let low = number::<f32>(o, &format!("locc{n}")).unwrap_or(0.0);
            let high = hi.get(&n).copied().unwrap_or(127.0);
            if !(low..=high).contains(&cc(n)) {
                return None;
            }
        }
        let mut db = number::<f32>(o, "volume").unwrap_or(0.0);
        let mut amplitude = number::<f32>(o, "amplitude").unwrap_or(100.0) / 100.0;
        for prefix in ["amplitude_oncc", "amplitude_cc"] {
            for (n, percent) in cc_opcodes(o, prefix) {
                amplitude *= percent / 100.0 * cc(n) / 127.0;
            }
        }
        for prefix in ["volume_oncc", "volume_cc"] {
            for (n, change) in cc_opcodes(o, prefix) {
                db += change * cc(n) / 127.0;
            }
        }
        Some(10f32.powf(db / 20.0) * amplitude)
    };

    let mut regions = Vec::new();
    // Keys that read the hi-hat pedal get their own region; the others share one.
    let mut plain: Option<(u8, u8)> = None;
    for key in lo_key..=hi_key {
        match hi_hat_pedal(key) {
            Some(pedal) => {
                if let Some(gain) = evaluate(Some(pedal)) {
                    regions.push(Region {
                        lo_key: key,
                        hi_key: key,
                        gain,
                        ..base.clone()
                    });
                }
            }
            None => plain = Some(plain.map_or((key, key), |(lo, _)| (lo, key))),
        }
    }
    if let Some((lo, hi)) = plain {
        if let Some(gain) = evaluate(None) {
            // One region for the whole range (split around hi-hat keys only if needed).
            let split = (lo..=hi).any(|k| hi_hat_pedal(k).is_some());
            if split {
                for key in (lo..=hi).filter(|k| hi_hat_pedal(*k).is_none()) {
                    regions.push(Region {
                        lo_key: key,
                        hi_key: key,
                        gain,
                        ..base.clone()
                    });
                }
            } else {
                regions.push(Region {
                    lo_key: lo,
                    hi_key: hi,
                    gain,
                    ..base.clone()
                });
            }
        }
    }
    Ok(regions)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Files(HashMap<&'static str, &'static str>);

    impl Source for Files {
        fn read(&self, path: &Path) -> Result<String, String> {
            let key = path.to_string_lossy().replace('\\', "/");
            self.0
                .get(key.as_str())
                .map(|s| s.to_string())
                .ok_or_else(|| format!("missing {key}"))
        }
    }

    fn parse_files(files: &[(&'static str, &'static str)]) -> Vec<Region> {
        let source = Files(files.iter().copied().collect());
        parse(Path::new("kit/main.sfz"), &source).unwrap()
    }

    #[test]
    fn reads_regions_with_inheritance() {
        let regions = parse_files(&[(
            "kit/main.sfz",
            "// a kit\n<control> default_path=Samples/\n<global> amp_veltrack=50\n\
             <group> key=36 seq_length=2\n\
             <region> sample=Kick 1.wav seq_position=1 lovel=1 hivel=64\n\
             <region> sample=Kick 2.wav seq_position=2 lovel=65 /* soft */ volume=-6\n",
        )]);
        assert_eq!(regions.len(), 2);
        let [a, b] = [&regions[0], &regions[1]];
        assert_eq!(a.sample, Path::new("kit/Samples/Kick 1.wav"));
        assert_eq!(
            (a.lo_key, a.hi_key, a.seq_length, a.seq_position),
            (36, 36, 2, 1)
        );
        assert_eq!((a.lo_velocity, a.hi_velocity), (1, 64));
        assert_eq!(a.velocity_curve, 1.0);
        assert_eq!((b.lo_velocity, b.hi_velocity), (65, 127));
        assert!((b.gain - 0.501).abs() < 0.01);
    }

    #[test]
    fn expands_includes_and_defines() {
        let regions = parse_files(&[
            (
                "kit/main.sfz",
                "#define $SNARE 38\n#include \"maps/snare.sfz\"",
            ),
            ("kit/maps/snare.sfz", "<region> key=$SNARE sample=s.flac\n"),
        ]);
        assert_eq!(regions.len(), 1);
        assert_eq!(regions[0].lo_key, 38);
        assert_eq!(regions[0].sample, Path::new("kit/s.flac"));
    }

    #[test]
    fn reads_note_names_and_skips_release_samples() {
        let regions = parse_files(&[(
            "kit/main.sfz",
            "<region> key=c2 sample=a.wav\n<region> key=d2 sample=b.wav trigger=release\n\
             <region> key=e2 sample=*silence\n",
        )]);
        assert_eq!(regions.len(), 1);
        assert_eq!(regions[0].lo_key, 36);
        assert_eq!(parse_key("f#2"), Some(42));
        assert_eq!(parse_key("eb3"), Some(51));
    }

    #[test]
    fn microphone_levels_follow_the_default_controllers() {
        let regions = parse_files(&[(
            "kit/main.sfz",
            "<control> set_cc101=127 set_cc102=0\n\
             <region> key=36 sample=close.wav amplitude_oncc101=100 locc101=1\n\
             <region> key=36 sample=room.wav amplitude_oncc102=100 locc102=1\n",
        )]);
        // The room mic is off (CC 102 = 0): its region is dropped.
        assert_eq!(regions.len(), 1);
        assert!((regions[0].gain - 1.0).abs() < 1e-6);
    }

    #[test]
    fn hi_hat_regions_follow_the_pedal() {
        let regions = parse_files(&[(
            "kit/main.sfz",
            "<group> lokey=42 hikey=46\n\
             <region> sample=closed.wav locc4=100 hicc4=127\n\
             <region> sample=open.wav locc4=0 hicc4=20\n",
        )]);
        let on = |key: u8| -> Vec<&str> {
            regions
                .iter()
                .filter(|r| (r.lo_key..=r.hi_key).contains(&key))
                .map(|r| r.sample.file_name().unwrap().to_str().unwrap())
                .collect()
        };
        assert_eq!(on(42), vec!["closed.wav"]);
        assert_eq!(on(44), vec!["closed.wav"]);
        assert_eq!(on(46), vec!["open.wav"]);
        // Other keys use the default controller value (0): the open sample.
        assert_eq!(on(43), vec!["open.wav"]);
    }
}
