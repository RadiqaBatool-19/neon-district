import { describe, it, expect, afterAll } from 'vitest';
import { REPLAYS, clearReplays, fxTimeFor, poseTimeFor, registerReplays } from '../acting/timemap';
import { pictureTime } from '../film';
import { REWIND } from '../score';

describe('timemap', () => {
  afterAll(() => clearReplays());

  it('is empty until the acts register replays', () => {
    expect(REPLAYS.length).toBe(0);
  });

  it('timemap only touches listed performers', () => {
    registerReplays([{ performers: ['fly'], fx: ['faintStars'], t0: 40, t1: 47.5, offset: 40 }]);
    expect(poseTimeFor('fly', 42.5)).toBe(2.5);
    expect(poseTimeFor('duck0', 42.5)).toBe(42.5);
    expect(fxTimeFor('faintStars', 42.5)).toBe(2.5);
    expect(fxTimeFor('shockwave', 42.5)).toBe(42.5);
    expect(poseTimeFor('fly', 48)).toBe(48);
    expect(poseTimeFor('fly', 8)).toBe(pictureTime(8));
  });

  it('the rewind overlay effect runs on film time, not picture time', () => {
    const t = (REWIND.t0 + REWIND.t1) / 2;
    expect(fxTimeFor('rewindFx', t)).toBe(t);
    expect(fxTimeFor('stinkCloud', t)).toBe(pictureTime(t));
  });
});
