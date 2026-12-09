import { describe, expect, it } from 'vitest';
import { CAMERA_PRESETS, cinematicPose, presetPose } from './cameraPresets';

describe('camera presets', () => {
  it('every preset looks at the board from above it', () => {
    for (const { id } of CAMERA_PRESETS) {
      for (const side of ['w', 'b'] as const) {
        const p = presetPose(id, side);
        expect(p.position[1]).toBeGreaterThan(p.target[1]);
        expect(Math.hypot(...p.position)).toBeLessThan(20);
      }
    }
  });
  it("the player view sits behind the player's own pieces", () => {
    expect(presetPose('player', 'w').position[2]).toBeGreaterThan(0);
    expect(presetPose('player', 'b').position[2]).toBeLessThan(0);
  });
  it('the cinematic drift stays low and moves over time', () => {
    const a = cinematicPose(0, 'w');
    const b = cinematicPose(20, 'w');
    expect(a.position).not.toEqual(b.position);
    for (const t of [0, 5, 50, 500]) expect(cinematicPose(t, 'w').position[1]).toBeLessThan(3.2);
  });
});
