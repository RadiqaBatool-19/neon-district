// ACT 3, scenes 9–12 (spec §8): everybody brushes, gargle and rainbow, the sparkling smile, the fly returns.
// Tracks, prop holds, Bholu's teeth (0.7 → 1) and the shot cameras 9a…12d. Registered on import.
//
// STAGING (world metres; the cameras look from the land, +Z, toward the pond, −Z):
// - Scene 9 cuts to "brush along with us": the three in a row on the flat bank facing the camera
//   (PLACES.rowFacingCam): Munni on Bholu's right (screen left), Mithu on his left (screen right). They stay on
//   the row for the rest of the film. The cut repositions everyone: those tracks are `cut: true` (no crossfade).
// - Scene 10: Munni (snapped to Bholu's right on the cut) pours clean water from her lota into the steel cup and
//   hands it to him with her left hand; he sips, gargles, turns to his left and spits the fountain onto the bank
//   (fx.ts aims it at PLACES.spitSpot, on land, away from the pond). The rainbow arcs over the pond.
// - Scene 11: he stands for the sparkle grin; in the wide shot the ducks paddle back from where they fled (Act 1),
//   the frog pops up on its pad, and — quietly, in the background — the fainted fly recovers on its lily pad.
// - Scene 12: he yawns again; Munni and Mithu flinch; the fly buzzes straight through the yawn, lands on his
//   clean nose (he goes cross-eyed), wiggles, and flies away. Mithu's reminder, then the lean to the camera.
//
// FITTED MARKS (act3.test.ts checks them against the rigs): the cup hand-over, the fly's landing on the nose.
import * as THREE from 'three';
import { B, SFX } from '../score';
import { PLACES, WATER_Y, heightAt } from '../world';
import { registerHolds, type Hold } from '../props';
import { registerShotCams, type ShotCam, type View } from '../film';
import { registerTeeth, registerTracks, type TeethKey, type Track } from './tracks';
import { ACT1_TRACKS } from './act1';

// ============================================================================================ marks

type XYZ = { x: number; y: number; z: number };
const ground = (x: number, z: number): XYZ => ({ x, y: heightAt(x, z), z });
const P = (m: XYZ, ry: number, extra: Record<string, number> = {}) => ({ x: m.x, y: m.y, z: m.z, ry, ...extra });
const travel = (a: XYZ, b: XYZ, ry: number, extra: Record<string, number> = {}) => ({ ...P(a, ry, extra), x1: b.x, y1: b.y, z1: b.z });
const heading = (a: XYZ, b: XYZ) => Math.atan2(b.x - a.x, b.z - a.z);
/** The angle equal to `a` (mod 2π) nearest `ref`, so a turn never wraps through ±π in raw angle. */
const near = (a: number, ref: number) => a + 2 * Math.PI * Math.round((ref - a) / (2 * Math.PI));

/** Bholu on the row, facing the camera. */
export const ROW: XYZ = { x: PLACES.rowFacingCam.x, y: PLACES.rowFacingCam.y, z: PLACES.rowFacingCam.z };
/** Munni on his right (screen left), Mithu on his left (screen right), both facing the camera. */
export const MUNNI_ROW: XYZ = ground(-1.0, 0.45);
export const MITHU_ROW: XYZ = ground(0.95, 0.5);
/** Munni pouring and handing him the cup (scene 10), facing his right side. */
export const POUR: XYZ = ground(-0.709, 0.997);
export const POUR_RY = 1.3;

