import { describe, it, expect } from 'vitest';
import { ACT1_CAMS, ACT1_TRACKS, ACT1_HOLDS, YAWN_OFFSET } from '../acting/act1';
import { TRACKS, poseAt, placementAcross, teethAt, type Track } from '../acting/tracks';
import { REPLAYS, fxTimeFor, poseTimeFor } from '../acting/timemap';
import { HANDOFF, holderAt, propVisibleAt, propWorldAt } from '../props';
import { buildMunni } from '../characters/munni';
import { STATES } from '../acting/states';
import { BUBBLES } from '../lyrics';
import { B, SCENES, SFX } from '../score';
import { view, SHOTS, type CamAnchors } from '../film';
import { lotusDroop, PLACES } from '../world';
import * as THREE from 'three';

const fly = () => ACT1_TRACKS.filter((t) => t.who === 'fly');
const covering = (who: Track['who'], a: number, b: number) => {
  // the active track over [a, b]: the last to start at or before a, with none starting inside (a, b]
  const list = TRACKS().filter((t) => t.who === who);
  const at = list.filter((t) => t.t0 <= a).sort((x, y) => x.t0 - y.t0).pop();
  const inside = list.filter((t) => t.t0 > a && t.t0 <= b);
  return { at, inside };
};
const rootOf = (who: Track['who'], t: number) => poseAt(who, t).root!.pos;

describe('act 1: one performance, replayed', () => {
  it('is registered on import', () => {
    for (const tr of ACT1_TRACKS) expect(TRACKS()).toContain(TRACKS().find((x) => x.who === tr.who && x.t0 === tr.t0 && x.state === tr.state));
    expect(REPLAYS).toContainEqual({ performers: ['bholu', 'munni', 'fly'], fx: ['stinkCloud', 'faintStars'], t0: B(16), t1: B(19), offset: YAWN_OFFSET });
    expect(YAWN_OFFSET).toBe(B(16));
  });

  it('one fly faint', () => {
    const faints = fly().filter((t) => t.state === 'faint_drop');
    expect(faints.length).toBe(1);
    expect(faints[0].t0).toBeGreaterThanOrEqual(B(1));
    expect(faints[0].t1).toBeLessThanOrEqual(B(2));
    // it lands on the bonk (faint_drop lands at 0.6 of its length)
    const f = faints[0];
    expect(f.t0 + 0.6 * (f.t1 - f.t0)).toBeCloseTo(SFX.bonk[0].t, 6);
    // and on the fly's lily pad
    expect(Math.hypot(f.p!.x1 - PLACES.lilyFly.x, f.p!.z1 - PLACES.lilyFly.z)).toBeLessThan(0.05);
  });

  it('scene 4 replays it', () => {
    expect(poseTimeFor('fly', B(17))).toBe(B(1));
    expect(poseTimeFor('bholu', B(17))).toBe(B(1));
    expect(poseTimeFor('munni', B(17))).toBe(B(1));
    expect(poseTimeFor('duck0', B(17))).toBe(B(17));
    expect(fxTimeFor('shockwave', B(17))).toBe(B(17));
    expect(fxTimeFor('stinkCloud', B(17))).toBe(B(1));
    expect(poseTimeFor('bholu', B(19.5))).toBe(B(19.5));
    expect(fly().filter((t) => t.t0 >= B(16) && t.t0 <= B(21))).toEqual([]);
  });

  it('fly stays fainted after the replay', () => {
    const f = fly().find((t) => t.state === 'faint_drop')!;
    const end = rootOf('fly', f.t1);
    const at20 = poseAt('fly', poseTimeFor('fly', B(20))).root!.pos;
    for (let i = 0; i < 3; i++) expect(at20[i]).toBeCloseTo(end[i], 6);
    expect(end[0]).toBeCloseTo(f.p!.x1, 6);
    expect(end[2]).toBeCloseTo(f.p!.z1, 6);
  });

  it('replayed bubble lines up', () => {
    const when = BUBBLES.filter((b) => b.text === 'Bholu! When did you last brush?!');
    expect(when.length).toBe(2);
    expect(when[1].t0).toBe(when[0].t0 + YAWN_OFFSET);
    expect(when[0].t0).toBeGreaterThanOrEqual(SCENES[0].t0);
    expect(when[0].t0).toBeLessThan(SCENES[0].t1);
  });

  it('the hand-over from the replay at B(19) is seamless (Bholu, Munni, the fly)', () => {
    for (const who of ['bholu', 'munni', 'fly'] as const) {
      const before = poseAt(who, poseTimeFor(who, B(19) - 1e-4)).root!;
      const after = poseAt(who, poseTimeFor(who, B(19))).root!;
      expect(Math.hypot(after.pos[0] - before.pos[0], after.pos[1] - before.pos[1], after.pos[2] - before.pos[2])).toBeLessThan(0.01);
      expect(Math.abs(after.rotY - before.rotY)).toBeLessThan(0.05);
      const fb = poseAt(who, poseTimeFor(who, B(19) - 1e-4)).face;
      const fa = poseAt(who, poseTimeFor(who, B(19))).face;
      expect(Math.abs((fa.mouthOpen ?? 0) - (fb.mouthOpen ?? 0))).toBeLessThan(0.02);
    }
  });

  it('scene 3c shows the same yawn starting on "oh no, oh no!" (bar 15) that 4a replays', () => {
    // just before the cut, Bholu's mouth is opening and matches scene 1's first frame
    const end3 = poseAt('bholu', B(16) - 1e-3);
    const start1 = poseAt('bholu', -1e-3);
    expect(end3.face.mouthOpen!).toBeCloseTo(start1.face.mouthOpen!, 6);
    expect(end3.face.mouthOpen!).toBeGreaterThan(0.15);
    expect(covering('bholu', B(15) - 0.01, B(15) - 0.01).at!.state).toBe('stretching');
    expect(covering('bholu', B(15), B(16) - 1e-3)).toMatchObject({ at: { state: 'yawning' }, inside: [] });
    for (let i = 0; i < 3; i++) expect(end3.root!.pos[i]).toBeCloseTo(start1.root!.pos[i], 6);
  });
});

