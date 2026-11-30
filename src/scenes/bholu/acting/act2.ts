// ACT 2, scenes 5–8 (spec §8): Mithu's arrival, Bholu's escape, the first brushing song and the mirror surprise.
// Tracks, prop holds, Bholu's teeth curve and the shot cameras 5a…8c. Registered on import.
//
// STAGING (world metres; the cameras look from the land, +Z, toward the pond, −Z):
// - Bholu sits on his wallow (PLACES.bankMud, ry −0.3, as in Act 1) for scenes 5, 6a and 7–8. He backflops from it
//   into the pond (6b), hides nose-up at PLACES.pondSwim (6c), and the ACHOO launches him back onto it (6d).
// - Mithu swoops in over the pond and lands on Bholu's left horn (5b), hops down to TAP (the bank in front of
//   Bholu's left foreleg) to tap his foot (6a), tiptoes down the bent reed (world.ts REED_BEND) to tickle Bholu's
//   nose from its tip (6c–6d), is blown back to TAP by the ACHOO, points from there (7), and hovers in front of
//   Bholu's mouth with the mirror held under it, glass up, like a dentist's (8a–8b).
// - Munni hands Bholu the brush on his right (6a); he hides it behind his back and drops it on the bank as he
//   flops; she picks it up while he hides (6c), hands it back (bar 34) and squeezes the pea-sized dot onto it
//   (bar 35). He holds it out low (pick_up {low}) so she, at 1.2 m, can reach the bristles.
//
// FITTED MARKS. The hand-over and squeeze marks, the horn perch, the reed-tip tickle mark and the mirror hover
// were solved numerically against the rigs (the brush grip on Munni's hand meeting Bholu's hoof grip, her tube
// nozzle 3 cm off his bristles, the feather tip at his nose, the mirror under his mouth). act2.test.ts checks
// each one against the real rigs, so a rig change that breaks them fails a test.
import * as THREE from 'three';
import { B, BEAT, SFX } from '../score';
import { PLACES, WATER_Y, heightAt, reedPoint } from '../world';
import { HANDOFF, registerHolds, registerSpots, type Hold } from '../props';
import { registerShotCams, type ShotCam, type View } from '../film';
import { registerTeeth, registerTracks, type TeethKey, type Track } from './tracks';

// ============================================================================================ marks

type XYZ = { x: number; y: number; z: number };
const ground = (x: number, z: number): XYZ => ({ x, y: heightAt(x, z), z });
const P = (m: XYZ, ry: number, extra: Record<string, number> = {}) => ({ x: m.x, y: m.y, z: m.z, ry, ...extra });
const travel = (a: XYZ, b: XYZ, ry: number, extra: Record<string, number> = {}) => ({ ...P(a, ry, extra), x1: b.x, y1: b.y, z1: b.z });
const v3 = (v: THREE.Vector3): XYZ => ({ x: v.x, y: v.y, z: v.z });
/** Munni turns back round through the pond side after the pick-up (6c → 6d): from there on her headings carry
 * + TAU so that consecutive tracks never differ by more than π (the same facings, continuous in raw angle). */
const TAU = Math.PI * 2;

/** Bholu's wallow (Act 1's), where he sits in scenes 5–8. */
export const WALLOW: XYZ = { x: PLACES.bankMud.x, y: PLACES.bankMud.y, z: PLACES.bankMud.z };
export const WALLOW_RY = -0.3;
/** Hiding nose-up in the pond (6c): the root offset that leaves only his eyes and nostrils out of the water. */
export const HIDE: XYZ = { x: PLACES.pondSwim.x, y: -0.61, z: PLACES.pondSwim.z };
/** The hiding root's own depth (states.ts hiding_nose_only and sneeze_launch default). */
const HIDE_DEPTH = 0.78;

