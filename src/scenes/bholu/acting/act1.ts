// ACT 1, scenes 1–4 (spec §8): the stinky yawn (cold open), the village morning, "Wake up, Bholu!" and the
// stink explosion. Tracks, Munni's lota and the shot cameras 1a…4b. Registered on import.
//
// ONE PERFORMANCE, REPLAYED. The yawn, the stink cloud, the fly's faint and Munni's double-take are written once,
// in scene 1's time (bars 0–3). Scene 4a (bars 16–19) replays them through REPLAYS (timemap.ts) at
// t − YAWN_OFFSET; the camera, the ducks, the frog, the lotus and the shockwave run on real film time.
// From B(19) Bholu and Munni run on their own scene-4 tracks; the fly holds its last faint_drop pose on its pad
// (it has no track again until scene 12).
//
// CONTINUITY SHADOW. Bholu's and Munni's scene-1 tracks are also registered shifted by YAWN_OFFSET (generated
// from the same list, never re-authored). Their lead-in (from B(15), "oh no, oh no!") is what scene 3c shows of
// the yawn starting; inside the replay window they are masked by the replay; at B(19) they are what the scene-4
// tracks crossfade from, so the hand-over from the replay is seamless. The fly has no shadow (spec §5: never a
// second animation of the fly): it is held on its pad by its single faint_drop.
//
// STAGING (world metres; the cameras look from the land, +Z, toward the pond, −Z; the sun is front-left):
// - Bholu yawns on his wallow PLACES.bankMud facing the camera side (ry −0.3, a little toward Munni); he sleeps
//   and wakes in the pond at PLACES.pondSwim, the water at his mouth, then wades out to the wallow in 3c.
// - Munni's mark for the yawn is MUNNI_MARK, left of him, facing him. She splashes him from the bank in 3a.
// - The fly zips in from the right through the cloud by his mouth, reels out over the water, spins dizzy for a
//   beat above and short of PLACES.lilyFly, and drops onto it.
import * as THREE from 'three';
import { B, BEAT, SFX } from '../score';
import { PLACES, WATER_Y, heightAt } from '../world';
import { registerHolds, registerSpots, type Hold } from '../props';
import { registerShotCams, type CamAnchors, type ShotCam, type View } from '../film';
import { registerTracks, type Track } from './tracks';
import { MUNNI_SET_DOWN_LOTA } from './states';
import { registerReplays } from './timemap';

/** Scene 4a replays scene 1's yawn this much later (16 bars, 40 s). */
export const YAWN_OFFSET = B(16);

// ============================================================================================ marks

type XYZ = { x: number; y: number; z: number };
const ground = (x: number, z: number): XYZ => ({ x, y: heightAt(x, z), z });
const P = (m: XYZ, ry: number, extra: Record<string, number> = {}) => ({ x: m.x, y: m.y, z: m.z, ry, ...extra });
const travel = (a: XYZ, b: XYZ, ry: number, extra: Record<string, number> = {}) => ({ ...P(a, ry, extra), x1: b.x, y1: b.y, z1: b.z });

/** Bholu's wallow, where he yawns (scenes 1, 3c, 4). */
const WALLOW: XYZ = { x: PLACES.bankMud.x, y: PLACES.bankMud.y, z: PLACES.bankMud.z };
const WALLOW_RY = -0.3;
/** Asleep in the pond: the water at his mouth, only the head (and the top of his back) out. */
const ASLEEP: XYZ = { x: PLACES.pondSwim.x, y: WATER_Y - 0.62, z: PLACES.pondSwim.z };
/** Standing up in the pond for the proud grin: chest out of the water. */
const WADING: XYZ = { ...ASLEEP, y: WATER_Y - 0.48 };
/** The shallows on his way out (3c). */
const SHALLOWS: XYZ = { x: 0.47, y: heightAt(0.47, -3.7) - 0.07, z: -3.7 };

/** Munni's mark for the yawn (scenes 1, 3c, 4): left of Bholu, facing him. */
const MUNNI_MARK = ground(-0.8, -1.95);
const MUNNI_RY = 1.04;
/** Where she throws the first splash from (the foot of the path) and the second (the water's edge). */
const SPLASH1 = ground(PLACES.munniPath.x + 0.15, PLACES.munniPath.z - 0.15);
const SPLASH2 = ground(-0.6, -3.1);
const RY_SPLASH1 = 2.56;
const RY_SPLASH2 = 2.52;

