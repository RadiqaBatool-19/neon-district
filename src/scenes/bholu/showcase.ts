// SHOWCASE: the character quality gate (spec §10.1), a dev-only `/bholu?showcase`. The cast on a patch of the
// pond bank under the film's own morning light and lens, cycling through stations in 4-second slots with a
// turntable camera. Everything here is a pure function of the showcase time `t`.
//
// This module holds showcase-only pieces that the film proper replaces later: a stand-in toothbrush (the
// real one comes with props.ts). Bholu's walk is the film's own `walk` state (acting/states.ts).
import * as THREE from 'three';
import { clamp, sm } from '../chaiwala/util';
import { PAL, clay } from './look';
import { SIT_POSE } from './characters/bholu';
import { STATES } from './acting/states';
import { blendPose, type FaceControls, type Pose, type Vec3 } from './characters/character';
import { cap, ell, geoOf, lump, meshOf, mottled, sculpt, smin } from './characters/sculpt';

export type Who = 'bholu' | 'munni' | 'mithu';

/** One 4-second slot of the showcase. `station` is 1-based (the brief's numbering). */
export interface Slot {
  station: number;
  name: string;
}

export const SLOT_DUR = 4;

export const STATION_NAMES = ['views', 'bholu-expressions', 'bholu-eyes', 'bholu-walk-sit', 'bholu-brush', 'bholu-teeth', 'munni-mithu'];

export const SLOTS: readonly Slot[] = [
  { station: 1, name: 'bholu-turntable' },
  { station: 1, name: 'munni-turntable' },
  { station: 1, name: 'mithu-turntable' },
  { station: 1, name: 'lineup' },
  { station: 2, name: 'sleepy-proud' },
  { station: 2, name: 'sniff-disgust' },
  { station: 2, name: 'laugh-sparkle' },
  { station: 2, name: 'squash' },
  { station: 3, name: 'eyes-look' },
  { station: 3, name: 'eyes-blink-droop' },
  { station: 4, name: 'walk' },
  { station: 4, name: 'walk-to-sit' },
  { station: 5, name: 'brush-hold' },
  { station: 5, name: 'brush-grip' },
  { station: 5, name: 'brush-hide' },
  { station: 6, name: 'teeth-front' },
  { station: 6, name: 'teeth-back' },
  { station: 7, name: 'munni-happy-shocked' },
  { station: 7, name: 'munni-giggle-disgust' },
  { station: 7, name: 'munni-worried-cheer' },
  { station: 7, name: 'mithu-mirror' },
];

export const SHOWCASE_DUR = SLOTS.length * SLOT_DUR;

/** The start time of each station (1-based index → seconds). */
export const STATION_START: Record<number, number> = (() => {
  const out: Record<number, number> = {};
  SLOTS.forEach((s, i) => {
    if (out[s.station] === undefined) out[s.station] = i * SLOT_DUR;
  });
  return out;
})();

/** A camera aimed at a fixed point or at a character's anchor (resolved after posing, so still pure in t). */
export interface ShowcaseCam {
  target: Vec3 | { who: Who; anchor: string; offset?: Vec3 };
  /** Orbit angle round the target: 0 in front (+Z), +π/2 from the character's right side (−X). */
  az: number;
  el: number;
  dist: number;
  fov: number;
  /** Half-size of the sun's shadow box. */
  shadow: number;
  /** DOF: world focus range and bokeh scale. */
  range: number;
  bokeh: number;
}

export interface ShowcaseFrame {
  slot: number;
  station: number;
  name: string;
  poses: Partial<Record<Who, Pose>>;
  /** Mithu's perch: the clay rock's ground position, or null when it is hidden. */
  rock: Vec3 | null;
  /** The stand-in toothbrush: in Bholu's right hoof grip, or hidden. */
  brush: boolean;
  cam: ShowcaseCam;
}

// ============================================================================================ helpers

const P = (joints: Record<string, Vec3>, face: Partial<FaceControls>, root?: Pose['root']): Pose => (root ? { root, joints, face } : { joints, face });
const NEUTRAL: Pose = { joints: {}, face: {} };

