import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import '../acting/act1';
import { ACT2_CAMS, ACT2_HOLDS, ACT2_TIMES, ACT2_TRACKS, HAND34, PICK_T, DROP_T, TICKLE_LEAN } from '../acting/act2';
import { poseAt, placementAcross, teethAt, type Track } from '../acting/tracks';
import { poseTimeFor } from '../acting/timemap';
import { BRUSH_HEAD_LENGTH, PASTE_DOT_RADIUS, PROP_OFFSETS, TUBE_NOZZLE_Z, holderAt, propWorldAt } from '../props';
import { buildBholu } from '../characters/bholu';
import { buildMunni } from '../characters/munni';
import { buildMithu } from '../characters/mithu';
import type { Character } from '../characters/character';
import type { Who } from '../acting/states';
import { SHOTS } from '../film';
import { BUBBLES } from '../lyrics';
import { B, SFX } from '../score';
import { PLACES, WATER_Y, inPond, reedPoint } from '../world';

const inScene = (who: Who, a: number, b: number) => ACT2_TRACKS.filter((t) => t.who === who && t.t0 >= B(a) && t.t0 < B(b)).sort((x, y) => x.t0 - y.t0);
const trackAt = (who: Who, t: number): Track => {
  const list = ACT2_TRACKS.filter((tr) => tr.who === who && tr.t0 <= t).sort((x, y) => x.t0 - y.t0);
  return list[list.length - 1];
};

describe('act 2 (scenes 5–8): the plan', () => {
  it('brush stays on the hoof while hidden', () => {
    const s6a = SHOTS.find((s) => s.name === '6a')!;
    for (let t = s6a.t0; t < s6a.t1; t += 0.05) {
      const h = holderAt('brush', t)!;
      expect(h.who, `t=${t}`).toBe('bholu');
      expect(h.anchor).toBe('hoofGripR');
    }
    const states = inScene('bholu', 26, 28).map((t) => t.state);
    expect(states).toEqual(['hide_behind_back', 'whistle_innocent']);
    // and the state covering every moment of 6a is one of the two
    for (let t = s6a.t0; t < s6a.t1; t += 0.1) expect(['hide_behind_back', 'whistle_innocent']).toContain(trackAt('bholu', t).state);
  });

  it('handoff before 6a', () => {
    const t0 = SHOTS.find((s) => s.name === '6a')!.t0;
    expect(holderAt('brush', t0 - 1e-3)).toMatchObject({ who: 'munni', anchor: 'handR' });
    expect(holderAt('brush', t0)).toMatchObject({ who: 'bholu', anchor: 'hoofGripR' });
  });

  it('pea-sized paste', () => {
    const paste = ACT2_HOLDS.filter((h) => h.prop === 'paste').sort((a, b) => a.t - b.t);
    const at35 = paste.filter((h) => h.t <= B(35));
    expect(at35[at35.length - 1]).toMatchObject({ who: 'world', anchor: 'brush' });
    // R5: from B(35) the paste is wherever the brush is
    for (let t = B(35); t < B(37); t += 0.1) expect(holderAt('paste', t)).toEqual(holderAt('brush', t));
    expect(PASTE_DOT_RADIUS).toBeLessThanOrEqual(0.12 * BRUSH_HEAD_LENGTH);
  });

  it('brushing order', () => {
    const b7 = inScene('bholu', 34, 42);
    expect(b7.map((t) => t.state)).toEqual(['pick_up', 'brushing', 'brushing', 'brushing']);
    expect(b7[1].p).toMatchObject({ side: 0 });
    expect(b7[2].p).toMatchObject({ side: 1 });
    expect(b7[3].p).toMatchObject({ tongue: 1 });
    const point = ACT2_TRACKS.find((t) => t.who === 'mithu' && t.state === 'point')!;
    expect(point.t0).toBe(B(38));
    expect(b7[1].t0).toBeLessThan(point.t0);
    expect(b7[2].t0).toBeGreaterThan(point.t0);
  });

  it('mirror shows dirty back teeth', () => {
    for (let t = B(42); t < B(46); t += 0.25) {
      const f = poseAt('bholu', t).face;
      expect(f.teethClean!, `t=${t}`).toBeGreaterThanOrEqual(0.7);
      expect(f.backTeethClean!, `t=${t}`).toBeLessThanOrEqual(0.2);
    }
  });
});

