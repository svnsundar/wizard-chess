import { brownNoise, rng } from './dsp';
import { PROGRESSIONS, VOWELS, bassNote, midiToHz, voiceLead, type MusicMood, type Progression, type Vowel } from './music';

interface Held {
  gain: GainNode;
  start: number;
  nodes: AudioScheduledSourceNode[];
  end: number;
}

const VOWEL_CYCLE: Vowel[] = ['ah', 'oh', 'ah', 'oo'];

/**
 * Generative music on the music bus: a four-voice choir (detuned saw pairs with
 * vibrato, through a shared bank of vowel formant filters) singing slow chord
 * progressions, a bass note under each chord, a cavern drone that never stops, an
 * occasional distant bell and, in tense moments, a low heartbeat.
 *
 * The choir is scheduled a little ahead of the audio clock by `scheduleUntil`, which
 * a timer calls; `setMood` crossfades to another progression.
 */
export class MusicEngine {
  private mood: MusicMood | null = null;
  private prog: Progression = PROGRESSIONS.hush;
  private index = 0;
  private nextAt = 0;
  private nextPulse = 0;
  private voices: number[] | null = null;
  private held: Held[] = [];
  private vowelIndex = 0;
  private rand = rng(7);
  private timer: ReturnType<typeof setInterval> | null = null;

