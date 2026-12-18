//! Sample playback in the audio thread: banks of sounds and a fixed pool of voices.
//!
//! A sound is a set of zones, as in SFZ: each zone plays one sample for a velocity range, a
//! round-robin position and a random range. One hit can start several zones at once (one per
//! microphone of a multi-mic kit).
//!
//! Real-time rules: `trigger` and `render` never allocate, lock or block. The voice pool is
//! allocated once; samples are decoded (and resampled to the output rate) before they reach
//! the audio thread. Samples are kept as 16-bit integers: half the memory of floats, and far
//! below what can be heard.

/// Interleaved 16-bit audio at the output sample rate.
#[derive(Debug)]
pub struct Sample {
    /// 1 (mono, played on both sides) or 2 (stereo).
    pub channels: usize,
    pub data: Box<[i16]>,
}

impl Sample {
    pub fn frames(&self) -> usize {
        self.data.len() / self.channels.max(1)
    }

    /// Converts floats in [-1, 1] (clamped).
    pub fn from_f32(channels: usize, data: &[f32]) -> Self {
        let data = data
            .iter()
            .map(|x| (x.clamp(-1.0, 1.0) * i16::MAX as f32).round() as i16)
            .collect();
        Self { channels, data }
    }
}

/// One sample, and when it plays.
#[derive(Clone, Debug)]
pub struct Zone {
    /// Index in `Bank::samples`.
    pub sample: usize,
    pub lo_velocity: u8,
    pub hi_velocity: u8,
    /// Round robin: plays on hit `seq_position` (1-based) of every `seq_length` hits.
    pub seq_length: u32,
    pub seq_position: u32,
    /// Random round robin: plays when the hit's random number is in `[lo_rand, hi_rand)`.
    pub lo_rand: f32,
    pub hi_rand: f32,
    /// Linear gain.
    pub gain: f32,
    /// Loudness follows `(velocity / 127) ^ curve`; 0 = same loudness at every velocity.
    pub velocity_curve: f32,
    /// Choke group this zone belongs to (0 = none).
    pub group: u32,
    /// Stopped when a zone of this group starts (0 = never): an open hi-hat is cut by the
    /// closed hi-hat and the pedal.
    pub off_by: u32,
}

impl Zone {
    /// A zone playing `sample` at every velocity.
    pub fn new(sample: usize) -> Self {
        Self {
            sample,
            lo_velocity: 1,
            hi_velocity: 127,
            seq_length: 1,
            seq_position: 1,
            lo_rand: 0.0,
            hi_rand: 1.0,
            gain: 1.0,
            velocity_curve: 0.0,
            group: 0,
            off_by: 0,
        }
    }
}

#[derive(Clone, Debug, Default)]
pub struct Sound {
    pub zones: Vec<Zone>,
}

#[derive(Debug, Default)]
pub struct Bank {
    pub sounds: Vec<Sound>,
    pub samples: Vec<Sample>,
    /// Hits played so far, per sound (round robin).
    hits: Vec<u32>,
    random: u32,
}

impl Bank {
    pub fn new(sounds: Vec<Sound>, samples: Vec<Sample>) -> Self {
        let hits = vec![0; sounds.len()];
        Self {
            sounds,
            samples,
            hits,
            random: 0x9e37_79b9,
        }
    }

    /// Memory used by the samples, in bytes.
    pub fn sample_bytes(&self) -> usize {
        self.samples.iter().map(|s| s.data.len() * 2).sum()
    }

    /// Next number in [0, 1) (xorshift: no allocation, no lock).
    fn next_random(&mut self) -> f32 {
        let mut x = self.random;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.random = x;
        (x >> 8) as f32 / (1u32 << 24) as f32
    }
}

/// Sounds from this index on are metronome clicks (second bank).
pub const CLICK_BASE: u16 = 1000;

/// Voices that can sound at once. A busy multi-mic kit with long cymbals stays below this.
pub const MAX_VOICES: usize = 256;
/// A choked voice fades out over this long, to avoid a click.
const CHOKE_SECONDS: f32 = 0.005;
pub const MASTER_GAIN: f32 = 0.8;
const I16_SCALE: f32 = 1.0 / i16::MAX as f32;