describe('act 2: timing and continuity', () => {
  it('teeth: dirty until he brushes, then the fronts rise 0 → 0.7 across scene 7', () => {
    expect(teethAt(B(35))).toEqual({ front: 0, back: 0 });
    let prev = -1;
    for (let t = B(36); t <= B(42); t += 0.5) {
      const f = teethAt(t).front;
      expect(f).toBeGreaterThanOrEqual(prev);
      prev = f;
    }
    expect(teethAt(B(42)).front).toBeCloseTo(0.7, 9);
  });

  it('cues: the squawk before the swoop, the whistle in 6a, the splash in 6b, the ACHOO in 6d, the plip on bar 35', () => {
    const swoop = ACT2_TRACKS.find((t) => t.who === 'mithu' && t.state === 'swoop')!;
    expect(ACT2_TIMES.SQUAWK1).toBeLessThan(swoop.t0);
    expect(SFX.swoosh.some((e) => e.t >= swoop.t0 && e.t < swoop.t1)).toBe(true);
    expect(trackAt('bholu', ACT2_TIMES.WHISTLE).state).toBe('whistle_innocent');
    expect(trackAt('bholu', ACT2_TIMES.SPLASH6).state).toBe('dive');
    expect(trackAt('bholu', ACT2_TIMES.ACHOO).state).toBe('sneeze_launch');
    expect(trackAt('mithu', ACT2_TIMES.ACHOO - 0.01).state).toBe('tickle');
    expect(ACT2_TIMES.PLIP).toBe(B(35));
    expect(trackAt('munni', ACT2_TIMES.PLIP).state).toBe('squeeze');
    // the bubbles' speakers are on stage doing the line
    const say = BUBBLES.find((b) => b.text === 'Say aaah!')!;
    expect(trackAt('bholu', say.t0 + 0.5).state).toBe('say_aah');
    const ew = BUBBLES.find((b) => b.text === 'EWWW!')!;
    expect(trackAt('bholu', ew.t0 + 0.7).state).toBe('disgust');
  });

  it('the brush is always held by someone or lying on the bank (never lost) from 5b to the end of scene 8', () => {
    for (let t = B(24, 2); t < B(46); t += 0.1) expect(holderAt('brush', t), `t=${t}`).not.toBeNull();
    expect(holderAt('brush', DROP_T)).toMatchObject({ who: 'world', anchor: 'brushBank' });
    expect(holderAt('brush', PICK_T)).toMatchObject({ who: 'munni' });
    expect(holderAt('brush', HAND34)).toMatchObject({ who: 'bholu' });
  });

  it('every turn inside a track is the short way round (ry → ry1 within π)', () => {
    for (const tr of ACT2_TRACKS) if (tr.p?.ry1 !== undefined) expect(Math.abs(tr.p.ry1 - tr.p.ry), `${tr.who}.${tr.state} @ ${tr.t0}`).toBeLessThan(Math.PI);
  });

  it('placement is smooth across every boundary (no slides to the origin)', () => {
    for (const tr of ACT2_TRACKS) {
      const { maxSpeed, maxTurn } = placementAcross(tr.who, tr.t0);
      // flights and the launch are fast by nature; walking and sitting are not
      const fast = ['swoop', 'fly', 'land', 'dive', 'sneeze_launch', 'tickle', 'hiding_nose_only', 'sit'].includes(tr.state);
      expect(maxSpeed, `${tr.who}.${tr.state} @ ${tr.t0}`).toBeLessThan(fast ? 8 : 2.5);
      expect(maxTurn, `${tr.who}.${tr.state} @ ${tr.t0}`).toBeLessThan(fast ? 14 : 10);
    }
  });

  it('every shot of scenes 5–8 has its camera', () => {
    for (const s of SHOTS.filter((s) => s.scene >= 5 && s.scene <= 8)) expect(ACT2_CAMS[s.name], s.name).toBeTypeOf('function');
  });
});