/** The fly's path in scene 1: in from the right, through the cloud by his mouth, the dizzy spin over the water
 * (toward the pad, so the faint is a fall more than a fling), the pad. */
const FLY_IN: XYZ = { x: 3.6, y: 1.5, z: -1.5 };
const FLY_CLOUD: XYZ = { x: 0.75, y: 1.2, z: -1.2 };
const FLY_DIZZY: XYZ = { x: 1.45, y: 1.4, z: -3.0 };
const FLY_PAD: XYZ = { x: PLACES.lilyFly.x, y: PLACES.lilyFly.y + 0.03, z: PLACES.lilyFly.z };
const FLY_RY = -Math.PI / 2;
const DIZZY_R = 0.12;

// ============================================================================================ times

/** Scene 1's yawn starts this long before bar 0 (so scene 3c shows it begin on "oh no, oh no!", bar 15). */
const YAWN_LEAD = B(16) - B(15);
/** The yawn track's length: the mouth is fully open just after the stink (bar 1). */
const YAWN_DUR = 13.9;
const [STINK] = SFX.stink;
const [BUZZ] = SFX.buzz;
const [FAINT] = SFX.faint;
const [BONK] = SFX.bonk;
/** The fly starts in off-frame a moment before its buzz is heard. */
const FLY_T0 = BUZZ.t - 0.325;
/** faint_drop lands at 0.6 of its length: on the bonk, ending on the bar line (bar 2). */
const DROP_T1 = B(2);
const DROP_T0 = (BONK.t - 0.6 * DROP_T1) / 0.4;
/** One beat of dizzy spin before the drop (the faint SFX, the X-eyes, falls inside it). */
const DIZZY_T0 = DROP_T0 - BEAT;
/** Into the cloud, then reeling out of it. */
const CLOUD_T = DIZZY_T0 - 0.35;

/** Munni's lota set-down (3a, after the second splash): set_down is lowest at half its length. */
const SET_DOWN_T0 = B(10, 2);
const SET_DOWN_DUR = 1.4;
const LOTA_DOWN_T = SET_DOWN_T0 + SET_DOWN_DUR / 2;

const SPLASHES = SFX.splash.filter((e) => e.t >= B(7) && e.t < B(11)).map((e) => e.t);
const QUACKS4 = SFX.quack.filter((e) => e.t >= B(16) && e.t < B(21)).map((e) => e.t);
const CROAK4 = SFX.croak.find((e) => e.t >= B(16) && e.t < B(21))!.t;
/** The scene-2 snores: one breath per snore, breathing out (the bubble grows) as each one sounds. */
const SNORE_PERIOD = SFX.snore[1].t - SFX.snore[0].t;
const SLEEP_T0 = B(3) + ((((SFX.snore[0].t - SNORE_PERIOD / 2 - B(3)) % SNORE_PERIOD) + SNORE_PERIOD) % SNORE_PERIOD);

// ============================================================================================ scene 1 (the take)

/** The yawn, as written: scene 1 time. Bholu's and Munni's tracks are also shadowed at +YAWN_OFFSET. */
const TAKE_BHOLU: Track[] = [{ who: 'bholu', state: 'yawning', t0: -YAWN_LEAD, t1: -YAWN_LEAD + YAWN_DUR, p: P(WALLOW, WALLOW_RY) }];
const TAKE_MUNNI: Track[] = [
  // her eyes go wide as his mouth opens ("oh no, oh no!"), then the double-take with the bubble (1c)
  { who: 'munni', state: 'idle', t0: -YAWN_LEAD, t1: B(2), p: P(MUNNI_MARK, MUNNI_RY, { alarm: 1 }) },
  { who: 'munni', state: 'shocked', t0: B(2), t1: B(3), p: P(MUNNI_MARK, MUNNI_RY, { cheeks: 1 }) },
];
const TAKE_FLY: Track[] = [
  { who: 'fly', state: 'buzz', t0: FLY_T0, t1: CLOUD_T, p: travel(FLY_IN, FLY_CLOUD, FLY_RY) },
  { who: 'fly', state: 'buzz', t0: CLOUD_T, t1: DIZZY_T0, p: travel(FLY_CLOUD, FLY_DIZZY, FLY_RY - 0.6) },
  { who: 'fly', state: 'dizzy_spin', t0: DIZZY_T0, t1: DROP_T0, p: P(FLY_DIZZY, FLY_RY - 0.6, { r: DIZZY_R }) },
  { who: 'fly', state: 'faint_drop', t0: DROP_T0, t1: DROP_T1, p: travel(FLY_DIZZY, FLY_PAD, FLY_RY - 0.6) },
];
const shift = (list: Track[], dt: number): Track[] => list.map((tr) => ({ ...tr, t0: tr.t0 + dt, t1: tr.t1 + dt }));

