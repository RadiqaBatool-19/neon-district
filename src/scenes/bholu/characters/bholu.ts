// BHOLU: the star, a chibi cartoon water buffalo (spec §6). A cartoon animal, not a human in a suit: he walks
// and swims on four legs, sits on his haunches like a dog or bear, and uses his front hooves like hands. They
// stay cloven buffalo hooves (no fingers); the fetlock and hoof joints flex so a hoof can grip a toothbrush.
//
// Sculpting: every soft part (body + legs, head, chin, ears, tail, hooves) is a signed-distance field built
// from smooth-unioned ellipsoids and tapered capsules, with a faint thumbprint wobble, meshed once with
// surface nets and every vertex projected onto the exact surface (normals from the field gradient). So each
// part is one seamless clay form. The body is a single skinned mesh over the spine and leg bones, so the
// legs bend out of the barrel without seams. Horns are swept tubes with growth ridges. Colours are painted
// per vertex from PAL (muzzle blend, dark nostrils, paler stockings, gentle mottling).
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

type P3 = Vec3;
const legRest = (x: number, front: boolean): Record<(typeof LEG_PARTS)[number], P3> =>
  front
    ? { upper: [x, 0.6, FRONT_Z], lower: [x, 0.34, FRONT_Z + 0.02], fetlock: [x, 0.145, FRONT_Z + 0.02], hoof: [x, 0.078, FRONT_Z + 0.04] }
    : { upper: [x * 0.95, 0.63, BACK_Z], lower: [x, 0.32, BACK_Z - 0.05], fetlock: [x, 0.145, BACK_Z - 0.01], hoof: [x, 0.078, BACK_Z + 0.01] };

const REST: Record<string, P3> = {
  hips: [0, 0.72, -0.3],
  spine1: [0, 0.72, -0.02],
  spine2: [0, 0.74, 0.26],
  neck: [0, 0.86, 0.42],
  head: [0, 1.0, 0.56],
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
const EAR_POS: P3 = [0.25, 0.17, -0.02];

// ============================================================================================ field kit

type Field = (x: number, y: number, z: number) => number;

/** Polynomial smooth union / intersection. */
const smin = (a: number, b: number, k: number) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return b + (a - b) * h - k * h * (1 - h);
};
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** Ellipsoid (the usual bound-corrected approximation; exact zero set). */
function ell(x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) {
  const px = (x - cx) / rx;
  const py = (y - cy) / ry;
  const pz = (z - cz) / rz;
  const k0 = Math.sqrt(px * px + py * py + pz * pz);
  const k1 = Math.sqrt((px * px) / (rx * rx) + (py * py) / (ry * ry) + (pz * pz) / (rz * rz));
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}

/** Capsule from a to b whose radius tapers from ra to rb. */
function cap(x: number, y: number, z: number, a: P3, b: P3, ra: number, rb: number) {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const px = x - a[0];
  const py = y - a[1];
  const pz = z - a[2];
  const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  const dx = px - bx * h;
  const dy = py - by * h;
  const dz = pz - bz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h);
}

/** Faint, smooth thumbprint wobble in [−1, 1] (deterministic). */
const lump = (x: number, y: number, z: number) =>
  Math.sin(x * 31.7 + Math.sin(z * 23.3) * 1.9) * Math.sin(y * 29.1 + Math.sin(x * 19.7) * 1.7) * Math.sin(z * 27.9 + Math.sin(y * 21.1) * 1.5);
const mottle = (x: number, y: number, z: number) => Math.sin(x * 13.1 + y * 7.3) * Math.sin(y * 11.7 - z * 9.1) * Math.sin(z * 12.3 + x * 5.9);

