import gsap from 'gsap';
import { fxBus } from '../../fx/fxBus';
import type { AnimationDirector, SequenceContext } from '../AnimationDirector';
import type { Color, PieceType, Square } from '../../engine/types';
import { squareToWorld, worldToSquare } from '../../scene/coords';
import { addStrike, approachPoint, FORWARD_LEAN, knockbackPath, STRIKE_GAP, type StrikeInfo, type XZ } from './capture';
import { angleDelta, planTravel, strideRock, yawToward, type TravelPlan } from './gait';
import { cameraCue, type Shot } from '../../fx/cameraCue';
import { clearEnding, facing, hidden, poses, takePose, type Pose } from './poses';

/**
 * The movement choreography: every director phase drives a GSAP timeline on the
 * statue's pose. Timelines run at the director's speed, jump to their end when the
 * sequence is skipped, and are bypassed entirely in instant mode.
 *
 * Captures: the attacker stops one step short, the defender braces, the attacker's
 * own blow lands (hit-stop, shake, sparks, crunch), then the defender either shatters
 * into physics rubble or is knocked back, dragged off the board edge and breaks apart
 * in the dark. The attacker then strides into the square.
 *
 * Promotion: once the pawn stands on the last rank it shudders, cracks open with light
 * pouring from the seams, bursts, and re-forms as the chosen piece. Check: the threatened
 * king's eyes flare, the hall turns an ominous red, a low rumble, a slight push-in.
 * Game endings live in endings.ts.
 */

/** Timings in seconds at speed 1. */
export const TIMING = {
  lift: 0.14,
  rockBack: 0.11,
  rockReturn: 0.13,
  turnBase: 0.16,
  turnPerRadian: 0.17,
  rear: 0.24,
  settle: 0.32,
  turnBack: 0.36,
  brace: 0.24,
  hitStop: 80,
  recover: 0.42,
  /** Pause after a shatter so the rubble visibly flies before the attacker moves in. */
  shatterHold: 0.62,
  topple: 0.36,
  claimTurn: 0.2,
  /** The pawn shudders and cracks before it bursts. */
  promoteCrack: 0.62,
  /** The new piece grows back to full size. */
  reform: 0.55,
  /** Hold on a check so its rumble and flare land before the next move. */
  checkHold: 0.42,
};

/** Eye glow of a pawn bursting with light, and of the new piece as it re-forms. */
export const PROMOTE_GLOW = 5;

/** Eye glow of an attacker in full fury, and of a defender bracing. */
export const ATTACK_GLOW = 3.1;
export const BRACE_GLOW = 2.3;

interface CaptureState {
  victimId: string;
  victimColor: Color;
  victimType: PieceType;
  victimSquare: Square;
  victimAt: XZ;
  victimPose: Pose | null;
  /** Where the attacker stops to strike. */
  approach: XZ;
  strike: StrikeInfo | null;
}

interface Active {
  moverId: string;
  piece: PieceType;
  color: Color;
  pose: Pose;
  /** null when a capture is delivered from where the attacker stands. */
  plan: TravelPlan | null;
  capture: CaptureState | null;
  rookId: string | null;
  rookPose: Pose | null;
  rookPlan: TravelPlan | null;
  restYaw: number;
  promoted: boolean;
}

/** Version of the cinematic capture shot on screen, if any. */
let captureShot: number | null = null;

/**
 * Cinematic captures: a low, close angle on the duel, slowly drifting, focused between
 * the two. Of a few candidate angles around the pair it picks the one with the fewest
 * statues standing in the way, preferring the side nearer the player's camera so the
 * cut isn't disorienting.
 */
