import { describe, it, expect, beforeAll, vi } from 'vitest';
import * as THREE from 'three';
import { STATES, type Who } from '../acting/states';
import { registerTracks, poseAt, TRACKS, type Track } from '../acting/tracks';
import {
  attachProps,
  buildProps,
  HANDOFF,
  holderAt,
  propWorldAt,
  PROP_OFFSETS,
  registerHolds,
  PASTE_DOT_RADIUS,
  BRUSH_HEAD_LENGTH,
  type Hold,
  type PropId,
} from '../props';
import { buildBholu } from '../characters/bholu';
import { buildMunni } from '../characters/munni';
import { buildMithu } from '../characters/mithu';
import { buildDuck, buildFly, buildFrog } from '../characters/critters';
import type { Character, Pose } from '../characters/character';

// synthetic tracks: back to back, with a gap, and an overlap, for every character
const SYNTH: Track[] = [
  { who: 'bholu', state: 'sleeping', t0: 0, t1: 4 },
  { who: 'bholu', state: 'waking', t0: 4, t1: 7 },
  { who: 'bholu', state: 'walk', t0: 7, t1: 9, p: { x1: 0.5 } },
  { who: 'bholu', state: 'sit', t0: 9.5, t1: 12 }, // a gap before it: he holds the walk's last pose
  { who: 'bholu', state: 'brushing_front', t0: 12, t1: 20 },
  { who: 'bholu', state: 'brushing_side_L', t0: 19, t1: 25 }, // overlaps the previous track
  { who: 'bholu', state: 'laughing', t0: 25, t1: 26 },
  { who: 'bholu', state: 'disgust', t0: 26.1, t1: 26.2 }, // shorter than a crossfade
  { who: 'bholu', state: 'sparkle_grin', t0: 26.2, t1: 40 },
  { who: 'munni', state: 'walk', t0: 0, t1: 5, p: { z1: 1 } },
  { who: 'munni', state: 'give', t0: 5, t1: 12 },
  { who: 'munni', state: 'cheer', t0: 12, t1: 20 },
  { who: 'mithu', state: 'swoop', t0: 2, t1: 6, p: { x: -2, y: 2, x1: 0, y1: 1 } },
  { who: 'mithu', state: 'land', t0: 6, t1: 7, p: { y: 1 } },
  { who: 'mithu', state: 'talk', t0: 7, t1: 15, p: { y: 1 } },
  { who: 'fly', state: 'buzz', t0: 0, t1: 3 },
  { who: 'fly', state: 'dizzy_spin', t0: 3, t1: 5 },
  { who: 'fly', state: 'faint_drop', t0: 5, t1: 7 },
  { who: 'duck0', state: 'paddle', t0: 0, t1: 5 },
  { who: 'duck0', state: 'flee', t0: 5, t1: 9 },
  { who: 'frog', state: 'hold_nose_dive', t0: 3, t1: 6 },
];

const SYNTH_HOLDS: Hold[] = [
  { prop: 'brush', who: 'munni', anchor: 'handR', t: 0 },
  { prop: 'brush', who: 'bholu', anchor: 'hoofGripR', t: 10 },
  { prop: 'paste', who: 'munni', anchor: 'handL', t: 0 },
  { prop: 'paste', who: 'bholu', anchor: 'brush', t: 11 }, // lands on the brush: rides it from then on
];

registerTracks(SYNTH);
registerHolds(SYNTH_HOLDS);

const WHO: Who[] = ['bholu', 'munni', 'mithu', 'fly', 'duck0', 'duck1', 'duck2', 'frog'];

/** The largest difference between any joint angle (or root offset) of two poses. */
function poseDiff(a: Pose, b: Pose) {
  let d = 0;
  for (const n of new Set([...Object.keys(a.joints), ...Object.keys(b.joints)])) {
    const ja = a.joints[n] ?? [0, 0, 0];
    const jb = b.joints[n] ?? [0, 0, 0];
    for (let i = 0; i < 3; i++) d = Math.max(d, Math.abs(ja[i] - jb[i]));
  }
  const ra = a.root ?? { pos: [0, 0, 0], rotY: 0 };
  const rb = b.root ?? { pos: [0, 0, 0], rotY: 0 };
  for (let i = 0; i < 3; i++) d = Math.max(d, Math.abs(ra.pos[i] - rb.pos[i]));
  return Math.max(d, Math.abs(ra.rotY - rb.rotY));
}