/** Add a root offset to a pose (placement in the lineup). */
function placed(p: Pose, pos: Vec3, rotY = 0): Pose {
  const r = p.root ?? { pos: [0, 0, 0] as Vec3, rotY: 0 };
  return { ...p, root: { pos: [r.pos[0] + pos[0], r.pos[1] + pos[1], r.pos[2] + pos[2]], rotY: r.rotY + rotY } };
}

/** Keyed poses: hold each key from its time, easing in from the previous over `ease` seconds. */
function keyed(keys: readonly [number, Pose][], t: number, ease = 0.35): Pose {
  let i = 0;
  while (i + 1 < keys.length && t >= keys[i + 1][0]) i++;
  if (t < keys[0][0]) return keys[0][1];
  if (i === 0) return keys[0][1];
  const k = sm(keys[i][0], keys[i][0] + ease, t);
  return blendPose(keys[i - 1][1], keys[i][1], k);
}

/** Turntable: front, then three-quarter, then side, each held long enough to read. */
const turntable = (u: number) => (Math.PI / 4) * (sm(0.9, 1.4, u) + sm(2.3, 2.8, u));

// ============================================================================================ Bholu's acting (showcase)

/** A little idle breath so stills never look frozen. */
const breath = (t: number): Record<string, Vec3> => ({ spine2: [0.015 * Math.sin(t * 2.1), 0, 0], head: [0.02 * Math.sin(t * 2.1 + 0.6), 0, 0] });

export const BHOLU_EXPR: Record<string, Pose> = {
  sleepy: P(
    { head: [0.12, 0, 0.1], neck: [0.06, 0, 0], earL: [0, 0, -0.15], earR: [0, 0, 0.15] },
    { eyeOpenL: 0.3, eyeOpenR: 0.36, browL: 0.35, browR: 0.35, browUp: -0.45, mouth: { smile: 0.25 }, lookY: -0.2 },
  ),
  proud_grin: P(
    { head: [-0.16, 0, -0.06], neck: [-0.06, 0, 0] },
    { eyeOpenL: 0.7, eyeOpenR: 0.7, browL: -0.15, browR: -0.15, browUp: 0.55, mouth: { grin: 1 }, mouthOpen: 0.22, teethClean: 0, backTeethClean: 0, blush: 0.35, squash: -0.15 },
  ),
  sniff_confused: P(
    { head: [0.16, 0.12, 0.2], neck: [0.05, 0, 0], earR: [0, 0, 0.25] },
    { eyeOpenL: 0.95, eyeOpenR: 0.65, browL: 0.85, browR: -0.55, browUp: 0.2, lookX: -0.25, lookY: -0.75, mouth: { o: 0.45, ew: 0.25 }, mouthOpen: 0.05, cheekPuff: 0.35 },
  ),
  disgust: P(
    { head: [-0.12, -0.14, -0.08], neck: [-0.1, 0, 0] },
    { eyeOpenL: 0.45, eyeOpenR: 0.6, browL: -0.85, browR: -0.75, browUp: -0.4, mouth: { ew: 1 }, mouthOpen: 0.3, teethClean: 0, backTeethClean: 0, squash: 0.3 },
  ),
  laughing: P(
    { head: [-0.25, 0, 0.12], neck: [-0.12, 0, 0], earL: [0, 0, 0.2], earR: [0, 0, -0.2] },
    { eyeOpenL: 0.08, eyeOpenR: 0.08, browL: 0.4, browR: 0.4, browUp: 0.75, mouth: { grin: 0.6, yawn: 0.4 }, mouthOpen: 0.75, blush: 0.75, squash: -0.25 },
  ),
  sparkle_grin: P(
    { head: [-0.08, 0, -0.08] },
    { eyeOpenL: 1.15, eyeOpenR: 1.15, browL: 0.2, browR: 0.2, browUp: 0.6, mouth: { grin: 1 }, mouthOpen: 0.25, teethClean: 1, backTeethClean: 1, blush: 0.45, squash: -0.2 },
  ),
};

