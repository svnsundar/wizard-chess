import { describe, expect, it } from 'vitest';
import { shotPose } from '../../fx/cameraCue';
import { captureAngle } from './sequences';

describe('cinematic capture angle', () => {
  const attacker = { x: 0, z: 0 };
  const victim = { x: 1, z: 0 };

  it('looks at the duel from across the line of attack, low and close', () => {
    const shot = captureAngle(attacker, victim, [], [0.5, 10]);
    const pose = shotPose(shot, 0);
    expect(pose.position[2]).toBeGreaterThan(1.5); // on the side nearer the player's camera
    expect(pose.position[1]).toBeLessThan(1.6);
    expect(shot.focus[0]).toBeCloseTo(0.5);
  });

  it('swings round to the other side when statues stand in the way', () => {
    const wall = [0, 1, 2, 3].flatMap((i) => [-1, 0, 1, 2].map((x) => ({ x: x + 0.5, z: 1 + i * 0.5 })));
    const pose = shotPose(captureAngle(attacker, victim, wall, [0.5, 10]), 0);
    expect(pose.position[2]).toBeLessThan(0);
  });
});