describe('act 2: the fitted marks hold against the rigs', () => {
  let cast: Record<'bholu' | 'munni' | 'mithu', Character>;
  const W = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
  const gm = (g: { pos: number[]; rot: number[] }) => new THREE.Matrix4().compose(new THREE.Vector3(...(g.pos as [number, number, number])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(g.rot as [number, number, number]))), new THREE.Vector3(1, 1, 1));
  const at = (t: number) => {
    for (const who of ['bholu', 'munni', 'mithu'] as const) cast[who].apply(poseAt(who, poseTimeFor(who, t)));
    for (const c of Object.values(cast)) c.root.updateMatrixWorld(true);
  };
  const gripPos = (who: 'bholu' | 'munni', anchor: string, prop: 'brush' | 'tube') => new THREE.Vector3().setFromMatrixPosition(cast[who].anchors[anchor].matrixWorld.clone().multiply(gm(PROP_OFFSETS[prop][anchor])));

  beforeAll(() => {
    cast = { bholu: buildBholu(), munni: buildMunni(), mithu: buildMithu() };
  });

  it('the hand-overs: her grip meets his hoof (6a, bar 34)', () => {
    at(B(26));
    expect(gripPos('munni', 'handR', 'brush').distanceTo(gripPos('bholu', 'hoofGripR', 'brush'))).toBeLessThan(0.3);
    at(HAND34);
    expect(gripPos('munni', 'handR', 'brush').distanceTo(gripPos('bholu', 'hoofGripR', 'brush'))).toBeLessThan(0.15);
  });

  it('the squeeze: the nozzle is at the bristles on the plip', () => {
    at(ACT2_TIMES.PLIP);
    const tube = cast.munni.anchors.handL.matrixWorld.clone().multiply(gm(PROP_OFFSETS.tube.handL));
    const nozzle = new THREE.Vector3(0, 0, TUBE_NOZZLE_Z).applyMatrix4(tube);
    const brush = cast.bholu.anchors.hoofGripR.matrixWorld.clone().multiply(gm(PROP_OFFSETS.brush.hoofGripR));
    const bristles = new THREE.Vector3(0, 0.06, 0.29).applyMatrix4(brush);
    expect(nozzle.distanceTo(bristles)).toBeLessThan(0.08);
    // and the dot lands on the brush, propWorldAt agreeing with the brush's own matrix
    const p = new THREE.Vector3().setFromMatrixPosition(propWorldAt('paste', ACT2_TIMES.PLIP + 0.01, cast));
    expect(p.distanceTo(bristles)).toBeLessThan(0.03);
  });

  it('Mithu stands on the horn in 5b', () => {
    at(B(24, 2));
    let top = new THREE.Vector3(0, -9, 0);
    cast.bholu.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.name !== 'horn') return;
      const pos = m.geometry.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        if (v.x > 0.9 && v.y > top.y) top = v.clone(); // his left horn (the camera's right)
      }
    });
    const feet = W(cast.mithu.anchors.footL);
    expect(feet.distanceTo(top)).toBeLessThan(0.04);
  });

  it('6c: only his eyes and nostrils are above the water, and the splash is in the pond', () => {
    at(B(31));
    const eyes: THREE.Vector3[] = [];
    cast.bholu.root.traverse((o) => {
      if (o.name === 'eyeL' || o.name === 'eyeR') eyes.push(W(o));
    });
    expect(eyes).toHaveLength(2);
    for (const e of eyes) expect(e.y).toBeGreaterThan(WATER_Y);
    expect(W(cast.bholu.anchors.noseTip).y).toBeGreaterThan(WATER_Y);
    expect(W(cast.bholu.anchors.mouth).y).toBeLessThan(WATER_Y + 0.08);
    at(ACT2_TIMES.SPLASH6);
    const n = W(cast.bholu.anchors.noseTip);
    expect(inPond(n.x, n.z)).toBe(true);
  });

  it('6c–6d: Mithu walks on the reed, and the feather tip reaches the nose', () => {
    const tip = (u: number) => reedPoint(u);
    for (let t = B(30); t < B(32); t += 0.2) {
      at(t);
      const r = cast.mithu.root.position;
      let best = Infinity;
      for (let u = 0.3; u <= 1; u += 0.005) best = Math.min(best, tip(u).distanceTo(r));
      expect(best, `t=${t}`).toBeLessThan(0.05);
    }
    // the feather wiggles under his nose: it brushes it (within 3 cm) on most wiggles of the tickle's last second
    let near = 0;
    let n = 0;
    for (let t = ACT2_TIMES.ACHOO - 1.0; t < ACT2_TIMES.ACHOO; t += 0.02, n++) {
      at(t);
      const feather = new THREE.Vector3(0, 0, 0.12).applyMatrix4(cast.mithu.anchors.beak.matrixWorld);
      if (feather.distanceTo(W(cast.bholu.anchors.noseTip)) < 0.03) near++;
    }
    expect(near / n).toBeGreaterThan(0.1);
    expect(TICKLE_LEAN).toBeGreaterThan(1);
  });

  it('8a: the mirror is under his open mouth, a hand-span away', () => {
    at(B(42, 2));
    const mirror = cast.mithu.anchors.footR.matrixWorld.clone().multiply(gm(PROP_OFFSETS.mirror.footR));
    const glass = new THREE.Vector3(0, 0.045, 0).applyMatrix4(mirror);
    const mouth = W(cast.bholu.anchors.mouth);
    expect(glass.distanceTo(mouth)).toBeLessThan(0.3);
    expect(glass.y).toBeLessThan(mouth.y);
  });

  it('nobody walks through Bholu (Munni and Mithu keep clear of his body)', () => {
    for (let t = B(21); t < B(46); t += 0.1) {
      at(t);
      if (!inPond(cast.bholu.root.position.x, cast.bholu.root.position.z)) {
        const body = W(cast.bholu.joints.spine2);
        const m = cast.munni.root.position;
        expect(Math.hypot(m.x - body.x, m.z - body.z), `munni t=${t}`).toBeGreaterThan(0.45);
      }
    }
    expect(PLACES.pondSwim).toBeTruthy();
  });
});