/** Bholu's real walk state (acting/states.ts), in place. */
const walkPose = (t: number): Pose => STATES.bholu.walk(t, 1e9, {});

/** Sitting, the toothbrush up in the right hoof (his right is −X). */
const SIT_HOLD: Pose = (() => {
  const j = { ...SIT_POSE.joints };
  j.legFR_upper = [0.55, 0, 0.18];
  j.legFR_lower = [-1.6, 0, 0];
  j.legFR_fetlock = [-0.55, 0, 0];
  j.legFR_hoof = [-0.75, 0, 0]; // toes curled right over the handle
  j.head = [0.6, -0.12, 0.06];
  return { root: SIT_POSE.root, joints: j, face: { mouth: { smile: 0.6 }, eyeOpenL: 0.95, eyeOpenR: 0.95, lookX: -0.45, lookY: -0.2, browUp: 0.3 } };
})();

/** Hiding the brush behind his back, whistling innocently. */
const SIT_HIDE: Pose = (() => {
  const j = { ...SIT_POSE.joints };
  j.legFR_upper = [1.25, -1, -1]; // out to his side and back, behind the haunch
  j.legFR_lower = [0.75, 0, 0];
  j.legFR_fetlock = [-0.3, 0, 0];
  j.legFR_hoof = [-0.2, 0, 0];
  j.legFL_upper = [0.1, 0, -0.2];
  j.legFL_lower = [-0.8, 0, 0];
  j.head = [0.45, 0.15, -0.1];
  return { root: SIT_POSE.root, joints: j, face: { mouth: { whistle: 1 }, eyeOpenL: 0.7, eyeOpenR: 0.7, lookX: 0.6, lookY: 0.55, browL: 0.35, browR: 0.35, browUp: 0.55 } };
})();

function withBreath(p: Pose, t: number): Pose {
  const b = breath(t);
  const joints = { ...p.joints };
  for (const [n, v] of Object.entries(b)) {
    const o = joints[n] ?? [0, 0, 0];
    joints[n] = [o[0] + v[0], o[1] + v[1], o[2] + v[2]];
  }
  return { ...p, joints };
}

// ============================================================================================ Munni and Mithu (showcase)

export const MUNNI_EXPR: Record<string, Pose> = {
  happy: P({ head: [0, 0, 0.08], armL_upper: [0, 0, 0.12], armR_upper: [0, 0, -0.12] }, { mouth: { smile: 1 }, eyeOpenL: 0.95, eyeOpenR: 0.95, browUp: 0.3, blush: 0.4 }),
  shocked: P(
    { head: [-0.12, 0, 0], spine: [-0.08, 0, 0], armL_upper: [-0.4, 0, 0.5], armR_upper: [-0.4, 0, -0.5], armL_lower: [-0.9, 0, 0], armR_lower: [-0.9, 0, 0] },
    { mouth: { o: 1 }, mouthOpen: 0.55, eyeOpenL: 1.25, eyeOpenR: 1.25, browL: 0.6, browR: 0.6, browUp: 1, squash: -0.35 },
  ),
  giggle: P(
    { head: [0.12, 0.15, 0.2], spine: [0.1, 0, 0.06], armR_upper: [-0.9, 0, -0.25], armR_lower: [-1.9, 0, 0] },
    { mouth: { grin: 0.85 }, mouthOpen: 0.2, eyeOpenL: 0.12, eyeOpenR: 0.12, browL: 0.35, browR: 0.35, browUp: 0.5, blush: 0.9, squash: 0.2 },
  ),
  disgust: P(
    { head: [-0.08, -0.25, -0.1], spine: [-0.06, 0.1, 0], armL_upper: [-1.0, 0, 0.15], armL_lower: [-2.0, 0, 0] },
    { mouth: { ew: 1 }, mouthOpen: 0.15, eyeOpenL: 0.5, eyeOpenR: 0.6, browL: -0.8, browR: -0.8, browUp: -0.3, lookX: 0.5, squash: 0.2 },
  ),
  worried: P(
    { head: [0.14, 0, -0.12], armL_upper: [-0.35, 0, 0.1], armR_upper: [-0.35, 0, -0.1], armL_lower: [-1.3, 0, 0], armR_lower: [-1.3, 0, 0] },
    { mouth: { ew: 0.4 }, eyeOpenL: 1.05, eyeOpenR: 1.05, browL: 1, browR: 1, browUp: 0.4, lookY: -0.2 },
  ),
  cheer: P(
    { head: [-0.15, 0, 0], spine: [-0.1, 0, 0], armL_upper: [0, 0, 2.6], armR_upper: [0, 0, -2.6], armL_lower: [0, 0, 0.3], armR_lower: [0, 0, -0.3] },
    { mouth: { grin: 1 }, mouthOpen: 0.6, eyeOpenL: 1.1, eyeOpenR: 1.1, browUp: 0.8, blush: 0.5, squash: -0.3 },
  ),
};

