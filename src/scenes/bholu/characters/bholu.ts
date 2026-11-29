// BHOLU: the star, a chibi cartoon water buffalo (spec §6). A cartoon animal, not a human in a suit: he walks
// and swims on four legs, sits on his haunches like a dog or bear, and uses his front hooves like hands. They
// stay cloven buffalo hooves (no fingers); the fetlock and hoof joints flex so a hoof can grip a toothbrush.
//
// Sculpting: every soft part (body + legs, head, chin, ears, tail, hooves) is a signed-distance field built
// from smooth-unioned ellipsoids and tapered capsules, with a faint thumbprint wobble, meshed once with
// surface nets and every vertex projected onto the exact surface (normals from the field gradient). So each
// part is one seamless clay form. The body is a single skinned mesh over the spine and leg bones, so the
// legs bend out of the barrel without seams. Horns are swept tubes with growth ridges. Colours are painted
// per vertex from PAL (dark nose pad, nostrils, pale chin, forelock, paler stockings, gentle mottling). The sculpting kit itself
// (fields, surface nets, skin weights) lives in sculpt.ts, shared with the rest of the cast.
//
// Local space: origin on the ground under the middle of the body, +Y up, +Z forward (he faces +Z), +X is his
// own left. Scale: about 1.45 tall to the horn tips standing; the head is ~40% of that.
// The sculpted vertex data is computed once per module (pure numbers, not GPU objects); every build makes its
// own geometries and materials, so disposing one Bholu never touches another.
import * as THREE from 'three';
import { clamp, sm } from '../../chaiwala/util';
import { PAL, clay } from '../look';
import { makeCharacter, type Character, type FaceControls, type Pose, type Vec3 } from './character';
import { buildFace } from './face';
import {
  cap,
  ell,
  geoOf,
  lump,
  meshOf,
  minY,
  mottled,
  sculpt,
  skinnedOf,
  skinWeights,
  smax,
  smin,
  squashOnce,
  surfaceAlong,
  bez,
  type Field,
  type Sculpt,
  type SkinBone,
  type SkinData,
} from './sculpt';

const LEGS = ['FL', 'FR', 'BL', 'BR'] as const;
const LEG_PARTS = ['upper', 'lower', 'fetlock', 'hoof'] as const;

/** Every joint of Bholu's rig (spec §6 body plan). A future GLB rig maps its bones to these names. */
export const BHOLU_JOINTS: readonly string[] = [
  'hips',
  'spine1',
  'spine2',
  'neck',
  'head',
  'jaw',
  'earL',
  'earR',
  'tail',
  ...LEGS.flatMap((l) => LEG_PARTS.map((p) => `leg${l}_${p}`)),
];

/**
 * Sitting on his haunches like a dog or a bear: the rump down, the hind legs folded forward with the hooves
 * flat on the ground, the body upright and the front legs up and free in front of his chest, hooves curled
 * as if holding something. The head is levelled back to look ahead.
 */
export const SIT_POSE: Pose = {
  root: { pos: [0, -0.3, 0.12], rotY: 0 },
  joints: {
    hips: [-1.05, 0, 0],
    spine1: [-0.1, 0, 0],
    spine2: [-0.1, 0, 0],
    neck: [0.62, 0, 0],
    head: [0.6, 0, 0],
    tail: [-0.9, 0, 0],
    legBL_upper: [-0.55, 0, 0.14],
    legBR_upper: [-0.55, 0, -0.14],
    legBL_lower: [1.6, 0, 0],
    legBR_lower: [1.6, 0, 0],
    legFL_upper: [0.25, 0, -0.12],
    legFR_upper: [0.25, 0, 0.12],
    legFL_lower: [-1.35, 0, 0],
    legFR_lower: [-1.35, 0, 0],
    legFL_fetlock: [-0.35, 0, 0],
    legFR_fetlock: [-0.35, 0, 0],
    legFL_hoof: [-0.2, 0, 0],
    legFR_hoof: [-0.2, 0, 0],
  },
  face: {},
};

// ============================================================================================ rig layout
// Rest positions of every body joint in root space (no rest rotations on these, so local = child − parent).

const FRONT_X = 0.2;
const FRONT_Z = 0.34;
const BACK_X = 0.2;
const BACK_Z = -0.38;

