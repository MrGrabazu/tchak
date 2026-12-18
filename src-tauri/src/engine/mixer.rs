//! Sample playback in the audio thread: a bank of sounds and a fixed pool of voices.
//!
//! Real-time rules: `trigger` and `render` never allocate, lock or block. The voice pool is
//! allocated once; samples are decoded (and resampled to the output rate) before they reach
//! the audio thread.

/// Interleaved audio at the output sample rate.
#[derive(Debug)]
pub struct Sample {
    /// 1 (mono, played on both sides) or 2 (stereo).
    pub channels: usize,
    pub data: Box<[f32]>,
}

impl Sample {
    pub fn frames(&self) -> usize {
        self.data.len() / self.channels.max(1)
    }
}

/// The recordings of one velocity range; variants are played in turn (round robin).
#[derive(Debug)]
pub struct Layer {
    /// Highest velocity played by this layer (layers are sorted by it).
    pub max_velocity: u8,
    pub variants: Vec<Sample>,
}

#[derive(Debug)]
pub struct Sound {
    pub layers: Vec<Layer>,
    /// Loudness follows `(velocity / 127) ^ curve`; 0 = same loudness at every velocity
    /// (sampled layers already sound louder or softer).
    pub velocity_curve: f32,
    pub gain: f32,
    /// Choke group this sound belongs to (0 = none).
    pub group: u32,
    /// Stopped when a sound of this group starts (0 = never): an open hi-hat is cut by the
    /// closed hi-hat and the pedal.
    pub off_by: u32,
}

#[derive(Debug, Default)]
pub struct Bank {
    pub sounds: Vec<Sound>,
    /// Next variant to play, per sound.
    round_robin: Vec<usize>,
}

impl Bank {
    pub fn new(sounds: Vec<Sound>) -> Self {
        let round_robin = vec![0; sounds.len()];
        Self {
            sounds,
            round_robin,
        }
    }
}

/// Voices that can sound at once. A busy kit with long cymbals stays far below this.
pub const MAX_VOICES: usize = 128;
/// A choked voice fades out over this long, to avoid a click.
const CHOKE_SECONDS: f32 = 0.005;
pub const MASTER_GAIN: f32 = 0.8;

#[derive(Clone, Copy, Debug, Default)]
struct Voice {
    active: bool,
    sound: usize,
    layer: usize,
    variant: usize,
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

impl Mixer {
    pub fn new(sample_rate: f32) -> Self {
        Self {
            voices: vec![Voice::default(); MAX_VOICES],
            started: 0,
            choke_step: 1.0 / (CHOKE_SECONDS * sample_rate).max(1.0),
        }
    }

    /// Cuts every voice at once (a new bank replaces the sounds they play).
    pub fn silence(&mut self) {
        for voice in &mut self.voices {
            voice.active = false;
        }
    }

    #[cfg(test)]
    pub fn active_voices(&self) -> usize {
        self.voices.iter().filter(|v| v.active).count()
    }

    /// Starts `sound` at `offset` frames into the next rendered block.
    pub fn trigger(&mut self, bank: &mut Bank, sound: usize, velocity: u8, offset: usize) {
        let Some(s) = bank.sounds.get(sound) else {
            return;
        };
        let velocity = velocity.clamp(1, 127);
        let Some(layer) = s
            .layers
            .iter()
            .position(|l| l.max_velocity >= velocity)
            .or(s.layers.len().checked_sub(1))
        else {
            return;
        };
        let variants = s.layers[layer].variants.len();
        if variants == 0 {
            return;
        }
        let variant = bank.round_robin[sound] % variants;
        bank.round_robin[sound] = (variant + 1) % variants;

        if s.group != 0 {
            for voice in &mut self.voices {
                if voice.active
                    && bank.sounds[voice.sound].off_by == s.group
                    && voice.fade_step == 0.0
                {
                    voice.fade_step = self.choke_step;
                }
            }
        }

        let loudness = if s.velocity_curve > 0.0 {
            (velocity as f32 / 127.0).powf(s.velocity_curve)
        } else {
            1.0
        };
        let index = match self.voices.iter().position(|v| !v.active) {
            Some(free) => free,
            None => {
                // All busy: replace the oldest.
                let (oldest, _) = self
                    .voices
                    .iter()
                    .enumerate()
                    .min_by_key(|(_, v)| v.age)
                    .unwrap();
                oldest
            }
        };
        self.started += 1;
        self.voices[index] = Voice {
            active: true,
            sound,
            layer,
            variant,
            position: 0,
            delay: offset,
            gain: loudness * s.gain,
            fade_step: 0.0,
            fade: 1.0,
            age: self.started,
        };
    }