/** Where the ducks fled to and the frog dived, and the fly's lily pad: read from Act 1's tracks. */
const fleeEnd = (who: string) => {
  const tr = ACT1_TRACKS.filter((t) => t.who === who && t.state === 'flee').sort((a, b) => b.t0 - a.t0)[0];
  return { x: tr.p!.x1!, y: tr.p!.y1!, z: tr.p!.z1!, ry: tr.p!.ry };
};
const FROG_DIVE = ACT1_TRACKS.find((t) => t.who === 'frog' && t.state === 'hold_nose_dive')!.p!;
const FLY_FAINT = ACT1_TRACKS.find((t) => t.who === 'fly' && t.state === 'faint_drop')!.p!;
const FLY_PAD: XYZ = { x: FLY_FAINT.x1!, y: FLY_FAINT.y1!, z: FLY_FAINT.z1! };
/** The ducks paddle back to the near water, a little apart. */
const DUCK_HOME: XYZ[] = [
  { x: -1.9, y: WATER_Y, z: -5.6 },
  { x: -0.4, y: WATER_Y, z: -6.4 },
  { x: 1.0, y: WATER_Y, z: -6.0 },
];
const DUCKS = ['duck0', 'duck1', 'duck2'] as const;

/** Bholu's mouth yawning on the row, and his nose tip as he watches the fly (12b): fitted against the rig. */
export const YAWN_MOUTH: XYZ = { x: 0.006, y: 1.1, z: 1.267 };
export const NOSE_12: XYZ = { x: 0, y: 0.805, z: 1.303 };
/** The fly sits on top of the nose tip. */
const ON_NOSE: XYZ = { x: NOSE_12.x, y: NOSE_12.y + 0.02, z: NOSE_12.z - 0.01 };
/** Straight through the yawn, from his left (screen right) to his right. */
const THROUGH_A: XYZ = { x: YAWN_MOUTH.x + 0.95, y: YAWN_MOUTH.y + 0.02, z: YAWN_MOUTH.z + 0.12 };
const THROUGH_B: XYZ = { x: YAWN_MOUTH.x - 0.95, y: YAWN_MOUTH.y - 0.02, z: YAWN_MOUTH.z - 0.12 };
const ABOVE_NOSE: XYZ = { x: NOSE_12.x - 0.2, y: NOSE_12.y + 0.3, z: NOSE_12.z + 0.2 };
const FLY_AWAY: XYZ = { x: 2.6, y: 2.0, z: 1.8 };
const FLY_HOVER: XYZ = { x: FLY_PAD.x, y: FLY_PAD.y + 0.5, z: FLY_PAD.z };

// ============================================================================================ times

const GARGLE = SFX.gargle[0].t;
const SPIT = SFX.spit[0].t;
const TING = SFX.ting[0].t;
const QUACKS = SFX.quack.filter((e) => e.t >= B(57) && e.t < B(62)).map((e) => e.t);
const CROAK = SFX.croak.find((e) => e.t >= B(57) && e.t < B(62))!.t;
const YAWN = SFX.yawn.find((e) => e.t >= B(62))!.t;
const [BUZZ_IN, BUZZ_OUT] = SFX.buzz.filter((e) => e.t >= B(62)).map((e) => e.t);

/** Scene 10: the pour, the cup into his hoof (he reaches it at CUP_T), the sip, the gargle, the spit. */
const POUR_DUR = 0.55;
export const CUP_T = B(54) + 1.0;
/** spit_fountain spits at 0.3–0.4 of its length; it runs to the end of the scene (B(57)). */
const SPIT_T0 = (SPIT - 0.35 * B(57)) / 0.65;
/** The fly's landing: land_wiggle settles by a third of its length and lifts off from 0.85 (on the buzz out). */
const LAND_T0 = B(63);
const LAND_DUR = (BUZZ_OUT - LAND_T0) / 0.85;
export const LAND_TIMES = Object.freeze({ t0: LAND_T0, t1: LAND_T0 + LAND_DUR });

// ============================================================================================ tracks

const cut = (tr: Track): Track => ({ ...tr, cut: true });