// ============================================================================================ scene 2

const DUCK_DAWN: [XYZ, XYZ, number][] = [
  [{ x: -1.2, y: WATER_Y, z: -6.6 }, { x: -1.6, y: WATER_Y, z: -6.3 }, -0.93],
  [{ x: -0.3, y: WATER_Y, z: -7.3 }, { x: 0.2, y: WATER_Y, z: -7.0 }, 1.03],
  [{ x: 0.9, y: WATER_Y, z: -6.9 }, { x: 1.3, y: WATER_Y, z: -6.5 }, 0.785],
];
/** Where each duck flees to in 4a: straight away from the yawn, across the pond (ry kept within π of its paddle). */
const DUCK_FLEE: [XYZ, number][] = [
  [{ x: -4.0, y: WATER_Y, z: -10.7 }, -2.64],
  [{ x: -0.2, y: WATER_Y, z: -11.8 }, 3.22],
  [{ x: 2.1, y: WATER_Y, z: -11.2 }, 2.98],
];
const FROG_PAD: XYZ = { x: PLACES.lilyFrog.x, y: PLACES.lilyFrog.y, z: PLACES.lilyFrog.z };
const FROG_RY = 0.68;
const DUCKS = ['duck0', 'duck1', 'duck2'] as const;

const SCENE2: Track[] = [
  { who: 'bholu', state: 'sleeping', t0: SLEEP_T0, t1: B(7), p: P(ASLEEP, 0, { period: SNORE_PERIOD }) },
  ...DUCKS.map((who, i): Track => ({ who, state: 'paddle', t0: B(3), t1: B(7), p: travel(DUCK_DAWN[i][0], DUCK_DAWN[i][1], DUCK_DAWN[i][2]) })),
  { who: 'frog', state: 'idle', t0: B(3), t1: B(7), p: P(FROG_PAD, FROG_RY) },
];

// ============================================================================================ scene 3

