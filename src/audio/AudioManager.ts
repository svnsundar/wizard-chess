import { brownNoise, crackle, hallImpulse, panFor, sliderGain, whiteNoise } from './dsp';
import { MusicEngine } from './MusicEngine';
import type { MusicMood } from './music';

export type SoundName =
  | 'footstep'
  | 'stomp'
  | 'land'
  | 'scrape'
  | 'grind'
  | 'lift'
  | 'sift'
  | 'sink'
  | 'hover'
  // captures
  | 'swing'
  | 'impact-metal'
  | 'impact-stone'
  | 'impact-magic'
  | 'graze'
  | 'charge'
  | 'shatter'
  | 'topple'
  | 'fall'
  // special moves and endings
  | 'crack'
  | 'promote'
  | 'rumble'
  | 'doom'
  | 'crumble'
  | 'yield';

export interface PlayOpts {
  /** Board x position for stereo panning. */
  x?: number;
  /** 0..1+ loudness multiplier. */
  gain?: number;
  /** Seconds, for sustained sounds (scrape). */
  duration?: number;
  /** 0..1 extra strength (turn size, step weight). */
  amount?: number;
}

/**
 * All game audio, synthesised with the Web Audio API: no files to download. Master,
 * music and SFX buses (so recorded CC0 sounds can later replace any recipe), and a
 * large-hall convolution reverb fed from both. The context starts on the first user
 * gesture, as browsers require.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  /** The music's own send into the hall reverb, scaled with the music volume. */
  private musicSend!: GainNode;
  private sfxBus!: GainNode;
  private reverbIn!: GainNode;
  private noise!: AudioBuffer;
  private volumes = { music: 0.6, sfx: 0.8, muted: false };
  private ambienceStarted = false;
  private music: MusicEngine | null = null;
  private musicMood: MusicMood = 'title';
  /** Suspended because the tab is hidden (not by the browser's autoplay policy). */
  private hiddenSuspend = false;
  private lastPlayed = new Map<SoundName, number>();

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /** Create / resume the context. Call from a user gesture. */
  unlock(): void {
    if (typeof window === 'undefined' || !('AudioContext' in window)) return;
    if (!this.ctx) this.build(new AudioContext({ latencyHint: 'interactive' }));
    void this.ctx!.resume();
    if (!this.ambienceStarted) this.startAmbience();
  }

  /** The music follows the game: title, calm, tension, victory, defeat or hush. */
  setMusicMood(mood: MusicMood): void {
    this.musicMood = mood;
    this.music?.setMood(mood);
  }

  get currentMusicMood(): MusicMood | null {
    return this.music?.currentMood ?? null;
  }

  /** Pause all sound while the tab is hidden, and pick up again when it returns. */
  setHidden(hidden: boolean): void {
    if (!this.ctx) return;
    if (hidden && this.ctx.state === 'running') {
      this.hiddenSuspend = true;
      this.music?.stop();
      void this.ctx.suspend();
    } else if (!hidden && this.hiddenSuspend) {
      this.hiddenSuspend = false;
      void this.ctx.resume().then(() => this.music?.start());
    }
  }

  setVolumes(v: { music: number; sfx: number; muted: boolean }): void {
    this.volumes = v;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v.muted ? 0 : 1, t, 0.05);
    this.musicBus.gain.setTargetAtTime(sliderGain(v.music) * 0.8, t, 0.05);
    this.musicSend.gain.setTargetAtTime(sliderGain(v.music) * 0.8, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(sliderGain(v.sfx), t, 0.05);
  }

  play(name: SoundName, opts: PlayOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    // don't stack identical sounds landing in the same few milliseconds
    const now = ctx.currentTime;
    if (now - (this.lastPlayed.get(name) ?? -1) < 0.025) return;
    this.lastPlayed.set(name, now);

    const out = this.voice(opts.x ?? 0, opts.gain ?? 1);
    const t = now + 0.005;
    const a = opts.amount ?? 1;
    switch (name) {
      case 'footstep':
        this.thump(out, t, 92, 40, 0.24, 0.85 * a);
        this.burst(out, t, 'lowpass', 650, 0.7, 0.1, 0.32 * a);
        this.debris(out, t + 0.03, 3, 0.05);
        break;
      case 'stomp':
        this.thump(out, t, 68, 26, 0.6, 1.0);
        this.burst(out, t, 'lowpass', 170, 0.7, 1.0, 0.7);
        this.burst(out, t, 'bandpass', 900, 0.8, 0.12, 0.35);
        this.debris(out, t + 0.04, 7, 0.07);
        break;
      case 'land':
        this.thump(out, t, 84, 32, 0.45, 1.0);
        this.burst(out, t, 'bandpass', 1300, 0.7, 0.38, 0.5); // gravel crunch
        this.burst(out, t, 'lowpass', 220, 0.7, 0.7, 0.45);
        this.debris(out, t + 0.03, 9, 0.07);
        break;
      case 'scrape':
        this.scrape(out, t, opts.duration ?? 1, 0.42);
        break;
      case 'grind':
        this.grind(out, t, 0.22 + a * 0.16, 0.28 + a * 0.08, 300);
        break;
      case 'lift':
        this.grind(out, t, 0.18, 0.2, 360);
        this.thump(out, t + 0.02, 150, 85, 0.13, 0.22);
        break;
      case 'hover':
        this.grind(out, t, 0.16, 0.06, 420);
        break;
      case 'sift':
        this.burst(out, t, 'highpass', 2600, 0.5, 0.8, 0.07, 0.2);
        break;
      case 'sink':
        this.thump(out, t, 60, 28, 0.55, 0.7);
        this.burst(out, t, 'lowpass', 320, 0.7, 0.6, 0.4, 0.05);
        this.debris(out, t, 6, 0.06);
        break;
      case 'swing':
        // air torn by a heavy weapon: a band of noise sweeping down
        this.whoosh(out, t, 0.22 + a * 0.14, a > 1 ? 0.3 : 0.2);
        break;
      case 'impact-metal':
        // iron on stone: a deep crunch under a ringing, inharmonic clang
        this.thump(out, t, 110, 38, 0.5, 1.0 * a);
        this.burst(out, t, 'lowpass', 900, 0.7, 0.35, 0.7 * a);
        this.ring(out, t, 420 + Math.random() * 60, [1, 2.76, 5.4, 8.93], 1.1, 0.16 * a);
        this.debris(out, t + 0.02, 12, 0.09);
        break;
      case 'impact-stone':
        // stone on stone: a heavy, dull crunch
        this.thump(out, t, 74, 26, 0.7, 1.1 * a);
        this.burst(out, t, 'lowpass', 260, 0.8, 0.9, 0.8 * a);
        this.burst(out, t, 'bandpass', 1400, 0.9, 0.3, 0.45 * a);
        this.debris(out, t + 0.02, 16, 0.1);
        break;
      case 'impact-magic':
        // the crozier's slam: a boom and a shimmering bell of light
        this.thump(out, t, 64, 22, 0.9, 1.1 * a);
        this.burst(out, t, 'lowpass', 220, 0.7, 1.1, 0.6 * a);
        this.ring(out, t, 660, [1, 1.5, 2.0, 3.01, 4.2], 2.2, 0.09 * a);
        this.debris(out, t + 0.03, 8, 0.06);
        break;
      case 'graze':
        this.ring(out, t, 880, [1, 2.4, 4.1], 0.5, 0.08);
        this.burst(out, t, 'highpass', 3000, 0.7, 0.12, 0.15, 0.002);
        break;
      case 'charge':
        this.ring(out, t, 330, [1, 1.5, 2.0], 0.9, 0.03, 0.25);
        break;
      case 'shatter':
        // the statue gives way: a crack, a roar of crumbling stone, then rubble raining down
        this.burst(out, t, 'bandpass', 2200, 1.2, 0.08, 0.7, 0.001);
        this.burst(out, t + 0.02, 'lowpass', 700, 0.7, 1.3, 0.75 * a, 0.03);
        this.thump(out, t + 0.03, 58, 24, 0.8, 0.8 * a);
        this.debris(out, t + 0.05, 34, 0.11);
        this.debris(out, t + 0.5, 18, 0.07);
        break;
      case 'topple':
        this.grind(out, t, 0.32, 0.32, 240);
        this.thump(out, t + 0.3, 70, 30, 0.5, 0.9);
        this.debris(out, t + 0.32, 8, 0.07);
        break;
      case 'fall':
        // somewhere below in the dark: a muffled crash
        this.thump(out, t + 0.08, 52, 22, 0.9, 0.6);
        this.burst(out, t + 0.08, 'lowpass', 380, 0.7, 1.4, 0.45, 0.04);
        this.debris(out, t + 0.12, 20, 0.05);
        break;
      case 'crack':
        // stone splitting: a sharp snap and a trickle of grit
        this.burst(out, t, 'bandpass', 2600, 1.6, 0.06, 0.55, 0.001);
        this.burst(out, t + 0.01, 'bandpass', 900, 1.1, 0.14, 0.3, 0.002);
        this.debris(out, t + 0.03, 6, 0.06);
        break;
      case 'promote':
        // light bursting out: a rising shimmer swelling into a bright, open chord
        this.swell(out, t, [220, 277.2, 329.6, 440], 1.8, 0.06);
        this.ring(out, t + 0.02, 880, [1, 1.5, 2.0, 3.0], 1.8, 0.07);
        this.thump(out, t, 90, 40, 0.4, 0.6);
        this.debris(out, t + 0.02, 14, 0.07);
        break;
      case 'rumble':
        // check: a low, ominous rumble rolling through the hall
        this.burst(out, t, 'lowpass', 90, 0.8, 1.8, 0.75, 0.35);
        this.thump(out, t, 46, 30, 1.6, 0.45);
        this.swell(out, t, [73.4, 77.8], 1.6, 0.05);
        break;
      case 'doom':
        // checkmate: a deep toll under a dark, dissonant swell
        this.thump(out, t, 50, 24, 2.2, 1.0);
        this.ring(out, t, 98, [1, 2.0, 2.4, 3.0, 4.07], 4.5, 0.14);
        this.swell(out, t + 0.1, [61.7, 73.4, 92.5, 98], 3.6, 0.06);
        this.burst(out, t, 'lowpass', 120, 0.7, 2.4, 0.6, 0.2);
        break;
      case 'crumble':
        this.thump(out, t, 64, 26, 0.7, 0.9);
        this.burst(out, t, 'lowpass', 420, 0.7, 1.2, 0.6, 0.05);
        this.debris(out, t + 0.03, 22, 0.08);
        break;
      case 'yield':
        // a quiet ending: a soft low bell and stone settling
        this.ring(out, t + 0.2, 147, [1, 2.0, 3.0], 3.2, 0.06, 0.08);
        this.grind(out, t, 0.9, 0.12, 200);
        this.thump(out, t + 1.2, 70, 34, 0.5, 0.35);
        break;
    }
  }

  // ---------------------------------------------------------------- graph

  private build(ctx: AudioContext): void {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    // gentle bus compression keeps stacked thuds from clipping
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.connect(this.master);
    this.musicBus = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.musicBus.connect(comp);
    this.sfxBus.connect(comp);

    const reverb = ctx.createConvolver();
    const [l, r] = hallImpulse(ctx.sampleRate);
    const ir = ctx.createBuffer(2, l.length, ctx.sampleRate);
    ir.copyToChannel(l as Float32Array<ArrayBuffer>, 0);
    ir.copyToChannel(r as Float32Array<ArrayBuffer>, 1);
    reverb.buffer = ir;
    this.reverbIn = ctx.createGain();
    this.reverbIn.gain.value = 0.38;
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.reverbIn.connect(reverb).connect(wet).connect(comp);
    this.musicSend = ctx.createGain();
    this.musicSend.connect(this.reverbIn);

    this.noise = this.buffer(whiteNoise(ctx.sampleRate * 2));
    this.setVolumes(this.volumes);
  }

  private buffer(data: Float32Array): AudioBuffer {
    const ctx = this.ctx!;
    const b = ctx.createBuffer(1, data.length, ctx.sampleRate);
    b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    return b;
  }

  /** A per-sound output: gain → panner → SFX bus, plus a send to the hall reverb. */
  private voice(x: number, gain: number): AudioNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = gain;
    const pan = ctx.createStereoPanner();
    pan.pan.value = panFor(x);
    g.connect(pan).connect(this.sfxBus);
    pan.connect(this.reverbIn);
    // release the little graph once every source in it has finished
    setTimeout(() => {
      g.disconnect();
      pan.disconnect();
    }, 6500);
    return g;
  }

  /** A low thud: a sine whose pitch drops, with a fast attack and exponential decay. */
  private thump(out: AudioNode, t: number, f0: number, f1: number, dur: number, gain: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Filtered noise with an attack/decay envelope. */
  private burst(out: AudioNode, t: number, type: BiquadFilterType, freq: number, q: number, dur: number, gain: number, attack = 0.004) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  /** Tiny grit ticks: stone fragments pattering down after an impact. */
  private debris(out: AudioNode, t: number, count: number, gain: number) {
    for (let i = 0; i < count; i++) {
      const dt = Math.random() * 0.25 * (1 + i / count);
      this.burst(out, t + dt, 'bandpass', 2000 + Math.random() * 3000, 2.5, 0.02 + Math.random() * 0.03, gain * (0.4 + Math.random() * 0.6), 0.001);
    }
  }

  /** Stone dragged over stone: band-passed noise whose centre wanders, held for `dur`. */
  private scrape(out: AudioNode, t: number, dur: number, gain: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.3;
    const steps = 24;
    const curve = new Float32Array(steps);
    let v = 600;
    for (let i = 0; i < steps; i++) {
      v = Math.max(380, Math.min(950, v + (Math.random() - 0.5) * 260));
      curve[i] = v;
    }
    f.frequency.setValueCurveAtTime(curve, t, Math.max(0.05, dur));
    const lowF = ctx.createBiquadFilter();
    lowF.type = 'lowpass';
    lowF.frequency.value = 140;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.07);
    g.gain.setValueAtTime(gain, t + Math.max(0.08, dur - 0.18));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    // granular roughness: amplitude flutter
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 17;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = gain * 0.35;
    lfo.connect(lfoGain).connect(g.gain);
    src.connect(f).connect(g).connect(out);
    src.connect(lowF).connect(g);
    src.start(t, Math.random() * 1.5);
    lfo.start(t);
    src.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
  }

  /** A metallic resonator: decaying partials at inharmonic ratios (a clang or a bell). */
  private ring(out: AudioNode, t: number, f0: number, ratios: number[], dur: number, gain: number, attack = 0.002) {
    const ctx = this.ctx!;
    ratios.forEach((r, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f0 * r;
      const g = ctx.createGain();
      const d = dur / (1 + i * 0.45); // higher partials die first
      const peak = gain / (1 + i * 0.6);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + d + 0.05);
    });
  }

  /** A slow chord of soft sines that swells in and fades away (light bursting out, dread). */
  private swell(out: AudioNode, t: number, freqs: number[], dur: number, gain: number) {
    const ctx = this.ctx!;
    for (const f of freqs) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f * 0.985, t);
      o.frequency.linearRampToValueAtTime(f, t + dur * 0.4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  /** Air displaced by a swing: band-passed noise sweeping downward. */
  private whoosh(out: AudioNode, t: number, dur: number, gain: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.6;
    f.frequency.setValueAtTime(1800, t);
    f.frequency.exponentialRampToValueAtTime(320, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  /** A short low grind (turning on a plinth, shifting weight). */
  private grind(out: AudioNode, t: number, dur: number, gain: number, freq: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2.2;
    f.frequency.setValueAtTime(freq * 0.8, t);
    f.frequency.linearRampToValueAtTime(freq * 1.25, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 23;
    const lg = ctx.createGain();
    lg.gain.value = gain * 0.4;
    lfo.connect(lg).connect(g.gain);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 1.5);
    lfo.start(t);
    src.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
  }

  /** Room tone, crackling fire and a low cavern drone, looping forever. */
  private startAmbience(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.ambienceStarted = true;
    const loop = (data: Float32Array, dest: AudioNode, gain: number, filter?: [BiquadFilterType, number]) => {
      const src = ctx.createBufferSource();
      src.buffer = this.buffer(data);
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = gain;
      let node: AudioNode = src;
      if (filter) {
        const f = ctx.createBiquadFilter();
        f.type = filter[0];
        f.frequency.value = filter[1];
        node = node.connect(f);
      }
      node.connect(g).connect(dest);
      src.start();
    };
    loop(brownNoise(ctx.sampleRate * 6), this.sfxBus, 0.06, ['lowpass', 220]); // room tone
    loop(crackle(ctx.sampleRate, 5), this.sfxBus, 0.1, ['bandpass', 2600]); // braziers
    // the score: choir pads over a cavern drone, following the game's mood
    this.music = new MusicEngine(ctx, this.musicBus, this.musicSend);
    this.music.setMood(this.musicMood);
    this.music.start();
  }
}

export const audio = new AudioManager();