/** Mithu's perch on top of Bholu's left horn while Bholu sits on the wallow (5b). */
export const HORN: XYZ = { x: 1.24, y: 1.695, z: -2.47 };
const HORN_RY = -0.3;
/** Mithu's spot on the bank in front of Bholu's left foreleg (6a, 7), facing up at his mouth. */
export const TAP: XYZ = ground(1.05, -1.45);
const TAP_RY = -2.0;
/** Where Mithu starts the swoop: high over the far side of the pond (off frame left). */
const SWOOP_FROM: XYZ = { x: -3.6, y: 3.3, z: -10.5 };
const SWOOP_RY = Math.atan2(HORN.x - SWOOP_FROM.x, HORN.z - SWOOP_FROM.z);
/** The bent reed: where Mithu gets on, two points on the way down, and its tip (the tickle mark). */
const REED_U = [0.35, 0.6, 0.82, 1.0] as const;
const REED = REED_U.map((u) => v3(reedPoint(u)));
const REED_RY = Math.atan2(REED[3].x - REED[0].x, REED[3].z - REED[0].z);
/** Facing Bholu's nose from the reed tip. */
export const TICKLE_RY = -2.128;
export const TICKLE_LEAN = 2;
/** Hovering in front of Bholu's open mouth (8a–8b), facing him, the mirror held under his lips glass-up. */
export const HOVER: XYZ = { x: 0.385, y: 1.159, z: -1.52 };
/** (− π, so his turn on the flight up from TAP stays under half a circle.) */
const HOVER_RY = WALLOW_RY - Math.PI;

/** Munni, by Bholu's right side, handing him the brush (6a and bar 34): her grip meets his hoof grip. */
export const GIVE6: XYZ = ground(-0.025, -1.875);
export const GIVE34: XYZ = ground(-0.221, -1.861);
const GIVE_RY = 1.8;
/** Munni squeezing the tube onto the bristles he holds out (bar 35). */
export const SQUEEZE: XYZ = ground(0.157, -1.17);
export const SQUEEZE_RY = 2.39;
export const SQUEEZE_LIFT = 0.42;
/** Act 1's mark for Munni (left of Bholu, facing him): where scene 5 starts her. */
const MUNNI_MARK: XYZ = ground(-0.8, -1.95);
const MUNNI_RY = 1.04;
/** Munni watching the brushing and the mirror (7–8), in front of him on his right. */
const WATCH: XYZ = ground(-0.8, -1.15);
const WATCH_RY = 1.35;
/** Where Munni crouches to pick up the dropped brush (6c), facing the pond. */
const PICK: XYZ = ground(0.168, -2.496);
const PICK_RY = Math.PI;

/** Where the brush lands on the bank when he drops it to flop in (under his hidden hoof), bristles up. */
const BRUSH_BANK = { pos: [0.376, heightAt(0.376, -2.507) + 0.012, -2.507] as [number, number, number], rot: [0, WALLOW_RY + 0.6, 0] as [number, number, number] };

// ============================================================================================ times

const [SQUAWK1, SQUAWK2] = SFX.squawk.filter((e) => e.t >= B(21) && e.t < B(26)).map((e) => e.t);
const WHISTLE = SFX.whistle.find((e) => e.t >= B(26) && e.t < B(28))!.t;
const SPLASH6 = SFX.splash.find((e) => e.t >= B(28) && e.t < B(30))!.t;
const ACHOO = SFX.achoo[0].t;
const PLIP = SFX.plip[0].t;
const GIGGLE8 = SFX.giggle.find((e) => e.t >= B(44) && e.t < B(46))!.t;

/** The backflop: the body meets the water (dive k ≈ 0.7, at 0.611 of its length) on the splash. */
const DIVE_DUR = 4.2;
export const DIVE_T0 = SPLASH6 - 0.611 * DIVE_DUR;
/** He lets go of the brush in the crouch before the spring (it lands on the bank behind him). */
export const DROP_T = DIVE_T0 + 0.3;
/** The sneeze: sneeze_launch's ACHOO peaks at 0.4 of its length; he lands sitting at the end. */
const SNEEZE_DUR = 4.2;
const SNEEZE_T0 = ACHOO - 0.4 * SNEEZE_DUR;
const LANDED = SNEEZE_T0 + SNEEZE_DUR;

/** Munni picks the brush up at the bottom of her crouch (half its length). */
const PICK_T0 = B(30, 3);
const PICK_DUR = 1.4;
export const PICK_T = PICK_T0 + PICK_DUR / 2;
/** Bar 34: his hoof reaches her hand at HAND34 (pick_up {low, at}). */
const REACH = 1.25;
export const HAND34 = B(34) + REACH;
/** Bar 35: the squeeze peaks on the plip; the dot leaves the nozzle a moment before and lands on the bristles. */
const SQZ_T0 = B(34, 3) + 0.25;
const SQZ_DUR = B(35, 2) - SQZ_T0;