export function captureAngle(
  attacker: { x: number; z: number },
  victim: { x: number; z: number },
  obstacles: { x: number; z: number }[] = [],
  eye: [number, number] = cameraCue.eye,
): Shot {
  const mx = (attacker.x + victim.x) / 2;
  const mz = (attacker.z + victim.z) / 2;
  const dx = victim.x - attacker.x;
  const dz = victim.z - attacker.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const distance = 2.7 + len * 0.25;
  const height = 0.7;
  let best: { angle: number; score: number } | null = null;
  for (const side of [1, -1]) {
    for (const back of [0.45, 0, -0.45]) {
      // across the line of the attack, leaning a little over one or the other's shoulder
      const cx = -uz * side - ux * back;
      const cz = ux * side - uz * back;
      const n = Math.hypot(cx, cz);
      const camX = mx + (cx / n) * distance;
      const camZ = mz + (cz / n) * distance;
      let blocked = 0;
      for (const o of obstacles) {
        // distance from the statue to the sight line camera -> focus
        const sx = mx - camX;
        const sz = mz - camZ;
        const t = Math.max(0, Math.min(1, ((o.x - camX) * sx + (o.z - camZ) * sz) / (sx * sx + sz * sz)));
        const d = Math.hypot(camX + sx * t - o.x, camZ + sz * t - o.z);
        if (d < 0.5 && t < 0.8) blocked += 1 - d;
      }
      const toEye = ((cx / n) * (eye[0] - mx) + (cz / n) * (eye[1] - mz)) / (Math.hypot(eye[0] - mx, eye[1] - mz) || 1);
      const score = blocked * 2 - toEye * 0.6 + Math.abs(back) * 0.2;
      if (!best || score < best.score) best = { angle: Math.atan2(cx, cz), score };
    }
  }
  return { focus: [mx, 0.62, mz], angle: best!.angle, distance, height, fov: 34, orbit: 0.04 };
}

/** Play a timeline inside a phase: speed-scaled, skippable, final state guaranteed. */
export function play(ctx: SequenceContext, tl: gsap.core.Timeline, finalize: () => void): Promise<void> {
  if (ctx.instant) {
    tl.kill();
    finalize();
    return Promise.resolve();
  }
  tl.timeScale(ctx.speed);
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      off();
      finalize();
      resolve();
    };
    const off = ctx.onSkip(() => {
      tl.progress(1, true);
      tl.kill();
      finish();
    });
    tl.eventCallback('onComplete', finish);
    tl.play(0);
  });
}

export const timeline = () => gsap.timeline({ paused: true });

/** A knight rearing (nose up) and landing on its forehooves (nose down). */
const REAR = -FORWARD_LEAN * 0.38;
const LAND = FORWARD_LEAN * 0.24;

