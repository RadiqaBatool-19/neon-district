import { describe, it, expect } from 'vitest';
import { BARS, BAR, DUR, FPS, FRAMES, SCENES, sceneAt } from '../score';

describe('time grid', () => {
  it('is exactly 165 s and 4950 frames', () => {
    expect(DUR).toBe(165);
    expect(BARS * BAR).toBe(165);
    expect(FRAMES).toBe(DUR * FPS);
  });
});

describe('scene table', () => {
  it('matches spec', () => {
    expect(SCENES.map((s) => [s.bar0, s.bar1])).toEqual([
      [0, 3], [3, 7], [7, 16], [16, 21], [21, 26], [26, 34],
      [34, 42], [42, 46], [46, 54], [54, 57], [57, 62], [62, 66],
    ]);
    expect(SCENES.map((s) => s.name)).toEqual([
      'The Stinky Yawn', 'Village Morning', 'Wake Up, Bholu!', 'Stink Explosion',
      "Mithu's Arrival", "Bholu's Escape", 'First Brushing Song', 'The Mirror Surprise',
      'Everybody Brushes', 'Gargle and Rainbow', 'Sparkling Smile', 'The Fly Returns',
    ]);
  });
  it('is contiguous', () => {
    SCENES.forEach((s, i) => {
      if (i > 0) expect(s.t0).toBe(SCENES[i - 1].t1);
    });
    expect(SCENES[SCENES.length - 1].t1).toBe(DUR);
  });
});

describe('sceneAt', () => {
  it('finds scenes and clamps', () => {
    expect(sceneAt(0).id).toBe(1);
    expect(sceneAt(40).id).toBe(4);
    expect(sceneAt(39.99).id).toBe(3);
    expect(sceneAt(164.99).id).toBe(12);
    expect(sceneAt(500).id).toBe(12);
    expect(sceneAt(-1).id).toBe(1);
  });
});