type P3 = Vec3; // (the same as sculpt.ts's P3)
const legRest = (x: number, front: boolean): Record<(typeof LEG_PARTS)[number], P3> =>
  front
    ? { upper: [x, 0.6, FRONT_Z], lower: [x, 0.34, FRONT_Z + 0.02], fetlock: [x, 0.145, FRONT_Z + 0.02], hoof: [x, 0.078, FRONT_Z + 0.04] }
    : { upper: [x * 0.95, 0.63, BACK_Z], lower: [x, 0.32, BACK_Z - 0.05], fetlock: [x, 0.145, BACK_Z - 0.01], hoof: [x, 0.078, BACK_Z + 0.01] };

const REST: Record<string, P3> = {
  hips: [0, 0.72, -0.3],
  spine1: [0, 0.72, -0.02],
  spine2: [0, 0.74, 0.26],
  neck: [0, 0.83, 0.45],
  head: [0, 0.94, 0.62], // carried low and forward, the way a water buffalo holds its head
  tail: [0, 0.87, -0.55],
};
for (const l of LEGS) {
  const sx = l[1] === 'L' ? 1 : -1;
  const r = legRest(sx * (l[0] === 'F' ? FRONT_X : BACK_X), l[0] === 'F');
  for (const p of LEG_PARTS) REST[`leg${l}_${p}`] = r[p];
}
const PARENT: Record<string, string | null> = {
  hips: null,
  spine1: 'hips',
  spine2: 'spine1',
  neck: 'spine2',
  head: 'neck',
  tail: 'hips',
};
for (const l of LEGS) {
  PARENT[`leg${l}_upper`] = l[0] === 'F' ? 'spine2' : 'hips';
  PARENT[`leg${l}_lower`] = `leg${l}_upper`;
  PARENT[`leg${l}_fetlock`] = `leg${l}_lower`;
  PARENT[`leg${l}_hoof`] = `leg${l}_fetlock`;
}

// head-local layout (head joint at the top of the neck, the face looks down +Z)
const EYE_R = 0.075;
const EYE_SPACING = 0.3;
const EYE_Y = 0.1;
const MOUTH_W = 0.3;
const MOUTH_Y = -0.125;
const NOSTRIL_Y = -0.02;
const JAW_HINGE: P3 = [0, -0.12, 0.1];
const EAR_POS: P3 = [0.28, 0.13, -0.04]; // out to the sides, below the horn roots

// ============================================================================================ colours

const C = {
  body: new THREE.Color(PAL.bholu),
  dark: new THREE.Color(PAL.bholuD),
  sock: new THREE.Color(PAL.bholuSock),
  muzzle: new THREE.Color(PAL.bholuMuzzle),
  nostril: new THREE.Color(PAL.bholuNostril),
  chin: new THREE.Color(PAL.bholuChin),
  earIn: new THREE.Color(PAL.bholuEarIn),
  tuft: new THREE.Color(PAL.bholuTuft),
  horn: new THREE.Color(PAL.horn),
  hornBase: new THREE.Color(PAL.hornBase),
  hornTip: new THREE.Color(PAL.hornTip),
  hoof: new THREE.Color(PAL.hoof),
};

// ============================================================================================ the body

const FL = legRest(FRONT_X, true);
const BL = legRest(BACK_X, false);

function bodyField(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = ell(x, y, z, 0, 0.7, -0.04, 0.41, 0.34, 0.57); // a heavy, wide barrel
  d = smin(d, ell(x, y, z, 0, 0.7, 0.3, 0.37, 0.31, 0.28), 0.08); // chest
  d = smin(d, ell(x, y, z, 0, 0.84, 0.17, 0.29, 0.21, 0.3), 0.1); // withers
  d = smin(d, ell(ax, y, z, 0.16, 0.72, -0.4, 0.23, 0.26, 0.25), 0.1); // round haunches
  d = smin(d, ell(x, y, z, 0, 0.56, 0, 0.35, 0.23, 0.42), 0.1); // pot belly
  d = smin(d, cap(x, y, z, [0, 0.8, 0.36], [0, 0.92, 0.6], 0.23, 0.2), 0.1); // short thick neck, reaching forward
  d = smin(d, ell(x, y, z, 0, 0.72, 0.52, 0.15, 0.14, 0.12), 0.08); // throat / dewlap
  d = smin(d, ell(x, y, z, 0, 0.94, 0.42, 0.21, 0.15, 0.2), 0.1); // a thick nape, filling the notch behind the skull
  // front legs: shoulder, knee, cannon, fetlock, pastern (skipped where they cannot touch the surface)
  if (cap(ax, y, z, FL.upper, FL.hoof, 0.16, 0.16) < d + 0.08) d = frontLeg(d, ax, y, z);
  if (cap(ax, y, z, BL.upper, BL.hoof, 0.22, 0.22) < d + 0.08) d = hindLeg(d, ax, y, z);
  return d + 0.0025 * lump(x, y, z);
}

