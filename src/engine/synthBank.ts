/**
 * The built-in synthesized kit as sound banks for the native engine: every voice of
 * `DrumSynth` is rendered once (offline, at full velocity), and the engine scales the loudness
 * by velocity with the synth's own curve. Encoded in the binary format read by
 * `src-tauri/src/engine/bank_format.rs`.
 */
import { BUILT_IN_ELEMENTS, type ClickLevel, type KitElement } from '../model';
import { DrumSynth, voiceFor, type VoiceId } from './synth';

/** Order of the sounds in the kit bank. */
export const SYNTH_VOICES: readonly VoiceId[] = [...BUILT_IN_ELEMENTS, 'perc'];
/** Order of the sounds in the click bank (always the synthesized clicks). */
export const CLICK_LEVELS: readonly ClickLevel[] = ['strong', 'medium', 'weak'];
/** Sound numbers from this one on are clicks (`CLICK_BASE` in `mixer.rs`). */
export const CLICK_BASE = 1000;

/** Loudness = (velocity / 127) ^ 1.4, as in `DrumSynth.play`. */
const SYNTH_VELOCITY_CURVE = 1.4;
/** Longest voice (crash) plus its release. */
const RENDER_SECONDS = 2;
/** Samples quieter than this at the end are cut. */
const SILENCE = 1e-4;

/** Which sound an element plays. */
export type SoundOf = (element: Pick<KitElement, 'id' | 'midiNote'>) => number;

/** With the built-in sounds: the synthesized voice. */
export const synthSoundOf: SoundOf = (element) => SYNTH_VOICES.indexOf(voiceFor(element));

/** With a sampled (SFZ) kit: one sound per MIDI note, so the element's note. */
export const sampledSoundOf: SoundOf = (element) => element.midiNote;

export function soundOfClick(level: ClickLevel): number {
  return CLICK_BASE + CLICK_LEVELS.indexOf(level);
}

/** Renders one sound offline, mono, with the trailing silence cut. */
async function render(
  sampleRate: number,
  draw: (synth: DrumSynth, out: AudioNode) => void,
): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, Math.ceil(sampleRate * RENDER_SECONDS), sampleRate);
  draw(new DrumSynth(ctx), ctx.destination);
  const buffer = await ctx.startRendering();
  const data = buffer.getChannelData(0);
  let end = data.length;
  while (end > 0 && Math.abs(data[end - 1]!) < SILENCE) end -= 1;
  return data.slice(0, Math.max(end, 1));
}

interface BankSound {
  curve: number;
  samples: Float32Array;
}

/** Binary sound bank (see the format in `bank_format.rs`). */
export function encodeBank(sounds: readonly BankSound[]): Uint8Array {
  const size = 4 + sounds.reduce((sum, s) => sum + 4 * 5 + 4 * 2 + 4 * 2 + s.samples.length * 4, 0);
  const view = new DataView(new ArrayBuffer(size));
  let pos = 0;
  const u32 = (v: number) => {
    view.setUint32(pos, v, true);
    pos += 4;
  };
  const f32 = (v: number) => {
    view.setFloat32(pos, v, true);
    pos += 4;
  };
  u32(sounds.length);
  for (const sound of sounds) {
    f32(sound.curve);
    f32(1); // gain
    u32(0); // choke group
    u32(0); // choked by
    u32(1); // one layer
    u32(127);
    u32(1); // one variant
    u32(1); // mono
    u32(sound.samples.length);
    for (const x of sound.samples) f32(x);
  }
  return new Uint8Array(view.buffer);
}

/** Renders the synthesized kit and the clicks at `sampleRate`: two banks. */
export async function renderSynthBanks(
  sampleRate: number,
): Promise<{ voices: Uint8Array; clicks: Uint8Array }> {
  const voices = await Promise.all(
    SYNTH_VOICES.map((voice) =>
      render(sampleRate, (synth, out) => synth.play(voice, 0, 127, out)).then((samples) => ({
        curve: SYNTH_VELOCITY_CURVE,
        samples,
      })),
    ),
  );
  const clicks = await Promise.all(
    CLICK_LEVELS.map((level) =>
      render(sampleRate, (synth, out) => synth.click(level, 0, out)).then((samples) => ({
        curve: 0,
        samples,
      })),
    ),
  );
  return { voices: encodeBank(voices), clicks: encodeBank(clicks) };
}