// ============================================================================================ tracks

const BHOLU: Track[] = [
  // 5a: looks up at the squawk, and sits down on his haunches to watch Mithu land
  { who: 'bholu', state: 'idle', t0: B(21), t1: B(21, 2), p: P(WALLOW, WALLOW_RY) },
  { who: 'bholu', state: 'sit', t0: B(21, 2), t1: B(26), p: P(WALLOW, WALLOW_RY) },
  // 6a: the brush arrives in his hoof at B(26); he hides it behind his back and whistles at the sky
  { who: 'bholu', state: 'hide_behind_back', t0: B(26), t1: B(27), p: P(WALLOW, WALLOW_RY) },
  { who: 'bholu', state: 'whistle_innocent', t0: B(27), t1: DIVE_T0, p: P(WALLOW, WALLOW_RY) },
  // 6b: the backflop, out over the shallows into the pond, ending low in the water where he hides
  { who: 'bholu', state: 'dive', t0: DIVE_T0, t1: DIVE_T0 + DIVE_DUR, p: { ...travel(WALLOW, { x: HIDE.x, y: HIDE.y - HIDE_DEPTH, z: HIDE.z }, WALLOW_RY), ry1: 0, depth: 0 } },
  // 6c: only his nostrils and eyes above the water, the eyes darting left and right
  { who: 'bholu', state: 'hiding_nose_only', t0: DIVE_T0 + DIVE_DUR, t1: SNEEZE_T0, p: P(HIDE, 0) },
  // 6d: ah… ah… ACHOO! up out of the water in the geyser, landing sitting on his wallow, sheepish
  { who: 'bholu', state: 'sneeze_launch', t0: SNEEZE_T0, t1: LANDED, p: { ...travel(HIDE, WALLOW, 0), ry1: WALLOW_RY } },
  { who: 'bholu', state: 'sit', t0: LANDED, t1: B(34), p: P(WALLOW, WALLOW_RY) },
  // 7, bar 34: reluctantly takes the brush from Munni's hand and holds it out low for the toothpaste (bar 35)
  { who: 'bholu', state: 'pick_up', t0: B(34), t1: B(36), p: P(WALLOW, WALLOW_RY, { low: 1, at: REACH }) },
  // bars 36–38: the front teeth in little circles (and on through Mithu's "Back teeth!", bar 38)
  { who: 'bholu', state: 'brushing', t0: B(36), t1: B(39), p: P(WALLOW, WALLOW_RY, { side: 0 }) },
  // bars 39–40: the other side; then the tongue, with a funny face, as the bubbles start (bar 41)
  { who: 'bholu', state: 'brushing', t0: B(39), t1: B(40, 2), p: P(WALLOW, WALLOW_RY, { side: 1 }) },
  { who: 'bholu', state: 'brushing', t0: B(40, 2), t1: B(42), p: P(WALLOW, WALLOW_RY, { tongue: 1 }) },
  // 8a: "Say aaah!" — mouth wide over the mirror; 8b: a beat on the mirror, then the huge EWWW; 8c: he bursts out
  // laughing (the foam blast onto Munni)
  { who: 'bholu', state: 'say_aah', t0: B(42), t1: B(43, 1), p: P(WALLOW, WALLOW_RY) },
  { who: 'bholu', state: 'disgust', t0: B(43, 1), t1: B(44), p: P(WALLOW, WALLOW_RY, { sit: 1 }) },
  { who: 'bholu', state: 'laughing', t0: B(44), t1: B(46), p: P(WALLOW, WALLOW_RY, { sit: 1 }) },
];

