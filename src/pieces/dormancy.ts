import gsap from 'gsap';
import type { Square } from '../engine/types';
import { fxBus } from '../fx/fxBus';
import { squareToWorld } from '../scene/coords';

/**
 * The title screen's sleeping army: every statue stands dormant under a coat of dust,
 * eyes dark. "Begin" wakes them in a ripple spreading out from the middle of the board:
 * each one flares its eyes, heaves itself up, shakes its dust off and thuds back down.
 */
export interface WakeState {
  /** 1 = dormant and dust-covered, 0 = awake. */
  dust: number;
  /** Height of the heave as it wakes. */
  lift: number;
  /** Extra eye glow while it flares awake. */
  flare: number;
}

const AWAKE: WakeState = { dust: 0, lift: 0, flare: 0 };
let asleep = false;
const waking = new Map<string, WakeState>();
let current: gsap.core.Timeline | null = null;
let resolveCurrent: (() => void) | null = null;

export const dormancy = {
  /** How a statue looks right now. */
  state(id: string): WakeState {
    return waking.get(id) ?? (asleep ? { dust: 1, lift: 0, flare: 0 } : AWAKE);
  },
  get asleep() {
    return asleep || waking.size > 0;
  },
  /** Every statue falls dormant (the title screen). */
  sleep(): void {
    current?.kill();
    current = null;
    waking.clear();
    asleep = true;
  },

  /**
   * Wake the given statues in a ripple from the centre of the board. Resolves when the
   * last one is awake (at once when skipped).
   */
  awaken(actors: { id: string; square: Square }[], speed = 1): Promise<void> {
    current?.kill();
    const tl = gsap.timeline({ paused: true });
    const RIPPLE = 0.16;
    for (const a of actors) {
      const [x, z] = squareToWorld(a.square);
      const at = Math.hypot(x, z) * RIPPLE + 0.15;
      const s: WakeState = { dust: 1, lift: 0, flare: 0 };
      waking.set(a.id, s);
      tl.to(s, { flare: 3.2, duration: 0.18, ease: 'power2.out' }, at);
      tl.to(s, { lift: 0.09, duration: 0.24, ease: 'power2.out' }, at + 0.05);
      tl.call(() => fxBus.emit({ type: 'sift', x, z, height: 1.2 }), [], at + 0.1);
      tl.to(s, { dust: 0, duration: 0.55, ease: 'power1.in' }, at + 0.08);
      tl.to(s, { lift: 0, duration: 0.16, ease: 'power3.in' }, at + 0.3);
      tl.call(() => fxBus.emit({ type: 'footfall', x, z, weight: 0.55 }), [], at + 0.46);
      tl.to(s, { flare: 0, duration: 0.7, ease: 'power2.out' }, at + 0.5);
    }
    asleep = false;
    tl.timeScale(Math.max(0.5, speed));
    current = tl;
    return new Promise<void>((resolve) => {
      const done = () => {
        if (current === tl) current = null;
        waking.clear();
        resolveCurrent = null;
        resolve();
      };
      resolveCurrent = done;
      tl.eventCallback('onComplete', done);
      tl.play();
    });
  },

  /** Finish waking at once. */
  skip(): void {
    if (!current) return;
    current.progress(1, true);
    current.kill();
    resolveCurrent?.();
  },
};
