// MITHU: the bossy "dentist", a rose-ringed parakeet (spec §6). Bright green with a paler front, a red hooked
// beak, a black-and-pink neck ring, a long blue-green tail, and a tiny dentist's head mirror on a white band
// that flips down over his eye. His wings fold along his sides and spread to flap.
//
// Sculpting (the shared clay kit in sculpt.ts): body, head, wings, tail and feet are rigid clay sculpts on
// their joints, overlapping at the neck and shoulders like a hand-built clay bird. The neck ring is a clay
// collar sculpted round the neck. The beak is the face rig's hinged beak, carried by the `beak` joint.
//
// Wing convention (rotation order YZX, so the offsets read as sweep, flap, twist):
//   y sweeps the wing: folded back at rest; −y on wingL (+y on wingR) spreads it out to the side.
//   z flaps it: +z on wingL (−z on wingR) raises a spread wing. x twists it about its long axis.
//   A folded wing lies flat against his side; it turns flat to the air as it spreads (derived from the sweep).
//
// Local space: origin on the perch under his feet, +Y up, +Z forward, +X his own left. About 0.36 tall.
import * as THREE from 'three';
import { clamp, sm } from '../../chaiwala/util';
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
  type P3,
  type Sculpt,
} from './sculpt';

export const MITHU_JOINTS: readonly string[] = ['body', 'neck', 'head', 'beak', 'headMirror', 'wingL', 'wingR', 'tail', 'legL', 'legR'];

// ============================================================================================ rig layout

const REST: Record<string, P3> = {
  body: [0, 0.13, 0],
  neck: [0, 0.205, 0.022],
  head: [0, 0.245, 0.03],
  tail: [0, 0.085, -0.055],
  wingL: [0.05, 0.195, 0.0],
  wingR: [-0.05, 0.195, 0.0],
  legL: [0.024, 0.07, 0.012],
  legR: [-0.024, 0.07, 0.012],
};
const PARENT: Record<string, string | null> = {
  body: null,
  neck: 'body',
  head: 'neck',
  tail: 'body',
  wingL: 'body',
  wingR: 'body',
  legL: 'body',
  legR: 'body',
};
const HEAD_SCALE = 1.3;
const FOLD = 1.6; // rest sweep of a folded wing (a touch past square, so the folded wing angles in to the tapering back)
const WING_LEN = 0.15;

// head-local layout
const EYE_R = 0.017;
const EYE_SPACING = 0.058;
const EYE_Y = 0.045;
const BEAK_W = 0.032;
const BAND_Y = 0.06;
const BAND_TILT = 0.28; // the band rides higher at the front, over the forehead
const BAND_R = 0.049;

const C = {
  green: new THREE.Color(PAL.mithu),
  dark: new THREE.Color(PAL.mithuD),
  belly: new THREE.Color(PAL.mithuBelly),
  tail: new THREE.Color(PAL.mithuTail),
  leg: new THREE.Color(PAL.mithuLeg),
  black: new THREE.Color(PAL.ringBlack),
  pink: new THREE.Color(PAL.ringPink),
};

// ============================================================================================ sculpts (joint-local)

/**
 * A parakeet's body: a full, forward chest, a slimmer back that tapers down and back into the tail, and a
 * narrow neck rising from the shoulders, so the head sits on it as a separate shape (not one egg).
 */
function bodyField(x: number, y: number, z: number) {
  let d = ell(x, y, z, 0, 0.012, 0.012, 0.054, 0.066, 0.056); // the chest, carried forward
  d = smin(d, ell(x, y, z, 0, -0.038, 0.0, 0.046, 0.05, 0.05), 0.03); // belly
  d = smin(d, cap(x, y, z, [0, 0.0, -0.012], [0, -0.062, -0.062], 0.044, 0.018), 0.03); // back, tapering into the tail
  d = smin(d, cap(x, y, z, [0, 0.05, 0.012], [0, 0.098, 0.024], 0.034, 0.027), 0.022); // a slim neck
  return d + 0.0008 * lump(x * 2, y * 2, z * 2);
}
function paintBody(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(C.green);
  out.lerp(C.belly, sm(-0.01, 0.035, z) * sm(0.07, 0.0, y) * 0.85); // paler yellow-green front
  out.lerp(C.dark, sm(0.0, -0.05, z) * 0.35); // a darker back
  mottled(out, x, y, z, 0.04);
}