function frontLeg(d: number, ax: number, y: number, z: number) {
  d = smin(d, cap(ax, y, z, FL.upper, FL.lower, 0.14, 0.095), 0.07);
  d = smin(d, ell(ax, y, z, FL.lower[0], FL.lower[1], FL.lower[2], 0.098, 0.09, 0.098), 0.04);
  d = smin(d, cap(ax, y, z, FL.lower, FL.fetlock, 0.085, 0.068), 0.04);
  d = smin(d, ell(ax, y, z, FL.fetlock[0], FL.fetlock[1], FL.fetlock[2] - 0.005, 0.078, 0.072, 0.082), 0.03);
  d = smin(d, cap(ax, y, z, FL.fetlock, FL.hoof, 0.07, 0.064), 0.03);
  return d;
}

/** Hind legs: big ham, thigh, hock, cannon, fetlock, pastern. */
function hindLeg(d: number, ax: number, y: number, z: number) {
  d = smin(d, ell(ax, y, z, 0.17, 0.58, BACK_Z, 0.16, 0.21, 0.21), 0.08);
  d = smin(d, cap(ax, y, z, BL.upper, BL.lower, 0.15, 0.09), 0.06);
  d = smin(d, ell(ax, y, z, BL.lower[0], BL.lower[1], BL.lower[2], 0.086, 0.085, 0.092), 0.04);
  d = smin(d, cap(ax, y, z, BL.lower, BL.fetlock, 0.08, 0.068), 0.04);
  d = smin(d, ell(ax, y, z, BL.fetlock[0], BL.fetlock[1], BL.fetlock[2] - 0.005, 0.078, 0.072, 0.082), 0.03);
  d = smin(d, cap(ax, y, z, BL.fetlock, BL.hoof, 0.07, 0.064), 0.03);
  return d;
}

function paintBody(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(C.body);
  out.lerp(C.dark, 0.25 * sm(0.5, 0.36, y) * (1 - sm(0.3, 0.2, y))); // shaded belly
  out.lerp(C.sock, sm(0.27, 0.17, y)); // pale stockings
  // pale chevron on the throat
  const chev = Math.abs(y - (0.72 + 0.55 * Math.abs(x))) < 0.028 && z > 0.48 && Math.abs(x) < 0.16;
  if (chev) out.lerp(C.sock, 0.7);
  mottled(out, x, y, z);
}

const SKIN_BONES: SkinBone[] = [
  { name: 'hips', a: [0, 0.74, -0.62], b: [0, 0.72, -0.16], r: 0.34 },
  { name: 'spine1', a: [0, 0.72, -0.16], b: [0, 0.73, 0.12], r: 0.36 },
  { name: 'spine2', a: [0, 0.74, 0.12], b: [0, 0.77, 0.42], r: 0.34 },
  { name: 'neck', a: [0, 0.82, 0.47], b: [0, 0.91, 0.61], r: 0.22 },
  { name: 'head', a: [0, 0.94, 0.64], b: [0, 0.98, 0.68], r: 0.2 },
  ...LEGS.flatMap((l) => {
    const n = (p: string) => REST[`leg${l}_${p}`];
    const front = l[0] === 'F';
    const foot: P3 = [n('hoof')[0], n('hoof')[1] - 0.05, n('hoof')[2]];
    return [
      { name: `leg${l}_upper`, a: n('upper'), b: n('lower'), r: front ? 0.13 : 0.16 },
      { name: `leg${l}_lower`, a: n('lower'), b: n('fetlock'), r: 0.085 },
      { name: `leg${l}_fetlock`, a: n('fetlock'), b: n('hoof'), r: 0.072 },
      { name: `leg${l}_hoof`, a: n('hoof'), b: foot, r: 0.06 },
    ];
  }),
];

type BodySculpt = Sculpt & SkinData;

/** A leg bone only claims its own side of the body. */
const ownSide = (sb: SkinBone, x: number) => !(sb.name.startsWith('leg') && Math.sign(sb.a[0]) !== Math.sign(x) && Math.abs(x) > 0.02);

// ============================================================================================ the head

