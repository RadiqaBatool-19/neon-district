// The clay sculpting kit shared by the whole cast, so every character reads as one handmade set (spec §6).
//
// A soft part is a signed-distance field built from smooth-unioned ellipsoids and tapered capsules with a
// faint thumbprint wobble. sculpt() meshes it once with surface nets and projects every vertex onto the exact
// surface (normals from the field gradient), painting vertex colours from a callback. The result is plain
// typed arrays (no GPU objects), so a character module can cache it at module level and geoOf() gives every
// build its own geometry. skinWeights() gives smooth distance-based weights for a skinned body.
// Everything here is pure and deterministic.
import * as THREE from 'three';
import { clamp } from '../../chaiwala/util';
import type { FaceControls, Vec3 } from './character';

export type P3 = Vec3;
export type Field = (x: number, y: number, z: number) => number;
export type Paint = (x: number, y: number, z: number, out: THREE.Color) => void;

/** Polynomial smooth union. */
export const smin = (a: number, b: number, k: number) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return b + (a - b) * h - k * h * (1 - h);
};
/** Polynomial smooth intersection (use with a negated field to carve). */
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** Ellipsoid (the usual bound-corrected approximation; exact zero set). */
export function ell(x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) {
  const px = (x - cx) / rx;
  const py = (y - cy) / ry;
  const pz = (z - cz) / rz;
  const k0 = Math.sqrt(px * px + py * py + pz * pz);
  const k1 = Math.sqrt((px * px) / (rx * rx) + (py * py) / (ry * ry) + (pz * pz) / (rz * rz));
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}

