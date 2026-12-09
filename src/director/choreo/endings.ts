import gsap from 'gsap';
import { cameraCue } from '../../fx/cameraCue';
import { fxBus } from '../../fx/fxBus';
import type { Color, PieceType, Square } from '../../engine/types';
import { squareToWorld } from '../../scene/coords';
import type { AnimationDirector } from '../AnimationDirector';
import { addStrike, approachPoint, FORWARD_LEAN, STRIKE_GAP, type XZ } from './capture';
import { angleDelta, planTravel, yawToward } from './gait';
import { drawn, endPoses, facing, fallen, hidden, poses, restPose, takePose, type Pose } from './poses';
import { addTravel, ATTACK_GLOW, BRACE_GLOW, play, timeline, unit } from './sequences';

/**
 * How a game ends on the board.
 *
 * Checkmate: the camera cuts to a low close shot of the doomed king. The checking piece
 * advances and delivers a decisive finishing strike; the king's crown cracks, it
 * staggers, sinks to its knees and breaks apart. The victor walks back to its square
 * while the camera slowly orbits the rubble, then the post-game summary appears.
 *
 * Resignation and draws: a short, quiet ending. The king (both kings for a draw)
 * bows its head, sinks down and lays down its sword, the light in its eyes going dim.
 *
 * The fallen king and kneeling kings stay that way until a new game, undo or load.
 */

export const ENDING_TIMING = {
  turn: 0.3,
  /** After the blow: the king reels, its crown cracks, it sinks to its knees. */
  reel: 0.16,
  crack: 0.42,
  kneel: 0.6,
  /** Kneeling, before it breaks apart. */
  kneelHold: 0.55,
  /** The victor goes home and the camera keeps orbiting before the summary. */
  orbitHold: 1.6,
  /** A king laying down its sword. */
  yieldDown: 1.5,
  yieldHold: 0.6,
};

/** Height of a king's crown above the board (procedural stand-in; close enough for GLBs). */
export const CROWN_HEIGHT = 1.55;

/** A kneeling, defeated king's pose (relative to standing on its square). */
export const KNEEL = { y: -0.2, lean: 0.3 };
/** A king that has laid down its sword: head bowed, sunk a little, eyes nearly dark. */
export const YIELD = { y: -0.09, lean: 0.2, glow: 0.2 };

interface MateState {
  kingId: string;
  kingColor: Color;
  kingSquare: Square;
  king: XZ;
  attackerId: string | null;
  attackerType: PieceType;
  attackerColor: Color;
  attackerSquare: Square | null;
  approach: XZ | null;
  pose: Pose | null;
}

/** How far from the board centre a camera at `angle` around (x, z) would sit. */
const inward = (x: number, z: number, angle: number, d = 4) => Math.hypot(x + Math.sin(angle) * d, z + Math.cos(angle) * d);

/** Yaw for the camera to sit on the `from` side of `focus`. */
const sideAngle = (focus: XZ, from: XZ) => Math.atan2(from.x - focus.x, from.z - focus.z);