function headBase(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = ell(x, y, z, 0, 0.13, 0.05, 0.31, 0.25, 0.26); // a broad cranium
  d = smin(d, ell(x, y, z, 0, 0.19, 0.17, 0.24, 0.15, 0.11), 0.06); // broad, flat forehead
  d = smin(d, ell(x, y, z, 0, 0.29, 0, 0.27, 0.09, 0.15), 0.06); // wide flat poll the horns grow from
  d = smin(d, ell(ax, y, z, 0.16, -0.02, 0.12, 0.14, 0.15, 0.16), 0.08); // round cheeks
  d = smin(d, cap(x, y, z, [0, 0.14, 0.2], [0, -0.02, 0.34], 0.13, 0.15), 0.06); // nose bridge
  d = smin(d, muzzleOnly(x, y, z), 0.07); // wide muzzle with a flat nose pad
  d = smin(d, ell(ax, y, z, NOSTRIL_X, NOSTRIL_Y, 0.425, 0.06, 0.04, 0.042), 0.025); // wide-set nostril rims
  return d;
}
const NOSTRIL_X = 0.112;
/** The wide muzzle, its front cut into a broad flat nose pad. */
const muzzleOnly = (x: number, y: number, z: number) => smax(ell(x, y, z, 0, -0.09, 0.27, 0.27, 0.16, 0.21), z - 0.45, 0.04);
const nostrilHole = (x: number, y: number, z: number) => ell(Math.abs(x), y, z, NOSTRIL_X + 0.003, NOSTRIL_Y - 0.004, 0.46, 0.038, 0.021, 0.042);
/** The little forelock of hair between the horn roots. */
const tuftField = (x: number, y: number, z: number) => {
  let d = ell(x, y, z, 0, 0.355, 0.1, 0.05, 0.04, 0.04);
  d = smin(d, ell(Math.abs(x), y, z, 0.04, 0.345, 0.115, 0.034, 0.03, 0.03), 0.015);
  d = smin(d, ell(x, y, z, 0.008, 0.33, 0.14, 0.03, 0.03, 0.026), 0.015);
  return d;
};

interface HeadLayout {
  eye: P3; // left eye centre (head-local)
  mouth: P3; // mouth centre, on the lips
  nose: P3; // muzzle front between the nostrils
  top: P3; // top of the poll
  blush: P3; // left blush, head-local
}

function headLayout(): HeadLayout {
  const ex = EYE_SPACING / 2;
  const eyeSurf = surfaceAlong(headBase, [ex, EYE_Y, 0], [0, 0, 1], 0.6);
  const mouthSurf = surfaceAlong(headBase, [0, MOUTH_Y, 0.2], [0, 0, 1], 0.5);
  const noseSurf = surfaceAlong(headBase, [0, NOSTRIL_Y, 0.2], [0, 0, 1], 0.5);
  const topSurf = surfaceAlong(headBase, [0, 0.1, 0.02], [0, 1, 0], 0.5);
  const blushSurf = surfaceAlong(headBase, [0.2, -0.03, 0], [0, 0, 1], 0.6);
  return {
    eye: [ex, EYE_Y, eyeSurf - 0.25 * EYE_R],
    mouth: [0, MOUTH_Y, 0.2 + mouthSurf + 0.016],
    nose: [0, NOSTRIL_Y, 0.2 + noseSurf],
    top: [0, 0.1 + topSurf, 0.02],
    blush: [0.2, -0.03, blushSurf + 0.004],
  };
}

function headField(L: HeadLayout): Field {
  const [ex, ey, ez] = L.eye;
  return (x, y, z) => {
    const ax = Math.abs(x);
    let d = smin(headBase(x, y, z), tuftField(x, y, z) + 0.002 * lump(x * 3, y * 3, z * 3), 0.02);
    // heavy sleepy lids: a soft fold of skin that hangs over the top of each eye
    d = smin(d, ell(ax, y, z, ex, ey + 0.85 * EYE_R, ez + 0.1 * EYE_R, 1.3 * EYE_R, 0.34 * EYE_R, 0.88 * EYE_R), 0.025);
    // sockets the eyeballs sit in
    const dx = ax - ex;
    const dy = y - ey;
    const dz = z - ez;
    // (a hair wider than the eye and with a tight fillet, so the skin meets the lids flush: no dark groove)
    d = smax(d, -(Math.sqrt(dx * dx + dy * dy + dz * dz) - EYE_R * 1.06), 0.008);
    d = smax(d, -nostrilHole(x, y, z), 0.012); // big nostrils
    return d + 0.002 * lump(x, y, z);
  };
}

