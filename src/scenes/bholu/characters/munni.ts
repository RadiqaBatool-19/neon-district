// MUNNI: the girl, about seven (spec §6). Her head is ~1/3 of her height; two dark braids with red ribbons; a
// marigold-and-pink shalwar kameez with a small block print; big brown eyes, very expressive brows, chappals.
// No dupatta (it would need cloth simulation).
//
// Sculpting (the shared clay kit in sculpt.ts): her body is two skinned clay forms over one skeleton: the skin
// and shalwar (neck, arms, hands, baggy legs gathered at the ankle, feet in chappals) and, over it, the kameez
// (bodice and A-line skirt to the knee, with separate three-quarter sleeves that turn at the shoulder) with
// its own block-print canvas texture. Her head
// is one sculpt (face, button nose, ears, hair with a centre parting) skinned to the head and jaw, so the chin
// drops with the mouth. The braids are plaited sculpts on their own joints with ribbon bows at the ends.
//
// Local space: origin on the ground between her feet, +Y up, +Z forward (she faces +Z), +X is her own left.
// About 1.2 tall. The sculpted vertex data is computed once per module; every build makes its own geometries,
// materials and texture, so disposing one Munni never touches another.
import * as THREE from 'three';
import { clamp, sm } from '../../chaiwala/util';
import { PAL, canvasTex, clay } from '../look';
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
  minY,
  mottled,
  sculpt,
  skinnedOf,
  skinWeights,
  smax,
  smin,
  squashOnce,
  surfaceAlong,
  vcol,
  withUV,
  type Field,
  type P3,
  type Sculpt,
  type SkinBone,
  type SkinData,
} from './sculpt';

/** Every joint of Munni's rig. */
export const MUNNI_JOINTS: readonly string[] = [
  'hips',
  'spine',
  'neck',
  'head',
  'jaw',
  'braidL',
  'braidR',
  'armL_upper',
  'armL_lower',
  'handL',
  'armR_upper',
  'armR_lower',
  'handR',
  'legL_upper',
  'legL_lower',
  'legR_upper',
  'legR_lower',
];

// ============================================================================================ rig layout
// Rest positions in root space (no rest rotations on the body joints). Left side; the right mirrors it.

const SHOULDER: P3 = [0.115, 0.735, 0];
const ELBOW: P3 = [0.15, 0.575, -0.005];
const WRIST: P3 = [0.168, 0.44, 0.01];
const HIP: P3 = [0.058, 0.46, 0];
const KNEE: P3 = [0.06, 0.255, 0.012];
const ANKLE: P3 = [0.06, 0.075, 0];
const HEM_Y = 0.3; // the kameez hem, just above the knee
const TOP_Y = 0.8; // the kameez neckline

const mirror = (p: P3): P3 => [-p[0], p[1], p[2]];

const REST: Record<string, P3> = {
  hips: [0, 0.5, 0],
  spine: [0, 0.6, 0],
  neck: [0, 0.76, 0],
  head: [0, 0.82, 0],
  armL_upper: SHOULDER,
  armL_lower: ELBOW,
  handL: WRIST,
  armR_upper: mirror(SHOULDER),
  armR_lower: mirror(ELBOW),
  handR: mirror(WRIST),
  legL_upper: HIP,
  legL_lower: KNEE,
  legR_upper: mirror(HIP),
  legR_lower: mirror(KNEE),
};
const PARENT: Record<string, string | null> = {
  hips: null,
  spine: 'hips',
  neck: 'spine',
  head: 'neck',
  armL_upper: 'spine',
  armL_lower: 'armL_upper',
  handL: 'armL_lower',
  armR_upper: 'spine',
  armR_lower: 'armR_upper',
  handR: 'armR_lower',
  legL_upper: 'hips',
  legL_lower: 'legL_upper',
  legR_upper: 'hips',
  legR_lower: 'legR_upper',
};

// head-local layout (the head joint sits at the top of the neck; the face looks down +Z)
const EYE_R = 0.04;
const EYE_SPACING = 0.13;
const EYE_Y = 0.165;
const MOUTH_W = 0.1;
const EYE_ASPECT: P3 = [0.96, 1.12, 0.9];
const MOUTH_Y = 0.078;
const JAW_HINGE: P3 = [0, 0.11, 0.02];
const BRAID_POS: P3 = [0.125, 0.13, -0.085];