describe('act 1: the beats', () => {
  it('proud grin in the free bar', () => {
    const { at, inside } = covering('bholu', B(11), B(12) - 1e-9);
    expect(at!.state).toBe('proud_grin');
    expect(at!.t1).toBeGreaterThanOrEqual(B(12));
    expect(inside).toEqual([]);
  });

  it('ducks and frog only react', () => {
    const ok = [SCENES[1], SCENES[3], SCENES[10]];
    for (const tr of ACT1_TRACKS.filter((t) => t.who.startsWith('duck') || t.who === 'frog')) {
      expect(ok.some((s) => tr.t0 >= s.t0 && tr.t1 <= s.t1)).toBe(true);
    }
    // the ducks flee on the scene-4 quacks, the frog dives on the croak
    const quacks = SFX.quack.filter((e) => e.t >= B(16) && e.t < B(21)).map((e) => e.t);
    const flees = ACT1_TRACKS.filter((t) => t.state === 'flee').map((t) => t.t0);
    expect(flees).toEqual(quacks);
    const dive = ACT1_TRACKS.find((t) => t.who === 'frog' && t.state === 'hold_nose_dive')!;
    const croak = SFX.croak.find((e) => e.t >= B(16))!.t;
    expect(dive.t0 + 0.4 * (dive.t1 - dive.t0)).toBeCloseTo(croak, 6);
  });

  it('every track carries its own placement and ry stays within π of its neighbour', () => {
    for (const tr of ACT1_TRACKS) for (const k of ['x', 'y', 'z', 'ry']) expect(Number.isFinite(tr.p?.[k])).toBe(true);
    const whos = [...new Set(ACT1_TRACKS.map((t) => t.who))];
    for (const who of whos) {
      const list = ACT1_TRACKS.filter((t) => t.who === who).sort((a, b) => a.t0 - b.t0);
      for (let i = 1; i < list.length; i++) expect(Math.abs(list[i].p!.ry - list[i - 1].p!.ry)).toBeLessThan(Math.PI);
    }
  });

  it('placement is smooth across every boundary the camera sees (no slides to the origin)', () => {
    const hidden = (t: number) => (t > B(3) && t < B(3) + 2.5) || (t > B(2, 3.6) && t < B(7) - 0.3); // off stage/rewound
    for (const tr of ACT1_TRACKS) {
      if (tr.t0 < 0 || hidden(tr.t0)) continue;
      if (tr.who === 'fly') {
        // the fly zips and drops (a fall is fast by nature): check only that its root does not jump at the seam
        const a = rootOf('fly', tr.t0 - 1e-3);
        const b = rootOf('fly', tr.t0 + 1e-3);
        expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), `fly.${tr.state} @ ${tr.t0}`).toBeLessThan(0.03);
        continue;
      }
      const { maxSpeed, maxTurn } = placementAcross(tr.who, tr.t0);
      expect(maxSpeed, `${tr.who}.${tr.state} @ ${tr.t0}`).toBeLessThan(2.5);
      // a duck spins round in a panic to flee (a quick turn is the acting); everyone else turns at a walk
      expect(maxTurn, `${tr.who}.${tr.state} @ ${tr.t0}`).toBeLessThan(tr.state === 'flee' ? 16 : 10);
    }
  });

  it('the splashes, snores and stretch are on their cues', () => {
    const splashes = ACT1_TRACKS.filter((t) => t.who === 'munni' && t.state === 'splash');
    const cues = SFX.splash.filter((e) => e.t >= B(7) && e.t < B(11)).map((e) => e.t);
    expect(splashes.map((s) => s.t0 + (s.p!.hit ?? 0.5) * (s.t1 - s.t0))).toEqual(cues.map((c) => expect.closeTo(c, 6)));
    // asleep: breathed in (s = 1) as each snore sounds, breathing out while the bubble grows
    const sleep = ACT1_TRACKS.find((t) => t.state === 'sleeping')!;
    for (const e of SFX.snore) {
      const ph = ((e.t - sleep.t0) / sleep.p!.period) % 1;
      expect(Math.min(Math.abs(ph - 0.5), 1 - Math.abs(ph - 0.5))).toBeLessThan(1e-6);
    }
    expect(covering('bholu', B(13, 2), B(14, 2)).at!.state).toBe('stretching');
  });

  it('teeth stay dirty all through Act 1', () => {
    for (let t = 0; t < B(21); t += 0.5) expect(teethAt(t)).toEqual({ front: 0, back: 0 });
  });

  it('Munni carries the lota down and sets it on the bank; it sits there in the cold open', () => {
    expect(ACT1_HOLDS.every((h) => h.prop === 'lota')).toBe(true);
    expect(propVisibleAt('lota', B(1))).toBe(true);
    expect(holderAt('lota', B(1))!.who).toBe('world');
    expect(propVisibleAt('lota', B(4))).toBe(false);
    expect(holderAt('lota', B(7))!.who).toBe('munni');
    expect(holderAt('lota', B(9))!.who).toBe('munni');
    expect(holderAt('lota', B(12))!.who).toBe('world');
    expect(holderAt('lota', B(18))!.anchor).toBe(holderAt('lota', B(1))!.anchor);
  });

  it('the lota does not jump when she sets it down (hand to bank, at the bottom of her crouch)', () => {
    const m = buildMunni();
    const t0 = holderAt('lota', B(12))!.t;
    expect(t0).toBeGreaterThan(B(10));
    expect(t0).toBeLessThan(B(11));
    expect(ACT1_TRACKS.find((tr) => tr.who === 'munni' && tr.state === 'set_down' && Math.abs(tr.t0 + (tr.t1 - tr.t0) / 2 - t0) < 1e-9)).toBeTruthy();
    const at = (t: number) => {
      m.apply(poseAt('munni', t));
      m.root.updateMatrixWorld(true);
      return new THREE.Vector3().setFromMatrixPosition(propWorldAt('lota', t, { munni: m }));
    };
    let prev = at(t0 - 0.2);
    let maxStep = 0;
    for (let t = t0 - 0.2 + 1 / 60; t <= t0 + HANDOFF + 0.2; t += 1 / 60) {
      const p = at(t);
      maxStep = Math.max(maxStep, p.distanceTo(prev));
      prev = p;
    }
    expect(maxStep).toBeLessThan(0.05);
    // and it ends on the ground
    expect(at(t0 + 1).y).toBeCloseTo(at(t0 + 2).y, 6);
    m.dispose();
  }, 30000);

  it("1c's double-take puts her hands on her cheeks", () => {
    const m = buildMunni();
    const tr = ACT1_TRACKS.find((x) => x.who === 'munni' && x.state === 'shocked' && x.t0 === B(2))!;
    expect(tr.p!.cheeks).toBe(1);
    m.apply(poseAt('munni', B(2) + 1.5));
    m.root.updateMatrixWorld(true);
    const mouth = m.anchors.mouth.getWorldPosition(new THREE.Vector3());
    for (const h of [m.anchors.handL, m.anchors.handR]) {
      const p = h.getWorldPosition(new THREE.Vector3());
      expect(p.distanceTo(mouth)).toBeLessThan(0.12);
      expect(Math.abs(p.y - mouth.y)).toBeLessThan(0.07);
    }
    // without the param, shocked is the old pose
    expect(STATES.munni.shocked(1, 2.5, {})).toEqual(STATES.munni.shocked(1, 2.5, { cheeks: 0 }));
    m.dispose();
  }, 30000);

  it('the lotus wilts as the shockwave reaches it and is upright before scene 4', () => {
    expect(lotusDroop(B(16), 0, -8)).toBe(0);
    expect(lotusDroop(B(19), 0, -8)).toBe(1);
    const near = lotusDroop(B(17) + 0.5, 0.5, -3.5);
    const far = lotusDroop(B(17) + 0.5, 0, -12);
    expect(near).toBeGreaterThan(far);
  });
});

