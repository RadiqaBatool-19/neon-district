// THE SUPPORTING CAST (spec §6): the fly (tiny, huge eyes, X-eyes when fainted), three white ducks and a
// green frog on a lily pad. They appear when they react to the stink and when they return.
//
// Lightweight builds of the same Character interface, sculpted with the shared clay kit (sculpt.ts) as rigid
// clay parts on their joints, so they read as the same handmade set as Bholu, Munni and Mithu. Sculpted
// vertex data is cached per module; every build makes its own geometries and materials.
//
// Local spaces: +Y up, +Z forward, +X the critter's own left.
//   fly:  origin at the middle of its thorax; about 0.075 long.
//   duck: origin at the waterline under its body; about 0.3 long. buildDuck(seed) varies size and tints.
//   frog: origin on the pad under its belly; about 0.15 tall sitting.
import * as THREE from 'three';
import { clamp, lerp, rng, sm } from '../../chaiwala/util';
import { PAL, clay } from '../look';
import { makeCharacter, type Character, type FaceControls, type Pose } from './character';
import { buildFace } from './face';
import {
  anchorAt,
  buildJoints,
  cap,
  ell,
  geoOf,
  lump,
  meshOf,
  mottled,
  sculpt,
  smax,
  smin,
  squashOnce,
  surfaceAlong,
  vcol,
  type Field,
  type P3,
} from './sculpt';

const col = (c: string) => new THREE.Color(c);

/** Sculpts computed once per module, on first use. */
function lazy<T>(make: () => T): () => T {
  let v: T | null = null;
  return () => (v ??= make());
}

// ============================================================================================ the fly
// Designed at 1 unit ≈ the thorax width and shrunk by FLY_SCALE.

const FLY_SCALE = 0.052;
const FLY_EYE_R = 0.24;
const FLY_EYE_SPACING = 0.42;
const FLY_HEAD: P3 = [0, 0.08, 0.52];

function flyBodyField(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = ell(x, y, z, 0, 0, 0, 0.3, 0.28, 0.34); // thorax
  d = smin(d, ell(x, y, z, FLY_HEAD[0], FLY_HEAD[1], FLY_HEAD[2], 0.3, 0.27, 0.24), 0.08); // head
  d = smin(d, ell(x, y, z, 0, -0.04, -0.56, 0.27, 0.24, 0.4), 0.1); // abdomen
  // six thin legs, bent at the knee
  for (const [hz, kz] of [[0.18, 0.4], [0.0, 0.05], [-0.16, -0.38]] as const) {
    const hip: P3 = [0.14, -0.18, hz];
    const knee: P3 = [0.34, -0.26, kz];
    const foot: P3 = [0.4, -0.52, kz + 0.06];
    d = smin(d, Math.min(cap(ax, y, z, hip, knee, 0.035, 0.03), cap(ax, y, z, knee, foot, 0.03, 0.02)), 0.03);
  }
  return d + 0.006 * lump(x * 0.2, y * 0.2, z * 0.2);
}
function paintFly(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(FLY_C.body);
  if (z < -0.2 && Math.sin((z + 0.2) * 26) > 0.35) out.copy(FLY_C.stripe); // a striped abdomen
  if (y < -0.2) out.copy(FLY_C.leg);
  mottled(out, x * 0.1, y * 0.1, z * 0.1, 0.05);
}
const FLY_C = { body: col(PAL.fly), stripe: col(PAL.flyStripe), leg: col(PAL.flyLeg), wing: col(PAL.flyWing) };

/** A wing: a thin rounded blade out along +X and back, with raised veins. Origin at its root. */
function flyWingField(side: 1 | -1): Field {
  return (x0, y, z) => {
    const x = x0 * side;
    let d = ell(x, y, z, 0.42, 0, -0.18, 0.46, 0.018, 0.2);
    d -= 0.006 * Math.max(0, Math.cos((x - 0.4 * z) * 24)); // veins
    return d;
  };
}
const paintFlyWing = (_x: number, _y: number, _z: number, out: THREE.Color) => out.copy(FLY_C.wing);