function headField(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = ell(x, y, z, 0, 0.037, 0.0, 0.048, 0.047, 0.052); // a round crown
  d = smin(d, ell(x, y, z, 0, 0.055, 0.012, 0.036, 0.028, 0.04), 0.02); // a high, domed forehead
  d = smin(d, ell(ax, y, z, 0.024, 0.012, 0.024, 0.03, 0.028, 0.03), 0.018); // full cheeks
  d = smin(d, ell(x, y, z, 0, 0.004, 0.036, 0.02, 0.02, 0.02), 0.014); // the chin under the beak
  d = smin(d, cap(x, y, z, [0, 0.005, -0.006], [0, -0.05, -0.012], 0.03, 0.027), 0.018); // the neck, down into the body
  return d + 0.0007 * lump(x * 2, y * 2, z * 2);
}
function paintHead(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(C.green);
  // the black chin stripe of a rose-ringed parakeet, from under the beak down to the ring: a slim, soft-edged
  // stripe that narrows toward the beak, so it reads as markings and not as an open mouth
  if (z > 0.02 && y < 0.008 && y > -0.03) {
    const half = 0.0035 + 0.0035 * sm(0.008, -0.03, y);
    out.lerp(C.black, 0.85 * sm(half + 0.002, half - 0.001, Math.abs(x)));
  }
  mottled(out, x, y, z, 0.035);
}

/** A clay collar round the neck (head-joint space): black at the front and sides, pink round the nape. */
const RING_Y = -0.03;
function ringField(x: number, y: number, z: number) {
  const zz = z + 0.01;
  const rr = Math.sqrt(x * x + zz * zz) - 0.03;
  const tilt = RING_Y + 0.006 * (zz / 0.036); // a little lower at the back
  return Math.sqrt(rr * rr + (y - tilt) ** 2) - 0.0062;
}
function paintRing(x: number, _y: number, z: number, out: THREE.Color) {
  out.copy(C.black).lerp(C.pink, sm(-0.004, -0.02, z + 0.01));
  mottled(out, x, _y, z, 0.04);
}

/**
 * Left wing, along +X from the shoulder, its chord along Z (leading edge +Z), thin in Y (+Y is the outer face
 * when folded). Three tiers shingled like real feathers: rounded coverts at the shoulder, a row of
 * secondaries, then long tapering primaries at the tip. The whole wing is cupped (its outer edges and its tip
 * curl toward −Y, the body) so a folded wing hugs his side instead of standing off it.
 */
function wingField(side: 1 | -1) {
  return (x0: number, y0: number, z: number) => {
    const x = x0 * side;
    const y = y0 + 0.22 * Math.max(0, x - 0.03) ** 1.5 + 2.2 * z * z; // cup
    // coverts: a rounded pad at the shoulder, its trailing edge scalloped one bump per feather
    let d = ell(x, y * 2.2, z, 0.04, 0.004 * 2.2, 0.008, 0.05, 0.03, 0.034) / 2.2;
    d = smax(d, -ell(x, y, z, 0.04, 0, -0.06, 1, 1, 0.034 + 0.003 * Math.cos(x * 190)), 0.003);
    // secondaries: a broader tier under and behind the coverts
    d = smin(d, ell(x, y * 2.6, z, 0.07, 0, -0.012, 0.062, 0.026, 0.04) / 2.6, 0.006);
    d = smax(d, -ell(x, y, z, 0.07, 0, -0.085, 1, 1, 0.034 + 0.004 * Math.cos(x * 150)), 0.003);
    // primaries: four long feathers fanning to the tip, each tapering to a point
    for (let k = 0; k < 4; k++) {
      const tip: P3 = [WING_LEN + 0.012 - 0.012 * k, -0.002, -0.018 - 0.008 * k];
      d = smin(d, cap(x, y * 3, z, [0.07, 0, -0.004 - 0.008 * k], [tip[0], tip[1] * 3, tip[2]], 0.011, 0.002) / 3, 0.004);
    }
    return d + 0.0003 * lump(x * 3, y * 3, z * 3);
  };
}
function paintWing(side: 1 | -1) {
  return (x0: number, y: number, z: number, out: THREE.Color) => {
    const x = x0 * side;
    // coverts bright green, secondaries a deeper green, primaries turning blue-green at the tips
    const sec = sm(0.0, -0.02, z - (0.034 - 0.04 * sm(0.04, 0.09, x)) + 0.02) * sm(0.03, 0.05, x);
    out.copy(C.green).lerp(C.dark, 0.55 * sec);
    out.lerp(C.tail, 0.75 * sm(0.085, 0.13, x));
    out.multiplyScalar(1 - 0.07 * Math.max(0, Math.sin(x * 190))); // feather edges
    mottled(out, x, y, z, 0.03);
  };
}