function paintHead(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(C.body);
  // the broad dark nose pad on the front of the muzzle, down to the upper lip
  const pad = sm(0.33, 0.41, z) * sm(-0.14, -0.11, y) * sm(0.08, 0.03, y) * sm(0.24, 0.19, Math.abs(x));
  out.lerp(C.muzzle, pad);
  out.lerp(C.nostril, sm(0.012, 0.0, nostrilHole(x, y, z)));
  out.lerp(C.tuft, sm(0.006, -0.002, tuftField(x, y, z)));
  mottled(out, x, y, z, 0.035);
}

/** The chin and lower jaw, in jaw-local space (the hinge at JAW_HINGE). */
function jawField(x: number, y: number, z: number) {
  const X = x + JAW_HINGE[0];
  const Y = y + JAW_HINGE[1];
  const Z = z + JAW_HINGE[2];
  const ax = Math.abs(X);
  // a soft rounded chin tucked up under the muzzle (its underside runs flush with the muzzle's at rest, so it
  // reads as part of the muzzle, not a hanging lobe); it only shows itself when the jaw drops
  let d = ell(X, Y, Z, 0, -0.17, 0.32, 0.13, 0.062, 0.115);
  d = smin(d, cap(ax, Y, Z, [0.13, -0.12, 0.1], [0.07, -0.18, 0.28], 0.05, 0.05), 0.04);
  return d + 0.002 * lump(X, Y, Z);
}
function paintJaw(x: number, y: number, z: number, out: THREE.Color) {
  const Y = y + JAW_HINGE[1];
  const Z = z + JAW_HINGE[2];
  // a pale chin and lower lip, fading back under the jaw like a chevron
  const chin = sm(0.24, 0.36, Z - 0.2 * Math.abs(x) - 0.25 * (Y + 0.17));
  out.copy(C.body).lerp(C.chin, 0.28 * chin); // subtle
  mottled(out, x, y, z, 0.035);
}

// ============================================================================================ ears, tail, hooves

/** Left ear, pointing out along +X from its base; the cupped inside faces +Z. `side` mirrors it. */
function earField(side: 1 | -1): Field {
  return (x, y, z) => {
    const X = x * side;
    const taper = 0.62 + 0.38 * sm(0, 0.1, X);
    let d = ell(X, y / taper, z, 0.11, 0, 0, 0.12, 0.06, 0.042) * taper;
    d = smax(d, -ell(X, y, z, 0.125, 0, 0.042, 0.088, 0.04, 0.03), 0.01);
    return d + 0.0015 * lump(X, y, z);
  };
}
function paintEar(side: 1 | -1) {
  return (x: number, y: number, z: number, out: THREE.Color) => {
    out.copy(C.body).lerp(C.earIn, 0.85 * sm(0.02, 0.0, ell(x * side, y, z, 0.125, 0, 0.042, 0.1, 0.05, 0.035)));
    mottled(out, x, y, z, 0.03);
  };
}

function tailField(x: number, y: number, z: number) {
  let d = cap(x, y, z, [0, 0.03, 0.01], [0, -0.24, -0.04], 0.042, 0.026);
  // the tuft: a few clumps of hair
  const tuft: [number, number, number, number][] = [
    [0, -0.27, -0.05, 0.045],
    [0.025, -0.3, -0.04, 0.032],
    [-0.022, -0.31, -0.055, 0.03],
    [0.004, -0.33, -0.03, 0.028],
  ];
  for (const [cx, cy, cz, r] of tuft) d = smin(d, ell(x, y, z, cx, cy, cz, r, r * 1.25, r), 0.02);
  return d + 0.002 * lump(x * 2, y * 2, z * 2);
}
function paintTail(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(C.body).lerp(C.dark, sm(-0.22, -0.27, y));
  mottled(out, x, y, z, 0.05);
}