const flySculpts = lazy(() => {
  const head = (x: number, y: number, z: number) => ell(x, y, z, FLY_HEAD[0], FLY_HEAD[1], FLY_HEAD[2], 0.3, 0.27, 0.24);
  const ex = FLY_EYE_SPACING / 2;
  const eyeY = FLY_HEAD[1] + 0.07;
  const eyeSurf = surfaceAlong(head, [ex, eyeY, FLY_HEAD[2]], [0, 0, 1], 0.5);
  const mouthSurf = surfaceAlong(head, [0, FLY_HEAD[1] - 0.12, FLY_HEAD[2]], [0, 0, 1], 0.5);
  return {
    body: sculpt(flyBodyField, [-0.55, -0.62, -1.02], [0.55, 0.36, 0.82], 0.022, paintFly),
    wingL: sculpt(flyWingField(1), [-0.05, -0.05, -0.42], [0.92, 0.05, 0.06], 0.012, paintFlyWing),
    wingR: sculpt(flyWingField(-1), [-0.92, -0.05, -0.42], [0.05, 0.05, 0.06], 0.012, paintFlyWing),
    eye: [ex, eyeY, FLY_HEAD[2] + eyeSurf - 0.45 * FLY_EYE_R] as P3,
    mouth: [0, FLY_HEAD[1] - 0.12, FLY_HEAD[2] + mouthSurf + 0.01] as P3,
  };
});

export function buildFly(): Character {
  const S = flySculpts();
  const root = new THREE.Group();
  root.name = 'fly';
  const scaled = new THREE.Group(); // not a joint: a fixed build-time scale from the design units
  scaled.scale.setScalar(FLY_SCALE);
  root.add(scaled);

  const shell = vcol(clay(PAL.fly, 0.45));
  const wingMat = vcol(clay(PAL.flyWing, 0.2));
  wingMat.transparent = true;
  wingMat.opacity = 0.5;
  wingMat.depthWrite = false;
  wingMat.side = THREE.DoubleSide;

  const joints = buildJoints(scaled, { body: [0, 0, 0], wingL: [0.14, 0.24, -0.08], wingR: [-0.14, 0.24, -0.08] }, { body: null, wingL: 'body', wingR: 'body' }, false);
  joints.wingL.rotation.set(0, 0.55, 0.35); // swept back and a little up, at rest
  joints.wingR.rotation.set(0, -0.55, -0.35);
  joints.body.add(meshOf(geoOf(S.body), shell, 'flyBody'));
  const wl = meshOf(geoOf(S.wingL), wingMat, 'wing');
  const wr = meshOf(geoOf(S.wingR), wingMat, 'wing');
  wl.castShadow = wr.castShadow = false;
  joints.wingL.add(wl);
  joints.wingR.add(wr);

  const rig = buildFace({
    eyeSpacing: FLY_EYE_SPACING,
    eyeSize: FLY_EYE_R,
    browColor: PAL.flyStripe,
    mouthWidth: 0.16,
    hasTeeth: false,
    muzzle: 'girl',
    irisColor: PAL.flyEye,
    skinColor: PAL.fly,
    lipColor: PAL.flyLip,
    eyeAspect: [1, 1.06, 0.95],
    brows: false, // its eyes are bigger than its head: brows would float off it
    mouthPos: [S.mouth[0], S.mouth[1] - S.eye[1], S.mouth[2] - S.eye[2]],
  });
  rig.group.position.set(0, S.eye[1], S.eye[2]);
  joints.body.add(rig.group);
  const { face, squash } = squashOnce(rig);

  const anchors: Record<string, THREE.Object3D> = {};
  anchorAt(joints.body, anchors, 'body', [0, 0, 0]);
  // the fainting stars circle here
  anchorAt(joints.body, anchors, 'headTop', [0, FLY_HEAD[1] + 0.3, FLY_HEAD[2]]);

  const ch = makeCharacter({ name: 'fly', root, joints, anchors, face, extra: (_p, f) => squash(joints.body, f) });
  ch.apply({ joints: {}, face: {} });
  return ch;
}

// ============================================================================================ the ducks

const DUCK_REST: Record<string, P3> = {
  body: [0, 0.05, 0],
  tail: [0, 0.075, -0.115],
  neck: [0, 0.085, 0.075],
  head: [0, 0.19, 0.095],
};
const DUCK_PARENT: Record<string, string | null> = { body: null, tail: 'body', neck: 'body', head: 'neck' };
const DUCK_EYE_R = 0.011;

const DUCK_C = { white: col(PAL.duck), shade: col(PAL.duckD), bill: col(PAL.duckBill) };