describe('acting tracks', () => {
  it('poseAt deterministic', () => {
    for (const who of WHO) for (const t of [-3, 0, 1.234, 9.3, 12.1, 19.5, 26.15, 100]) expect(poseAt(who, t)).toEqual(poseAt(who, t));
  });

  it('poseAt is order-independent', async () => {
    const a100 = poseAt('bholu', 100);
    const a5 = poseAt('bholu', 5);
    expect(a100).toBeTruthy();
    vi.resetModules();
    const fresh = await import('../acting/tracks');
    fresh.registerTracks(SYNTH);
    expect(fresh.poseAt('bholu', 5)).toEqual(a5);
  });

  it('crossfade continuity', () => {
    for (const tr of TRACKS()) {
      const before = poseAt(tr.who, tr.t0 - 1e-4);
      const after = poseAt(tr.who, tr.t0 + 1e-4);
      expect(poseDiff(before, after), `${tr.who}.${tr.state} @${tr.t0}`).toBeLessThan(0.01);
    }
  });

  it('holds the last pose after all tracks and the first before them', () => {
    expect(poseAt('bholu', 50)).toEqual(poseAt('bholu', 80));
    expect(poseAt('mithu', 0)).toEqual(poseAt('mithu', 2));
    expect(poseAt('mithu', -5)).toEqual(STATES.mithu.swoop(0, 4, { x: -2, y: 2, x1: 0, y1: 1 }));
  });

  it('every state exists', () => {
    const spec: Record<Who, string[]> = {
      bholu: [
        'idle', 'sleeping', 'waking', 'stretching', 'yawning', 'proud_grin', 'sniff_confused', 'hide_behind_back', 'whistle_innocent', 'dive',
        'hiding_nose_only', 'sneeze_launch', 'brushing', 'brushing_front', 'brushing_side_L', 'brushing_side_R', 'brushing_tongue', 'disgust',
        'laughing', 'gargling', 'spit_fountain', 'sparkle_grin', 'lean_to_camera',
        // R3: beyond the spec list
        'walk', 'swim', 'sit', 'pick_up', 'sip',
      ],
      munni: ['walk', 'splash', 'shocked', 'point', 'giggle', 'brush_own_teeth', 'cheer', 'lean_to_camera'],
      mithu: ['fly', 'swoop', 'land', 'talk', 'point', 'hold_mirror', 'brush_with_datun', 'laugh', 'flap_cheer'],
      fly: ['buzz', 'dizzy_spin', 'faint_drop', 'wobble_recover', 'fly_through', 'land_wiggle'],
      duck0: ['paddle', 'flee', 'return'],
      duck1: ['paddle', 'flee', 'return'],
      duck2: ['paddle', 'flee', 'return'],
      frog: ['paddle', 'hold_nose_dive', 'return'],
    };
    for (const who of WHO) for (const s of spec[who]) expect(STATES[who], `${who}.${s}`).toHaveProperty(s);
  });

  it('every state is a pure, finite pose function', () => {
    for (const who of WHO) {
      for (const [name, fn] of Object.entries(STATES[who])) {
        for (const local of [0, 0.37, 1.5, 4]) {
          const p = fn(local, 4, {});
          expect(fn(local, 4, {}), `${who}.${name}`).toEqual(p);
          for (const v of Object.values(p.joints)) for (const x of v) expect(Number.isFinite(x), `${who}.${name}`).toBe(true);
        }
      }
    }
  });
});

