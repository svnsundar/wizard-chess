import gsap from 'gsap';
import { fxBus } from '../../fx/fxBus';
import type { AnimationDirector, PhaseContext } from '../AnimationDirector';
import { angleDelta, planTravel, strideRock, yawToward, type TravelPlan } from './gait';
import { facing, poses, takePose, type Pose } from './poses';

/**
 * The movement choreography: every director phase drives a GSAP timeline on the
 * statue's pose. Timelines run at the director's speed, jump to their end when the
 * sequence is skipped, and are bypassed entirely in instant mode. Captures beyond a
 * simple sink, castling flourishes and endings arrive in Phases 6 and 7.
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
  sink: 0.32,
};

interface Active {
  moverId: string;
  pose: Pose;
  plan: TravelPlan;
  rookId: string | null;
  rookPose: Pose | null;
  rookPlan: TravelPlan | null;
  restYaw: number;
}

/** Play a timeline inside a phase: speed-scaled, skippable, final state guaranteed. */
function play(ctx: PhaseContext, tl: gsap.core.Timeline, finalize: () => void): Promise<void> {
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

const timeline = () => gsap.timeline({ paused: true });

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
      const plan = planTravel(m.piece, m.from, m.to);
      let rookPose: Pose | null = null;
      let rookPlan: TravelPlan | null = null;
      if (ctx.rookId && m.rookMove) {
        rookPose = takePose(ctx.rookId, m.rookMove.from, actor.color);
        rookPlan = planTravel('r', m.rookMove.from, m.rookMove.to);
      }
      active = { moverId: ctx.moverId, pose, plan, rookId: ctx.rookId, rookPose, rookPlan, restYaw: facing(actor.color) };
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
      const end = a.plan.at(1);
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
      if (a.plan.gait === 'leap') tl.to(p, { pitch: -0.38, y: p.y + 0.05, duration: TIMING.rear, ease: 'power2.out' });
      if (tl.duration() === 0) return;
      return play(ctx, tl, () => {
        p.yaw = p.yaw + delta;
        if (a.plan.gait === 'leap') p.pitch = -0.38;
      });
    }),

    // ---------------------------------------------------------------- travel
    director.on('travel', (ctx) => {
      const a = active;
      if (!a) return;
      const tl = timeline();
      const finals: (() => void)[] = [];
      addTravel(tl, a.pose, a.plan, 0, finals);
      if (a.rookPose && a.rookPlan) addTravel(tl, a.rookPose, a.rookPlan, 0.05, finals);
      return play(ctx, tl, () => finals.forEach((f) => f()));
    }),

    // ---------------------------------------------------------------- simple capture (Phase 6 replaces)
    director.on('impact', (ctx) => {
      if (ctx.instant || !ctx.victimId || !ctx.move.capturedSquare || !ctx.move.captured) return;
      const v = takePose(ctx.victimId, ctx.move.capturedSquare, ctx.move.captured.color);
      fxBus.emit({ type: 'sink', x: v.x, z: v.z });
      const tl = timeline().to(v, { y: -0.75, pitch: 0.5, duration: TIMING.sink, ease: 'power2.in' });
      return play(ctx, tl, () => (v.y = -0.75));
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
      settle(a.pose, 0);
      if (a.rookPose) settle(a.rookPose, 0.05);
      const release = () => {
        poses.delete(a.moverId);
        if (a.rookId) poses.delete(a.rookId);
      };
      return play(ctx, tl, release);
    }),

    // Safety: whatever happened, no pose outlives its sequence.
    director.subscribe((e) => {
      if (e.type === 'sequence-end') {
        poses.clear();
        active = null;
      }
    }),
  ];
  return () => offs.forEach((off) => off());
}

/** Append a piece's journey to the timeline, emitting footfalls / landings on the way. */
function addTravel(tl: gsap.core.Timeline, p: Pose, plan: TravelPlan, at: number, finals: (() => void)[]) {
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
          p.pitch = -0.38 + 0.62 * prog.t;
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

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