    /// Mixes the voices into `out` (interleaved, `channels` per frame), replacing its content.
    pub fn render(&mut self, bank: &Bank, out: &mut [f32], channels: usize) {
        out.fill(0.0);
        let channels = channels.max(1);
        let frames = out.len() / channels;
        for voice in &mut self.voices {
            if !voice.active {
                continue;
            }
            let Some(sample) = bank
                .sounds
                .get(voice.sound)
                .and_then(|s| s.layers.get(voice.layer))
                .and_then(|l| l.variants.get(voice.variant))
            else {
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
                    let x = sample.data[voice.position];
                    (x, x)
                } else {
                    let i = voice.position * sample.channels;
                    (sample.data[i], sample.data[i + 1])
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

    /// A sound made of one click (1.0 then silence), with `layers` velocity layers.
    pub fn click_sound(frames: usize, curve: f32) -> Sound {
        let mut data = vec![0.0; frames];
        data[0] = 1.0;
        Sound {
            layers: vec![Layer {
                max_velocity: 127,
                variants: vec![Sample {
                    channels: 1,
                    data: data.into(),
                }],
            }],
            velocity_curve: curve,
            gain: 1.0,
            group: 0,
            off_by: 0,
        }
    }

    #[test]
    fn starts_at_the_requested_frame() {
        let mut bank = Bank::new(vec![click_sound(10, 0.0)]);
        let mut mixer = Mixer::new(48_000.0);
        mixer.trigger(&mut bank, 0, 127, 37);
        let mut out = vec![0.0; 64 * 2];
        mixer.render(&bank, &mut out, 2);
        let first = out.iter().position(|x| *x != 0.0).unwrap();
        assert_eq!(first / 2, 37);
        assert_eq!(out[37 * 2], MASTER_GAIN);
        assert_eq!(out[37 * 2 + 1], MASTER_GAIN);
    }

    #[test]
    fn carries_a_late_start_to_the_next_block() {
        let mut bank = Bank::new(vec![click_sound(10, 0.0)]);
        let mut mixer = Mixer::new(48_000.0);
        mixer.trigger(&mut bank, 0, 127, 70);
        let mut out = vec![0.0; 64];
        mixer.render(&bank, &mut out, 1);
        assert!(out.iter().all(|x| *x == 0.0));
        mixer.render(&bank, &mut out, 1);
        assert_eq!(out.iter().position(|x| *x != 0.0), Some(6));
    }

    #[test]
    fn picks_the_velocity_layer_and_alternates_variants() {
        let sample = |value: f32| Sample {
            channels: 1,
            data: vec![value; 4].into(),
        };
        let sound = Sound {
            layers: vec![
                Layer {
                    max_velocity: 60,
                    variants: vec![sample(0.1)],
                },
                Layer {
                    max_velocity: 127,
                    variants: vec![sample(0.5), sample(0.6)],
                },
            ],
            velocity_curve: 0.0,
            gain: 1.0,
            group: 0,
            off_by: 0,
        };
        let mut bank = Bank::new(vec![sound]);
        let mut mixer = Mixer::new(48_000.0);
        let mut heard = Vec::new();
        for velocity in [30, 100, 100, 100] {
            mixer.trigger(&mut bank, 0, velocity, 0);
            let mut out = vec![0.0; 1];
            mixer.render(&bank, &mut out, 1);
            heard.push((out[0] / MASTER_GAIN * 10.0).round() / 10.0);
            mixer.silence();
        }
        assert_eq!(heard, vec![0.1, 0.5, 0.6, 0.5]);
    }

    #[test]
    fn velocity_curve_sets_the_loudness() {
        let mut bank = Bank::new(vec![click_sound(4, 1.4)]);
        let mut mixer = Mixer::new(48_000.0);
        mixer.trigger(&mut bank, 0, 64, 0);
        let mut out = vec![0.0; 4];
        mixer.render(&bank, &mut out, 1);
        let expected = (64.0f32 / 127.0).powf(1.4) * MASTER_GAIN;
        assert!((out[0] - expected).abs() < 1e-6);
    }

    #[test]
    fn a_closed_hi_hat_chokes_the_open_one() {
        let long = |group, off_by| Sound {
            layers: vec![Layer {
                max_velocity: 127,
                variants: vec![Sample {
                    channels: 1,
                    data: vec![0.5; 48_000].into(),
                }],
            }],
            velocity_curve: 0.0,
            gain: 1.0,
            group,
            off_by,
        };
        // 0 = open hi-hat (stopped by group 1), 1 = closed hi-hat (group 1).
        let mut bank = Bank::new(vec![long(0, 1), long(1, 0)]);
        let mut mixer = Mixer::new(48_000.0);
        mixer.trigger(&mut bank, 0, 127, 0);
        let mut out = vec![0.0; 1000];
        mixer.render(&bank, &mut out, 1);
        assert_eq!(mixer.active_voices(), 1);
        mixer.trigger(&mut bank, 1, 127, 0);
        mixer.render(&bank, &mut out, 1); // 5 ms = 240 frames of fade
        assert_eq!(mixer.active_voices(), 1);
    }

    #[test]
    fn replaces_the_oldest_voice_when_full() {
        let mut bank = Bank::new(vec![click_sound(48_000, 0.0)]);
        let mut mixer = Mixer::new(48_000.0);
        for _ in 0..MAX_VOICES + 10 {
            mixer.trigger(&mut bank, 0, 100, 0);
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