/** A cloven hoof: two rounded toes with a cleft at the front, a flat sole, dewclaws behind. Origin at the coronet. */
function hoofField(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = ell(ax, y, z, 0.036, -0.036, 0.016, 0.04, 0.05, 0.064); // the two toes
  d = smin(d, ell(x, y, z, 0, -0.012, -0.004, 0.072, 0.03, 0.066), 0.02); // coronet band
  d = smax(d, -(y + 0.078), 0.008); // flat sole on the ground
  // the cleft between the toes, open at the front and the sole
  const cleft = Math.max(ax - 0.0045, -(z + 0.005), y + 0.022);
  d = smax(d, -cleft, 0.004);
  d = smin(d, ell(ax, y, z, 0.03, 0.036, -0.068, 0.01, 0.012, 0.009), 0.008); // small dewclaws, high at the back
  return d;
}
function paintHoof(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(C.hoof).lerp(C.dark, 0.35 * sm(-0.02, 0.0, y));
  out.lerp(C.sock, 0.55 * sm(0.015, 0.03, y) * sm(-0.045, -0.06, z)); // dewclaws: subtle, the stocking's grey
  mottled(out, x, y, z, 0.04);
}

// ---- horns: a swept, ridged, slightly flattened tube

/**
 * Left horn (mirror with side −1): a water buffalo's big flattened crescent. From a broad root on top of the
 * head it sweeps OUT sideways, curves BACK, and lifts a little at the tip; flat top to bottom, ringed.
 */
