import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { buildWorld, dayAt, inPond, PLACES, POND, heightAt, WATER_Y, ROOSTER_CROW } from '../world';
import { MORNING } from '../engine';
import { SCENES, SFX } from '../score';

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

  it('the clear morning is the engine MORNING light', () => {
    const d = dayAt(SCENES[10].t0);
    const m = MORNING.sunDir;
    expect(d.sunDir.x).toBeCloseTo(m.x, 3);
    expect(d.sunDir.y).toBeCloseTo(m.y, 3);
    expect(d.sunDir.z).toBeCloseTo(m.z, 3);
    const near = (a: THREE.Color, h: string) => {
      const b = new THREE.Color(h);
      expect(Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b)).toBeLessThan(0.01);
    };
    near(d.zen, MORNING.zen);
    near(d.hor, MORNING.hor);
    near(d.sun, MORNING.sun);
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
    for (const k of ['lilyFly', 'lilyFrog'] as const) {
      expect(PLACES[k].y).toBeGreaterThan(WATER_Y);
      expect(PLACES[k].y).toBeLessThan(WATER_Y + 0.05);
    }
    expect(Object.isFrozen(PLACES)).toBe(true);
    expect(inPond(POND.cx, POND.cz)).toBe(true);
  });
});

describe('world: dry bank, true waterline', () => {
  it('the bank places are dry ground above the water', () => {
    for (const k of ['bankMud', 'munniPath', 'spitSpot', 'rowFacingCam'] as const) {
      expect(inPond(PLACES[k].x, PLACES[k].z)).toBe(false);
      expect(PLACES[k].y).toBeGreaterThan(WATER_Y);
    }
  });

  it('the visible water agrees with inPond: land just outside the ellipse is above the water, inside is below', () => {
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const on = (k: number) => [POND.cx + Math.cos(a) * POND.rx * k, POND.cz + Math.sin(a) * POND.rz * k] as const;
      const [ox, oz] = on(1.04);
      expect(inPond(ox, oz)).toBe(false);
      expect(heightAt(ox, oz)).toBeGreaterThan(WATER_Y);
      const [ix, iz] = on(0.97);
      expect(inPond(ix, iz)).toBe(true);
      expect(heightAt(ix, iz)).toBeLessThan(WATER_Y);
    }
  });
});

describe('world: build', () => {
  const w = buildWorld();
  const bones = () => {
    const out: number[] = [];
    w.group.getObjectByName('rooster')!.traverse((o) => {
      if ((o as THREE.Bone).isBone) out.push(...o.matrix.elements, ...o.position.toArray(), ...o.rotation.toArray().slice(0, 3) as number[], ...o.scale.toArray());
    });
    return out;
  };
  const pads = () => Array.from((w.group.getObjectByName('lilyPads') as THREE.InstancedMesh).instanceMatrix.array);
  const snap = () => [
    w.water.u.time.value,
    w.skyU.zen.value.getHex(),
    w.skyU.hor.value.getHex(),
    w.skyU.mist.value,
    ...w.skyU.sunDir.value.toArray(),
    w.group.getObjectByName('mist')!.visible ? 1 : 0,
    ...pads(),
    ...bones(),
  ];

  it('builds with modest draw calls', () => {
    let draws = 0;
    w.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) draws++;
    });
    expect(draws).toBeLessThanOrEqual(40);
    expect(w.group.getObjectByName('rooster')).toBeTruthy();
  });

  it('update(t) is pure in t (sky, water, pads, mist, rooster), whatever came before', () => {
    w.update(12);
    const a = snap();
    w.update(120);
    const b = snap();
    expect(b).not.toEqual(a);
    expect(w.group.getObjectByName('mist')!.visible).toBe(false);
    w.update(12);
    expect(snap()).toEqual(a);
    expect(w.group.getObjectByName('mist')!.visible).toBe(true);
    w.update(140);
    w.update(120);
    expect(snap()).toEqual(b);
  });

  it('the rooster crows on the rooster SFX and is otherwise at rest', () => {
    expect(ROOSTER_CROW.t).toBe(SFX.rooster[0].t);
    w.update(ROOSTER_CROW.t - 3);
    const rest = bones();
    w.update(ROOSTER_CROW.t + 0.6);
    const crow = bones();
    expect(crow).not.toEqual(rest);
    const jaw = w.group.getObjectByName('rooster')!.getObjectByName('jaw')!;
    expect(jaw.rotation.x).toBeGreaterThan(0.3);
    const neck = w.group.getObjectByName('rooster')!.getObjectByName('neck')!;
    expect(neck.rotation.x).toBeLessThan(-0.3);
    w.update(ROOSTER_CROW.t + ROOSTER_CROW.d + 2);
    expect(jaw.rotation.x).toBeCloseTo(0, 6);
  });
});