/** Capsule from a to b whose radius tapers from ra to rb. */
export function cap(x: number, y: number, z: number, a: P3, b: P3, ra: number, rb: number) {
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

/** Distance from a point to the segment a–b. */
export function segDist(x: number, y: number, z: number, a: P3, b: P3) {
  return cap(x, y, z, a, b, 0, 0);
}

/** Faint, smooth thumbprint wobble in [−1, 1] (deterministic). */
export const lump = (x: number, y: number, z: number) =>
  Math.sin(x * 31.7 + Math.sin(z * 23.3) * 1.9) * Math.sin(y * 29.1 + Math.sin(x * 19.7) * 1.7) * Math.sin(z * 27.9 + Math.sin(y * 21.1) * 1.5);
/** Low-frequency colour variation in [−1, 1]. */
export const mottle = (x: number, y: number, z: number) => Math.sin(x * 13.1 + y * 7.3) * Math.sin(y * 11.7 - z * 9.1) * Math.sin(z * 12.3 + x * 5.9);
/** Hand-mixed clay is never perfectly even. */
export const mottled = (out: THREE.Color, x: number, y: number, z: number, amt = 0.045) => out.multiplyScalar(1 + amt * mottle(x, y, z));

/** Walk from `from` along `dir` until the field turns positive; returns the distance to the surface. */
export function surfaceAlong(f: Field, from: P3, dir: P3, max: number) {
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

export interface Sculpt {
  pos: Float32Array;
  nrm: Float32Array;
  col: Float32Array;
  idx: Uint32Array;
  /** Optional texture coordinates (see withUV). */
  uv?: Float32Array;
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
export function sculpt(f: Field, lo: P3, hi: P3, cell: number, paint: Paint): Sculpt {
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

/** A fresh BufferGeometry from cached sculpt data (the arrays are copied, so builds never share them). */
export function geoOf(s: Sculpt) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.pos.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(s.nrm.slice(), 3));
  g.setAttribute('color', new THREE.BufferAttribute(s.col.slice(), 3));
  if (s.uv) g.setAttribute('uv', new THREE.BufferAttribute(s.uv.slice(), 2));
  g.setIndex(new THREE.BufferAttribute(s.idx.slice(), 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/** The sculpt with texture coordinates computed per vertex from its position. */
export function withUV<S extends Sculpt>(s: S, uvOf: (x: number, y: number, z: number) => [number, number]): S {
  const n = s.pos.length / 3;
  const uv = new Float32Array(n * 2);
  for (let q = 0; q < n; q++) {
    const [u, v] = uvOf(s.pos[q * 3], s.pos[q * 3 + 1], s.pos[q * 3 + 2]);
    uv[q * 2] = u;
    uv[q * 2 + 1] = v;
  }
  return { ...s, uv };
}

// ============================================================================================ skinning

/** A bone segment a–b (root space) with an influence radius r. */
export interface SkinBone {
  name: string;
  a: P3;
  b: P3;
  r: number;
}

export interface SkinData {
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
}

/**
 * Smooth distance-based skin weights: each vertex follows its nearest four bones (distance / bone radius).
 * `claims(bone, x, y, z)` may refuse a bone for a vertex (e.g. a leg only claims its own side of the body).
 */
export function skinWeights(pos: Float32Array, bones: readonly SkinBone[], claims?: (b: SkinBone, x: number, y: number, z: number) => boolean): SkinData {
  const count = pos.length / 3;
  const si = new Uint16Array(count * 4);
  const sw = new Float32Array(count * 4);
  const w = new Float64Array(bones.length);
  for (let q = 0; q < count; q++) {
    const x = pos[q * 3];
    const y = pos[q * 3 + 1];
    const z = pos[q * 3 + 2];
    for (let b = 0; b < bones.length; b++) {
      const sb = bones[b];
      if (claims && !claims(sb, x, y, z)) {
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

/**
 * A skinned mesh over `joints` (all THREE.Bone, already in the rig under `root` in rest pose), bound now.
 * Returns the mesh and its skeleton (dispose the skeleton with the character).
 */
export function skinnedOf(
  s: Sculpt & SkinData,
  mat: THREE.Material,
  bones: readonly SkinBone[],
  joints: Record<string, THREE.Object3D>,
  root: THREE.Object3D,
  name: string,
  shared?: THREE.Skeleton,
) {
  const g = geoOf(s);
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(s.skinIndex.slice(), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(s.skinWeight.slice(), 4));
  const m = new THREE.SkinnedMesh(g, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  m.frustumCulled = false; // posed far from its bind-pose bounds
  root.add(m);
  root.updateMatrixWorld(true);
  // several meshes (a body and its clothes) may share one skeleton built over the same bone list
  const skeleton = shared ?? new THREE.Skeleton(bones.map((b) => joints[b.name] as THREE.Bone));
  m.bind(skeleton);
  return { mesh: m, skeleton };
}

// ============================================================================================ build helpers

export const meshOf = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string) => {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};

/** Minimum y of a mesh's vertices (its own space). */
export function minY(m: THREE.Mesh) {
  const a = m.geometry.attributes.position.array as ArrayLike<number>;
  let lo = Infinity;
  for (let i = 1; i < a.length; i += 3) lo = Math.min(lo, a[i]);
  return lo;
}

/** A cubic Bézier point. */
export const bez = (p: readonly P3[], t: number): THREE.Vector3 => {
  const u = 1 - t;
  const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return new THREE.Vector3(
    p.reduce((s, q, i) => s + q[0] * k[i], 0),
    p.reduce((s, q, i) => s + q[1] * k[i], 0),
    p.reduce((s, q, i) => s + q[2] * k[i], 0),
  );
};

/** A named empty, positioned in `parent`, recorded in `into` (anchors, grips). */
export function anchorAt(parent: THREE.Object3D, into: Record<string, THREE.Object3D>, name: string, p: P3) {
  const o = new THREE.Object3D();
  o.name = name;
  o.position.set(...p);
  parent.add(o);
  into[name] = o;
  return o;
}

/** A clay material that shows the painted vertex colours (one per character, never shared). */
export function vcol(clayMat: THREE.MeshPhysicalMaterial) {
  clayMat.color.setRGB(1, 1, 1);
  clayMat.vertexColors = true;
  return clayMat;
}

/**
 * The joints of a rig from rest positions in root space: each is created as a child of its parent
 * (`parent[name]`, null for the root) with a local offset of child − parent. Parents must come first.
 * Bones are THREE.Bone (needed for skinning), the rest plain Object3Ds.
 */
export function buildJoints(root: THREE.Object3D, rest: Record<string, P3>, parent: Record<string, string | null>, bones = true) {
  const joints: Record<string, THREE.Object3D> = {};
  for (const [name, w] of Object.entries(rest)) {
    const o = bones ? new THREE.Bone() : new THREE.Object3D();
    o.name = name;
    const par = parent[name] ?? null;
    if (par && !joints[par]) throw new Error(`joint ${name}: parent ${par} must come first`);
    const pw = par ? rest[par] : ([0, 0, 0] as P3);
    o.position.set(w[0] - pw[0], w[1] - pw[1], w[2] - pw[2]);
    (par ? joints[par] : root).add(o);
    joints[name] = o;
  }
  return joints;
}

/**
 * Squash and stretch, applied once: the face rig's own squash is zeroed and the head joint is scaled
 * instead, so the eyes and mouth stay glued to the sculpted head. Use the returned `face` in makeCharacter
 * and call `squash(head, f)` from `extra` (the head is a joint, so apply() resets its scale).
 */
export function squashOnce(face: { set(f: FaceControls): void }) {
  return {
    face: { set: (f: FaceControls) => face.set(f.squash === 0 ? f : { ...f, squash: 0 }) },
    squash(head: THREE.Object3D, f: FaceControls, amount = 1) {
      const s = clamp(f.squash, -1, 1) * amount;
      head.scale.set(head.scale.x * (1 + 0.07 * s), head.scale.y * (1 - 0.12 * s), head.scale.z * (1 + 0.07 * s));
    },
  };
}