/**
 * The long tail, back along −Z from its root, thin in Y: two long central streamers that taper to points, with
 * shorter feathers fanned either side. Green at the root, turning blue-green toward the tips.
 */
function tailField(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = cap(ax, y * 2.8, z, [0.004, 0, 0], [0.004, 0, -0.28], 0.013, 0.0025) / 2.8; // central streamers
  d = smin(d, cap(ax, y * 2.6, z, [0.008, 0.001 * 2.6, -0.004], [0.02, 0.003 * 2.6, -0.17], 0.013, 0.003) / 2.6, 0.006);
  d = smin(d, cap(ax, y * 2.6, z, [0.01, 0.002 * 2.6, -0.006], [0.03, 0.005 * 2.6, -0.11], 0.012, 0.003) / 2.6, 0.006);
  d = smin(d, ell(x, y, z, 0, 0.002, -0.012, 0.022, 0.012, 0.03), 0.01); // the root, under the back
  return d + 0.0003 * lump(x * 3, y * 3, z * 3);
}
function paintTail(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(C.green).lerp(C.tail, sm(-0.04, -0.16, z));
  out.lerp(C.dark, 0.25 * sm(-0.2, -0.27, z)); // darker tips
  out.multiplyScalar(1 - 0.05 * Math.max(0, Math.sin(Math.abs(x) * 600))); // feather vanes
  mottled(out, x, y, z, 0.03);
}

/** A short leg with zygodactyl feet: two toes forward, two back. Origin at the top of the leg. */
function legField(x: number, y: number, z: number) {
  let d = cap(x, y, z, [0, 0, 0], [0, -0.052, 0.003], 0.009, 0.008);
  for (const [tx, tz] of [[0.011, 0.03], [-0.008, 0.032], [0.009, -0.024], [-0.009, -0.022]] as const) {
    d = smin(d, cap(x, y, z, [0, -0.056, 0.003], [tx, -0.061, tz], 0.0058, 0.0042), 0.006);
  }
  return d;
}
function paintLeg(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(C.leg);
  mottled(out, x, y, z, 0.05);
}

// ============================================================================================ sculpt cache

interface Layout {
  eye: P3;
  beakBase: P3;
  top: P3;
}
interface Sculpts {
  body: Sculpt;
  head: Sculpt;
  ring: Sculpt;
  wingL: Sculpt;
  wingR: Sculpt;
  tail: Sculpt;
  leg: Sculpt;
  layout: Layout;
}
let SCULPTS: Sculpts | null = null;