const WALK_OUT = 1.8; // each half of the wade out: two strides of 0.9 s, so the gait carries over
const SCENE3: Track[] = [
  // 3a: wakes in stages — one eye after the first splash, the other after the second, then a confused blink
  { who: 'bholu', state: 'waking', t0: B(7), t1: B(7) + 13, p: P(ASLEEP, 0) },
  // 3b: stands up in the water, chest out, the proud grin (the instrumental bar)
  { who: 'bholu', state: 'proud_grin', t0: B(11), t1: B(12), p: P(WADING, 0) },
  // 3c: wades out to his wallow, stretches front legs, back legs, tail; then the yawn begins (the shadow, B(15))
  { who: 'bholu', state: 'walk', t0: B(12), t1: B(12) + WALK_OUT, p: travel(WADING, SHALLOWS, 0.1, { stride: 0.9 }) },
  { who: 'bholu', state: 'walk', t0: B(12) + WALK_OUT, t1: B(12) + 2 * WALK_OUT, p: travel(SHALLOWS, WALLOW, 0.09, { stride: 0.9 }) },
  { who: 'bholu', state: 'stretching', t0: B(12) + 2 * WALK_OUT, t1: B(15), p: P(WALLOW, WALLOW_RY) },

  // 3a: Munni arrives at the foot of the path swinging the lota (the first splash on the downbeat of bar 7),
  // skips down to the water's edge and splashes again on line 2
  { who: 'munni', state: 'splash', t0: SPLASHES[0] - 0.5, t1: SPLASHES[0] + 0.7, p: P(SPLASH1, RY_SPLASH1, { hit: 0.5 / 1.2 }) },
  { who: 'munni', state: 'idle', t0: SPLASHES[0] + 0.7, t1: B(7, 3), p: P(SPLASH1, RY_SPLASH1) },
  { who: 'munni', state: 'walk', t0: B(7, 3), t1: B(8, 3), p: travel(SPLASH1, SPLASH2, 1.96, { skip: 1 }) },
  { who: 'munni', state: 'splash', t0: SPLASHES[1] - 0.5, t1: SPLASHES[1] + 0.7, p: P(SPLASH2, RY_SPLASH2, { hit: 0.5 / 1.2 }) },
  { who: 'munni', state: 'idle', t0: SPLASHES[1] + 0.7, t1: SET_DOWN_T0, p: P(SPLASH2, RY_SPLASH2) },
  // she crouches and sets the lota down by her right foot (the hold moves to the bank at the bottom of it)
  { who: 'munni', state: 'set_down', t0: SET_DOWN_T0, t1: SET_DOWN_T0 + SET_DOWN_DUR, p: P(SPLASH2, RY_SPLASH2) },
  { who: 'munni', state: 'idle', t0: SET_DOWN_T0 + SET_DOWN_DUR, t1: B(11, 2), p: P(SPLASH2, RY_SPLASH2) },
  // 3b: "Smile, Bholu!" — and at the grin, a polite wince
  { who: 'munni', state: 'idle', t0: B(11, 2), t1: B(12, 1), p: P(SPLASH2, 1.2, { wince: 1 }) }, // the wince is for us: she turns to the camera
  // 3c: she steps back up to her mark as he wades out, and watches the stretch (her eyes go wide at B(15): shadow)
  { who: 'munni', state: 'idle', t0: B(12, 1), t1: B(12, 2), p: P(SPLASH2, 1.2) }, // turns, watching him come out
  { who: 'munni', state: 'walk', t0: B(12, 2), t1: B(13), p: travel(SPLASH2, MUNNI_MARK, -0.17, { skip: 0.3, ry1: 0.6 }) }, // turning as she arrives
  { who: 'munni', state: 'idle', t0: B(13), t1: B(15), p: P(MUNNI_MARK, MUNNI_RY) },
];

// ============================================================================================ scene 4

const SCENE4: Track[] = [
  // 4a (real time): the ducks flee quacking, the frog pinches its nose and dives (on the croak)
  ...DUCKS.map((who, i): Track => ({ who, state: 'paddle', t0: B(16), t1: QUACKS4[i], p: P(DUCK_DAWN[i][1], DUCK_DAWN[i][2]) })),
  ...DUCKS.map((who, i): Track => ({ who, state: 'flee', t0: QUACKS4[i], t1: QUACKS4[i] + 2.4, p: travel(DUCK_DAWN[i][1], DUCK_FLEE[i][0], DUCK_FLEE[i][1]) })),
  { who: 'frog', state: 'idle', t0: B(16), t1: CROAK4 - 0.8, p: P(FROG_PAD, FROG_RY) },
  { who: 'frog', state: 'hold_nose_dive', t0: CROAK4 - 0.8, t1: CROAK4 + 1.2, p: P(FROG_PAD, FROG_RY, { depth: 0.15 }) },
  // after the replay: Bholu shuts his mouth, then 4b sniffs his own breath and looks round ("…Who, me?")
  { who: 'bholu', state: 'idle', t0: B(19), t1: B(20), p: P(WALLOW, WALLOW_RY) },
  { who: 'bholu', state: 'sniff_confused', t0: B(20), t1: B(21), p: P(WALLOW, WALLOW_RY) },
  // Munni holds her nose, then nods hard after his "Who, me?"
  { who: 'munni', state: 'hold_nose', t0: B(19), t1: B(20, 2), p: P(MUNNI_MARK, MUNNI_RY) },
  { who: 'munni', state: 'hold_nose', t0: B(20, 2), t1: B(21), p: P(MUNNI_MARK, MUNNI_RY, { nod: 1 }) },
];

