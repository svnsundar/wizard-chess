/**
 * Camera direction from the choreography: a brief push-in (check) and dramatic shots
 * that take over from the preset (a checkmate close-up that slowly orbits the fallen
 * king). The camera rig reads this every frame; picking a preset or a new game clears
 * the shot.
 */
export interface Shot {
  /** Point the camera looks at. */
  focus: [number, number, number];
  /** Starting direction from the focus to the camera, as a yaw (0 = +z). */
  angle: number;
  distance: number;
  height: number;
  fov: number;
  /** Orbit speed, radians per second (0 = hold still). */
  orbit: number;
  /** Clock time the shot began (set by the rig on its first frame). */
  startedAt?: number;
}

export function shotPose(s: Shot, t: number) {
  const a = s.angle + s.orbit * Math.max(0, t - (s.startedAt ?? t));
  return {
    position: [s.focus[0] + Math.sin(a) * s.distance, s.focus[1] + s.height, s.focus[2] + Math.cos(a) * s.distance] as [number, number, number],
    target: s.focus,
    fov: s.fov,
  };
}

export function createCameraCue() {
  let surge = 0;
  let push = 0;
  let shot: Shot | null = null;
  let version = 0;
  return {
    /** Setting: cut to a low, close angle on captures. */
    cinematicCaptures: true,
    /** Where the camera is (x, z), written by the rig every frame. */
    eye: [0, 10] as [number, number],
    /** A slight push toward the action, 0..1, that eases in and drifts back out. */
    pushIn(amount: number) {
      surge = Math.max(surge, amount);
    },
    /** Advance dt seconds; returns how far (0..1) to push the camera in right now. */
    stepPush(dt: number): number {
      surge *= Math.exp(-dt * 0.7);
      push += (surge - push) * (1 - Math.exp(-dt * 3));
      return push;
    },
    /** Take over the camera with a shot (null hands it back). Returns the shot's version. */
    setShot(s: Shot | null): number {
      shot = s ? { ...s } : null;
      return ++version;
    },
    get shot() {
      return shot;
    },
    /** Bumped whenever the shot changes. */
    get version() {
      return version;
    },
    clear() {
      surge = push = 0;
      if (shot) this.setShot(null);
    },
  };
}

export const cameraCue = createCameraCue();