const BHOLU: Track[] = [
  // 9a: brushing along with us — little circles on the front teeth, on the beat
  cut({ who: 'bholu', state: 'brushing', t0: B(46), t1: B(48), p: P(ROW, 0, { side: 0 }) }),
  // 9b: back teeth (one side, then the other), the tongue, then a big front swish
  { who: 'bholu', state: 'brushing', t0: B(48), t1: B(49), p: P(ROW, 0, { side: 1 }) },
  { who: 'bholu', state: 'brushing', t0: B(49), t1: B(50), p: P(ROW, 0, { side: 2 }) },
  { who: 'bholu', state: 'brushing', t0: B(50), t1: B(51), p: P(ROW, 0, { tongue: 1 }) },
  { who: 'bholu', state: 'brushing', t0: B(51), t1: B(52), p: P(ROW, 0, { side: 0, rate: 2 }) },
  // 9c: everyone freezes mid-brush (rate 0), bubbles everywhere
  { who: 'bholu', state: 'brushing', t0: B(52), t1: B(54), p: P(ROW, 0, { side: 0, rate: 0 }) },
  // 10: takes the cup, sips, gargles (cheeks wobbling, eyes rolling), turns to his left and spits the fountain
  cut({ who: 'bholu', state: 'pick_up', t0: B(54), t1: CUP_T + 0.35, p: P(ROW, 0, { low: 1, at: CUP_T - B(54) }) }),
  { who: 'bholu', state: 'sip', t0: CUP_T + 0.35, t1: GARGLE, p: P(ROW, 0) },
  { who: 'bholu', state: 'gargling', t0: GARGLE, t1: SPIT_T0, p: P(ROW, 0) },
  { who: 'bholu', state: 'spit_fountain', t0: SPIT_T0, t1: B(57), p: P(ROW, 0, { side: 1 }) },
  // 11a: up on his feet, the clean sparkle grin (the TING); 11b: beaming as the pond comes back to life
  cut({ who: 'bholu', state: 'sparkle_grin', t0: B(57), t1: B(62), p: P(ROW, 0) }),
  // 12a: he yawns again (clean this time); 12b: cross-eyed at the fly on his nose
  { who: 'bholu', state: 'yawning', t0: YAWN - 0.2, t1: B(63), p: P(ROW, 0) },
  { who: 'bholu', state: 'watch_nose', t0: B(63), t1: B(64), p: P(ROW, 0) },
  // 12c: grins through Mithu's reminder; 12d: leans in to the camera
  { who: 'bholu', state: 'sparkle_grin', t0: B(64), t1: B(65), p: P(ROW, 0) },
  { who: 'bholu', state: 'lean_to_camera', t0: B(65), t1: B(66), p: P(ROW, 0) },
];

const MUNNI: Track[] = [
  // 9: brushing her own teeth with the tiny brush, in sync; frozen in 9c
  cut({ who: 'munni', state: 'brush_own_teeth', t0: B(46), t1: B(52), p: P(MUNNI_ROW, 0.15) }),
  { who: 'munni', state: 'brush_own_teeth', t0: B(52), t1: B(54), p: P(MUNNI_ROW, 0.15, { rate: 0 }) },
  // 10: pours the lota into the cup and hands it over (left hand); then watches the spit, impressed
  cut({ who: 'munni', state: 'pour', t0: B(54), t1: B(54) + POUR_DUR, p: P(POUR, POUR_RY) }),
  { who: 'munni', state: 'give', t0: B(54) + POUR_DUR, t1: CUP_T + 0.3, p: P(POUR, POUR_RY, { left: 1 }) },
  { who: 'munni', state: 'idle', t0: CUP_T + 0.3, t1: SPIT, p: P(POUR, POUR_RY) },
  { who: 'munni', state: 'cheer', t0: SPIT + 0.3, t1: B(57), p: P(POUR, POUR_RY) },
  // 11: back on the row: cheers the ducks home
  cut({ who: 'munni', state: 'idle', t0: B(57), t1: B(58, 2), p: P(MUNNI_ROW, 0.15) }),
  { who: 'munni', state: 'cheer', t0: B(58, 2), t1: B(60), p: P(MUNNI_ROW, 0.15) },
  { who: 'munni', state: 'point', t0: B(60), t1: B(61, 2), p: P(MUNNI_ROW, -0.5) },
  { who: 'munni', state: 'idle', t0: B(61, 2), t1: YAWN - 0.1, p: P(MUNNI_ROW, 0.15) },
  // 12a: braces for the stink that never comes; 12d: leans in — "Your turn! Show me your sparkle!"
  { who: 'munni', state: 'hold_nose', t0: YAWN - 0.1, t1: B(62, 3), p: P(MUNNI_ROW, 0.3) },
  { who: 'munni', state: 'giggle', t0: B(62, 3), t1: B(64), p: P(MUNNI_ROW, 0.3) },
  { who: 'munni', state: 'idle', t0: B(64), t1: B(65), p: P(MUNNI_ROW, 0.15) },
  { who: 'munni', state: 'lean_to_camera', t0: B(65), t1: B(66), p: P(MUNNI_ROW, 0.15) },
];