// ============================================================================================ colours

const C = {
  skin: new THREE.Color(PAL.munniSkin),
  skinD: new THREE.Color(PAL.munniSkinD),
  hair: new THREE.Color(PAL.hair),
  shalwar: new THREE.Color(PAL.shalwar),
  chappal: new THREE.Color(PAL.chappal),
  ribbon: new THREE.Color(PAL.ribbon),
  white: new THREE.Color(1, 1, 1),
};

// ============================================================================================ the body

/** One limb of the skin form, left side (|x|), tapered capsules elbow to wrist plus a mitten hand with a thumb. */
function armSkin(ax: number, y: number, z: number) {
  let d = cap(ax, y, z, SHOULDER, ELBOW, 0.031, 0.029); // hidden in the sleeve, so a bent arm never shows a gap
  d = smin(d, cap(ax, y, z, ELBOW, WRIST, 0.029, 0.024), 0.02);
  d = smin(d, ell(ax, y, z, WRIST[0] + 0.004, WRIST[1] - 0.034, WRIST[2] + 0.006, 0.022, 0.036, 0.029), 0.018); // hand
  d = smin(d, cap(ax, y, z, [WRIST[0] - 0.01, WRIST[1] - 0.018, WRIST[2] + 0.026], [WRIST[0] - 0.014, WRIST[1] - 0.04, WRIST[2] + 0.038], 0.011, 0.009), 0.008); // thumb
  return d;
}

function legShalwar(ax: number, y: number, z: number) {
  let d = cap(ax, y, z, [HIP[0], HIP[1] + 0.02, HIP[2]], KNEE, 0.064, 0.059); // baggy
  d = smin(d, cap(ax, y, z, KNEE, [ANKLE[0], ANKLE[1] + 0.02, ANKLE[2]], 0.059, 0.04), 0.03);
  d = smin(d, ell(ax, y, z, ANKLE[0], ANKLE[1] + 0.008, ANKLE[2], 0.041, 0.018, 0.041), 0.012); // gathered cuff
  return d;
}

function footSkin(ax: number, y: number, z: number) {
  let d = ell(ax, y, z, ANKLE[0], 0.038, 0.032, 0.031, 0.03, 0.06);
  d = smin(d, cap(ax, y, z, [ANKLE[0], 0.07, 0], [ANKLE[0], 0.04, 0.01], 0.028, 0.03), 0.015);
  return d;
}
const sole = (ax: number, y: number, z: number) => smax(ell(ax, y, z, ANKLE[0], 0.01, 0.034, 0.038, 0.013, 0.071), -y, 0.003);

/** The skin-and-shalwar form: neck, arms, hands, legs and feet in chappals. */
function bodyField(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = cap(x, y, z, [0, 0.69, -0.005], [0, 0.86, 0], 0.041, 0.039); // neck
  d = Math.min(d, armSkin(ax, y, z));
  d = Math.min(d, smin(legShalwar(ax, y, z), smin(footSkin(ax, y, z), sole(ax, y, z), 0.006), 0.01));
  return d + 0.0012 * lump(x * 1.5, y * 1.5, z * 1.5);
}

function paintBody(x: number, y: number, z: number, out: THREE.Color) {
  const ax = Math.abs(x);
  const leg = legShalwar(ax, y, z);
  const foot = footSkin(ax, y, z);
  const s = sole(ax, y, z);
  // chappals: the sole and a strap over the instep with a toe loop
  const strap = Math.abs(z - 0.045) < 0.009 || (Math.abs(z - 0.075) < 0.005 && ax < ANKLE[0] + 0.012 && ax > ANKLE[0] - 0.002);
  if (y < 0.08 && (s < foot - 0.001 || (y < 0.07 && strap && foot < 0.004 && leg > foot))) out.copy(C.chappal);
  else if (leg < Math.min(foot, armSkin(ax, y, z)) && y > 0.05) out.copy(C.shalwar);
  else {
    out.copy(C.skin);
    out.lerp(C.skinD, 0.25 * sm(0.79, 0.74, y) * sm(0.6, 0.7, y)); // the neck in the shade of the chin
  }
  mottled(out, x, y, z, 0.035);
}