const MITHU_IDLE: Pose = P({ head: [0, 0.2, 0] }, { mouth: { smile: 0.3 }, browUp: 0.2 });

// ============================================================================================ the clips

const BHOLU_FACE_CAM = (az: number, extra: Partial<ShowcaseCam> = {}): ShowcaseCam => ({
  target: { who: 'bholu', anchor: 'noseTip', offset: [0, 0.06, -0.12] },
  az,
  el: 0.12,
  dist: 2.0,
  fov: 30,
  shadow: 1.6,
  range: 0.6,
  bokeh: 1.4,
  ...extra,
});

function frameOf(i: number, u: number, t: number): Omit<ShowcaseFrame, 'slot' | 'station' | 'name'> {
  const name = SLOTS[i].name;
  const none = { rock: null, brush: false };
  const wob = 0.12 * Math.sin(u * 0.6); // a slow drift of the camera on held stations
  switch (name) {
    case 'bholu-turntable':
      return { ...none, poses: { bholu: withBreath(P({}, { mouth: { smile: 0.4 }, browUp: 0.15 }), t) }, cam: { target: [0, 0.68, 0.05], az: turntable(u), el: 0.16, dist: 4.1, fov: 32, shadow: 2.2, range: 1.6, bokeh: 1.6 } };
    case 'munni-turntable':
      return { ...none, poses: { munni: P({ head: [0.02 * Math.sin(t * 2), 0, 0] }, { mouth: { smile: 0.7 }, browUp: 0.2 }) }, cam: { target: [0, 0.6, 0], az: turntable(u), el: 0.12, dist: 3.3, fov: 32, shadow: 2, range: 1.4, bokeh: 1.6 } };
    case 'mithu-turntable':
      return { poses: { mithu: placed(MITHU_IDLE, [0, 0.24, 0]) }, rock: [0, 0, 0], brush: false, cam: { target: [0, 0.42, 0], az: turntable(u), el: 0.1, dist: 1.05, fov: 30, shadow: 1, range: 0.5, bokeh: 1.4 } };
    case 'lineup':
      return {
        poses: {
          bholu: withBreath(P({ head: [0, -0.12, 0] }, { mouth: { grin: 0.6 }, mouthOpen: 0.1, browUp: 0.3, teethClean: 0.4, backTeethClean: 0.4 }), t),
          munni: placed(P({ head: [0, 0.15, 0.06], armR_upper: [-0.2, 0, -0.3] }, { mouth: { smile: 1 }, browUp: 0.4, blush: 0.3 }), [-1.15, 0, 0.25], 0.3),
          mithu: placed(P({ head: [0, -0.3, 0] }, { mouth: { smile: 0.4 }, browUp: 0.3 }), [1.05, 0.24, 0.35], -0.4),
        },
        rock: [1.05, 0, 0.35],
        brush: false,
        cam: { target: [0, 0.62, 0.15], az: -0.15 + 0.3 * sm(0, 4, u), el: 0.1, dist: 4.9, fov: 32, shadow: 3.2, range: 2.4, bokeh: 1.4 },
      };
    case 'sleepy-proud':
      return { ...none, poses: { bholu: withBreath(keyed([[0, NEUTRAL], [0.05, BHOLU_EXPR.sleepy], [2, BHOLU_EXPR.proud_grin]], u), t) }, cam: BHOLU_FACE_CAM(0.35 + wob) };
    case 'sniff-disgust':
      return { ...none, poses: { bholu: withBreath(keyed([[0, BHOLU_EXPR.proud_grin], [0.05, BHOLU_EXPR.sniff_confused], [2, BHOLU_EXPR.disgust]], u), t) }, cam: BHOLU_FACE_CAM(0.3 + wob) };
    case 'laugh-sparkle':
      return { ...none, poses: { bholu: withBreath(keyed([[0, BHOLU_EXPR.disgust], [0.05, BHOLU_EXPR.laughing], [2, BHOLU_EXPR.sparkle_grin]], u), t) }, cam: BHOLU_FACE_CAM(0.3 + wob) };
    case 'squash': {
      // squash +1 then −1 (stretched), both held so they can be judged
      const s = sm(0.1, 0.5, u) - 2 * sm(2.0, 2.5, u);
      return { ...none, poses: { bholu: withBreath(P({}, { mouth: { smile: 0.7 }, mouthOpen: 0.1, browUp: 0.3 * -s, squash: s, eyeOpenL: 1 + 0.15 * -s, eyeOpenR: 1 + 0.15 * -s }), t) }, cam: BHOLU_FACE_CAM(0.55, { dist: 2.5 }) };
    }
    case 'eyes-look': {
      const looks: [number, Pose][] = [
        [0, P({}, { lookX: 1 })],
        [1, P({}, { lookX: -1 })],
        [2, P({}, { lookY: 1, browUp: 0.4 })],
        [3, P({}, { lookY: -1, browUp: -0.2, eyeOpenL: 0.8, eyeOpenR: 0.8 })],
      ];
      return { ...none, poses: { bholu: withBreath(keyed(looks, u, 0.18), t) }, cam: BHOLU_FACE_CAM(0.12, { dist: 1.7 }) };
    }
    case 'eyes-blink-droop': {
      const blink = 1 - sm(0.5, 0.62, u) + sm(0.66, 0.82, u); // a quick, full blink
      const droop = sm(1.6, 3.4, u);
      const open = Math.min(blink, 1 - 0.75 * droop);
      return { ...none, poses: { bholu: withBreath(P({ head: [0.12 * droop, 0, 0.08 * droop] }, { eyeOpenL: open, eyeOpenR: open * (1 + 0.06 * droop), browUp: -0.5 * droop, browL: 0.3 * droop, browR: 0.3 * droop, mouth: { smile: 0.3 * droop } }), t) }, cam: BHOLU_FACE_CAM(0.12, { dist: 1.7 }) };
    }
    case 'walk':
      return { ...none, poses: { bholu: walkPose(t) }, cam: { target: [0, 0.62, 0.1], az: 1.05 + 0.2 * sm(0, 4, u), el: 0.12, dist: 3.9, fov: 32, shadow: 2.2, range: 1.6, bokeh: 1.4 } };
    case 'walk-to-sit': {
      const k = sm(0.6, 1.8, u);
      const pose = blendPose(walkPose(t), withBreath({ ...SIT_POSE, face: { mouth: { smile: 0.6 }, browUp: 0.2 } }, t), k);
      return { ...none, poses: { bholu: pose }, cam: { target: [0, 0.62 + 0.2 * k, 0.1], az: 1.25 - 0.6 * sm(0.6, 3, u), el: 0.12, dist: 3.9 + 0.5 * k, fov: 32, shadow: 2.2, range: 1.6, bokeh: 1.4 } };
    }
    case 'brush-hold':
      return { rock: null, brush: true, poses: { bholu: withBreath(SIT_HOLD, t) }, cam: { target: [0, 0.85, 0.25], az: 0.35 + wob, el: 0.1, dist: 3.6, fov: 32, shadow: 2, range: 1.4, bokeh: 1.4 } };
    case 'brush-grip':
      return { rock: null, brush: true, poses: { bholu: withBreath(SIT_HOLD, t) }, cam: { target: { who: 'bholu', anchor: 'hoofGripR', offset: [0, 0.06, 0] }, az: 0.6 + wob, el: 0.05, dist: 1.25, fov: 30, shadow: 1, range: 0.35, bokeh: 1.6 } };
    case 'brush-hide':
      return { rock: null, brush: true, poses: { bholu: withBreath(keyed([[0, SIT_HOLD], [0.2, SIT_HIDE]], u, 0.6), t) }, cam: { target: [0, 0.85, 0.1], az: 0.25 - 0.4 * sm(0.5, 3.8, u), el: 0.1, dist: 3.7, fov: 32, shadow: 2, range: 1.4, bokeh: 1.4 } };
    case 'teeth-front': {
      const k = sm(0.5, 3.5, u);
      return { ...none, poses: { bholu: withBreath(P({ head: [-0.1, 0, 0] }, { mouth: { grin: 1 }, mouthOpen: 0.32, teethClean: k, backTeethClean: 0, browUp: 0.3 + 0.3 * k, eyeOpenL: 0.9 + 0.2 * k, eyeOpenR: 0.9 + 0.2 * k }), t) }, cam: { target: { who: 'bholu', anchor: 'mouth', offset: [0, 0.05, 0] }, az: 0.15, el: 0.08, dist: 1.45, fov: 30, shadow: 1.2, range: 0.4, bokeh: 1.3 } };
    }
    case 'teeth-back': {
      const k = sm(0.5, 3.5, u);
      return { ...none, poses: { bholu: withBreath(P({ head: [-0.3, 0, 0], neck: [-0.1, 0, 0] }, { mouth: { yawn: 0.7, grin: 0.3 }, mouthOpen: 0.85, teethClean: 1, backTeethClean: k, eyeOpenL: 0.5, eyeOpenR: 0.5, browUp: 0.4 }), t) }, cam: { target: { who: 'bholu', anchor: 'mouth', offset: [0, 0.02, 0] }, az: 0.05, el: 0.3, dist: 1.4, fov: 30, shadow: 1.2, range: 0.4, bokeh: 1.3 } };
    }
    case 'munni-happy-shocked':
    case 'munni-giggle-disgust':
    case 'munni-worried-cheer': {
      const [a, b] = name === 'munni-happy-shocked' ? ['happy', 'shocked'] : name === 'munni-giggle-disgust' ? ['giggle', 'disgust'] : ['worried', 'cheer'];
      const prev = name === 'munni-happy-shocked' ? NEUTRAL : name === 'munni-giggle-disgust' ? MUNNI_EXPR.shocked : MUNNI_EXPR.disgust;
      const pose = keyed([[0, prev], [0.05, MUNNI_EXPR[a]], [2, MUNNI_EXPR[b]]], u);
      return { ...none, poses: { munni: pose }, cam: { target: [0, 0.82, 0], az: 0.3 + wob, el: 0.06, dist: 2.5, fov: 30, shadow: 1.6, range: 0.9, bokeh: 1.4 } };
    }
    case 'mithu-mirror': {
      const flip = sm(0.4, 1.0, u);
      const talk = 0.5 + 0.5 * Math.sin(u * 14);
      const pose = P(
        { headMirror: [2.5 * flip, 0, 0], head: [0.1 * flip, 0.25 - 0.25 * flip, 0.1 * flip], wingL: [0, -0.9 * sm(1.6, 2.1, u), 0.6 * sm(1.6, 2.1, u)] },
        { mouth: { smile: 0.4 }, mouthOpen: 0.5 * talk * sm(1.2, 1.4, u), browL: -0.4 * flip, browR: 0.3 * flip, browUp: 0.3, eyeOpenL: 1 - 0.3 * flip, eyeOpenR: 1.1 },
      );
      return { poses: { mithu: placed(pose, [0, 0.24, 0]) }, rock: [0, 0, 0], brush: false, cam: { target: [0, 0.58, 0.02], az: 0.35, el: 0.05, dist: 0.9, fov: 30, shadow: 1, range: 0.35, bokeh: 1.4 } };
    }
  }
  return { ...none, poses: {}, cam: { target: [0, 0.6, 0], az: 0, el: 0.1, dist: 4, fov: 32, shadow: 2, range: 1.6, bokeh: 1.4 } };
}

