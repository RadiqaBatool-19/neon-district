import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import '../acting/act1';
import '../acting/act2';
import { ACT3_CAMS, ACT3_TIMES, ACT3_TRACKS, CUP_T, LAND_TIMES } from '../acting/act3';
import { anchorWorld, poseAt, placementAcross, teethAt, type Track } from '../acting/tracks';
import { fountainTarget } from '../fx';
import { holderAt } from '../props';
import { SHOTS } from '../film';
import { BUBBLES } from '../lyrics';
import { B } from '../score';
import { PLACES, inPond } from '../world';
import { STATES, type Who } from '../acting/states';

const ofWho = (who: Who, a: number, b: number) => ACT3_TRACKS.filter((t) => t.who === who && t.t0 >= B(a) && t.t0 < B(b)).sort((x, y) => x.t0 - y.t0);
const trackAt = (who: Who, t: number): Track => {
  const list = ACT3_TRACKS.filter((tr) => tr.who === who && tr.t0 <= t).sort((x, y) => x.t0 - y.t0);
  return list[list.length - 1];
};

describe('act 3 (scenes 9–12): the plan', () => {
  it('clean by the end of 9', () => {
    const f = poseAt('bholu', B(54)).face;
    expect(f.teethClean).toBe(1);
    expect(f.backTeethClean).toBe(1);
  });

  it('lota water, not the pond', () => {
    expect(holderAt('lota', B(54))).toMatchObject({ who: 'munni' });
    expect(holderAt('cup', B(54) + 1)).toMatchObject({ who: 'bholu', anchor: 'hoofGripR' });
    const [x, y, z] = fountainTarget();
    expect([x, y, z]).toEqual([PLACES.spitSpot.x, PLACES.spitSpot.y, PLACES.spitSpot.z]);
    expect(inPond(x, z)).toBe(false);
  });

  it('fly callback', () => {
    const fly = ofWho('fly', 62, 66).map((t) => t.state);
    const through = fly.indexOf('fly_through');
    const land = fly.indexOf('land_wiggle');
    expect(through).toBeGreaterThanOrEqual(0);
    expect(land).toBeGreaterThan(through);
    // settled on the nose from a third of land_wiggle until it lifts off at 0.85
    const d = LAND_TIMES.t1 - LAND_TIMES.t0;
    for (let t = LAND_TIMES.t0 + 0.34 * d; t < LAND_TIMES.t0 + 0.84 * d; t += 0.05) {
      const root = poseAt('fly', t).root!.pos;
      const nose = anchorWorld('bholu', 'noseTip', t);
      expect(new THREE.Vector3(...root).distanceTo(nose), `t=${t}`).toBeLessThan(0.05);
    }
  }, 30000); // the first anchorWorld call builds the whole cast

  it('ducks return', () => {
    for (const who of ['duck0', 'duck1', 'duck2'] as const) {
      const s11 = ofWho(who, 57, 62);
      expect(s11.length).toBeGreaterThan(0);
      for (const tr of s11) expect(tr.state).toBe('return');
    }
  });
});

describe('act 3: timing and continuity', () => {
  it('teeth rise 0.7 → 1 across scene 9 and stay bright', () => {
    expect(teethAt(B(46)).front).toBeCloseTo(0.7, 9);
    let prev = 0;
    for (let t = B(46); t <= B(66); t += 0.5) {
      const k = teethAt(t);
      expect(k.front).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = k.front;
    }
    expect(teethAt(B(60))).toEqual({ front: 1, back: 1 });
  });

  it('cues: the gargle, the spit, the TING, the clean yawn, the buzz through it', () => {
    expect(trackAt('bholu', ACT3_TIMES.GARGLE + 0.5).state).toBe('gargling');
    const spit = trackAt('bholu', ACT3_TIMES.SPIT);
    expect(spit.state).toBe('spit_fountain');
    const k = (ACT3_TIMES.SPIT - spit.t0) / (spit.t1 - spit.t0);
    expect(k).toBeGreaterThanOrEqual(0.3);
    expect(k).toBeLessThanOrEqual(0.4);
    expect(trackAt('bholu', ACT3_TIMES.TING).state).toBe('sparkle_grin');
    expect(trackAt('bholu', ACT3_TIMES.YAWN + 0.5).state).toBe('yawning');
    expect(trackAt('fly', ACT3_TIMES.BUZZ_IN + 0.3).state).toBe('fly_through');
    expect(trackAt('frog', ACT3_TIMES.CROAK).state).toBe('return');
    const two = BUBBLES.find((b) => b.text.startsWith('Two minutes'))!;
    expect(trackAt('mithu', two.t0 + 0.5).state).toBe('talk');
    const turn = BUBBLES.find((b) => b.text.startsWith('Your turn'))!;
    expect(trackAt('munni', turn.t0 + 0.3).state).toBe('lean_to_camera');
    // the cup reaches his hoof in time for the sip
    expect(CUP_T).toBeLessThanOrEqual(B(54) + 1);
    expect(trackAt('bholu', CUP_T + 0.2).state).toBe('pick_up');
    expect(trackAt('bholu', CUP_T + 0.6).state).toBe('sip');
  });

  it('the fly stays on its pad until it recovers in 11b', () => {
    const pad = poseAt('fly', B(30)).root!.pos;
    const before = poseAt('fly', B(60, 2) - 0.01).root!.pos;
    expect(Math.hypot(pad[0] - before[0], pad[1] - before[1], pad[2] - before[2])).toBeLessThan(1e-6);
    expect(trackAt('fly', B(61)).state).toBe('wobble_recover');
  });

  it('placement is smooth across every boundary that is not a cut', () => {
    for (const tr of ACT3_TRACKS) {
      if (tr.cut) continue;
      const { maxSpeed, maxTurn } = placementAcross(tr.who, tr.t0);
      const fast = tr.who === 'fly' || tr.state === 'return' || tr.state === 'flinch';
      expect(maxSpeed, `${tr.who}.${tr.state} @ ${tr.t0}`).toBeLessThan(fast ? 8 : 2.5);
      expect(maxTurn, `${tr.who}.${tr.state} @ ${tr.t0}`).toBeLessThan(fast ? 16 : 10);
    }
  });

  it('cuts land on shot boundaries and snap (no crossfade)', () => {
    const cuts = ACT3_TRACKS.filter((t) => t.cut);
    expect(cuts.length).toBeGreaterThan(0);
    for (const tr of cuts) {
      expect(SHOTS.some((s) => Math.abs(s.t0 - tr.t0) < 1e-9), `${tr.who} @ ${tr.t0}`).toBe(true);
      const a = poseAt(tr.who, tr.t0).root!.pos;
      const own = STATES[tr.who][tr.state](0, tr.t1 - tr.t0, tr.p ?? {}).root!.pos;
      for (let i = 0; i < 3; i++) expect(a[i]).toBeCloseTo(own[i], 9);
    }
  });

  it('every shot of scenes 9–12 has its camera', () => {
    for (const s of SHOTS.filter((s) => s.scene >= 9)) expect(ACT3_CAMS[s.name], s.name).toBeTypeOf('function');
  });

  it('the cup hand-over: her grip is near his hoof when he takes it', () => {
    const hoof = anchorWorld('bholu', 'hoofGripR', CUP_T);
    const hand = anchorWorld('munni', 'handL', CUP_T);
    expect(hoof.distanceTo(hand)).toBeLessThan(0.35);
  }, 30000);
});
