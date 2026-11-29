import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { buildWorld, dayAt, inPond, PLACES, POND, heightAt, WATER_Y } from '../world';

const elev = (t: number) => Math.asin(dayAt(t).sunDir.y);

describe('world: the morning sky', () => {
  it('sun rises', () => {
    let prev = -Infinity;
    for (let t = 0; t <= 165; t += 5) {
      const e = elev(t);
      expect(e).toBeGreaterThanOrEqual(prev);
      prev = e;
    }
    expect(elev(160)).toBeGreaterThan(elev(10));
  });

  it('mist fades', () => {
    expect(dayAt(10).mist).toBeGreaterThan(dayAt(100).mist);
  });

  it('dayAt is pure and the sun is a unit vector', () => {
    const a = dayAt(42);
    dayAt(150);
    const b = dayAt(42);
    expect(a.sunDir.toArray()).toEqual(b.sunDir.toArray());
    expect(a.sunDir.length()).toBeCloseTo(1, 6);
    expect(a.zen.getHex()).toBe(b.zen.getHex());
  });
});

describe('world: places', () => {
  it('spit spot is on land', () => {
    expect(inPond(PLACES.spitSpot.x, PLACES.spitSpot.z)).toBe(false);
  });

  it('lilies are in the pond', () => {
    expect(inPond(PLACES.lilyFly.x, PLACES.lilyFly.z)).toBe(true);
    expect(inPond(PLACES.lilyFrog.x, PLACES.lilyFrog.z)).toBe(true);
  });

  it('land places sit on the ground, lily places on the water', () => {
    for (const k of ['spitSpot', 'munniPath', 'rowFacingCam'] as const) {
      const p = PLACES[k];
      expect(inPond(p.x, p.z)).toBe(false);
      expect(p.y).toBeCloseTo(heightAt(p.x, p.z), 5);
    }
    expect(PLACES.lilyFly.y).toBeGreaterThan(WATER_Y);
    expect(PLACES.lilyFly.y).toBeLessThan(WATER_Y + 0.05);
    expect(Object.isFrozen(PLACES)).toBe(true);
    expect(inPond(POND.cx, POND.cz)).toBe(true);
  });
});

describe('world: build', () => {
  it('builds with modest draw calls and update(t) is pure in t', () => {
    const w = buildWorld();
    let draws = 0;
    w.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) draws++;
    });
    expect(draws).toBeLessThan(60);
    w.update(12);
    const snap = () => [w.water.u.time.value, w.skyU.zen.value.getHex(), w.skyU.hor.value.getHex(), w.skyU.mist.value, ...w.skyU.sunDir.value.toArray()];
    const a = snap();
    w.update(120);
    expect(snap()).not.toEqual(a);
    w.update(12);
    expect(snap()).toEqual(a);
  }, 30000);
});