describe('props', () => {
  let cast: Record<Who, Character>;
  let props: Record<PropId, THREE.Object3D>;
  const pose = (t: number) => {
    for (const who of WHO) cast[who].apply(poseAt(who, t));
    for (const who of WHO) cast[who].root.updateMatrixWorld(true);
  };
  const brushAt = (t: number) => {
    pose(t);
    attachProps(props, cast, t);
    return props.brush.matrixWorld.clone();
  };

  beforeAll(() => {
    cast = {
      bholu: buildBholu(),
      munni: buildMunni(),
      mithu: buildMithu(),
      fly: buildFly(),
      duck0: buildDuck(0),
      duck1: buildDuck(1),
      duck2: buildDuck(2),
      frog: buildFrog(),
    };
    // spread out like a scene
    cast.munni.root.position.set(-1, 0, 0.4);
    cast.mithu.root.position.set(1, 0, 0.3);
    props = buildProps();
    const scene = new THREE.Scene();
    for (const c of Object.values(cast)) scene.add(c.root);
    for (const o of Object.values(props)) scene.add(o);
  }, 60000);

  it('exports the sizes later tasks use', () => {
    expect(HANDOFF).toBe(0.25);
    expect(PASTE_DOT_RADIUS).toBeGreaterThan(0.004);
    expect(PASTE_DOT_RADIUS).toBeLessThan(0.02); // pea-sized
    expect(BRUSH_HEAD_LENGTH).toBeGreaterThan(PASTE_DOT_RADIUS * 2);
  });

  it('builds every prop', () => {
    for (const id of ['brush', 'miniBrush', 'paste', 'datun', 'mirror', 'lota', 'cup', 'feather'] as PropId[]) {
      expect(props[id]).toBeInstanceOf(THREE.Object3D);
      expect(Object.keys(PROP_OFFSETS[id]).length).toBeGreaterThan(0);
    }
  });

  it('holderAt', () => {
    expect(holderAt('brush', -1)).toBeNull();
    expect(holderAt('brush', 9.9)!.who).toBe('munni');
    expect(holderAt('brush', 10)!.who).toBe('bholu');
  });

  it('the paste rides the brush: same holder, and the brush-head offset on its anchor', () => {
    expect(holderAt('paste', 5)!.anchor).toBe('handL');
    for (const t of [11, 12, 30]) expect(holderAt('paste', t)).toEqual(holderAt('brush', t));
    expect(PROP_OFFSETS.paste.hoofGripR).toBeDefined();
    // outside a handoff the dot sits on the bristles: brush matrix × the head offset = anchor × paste offset
    pose(30);
    const a = cast.bholu.anchors.hoofGripR.matrixWorld;
    const o = PROP_OFFSETS.paste.hoofGripR;
    const want = a.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...o.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...o.rot)), new THREE.Vector3(1, 1, 1)));
    const got = propWorldAt('paste', 30, cast);
    for (let i = 0; i < 16; i++) expect(got.elements[i]).toBeCloseTo(want.elements[i], 9);
  });

  it('attachProps is order-independent', () => {
    const a = brushAt(10.1);
    brushAt(10);
    brushAt(30);
    const b = brushAt(10.1);
    brushAt(50);
    brushAt(8);
    const c = brushAt(10.1);
    for (let i = 0; i < 16; i++) {
      expect(Math.abs(b.elements[i] - a.elements[i])).toBeLessThan(1e-9);
      expect(Math.abs(c.elements[i] - a.elements[i])).toBeLessThan(1e-9);
    }
  });

  it('handoff has no jump', () => {
    const p0 = new THREE.Vector3().setFromMatrixPosition(brushAt(10 - 1e-4));
    const p1 = new THREE.Vector3().setFromMatrixPosition(brushAt(10 + 1e-4));
    expect(p0.distanceTo(p1)).toBeLessThan(1e-3);
    // and it really travels from Munni's hand to Bholu's hoof
    const end = new THREE.Vector3().setFromMatrixPosition(brushAt(10 + HANDOFF + 0.01));
    expect(p0.distanceTo(end)).toBeGreaterThan(0.1);
  });

  it('a held prop is visible, a prop with no holder yet is hidden', () => {
    pose(5);
    attachProps(props, cast, 5);
    expect(props.brush.visible).toBe(true);
    expect(props.feather.visible).toBe(false);
  });
});