/** The showcase frame at time t (it loops). Pure. */
export function showcaseFrame(t: number): ShowcaseFrame {
  const tt = ((t % SHOWCASE_DUR) + SHOWCASE_DUR) % SHOWCASE_DUR;
  const i = clamp(Math.floor(tt / SLOT_DUR), 0, SLOTS.length - 1);
  const u = tt - i * SLOT_DUR;
  return { slot: i, station: SLOTS[i].station, name: SLOTS[i].name, ...frameOf(i, u, tt) };
}

// ============================================================================================ showcase-only props

/** A stand-in toothbrush (props.ts brings the real one): one seamless clay sculpt, handle along +Z. */
export function buildShowcaseBrush(): THREE.Object3D {
  const pink = new THREE.Color(PAL.brushPink);
  const white = new THREE.Color(PAL.paste);
  const stripe = new THREE.Color(PAL.pasteStripe);
  const field = (x: number, y: number, z: number) => {
    let d = cap(x, y, z, [0, 0, -0.03], [0, 0.006, 0.2], 0.019, 0.013); // chunky kid's handle
    d = smin(d, cap(x, y, z, [0, 0.006, 0.2], [0, 0.01, 0.29], 0.011, 0.014), 0.02); // neck
    d = smin(d, ell(x, y, z, 0, 0.012, 0.29, 0.019, 0.011, 0.04), 0.012); // head
    d = smin(d, ell(x, y, z, 0, 0.032, 0.29, 0.017, 0.016, 0.037), 0.006); // bristle block
    d = smin(d, ell(x, y, z, 0, 0.052, 0.292, 0.011, 0.009, 0.014), 0.01); // a pea-sized blob of paste
    return d + 0.0006 * lump(x * 3, y * 3, z * 3);
  };
  const paint = (x: number, y: number, z: number, out: THREE.Color) => {
    out.copy(pink);
    if (y > 0.022 && z > 0.245) out.copy(white).lerp(stripe, y > 0.046 && Math.sin(z * 900 + x * 600) > 0.3 ? 0.8 : 0);
    else mottled(out, x, y, z, 0.05);
  };
  const s = sculpt(field, [-0.04, -0.03, -0.06], [0.04, 0.075, 0.35], 0.0032, paint);
  const m = clay('#ffffff', 0.5);
  m.vertexColors = true;
  const g = new THREE.Group();
  g.name = 'showcaseBrush';
  const mesh = meshOf(geoOf(s), m, 'brush');
  // seated in Bholu's hoof grip: the handle runs out of the hoof up the grip's −Y (up, when his hoof is
  // curled in front of his chest), the bristles face the grip's −Z (forward), clasped 11 cm up the handle
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0)));
  mesh.position.set(0, 0.11, -0.012); // the handle runs right through the curled hoof and out below it
  g.add(mesh);
  return g;
}

/** A clay river rock for Mithu to perch on (top at y ≈ 0.24). */
export function buildPerchRock(): THREE.Object3D {
  const base = new THREE.Color(PAL.pebble);
  const s = sculpt(
    (x, y, z) => smin(ell(x, y, z, 0, 0.09, 0, 0.17, 0.15, 0.14), ell(x, y, z, 0.07, 0.04, 0.06, 0.12, 0.08, 0.1), 0.05) + 0.003 * lump(x * 1.5, y * 1.5, z * 1.5),
    [-0.22, -0.08, -0.2],
    [0.24, 0.26, 0.22],
    0.008,
    (x, y, z, out) => {
      out.copy(base);
      mottled(out, x * 2, y * 2, z * 2, 0.08);
    },
  );
  const m = clay('#ffffff', 0.8);
  m.vertexColors = true;
  const g = new THREE.Group();
  g.name = 'perchRock';
  g.add(meshOf(geoOf(s), m, 'rock'));
  return g;
}