const MITHU: Track[] = [
  // 5a: the squawk off screen, then the swoop over the pond in an arc (the swoosh), and the landing on the horn
  { who: 'mithu', state: 'swoop', t0: B(21, 1), t1: B(22, 3), p: { ...travel(SWOOP_FROM, { ...HORN, y: HORN.y + 0.35 }, SWOOP_RY), dip: 1.2 } },
  { who: 'mithu', state: 'land', t0: B(22, 3), t1: SQUAWK2, p: P(HORN, HORN_RY, { from: 0.35 }) },
  // 5b: "Squawk! Tooth trouble? Mithu to the rescue!", then the head mirror flips down and he shows the datun
  // (a bar later) and the tiny brush (two bars later), held up in his foot
  { who: 'mithu', state: 'talk', t0: SQUAWK2, t1: B(23, 2), p: P(HORN, HORN_RY) },
  { who: 'mithu', state: 'hold_mirror', t0: B(23, 2), t1: B(26), p: P(HORN, HORN_RY) },
  // 6a: hops down to the bank and taps his foot
  { who: 'mithu', state: 'fly', t0: B(26), t1: B(26, 2), p: { ...travel(HORN, TAP, TAP_RY), ry1: TAP_RY } },
  { who: 'mithu', state: 'tap_foot', t0: B(26, 2), t1: B(28), p: P(TAP, TAP_RY) },
  { who: 'mithu', state: 'idle', t0: B(28), t1: B(29, 2), p: P(TAP, TAP_RY) },
  // 6c: flits onto the bent reed and tiptoes down it toward the nostrils
  { who: 'mithu', state: 'fly', t0: B(29, 2), t1: B(30), p: { ...travel(TAP, REED[0], REED_RY), ry1: REED_RY } },
  { who: 'mithu', state: 'tiptoe', t0: B(30), t1: B(30, 2.7), p: travel(REED[0], REED[1], REED_RY) },
  { who: 'mithu', state: 'tiptoe', t0: B(30, 2.7), t1: B(31, 1.4), p: travel(REED[1], REED[2], REED_RY) },
  { who: 'mithu', state: 'tiptoe', t0: B(31, 1.4), t1: B(32), p: { ...travel(REED[2], REED[3], REED_RY), ry1: TICKLE_RY } },
  // 6d: leans down off the reed tip with the feather — ACHOO! — and is blown back to the bank
  { who: 'mithu', state: 'tickle', t0: B(32), t1: ACHOO, p: P(REED[3], TICKLE_RY, { lean: TICKLE_LEAN }) },
  { who: 'mithu', state: 'fly', t0: ACHOO, t1: ACHOO + 2.2, p: { ...travel(REED[3], TAP, TICKLE_RY), ry1: TAP_RY } },
  // 7: nods approvingly at the pea-sized dot; "Back teeth!", pointing with the datun; cheers the bubbles
  { who: 'mithu', state: 'idle', t0: ACHOO + 2.2, t1: PLIP, p: P(TAP, TAP_RY) },
  { who: 'mithu', state: 'talk', t0: PLIP, t1: B(35, 3), p: P(TAP, TAP_RY) },
  { who: 'mithu', state: 'idle', t0: B(35, 3), t1: B(38), p: P(TAP, TAP_RY) },
  { who: 'mithu', state: 'point', t0: B(38), t1: B(39), p: P(TAP, TAP_RY, { foot: 1 }) },
  { who: 'mithu', state: 'idle', t0: B(39), t1: B(41), p: P(TAP, TAP_RY) },
  { who: 'mithu', state: 'flap_cheer', t0: B(41), t1: B(41, 3), p: P(TAP, TAP_RY) },
  // 8a–8b: flies up and hovers at Bholu's mouth, the mirror under it ("Say aaah!"); 8c: back down, laughing
  { who: 'mithu', state: 'fly', t0: B(41, 3), t1: B(42, 1), p: { ...travel(TAP, HOVER, TAP_RY), ry1: HOVER_RY } },
  { who: 'mithu', state: 'hold_mirror', t0: B(42, 1), t1: B(44), p: P(HOVER, HOVER_RY, { hover: 1 }) },
  { who: 'mithu', state: 'fly', t0: B(44), t1: B(44, 2), p: { ...travel(HOVER, TAP, HOVER_RY), ry1: TAP_RY } },
  { who: 'mithu', state: 'laugh', t0: B(44, 2), t1: B(46), p: P(TAP, TAP_RY) },
];

