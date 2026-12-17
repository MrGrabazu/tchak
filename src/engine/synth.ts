import {
  isBuiltInElement,
  type BuiltInElementId,
  type ClickLevel,
  type KitElement,
} from '../model';

/**
 * Synthesized drum kit: placeholder sounds until a sampled kit is added.
 * Every sound builds short-lived Web Audio nodes that are released once they stop.
 */

export type VoiceId = BuiltInElementId | 'perc';

/** General MIDI notes → built-in voices, for custom kit elements. */
const GM_VOICES: Record<number, VoiceId> = {
  35: 'kick',
  36: 'kick',
  37: 'rimshot',
  38: 'snare',
  40: 'snare',
  41: 'tom_floor',
  42: 'hh_closed',
  43: 'tom_floor',
  44: 'hh_pedal',
  45: 'tom_mid',
  46: 'hh_open',
  47: 'tom_mid',
  48: 'tom_high',
  49: 'crash',
  50: 'tom_high',
  51: 'ride',
  52: 'crash',
  53: 'ride_bell',
  55: 'crash',
  57: 'crash',
  59: 'ride',
};

export function voiceFor(element: Pick<KitElement, 'id' | 'midiNote'>): VoiceId {
  if (isBuiltInElement(element.id)) return element.id;
  return GM_VOICES[element.midiNote] ?? 'perc';
}

/** Frequency ratios of the classic six-oscillator metallic cymbal. */
const METAL_RATIOS = [2, 3, 4.16, 5.43, 6.79, 8.21];

export class DrumSynth {
  private readonly noiseBuffer: AudioBuffer;

  constructor(private readonly ctx: BaseAudioContext) {
    const length = ctx.sampleRate * 2;
    this.noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }

  /**
   * @param velocity MIDI velocity 1–127
   * @param out node to connect to
   */
  play(voice: VoiceId, time: number, velocity: number, out: AudioNode): void {
    const v = Math.pow(Math.min(127, Math.max(1, velocity)) / 127, 1.4);
    switch (voice) {
      case 'kick':
        this.tone(out, time, v, { type: 'sine', from: 150, to: 45, glide: 0.12, decay: 0.45 });
        this.noise(out, time, v * 0.3, { type: 'highpass', freq: 3000, decay: 0.01 });
        break;
      case 'snare':
        this.tone(out, time, v * 0.6, {
          type: 'triangle',
          from: 190,
          to: 160,
          glide: 0.08,
          decay: 0.12,
        });
        this.noise(out, time, v * 0.8, { type: 'highpass', freq: 1500, decay: 0.2 });
        break;
      case 'rimshot':
        this.tone(out, time, v * 0.5, {
          type: 'square',
          from: 420,
          to: 400,
          glide: 0.02,
          decay: 0.05,
        });
        this.noise(out, time, v * 0.6, { type: 'bandpass', freq: 4000, decay: 0.03 });
        break;
      case 'tom_high':
        this.tom(out, time, v, 220);
        break;
      case 'tom_mid':
        this.tom(out, time, v, 165);
        break;
      case 'tom_floor':
        this.tom(out, time, v, 110);
        break;
      case 'hh_closed':
        this.metal(out, time, v * 0.5, { highpass: 7000, decay: 0.05 });
        break;
      case 'hh_pedal':
        this.metal(out, time, v * 0.35, { highpass: 6000, decay: 0.08 });
        break;
      case 'hh_open':
        this.metal(out, time, v * 0.5, { highpass: 7000, decay: 0.45 });
        break;
      case 'crash':
        this.metal(out, time, v * 0.45, { highpass: 5000, decay: 1.4 });
        this.noise(out, time, v * 0.4, { type: 'highpass', freq: 4000, decay: 1.6 });
        break;
      case 'ride':
        this.metal(out, time, v * 0.35, { highpass: 4000, decay: 0.9 });
        this.tone(out, time, v * 0.08, {
          type: 'sine',
          from: 3200,
          to: 3200,
          glide: 0,
          decay: 0.6,
        });
        break;
      case 'ride_bell':
        this.metal(out, time, v * 0.3, { highpass: 2500, decay: 1 });
        this.tone(out, time, v * 0.2, { type: 'sine', from: 820, to: 820, glide: 0, decay: 0.9 });
        this.tone(out, time, v * 0.12, {
          type: 'sine',
          from: 1240,
          to: 1240,
          glide: 0,
          decay: 0.7,
        });
        break;
      case 'perc':
        this.tone(out, time, v * 0.6, {
          type: 'sine',
          from: 600,
          to: 560,
          glide: 0.05,
          decay: 0.12,
        });
        break;
    }
  }

  click(level: ClickLevel, time: number, out: AudioNode): void {
    const freq = { strong: 1760, medium: 1320, weak: 880 }[level];
    const gain = { strong: 0.6, medium: 0.45, weak: 0.3 }[level];
    this.tone(out, time, gain, { type: 'sine', from: freq, to: freq, glide: 0, decay: 0.04 });
  }

  private envelope(out: AudioNode, time: number, peak: number, decay: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.002 + decay);
    g.connect(out);
    return g;
  }

  private tone(
    out: AudioNode,
    time: number,
    peak: number,
    o: { type: OscillatorType; from: number; to: number; glide: number; decay: number },
  ): void {
    const osc = this.ctx.createOscillator();
    osc.type = o.type;
    osc.frequency.setValueAtTime(o.from, time);
    if (o.glide > 0 && o.to !== o.from) {
      osc.frequency.exponentialRampToValueAtTime(o.to, time + o.glide);
    }
    osc.connect(this.envelope(out, time, peak, o.decay));
    osc.start(time);
    osc.stop(time + o.decay + 0.05);
  }

  private noise(
    out: AudioNode,
    time: number,
    peak: number,
    o: { type: BiquadFilterType; freq: number; decay: number },
  ): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = o.type;
    filter.frequency.value = o.freq;
    src.connect(filter);
    filter.connect(this.envelope(out, time, peak, o.decay));
    src.start(time);
    src.stop(time + o.decay + 0.05);
  }

  private metal(
    out: AudioNode,
    time: number,
    peak: number,
    o: { highpass: number; decay: number },
  ): void {
    const bandpass = this.ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 10000;
    const highpass = this.ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = o.highpass;
    bandpass.connect(highpass);
    highpass.connect(this.envelope(out, time, peak, o.decay));
    for (const ratio of METAL_RATIOS) {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 40 * ratio;
      osc.connect(bandpass);
      osc.start(time);
      osc.stop(time + o.decay + 0.05);
    }
  }

  private tom(out: AudioNode, time: number, v: number, freq: number): void {
    this.tone(out, time, v * 0.9, {
      type: 'sine',
      from: freq,
      to: freq * 0.75,
      glide: 0.3,
      decay: 0.5,
    });
    this.noise(out, time, v * 0.15, { type: 'lowpass', freq: 3000, decay: 0.05 });
  }
}
