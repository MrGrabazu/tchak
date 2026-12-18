//! Binary format of a sound bank sent by the page (the built-in synthesized kit, rendered by
//! the page at the engine's sample rate). Little-endian:
//!
//! ```text
//! u32 sound count
//! per sound:  f32 velocity curve, f32 gain, u32 group, u32 off_by, u32 layer count
//! per layer:  u32 max velocity, u32 variant count
//! per variant: u32 channels (1 or 2), u32 frames, f32 × frames × channels
//! ```

use super::mixer::{Bank, Layer, Sample, Sound};

struct Reader<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl Reader<'_> {
    fn take(&mut self, n: usize) -> Result<&[u8], String> {
        let end = self.pos.checked_add(n).filter(|&e| e <= self.bytes.len());
        let end = end.ok_or("Sound bank is truncated")?;
        let slice = &self.bytes[self.pos..end];
        self.pos = end;
        Ok(slice)
    }

    fn u32(&mut self) -> Result<u32, String> {
        Ok(u32::from_le_bytes(self.take(4)?.try_into().unwrap()))
    }

    fn f32(&mut self) -> Result<f32, String> {
        Ok(f32::from_le_bytes(self.take(4)?.try_into().unwrap()))
    }

    /// A count, refused when larger than `max` (a damaged file must not allocate gigabytes).
    fn count(&mut self, max: u32, what: &str) -> Result<usize, String> {
        let n = self.u32()?;
        if n > max {
            return Err(format!("Sound bank has too many {what}: {n}"));
        }
        Ok(n as usize)
    }
}

pub fn parse_bank(bytes: &[u8]) -> Result<Bank, String> {
    let mut r = Reader { bytes, pos: 0 };
    let sound_count = r.count(1024, "sounds")?;
    let mut sounds = Vec::with_capacity(sound_count);
    for _ in 0..sound_count {
        let velocity_curve = r.f32()?;
        let gain = r.f32()?;
        let group = r.u32()?;
        let off_by = r.u32()?;
        let layer_count = r.count(128, "layers")?;
        let mut layers = Vec::with_capacity(layer_count);
        for _ in 0..layer_count {
            let max_velocity = r.u32()?.min(127) as u8;
            let variant_count = r.count(64, "variants")?;
            let mut variants = Vec::with_capacity(variant_count);
            for _ in 0..variant_count {
                let channels = r.u32()? as usize;
                if channels != 1 && channels != 2 {
                    return Err(format!("Unsupported channel count: {channels}"));
                }
                let frames = r.count(48_000 * 60, "frames")?;
                let raw = r.take(frames * channels * 4)?;
                let (words, _) = raw.as_chunks::<4>();
                let data: Box<[f32]> = words.iter().map(|b| f32::from_le_bytes(*b)).collect();
                variants.push(Sample { channels, data });
            }
            layers.push(Layer {
                max_velocity,
                variants,
            });
        }
        layers.sort_by_key(|l| l.max_velocity);
        sounds.push(Sound {
            layers,
            velocity_curve,
            gain,
            group,
            off_by,
        });
    }
    if r.pos != bytes.len() {
        return Err("Sound bank has trailing bytes".into());
    }
    Ok(Bank::new(sounds))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn push_u32(out: &mut Vec<u8>, v: u32) {
        out.extend_from_slice(&v.to_le_bytes());
    }
    fn push_f32(out: &mut Vec<u8>, v: f32) {
        out.extend_from_slice(&v.to_le_bytes());
    }

    fn one_sound(samples: &[f32]) -> Vec<u8> {
        let mut b = Vec::new();
        push_u32(&mut b, 1); // sounds
        push_f32(&mut b, 1.4);
        push_f32(&mut b, 0.5);
        push_u32(&mut b, 2);
        push_u32(&mut b, 0);
        push_u32(&mut b, 1); // layers
        push_u32(&mut b, 127);
        push_u32(&mut b, 1); // variants
        push_u32(&mut b, 1); // mono
        push_u32(&mut b, samples.len() as u32);
        for s in samples {
            push_f32(&mut b, *s);
        }
        b
    }

    #[test]
    fn reads_a_bank() {
        let bank = parse_bank(&one_sound(&[0.25, -0.5, 1.0])).unwrap();
        let sound = &bank.sounds[0];
        assert_eq!(
            (sound.velocity_curve, sound.gain, sound.group, sound.off_by),
            (1.4, 0.5, 2, 0)
        );
        let sample = &sound.layers[0].variants[0];
        assert_eq!(sample.channels, 1);
        assert_eq!(&*sample.data, &[0.25, -0.5, 1.0]);
    }

    #[test]
    fn refuses_damaged_banks() {
        let good = one_sound(&[0.1, 0.2]);
        assert!(parse_bank(&good[..good.len() - 2]).is_err());
        let mut longer = good.clone();
        longer.push(0);
        assert!(parse_bank(&longer).is_err());
        let mut huge = Vec::new();
        push_u32(&mut huge, u32::MAX);
        assert!(parse_bank(&huge).is_err());
    }
}