const MUNNI: Track[] = [
  // 5a: points up at the squawking parrot as he swoops in, then listens
  { who: 'munni', state: 'idle', t0: B(21), t1: B(21, 2), p: P(MUNNI_MARK, MUNNI_RY) },
  { who: 'munni', state: 'point', t0: B(21, 2), t1: B(22, 3), p: P(MUNNI_MARK, MUNNI_RY + 0.25) },
  { who: 'munni', state: 'idle', t0: B(22, 3), t1: B(24, 2), p: P(MUNNI_MARK, MUNNI_RY) },
  // 5b → 6a: brings the brush over and hands it to him (the hand-over is at B(26))
  { who: 'munni', state: 'walk', t0: B(24, 2), t1: B(25, 1), p: { ...travel(MUNNI_MARK, GIVE6, MUNNI_RY), ry1: GIVE_RY } },
  { who: 'munni', state: 'give', t0: B(25, 1), t1: B(26, 1), p: P(GIVE6, GIVE_RY) },
  // 6a: watches him hide it, unimpressed; 6b: the splash
  { who: 'munni', state: 'idle', t0: B(26, 1), t1: SPLASH6 - 0.15, p: P(GIVE6, GIVE_RY, { wince: 0.6 }) },
  { who: 'munni', state: 'shocked', t0: SPLASH6 - 0.15, t1: B(30), p: P(GIVE6, GIVE_RY) },
  // 6c: goes and picks up the brush he dropped, and watches the pond
  { who: 'munni', state: 'walk', t0: B(30), t1: PICK_T0, p: { ...travel(GIVE6, PICK, Math.atan2(PICK.x - GIVE6.x, PICK.z - GIVE6.z)), ry1: PICK_RY } },
  { who: 'munni', state: 'pick_up', t0: PICK_T0, t1: PICK_T0 + PICK_DUR, p: P(PICK, PICK_RY) },
  { who: 'munni', state: 'idle', t0: PICK_T0 + PICK_DUR, t1: B(31, 2), p: P(PICK, PICK_RY) },
  { who: 'munni', state: 'idle', t0: B(31, 2), t1: B(32), p: P(PICK, PICK_RY + 1.3) }, // starts turning back
  // 6d: back round to his right side before he lands; giggles at the sheepish, dripping buffalo
  { who: 'munni', state: 'walk', t0: B(32), t1: B(33), p: { ...travel(PICK, GIVE34, Math.atan2(GIVE34.x - PICK.x, GIVE34.z - PICK.z) + TAU), ry1: GIVE_RY + TAU } },
  { who: 'munni', state: 'idle', t0: B(33), t1: LANDED - 0.2, p: P(GIVE34, GIVE_RY + TAU) },
  { who: 'munni', state: 'giggle', t0: LANDED - 0.2, t1: B(33, 3.6), p: P(GIVE34, GIVE_RY + TAU) },
  // 7, bar 34: holds the brush out to him; then skips to the front of him with the tube and squeezes (bar 35)
  { who: 'munni', state: 'give', t0: B(33, 3.6), t1: HAND34 + 0.1, p: P(GIVE34, GIVE_RY + TAU) },
  { who: 'munni', state: 'walk', t0: HAND34 + 0.1, t1: SQZ_T0, p: { ...travel(GIVE34, SQUEEZE, GIVE_RY + TAU, { skip: 0.8 }), ry1: SQUEEZE_RY + TAU } },
  { who: 'munni', state: 'squeeze', t0: SQZ_T0, t1: SQZ_T0 + SQZ_DUR, p: P(SQUEEZE, SQUEEZE_RY + TAU, { at: (PLIP - SQZ_T0) / SQZ_DUR, lift: SQUEEZE_LIFT }) },
  { who: 'munni', state: 'idle', t0: SQZ_T0 + SQZ_DUR, t1: B(36), p: P(SQUEEZE, SQUEEZE_RY + TAU) },
  // bars 36–41: steps back out of the way and watches; cheers the bubbles
  { who: 'munni', state: 'walk', t0: B(36), t1: B(36, 3), p: { ...travel(SQUEEZE, WATCH, SQUEEZE_RY + TAU), ry1: WATCH_RY + TAU } },
  { who: 'munni', state: 'idle', t0: B(36, 3), t1: B(41), p: P(WATCH, WATCH_RY + TAU) },
  { who: 'munni', state: 'cheer', t0: B(41), t1: B(42), p: P(WATCH, WATCH_RY + TAU) },
  // 8: watches the mirror; winces at the EWWW; the foam blast hits her (bar 44) and she giggles, covered in foam
  { who: 'munni', state: 'idle', t0: B(42), t1: B(43, 1), p: P(WATCH, WATCH_RY + TAU) },
  { who: 'munni', state: 'idle', t0: B(43, 1), t1: B(44), p: P(WATCH, WATCH_RY + TAU, { wince: 1 }) },
  { who: 'munni', state: 'shocked', t0: B(44), t1: GIGGLE8, p: P(WATCH, WATCH_RY + TAU) },
  { who: 'munni', state: 'giggle', t0: GIGGLE8, t1: B(46), p: P(WATCH, WATCH_RY + TAU) },
];