describe('act 1: cameras', () => {
  const A: CamAnchors = {
    bholu: new THREE.Vector3(0.6, 0, -2.3),
    bholuHead: new THREE.Vector3(0.45, 1.3, -1.8),
    bholuMouth: new THREE.Vector3(0.3, 1.0, -1.3),
    munni: new THREE.Vector3(-0.8, 0, -1.95),
    munniHead: new THREE.Vector3(-0.8, 1.2, -1.95),
    mithu: new THREE.Vector3(2, 0, -1.6),
    mithuHead: new THREE.Vector3(2, 0.4, -1.6),
    fly: new THREE.Vector3(0.5, 1.1, -1.2),
  };
  it('every shot 1a–4b has a real camera, pure in its inputs', () => {
    for (const s of SHOTS.filter((x) => x.scene <= 4)) {
      const t = (s.t0 + s.t1) / 2;
      expect(ACT1_CAMS, s.name).toHaveProperty(s.name);
      const lin = (t - s.t0) / (s.t1 - s.t0);
      const own = ACT1_CAMS[s.name](lin * lin * (3 - 2 * lin), lin, A);
      const a = view(t, A);
      // the registered camera is the one view() uses (not the placeholder)
      expect(a.pos.toArray()).toEqual(own.pos.toArray());
      expect(a.target.toArray()).toEqual(own.target.toArray());
      const b = view(t, A);
      expect(SHOTS[a.shot].name).toBe(s.name);
      expect(a.pos.toArray()).toEqual(b.pos.toArray());
      expect(a.pos.distanceTo(a.target)).toBeGreaterThan(0.3);
      for (const v of [a.pos, a.target, a.focus]) expect(v.toArray().every(Number.isFinite)).toBe(true);
    }
  });
});