function duckBodyField(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = ell(x, y, z, 0, 0, -0.005, 0.083, 0.062, 0.128); // the boat of the body
  d = smin(d, ell(x, y, z, 0, 0.012, 0.06, 0.072, 0.058, 0.075), 0.04); // a full chest
  d = smax(d, -(y + 0.035), 0.03); // flatter underneath, where it sits in the water
  d = smin(d, ell(ax, y, z, 0.066, 0.018, -0.02, 0.022, 0.034, 0.08), 0.02); // folded wings
  d = smin(d, cap(x, y, z, [0, 0.03, 0.06], [0, 0.07, 0.08], 0.034, 0.03), 0.03); // the base of the neck
  return d + 0.0008 * lump(x * 2, y * 2, z * 2);
}
function paintDuck(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(DUCK_C.white).lerp(DUCK_C.shade, 0.5 * sm(0.0, -0.04, y)); // shaded underside
  // feather tips on the folded wing
  if (Math.abs(x) > 0.06 && z < 0.0) out.lerp(DUCK_C.shade, 0.25 * Math.max(0, Math.sin(z * 120)));
  mottled(out, x, y, z, 0.025);
}
const duckNeckField = (x: number, y: number, z: number) => cap(x, y, z, [0, 0, 0], [0, 0.105, 0.02], 0.031, 0.026);
function duckHeadField(x: number, y: number, z: number) {
  let d = ell(x, y, z, 0, 0.03, 0, 0.042, 0.042, 0.048);
  d = smin(d, ell(Math.abs(x), y, z, 0.02, 0.018, 0.018, 0.026, 0.026, 0.028), 0.02); // cheeks
  d = smin(d, cap(x, y, z, [0, 0.01, -0.004], [0, -0.04, -0.01], 0.028, 0.028), 0.02); // neck stub
  return d + 0.0007 * lump(x * 2, y * 2, z * 2);
}
const duckTailField = (x: number, y: number, z: number) => smin(cap(x, y * 1.8, z, [0, 0, 0], [0, 0.03 * 1.8, -0.04], 0.03, 0.008) / 1.8, ell(x, y, z, 0, 0.034, -0.042, 0.006, 0.012, 0.01), 0.008);
// the flat bill, upper (on the head) and lower (hinged for a quack)
const BILL_HINGE: P3 = [0, 0.012, 0.04];
const upperBill = (x: number, y: number, z: number) => smax(ell(x, y, z, 0, 0.018, 0.068, 0.022, 0.009, 0.036), -(z - 0.036), 0.006);
const lowerBill = (x: number, y: number, z: number) => smax(ell(x, y, z, 0, -0.004, 0.026, 0.019, 0.005, 0.03), -(z - 0.0), 0.005);
const paintWhite = (x: number, y: number, z: number, out: THREE.Color) => mottled(out.copy(DUCK_C.white), x, y, z, 0.025);
const paintBill = (x: number, y: number, z: number, out: THREE.Color) => mottled(out.copy(DUCK_C.bill), x, y, z, 0.04);

const duckSculpts = lazy(() => {
  const ex = 0.03;
  const eyeY = 0.04;
  const eyeSurf = surfaceAlong(duckHeadField, [ex, eyeY, 0], [0, 0, 1], 0.2);
  return {
    body: sculpt(duckBodyField, [-0.11, -0.08, -0.16], [0.11, 0.11, 0.15], 0.0045, paintDuck),
    neck: sculpt(duckNeckField, [-0.04, -0.04, -0.04], [0.04, 0.14, 0.06], 0.003, paintWhite),
    head: sculpt(duckHeadField, [-0.06, -0.06, -0.06], [0.06, 0.08, 0.06], 0.0028, paintWhite),
    tail: sculpt(duckTailField, [-0.04, -0.03, -0.06], [0.04, 0.06, 0.035], 0.0022, paintWhite),
    upperBill: sculpt(upperBill, [-0.03, 0.0, 0.02], [0.03, 0.035, 0.11], 0.0018, paintBill),
    lowerBill: sculpt((x, y, z) => lowerBill(x, y, z), [-0.03, -0.015, -0.01], [0.03, 0.008, 0.06], 0.0015, paintBill),
    eye: [ex, eyeY, eyeSurf - 0.3 * DUCK_EYE_R] as P3,
  };
});

/**
 * One of the three white ducks. The seed varies its size, its proportions, the tint of its feathers and bill
 * and the way it holds its head, so the three never look like copies.
 */
