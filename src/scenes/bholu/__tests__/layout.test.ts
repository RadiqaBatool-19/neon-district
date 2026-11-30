import { describe, it, expect } from 'vitest';
import { fitRect } from '../overlay';

describe('fitRect', () => {
  it('a 16:9 box is filled exactly', () => {
    expect(fitRect(1920, 1080)).toEqual({ x: 0, y: 0, w: 1920, h: 1080 });
  });
  it('a square box letterboxes top and bottom', () => {
    expect(fitRect(1000, 1000)).toEqual({ x: 0, y: 218.75, w: 1000, h: 562.5 });
  });
  it('a very wide box pillarboxes, centred', () => {
    const r = fitRect(3000, 1000);
    expect(r.w).toBeCloseTo(1777.7777, 3);
    expect(r.h).toBe(1000);
    expect(r.y).toBe(0);
    expect(r.x).toBeCloseTo((3000 - r.w) / 2, 9);
  });
  it('a degenerate box gives an empty rect, not NaN', () => {
    expect(fitRect(0, 500)).toEqual({ x: 0, y: 0, w: 0, h: 0 });
  });
});