  private readonly choirIn: GainNode;
  private readonly formants: BiquadFilterNode[] = [];
  private readonly formantGains: GainNode[] = [];
  private readonly droneGain: GainNode;
  private readonly rumbleGain: GainNode;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: AudioNode,
    private readonly reverb: AudioNode,
  ) {
    // choir voices → formant bank → soft low-pass → out (+ a generous hall send)
    this.choirIn = ctx.createGain();
    const sum = ctx.createGain();
    sum.gain.value = 5;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    sum.connect(lp);
    lp.connect(out);
    const send = ctx.createGain();
    send.gain.value = 0.9;
    lp.connect(send).connect(reverb);
    for (const [f, g] of VOWELS.ah) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = 5;
      const fg = ctx.createGain();
      fg.gain.value = g;
      this.choirIn.connect(bp).connect(fg).connect(sum);
      this.formants.push(bp);
      this.formantGains.push(fg);
    }
    // a little dry body under the formants so low voices don't vanish
    const body = ctx.createBiquadFilter();
    body.type = 'lowpass';
    body.frequency.value = 500;
    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.12;
    this.choirIn.connect(body).connect(bodyGain).connect(sum);

    // the drone: low D and A, slowly beating, and a deep rumble under it
    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0;
    this.droneGain.connect(out);
    for (const [f, g] of [
      [36.71, 0.5],
      [73.42, 0.35],
      [73.75, 0.25],
      [110, 0.12],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = f < 50 ? 'sine' : 'triangle';
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = g * 0.07;
      o.connect(og).connect(this.droneGain);
      o.start();
    }
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    const rumble = ctx.createBufferSource();
    const data = brownNoise(ctx.sampleRate * 5, rng(11));
    const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    rumble.buffer = buf;
    rumble.loop = true;
    const rf = ctx.createBiquadFilter();
    rf.type = 'lowpass';
    rf.frequency.value = 110;
    rumble.connect(rf).connect(this.rumbleGain).connect(out);
    rumble.start();
  }

  get currentMood(): MusicMood | null {
    return this.mood;
  }

  /** Start the timer that keeps the score scheduled ahead of the clock. */
  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.scheduleUntil(this.ctx.currentTime + 1.5), 400);
    this.scheduleUntil(this.ctx.currentTime + 1.5);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Crossfade to another mood's progression (a no-op if it's already playing). */
  setMood(mood: MusicMood): void {
    if (mood === this.mood) return;
    const t = this.ctx.currentTime;
    this.enter(mood, t + 0.05);
    // let what was sounding fade under the new chord
    for (const h of this.held) this.release(h, t, mood === 'tension' || mood === 'victory' || mood === 'defeat' ? 1.2 : 2.5);
  }

  private enter(mood: MusicMood, at: number): void {
    this.mood = mood;
    this.prog = PROGRESSIONS[mood];
    this.index = 0;
    this.nextAt = at;
    this.nextPulse = at + 0.4;
    const t = this.ctx.currentTime;
    this.droneGain.gain.setTargetAtTime(this.prog.drone, Math.max(t, at), 1.5);
    this.rumbleGain.gain.setTargetAtTime(this.prog.pulse ? 0.09 : 0.02, Math.max(t, at), 1.5);
  }

  /** Schedule every chord and heartbeat that starts before `until` (audio-clock seconds). */
  scheduleUntil(until: number): void {
    if (!this.mood) return;
    this.held = this.held.filter((h) => h.end > this.ctx.currentTime);
    while (this.nextAt < until) {
      const p = this.prog;
      const chord = p.chords[this.index]!;
      const at = this.nextAt;
      this.playChord(chord.pcs, chord.len, at, p);
      this.nextAt += chord.len;
      this.index++;
      if (this.index >= p.chords.length) {
        if (p.then) {
          // a sting: play once, then settle into the follow-on mood (without changing
          // `mood`, so the same sting isn't started again while the game still asks for it)
          const keep: MusicMood | null = this.mood;
          this.enter(p.then, this.nextAt);
          this.mood = keep;
        } else this.index = 0;
      }
    }
    const p = this.prog;
    if (p.pulse > 0) {
      while (this.nextPulse < until) {
        this.heartbeat(this.nextPulse);
        this.nextPulse += p.pulse;
      }
    } else this.nextPulse = until;
  }

  private playChord(pcs: number[], len: number, at: number, p: Progression): void {
    const chord = { pcs, len };
    const end = at + len + 0.4; // overlap into the next chord
    // the vowel drifts from chord to chord
    const vowel = VOWELS[VOWEL_CYCLE[this.vowelIndex++ % VOWEL_CYCLE.length]!];
    vowel.forEach(([f, g], i) => {
      this.formants[i]!.frequency.setTargetAtTime(f, at, len * 0.3);
      this.formantGains[i]!.gain.setTargetAtTime(g, at, len * 0.3);
    });

    if (p.choir) {
      this.voices = voiceLead(this.voices, chord);
      this.voices.forEach((m, i) => {
        const level = p.level * (i === this.voices!.length - 1 ? 0.75 : 1) * 0.05;
        this.choirVoice(midiToHz(m), at, end, p.attack, level);
      });
      // a bass note under the choir
      this.bass(midiToHz(bassNote(chord)), at, end, p.attack, p.level * 0.05);
    }
    if (p.bell > 0 && this.rand() < p.bell) {
      const top = this.voices ? Math.max(...this.voices) : 62;
      this.bell(midiToHz(top + 12), at + Math.min(len * 0.4, 1.5 + this.rand() * 2));
    }
  }

  private envelope(at: number, end: number, attack: number, level: number): GainNode {
    const g = this.ctx.createGain();
    const release = Math.min(3, (end - at) * 0.35);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + attack);
    g.gain.setValueAtTime(level, Math.max(at + attack, end - release));
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    return g;
  }

  private choirVoice(hz: number, at: number, end: number, attack: number, level: number): void {
    const ctx = this.ctx;
    const env = this.envelope(at, end, attack, level);
    env.connect(this.choirIn);
    const nodes: AudioScheduledSourceNode[] = [];
    // vibrato that fades in, as a singer's does
    const vib = ctx.createOscillator();
    vib.frequency.value = 4.6 + this.rand() * 0.8;
    const vibDepth = ctx.createGain();
    vibDepth.gain.setValueAtTime(0, at);
    vibDepth.gain.linearRampToValueAtTime(hz * 0.004, at + attack + 0.8);
    vib.connect(vibDepth);
    for (const cents of [-7, 6, 0.5]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz;
      o.detune.value = cents + (this.rand() - 0.5) * 3;
      vibDepth.connect(o.frequency);
      const og = ctx.createGain();
      og.gain.value = cents === 0.5 ? 0.5 : 0.75;
      o.connect(og).connect(env);
      o.start(at);
      o.stop(end + 0.05);
      nodes.push(o);
    }
    vib.start(at);
    vib.stop(end + 0.05);
    nodes.push(vib);
    this.held.push({ gain: env, start: at, nodes, end });
  }

  private bass(hz: number, at: number, end: number, attack: number, level: number): void {
    const ctx = this.ctx;
    const env = this.envelope(at, end, attack * 1.2, level);
    env.connect(this.out);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = hz;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    o.connect(lp).connect(env);
    o.start(at);
    o.stop(end + 0.05);
    this.held.push({ gain: env, start: at, nodes: [o], end });
  }

  /** A distant, soft bell somewhere far down the corridor (mostly reverb). */
  private bell(hz: number, at: number): void {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 0.35;
    g.connect(this.reverb);
    const dry = ctx.createGain();
    dry.gain.value = 0.25;
    g.connect(dry).connect(this.out);
    [1, 2.0, 2.76, 4.07].forEach((r, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = hz * r;
      const pg = ctx.createGain();
      const d = 4.5 / (1 + i * 0.7);
      pg.gain.setValueAtTime(0.0001, at);
      pg.gain.exponentialRampToValueAtTime(0.03 / (1 + i), at + 0.004);
      pg.gain.exponentialRampToValueAtTime(0.0001, at + d);
      o.connect(pg).connect(g);
      o.start(at);
      o.stop(at + d + 0.05);
    });
  }

  /** Two low thuds, like a slow heart: the hall holding its breath. */
  private heartbeat(at: number): void {
    const ctx = this.ctx;
    for (const [dt, peak] of [
      [0, 0.22],
      [0.26, 0.14],
    ] as const) {
      const t = at + dt;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(62, t);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.3);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
      o.connect(g).connect(this.out);
      o.start(t);
      o.stop(t + 0.42);
    }
  }

  private release(h: Held, t: number, seconds: number): void {
    const g = h.gain.gain;
    g.cancelScheduledValues(t);
    if (h.start >= t) {
      // not sounding yet: silence it before it begins
      g.setValueAtTime(0, t);
      seconds = 0.05;
    } else {
      // hold the current value, then fall away
      g.setValueAtTime(Math.max(0.0001, g.value), t);
      g.exponentialRampToValueAtTime(0.0001, t + seconds);
    }
    for (const n of h.nodes) {
      try {
        n.stop(t + seconds + 0.05);
      } catch {
        /* already stopped */
      }
    }
    h.end = t + seconds;
  }
}