/** The kameez: bodice, A-line skirt to just above the knee, three-quarter sleeves and a round neckline. */
function bodiceField(x: number, y: number, z: number) {
  let d = ell(x, y, z, 0, 0.635, 0, 0.118, 0.13, 0.083); // bodice
  d = smin(d, cap(x, y, z, [-0.095, 0.725, -0.004], [0.095, 0.725, -0.004], 0.048, 0.048), 0.04); // shoulders
  // the skirt flares out from the waist (flattened front to back)
  d = smin(d, cap(x, y, z * 1.22, [0, 0.58, 0], [0, HEM_Y, 0], 0.1, 0.152) / 1.1, 0.05);
  return smax(d, HEM_Y - y, 0.012); // hem
}
/** Sleeves to just below the elbow, a little loose. */
const CUFF: P3 = [ELBOW[0] + 0.006, ELBOW[1] - 0.045, ELBOW[2] + 0.002];
/**
 * Sleeves are their own form, growing out of the shoulder from inside the bodice, so a raised arm turns the
 * sleeve about the shoulder instead of stretching cloth across the armpit.
 */
function sleeveField(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  const d = smin(cap(ax, y, z, [SHOULDER[0] - 0.035, SHOULDER[1] - 0.005, 0], ELBOW, 0.045, 0.037), cap(ax, y, z, ELBOW, CUFF, 0.037, 0.036), 0.02);
  return d + 0.0015 * lump(x, y, z);
}

function kameezField(x: number, y: number, z: number) {
  const d = smax(bodiceField(x, y, z), -ell(x, y, z, 0, TOP_Y + 0.012, 0.012, 0.052, 0.04, 0.07), 0.012); // round neckline
  return d + 0.0015 * lump(x, y, z);
}

/**
 * Block-print UVs. u runs around her (mirrored left/right, so the pattern has no seam) four repeats a half-turn;
 * v climbs from the hem (the printed border) to the neckline.
 */
const kameezUV = (x: number, y: number, z: number): [number, number] => [(4 * Math.abs(Math.atan2(x, z))) / Math.PI, clamp((y - HEM_Y) / (TOP_Y - HEM_Y))];

/**
 * Sleeve UVs: u runs around the sleeve's own axis (not round her body, which smeared the print into stripes
 * where the sleeve's side faces sideways), at the same print scale as the bodice; v as on the bodice.
 */
const sleeveUV = (x: number, y: number, z: number): [number, number] => {
  const ax = Math.abs(x);
  const top: P3 = [SHOULDER[0] - 0.035, SHOULDER[1] - 0.005, 0];
  const [a, b] = y > ELBOW[1] ? [top, ELBOW] : [ELBOW, CUFF];
  const k = clamp((y - a[1]) / (b[1] - a[1]));
  const cx = a[0] + (b[0] - a[0]) * k;
  const cz = a[2] + (b[2] - a[2]) * k;
  return [(1.25 * Math.abs(Math.atan2(ax - cx, z - cz))) / Math.PI, clamp((y - HEM_Y) / (TOP_Y - HEM_Y))];
};