export function installEndings(director: AnimationDirector): () => void {
  let mate: MateState | null = null;

  const offs = [
    // ---------------------------------------------------------------- finisher
    director.onEnding('finisher', (ctx) => {
      mate = null;
      const e = ctx.ending;
      const loser = e.losers[0]!;
      const kingSq = e.kings[loser];
      const king = kingSq ? ctx.model.at(kingSq) : undefined;
      if (!king || !kingSq) return;
      const [kx, kz] = squareToWorld(kingSq);
      const atk = e.attacker ? ctx.model.at(e.attacker) : undefined;
      const atkAt = atk ? squareToWorld(atk.square) : null;
      mate = {
        kingId: king.id,
        kingColor: king.color,
        kingSquare: kingSq,
        king: { x: kx, z: kz },
        attackerId: atk?.id ?? null,
        attackerType: atk?.type ?? 'q',
        attackerColor: atk?.color ?? (loser === 'w' ? 'b' : 'w'),
        attackerSquare: atk?.square ?? null,
        approach: null,
        pose: null,
      };
      // a dramatic close camera: low, from beside the attacker's line, on the doomed king
      const from = atkAt ? { x: atkAt[0], z: atkAt[1] } : { x: kx, z: kz + (loser === 'w' ? 3 : -3) };
      const base = Math.hypot(from.x - kx, from.z - kz) > 0.01 ? sideAngle({ x: kx, z: kz }, from) : facing(loser);
      // side-on to the line of attack, so both the attacker and the king are in view, from
      // whichever side keeps the camera over the board rather than out by the walls
      const angle = [base + 1.2, base - 1.2].sort((a, b) => inward(kx, kz, a) - inward(kx, kz, b))[0]!;
      cameraCue.setShot({ focus: [kx, 0.85, kz], angle, distance: 4.3, height: 0.95, fov: 34, orbit: 0 });
      fxBus.emit({ type: 'check', x: kx, z: kz, color: loser });
      if (ctx.instant || !atk || !atkAt) return;

      const p = takePose(atk.id, atk.square, atk.color);
      mate.pose = p;
      const ap = approachPoint({ x: atkAt[0], z: atkAt[1] }, { x: kx, z: kz }, STRIKE_GAP[atk.type]);
      mate.approach = { x: ap.x, z: ap.z };
      const tl = timeline();
      const face = p.yaw + angleDelta(p.yaw, yawToward(p.x, p.z, kx, kz));
      p.glow = ATTACK_GLOW;
      if (Math.abs(face - p.yaw) > 0.05) {
        tl.call(() => fxBus.emit({ type: 'turn', x: p.x, z: p.z, amount: Math.abs(face - p.yaw) }), [], 0);
        tl.to(p, { yaw: face, duration: ENDING_TIMING.turn, ease: 'power3.inOut' }, 0);
      }
      const finals: (() => void)[] = [];
      if (ap.travel > 0) {
        // knights walk their horse in for the kill rather than leaping
        const plan = planTravel(atk.type === 'n' ? 'k' : atk.type, atk.square, kingSq, { end: ap });
        p.clip = 'walk';
        addTravel(tl, p, plan, tl.duration(), finals);
      }
      // the king turns to face its executioner
      const kp = takePose(king.id, kingSq, king.color);
      const kFace = kp.yaw + angleDelta(kp.yaw, yawToward(kx, kz, ap.x, ap.z));
      kp.glow = BRACE_GLOW;
      tl.to(kp, { yaw: kFace, duration: 0.5, ease: 'power2.inOut' }, Math.max(0, tl.duration() - 0.5));
      return play(ctx, tl, () => {
        finals.forEach((f) => f());
        p.yaw = face;
        p.x = ap.x;
        p.z = ap.z;
        p.y = p.pitch = p.roll = 0;
        kp.yaw = kFace;
      });
    }),

    // ---------------------------------------------------------------- downfall
    director.onEnding('downfall', async (ctx) => {
      const m = mate;
      if (!m) return;
      if (ctx.instant) {
        fallen.add(m.kingId);
        return;
      }
      const kp = poses.get(m.kingId) ?? takePose(m.kingId, m.kingSquare, m.kingColor);
      const p = m.pose;
      const tl = timeline();
      let contact = 0;
      let power = 1.2;
      let kind: 'stone' | 'metal' | 'magic' = 'metal';
      let hitY = 1;
      if (p) {
        // the finishing strike, built from where the attacker now stands
        const blow = gsap.timeline();
        p.clip = 'attack';
        const s = addStrike(blow, m.attackerType, m.attackerColor, p);
        tl.add(blow, 0);
        contact = s.contact;
        power = Math.max(1.2, s.power * 1.25);
        kind = s.kind;
        hitY = s.hitHeight;
      }
      const from = p ? { x: p.x, z: p.z } : { x: m.king.x, z: m.king.z + 1 };
      const d = unit(m.king.x - from.x, m.king.z - from.z);
      tl.call(() => {
        fxBus.emit({ type: 'impact', x: m.king.x - d.x * 0.25, y: hitY, z: m.king.z - d.z * 0.25, dirX: d.x, dirZ: d.z, power, kind });
        if (kind === 'magic') fxBus.emit({ type: 'shockwave', x: m.king.x, z: m.king.z, color: m.attackerColor });
        fxBus.emit({ type: 'hitstop', ms: 140 / ctx.speed });
        fxBus.emit({ type: 'doom', x: m.king.x, z: m.king.z });
        kp.clip = 'die';
      }, [], contact);
      const t0 = contact + 0.14;
      const T = ENDING_TIMING;
      // the king reels from the blow
      tl.to(kp, { pitch: -FORWARD_LEAN * 0.14, x: m.king.x + d.x * 0.08, z: m.king.z + d.z * 0.08, duration: T.reel, ease: 'power3.out' }, t0);
      // its crown cracks
      tl.call(() => fxBus.emit({ type: 'crack', x: m.king.x, y: CROWN_HEIGHT, z: m.king.z, color: m.kingColor }), [], t0 + T.reel);
      tl.to(kp, { roll: 0.06, duration: T.crack, ease: 'sine.inOut' }, t0 + T.reel);
      // it sinks to its knees, its sword falling from its hands, the light going out of its eyes
      const t1 = t0 + T.reel + T.crack;
      tl.to(kp, { y: KNEEL.y, pitch: FORWARD_LEAN * KNEEL.lean, roll: -0.05, glow: 0.4, duration: T.kneel, ease: 'power2.in' }, t1);
      tl.call(() => fxBus.emit({ type: 'crumble', x: kp.x, z: kp.z }), [], t1 + T.kneel);
      // ...and breaks apart
      const t2 = t1 + T.kneel + T.kneelHold;
      tl.call(() => {
        fxBus.emit({
          type: 'shatter',
          x: kp.x,
          z: kp.z,
          color: m.kingColor,
          piece: 'k',
          pose: { ...kp },
          dirX: d.x,
          dirZ: d.z,
          power: 0.8,
          hitY: 0.9,
          far: false,
        });
        fallen.add(m.kingId);
        hidden.add(m.kingId);
      }, [], t2);
      // the victor draws back from its blow, still facing the king
      if (p && m.approach) {
        const a = m.approach;
        const yaw = p.yaw;
        tl.to(p, { x: a.x, z: a.z, y: 0, pitch: 0, roll: 0, yaw, duration: 0.45, ease: 'power2.inOut' }, contact + 0.25);
      }
      tl.to({}, { duration: 0.35 }, t2);
      await play(ctx, tl, () => {
        fallen.add(m.kingId);
        hidden.add(m.kingId);
        if (p && m.approach) {
          p.x = m.approach.x;
          p.z = m.approach.z;
          p.y = p.pitch = p.roll = 0;
        }
      });
    }),

    // ---------------------------------------------------------------- aftermath
    director.onEnding('aftermath', (ctx) => {
      const m = mate;
      mate = null;
      if (!m) return;
      // the camera pulls back a little and slowly circles the rubble
      const shot = cameraCue.shot;
      cameraCue.setShot({
        focus: [m.king.x, -0.2, m.king.z],
        angle: shot?.angle ?? 0,
        distance: 5,
        height: 2.5,
        fov: 36,
        orbit: 0.16,
      });
      if (ctx.instant) return;
      const p = m.pose;
      const tl = timeline();
      if (p && m.attackerSquare && m.attackerId) {
        // the victor returns to its square and turns to face what is left of the enemy
        const [hx, hz] = squareToWorld(m.attackerSquare);
        const dist = Math.hypot(hx - p.x, hz - p.z);
        const finals: (() => void)[] = [];
        let at = 0;
        p.glow = undefined;
        if (dist > 0.03) {
          const face = p.yaw + angleDelta(p.yaw, yawToward(p.x, p.z, hx, hz));
          tl.to(p, { yaw: face, duration: 0.35, ease: 'power2.inOut' }, 0.2);
          at = 0.45;
          const plan = planTravel(m.attackerType === 'n' ? 'k' : m.attackerType, m.kingSquare, m.attackerSquare, { start: { x: p.x, z: p.z } });
          p.clip = 'walk';
          addTravel(tl, p, plan, at, finals);
        }
        const rest = facing(m.attackerColor);
        tl.call(() => (p.clip = undefined), [], tl.duration());
        tl.to(p, { yaw: () => p.yaw + angleDelta(p.yaw, rest), duration: 0.5, ease: 'power2.inOut' }, tl.duration());
        finals.push(() => {
          p.x = hx;
          p.z = hz;
          p.yaw = rest;
          p.y = p.pitch = p.roll = 0;
        });
        tl.to({}, { duration: ENDING_TIMING.orbitHold });
        return play(ctx, tl, () => finals.forEach((f) => f()));
      }
      tl.to({}, { duration: ENDING_TIMING.orbitHold + 1 });
      return play(ctx, tl, () => {});
    }),

    // ---------------------------------------------------------------- yield
    director.onEnding('yield', (ctx) => {
      const e = ctx.ending;
      const kings = e.losers
        .map((c) => {
          const sq = e.kings[c];
          const a = sq ? ctx.model.at(sq) : undefined;
          return a && sq ? { id: a.id, color: a.color, square: sq } : null;
        })
        .filter((k): k is { id: string; color: Color; square: Square } => k !== null);
      if (kings.length === 0) return;
      if (e.result.kind === 'resignation') {
        // a gentle look at the king that gives up
        const k = kings[0]!;
        const [x, z] = squareToWorld(k.square);
        // in front of the king, a little to one side (a statue faces local -z)
        cameraCue.setShot({ focus: [x, 0.1, z], angle: facing(k.color) + Math.PI + 0.5, distance: 5.8, height: 2.3, fov: 36, orbit: 0.05 });
      }
      const tl = timeline();
      const finals: (() => void)[] = [];
      kings.forEach((k, i) => {
        // a pose that outlives the sequence: the king stays down until the next game
        const from = drawn.get(k.id) ?? restPose(k.square, k.color);
        const p: Pose = { ...from, glow: 1 };
        poses.delete(k.id);
        endPoses.set(k.id, p);
        const at = i * 0.35;
        const end = { y: YIELD.y, pitch: FORWARD_LEAN * YIELD.lean, roll: 0, yaw: facing(k.color), glow: YIELD.glow };
        finals.push(() => Object.assign(p, end));
        if (ctx.instant) return;
        tl.call(() => fxBus.emit({ type: 'yield', x: p.x, z: p.z }), [], at);
        tl.to(p, { ...end, duration: ENDING_TIMING.yieldDown, ease: 'power2.inOut' }, at);
      });
      if (ctx.instant) {
        finals.forEach((f) => f());
        return;
      }
      tl.to({}, { duration: ENDING_TIMING.yieldHold });
      return play(ctx, tl, () => finals.forEach((f) => f()));
    }),
  ];
  return () => offs.forEach((off) => off());
}