/** Walk from `from` along `dir` until the field turns positive; returns the distance to the surface. */
function surfaceAlong(f: Field, from: P3, dir: P3, max: number) {
  let t0 = 0;
  let t1 = 0;
  for (let t = 0; t <= max; t += 0.002) {
    if (f(from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t) > 0) {
      t1 = t;
      break;
    }
    t0 = t;
  }
  for (let i = 0; i < 30; i++) {
    const tm = (t0 + t1) / 2;
    if (f(from[0] + dir[0] * tm, from[1] + dir[1] * tm, from[2] + dir[2] * tm) > 0) t1 = tm;
    else t0 = tm;
  }
  return (t0 + t1) / 2;
}

// ============================================================================================ surface nets

interface Sculpt {
  pos: Float32Array;
  nrm: Float32Array;
  col: Float32Array;
  idx: Uint32Array;
}

// cube corners: bit 0 = +x, bit 1 = +y, bit 2 = +z
const EDGES: [number, number][] = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

/**
 * Mesh the zero set of `f` inside [lo, hi] (the field must be positive on the box faces). Surface nets,
 * then each vertex is pulled onto the exact surface by Newton steps and given the field-gradient normal.
 */
function sculpt(f: Field, lo: P3, hi: P3, cell: number, paint: (x: number, y: number, z: number, out: THREE.Color) => void): Sculpt {
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1;
  const ny = Math.ceil((hi[1] - lo[1]) / cell) + 1;
  const nz = Math.ceil((hi[2] - lo[2]) / cell) + 1;
  const S = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  // narrow band: sample a block's centre first; a block far from the surface only needs its sign
  const BS = 4;
  const reach = Math.sqrt(3) * (BS / 2) * cell * 1.6 + cell;
  for (let bk = 0; bk < nz; bk += BS) {
    for (let bj = 0; bj < ny; bj += BS) {
      for (let bi = 0; bi < nx; bi += BS) {
        const ie = Math.min(nx, bi + BS);
        const je = Math.min(ny, bj + BS);
        const ke = Math.min(nz, bk + BS);
        const dc = f(lo[0] + ((bi + ie - 1) / 2) * cell, lo[1] + ((bj + je - 1) / 2) * cell, lo[2] + ((bk + ke - 1) / 2) * cell);
        const far = Math.abs(dc) > reach;
        for (let k = bk; k < ke; k++) {
          for (let j = bj; j < je; j++) {
            for (let i = bi; i < ie; i++) S[at(i, j, k)] = far ? dc : f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
          }
        }
      }
    }
  }

  const cnx = nx - 1;
  const cny = ny - 1;
  const cAt = (i: number, j: number, k: number) => i + cnx * (j + cny * k);
  const cellVert = new Int32Array(cnx * cny * (nz - 1)).fill(-1);
  const corner = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const pos: number[] = [];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < cny; j++) {
      for (let i = 0; i < cnx; i++) {
        const base = at(i, j, k);
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          v[c] = S[base + corner[c]];
          if (v[c] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [a, b] of EDGES) {
          if (v[a] < 0 === v[b] < 0) continue;
          const t = v[a] / (v[a] - v[b]);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t;
          sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          n++;
        }
        cellVert[cAt(i, j, k)] = pos.length / 3;
        pos.push(lo[0] + (i + sx / n) * cell, lo[1] + (j + sy / n) * cell, lo[2] + (k + sz / n) * cell);
      }
    }
  }

  const idx: number[] = [];
  // the cell orders below wind counter-clockwise about +axis; flip when the solid is on the far side
  const quad = (a: number, b: number, c: number, d: number, outward: number) => {
    if (outward > 0) idx.push(a, b, c, a, c, d);
    else idx.push(a, c, b, a, d, c);
  };
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const s0 = S[at(i, j, k)] < 0;
        const out = s0 ? 1 : -1;
        if (i < nx - 1 && j > 0 && k > 0 && j < ny - 1 && k < nz - 1 && s0 !== S[at(i + 1, j, k)] < 0) {
          quad(cellVert[cAt(i, j, k)], cellVert[cAt(i, j - 1, k)], cellVert[cAt(i, j - 1, k - 1)], cellVert[cAt(i, j, k - 1)], out);
        }
        if (j < ny - 1 && i > 0 && k > 0 && i < nx - 1 && k < nz - 1 && s0 !== S[at(i, j + 1, k)] < 0) {
          quad(cellVert[cAt(i, j, k)], cellVert[cAt(i, j, k - 1)], cellVert[cAt(i - 1, j, k - 1)], cellVert[cAt(i - 1, j, k)], out);
        }
        if (k < nz - 1 && i > 0 && j > 0 && i < nx - 1 && j < ny - 1 && s0 !== S[at(i, j, k + 1)] < 0) {
          quad(cellVert[cAt(i, j, k)], cellVert[cAt(i - 1, j, k)], cellVert[cAt(i - 1, j - 1, k)], cellVert[cAt(i, j - 1, k)], out);
        }
      }
    }
  }

  // project onto the true surface, gradient normals, paint
  const count = pos.length / 3;
  const P = new Float32Array(pos);
  const N = new Float32Array(count * 3);
  const C = new Float32Array(count * 3);
  const e = cell * 0.05;
  const col = new THREE.Color();
  for (let q = 0; q < count; q++) {
    let x = P[q * 3];
    let y = P[q * 3 + 1];
    let z = P[q * 3 + 2];
    let gx = 0;
    let gy = 0;
    let gz = 0;
    for (let it = 0; it < 1; it++) {
      const d = f(x, y, z);
      gx = (f(x + e, y, z) - f(x - e, y, z)) / (2 * e);
      gy = (f(x, y + e, z) - f(x, y - e, z)) / (2 * e);
      gz = (f(x, y, z + e) - f(x, y, z - e)) / (2 * e);
      const g2 = gx * gx + gy * gy + gz * gz;
      if (g2 < 1e-12) break;
      const s = clamp(d / g2, -cell / Math.sqrt(g2), cell / Math.sqrt(g2));
      x -= gx * s;
      y -= gy * s;
      z -= gz * s;
    }
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    P[q * 3] = x;
    P[q * 3 + 1] = y;
    P[q * 3 + 2] = z;
    N[q * 3] = gx / gl;
    N[q * 3 + 1] = gy / gl;
    N[q * 3 + 2] = gz / gl;
    paint(x, y, z, col);
    C[q * 3] = col.r;
    C[q * 3 + 1] = col.g;
    C[q * 3 + 2] = col.b;
  }
  return { pos: P, nrm: N, col: C, idx: new Uint32Array(idx) };
}