const MITHU: Track[] = [
  // 9: scrubbing his beak with the datun, on the beat; frozen in 9c
  cut({ who: 'mithu', state: 'brush_with_datun', t0: B(46), t1: B(52), p: P(MITHU_ROW, -0.15) }),
  { who: 'mithu', state: 'brush_with_datun', t0: B(52), t1: B(54), p: P(MITHU_ROW, -0.15, { rate: 0 }) },
  // 10–11: cheers the fountain and the rainbow, the ducks and the frog
  cut({ who: 'mithu', state: 'idle', t0: B(54), t1: SPIT, p: P(MITHU_ROW, -0.3) }),
  { who: 'mithu', state: 'flap_cheer', t0: SPIT, t1: B(57), p: P(MITHU_ROW, -0.3) },
  cut({ who: 'mithu', state: 'idle', t0: B(57), t1: B(58, 2), p: P(MITHU_ROW, -0.15) }),
  { who: 'mithu', state: 'flap_cheer', t0: B(58, 2), t1: B(61), p: P(MITHU_ROW, -0.15) },
  { who: 'mithu', state: 'idle', t0: B(61), t1: YAWN - 0.1, p: P(MITHU_ROW, -0.15) },
  // 12a: flinches from the yawn; 12c: "Two minutes, every morning and every night! Squawk!"; 12d: cheers
  { who: 'mithu', state: 'flinch', t0: YAWN - 0.1, t1: B(63), p: P(MITHU_ROW, -0.15) },
  { who: 'mithu', state: 'laugh', t0: B(63), t1: B(64), p: P(MITHU_ROW, -0.3) },
  { who: 'mithu', state: 'talk', t0: B(64), t1: B(65), p: P(MITHU_ROW, -0.15) },
  { who: 'mithu', state: 'flap_cheer', t0: B(65), t1: B(66), p: P(MITHU_ROW, -0.15) },
];

const CRITTERS: Track[] = [
  // 11b: the ducks paddle back home (one quack each), the frog pops up on its pad on the croak
  ...DUCKS.map((who, i): Track => {
    const from = fleeEnd(who);
    return { who, state: 'return', t0: QUACKS[i] - 0.3, t1: QUACKS[i] + 3.2, p: travel(from, DUCK_HOME[i], near(heading(from, DUCK_HOME[i]), from.ry)) };
  }),
  { who: 'frog', state: 'return', t0: CROAK - 0.8, t1: CROAK + 0.8, p: { x: FROG_DIVE.x, y: FROG_DIVE.y, z: FROG_DIVE.z, ry: FROG_DIVE.ry, depth: FROG_DIVE.depth ?? 0.15 } },
  // 11b (background): the fly comes round on its pad, shakes it off and lifts; buzzes about off to the side
  { who: 'fly', state: 'wobble_recover', t0: B(60, 2), t1: B(61, 2), p: travel(FLY_PAD, FLY_HOVER, FLY_FAINT.ry) },
  { who: 'fly', state: 'buzz', t0: B(61, 2), t1: BUZZ_IN, p: travel(FLY_HOVER, THROUGH_A, FLY_FAINT.ry) },
  // 12a: straight through the yawn, unbothered; loops round above his nose
  { who: 'fly', state: 'fly_through', t0: BUZZ_IN, t1: B(62, 3.4), p: travel(THROUGH_A, THROUGH_B, -Math.PI / 2) },
  { who: 'fly', state: 'buzz', t0: B(62, 3.4), t1: LAND_T0, p: travel(THROUGH_B, ABOVE_NOSE, -Math.PI / 2 + 1.2) },
  // 12b: lands on his clean nose, a happy wiggle, and off again (the buzz) out of frame
  { who: 'fly', state: 'land_wiggle', t0: LAND_T0, t1: LAND_T0 + LAND_DUR, p: travel(ABOVE_NOSE, ON_NOSE, 0) },
  { who: 'fly', state: 'buzz', t0: LAND_T0 + LAND_DUR, t1: B(64, 2), p: travel(ON_NOSE, FLY_AWAY, 0.8) },
];