function sculpts(): Sculpts {
  if (SCULPTS) return SCULPTS;
  const ex = EYE_SPACING / 2;
  const eyeSurf = surfaceAlong(headField, [ex, EYE_Y, 0], [0, 0, 1], 0.2);
  const beakSurf = surfaceAlong(headField, [0, 0.022, 0], [0, 0, 1], 0.2);
  const topSurf = surfaceAlong(headField, [0, 0.03, 0], [0, 1, 0], 0.2);
  SCULPTS = {
    body: sculpt(bodyField, [-0.08, -0.105, -0.1], [0.08, 0.13, 0.09], 0.0038, paintBody),
    head: sculpt(headField, [-0.07, -0.075, -0.07], [0.07, 0.1, 0.075], 0.0026, paintHead),
    ring: sculpt(ringField, [-0.05, -0.045, -0.06], [0.05, -0.012, 0.04], 0.0016, paintRing),
    wingL: sculpt(wingField(1), [-0.02, -0.04, -0.08], [0.18, 0.025, 0.06], 0.0024, paintWing(1)),
    wingR: sculpt(wingField(-1), [-0.18, -0.04, -0.08], [0.02, 0.025, 0.06], 0.0024, paintWing(-1)),
    tail: sculpt(tailField, [-0.05, -0.02, -0.3], [0.05, 0.02, 0.03], 0.0022, paintTail),
    leg: sculpt(legField, [-0.025, -0.072, -0.04], [0.025, 0.015, 0.045], 0.0016, paintLeg),
    layout: {
      eye: [ex, EYE_Y, eyeSurf - 0.35 * EYE_R],
      beakBase: [0, 0.022, beakSurf - 0.006],
      top: [0, 0.03 + topSurf, 0],
    },
  };
  return SCULPTS;
}

// ============================================================================================ build