/** Every Act 2 track. */
export const ACT2_TRACKS: Track[] = [...BHOLU, ...MITHU, ...MUNNI];

// ============================================================================================ props

export const ACT2_HOLDS: Hold[] = [
  // Bholu's toothbrush: Munni brings it (5b), hands it over at 6a's first beat; he hides it, drops it on the bank
  // as he flops in; she picks it up (6c) and hands it back on bar 34
  { prop: 'brush', who: 'munni', anchor: 'handR', t: B(24, 2) },
  { prop: 'brush', who: 'bholu', anchor: 'hoofGripR', t: B(26) },
  { prop: 'brush', who: 'world', anchor: 'brushBank', t: DROP_T },
  { prop: 'brush', who: 'munni', anchor: 'handR', t: PICK_T },
  { prop: 'brush', who: 'bholu', anchor: 'hoofGripR', t: HAND34 },
  // Mithu's tools (5b): the datun up in his foot (a bar after the squawk), then into his beak as the tiny brush
  // takes its place (two bars after); the brush is tucked away as he hops down; the datun goes as he sets off
  // for the reed and comes back for "Back teeth!"
  { prop: 'datun', who: 'mithu', anchor: 'footR', t: B(23, 2) },
  { prop: 'datun', who: 'mithu', anchor: 'beak', t: B(25) - 0.6 },
  { prop: 'miniBrush', who: 'mithu', anchor: 'footR', t: B(25) - 0.35 },
  { prop: 'miniBrush', who: 'world', anchor: 'hidden', t: B(26) },
  { prop: 'datun', who: 'world', anchor: 'hidden', t: B(29, 2) },
  { prop: 'datun', who: 'mithu', anchor: 'footR', t: B(37, 3) },
  { prop: 'datun', who: 'world', anchor: 'hidden', t: B(41, 3) },
  // the tickling feather (6c–6d), blown away by the ACHOO
  { prop: 'feather', who: 'mithu', anchor: 'beak', t: B(31, 2) },
  { prop: 'feather', who: 'world', anchor: 'hidden', t: ACHOO + 0.1 },
  // the tube (bar 35) and the pea-sized dot: out of the nozzle just before the plip, onto the bristles on it
  { prop: 'tube', who: 'munni', anchor: 'handL', t: HAND34 + 0.1 },
  { prop: 'tube', who: 'world', anchor: 'hidden', t: B(36, 1) },
  { prop: 'paste', who: 'world', anchor: 'hidden', t: B(21) },
  { prop: 'paste', who: 'world', anchor: 'tube', t: PLIP - 0.45 },
  { prop: 'paste', who: 'world', anchor: 'brush', t: PLIP - HANDOFF },
  { prop: 'paste', who: 'world', anchor: 'hidden', t: B(37) }, // brushed into foam
  // the mirror (8a–8b)
  { prop: 'mirror', who: 'mithu', anchor: 'footR', t: B(41, 3) + 0.1 },
  { prop: 'mirror', who: 'world', anchor: 'hidden', t: B(44, 2) },
];

// ============================================================================================ teeth

/** Bholu's teeth across scene 7: the fronts brighten 0 → 0.7 as he brushes; the backs barely (the mirror shows them). */
export const ACT2_TEETH: TeethKey[] = [
  { t: B(36), front: 0, back: 0 },
  { t: B(42), front: 0.7, back: 0.12 },
];