#[derive(Clone, Copy, Debug, Default)]
struct Voice {
    active: bool,
    /// 0 = kit, 1 = clicks.
    bank: usize,
    sound: usize,
    zone: usize,
    sample: usize,
    /// Next frame of the sample.
    position: usize,
    /// Frames of the current block to wait before starting (sample-accurate start).
    delay: usize,
    gain: f32,
    /// Gain removed per frame while fading out (0 = not fading).
    fade_step: f32,
    fade: f32,
    /// Start order, to replace the oldest voice when all are busy.
    age: u64,
}

pub struct Mixer {
    voices: Vec<Voice>,
    started: u64,
    choke_step: f32,
}

/// The kit (sounds by index) and the metronome clicks (`CLICK_BASE` + index).
pub type Banks = [Box<Bank>; 2];

impl Mixer {
    pub fn new(sample_rate: f32) -> Self {
        Self {
            voices: vec![Voice::default(); MAX_VOICES],
            started: 0,
            choke_step: 1.0 / (CHOKE_SECONDS * sample_rate).max(1.0),
        }
    }

    /// Cuts the voices of a bank at once (a new bank replaces the sounds they play).
    pub fn silence(&mut self, bank: usize) {
        for voice in &mut self.voices {
            if voice.bank == bank {
                voice.active = false;
            }
        }
    }

    #[cfg(test)]
    pub fn active_voices(&self) -> usize {
        self.voices.iter().filter(|v| v.active).count()
    }

    fn free_voice(&self) -> usize {
        self.voices
            .iter()
            .position(|v| !v.active)
            .unwrap_or_else(|| {
                // All busy: replace the oldest.
                let (oldest, _) = self
                    .voices
                    .iter()
                    .enumerate()
                    .min_by_key(|(_, v)| v.age)
                    .unwrap();
                oldest
            })
    }

    /// Starts `sound` at `offset` frames into the next rendered block.
    pub fn trigger(&mut self, banks: &mut Banks, sound: u16, velocity: u8, offset: usize) {
        let (which, index) = if sound >= CLICK_BASE {
            (1, (sound - CLICK_BASE) as usize)
        } else {
            (0, sound as usize)
        };
        let bank = &mut banks[which];
        if index >= bank.sounds.len() {
            return;
        }
        let velocity = velocity.clamp(1, 127);
        let hit = bank.hits[index];
        bank.hits[index] = hit.wrapping_add(1);
        let random = bank.next_random();
        let bank = &*bank;
        let plays = |z: &Zone| {
            (z.lo_velocity..=z.hi_velocity).contains(&velocity)
                && hit % z.seq_length.max(1) + 1 == z.seq_position
                && random >= z.lo_rand
                && random < z.hi_rand
        };

        // Chokes first, so a zone never chokes a voice started by the same hit.
        for zone in bank.sounds[index].zones.iter().filter(|z| plays(z)) {
            if zone.group == 0 {
                continue;
            }
            for voice in &mut self.voices {
                if voice.active
                    && voice.bank == which
                    && voice.fade_step == 0.0
                    && banks_zone(bank, voice).is_some_and(|z| z.off_by == zone.group)
                {
                    voice.fade_step = self.choke_step;
                }
            }
        }

        for (zone_index, zone) in bank.sounds[index].zones.iter().enumerate() {
            if !plays(zone) || zone.sample >= bank.samples.len() {
                continue;
            }
            let loudness = if zone.velocity_curve > 0.0 {
                (velocity as f32 / 127.0).powf(zone.velocity_curve)
            } else {
                1.0
            };
            let slot = self.free_voice();
            self.started += 1;
            self.voices[slot] = Voice {
                active: true,
                bank: which,
                sound: index,
                zone: zone_index,
                sample: zone.sample,
                position: 0,
                delay: offset,
                gain: loudness * zone.gain * I16_SCALE,
                fade_step: 0.0,
                fade: 1.0,
                age: self.started,
            };
        }
    }

    /// Mixes the voices into `out` (interleaved, `channels` per frame), replacing its content.
    pub fn render(&mut self, banks: &Banks, out: &mut [f32], channels: usize) {
        out.fill(0.0);
        let channels = channels.max(1);
        let frames = out.len() / channels;
        for voice in &mut self.voices {
            if !voice.active {
                continue;
            }
            let Some(sample) = banks[voice.bank].samples.get(voice.sample) else {
                voice.active = false;
                continue;
            };
            let length = sample.frames();
            let start = voice.delay.min(frames);
            voice.delay -= start;
            for frame in start..frames {
                if voice.position >= length || voice.fade <= 0.0 {
                    voice.active = false;
                    break;
                }
                let gain = voice.gain * voice.fade;
                let (left, right) = if sample.channels == 1 {
                    let x = sample.data[voice.position] as f32;
                    (x, x)
                } else {
                    let i = voice.position * sample.channels;
                    (sample.data[i] as f32, sample.data[i + 1] as f32)
                };
                let o = frame * channels;
                out[o] += left * gain;
                if channels > 1 {
                    out[o + 1] += right * gain;
                }
                voice.position += 1;
                if voice.fade_step > 0.0 {
                    voice.fade -= voice.fade_step;
                }
            }
            if voice.position >= length {
                voice.active = false;
            }
        }
        for x in out.iter_mut() {
            *x = soft_clip(*x * MASTER_GAIN);
        }
    }
}