/** Every Act 1 track (scene 1's take, its shadow at +YAWN_OFFSET, scenes 2–4). */
export const ACT1_TRACKS: Track[] = [
  ...TAKE_BHOLU,
  ...TAKE_MUNNI,
  ...TAKE_FLY,
  ...shift(TAKE_BHOLU, YAWN_OFFSET),
  ...shift(TAKE_MUNNI, YAWN_OFFSET),
  ...SCENE2,
  ...SCENE3,
  ...SCENE4,
];

// ============================================================================================ Munni's lota

/** The lota set down on the bank by the water's edge (where it sits in scenes 1 and 4 too): exactly where her
 * hand puts it at the bottom of set_down (MUNNI_SET_DOWN_LOTA in her root frame), stood upright. */
const LOTA_SPOT = (() => {
  const [lx, , lz] = MUNNI_SET_DOWN_LOTA.pos;
  const c = Math.cos(RY_SPLASH2);
  const sn = Math.sin(RY_SPLASH2);
  const x = SPLASH2.x + lx * c + lz * sn;
  const z = SPLASH2.z - lx * sn + lz * c;
  return { x, y: heightAt(x, z), z, ry: RY_SPLASH2 + MUNNI_SET_DOWN_LOTA.rotY };
})();
export const ACT1_HOLDS: Hold[] = [
  { prop: 'lota', who: 'world', anchor: 'lotaBank', t: -100 }, // the cold open: already on the bank
  { prop: 'lota', who: 'world', anchor: 'hidden', t: B(3) }, // earlier that morning: not brought yet
  { prop: 'lota', who: 'munni', anchor: 'handR', t: B(6) }, // she carries it down the path (off stage)
  { prop: 'lota', who: 'world', anchor: 'lotaBank', t: LOTA_DOWN_T }, // set down at the bottom of her crouch
];

// ============================================================================================ cameras

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);
type Frame = Omit<View, 'shot'>;
/** A camera dollying from (p0, t0) to (p1, t1) by k, focusing on `focus`. */
const dolly = (p0: THREE.Vector3, p1: THREE.Vector3, t0: THREE.Vector3, t1: THREE.Vector3, k: number, fov: number, bokeh: number, focus?: THREE.Vector3): Frame => {
  const target = lerpV(t0, t1, k);
  return { pos: lerpV(p0, p1, k), target, fov, focus: (focus ?? target).clone(), bokeh };
};

// Bholu's face asleep in the pond and Munni's on her mark, from the staging above (the other framings were set
// by eye at 1920×1080 against the same marks).
const SLEEP_FACE = V(ASLEEP.x, WATER_Y + 0.12, ASLEEP.z + 1.0);
const MUNNI_FACE = V(MUNNI_MARK.x, MUNNI_MARK.y + 1.02, MUNNI_MARK.z);