// ============================================================================================ cameras

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);
type Frame = Omit<View, 'shot'>;
const dolly = (p0: THREE.Vector3, p1: THREE.Vector3, t0: THREE.Vector3, t1: THREE.Vector3, k: number, fov: number, bokeh: number, focus?: THREE.Vector3): Frame => {
  const target = lerpV(t0, t1, k);
  return { pos: lerpV(p0, p1, k), target, fov, focus: (focus ?? target).clone(), bokeh };
};
/** Bholu's facing on the wallow (+Z turned by WALLOW_RY) and his left (the camera's right). */
const FWD = V(Math.sin(WALLOW_RY), 0, Math.cos(WALLOW_RY));
const LEFT = V(Math.cos(WALLOW_RY), 0, -Math.sin(WALLOW_RY));
const BRISTLES = V(0.182, 0.9, -1.552);
const NOSE_HIDDEN = V(0.3, -0.03, -4.5);

/** The shot cameras 5a…8c (exported for the tests). */
export const ACT2_CAMS: Readonly<Record<string, ShotCam>> = {
  // 5a: low on the bank, looking up over the pond: Mithu swoops in from the left in an arc onto Bholu's horn
  '5a': (k, _l, a) => {
    const t = lerpV(a.mithu, a.bholuHead, 0.25);
    return { ...dolly(V(-0.6, 0.8, 1.6), V(-0.2, 0.9, 1.2), t, t, k, 42, 0.4), focus: a.mithu.clone() };
  },
  // 5b: Mithu talking on Bholu's horn (upper right), Bholu's face below him
  '5b': (k, _l, a) => {
    const t = lerpV(a.mithuHead, a.bholuMouth, 0.55);
    return { ...dolly(t.clone().add(V(0.15, 0.1, 2.9)), t.clone().add(V(0.1, 0.06, 2.5)), t, t, k, 34, 1.0), focus: lerpV(a.mithuHead, a.bholuHead, 0.5) };
  },
  // 6a: medium on the three: the hand-over, the brush hidden behind his back, the whistle; Mithu tapping his foot
  '6a': (k) => dolly(V(0.55, 1.25, 1.55), V(0.5, 1.2, 1.25), V(0.35, 0.75, -1.9), V(0.35, 0.78, -1.95), k, 38, 0.6, V(0.45, 0.95, -2.0)),
  // 6b: wide from the bank, a little up: the backflop out over the shallows and the big splash
  '6b': (k, _l, a) => dolly(V(2.7, 1.7, 1.3), V(2.5, 1.6, 1.05), V(0.45, 0.35, -3.6), V(0.35, 0.1, -4.4), k, 42, 0.35, a.bholuHead),
  // 6c: at the water line: his eyes and nostrils, darting; Mithu tiptoeing down the reed on the right
  '6c': (k, _l, a) => dolly(V(-0.6, 0.12, -3.15), V(-0.45, 0.08, -3.35), V(0.6, 0.14, -4.3), V(0.5, 0.08, -4.4), k, 44, 0.8, lerpV(NOSE_HIDDEN, a.mithu, 0.35)),
  // 6d: close on the tickle, then pulling back and up with the ACHOO as he flies onto the bank
  '6d': (_k, l, a) => {
    const fly = Math.min(1, Math.max(0, (l * (B(34) - B(32)) - (SNEEZE_T0 + 0.35 * SNEEZE_DUR - B(32))) / (0.6 * SNEEZE_DUR)));
    const e = fly * fly * (3 - 2 * fly);
    return dolly(V(1.2, 0.25, -3.2), V(2.2, 1.45, 0.9), V(0.35, 0.02, -4.4), V(0.55, 0.75, -2.3), e, 36 + 6 * e, 0.8 - 0.4 * e, a.bholuHead);
  },
  // 7a (bar 34): a two-shot from the front left: Munni holds the brush out, he reluctantly takes it
  '7a': (k) => dolly(V(-0.55, 1.2, 0.75), V(-0.45, 1.15, 0.55), V(0.1, 0.85, -1.85), V(0.1, 0.85, -1.85), k, 34, 0.8, V(0.0, 0.8, -1.85)),
  // 7b (bar 35): close on the brush from his left: the tube, the pea-sized dot, the bounce; Mithu nodding
  '7b': (k) => dolly(BRISTLES.clone().add(V(0.8, 0.38, 0.25)), BRISTLES.clone().add(V(0.68, 0.32, 0.2)), BRISTLES.clone(), BRISTLES.clone(), k, 30, 1.6),
  // 7c (bars 36–37): close-up, little circles on the front teeth, the foam starting
  '7c': (k, _l, a) => {
    const m = a.bholuMouth.clone();
    return { ...dolly(m.clone().addScaledVector(FWD, 1.15).add(V(0, 0.06, 0)), m.clone().addScaledVector(FWD, 0.95).add(V(0, 0.04, 0)), m, m, k, 30, 1.5), focus: m.clone() };
  },
  // 7d (bar 38): low behind Mithu on the bank, pointing the datun up at the back teeth ("Back teeth!")
  '7d': (k, _l, a) => dolly(V(2.3, 0.55, 0.6), V(2.15, 0.53, 0.45), lerpV(a.mithuHead, a.bholuMouth, 0.3), lerpV(a.mithuHead, a.bholuMouth, 0.35), k, 40, 0.9, a.mithuHead),
  // 7e (bars 39–40): close from his left: the other side, then the tongue and the funny face
  '7e': (k, _l, a) => {
    const m = a.bholuMouth.clone();
    return { ...dolly(m.clone().addScaledVector(FWD, 0.95).addScaledVector(LEFT, 0.55).add(V(0, 0.05, 0)), m.clone().addScaledVector(FWD, 0.85).addScaledVector(LEFT, 0.45).add(V(0, 0.04, 0)), m, m, k, 30, 1.5), focus: m.clone() };
  },
  // 7f (bar 41): medium: the bubbles start filling the screen, Munni cheering, Mithu flapping
  '7f': (k) => dolly(V(0.85, 1.35, 1.7), V(0.8, 1.32, 1.5), V(0.25, 0.85, -1.8), V(0.25, 0.85, -1.8), k, 38, 0.6, V(0.4, 1.0, -1.9)),
  // 8a (bar 42): side two-shot: Mithu hovering at the open mouth with the mirror ("Say aaah!")
  '8a': (k, _l, a) => {
    const t = lerpV(a.mithuHead, a.bholuMouth, 0.5);
    return { ...dolly(t.clone().addScaledVector(LEFT, 1.2).addScaledVector(FWD, 0.15).add(V(0, 0.4, 0)), t.clone().addScaledVector(LEFT, 1.0).addScaledVector(FWD, 0.12).add(V(0, 0.36, 0)), t, t, k, 28, 1.4), focus: a.bholuMouth.clone() };
  },
  // 8b (bar 43): past Mithu's shoulder, low, up into the open mouth over the mirror: the back teeth still yellow;
  // pulling back for the EWWW. (The mirror is clay, not a real reflector, so the shot looks where it looks.)
  '8b': (k, _l, a) => {
    const m = a.bholuMouth.clone();
    const near = m.clone().addScaledVector(FWD, 0.3).addScaledVector(LEFT, 0.6).add(V(0, -0.16, 0));
    const far = m.clone().addScaledVector(FWD, 0.95).addScaledVector(LEFT, 0.95).add(V(0, 0.05, 0));
    return { ...dolly(near, far, m, a.bholuHead.clone().lerp(m, 0.6), k, 40 - 6 * k, 1.2), focus: m.clone() };
  },
  // 8c (bars 44–46): two-shot: he bursts out laughing, the foam blasts onto Munni, she giggles
  '8c': (k, _l, a) => {
    const t = lerpV(a.bholuHead, a.munniHead, 0.5).add(V(0, -0.25, 0));
    return { ...dolly(t.clone().add(V(0.2, 0.25, 2.5)), t.clone().add(V(0.15, 0.2, 2.2)), t, t, k, 36, 0.8), focus: lerpV(a.bholuMouth, a.munniHead, 0.5) };
  },
};

// ============================================================================================ register

registerTracks(ACT2_TRACKS);
registerSpots({ brushBank: { pos: BRUSH_BANK.pos, rot: BRUSH_BANK.rot } });
registerHolds(ACT2_HOLDS);
registerTeeth(ACT2_TEETH);
registerShotCams(ACT2_CAMS);

/** For the tests: Act 2's cue times. */
export const ACT2_TIMES = Object.freeze({ SQUAWK1, SQUAWK2, WHISTLE, SPLASH6, ACHOO, PLIP, DIVE_T0, DROP_T, SNEEZE_T0, LANDED, PICK_T, HAND34, BEAT, WATER_Y });