fn banks_zone<'a>(bank: &'a Bank, voice: &Voice) -> Option<&'a Zone> {
    bank.sounds.get(voice.sound)?.zones.get(voice.zone)
}

/// Unchanged below 0.8, then bends smoothly towards ±1 instead of clipping hard.
pub fn soft_clip(x: f32) -> f32 {
    let a = x.abs();
    if a <= 0.8 {
        x
    } else {
        x.signum() * (0.8 + 0.2 * ((a - 0.8) / 0.2).tanh())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(values: &[f32]) -> Sample {
        Sample::from_f32(1, values)
    }

    /// A bank of one-zone sounds, each playing a click (1.0 then silence).
    fn clicks(sounds: usize, frames: usize, curve: f32) -> Box<Bank> {
        let mut data = vec![0.0; frames];
        data[0] = 1.0;
        let samples = (0..sounds).map(|_| sample(&data)).collect();
        let sounds = (0..sounds)
            .map(|i| Sound {
                zones: vec![Zone {
                    velocity_curve: curve,
                    ..Zone::new(i)
                }],
            })
            .collect();
        Box::new(Bank::new(sounds, samples))
    }

    fn banks(kit: Box<Bank>) -> Banks {
        [kit, Box::default()]
    }

    fn first_sound(out: &[f32], channels: usize) -> Option<usize> {
        out.iter().position(|x| *x != 0.0).map(|i| i / channels)
    }

    #[test]
    fn starts_at_the_requested_frame() {
        let mut b = banks(clicks(1, 10, 0.0));
        let mut mixer = Mixer::new(48_000.0);
        mixer.trigger(&mut b, 0, 127, 37);
        let mut out = vec![0.0; 64 * 2];
        mixer.render(&b, &mut out, 2);
        assert_eq!(first_sound(&out, 2), Some(37));
        assert!((out[37 * 2] - MASTER_GAIN).abs() < 1e-4);
        assert_eq!(out[37 * 2], out[37 * 2 + 1]);
    }

    #[test]
    fn carries_a_late_start_to_the_next_block() {
        let mut b = banks(clicks(1, 10, 0.0));
        let mut mixer = Mixer::new(48_000.0);
        mixer.trigger(&mut b, 0, 127, 70);
        let mut out = vec![0.0; 64];
        mixer.render(&b, &mut out, 1);
        assert_eq!(first_sound(&out, 1), None);
        mixer.render(&b, &mut out, 1);
        assert_eq!(first_sound(&out, 1), Some(6));
    }

    #[test]
    fn clicks_come_from_the_second_bank() {
        let mut b: Banks = [Box::default(), clicks(2, 4, 0.0)];
        let mut mixer = Mixer::new(48_000.0);
        mixer.trigger(&mut b, CLICK_BASE + 1, 127, 3);
        let mut out = vec![0.0; 8];
        mixer.render(&b, &mut out, 1);
        assert_eq!(first_sound(&out, 1), Some(3));
    }

    /// Value heard for one hit (first frame), rounded to 0.1.
    fn hear(mixer: &mut Mixer, b: &mut Banks, velocity: u8) -> f32 {
        mixer.trigger(b, 0, velocity, 0);
        let mut out = vec![0.0; 1];
        mixer.render(b, &mut out, 1);
        mixer.silence(0);
        (out[0] / MASTER_GAIN * 10.0).round() / 10.0
    }

    #[test]
    fn picks_zones_by_velocity_and_round_robin() {
        let zone = |sample, lo, hi, len, pos| Zone {
            lo_velocity: lo,
            hi_velocity: hi,
            seq_length: len,
            seq_position: pos,
            ..Zone::new(sample)
        };
        let sound = Sound {
            zones: vec![
                zone(0, 1, 60, 1, 1),
                zone(1, 61, 127, 2, 1),
                zone(2, 61, 127, 2, 2),
            ],
        };
        let samples = vec![sample(&[0.1; 4]), sample(&[0.5; 4]), sample(&[0.6; 4])];
        let mut b = banks(Box::new(Bank::new(vec![sound], samples)));
        let mut mixer = Mixer::new(48_000.0);
        let heard: Vec<f32> = [30, 100, 100, 100]
            .iter()
            .map(|&v| hear(&mut mixer, &mut b, v))
            .collect();
        // Hit counter: 0 → soft zone; 1 → position 2; 2 → position 1; 3 → position 2.
        assert_eq!(heard, vec![0.1, 0.6, 0.5, 0.6]);
    }

    #[test]
    fn one_hit_can_play_several_microphones() {
        let sound = Sound {
            zones: vec![Zone::new(0), Zone::new(1)],
        };
        let samples = vec![sample(&[0.2; 4]), sample(&[0.3; 4])];
        let mut b = banks(Box::new(Bank::new(vec![sound], samples)));
        let mut mixer = Mixer::new(48_000.0);
        assert_eq!(hear(&mut mixer, &mut b, 100), 0.5);
    }

    #[test]
    fn random_ranges_split_the_hits() {
        let sound = Sound {
            zones: vec![
                Zone {
                    hi_rand: 0.5,
                    ..Zone::new(0)
                },
                Zone {
                    lo_rand: 0.5,
                    ..Zone::new(1)
                },
            ],
        };
        let samples = vec![sample(&[0.2; 4]), sample(&[0.7; 4])];
        let mut b = banks(Box::new(Bank::new(vec![sound], samples)));
        let mut mixer = Mixer::new(48_000.0);
        let heard: Vec<f32> = (0..200).map(|_| hear(&mut mixer, &mut b, 100)).collect();
        // Always exactly one of the two, and both are used.
        assert!(heard.iter().all(|h| *h == 0.2 || *h == 0.7));
        assert!(heard.contains(&0.2) && heard.contains(&0.7));
    }

    #[test]
    fn velocity_curve_sets_the_loudness() {
        let mut b = banks(clicks(1, 4, 1.4));
        let mut mixer = Mixer::new(48_000.0);
        mixer.trigger(&mut b, 0, 64, 0);
        let mut out = vec![0.0; 4];
        mixer.render(&b, &mut out, 1);
        let expected = (64.0f32 / 127.0).powf(1.4) * MASTER_GAIN;
        assert!((out[0] - expected).abs() < 1e-4);
    }

    #[test]
    fn a_closed_hi_hat_chokes_the_open_one() {
        let sound = |sample, group, off_by| Sound {
            zones: vec![Zone {
                group,
                off_by,
                ..Zone::new(sample)
            }],
        };
        // 0 = open hi-hat (stopped by group 1), 1 = closed hi-hat (group 1).
        let samples = vec![sample(&[0.5; 48_000]), sample(&[0.5; 48_000])];
        let mut b = banks(Box::new(Bank::new(
            vec![sound(0, 0, 1), sound(1, 1, 0)],
            samples,
        )));
        let mut mixer = Mixer::new(48_000.0);
        mixer.trigger(&mut b, 0, 127, 0);
        let mut out = vec![0.0; 1000];
        mixer.render(&b, &mut out, 1);
        assert_eq!(mixer.active_voices(), 1);
        mixer.trigger(&mut b, 1, 127, 0);
        mixer.render(&b, &mut out, 1); // 5 ms = 240 frames of fade
        assert_eq!(mixer.active_voices(), 1);
    }

    #[test]
    fn replaces_the_oldest_voice_when_full() {
        let mut b = banks(clicks(1, 48_000, 0.0));
        let mut mixer = Mixer::new(48_000.0);
        for _ in 0..MAX_VOICES + 10 {
            mixer.trigger(&mut b, 0, 100, 0);
        }
        assert_eq!(mixer.active_voices(), MAX_VOICES);
    }

    #[test]
    fn soft_clip_keeps_normal_levels() {
        assert_eq!(soft_clip(0.5), 0.5);
        assert_eq!(soft_clip(-0.8), -0.8);
        assert!(soft_clip(3.0) <= 1.0 && soft_clip(3.0) > 0.99);
        assert!(soft_clip(0.9) < 0.9 && soft_clip(0.9) > 0.8);
    }
}