/** The shot cameras 1a…4b (exported for the tests). */
export const ACT1_CAMS: Readonly<Record<string, ShotCam>> = {
  // 1a: medium close-up, slightly low and to his left: the slow, wide yawn, the dirty teeth
  '1a': (k) => dolly(V(0.8, 1.02, 0.8), V(0.72, 1.0, 0.45), V(0.42, 1.03, -1.6), V(0.42, 1.0, -1.6), k, 32, 1.4),
  // 1b: three-quarter from the front right: his face on the left, the pad behind his shoulder on the right; the
  // fly zips in from the right, spins at the cloud's edge and drops onto the pad; the frame eases down with it
  '1b': (k, _l, a: CamAnchors) => dolly(V(1.5, 1.3, 1.2), V(1.4, 1.2, 0.85), V(0.75, 0.85, -2.4), V(0.95, 0.6, -2.8), k, 34, 1.0, a.fly),
  // 1c: Munni's double-take, close, a little to her right (toward the camera side)
  '1c': (k) => dolly(MUNNI_FACE.clone().add(V(0.42, 0.03, 1.4)), MUNNI_FACE.clone().add(V(0.36, 0.02, 1.2)), MUNNI_FACE.clone().add(V(0, -0.12, 0)), MUNNI_FACE.clone().add(V(0, -0.1, 0)), k, 30, 1.5),
  // 2a (after the rewind, under "Earlier that morning…"): the pond at dawn, high and wide
  '2a': (k) => dolly(V(-2.6, 2.4, 2.6), V(-2.4, 2.3, 2.2), V(0.6, 0.0, -6.2), V(0.5, 0.0, -6.2), k, 40, 0.3),
  // 2b: sunrise: the sun disc just clear of the roof on the left, the rooster crowing on the parapet beside it,
  // the fields beyond; a slow crane down, so the sun visibly lifts over the roofline (it climbs too, dayAt)
  '2b': (k) => {
    const roof = V(PLACES.roosterRoof.x, PLACES.roosterRoof.y + 0.25, PLACES.roosterRoof.z);
    return dolly(V(-4.3, 3.35, -1.8), V(-4.45, 3.05, -1.95), V(-12.0, 3.75, 4.54), V(-12.1, 3.6, 4.4), k, 40, 0.3, roof);
  },
  // 2c: low over the water, a slow push in on Bholu asleep; the ducks paddle behind him, the frog on its pad left
  '2c': (k) => dolly(V(1.15, 0.42, -1.8), V(0.75, 0.25, -3.0), SLEEP_FACE.clone().add(V(-0.3, 0.05, -0.6)), SLEEP_FACE.clone().add(V(-0.05, 0.02, -0.25)), k, 34, 1.2, SLEEP_FACE),
  // 3a: from the bank on his left: Munni (left) splashing from the bank, Bholu (right) waking in the water
  '3a': (k, _l, a) => dolly(V(2.9, 1.15, -2.0), V(2.3, 0.85, -2.6), V(-0.45, 0.35, -4.1), V(-0.35, 0.22, -4.3), k, 36, 0.8, lerpV(a.munniHead, SLEEP_FACE, 0.55 + 0.45 * k)),
  // 3b: a two-shot from the bank: the proud grin in the water, Munni (left, in profile) wincing
  '3b': (k) => dolly(V(1.15, 0.95, -0.9), V(1.0, 0.9, -1.2), V(-0.1, 0.55, -4.0), V(-0.05, 0.55, -4.0), k, 32, 0.8, V(0.3, 0.45, -4.3)),
  // 3c: from the land, medium-wide: he wades out toward us and stretches; she steps back to her mark
  '3c': (k, _l, a) => dolly(V(1.55, 1.3, 2.6), V(1.05, 1.1, 1.1), V(0.1, 0.75, -3.6), V(-0.05, 0.8, -2.2), k, 36, 0.7, lerpV(a.bholuHead, a.munniHead, 0.3)),
  // 4a: the wide angle on the same yawn, from left of centre (so the cloud never hides Munni, and the pad shows
  // right of Bholu): craning up and back as the shockwave rolls across the pond
  '4a': (k, _l, a) => dolly(V(0.3, 2.3, 1.5), V(0.5, 3.2, 3.2), V(0.4, 0.1, -5.0), V(0.2, 0.0, -5.6), k, 40, 0.35, a.bholuHead),
  // 4b: a close two-shot: Bholu sniffing his own breath, cross-eyed; Munni holding her nose, nodding
  '4b': (k) => dolly(V(0.15, 1.05, 0.95), V(0.1, 1.0, 0.75), V(-0.2, 0.9, -1.6), V(-0.22, 0.9, -1.6), k, 32, 1.0, V(0.2, 0.95, -1.5)),
};

// ============================================================================================ register

registerTracks(ACT1_TRACKS);
registerSpots({ lotaBank: { pos: [LOTA_SPOT.x, LOTA_SPOT.y, LOTA_SPOT.z], rot: [0, LOTA_SPOT.ry, 0] } });
registerHolds(ACT1_HOLDS);
registerReplays([{ performers: ['bholu', 'munni', 'fly'], fx: ['stinkCloud', 'faintStars'], t0: B(16), t1: B(19), offset: YAWN_OFFSET }]);
registerShotCams(ACT1_CAMS);

/** For the tests: the scene-1 take's times. */
export const ACT1_TIMES = Object.freeze({ STINK: STINK.t, BUZZ: BUZZ.t, FAINT: FAINT.t, BONK: BONK.t, DROP_T0, DROP_T1, BEAT });