/** Every Act 3 track. */
export const ACT3_TRACKS: Track[] = [...BHOLU, ...MUNNI, ...MITHU, ...CRITTERS];

// ============================================================================================ props

export const ACT3_HOLDS: Hold[] = [
  // 9: Munni's tiny brush and Mithu's datun appear in hand on the cut (nothing to blend from)
  { prop: 'miniBrush', who: 'munni', anchor: 'handR', t: B(46) },
  { prop: 'datun', who: 'mithu', anchor: 'footR', t: B(46) },
  // the lota leaves the bank on the scene 9 cut and is in Munni's hand on the scene 10 cut, with the cup
  { prop: 'lota', who: 'world', anchor: 'hidden', t: B(46) },
  { prop: 'brush', who: 'world', anchor: 'hidden', t: B(54) },
  { prop: 'miniBrush', who: 'world', anchor: 'hidden', t: B(54) },
  { prop: 'datun', who: 'world', anchor: 'hidden', t: B(54) },
  { prop: 'lota', who: 'munni', anchor: 'handR', t: B(54) },
  { prop: 'cup', who: 'munni', anchor: 'handL', t: B(54) },
  { prop: 'cup', who: 'bholu', anchor: 'hoofGripR', t: CUP_T },
  { prop: 'lota', who: 'world', anchor: 'hidden', t: B(57) },
  { prop: 'cup', who: 'world', anchor: 'hidden', t: B(57) },
];

// ============================================================================================ teeth

/** Scene 9: 0.7 → 1, back teeth included, done by the freeze (9c). */
export const ACT3_TEETH: TeethKey[] = [
  { t: B(46), front: 0.7, back: 0.12 },
  { t: B(52), front: 1, back: 1 },
];

// ============================================================================================ cameras

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Frame = Omit<View, 'shot'>;
const dolly = (p0: THREE.Vector3, p1: THREE.Vector3, t0: THREE.Vector3, t1: THREE.Vector3, k: number, fov: number, bokeh: number, focus?: THREE.Vector3): Frame => {
  const target = t0.clone().lerp(t1, k);
  return { pos: p0.clone().lerp(p1, k), target, fov, focus: (focus ?? target).clone(), bokeh };
};
/** A close-up of a point, from the front (camera side), pushing in a little. */
const closeOn = (p: THREE.Vector3, k: number, dist: number, fov = 30, side = 0): Frame => dolly(p.clone().add(V(side, 0.06, dist)), p.clone().add(V(side * 0.9, 0.04, dist * 0.88)), p, p, k, fov, 1.5);