export function buildDuck(seed: number): Character {
  const S = duckSculpts();
  const r = rng(0x9e3779b1 ^ Math.imul(seed | 0, 0x85ebca6b));
  const size = lerp(0.88, 1.12, r());
  const plump = lerp(0.94, 1.08, r());
  const tint = new THREE.Color(PAL.duck).lerp(col(PAL.duckCream), r() * 0.8);
  const billTint = new THREE.Color(PAL.duckBill).lerp(col(PAL.duckBillD), r());
  const headTilt = lerp(-0.18, 0.18, r());
  const headSize = lerp(0.94, 1.1, r());

  const root = new THREE.Group();
  root.name = 'duck';
  const scaled = new THREE.Group(); // fixed build-time variation, not a joint
  scaled.scale.set(size * plump, size, size);
  root.add(scaled);

  // the vertex colours carry the shading; the material colour is this duck's own tint
  const feathers = clay(tint, 0.66);
  feathers.vertexColors = true;
  const billMat = clay(billTint, 0.45);
  billMat.vertexColors = true;

  const joints = buildJoints(scaled, DUCK_REST, DUCK_PARENT, false);
  joints.neck.rotation.set(-0.12, 0, 0);
  joints.head.rotation.set(0.12, 0, headTilt);
  joints.head.scale.setScalar(headSize);
  joints.tail.rotation.set(-0.2, 0, 0);
  joints.body.add(meshOf(geoOf(S.body), feathers, 'duckBody'));
  joints.neck.add(meshOf(geoOf(S.neck), feathers, 'duckNeck'));
  joints.head.add(meshOf(geoOf(S.head), feathers, 'duckHead'));
  joints.tail.add(meshOf(geoOf(S.tail), feathers, 'duckTail'));
  joints.head.add(meshOf(geoOf(S.upperBill), billMat, 'billUpper'));
  const jaw = new THREE.Object3D();
  jaw.name = 'billJaw';
  jaw.position.set(...BILL_HINGE);
  jaw.add(meshOf(geoOf(S.lowerBill), billMat, 'billLower'));
  joints.head.add(jaw);

  const rig = buildFace({
    eyeSpacing: S.eye[0] * 2,
    eyeSize: DUCK_EYE_R,
    browColor: PAL.duckD,
    mouthWidth: 0.02,
    hasTeeth: false,
    muzzle: 'beak',
    irisColor: PAL.pupil,
    skinColor: PAL.duck,
  });
  rig.group.position.set(0, S.eye[1], S.eye[2]);
  rig.group.getObjectByName('mouth')!.visible = false; // the duck quacks with its own flat bill
  joints.head.add(rig.group);
  const { face, squash } = squashOnce(rig);

  const anchors: Record<string, THREE.Object3D> = {};
  anchorAt(joints.head, anchors, 'headTop', [0, 0.075, 0]);
  anchorAt(joints.head, anchors, 'mouth', [0, 0.012, 0.09]);

  const extra = (_p: Pose, f: FaceControls) => {
    let open = f.mouthOpen;
    for (const [k, v] of Object.entries(f.mouth)) if (k !== 'neutral' && k !== 'smile' && k !== 'whistle') open += 0.6 * (v ?? 0);
    jaw.rotation.set(0.55 * clamp(open, 0, 1.2), 0, 0); // fully set every call
    squash(joints.head, f);
  };
  const ch = makeCharacter({ name: 'duck', root, joints, anchors, face, extra });
  ch.apply({ joints: {}, face: {} });
  return ch;
}

// ============================================================================================ the frog

const FROG_REST: Record<string, P3> = {
  body: [0, 0.045, 0],
  head: [0, 0.088, 0.028],
  armL: [0.034, 0.06, 0.04],
  armR: [-0.034, 0.06, 0.04],
  legL: [0.038, 0.043, -0.02],
  legR: [-0.038, 0.043, -0.02],
};
const FROG_PARENT: Record<string, string | null> = { body: null, head: 'body', armL: 'body', armR: 'body', legL: 'body', legR: 'body' };
const FROG_EYE_R = 0.017;
const FROG_EYE_SPACING = 0.058;
const FROG_EYE_Y = 0.038;

const FROG_C = { green: col(PAL.frog), dark: col(PAL.frogD), belly: col(PAL.frogBelly) };