function hornGeo(side: 1 | -1) {
  const ctrl: P3[] = [
    [0.06 * side, 0.31, 0.03],
    [0.4 * side, 0.4, 0.06],
    [0.66 * side, 0.33, -0.16],
    [0.56 * side, 0.46, -0.4],
  ];
  const n = 120; // enough rings to carry the growth ridges
  const radial = 18;
  const pts = Array.from({ length: n }, (_, i) => bez(ctrl, i / (n - 1)));
  const pos = new Float32Array(n * radial * 3);
  const col = new Float32Array(n * radial * 3);
  const idx: number[] = [];
  const T = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1);
    T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    N.crossVectors(up, T).normalize();
    B.crossVectors(T, N);
    // a broad root tapering to a rounded tip; ringed growth ridges along most of the horn
    const ring = Math.pow(0.5 + 0.5 * Math.cos(s * Math.PI * 2 * 15), 3) * (1 - sm(0.62, 0.88, s));
    const ridge = 1 - 0.085 * ring;
    const r = 0.092 * Math.pow(1 - s, 0.62) * Math.sqrt(Math.min(1, (1 - s) / 0.04)) * ridge;
    c.copy(C.hornBase).lerp(C.horn, sm(0.04, 0.35, s)).lerp(C.hornTip, sm(0.72, 0.97, s));
    c.multiplyScalar(1 - 0.22 * ring); // the grooves between the rings read darker
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const o = (i * radial + j) * 3;
      const cx = Math.cos(a) * r * 1.12; // wide across …
      const cy = Math.sin(a) * r * 0.6; // … and flattened top to bottom
      pos[o] = pts[i].x + N.x * cx + B.x * cy;
      pos[o + 1] = pts[i].y + N.y * cx + B.y * cy;
      pos[o + 2] = pts[i].z + N.z * cx + B.z * cy;
      c.toArray(col, o);
    }
    if (i < n - 1) {
      for (let j = 0; j < radial; j++) {
        const a = i * radial + j;
        const b = i * radial + ((j + 1) % radial);
        if (side === 1) idx.push(a, b, a + radial, b, b + radial, a + radial);
        else idx.push(a, a + radial, b, b, a + radial, b + radial);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the horns must face outward whichever way the ring winds: flip if the first ring's normals point inward
  const nrm = g.attributes.normal;
  const mid = Math.floor(n / 2) * radial;
  const o = mid * 3;
  const toOut = new THREE.Vector3(pos[o] - pts[n >> 1].x, pos[o + 1] - pts[n >> 1].y, pos[o + 2] - pts[n >> 1].z);
  if (toOut.dot(new THREE.Vector3(nrm.getX(mid), nrm.getY(mid), nrm.getZ(mid))) < 0) {
    const ia = g.index!.array as Uint16Array | Uint32Array;
    for (let t = 0; t < ia.length; t += 3) {
      const tmp = ia[t + 1];
      ia[t + 1] = ia[t + 2];
      ia[t + 2] = tmp;
    }
    g.computeVertexNormals();
  }
  g.computeBoundingSphere();
  return g;
}

// ============================================================================================ sculpt cache

interface Sculpts {
  body: BodySculpt;
  head: Sculpt;
  jaw: Sculpt;
  earL: Sculpt;
  earR: Sculpt;
  tail: Sculpt;
  hoof: Sculpt;
  layout: HeadLayout;
}
let SCULPTS: Sculpts | null = null;

/** The sculpted vertex data (pure numbers), computed on first use. */
function sculpts(): Sculpts {
  if (SCULPTS) return SCULPTS;
  const body = sculpt(bodyField, [-0.46, -0.02, -0.74], [0.46, 1.22, 0.8], 0.017, paintBody);
  const layout = headLayout();
  SCULPTS = {
    body: { ...body, ...skinWeights(body.pos, SKIN_BONES, ownSide) },
    head: sculpt(headField(layout), [-0.34, -0.3, -0.25], [0.34, 0.42, 0.54], 0.0095, paintHead),
    jaw: sculpt(jawField, [-0.26, -0.22, -0.1], [0.26, 0.07, 0.42], 0.009, paintJaw),
    earL: sculpt(earField(1), [-0.04, -0.08, -0.06], [0.26, 0.08, 0.06], 0.005, paintEar(1)),
    earR: sculpt(earField(-1), [-0.26, -0.08, -0.06], [0.04, 0.08, 0.06], 0.005, paintEar(-1)),
    tail: sculpt(tailField, [-0.09, -0.4, -0.13], [0.09, 0.09, 0.08], 0.006, paintTail),
    hoof: sculpt(hoofField, [-0.11, -0.09, -0.11], [0.11, 0.08, 0.11], 0.005, paintHoof),
    layout,
  };
  return SCULPTS;
}

// ============================================================================================ build

export function buildBholu(): Character {
  const S = sculpts();
  const L = S.layout;
  const root = new THREE.Group();
  root.name = 'bholu';

  // materials: one set per Bholu
  const white = new THREE.Color(1, 1, 1);
  const skin = clay(white, 0.66);
  skin.vertexColors = true;
  const hornMat = clay(white, 0.5);
  hornMat.vertexColors = true;
  hornMat.sheen = 0.15;
  const hoofMat = clay(white, 0.42);
  hoofMat.vertexColors = true;
  const cavityMat = clay(PAL.mouthIn, 0.85);

  // ---- joints
  const joints: Record<string, THREE.Object3D> = {};
  const order = ['hips', 'spine1', 'spine2', 'neck', 'head', 'tail', ...LEGS.flatMap((l) => LEG_PARTS.map((p) => `leg${l}_${p}`))];
  for (const name of order) {
    const b = new THREE.Bone();
    b.name = name;
    const par = PARENT[name];
    const w = REST[name];
    const pw = par ? REST[par] : ([0, 0, 0] as P3);
    b.position.set(w[0] - pw[0], w[1] - pw[1], w[2] - pw[2]);
    (par ? joints[par] : root).add(b);
    joints[name] = b;
  }
  const head = joints.head;
  const jaw = new THREE.Bone();
  jaw.name = 'jaw';
  jaw.position.set(...JAW_HINGE);
  head.add(jaw);
  joints.jaw = jaw;
  const ears = ([1, -1] as const).map((side) => {
    const e = new THREE.Bone();
    e.name = side === 1 ? 'earL' : 'earR';
    e.position.set(EAR_POS[0] * side, EAR_POS[1], EAR_POS[2]);
    e.rotation.set(0.1, -0.18 * side, -0.26 * side); // sticking out sideways under the horns, a little droopy
    head.add(e);
    joints[e.name] = e;
    e.add(meshOf(geoOf(side === 1 ? S.earL : S.earR), skin, 'ear'));
    return e;
  });
  joints.tail.rotation.set(0.25, 0, 0);
  joints.tail.add(meshOf(geoOf(S.tail), skin, 'tailTuft'));

  // ---- the body: one skinned clay form over the spine and the legs
  // (posed far from its bind-pose bounds when sitting or diving, so it is never frustum-culled)
  const { skeleton } = skinnedOf(S.body, skin, SKIN_BONES, joints, root, 'body');

  // ---- hooves (cloven), with the grips on the front pair
  const hoofGeo = geoOf(S.hoof);
  const anchors: Record<string, THREE.Object3D> = {};
  for (const l of LEGS) {
    const h = joints[`leg${l}_hoof`];
    h.add(meshOf(hoofGeo, hoofMat, 'hoof'));
    if (l[0] === 'F') {
      // in the cleft between the two toes, where a brush handle is pinched; local +Z runs out of the toe, +Y up the leg
      const g = new THREE.Object3D();
      g.name = l === 'FL' ? 'hoofGripL' : 'hoofGripR';
      g.position.set(0, -0.04, 0.03);
      h.add(g);
      anchors[g.name] = g;
    }
  }

  // ---- the head
  // the skull gets a touch more sheen than the body, so the broad nose pad catches a soft highlight
  const skullMat = clay(white, 0.6);
  skullMat.vertexColors = true;
  skullMat.sheen = 0.45;
  skullMat.sheenRoughness = 0.45;
  head.add(meshOf(geoOf(S.head), skullMat, 'skull'));
  jaw.add(meshOf(geoOf(S.jaw), skin, 'chin'));
  for (const side of [1, -1] as const) {
    // the horns cast no shadow: from the morning sun their crisp shadow fell across his neck and back like a
    // strap. The body and head still cast the ground shadow.
    const horn = meshOf(hornGeo(side), hornMat, 'horn');
    horn.castShadow = false;
    head.add(horn);
  }
  // the inside of the mouth, seen from the side when the jaw drops (stretched every apply)
  const cavity = meshOf(new THREE.SphereGeometry(1, 20, 12), cavityMat, 'mouthCavity');
  cavity.castShadow = false;
  head.add(cavity);

  const face = buildFace({
    eyeSpacing: EYE_SPACING,
    eyeSize: EYE_R,
    browColor: PAL.bholuBrow,
    mouthWidth: MOUTH_W,
    hasTeeth: true,
    muzzle: 'buffalo',
    irisColor: PAL.bholuIris,
    skinColor: PAL.bholu,
    mouthSkinColor: PAL.bholu, // puffed cheeks are the skin round the mouth
    eyeAspect: [1, 1.05, 0.92],
    eyeTilt: -0.1, // outer corners droop a little: sleepy
    mouthPos: [L.mouth[0], L.mouth[1] - L.eye[1], L.mouth[2] - L.eye[2]],
    blushPos: [L.blush[0], L.blush[1] - L.eye[1], L.blush[2] - L.eye[2]],
  });
  face.group.position.set(0, L.eye[1], L.eye[2]);
  head.add(face.group);

  const at = (name: string, p: P3) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(...p);
    head.add(o);
    anchors[name] = o;
  };
  at('mouth', L.mouth);
  at('noseTip', L.nose);
  at('headTop', L.top);

  // the jaw follows the lower lip of the face rig: measure how far it has dropped from rest
  const lowerLip = face.group.getObjectByName('lipLower') as THREE.Mesh;
  const lipRest = minY(lowerLip);

  const { face: faceOnce, squash } = squashOnce(face);
  const px = (p: Pose, n: string, i: 0 | 1 | 2) => p.joints[n]?.[i] ?? 0;
  const extra = (p: Pose, f: FaceControls) => {
    // jaw and mouth cavity follow the lips
    const drop = Math.max(0, lipRest - minY(lowerLip));
    // mostly a hinge: the chin swings down about the jaw joint so its front follows the lower lip and its
    // underside stays a clean line back to the throat (sliding the whole chin down left a hanging lobe)
    jaw.position.y -= drop * 0.2;
    jaw.position.z -= drop * 0.04;
    jaw.rotation.x += Math.atan2(drop * 0.85, 0.34);
    cavity.visible = drop > 0.004;
    cavity.position.set(0, L.mouth[1] - 0.01 - drop * 0.5, L.mouth[2] - 0.1);
    cavity.scale.set(MOUTH_W * 0.42, Math.max(1e-3, 0.02 + drop * 0.5), 0.08);
    // floppy ears hang with gravity against the pitch and roll of the spine and head, and perk with the brows
    const pitch = px(p, 'hips', 0) + px(p, 'spine1', 0) + px(p, 'spine2', 0) + px(p, 'neck', 0) + px(p, 'head', 0);
    const roll = px(p, 'hips', 2) + px(p, 'spine1', 2) + px(p, 'spine2', 2) + px(p, 'neck', 2) + px(p, 'head', 2);
    const perk = clamp(f.browUp, -1, 1) * 0.28;
    ears.forEach((e, i) => {
      const side = i === 0 ? 1 : -1;
      e.rotation.x -= pitch * 0.5;
      e.rotation.z += -roll * 0.45 + side * perk;
    });
    // squash and stretch, applied once: on the head joint (the face rig's own squash is zeroed)
    squash(head, f, 1.6); // a big head: a stronger squash so ±1 reads on screen
  };

  const ch = makeCharacter({ name: 'bholu', root, joints, anchors, face: faceOnce, extra });
  ch.apply({ joints: {}, face: {} });
  const dispose = ch.dispose;
  ch.dispose = () => {
    dispose();
    skeleton.dispose();
  };
  return ch;
}