/** The block print, painted fresh for every Munni (disposeObject disposes it with her). */
function blockPrint(): THREE.Texture {
  const t = canvasTex(256, 512, (g) => {
    const W = 256;
    const H = 512;
    g.fillStyle = PAL.kameez;
    g.fillRect(0, 0, W, H);
    // small flower buttis in staggered rows, the hand-stamped look (each a touch off its grid)
    const flower = (cx: number, cy: number, r: number) => {
      g.fillStyle = PAL.shalwar;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        g.beginPath();
        g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, r * 0.62, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = PAL.ribbon;
      g.beginPath();
      g.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
      g.fill();
    };
    const rows = 9;
    for (let row = 0; row < rows; row++) {
      const cy = 30 + row * ((H - 90) / (rows - 1));
      for (let col = 0; col < 3; col++) {
        const cx = (col + (row % 2) * 0.5) * (W / 3) + 6 * Math.sin(row * 2.3 + col * 1.7);
        flower(cx, cy, 9);
        if (cx < 20) flower(cx + W, cy, 9); // wrap so the pattern tiles across u
        g.fillStyle = PAL.printDot;
        g.beginPath();
        g.arc(cx + W / 6, cy + (H - 90) / (rows - 1) / 2, 3, 0, Math.PI * 2);
        g.fill();
      }
    }
    // the printed border at the hem (the bottom of the canvas is v = 0)
    g.fillStyle = PAL.shalwar;
    g.fillRect(0, H - 44, W, 44);
    g.fillStyle = PAL.ribbon;
    g.fillRect(0, H - 46, W, 5);
    g.beginPath();
    for (let i = 0; i <= 16; i++) g.lineTo((i / 16) * W, H - 30 + (i % 2 ? -8 : 8));
    g.lineTo(W, H - 14);
    g.lineTo(0, H - 14);
    g.fill();
  });
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

const isArm = (n: string) => n.startsWith('arm') || n.startsWith('hand');
const isLimb = (n: string) => n.startsWith('arm') || n.startsWith('hand') || n.startsWith('leg');
const sideOf = (n: string) => (n.includes('L') ? 1 : -1);

const SKIN_BONES: SkinBone[] = [
  { name: 'hips', a: [0, 0.58, 0], b: [0, 0.34, 0], r: 0.15 },
  { name: 'spine', a: [0, 0.6, 0], b: [0, 0.72, 0], r: 0.14 },
  { name: 'neck', a: [0, 0.74, 0], b: [0, 0.86, 0], r: 0.05 },
  ...([1, -1] as const).flatMap((s) => {
    const n = s === 1 ? 'L' : 'R';
    const m = (p: P3): P3 => [p[0] * s, p[1], p[2]];
    return [
      { name: `arm${n}_upper`, a: m(SHOULDER), b: m(ELBOW), r: 0.042 },
      { name: `arm${n}_lower`, a: m(ELBOW), b: m(WRIST), r: 0.034 },
      { name: `hand${n}`, a: m(WRIST), b: m([WRIST[0] + 0.004, WRIST[1] - 0.06, WRIST[2] + 0.01]), r: 0.034 },
      { name: `leg${n}_upper`, a: m(HIP), b: m(KNEE), r: 0.065 },
      { name: `leg${n}_lower`, a: m(KNEE), b: m([ANKLE[0], 0.02, 0.03]), r: 0.06 },
    ];
  }),
];
/** A limb bone only claims its own side; the stiff A-line skirt never follows the legs. */
const ownSide = (b: SkinBone, x: number) => !isLimb(b.name) || Math.abs(x) < 0.015 || sideOf(b.name) === Math.sign(x);
/** The arms (hidden up to the shoulder in the sleeve) follow only their own arm bones; nothing else does. */
const claimBody = (b: SkinBone, x: number, y: number, z: number) => {
  if (!ownSide(b, x)) return false;
  const ax = Math.abs(x);
  const onArm = armSkin(ax, y, z) < Math.min(legShalwar(ax, y, z), cap(x, y, z, [0, 0.69, -0.005], [0, 0.86, 0], 0.041, 0.039));
  return onArm === isArm(b.name);
};
/** The bodice and skirt follow the trunk only; the sleeves follow only their own arm. */
const claimKameez = (b: SkinBone) => !isLimb(b.name);
const claimSleeve = (b: SkinBone, x: number) => isArm(b.name) && ownSide(b, x);

// ============================================================================================ the head

function headBase(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = ell(x, y, z, 0, 0.19, -0.005, 0.165, 0.17, 0.155); // cranium
  d = smin(d, ell(ax, y, z, 0.072, 0.098, 0.068, 0.07, 0.065, 0.07), 0.05); // round cheeks
  d = smin(d, ell(x, y, z, 0, 0.052, 0.062, 0.07, 0.05, 0.062), 0.045); // chin
  d = smin(d, ell(x, y, z, 0, 0.118, 0.152, 0.017, 0.014, 0.016), 0.012); // button nose
  d = smin(d, ell(ax, y, z, 0.158, 0.135, -0.005, 0.02, 0.038, 0.024), 0.014); // ears
  return d;
}

/** The hairline: hair sits above it, low behind the ears and up on the forehead. */
const hairline = (z: number) => 0.085 + 0.2 * sm(-0.06, 0.07, z);
const hairShell = (x: number, y: number, z: number) => smax(ell(x, y, z, 0, 0.205, -0.018, 0.172, 0.182, 0.166), hairline(z) - y, 0.02);

interface HeadLayout {
  eye: P3;
  mouth: P3;
  top: P3;
  blush: P3;
}

function headLayout(): HeadLayout {
  const ex = EYE_SPACING / 2;
  const eyeSurf = surfaceAlong(headBase, [ex, EYE_Y, 0], [0, 0, 1], 0.4);
  const mouthSurf = surfaceAlong(headBase, [0, MOUTH_Y, 0], [0, 0, 1], 0.4);
  const topSurf = surfaceAlong((x, y, z) => Math.min(headBase(x, y, z), hairShell(x, y, z)), [0, 0.2, 0], [0, 1, 0], 0.4);
  const blushSurf = surfaceAlong(headBase, [0.085, 0.11, 0], [0, 0, 1], 0.4);
  return {
    eye: [ex, EYE_Y, eyeSurf - 0.3 * EYE_R],
    mouth: [0, MOUTH_Y, mouthSurf + 0.01],
    top: [0, 0.2 + topSurf, 0],
    blush: [0.085, 0.11, blushSurf + 0.003],
  };
}

function headField(L: HeadLayout): Field {
  const [ex, ey, ez] = L.eye;
  return (x, y, z) => {
    const ax = Math.abs(x);
    let d = smin(headBase(x, y, z), hairShell(x, y, z), 0.008);
    // combed hair: a centre parting and faint strands swept back from it
    const onTop = sm(0.25, 0.32, y);
    d += onTop * (0.004 * Math.exp(-((x / 0.006) ** 2)) + 0.0009 * Math.sin(ax * 180));
    // sockets the eyeballs sit in
    const dx = ax - ex;
    const dy = y - ey;
    const dz = z - ez;
    d = smax(d, -ell(dx, dy, dz, 0, 0, 0, EYE_R * EYE_ASPECT[0], EYE_R * EYE_ASPECT[1], EYE_R * EYE_ASPECT[2]), 0.006);
    return d + 0.001 * lump(x * 1.5, y * 1.5, z * 1.5);
  };
}

function paintHead(x: number, y: number, z: number, out: THREE.Color) {
  const hair = hairShell(x, y, z) < headBase(x, y, z) + 0.002;
  if (hair) {
    out.copy(C.hair).multiplyScalar(1 + 0.25 * Math.sin(Math.abs(x) * 180)); // a sheen along the strands
  } else {
    out.copy(C.skin);
    out.lerp(C.skinD, 0.35 * sm(0.0, 0.03, ell(Math.abs(x), y, z, 0.158, 0.135, -0.005, 0.02, 0.038, 0.024) * -1 + 0.01)); // inner ear
  }
  mottled(out, x, y, z, 0.03);
}

/** Head and jaw weights: the chin (below the mouth, at the front) follows the jaw, smoothly. */
function jawWeights(pos: Float32Array): SkinData {
  const n = pos.length / 3;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  for (let q = 0; q < n; q++) {
    const y = pos[q * 3 + 1];
    const z = pos[q * 3 + 2];
    const w = sm(MOUTH_Y - 0.004, MOUTH_Y - 0.045, y) * sm(0.02, 0.09, z);
    si[q * 4] = 0;
    si[q * 4 + 1] = 1;
    sw[q * 4] = 1 - w;
    sw[q * 4 + 1] = w;
  }
  return { skinIndex: si, skinWeight: sw };
}
const HEAD_BONES: SkinBone[] = [
  { name: 'head', a: [0, 0, 0], b: [0, 0.3, 0], r: 0.2 },
  { name: 'jaw', a: JAW_HINGE, b: [0, 0.05, 0.1], r: 0.06 },
];

// ============================================================================================ braids

/** A plaited braid hanging down −Y from its root at the back of the head. */
function braidField(x: number, y: number, z: number) {
  let d = ell(x, y, z, 0, 0.0, 0, 0.036, 0.04, 0.034); // where it gathers out of the hair
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const r = 0.028 - 0.01 * t;
    const off = (i % 2 ? 1 : -1) * 0.007;
    d = smin(d, ell(x, y, z, off, -0.03 - 0.235 * t, 0, r * 1.05, r * 1.25, r), 0.01);
  }
  d = smin(d, ell(x, y, z, 0, -0.335, 0, 0.016, 0.028, 0.015), 0.012); // the tuft below the ribbon
  return d + 0.0008 * lump(x * 2, y * 2, z * 2);
}
function paintBraid(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(C.hair).multiplyScalar(1 + 0.3 * Math.sin(y * 170 + (x > 0 ? 1 : -1) * 1.2));
  mottled(out, x, y, z, 0.03);
}