function frogBodyField(x: number, y: number, z: number) {
  let d = ell(x, y, z, 0, 0, -0.008, 0.05, 0.046, 0.054); // squat pear
  d = smin(d, ell(x, y, z, 0, -0.012, 0.012, 0.046, 0.034, 0.046), 0.02); // the round belly
  d = smax(d, -(y + 0.044), 0.01); // sitting flat on the pad
  return d + 0.0008 * lump(x * 2, y * 2, z * 2);
}
/** Back spots: a few soft blotches (fixed, so every frog build matches). */
const SPOTS: P3[] = [[0.02, 0.03, -0.03], [-0.025, 0.02, -0.035], [0.0, 0.04, -0.012], [0.035, 0.0, -0.04], [-0.03, -0.01, -0.045]];
function paintFrog(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(FROG_C.green);
  out.lerp(FROG_C.belly, sm(0.005, 0.03, z) * sm(0.02, -0.015, y)); // pale belly and throat
  for (const s of SPOTS) {
    const dd = Math.hypot(x - s[0], y - s[1], z - s[2]);
    out.lerp(FROG_C.dark, 0.7 * sm(0.014, 0.008, dd));
  }
  mottled(out, x, y, z, 0.05);
}

function frogHeadBase(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = ell(x, y, z, 0, 0.008, 0.018, 0.056, 0.032, 0.05); // wide, flat head
  d = smin(d, ell(ax, y, z, FROG_EYE_SPACING / 2, FROG_EYE_Y - 0.004, 0.03, 0.022, 0.02, 0.021), 0.012); // eye bumps
  d = smin(d, cap(x, y, z, [0, 0.0, -0.005], [0, -0.03, -0.01], 0.042, 0.044), 0.02); // into the body
  return d;
}
const NOSE: P3 = [0, 0.022, 0.064];
function frogHeadField(L: { eye: P3 }): Field {
  return (x, y, z) => {
    const ax = Math.abs(x);
    let d = frogHeadBase(x, y, z);
    d = smax(d, -ell(ax, y, z, 0.008, NOSE[1], NOSE[2] + 0.002, 0.0028, 0.0022, 0.004), 0.0015); // nostrils
    const dx = ax - L.eye[0];
    const dy = y - L.eye[1];
    const dz = z - L.eye[2];
    d = smax(d, -(Math.hypot(dx, dy, dz) - FROG_EYE_R), 0.004);
    return d + 0.0006 * lump(x * 2, y * 2, z * 2);
  };
}
function paintFrogHead(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(FROG_C.green).lerp(FROG_C.belly, sm(0.0, -0.016, y) * sm(0.0, 0.03, z));
  mottled(out, x, y, z, 0.05);
}

/** Left arm hanging down-forward from the shoulder, three fingers with sticky pads. Origin at the shoulder. */
const FROG_FINGERTIP: P3 = [0.006, -0.064, 0.032];
function frogArmField(side: 1 | -1): Field {
  return (x0, y, z) => {
    const x = x0 * side;
    const wrist: P3 = [0.005, -0.052, 0.018];
    let d = cap(x, y, z, [0, 0, 0], wrist, 0.012, 0.008);
    for (const [fx, fz] of [[-0.008, 0.028], [0.006, 0.032], [0.018, 0.026]] as const) {
      const tip: P3 = [fx, -0.064, fz];
      d = smin(d, cap(x, y, z, wrist, tip, 0.0045, 0.0035), 0.005);
      d = smin(d, ell(x, y, z, tip[0], tip[1], tip[2], 0.0055, 0.0045, 0.0055), 0.003); // pads
    }
    return d;
  };
}

/** Left leg folded under the sitting frog: thigh back, shin forward, a long webbed foot. Origin at the hip. */
function frogLegField(side: 1 | -1): Field {
  return (x0, y, z) => {
    const x = x0 * side;
    const knee: P3 = [0.018, -0.008, -0.04];
    const ankle: P3 = [0.024, -0.034, 0.008];
    let d = cap(x, y, z, [0, 0, 0], knee, 0.021, 0.015); // big thigh
    d = smin(d, cap(x, y, z, knee, ankle, 0.014, 0.008), 0.008);
    d = smin(d, cap(x, y, z, ankle, [0.036, -0.04, 0.03], 0.008, 0.006), 0.006);
    d = smin(d, smax(ell(x, y, z, 0.044, -0.04, 0.042, 0.02, 0.004, 0.017), -(y + 0.044), 0.002), 0.006); // webbed foot
    return d + 0.0006 * lump(x * 2, y * 2, z * 2);
  };
}