export function buildMithu(): Character {
  const S = sculpts();
  const L = S.layout;
  const root = new THREE.Group();
  root.name = 'mithu';

  // materials: one set per Mithu
  const feathers = vcol(clay(PAL.mithu, 0.6));
  feathers.sheen = 0.5;
  const legMat = vcol(clay(PAL.mithuLeg, 0.55));
  const ringMat = vcol(clay(PAL.ringBlack, 0.5));
  const bandMat = clay(PAL.band, 0.55);
  const rimMat = clay(PAL.mirrorRim, 0.35);
  rimMat.metalness = 0.6;
  const glass = new THREE.MeshPhysicalMaterial({ color: PAL.mirror, metalness: 0.45, roughness: 0.12, clearcoat: 1 }); // bright even without an environment map
  const hole = clay(PAL.mirrorHole, 0.6);

  // ---- joints
  const joints = buildJoints(root, REST, PARENT, false);
  joints.tail.rotation.set(-0.62, 0, 0); // down and back
  joints.head.scale.setScalar(HEAD_SCALE); // a big cartoon head (everything on it, mirror included, scales with it)
  for (const side of [1, -1] as const) {
    const w = joints[side === 1 ? 'wingL' : 'wingR'];
    w.rotation.set(Math.PI / 2, FOLD * side, -0.72 * side, 'YZX'); // folded along his side, drooping toward the tail
  }

  joints.body.add(meshOf(geoOf(S.body), feathers, 'mithuBody'));
  joints.head.add(meshOf(geoOf(S.head), feathers, 'mithuHead'));
  joints.head.add(meshOf(geoOf(S.ring), ringMat, 'neckRing'));
  joints.tail.add(meshOf(geoOf(S.tail), feathers, 'tail'));
  for (const side of [1, -1] as const) {
    const n = side === 1 ? 'L' : 'R';
    const w = joints[`wing${n}`];
    w.add(meshOf(geoOf(side === 1 ? S.wingL : S.wingR), feathers, 'wing'));
    const tip = new THREE.Object3D();
    tip.name = `wingTip${n}`;
    tip.position.set(WING_LEN * side, 0, -0.03);
    w.add(tip);
    joints[`leg${n}`].add(meshOf(geoOf(S.leg), legMat, 'leg'));
  }
  const anchors: Record<string, THREE.Object3D> = {};
  anchorAt(joints.legL, anchors, 'footL', [0, -0.064, 0.004]);
  anchorAt(joints.legR, anchors, 'footR', [0, -0.064, 0.004]);

  // ---- the face, with the beak on its own joint
  const rig = buildFace({
    eyeSpacing: EYE_SPACING,
    eyeSize: EYE_R,
    browColor: PAL.mithuD,
    mouthWidth: BEAK_W,
    hasTeeth: false,
    muzzle: 'beak',
    beakColor: PAL.beak,
    irisColor: PAL.mithuIris,
    skinColor: PAL.mithu,
    eyeAspect: [1, 1.05, 0.95],
    eyeTilt: -0.12, // a bossy, knowing look
    mouthPos: [0, L.beakBase[1] - L.eye[1], L.beakBase[2] - L.eye[2]],
    blushPos: [0.034, 0.012 - L.eye[1], L.beakBase[2] - L.eye[2] - 0.012],
  });
  rig.group.position.set(0, L.eye[1], L.eye[2]);
  joints.head.add(rig.group);
  const beak = new THREE.Object3D();
  beak.name = 'beak';
  beak.position.set(...L.beakBase);
  joints.head.add(beak);
  joints.beak = beak;
  const mouth = rig.group.getObjectByName('mouth')!;
  mouth.position.set(0, 0, 0);
  beak.add(mouth);
  // between the mandibles, near the tip: where the datun or the tiny brush is held crosswise
  anchorAt(beak, anchors, 'beak', [0, -0.006, BEAK_W * 0.75]);
  anchorAt(joints.head, anchors, 'headTop', L.top);

  // ---- the dentist's head mirror: a white band round the head, the mirror hinged on its front
  const band = new THREE.Group();
  band.position.set(0, BAND_Y, 0);
  band.rotation.x = -BAND_TILT;
  const bandGeo = new THREE.TorusGeometry(BAND_R, 0.0042, 10, 48);
  bandGeo.rotateX(Math.PI / 2);
  bandGeo.scale(1, 1, 1.08);
  band.add(meshOf(bandGeo, bandMat, 'mirrorBand'));
  joints.head.add(band);
  const hinge = new THREE.Object3D();
  hinge.name = 'headMirror';
  hinge.position.set(0, BAND_Y + BAND_R * 1.08 * Math.sin(BAND_TILT), BAND_R * 1.08 * Math.cos(BAND_TILT));
  hinge.rotation.set(-0.35, 0, 0); // up on the forehead, tipped back
  joints.head.add(hinge);
  joints.headMirror = hinge;
  const stalk = meshOf(new THREE.CylinderGeometry(0.0035, 0.0035, 0.02, 10), rimMat, 'mirrorStalk');
  stalk.position.set(0, 0.009, 0.003);
  hinge.add(stalk);
  const disc = new THREE.Group();
  disc.name = 'mirrorDisc';
  disc.position.set(0, 0.026, 0.008);
  const glassGeo = new THREE.CylinderGeometry(0.019, 0.019, 0.0025, 32);
  glassGeo.rotateX(Math.PI / 2); // faces +Z
  disc.add(meshOf(glassGeo, glass, 'mirrorGlass'));
  disc.add(meshOf(new THREE.TorusGeometry(0.019, 0.0018, 8, 32), rimMat, 'mirrorRim'));
  const holeGeo = new THREE.CircleGeometry(0.0035, 16);
  const holeMesh = meshOf(holeGeo, hole, 'mirrorHole');
  holeMesh.position.z = 0.0014;
  disc.add(holeMesh);
  hinge.add(disc);

  const { face, squash } = squashOnce(rig);
  const wings = [joints.wingL, joints.wingR];
  const extra = (p: Pose, f: FaceControls) => {
    // a folded wing lies flat against the body; it turns flat to the air as it spreads
    wings.forEach((w, i) => {
      const side = i === 0 ? 1 : -1;
      const fold = clamp((w.rotation.y * side) / FOLD);
      w.rotation.x = (p.joints[i === 0 ? 'wingL' : 'wingR']?.[0] ?? 0) + (Math.PI / 2) * fold;
    });
    squash(joints.head, f);
  };

  const ch = makeCharacter({ name: 'mithu', root, joints, anchors, face, extra });
  ch.apply({ joints: {}, face: {} });
  return ch;
}