/** A ribbon bow tied round the end of the braid: two loops, two tails and a knot. */
function bowField(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let loop = ell(ax, y, z, 0.03, -0.3, 0.004, 0.03, 0.017, 0.011);
  loop = smax(loop, -ell(ax, y, z, 0.032, -0.3, 0.004, 0.017, 0.007, 0.03), 0.003); // open loops
  let d = smin(loop, ell(x, y, z, 0, -0.3, 0.004, 0.017, 0.017, 0.02), 0.006); // knot round the braid
  d = smin(d, cap(ax, y, z, [0.004, -0.305, 0.012], [0.018, -0.345, 0.016], 0.008, 0.006), 0.005); // tails
  return d;
}
function paintBow(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(C.ribbon);
  mottled(out, x, y, z, 0.05);
}

// ============================================================================================ sculpt cache

interface Sculpts {
  body: Sculpt & SkinData;
  kameez: Sculpt & SkinData;
  sleeves: Sculpt & SkinData;
  head: Sculpt & SkinData;
  braid: Sculpt;
  bow: Sculpt;
  layout: HeadLayout;
}
let SCULPTS: Sculpts | null = null;

function sculpts(): Sculpts {
  if (SCULPTS) return SCULPTS;
  const body = sculpt(bodyField, [-0.24, -0.01, -0.09], [0.24, 0.9, 0.13], 0.0065, paintBody);
  const kameez = withUV(sculpt(kameezField, [-0.23, 0.26, -0.16], [0.23, 0.82, 0.17], 0.0065, (_x, _y, _z, o) => o.copy(C.white)), kameezUV);
  const sleeves = withUV(sculpt(sleeveField, [-0.23, 0.48, -0.07], [0.23, 0.8, 0.07], 0.0055, (_x, _y, _z, o) => o.copy(C.white)), sleeveUV);
  const layout = headLayout();
  const head = sculpt(headField(layout), [-0.2, -0.01, -0.2], [0.2, 0.42, 0.2], 0.0058, paintHead);
  SCULPTS = {
    body: { ...body, ...skinWeights(body.pos, SKIN_BONES, claimBody) },
    kameez: { ...kameez, ...skinWeights(kameez.pos, SKIN_BONES, claimKameez) },
    sleeves: { ...sleeves, ...skinWeights(sleeves.pos, SKIN_BONES, claimSleeve) },
    head: { ...head, ...jawWeights(head.pos) },
    braid: sculpt(braidField, [-0.05, -0.38, -0.05], [0.05, 0.05, 0.05], 0.0042, paintBraid),
    bow: sculpt(bowField, [-0.07, -0.37, -0.03], [0.07, -0.27, 0.04], 0.0025, paintBow),
    layout,
  };
  return SCULPTS;
}