export function installSequences(director: AnimationDirector): () => void {
  let active: Active | null = null;

  const offs = [
    // ---------------------------------------------------------------- select
    director.on('select', (ctx) => {
      active = null;
      if (ctx.instant || !ctx.moverId) return;
      const m = ctx.move;
      const actor = ctx.model.get(ctx.moverId);
      if (!actor) return;
      const pose = takePose(ctx.moverId, m.from, actor.color);
      let plan: TravelPlan | null = planTravel(m.piece, m.from, m.to);
      let capture: CaptureState | null = null;
      const victim = ctx.victimId ? ctx.model.get(ctx.victimId) : undefined;
      if (victim && m.capturedSquare) {
        const [vx, vz] = squareToWorld(m.capturedSquare);
        const [sx, sz] = squareToWorld(m.from);
        const ap = approachPoint({ x: sx, z: sz }, { x: vx, z: vz }, STRIKE_GAP[m.piece]);
        plan = ap.travel > 0 ? planTravel(m.piece, m.from, m.to, { end: ap }) : null;
        capture = {
          victimId: victim.id,
          victimColor: victim.color,
          victimType: victim.type,
          victimSquare: m.capturedSquare,
          victimAt: { x: vx, z: vz },
          victimPose: null,
          approach: { x: ap.x, z: ap.z },
          strike: null,
        };
      }
      let rookPose: Pose | null = null;
      let rookPlan: TravelPlan | null = null;
      if (ctx.rookId && m.rookMove) {
        rookPose = takePose(ctx.rookId, m.rookMove.from, actor.color);
        rookPlan = planTravel('r', m.rookMove.from, m.rookMove.to);
      }
      active = {
        moverId: ctx.moverId,
        piece: m.piece,
        color: actor.color,
        pose,
        plan,
        capture,
        rookId: ctx.rookId,
        rookPose,
        rookPlan,
        restYaw: facing(actor.color),
        promoted: false,
      };
      // AI pieces (not picked up by hand) rise off their plinth first
      if (pose.y < 0.1) {
        fxBus.emit({ type: 'lift', x: pose.x, z: pose.z });
        const tl = timeline().to(pose, { y: 0.12, duration: TIMING.lift, ease: 'power2.out' });
        return play(ctx, tl, () => (pose.y = 0.12));
      }
    }),

    // ---------------------------------------------------------------- anticipate
    director.on('anticipate', (ctx) => {
      const a = active;
      if (!a) return;
      const p = a.pose;
      fxBus.emit({ type: 'sift', x: p.x, z: p.z, height: 1.2 });
      // rock back on its heels, gathering weight
      const tl = timeline()
        .to(p, { pitch: -0.08, y: p.y + 0.02, duration: TIMING.rockBack, ease: 'power2.out' })
        .to(p, { pitch: 0, duration: TIMING.rockReturn, ease: 'power2.in' });
      return play(ctx, tl, () => (p.pitch = 0));
    }),

    // ---------------------------------------------------------------- turn
    director.on('turn', (ctx) => {
      const a = active;
      if (!a) return;
      const p = a.pose;
      const end = a.capture ? a.capture.victimAt : a.plan!.at(1);
      const target = yawToward(p.x, p.z, end.x, end.z);
      const delta = angleDelta(p.yaw, target);
      const tl = timeline();
      if (Math.abs(delta) > 0.05) {
        fxBus.emit({ type: 'turn', x: p.x, z: p.z, amount: Math.abs(delta) });
        tl.to(p, { yaw: p.yaw + delta, duration: TIMING.turnBase + Math.abs(delta) * TIMING.turnPerRadian, ease: 'power3.inOut' });
      }
      if (a.rookPose && a.rookPlan) {
        const r = a.rookPose;
        const re = a.rookPlan.at(1);
        const rd = angleDelta(r.yaw, yawToward(r.x, r.z, re.x, re.z));
        tl.to(r, { yaw: r.yaw + rd, duration: TIMING.turnBase + Math.abs(rd) * TIMING.turnPerRadian, ease: 'power3.inOut' }, 0);
      }
      // the knight rears before it leaps
      const leap = a.plan?.gait === 'leap';
      if (leap) tl.to(p, { pitch: REAR, y: p.y + 0.05, duration: TIMING.rear, ease: 'power2.out' });
      if (tl.duration() === 0) return;
      return play(ctx, tl, () => {
        p.yaw = p.yaw + delta;
        if (leap) p.pitch = REAR;
      });
    }),

    // ---------------------------------------------------------------- travel
    director.on('travel', (ctx) => {
      const a = active;
      if (!a) return;
      const tl = timeline();
      const finals: (() => void)[] = [];
      if (a.plan) {
        a.pose.clip = 'walk';
        addTravel(tl, a.pose, a.plan, 0, finals);
      }
      else if (!a.rookPlan) return;
      if (a.rookPose && a.rookPlan) addTravel(tl, a.rookPose, a.rookPlan, 0.05, finals);
      return play(ctx, tl, () => finals.forEach((f) => f()));
    }),

    // ---------------------------------------------------------------- brace
    director.on('brace', (ctx) => {
      const a = active;
      const c = a?.capture;
      if (!a || !c || ctx.instant) return;
      const p = a.pose;
      const v = takePose(c.victimId, c.victimSquare, c.victimColor);
      c.victimPose = v;
      p.glow = ATTACK_GLOW;
      v.glow = BRACE_GLOW;
      fxBus.emit({ type: 'brace', x: v.x, z: v.z });
      if (cameraCue.cinematicCaptures && !cameraCue.shot) {
        const others = ctx.model
          .all()
          .filter((x) => x.id !== a.moverId && x.id !== c.victimId)
          .map((x) => {
            const [ox, oz] = squareToWorld(x.square);
            return { x: ox, z: oz };
          });
        captureShot = cameraCue.setShot(captureAngle(p, v, others));
      }
      const tl = timeline();
      // the attacker squares up to its victim, steadying after its approach
      const face = p.yaw + angleDelta(p.yaw, yawToward(p.x, p.z, v.x, v.z));
      tl.to(p, { yaw: face, pitch: 0, roll: 0, y: 0, duration: TIMING.brace, ease: 'power2.out' }, 0);
      // the defender turns to meet it and plants its feet
      const vFace = v.yaw + angleDelta(v.yaw, yawToward(v.x, v.z, p.x, p.z));
      tl.to(v, { yaw: vFace, duration: TIMING.brace, ease: 'power2.inOut' }, 0);
      tl.to(v, { y: -0.025, pitch: FORWARD_LEAN * 0.07, duration: TIMING.brace * 0.6, ease: 'power2.out' }, TIMING.brace * 0.4);
      return play(ctx, tl, () => {
        p.yaw = face;
        p.pitch = p.roll = p.y = 0;
        v.yaw = vFace;
      });
    }),

    // ---------------------------------------------------------------- strike
    director.on('strike', (ctx) => {
      const a = active;
      const c = a?.capture;
      if (!a || !c || ctx.instant) return;
      const tl = timeline();
      a.pose.clip = 'attack';
      c.strike = addStrike(tl, a.piece, a.color, a.pose);
      return play(ctx, tl, () => {});
    }),

    // ---------------------------------------------------------------- impact
    director.on('impact', async (ctx) => {
      const a = active;
      const c = a?.capture;
      if (!a || !c || ctx.instant) return;
      const s = c.strike ?? { kind: 'stone' as const, power: 1, hitHeight: 0.8, contact: 0 };
      const d = unit(c.victimAt.x - c.approach.x, c.victimAt.z - c.approach.z);
      fxBus.emit({ type: 'impact', x: c.victimAt.x - d.x * 0.25, y: s.hitHeight, z: c.victimAt.z - d.z * 0.25, dirX: d.x, dirZ: d.z, power: s.power, kind: s.kind });
      if (s.kind === 'magic') fxBus.emit({ type: 'shockwave', x: c.victimAt.x - d.x * 0.3, z: c.victimAt.z - d.z * 0.3, color: a.color });
      // hit-stop: everything holds for a beat as the blow lands
      fxBus.emit({ type: 'hitstop', ms: TIMING.hitStop / ctx.speed });
      await ctx.wait(TIMING.hitStop);
      // the defender reels from the blow
      const v = c.victimPose;
      if (v) v.clip = 'hit';
      if (v && !ctx.isSkipped()) {
        const tl = timeline().to(v, { pitch: -FORWARD_LEAN * 0.16, y: 0.02, duration: 0.07, ease: 'power3.out' });
        await play(ctx, tl, () => {});
      }
    }),

    // ---------------------------------------------------------------- shatter
    director.on('shatter', (ctx) => {
      const a = active;
      const c = a?.capture;
      if (!a || !c) return;
      if (ctx.instant) {
        hidden.add(c.victimId);
        return;
      }
      const v = c.victimPose ?? takePose(c.victimId, c.victimSquare, c.victimColor);
      const d = unit(c.victimAt.x - c.approach.x, c.victimAt.z - c.approach.z);
      fxBus.emit({
        type: 'shatter',
        x: v.x,
        z: v.z,
        color: c.victimColor,
        piece: c.victimType,
        pose: { ...v },
        dirX: d.x,
        dirZ: d.z,
        power: c.strike?.power ?? 1,
        hitY: c.strike?.hitHeight ?? 0.8,
        far: false,
      });
      hidden.add(c.victimId);
      const tl = timeline();
      addRecover(tl, a.pose, c, 0.08);
      tl.to({}, { duration: Math.max(0, TIMING.shatterHold - tl.duration()) });
      return play(ctx, tl, () => recoverFinal(a.pose, c));
    }),

    // ---------------------------------------------------------------- knockback
    director.on('knockback', (ctx) => {
      const a = active;
      const c = a?.capture;
      if (!a || !c) return;
      if (ctx.instant) {
        hidden.add(c.victimId);
        return;
      }
      const v = c.victimPose ?? takePose(c.victimId, c.victimSquare, c.victimColor);
      const mover = a.moverId;
      const path = knockbackPath(c.victimAt, c.approach, (x, z) => {
        const sq = worldToSquare(x, z);
        const o = sq ? ctx.model.at(sq) : undefined;
        return !!o && o.id !== c.victimId && o.id !== mover;
      });
      const d = path.dir;
      v.clip = 'die';
      const tl = timeline();
      addRecover(tl, a.pose, c, 0.1);

      // topple: the statue swings round so the blow lands on its front, and goes over backwards
      const backTo = v.yaw + angleDelta(v.yaw, yawToward(0, 0, -d.x, -d.z));
      tl.call(() => fxBus.emit({ type: 'topple', x: v.x, z: v.z }), [], 0);
      tl.to(v, { yaw: backTo, duration: 0.12, ease: 'power2.out' }, 0);
      tl.to(v, { pitch: -FORWARD_LEAN * 1.42, duration: TIMING.topple, ease: 'power2.in' }, 0);
      tl.to(v, { x: v.x + d.x * 0.45, z: v.z + d.z * 0.45, duration: TIMING.topple, ease: 'power1.out' }, 0);
      tl.to(v, { y: 0.14, duration: TIMING.topple * 0.45, ease: 'power2.out' }, 0);
      tl.to(v, { y: 0, duration: TIMING.topple * 0.55, ease: 'power2.in' }, TIMING.topple * 0.45);

      // drag: scraped along on its back toward the edge of the board
      const slide = Math.max(0.1, path.length - 0.45);
      const dragTime = 0.32 + slide * 0.085;
      const t1 = TIMING.topple;
      tl.call(() => fxBus.emit({ type: 'drag', x: v.x, z: v.z, duration: dragTime / ctx.speed }), [], t1);
      tl.to(v, { x: path.exit.x - d.x * 0.05, z: path.exit.z - d.z * 0.05, duration: dragTime, ease: 'power1.out' }, t1);
      tl.to(v, { roll: 0.12, duration: dragTime, ease: 'sine.inOut' }, t1);
      for (let k = 0.04; k < dragTime; k += 0.09) tl.call(() => fxBus.emit({ type: 'trail', x: v.x, z: v.z }), [], t1 + k);

      // fall: over the edge and down into the dark, breaking apart
      const t2 = t1 + dragTime;
      const fallTime = 0.36;
      tl.to(v, { x: path.exit.x + d.x * 0.6, z: path.exit.z + d.z * 0.6, duration: fallTime, ease: 'none' }, t2);
      tl.to(v, { y: -0.62, pitch: -FORWARD_LEAN * 2.3, duration: fallTime, ease: 'power2.in' }, t2);
      tl.call(
        () => {
          fxBus.emit({ type: 'fall', x: v.x, z: v.z });
          fxBus.emit({
            type: 'shatter',
            x: v.x,
            z: v.z,
            color: c.victimColor,
            piece: c.victimType,
            pose: { ...v },
            dirX: d.x,
            dirZ: d.z,
            power: 0.45,
            hitY: -0.3,
            far: true,
          });
          hidden.add(c.victimId);
        },
        [],
        t2 + fallTime,
      );
      tl.to({}, { duration: 0.2 }, t2 + fallTime);
      return play(ctx, tl, () => {
        hidden.add(c.victimId);
        recoverFinal(a.pose, c);
      });
    }),

    // ---------------------------------------------------------------- claim
    director.on('claim', (ctx) => {
      const a = active;
      const c = a?.capture;
      if (!a || !c || ctx.instant) return;
      // the attacker strides into the square it has won
      const p = a.pose;
      const [tx, tz] = squareToWorld(ctx.move.to);
      const dist = Math.hypot(tx - p.x, tz - p.z);
      if (dist < 0.03) return;
      const tl = timeline();
      const face = p.yaw + angleDelta(p.yaw, yawToward(p.x, p.z, tx, tz));
      let at = 0;
      if (Math.abs(face - p.yaw) > 0.05) {
        tl.to(p, { yaw: face, duration: TIMING.claimTurn, ease: 'power2.inOut' }, 0);
        at = TIMING.claimTurn * 0.7;
      }
      // a knight walks its horse in rather than leaping again
      const plan = planTravel(a.piece === 'n' ? 'k' : a.piece, ctx.move.from, ctx.move.to, { start: { x: p.x, z: p.z } });
      const finals: (() => void)[] = [];
      p.clip = 'walk';
      addTravel(tl, p, plan, at, finals);
      return play(ctx, tl, () => {
        p.yaw = face;
        finals.forEach((f) => f());
      });
    }),

    // ---------------------------------------------------------------- promote
    director.on('promote', (ctx) => {
      const a = active;
      if (!a || ctx.instant) return;
      const p = a.pose;
      const color = a.color;
      a.promoted = true;
      p.glow ??= 2.1;
      p.scale ??= 1;
      const tl = timeline();
      const T = TIMING.promoteCrack;
      // the pawn shudders as cracks open in the stone, light leaking through the seams
      tl.call(() => fxBus.emit({ type: 'crack', x: p.x, y: 0.55, z: p.z, color }), [], 0);
      tl.call(() => fxBus.emit({ type: 'crack', x: p.x, y: 0.85, z: p.z, color }), [], T * 0.5);
      tl.to(p, { glow: PROMOTE_GLOW, y: 0.07, duration: T, ease: 'power2.in' }, 0);
      const shudders = 7;
      for (let i = 0; i < shudders; i++) {
        const amp = 0.025 + 0.05 * (i / shudders);
        tl.to(p, { roll: (i % 2 ? -1 : 1) * amp, pitch: (i % 3 === 0 ? 1 : -1) * amp * 0.5, duration: (T * 0.75) / shudders, ease: 'sine.inOut' }, T * 0.2 + (i * T * 0.75) / shudders);
      }
      // the light bursts out and the pawn is gone
      tl.to(p, { scale: 1.07, roll: 0, pitch: 0, duration: 0.06, ease: 'power2.out' }, T);
      tl.call(() => {
        fxBus.emit({ type: 'promote', x: p.x, z: p.z, color });
        fxBus.emit({ type: 'shockwave', x: p.x, z: p.z, color });
      }, [], T + 0.06);
      return play(ctx, tl, () => {
        // the chosen piece takes shape inside the light, small at first
        p.roll = p.pitch = 0;
        p.scale = 0.72;
        p.glow = PROMOTE_GLOW;
      });
    }),

    // ---------------------------------------------------------------- settle
    director.on('settle', (ctx) => {
      const a = active;
      active = null;
      if (!a) return;
      const tl = timeline();
      const settle = (p: Pose, at: number) => {
        // a small overshoot as the weight lands, then face the enemy again
        tl.to(p, { y: -0.015, pitch: 0.07, roll: 0, duration: TIMING.settle * 0.4, ease: 'power2.out' }, at)
          .to(p, { y: 0, pitch: 0, duration: TIMING.settle * 0.6, ease: 'back.out(2.2)' }, at + TIMING.settle * 0.4);
        const back = angleDelta(p.yaw, a.restYaw);
        if (Math.abs(back) > 0.05) {
          tl.to(p, { yaw: p.yaw + back, duration: TIMING.turnBack * (0.5 + Math.abs(back) / Math.PI), ease: 'power2.inOut' }, at + TIMING.settle * 0.5);
        }
      };
      a.pose.clip = undefined;
      if (a.promoted) {
        // the new piece grows to full size as the light fades from it
        tl.to(a.pose, { scale: 1, duration: TIMING.reform, ease: 'back.out(2.4)' }, 0);
        tl.to(a.pose, { glow: 1.6, duration: TIMING.reform * 1.6, ease: 'power2.out' }, 0);
      } else a.pose.glow = undefined;
      settle(a.pose, a.promoted ? TIMING.reform * 0.6 : 0);
      if (a.rookPose) settle(a.rookPose, 0.05);
      const release = () => {
        poses.delete(a.moverId);
        if (a.rookId) poses.delete(a.rookId);
      };
      return play(ctx, tl, release);
    }),

    // ---------------------------------------------------------------- check
    director.on('check', (ctx) => {
      // the rules board after the move: find the king that is now threatened
      const color = ctx.move.color === 'w' ? 'b' : 'w';
      const king = ctx.model.all().find((x) => x.type === 'k' && x.color === color);
      if (!king) return;
      const [x, z] = squareToWorld(king.square);
      fxBus.emit({ type: 'check', x, z, color });
      return ctx.wait(TIMING.checkHold * 1000);
    }),

    // Safety: whatever happened, no pose outlives its sequence.
    director.subscribe((e) => {
      if (e.type === 'sequence-start' && e.command.kind === 'sync') {
        // a new game, undo or load: fallen kings stand again and the camera is released
        clearEnding();
        cameraCue.clear();
      }
      if (e.type === 'sequence-end') {
        // a cinematic capture hands the camera back to the preset
        if (captureShot !== null && cameraCue.version === captureShot) cameraCue.setShot(null);
        captureShot = null;
        poses.clear();
        hidden.clear();
        active = null;
      }
    }),
  ];
  return () => offs.forEach((off) => off());
}