/** The shot cameras 9a…12d (exported for the tests). */
export const ACT3_CAMS: Readonly<Record<string, ShotCam>> = {
  // 9a: "brush along with us": the three in a row, square on, a slow push in
  '9a': (k) => dolly(V(0, 1.05, 4.6), V(0, 1.0, 4.2), V(-0.05, 0.72, 0.4), V(-0.05, 0.72, 0.4), k, 36, 0.4),
  // 9b: a cut on each bar between close-ups: Bholu's back teeth, Munni, Bholu's tongue, Mithu's datun
  '9b': (_k, l, a) => {
    const seg = Math.min(3, Math.floor(l * 4));
    const k = l * 4 - seg;
    if (seg === 0 || seg === 2) return closeOn(a.bholuMouth, k, 1.15, 30, seg === 0 ? 0.35 : 0);
    if (seg === 1) return closeOn(a.munniHead.clone().add(V(0, -0.26, 0)), k, 1.25);
    return closeOn(a.mithuHead.clone().add(V(0, -0.06, 0)), k, 0.8, 32);
  },
  // 9c: the freeze: the row again, a touch wider, bubbles everywhere
  '9c': (k) => dolly(V(0.1, 1.15, 4.9), V(0.1, 1.15, 5.0), V(-0.05, 0.75, 0.4), V(-0.05, 0.78, 0.4), k, 38, 0.3),
  // 10a: Munni pours from the lota into the cup and hands it over
  '10a': (k) => dolly(V(-0.15, 1.15, 3.1), V(-0.2, 1.1, 2.8), V(-0.4, 0.8, 0.85), V(-0.35, 0.82, 0.85), k, 34, 0.9),
  // 10b: close on the gargle: cheeks wobbling, eyes rolling
  '10b': (k, _l, a) => closeOn(a.bholuMouth, k, 1.2, 30, 0.1),
  // 10c: wide, from the front left: the fountain onto the bank, then the rainbow over the pond
  '10c': (k) => dolly(V(-1.2, 1.7, 4.4), V(-1.6, 2.0, 5.0), V(1.4, 0.9, -1.2), V(0.8, 1.3, -2.6), k, 44, 0.25),
  // 11a: close: the sparkle grin and the TING off a tooth
  '11a': (k, _l, a) => closeOn(a.bholuMouth.clone().add(V(0, 0.08, 0)), k, 1.35, 30),
  // 11b: wide over the cast's shoulders to the pond: the ducks paddle home, the flowers perk up, the frog
  '11b': (k) => dolly(V(2.3, 2.7, 3.6), V(1.9, 2.4, 3.0), V(-0.4, -0.1, -5.8), V(-0.5, -0.1, -6.0), k, 40, 0.25),
  // 12a: medium: the clean yawn, the flinches, the fly through the yawn
  '12a': (k) => dolly(V(0.35, 1.2, 3.7), V(0.3, 1.15, 3.4), V(-0.1, 0.85, 0.8), V(-0.1, 0.85, 0.8), k, 38, 0.6, V(YAWN_MOUTH.x, YAWN_MOUTH.y, YAWN_MOUTH.z)),
  // 12b: close on his nose: the fly lands, wiggles and flies off; he goes cross-eyed
  '12b': (k, _l, a) => ({ ...dolly(V(0.18, 0.98, 2.15), V(0.15, 0.96, 2.0), V(NOSE_12.x, NOSE_12.y + 0.08, NOSE_12.z), V(NOSE_12.x, NOSE_12.y + 0.08, NOSE_12.z), k, 30, 1.4), focus: a.bholuHead.clone().lerp(V(NOSE_12.x, NOSE_12.y, NOSE_12.z), 0.7) }),
  // 12c: low on Mithu: the reminder (with the sun, moon and timer icons in the overlay)
  '12c': (k, _l, a) => {
    const t = a.mithuHead.clone().add(V(-0.1, -0.02, 0));
    return { ...dolly(t.clone().add(V(0.05, 0.12, 1.4)), t.clone().add(V(0.04, 0.1, 1.2)), t, t, k, 32, 1.2), focus: a.mithuHead.clone() };
  },
  // 12d: Bholu and Munni lean in to the camera; the end card
  '12d': (k) => dolly(V(-0.35, 1.0, 3.3), V(-0.35, 0.98, 2.95), V(-0.45, 0.82, 0.6), V(-0.45, 0.82, 0.6), k, 36, 0.6),
};

// ============================================================================================ register

registerTracks(ACT3_TRACKS);
registerHolds(ACT3_HOLDS);
registerTeeth(ACT3_TEETH);
registerShotCams(ACT3_CAMS);

/** For the tests: Act 3's cue times. */
export const ACT3_TIMES = Object.freeze({ GARGLE, SPIT, TING, CROAK, YAWN, BUZZ_IN, BUZZ_OUT, SPIT_T0, CUP_T, QUACKS });