// ============================================================================================ build

export function buildMunni(): Character {
  const S = sculpts();
  const L = S.layout;
  const root = new THREE.Group();
  root.name = 'munni';

  // materials and the block-print texture: one set per Munni
  const skin = vcol(clay(PAL.munniSkin, 0.62));
  const hairMat = vcol(clay(PAL.hair, 0.5));
  const ribbonMat = vcol(clay(PAL.ribbon, 0.5));
  const cloth = clay(C.white, 0.78);
  cloth.map = blockPrint();
  cloth.sheen = 0.5;

  // ---- joints
  const joints = buildJoints(root, REST, PARENT);
  const head = joints.head;
  const jaw = new THREE.Bone();
  jaw.name = 'jaw';
  jaw.position.set(...JAW_HINGE);
  head.add(jaw);
  joints.jaw = jaw;

  // ---- body and kameez: two skinned forms over one skeleton
  const { skeleton } = skinnedOf(S.body, skin, SKIN_BONES, joints, root, 'munniBody');
  skinnedOf(S.kameez, cloth, SKIN_BONES, joints, root, 'kameez', skeleton);
  skinnedOf(S.sleeves, cloth, SKIN_BONES, joints, root, 'sleeves', skeleton);

  // ---- the head, skinned to the head and jaw
  root.updateMatrixWorld(true);
  const headMat = vcol(clay(PAL.munniSkin, 0.6));
  const { skeleton: headSkel } = skinnedOf(S.head, headMat, HEAD_BONES, joints, head, 'munniHead');

  // ---- braids with ribbons
  for (const side of [1, -1] as const) {
    const b = new THREE.Bone();
    b.name = side === 1 ? 'braidL' : 'braidR';
    b.position.set(BRAID_POS[0] * side, BRAID_POS[1], BRAID_POS[2]);
    b.rotation.set(0.3, 0, 0.13 * side); // hanging behind the shoulders, a little out to the side
    head.add(b);
    joints[b.name] = b;
    b.add(meshOf(geoOf(S.braid), hairMat, 'braid'));
    b.add(meshOf(geoOf(S.bow), ribbonMat, side === 1 ? 'ribbonL' : 'ribbonR'));
  }

  // ---- the face
  const rig = buildFace({
    eyeSpacing: EYE_SPACING,
    eyeSize: EYE_R,
    browColor: PAL.hair,
    mouthWidth: MOUTH_W,
    hasTeeth: true,
    muzzle: 'girl',
    irisColor: PAL.irisBrown,
    skinColor: PAL.munniSkin,
    eyeAspect: EYE_ASPECT,
    eyeTilt: 0.05,
    mouthPos: [L.mouth[0], L.mouth[1] - L.eye[1], L.mouth[2] - L.eye[2]],
    blushPos: [L.blush[0], L.blush[1] - L.eye[1], L.blush[2] - L.eye[2]],
  });
  rig.group.position.set(0, L.eye[1], L.eye[2]);
  head.add(rig.group);
  const { face, squash } = squashOnce(rig);

  // ---- anchors: palm grips (local +Y up the arm, +Z out of the palm's front) and the head points
  const anchors: Record<string, THREE.Object3D> = {};
  anchorAt(joints.handL, anchors, 'handL', [0.004, -0.036, 0.012]);
  anchorAt(joints.handR, anchors, 'handR', [-0.004, -0.036, 0.012]);
  anchorAt(head, anchors, 'mouth', L.mouth);
  anchorAt(head, anchors, 'headTop', L.top);

  // the jaw follows the lower lip of the face rig
  const lowerLip = rig.group.getObjectByName('lipLower') as THREE.Mesh;
  const lipRest = minY(lowerLip);
  const braids = [joints.braidL, joints.braidR];
  const px = (p: Pose, n: string, i: 0 | 1 | 2) => p.joints[n]?.[i] ?? 0;
  const extra = (p: Pose, f: FaceControls) => {
    const drop = Math.max(0, lipRest - minY(lowerLip));
    jaw.rotation.x += Math.min(0.32, drop * 6);
    // the braids hang with gravity against the pitch and roll of her body and head
    const pitch = px(p, 'hips', 0) + px(p, 'spine', 0) + px(p, 'neck', 0) + px(p, 'head', 0);
    const roll = px(p, 'hips', 2) + px(p, 'spine', 2) + px(p, 'neck', 2) + px(p, 'head', 2);
    for (const b of braids) {
      b.rotation.x -= clamp(pitch, -1.2, 1.2) * 0.6;
      b.rotation.z -= clamp(roll, -1.2, 1.2) * 0.6;
    }
    squash(head, f);
  };

  const ch = makeCharacter({ name: 'munni', root, joints, anchors, face, extra });
  ch.apply({ joints: {}, face: {} });
  const dispose = ch.dispose;
  ch.dispose = () => {
    dispose();
    skeleton.dispose();
    headSkel.dispose();
  };
  return ch;
}