/** Append a piece's journey to the timeline, emitting footfalls / landings on the way. */
export function addTravel(tl: gsap.core.Timeline, p: Pose, plan: TravelPlan, at: number, finals: (() => void)[]) {
  const seconds = plan.duration / 1000;
  // the statue starts lifted off its plinth; it settles into the gait over the first fifth
  let startY = p.y;
  tl.call(() => (startY = p.y), [], at);
  const baseY = (t: number) => startY * (1 - smoothstep(0, 0.2, t));
  const end = plan.at(1);
  finals.push(() => {
    p.x = end.x;
    p.z = end.z;
    p.y = 0;
    p.roll = 0;
    if (plan.gait !== 'leap') p.pitch = 0;
  });

  if (plan.gait === 'leap') {
    const prog = { t: 0 };
    tl.to(
      prog,
      {
        t: 1,
        duration: seconds,
        ease: 'sine.inOut',
        onUpdate: () => {
          const q = plan.at(prog.t);
          p.x = q.x;
          p.z = q.z;
          p.y = q.y + baseY(prog.t);
          // nose up as it springs, pitching forward to land on the forehooves
          p.pitch = REAR + (LAND - REAR) * prog.t;
        },
      },
      at,
    );
    tl.call(() => fxBus.emit({ type: 'land', x: end.x, z: end.z }), [], at + seconds);
    return;
  }

  if (plan.gait === 'glide') {
    const prog = { t: 0 };
    tl.call(() => fxBus.emit({ type: 'glide', x: p.x, z: p.z, duration: plan.duration }), [], at);
    tl.to(
      prog,
      {
        t: 1,
        duration: seconds,
        ease: 'power2.inOut',
        onUpdate: () => {
          const q = plan.at(prog.t);
          p.x = q.x;
          p.z = q.z;
          // a slight forward lean and a slow heavy sway while grinding along
          const s = Math.sin(Math.PI * prog.t);
          p.pitch = 0.05 * s;
          p.roll = 0.02 * Math.sin(prog.t * Math.PI * 3);
          p.y = baseY(prog.t) + 0.01 * s;
        },
      },
      at,
    );
    for (let k = 0.08; k < seconds; k += 0.11) {
      tl.call(() => fxBus.emit({ type: 'trail', x: p.x, z: p.z }), [], at + k);
    }
    return;
  }

  // stride / stomp: eased position, rocking steps in time with the footfalls
  const heavy = plan.gait === 'stomp';
  const steps = plan.footfalls.length;
  const prog = { t: 0, s: 0 };
  tl.to(prog, { t: 1, duration: seconds, ease: 'power1.inOut' }, at);
  tl.to(
    prog,
    {
      s: 1,
      duration: seconds,
      ease: 'none',
      onUpdate: () => {
        const q = plan.at(prog.t);
        p.x = q.x;
        p.z = q.z;
        const k = Math.min(steps - 1e-6, prog.s * steps);
        const i = Math.floor(k);
        const r = strideRock(k - i, i % 2 === 0 ? 1 : -1, plan.lift, heavy);
        p.y = r.y + baseY(prog.t);
        p.roll = r.roll;
        p.pitch = r.pitch;
      },
    },
    at,
  );
  plan.footfalls.forEach((f) => {
    tl.call(
      () => {
        if (heavy) fxBus.emit({ type: 'stomp', x: p.x, z: p.z });
        else fxBus.emit({ type: 'footfall', x: p.x, z: p.z, weight: 1 });
      },
      [],
      at + f * seconds,
    );
  });
}

/** The attacker draws back from its blow to where it stood to strike, facing its victim. */
function addRecover(tl: gsap.core.Timeline, p: Pose, c: CaptureState, at: number) {
  const yaw = p.yaw + angleDelta(p.yaw, yawToward(c.approach.x, c.approach.z, c.victimAt.x, c.victimAt.z));
  tl.to(p, { x: c.approach.x, z: c.approach.z, y: 0, pitch: 0, roll: 0, yaw, duration: TIMING.recover, ease: 'power2.inOut' }, at);
}

function recoverFinal(p: Pose, c: CaptureState) {
  p.x = c.approach.x;
  p.z = c.approach.z;
  p.y = p.pitch = p.roll = 0;
  p.yaw = p.yaw + angleDelta(p.yaw, yawToward(c.approach.x, c.approach.z, c.victimAt.x, c.victimAt.z));
}

export function unit(x: number, z: number): XZ {
  const l = Math.hypot(x, z) || 1;
  return { x: x / l, z: z / l };
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