function geoOf(s: Sculpt) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.pos.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(s.nrm.slice(), 3));
  g.setAttribute('color', new THREE.BufferAttribute(s.col.slice(), 3));
  g.setIndex(new THREE.BufferAttribute(s.idx.slice(), 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

// ============================================================================================ colours

const C = {
  body: new THREE.Color(PAL.bholu),
  dark: new THREE.Color(PAL.bholuD),
  sock: new THREE.Color(PAL.bholuSock),
  muzzle: new THREE.Color(PAL.bholuMuzzle),
  nostril: new THREE.Color(PAL.bholuNostril),
  horn: new THREE.Color(PAL.horn),
  hornBase: new THREE.Color(PAL.hornBase),
  hoof: new THREE.Color(PAL.hoof),
};
/** Hand-mixed clay is never perfectly even. */
const mottled = (out: THREE.Color, x: number, y: number, z: number, amt = 0.045) => out.multiplyScalar(1 + amt * mottle(x, y, z));

// ============================================================================================ the body

const FL = legRest(FRONT_X, true);
const BL = legRest(BACK_X, false);

function bodyField(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = ell(x, y, z, 0, 0.7, -0.04, 0.38, 0.33, 0.56); // barrel
  d = smin(d, ell(x, y, z, 0, 0.7, 0.3, 0.34, 0.31, 0.28), 0.08); // chest
  d = smin(d, ell(x, y, z, 0, 0.84, 0.17, 0.27, 0.21, 0.3), 0.1); // withers
  d = smin(d, ell(ax, y, z, 0.15, 0.72, -0.4, 0.22, 0.26, 0.25), 0.1); // round haunches
  d = smin(d, ell(x, y, z, 0, 0.56, 0, 0.33, 0.23, 0.42), 0.1); // pot belly
  d = smin(d, cap(x, y, z, [0, 0.8, 0.36], [0, 0.98, 0.56], 0.22, 0.19), 0.1); // short thick neck
  d = smin(d, ell(x, y, z, 0, 0.74, 0.5, 0.15, 0.14, 0.12), 0.08); // throat / dewlap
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

interface SkinBone {
  name: string;
  a: P3;
  b: P3;
  r: number;
}
const SKIN_BONES: SkinBone[] = [
  { name: 'hips', a: [0, 0.74, -0.62], b: [0, 0.72, -0.16], r: 0.34 },
  { name: 'spine1', a: [0, 0.72, -0.16], b: [0, 0.73, 0.12], r: 0.36 },
  { name: 'spine2', a: [0, 0.74, 0.12], b: [0, 0.77, 0.42], r: 0.34 },
  { name: 'neck', a: [0, 0.84, 0.44], b: [0, 0.97, 0.55], r: 0.22 },
  { name: 'head', a: [0, 1.0, 0.58], b: [0, 1.04, 0.62], r: 0.2 },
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

function segDist(x: number, y: number, z: number, a: P3, b: P3) {
  return cap(x, y, z, a, b, 0, 0);
}

interface BodySculpt extends Sculpt {
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
}

/** Smooth distance-based skin weights: each vertex follows the nearest bones (distance / bone radius). */
function skinWeights(pos: Float32Array) {
  const count = pos.length / 3;
  const si = new Uint16Array(count * 4);
  const sw = new Float32Array(count * 4);
  const w = new Float64Array(SKIN_BONES.length);
  for (let q = 0; q < count; q++) {
    const x = pos[q * 3];
    const y = pos[q * 3 + 1];
    const z = pos[q * 3 + 2];
    for (let b = 0; b < SKIN_BONES.length; b++) {
      const sb = SKIN_BONES[b];
      // a leg bone only claims its own side of the body
      if (sb.name.startsWith('leg') && Math.sign(sb.a[0]) !== Math.sign(x) && Math.abs(x) > 0.02) {
        w[b] = 0;
        continue;
      }
      const dn = segDist(x, y, z, sb.a, sb.b) / sb.r;
      w[b] = 1 / (1e-6 + Math.pow(dn, 8));
    }
    const order = Array.from(w.keys())
      .sort((a, b) => w[b] - w[a])
      .slice(0, 4);
    const total = order.reduce((s, b) => s + w[b], 0);
    order.forEach((b, k) => {
      si[q * 4 + k] = b;
      sw[q * 4 + k] = w[b] / total;
    });
  }
  return { skinIndex: si, skinWeight: sw };
}

// ============================================================================================ the head

function headBase(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = ell(x, y, z, 0, 0.13, 0.05, 0.28, 0.25, 0.26); // cranium
  d = smin(d, ell(x, y, z, 0, 0.29, 0, 0.22, 0.09, 0.15), 0.06); // flat poll the horns grow from
  d = smin(d, ell(ax, y, z, 0.16, -0.02, 0.12, 0.14, 0.15, 0.16), 0.08); // round cheeks
  d = smin(d, cap(x, y, z, [0, 0.14, 0.2], [0, -0.02, 0.34], 0.13, 0.15), 0.06); // nose bridge
  d = smin(d, ell(x, y, z, 0, -0.09, 0.27, 0.26, 0.16, 0.21), 0.07); // wide muzzle
  d = smin(d, ell(ax, y, z, 0.085, NOSTRIL_Y, 0.44, 0.058, 0.042, 0.042), 0.025); // nostril rims
  return d;
}
const muzzleOnly = (x: number, y: number, z: number) => ell(x, y, z, 0, -0.09, 0.27, 0.26, 0.16, 0.21);
const nostrilHole = (x: number, y: number, z: number) => ell(Math.abs(x), y, z, 0.088, NOSTRIL_Y - 0.004, 0.475, 0.034, 0.023, 0.042);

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
    let d = headBase(x, y, z);
    // heavy sleepy lids: a soft fold of skin that hangs over the top of each eye
    d = smin(d, ell(ax, y, z, ex, ey + 0.85 * EYE_R, ez + 0.1 * EYE_R, 1.3 * EYE_R, 0.34 * EYE_R, 0.88 * EYE_R), 0.025);
    // sockets the eyeballs sit in
    const dx = ax - ex;
    const dy = y - ey;
    const dz = z - ez;
    d = smax(d, -(Math.sqrt(dx * dx + dy * dy + dz * dz) - EYE_R * 1.0), 0.015);
    d = smax(d, -nostrilHole(x, y, z), 0.012); // big nostrils
    return d + 0.002 * lump(x, y, z);
  };
}

function paintHead(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(C.body);
  // the lighter, pinkish muzzle blends in where the muzzle form takes over from the skull
  const m = sm(0.03, -0.035, muzzleOnly(x, y, z) - ell(x, y, z, 0, 0.13, 0.05, 0.28, 0.25, 0.26) + 0.05);
  out.lerp(C.muzzle, m * sm(0.06, -0.02, y - 0.25 * (z - 0.3)));
  out.lerp(C.nostril, sm(0.012, 0.0, nostrilHole(x, y, z)));
  mottled(out, x, y, z, 0.035);
}

/** The chin and lower jaw, in jaw-local space (the hinge at JAW_HINGE). */
function jawField(x: number, y: number, z: number) {
  const X = x + JAW_HINGE[0];
  const Y = y + JAW_HINGE[1];
  const Z = z + JAW_HINGE[2];
  const ax = Math.abs(X);
  let d = ell(X, Y, Z, 0, -0.19, 0.32, 0.15, 0.07, 0.13);
  d = smin(d, cap(ax, Y, Z, [0.15, -0.15, 0.1], [0.07, -0.23, 0.3], 0.06, 0.065), 0.05);
  return d + 0.002 * lump(X, Y, Z);
}
function paintJaw(x: number, y: number, z: number, out: THREE.Color) {
  const Z = z + JAW_HINGE[2];
  out.copy(C.body).lerp(C.muzzle, sm(0.18, 0.3, Z));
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
    out.copy(C.body).lerp(C.muzzle, 0.85 * sm(0.02, 0.0, ell(x * side, y, z, 0.125, 0, 0.042, 0.1, 0.05, 0.035)));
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
  d = smin(d, ell(ax, y, z, 0.034, 0.028, -0.066, 0.017, 0.022, 0.016), 0.012); // dewclaws
  return d;
}
function paintHoof(x: number, y: number, z: number, out: THREE.Color) {
  out.copy(C.hoof).lerp(C.dark, 0.35 * sm(-0.02, 0.0, y));
  mottled(out, x, y, z, 0.04);
}

// ---- horns: a swept, ridged, slightly flattened tube

const bez = (p: P3[], t: number): THREE.Vector3 => {
  const u = 1 - t;
  const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return new THREE.Vector3(
    p.reduce((s, q, i) => s + q[0] * k[i], 0),
    p.reduce((s, q, i) => s + q[1] * k[i], 0),
    p.reduce((s, q, i) => s + q[2] * k[i], 0),
  );
};

/** Left horn (mirror with side −1): out to the side, sweeping back and up, the tip turning in. */
function hornGeo(side: 1 | -1) {
  const ctrl: P3[] = [
    [0.1 * side, 0.28, 0.03],
    [0.32 * side, 0.35, 0.04],
    [0.5 * side, 0.36, -0.1],
    [0.47 * side, 0.45, -0.3],
  ];
  const n = 48;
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
    // taper to a rounded tip; growth ridges on the older (inner) part of the horn
    const ridge = 1 - 0.07 * Math.pow(0.5 + 0.5 * Math.cos(s * Math.PI * 2 * 9), 2) * (1 - sm(0.4, 0.75, s));
    const r = 0.074 * Math.pow(1 - s, 0.7) * Math.sqrt(Math.min(1, (1 - s) / 0.04)) * ridge;
    c.copy(C.hornBase).lerp(C.horn, sm(0.12, 0.55, s));
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const o = (i * radial + j) * 3;
      const cx = Math.cos(a) * r * 0.82; // flattened top to bottom
      const cy = Math.sin(a) * r;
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
    body: { ...body, ...skinWeights(body.pos) },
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

const meshOf = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string) => {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};

/** Minimum y of a mesh's vertices (its own space). */
function minY(m: THREE.Mesh) {
  const a = m.geometry.attributes.position.array as ArrayLike<number>;
  let lo = Infinity;
  for (let i = 1; i < a.length; i += 3) lo = Math.min(lo, a[i]);
  return lo;
}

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
    e.rotation.set(0.15, -0.35 * side, -0.55 * side); // floppy: out, a little back, drooping
    head.add(e);
    joints[e.name] = e;
    e.add(meshOf(geoOf(side === 1 ? S.earL : S.earR), skin, 'ear'));
    return e;
  });
  joints.tail.rotation.set(0.25, 0, 0);
  joints.tail.add(meshOf(geoOf(S.tail), skin, 'tailTuft'));

  // ---- the body: one skinned clay form over the spine and the legs
  const bg = geoOf(S.body);
  bg.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(S.body.skinIndex.slice(), 4));
  bg.setAttribute('skinWeight', new THREE.Float32BufferAttribute(S.body.skinWeight.slice(), 4));
  const body = new THREE.SkinnedMesh(bg, skin);
  body.name = 'body';
  body.castShadow = true;
  body.receiveShadow = true;
  body.frustumCulled = false; // posed far from its bind-pose bounds (sitting, diving)
  root.add(body);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(SKIN_BONES.map((b) => joints[b.name] as THREE.Bone));
  body.bind(skeleton);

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
  head.add(meshOf(geoOf(S.head), skin, 'skull'));
  jaw.add(meshOf(geoOf(S.jaw), skin, 'chin'));
  for (const side of [1, -1] as const) head.add(meshOf(hornGeo(side), hornMat, 'horn'));
  // the inside of the mouth, seen from the side when the jaw drops (stretched every apply)
  const cavity = meshOf(new THREE.SphereGeometry(1, 20, 12), cavityMat, 'mouthCavity');
  cavity.castShadow = false;
  head.add(cavity);

  const face = buildFace({
    eyeSpacing: EYE_SPACING,
    eyeSize: EYE_R,
    browColor: PAL.bholuD,
    mouthWidth: MOUTH_W,
    hasTeeth: true,
    muzzle: 'buffalo',
    irisColor: PAL.bholuIris,
    skinColor: PAL.bholu,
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

  const px = (p: Pose, n: string, i: 0 | 1 | 2) => p.joints[n]?.[i] ?? 0;
  const extra = (p: Pose, f: FaceControls) => {
    // jaw and mouth cavity follow the lips
    const drop = Math.max(0, lipRest - minY(lowerLip));
    jaw.position.y -= drop;
    jaw.position.z -= drop * 0.12;
    jaw.rotation.x += drop * 0.9;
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
    // a little squash and stretch of the whole head
    const s = clamp(f.squash, -1, 1);
    head.scale.set(1 + 0.05 * s, 1 - 0.08 * s, 1 + 0.05 * s);
  };

  const ch = makeCharacter({ name: 'bholu', root, joints, anchors, face, extra });
  ch.apply({ joints: {}, face: {} });
  const dispose = ch.dispose;
  ch.dispose = () => {
    dispose();
    skeleton.dispose();
  };
  return ch;
}
