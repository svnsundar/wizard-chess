import type { Square } from '../engine/types';
import type { AnimationDirector } from './AnimationDirector';

/**
 * Where an actor is *visually* travelling right now. The renderer reads this every
 * frame; when no motion is registered the actor simply stands on its model square.
 * Phase 2 version: a weighted glide (knights hop). Phase 5 replaces it with full
 * choreography through the same director phases.
 */
export interface Motion {
  from: Square;
  to: Square;
  start: number;
  duration: number;
  arc: number;
}

export const motions = new Map<string, Motion>();
/** Actors that are being taken off the board (fade/sink until removed). */
export const dying = new Map<string, { start: number; duration: number }>();

const now = () => performance.now();

export function travelDuration(from: Square, to: Square): number {
  const df = Math.abs(from.charCodeAt(0) - to.charCodeAt(0));
  const dr = Math.abs(from.charCodeAt(1) - to.charCodeAt(1));
  return 380 + Math.hypot(df, dr) * 110;
}

export function installSimpleSequences(director: AnimationDirector): () => void {
  const offs = [
    director.on('travel', async (ctx) => {
      if (ctx.instant || !ctx.moverId) return;
      const { from } = ctx.move;
      // Captures stop just short; the strike then carries the attacker in.
      const to = ctx.move.to;
      const duration = travelDuration(from, to) / ctx.speed;
      const arc = ctx.move.piece === 'n' ? 0.9 : 0;
      motions.set(ctx.moverId, { from, to, start: now(), duration, arc });
      if (ctx.rookId && ctx.move.rookMove) {
        motions.set(ctx.rookId, { ...ctx.move.rookMove, start: now(), duration, arc: 0 });
      }
      await ctx.wait(travelDuration(from, to));
    }),
    director.on('impact', async (ctx) => {
      if (ctx.instant || !ctx.victimId) return;
      dying.set(ctx.victimId, { start: now(), duration: 260 / ctx.speed });
      await ctx.wait(260);
    }),
    director.on('settle', async (ctx) => {
      if (ctx.moverId) motions.delete(ctx.moverId);
      if (ctx.rookId) motions.delete(ctx.rookId);
      if (!ctx.instant) await ctx.wait(60);
    }),
    director.subscribe((e) => {
      if (e.type === 'sequence-end') {
        motions.clear();
        dying.clear();
      }
    }),
  ];
  return () => offs.forEach((off) => off());
}
