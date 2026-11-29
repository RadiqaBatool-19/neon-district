import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { SHOTS, pictureTime, shotTime, view, type CamAnchors } from '../film';
import { B, BEAT, DUR, REWIND, SCENES } from '../score';

const BEATS: Record<number, string[]> = {
  1: ['1a', '1b', '1c'],
  2: ['2a', '2b', '2c'],
  3: ['3a', '3b', '3c'],
  4: ['4a', '4b'],
  5: ['5a', '5b'],
  6: ['6a', '6b', '6c', '6d'],
  7: ['7a', '7b', '7c', '7d', '7e', '7f'],
  8: ['8a', '8b', '8c'],
  9: ['9a', '9b', '9c'],
  10: ['10a', '10b', '10c'],
  11: ['11a', '11b'],
  12: ['12a', '12b', '12c', '12d'],
};

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const A: CamAnchors = {
  bholu: V(0.6, 0, -2.3),
  bholuHead: V(0.6, 1.1, -2.0),
  bholuMouth: V(0.6, 0.9, -1.9),
  munni: V(-1.6, 0, -2.6),
  munniHead: V(-1.6, 1.1, -2.6),
  mithu: V(1.8, 0, -1.8),
  mithuHead: V(1.8, 0.2, -1.8),
  fly: V(1.7, 0.3, -4.9),
};

describe('film: shots', () => {
  it('shots tile the film', () => {
    expect(SHOTS[0].t0).toBe(0);
    expect(SHOTS[SHOTS.length - 1].t1).toBeCloseTo(DUR, 9);
    for (let i = 0; i < SHOTS.length; i++) {
      const s = SHOTS[i];
      expect(s.t1).toBeGreaterThan(s.t0);
      if (i > 0) expect(s.t0).toBeCloseTo(SHOTS[i - 1].t1, 9);
      const k = s.t0 / BEAT;
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9);
    }
  });

  it('every scene has its beats', () => {
    for (const sc of SCENES) {
      const names = SHOTS.filter((s) => s.scene === sc.id).map((s) => s.name);
      expect(names).toEqual(BEATS[sc.id]);
      const own = SHOTS.filter((s) => s.scene === sc.id);
      expect(own[0].t0).toBeCloseTo(sc.t0, 9);
      expect(own[own.length - 1].t1).toBeCloseTo(sc.t1, 9);
    }
  });

  it('rewind', () => {
    expect(pictureTime(REWIND.t0)).toBeCloseTo(B(3), 6);
    expect(pictureTime(REWIND.t1 - 1e-6)).toBeCloseTo(0, 4);
    let prev = Infinity;
    for (let t = REWIND.t0; t < REWIND.t1; t += 0.01) {
      const p = pictureTime(t);
      expect(p).toBeLessThan(prev);
      prev = p;
    }
    expect(pictureTime(20)).toBe(20);
    expect(pictureTime(42.5)).toBe(42.5);
  });

  it('the rewind replays scene 1 shots in reverse', () => {
    const seq: number[] = [];
    for (let t = REWIND.t0; t < REWIND.t1; t += 0.02) {
      const s = view(shotTime(t), A).shot;
      if (seq[seq.length - 1] !== s) seq.push(s);
    }
    expect(seq.map((i) => SHOTS[i].name)).toEqual(['1c', '1b', '1a']);
    expect(SHOTS[view(shotTime(REWIND.t1), A).shot].name).toBe('2a');
  });

  it('view is pure and finite everywhere', () => {
    for (let t = 0; t < DUR; t += 0.37) {
      const a = view(t, A);
      const b = view(t, A);
      expect(a.pos.toArray()).toEqual(b.pos.toArray());
      expect(a.target.toArray()).toEqual(b.target.toArray());
      expect(a.fov).toBe(b.fov);
      for (const x of [...a.pos.toArray(), ...a.target.toArray(), ...a.focus.toArray(), a.fov, a.bokeh]) expect(Number.isFinite(x)).toBe(true);
      expect(a.pos.distanceTo(a.target)).toBeGreaterThan(0.1);
    }
  });
});

describe('film: daylight time', () => {
  it('scene 1 and the rewind take scene 4 light; elsewhere film time', async () => {
    const { dayTimeFor } = await import('../film');
    expect(dayTimeFor(2)).toBeCloseTo(2 + B(16), 9);
    expect(dayTimeFor(42.5)).toBe(42.5);
    expect(dayTimeFor(20)).toBe(20);
    const tr = (REWIND.t0 + REWIND.t1) / 2;
    expect(dayTimeFor(tr)).toBeCloseTo(pictureTime(tr) + B(16), 9);
    expect(dayTimeFor(REWIND.t0)).toBeLessThan(B(19) + 1e-6);
    expect(dayTimeFor(REWIND.t1)).toBe(REWIND.t1);
  });
});

describe('film: who is on stage', () => {
  it('is read on the picture clock and follows spec §8', async () => {
    const { onStage, pictureScene } = await import('../film');
    expect(pictureScene((REWIND.t0 + REWIND.t1) / 2)).toBe(1);
    expect(pictureScene(REWIND.t0)).toBe(1);
    expect(pictureScene(REWIND.t1)).toBe(2);
    expect(onStage('fly', 2)).toBe(true);
    expect(onStage('fly', 8)).toBe(true); // the rewind replays scene 1
    expect(onStage('fly', 30)).toBe(false);
    expect(onStage('duck0', 30)).toBe(false);
    expect(onStage('duck0', 45)).toBe(true);
    expect(onStage('mithu', 30)).toBe(false);
    expect(onStage('mithu', 60)).toBe(true);
    expect(onStage('bholu', 100)).toBe(true);
  });
});