const frogSculpts = lazy(() => {
  const ex = FROG_EYE_SPACING / 2;
  const eyeSurf = surfaceAlong(frogHeadBase, [ex, FROG_EYE_Y, 0.03], [0, 0, 1], 0.1);
  const L = { eye: [ex, FROG_EYE_Y, 0.03 + eyeSurf - 0.45 * FROG_EYE_R] as P3 };
  const mouthSurf = surfaceAlong(frogHeadBase, [0, 0.0, 0.02], [0, 0, 1], 0.1);
  const noseSurf = surfaceAlong(frogHeadBase, [0, NOSE[1], 0.02], [0, 0, 1], 0.1);
  return {
    body: sculpt(frogBodyField, [-0.07, -0.06, -0.075], [0.07, 0.06, 0.07], 0.0028, paintFrog),
    head: sculpt(frogHeadField(L), [-0.075, -0.06, -0.045], [0.075, 0.07, 0.08], 0.0024, paintFrogHead),
    armL: sculpt(frogArmField(1), [-0.025, -0.08, -0.02], [0.035, 0.02, 0.05], 0.0016, paintFrogHead),
    armR: sculpt(frogArmField(-1), [-0.035, -0.08, -0.02], [0.025, 0.02, 0.05], 0.0016, paintFrogHead),
    legL: sculpt(frogLegField(1), [-0.03, -0.055, -0.07], [0.075, 0.03, 0.07], 0.002, paintFrog),
    legR: sculpt(frogLegField(-1), [-0.075, -0.055, -0.07], [0.03, 0.03, 0.07], 0.002, paintFrog),
    eye: L.eye,
    mouth: [0, 0.0, 0.02 + mouthSurf + 0.002] as P3,
    nose: [0, NOSE[1], 0.02 + noseSurf] as P3,
  };
});

export function buildFrog(): Character {
  const S = frogSculpts();
  const root = new THREE.Group();
  root.name = 'frog';
  const skin = vcol(clay(PAL.frog, 0.42)); // a damp, glossier clay
  skin.sheen = 0.5;

  const joints = buildJoints(root, FROG_REST, FROG_PARENT, false);
  joints.armL.rotation.set(0.15, 0, 0.1);
  joints.armR.rotation.set(0.15, 0, -0.1);
  joints.body.add(meshOf(geoOf(S.body), skin, 'frogBody'));
  joints.head.add(meshOf(geoOf(S.head), skin, 'frogHead'));
  joints.armL.add(meshOf(geoOf(S.armL), skin, 'arm'));
  joints.armR.add(meshOf(geoOf(S.armR), skin, 'arm'));
  joints.legL.add(meshOf(geoOf(S.legL), skin, 'leg'));
  joints.legR.add(meshOf(geoOf(S.legR), skin, 'leg'));

  const rig = buildFace({
    eyeSpacing: FROG_EYE_SPACING,
    eyeSize: FROG_EYE_R,
    browColor: PAL.frogD,
    mouthWidth: 0.075, // the wide frog grin
    hasTeeth: false,
    muzzle: 'girl',
    irisColor: PAL.frogIris,
    skinColor: PAL.frog,
    lipColor: PAL.frogD,
    eyeAspect: [1, 0.95, 0.95],
    mouthPos: [S.mouth[0], S.mouth[1] - S.eye[1], S.mouth[2] - S.eye[2]],
    blushPos: [0.035, -0.012 - S.eye[1] + 0.0, S.mouth[2] - S.eye[2] - 0.02],
  });
  rig.group.position.set(0, S.eye[1], S.eye[2]);
  joints.head.add(rig.group);
  const { face, squash } = squashOnce(rig);

  const anchors: Record<string, THREE.Object3D> = {};
  anchorAt(joints.armL, anchors, 'handL', FROG_FINGERTIP);
  anchorAt(joints.armR, anchors, 'handR', [-FROG_FINGERTIP[0], FROG_FINGERTIP[1], FROG_FINGERTIP[2]]);
  anchorAt(joints.head, anchors, 'noseTip', S.nose);
  anchorAt(joints.head, anchors, 'mouth', S.mouth);
  anchorAt(joints.head, anchors, 'headTop', [0, FROG_EYE_Y + 0.02, 0.02]);

  const ch = makeCharacter({ name: 'frog', root, joints, anchors, face, extra: (_p, f) => squash(joints.head, f) });
  ch.apply({ joints: {}, face: {} });
  return ch;
}
