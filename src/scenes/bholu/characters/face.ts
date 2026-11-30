// The reusable face rig shared by every character (spec §5, §6): large glossy eyes with two highlights,
// sculpted lids with a lash rim, tapered clay brows, a mouth with blendable shapes (lips, interior, front and
// back teeth, tongue) or a hinged beak, puffable cheeks and blush.
//
// Coordinates: the face looks down +Z; +X is the character's own left. Eyes sit at y = 0, z = 0 (the head is
// expected to hold them half-embedded); the mouth group sits at `mouthPos`.
// set(f) is a pure function of f: every value it writes is computed from f and build-time constants only.
import * as THREE from 'three';
import { clamp, lerp, rng, sm } from '../../chaiwala/util';
import { PAL, clay } from '../look';
import { NEUTRAL_FACE, type FaceControls, type MouthShape, type Vec3 } from './character';

export type Muzzle = 'buffalo' | 'girl' | 'beak';

export interface FaceOpts {
  /** Distance between the two eye centres. */
  eyeSpacing: number;
  /** Eyeball radius. */
  eyeSize: number;
  browColor: THREE.ColorRepresentation;
  /** Mouth width corner to corner at the neutral shape (for a beak: the beak's base width). */
  mouthWidth: number;
  /** Front and back teeth (ignored for a beak). */
  hasTeeth: boolean;
  muzzle: Muzzle;
  irisColor?: THREE.ColorRepresentation;
  /** Puffed cheeks: the skin round the mouth (defaults to skinColor). */
  mouthSkinColor?: THREE.ColorRepresentation;
  /** Lids and cheeks. Defaults per muzzle. */
  skinColor?: THREE.ColorRepresentation;
  lipColor?: THREE.ColorRepresentation;
  beakColor?: THREE.ColorRepresentation;
  /** Eyeball scale [x, y, z]; lids and iris follow it. Default [1, 1.08, 0.92]. */
  eyeAspect?: Vec3;
  /** Outer-corner tilt of the eyes in radians (mirrored per side). */
  eyeTilt?: number;
  /** Mouth group position. Default [0, -2.4·eyeSize, 0.4·eyeSize]. */
  mouthPos?: Vec3;
  /** Left blush position (mirrored for the right). */
  blushPos?: Vec3;
  /** Draw brows (default true). */
  brows?: boolean;
}

// ---------------------------------------------------------------------------------------------- tubes

const _a = new THREE.Vector3();
const _t = new THREE.Vector3();
const _n = new THREE.Vector3();
const _b = new THREE.Vector3();
const AX_X = new THREE.Vector3(1, 0, 0);
const AX_Y = new THREE.Vector3(0, 1, 0);
const AX_Z = new THREE.Vector3(0, 0, 1);

interface Tube {
  geo: THREE.BufferGeometry;
  /** Rewrite the vertices along `pts` (always `n` points). */
  write(pts: readonly THREE.Vector3[]): void;
}

/**
 * A tube of fixed topology swept along `n` points, with a radius profile r(s), s ∈ [0, 1], and an elliptical
 * section [aspectN, aspectB]. A radius of 0 closes an end smoothly, so sculpted strokes have no caps or seams.
 * The section frame is N = ref × T, B = T × N. `soften` (0..1) bends the normals toward +Z, so a stroke lying
 * on a surface that faces +Z (lips on a muzzle) shades as if grown out of it rather than stuck on.
 */
function makeTube(n: number, radial: number, radius: (s: number) => number, ref = AX_Z, aspect: [number, number] = [1, 1], soften = 0): Tube {
  const pos = new Float32Array(n * radial * 3);
  const nrm = new Float32Array(n * radial * 3);
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      const c = a + radial;
      const d = b + radial;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  const pAttr = new THREE.BufferAttribute(pos, 3);
  const nAttr = new THREE.BufferAttribute(nrm, 3);
  geo.setAttribute('position', pAttr);
  geo.setAttribute('normal', nAttr);
  geo.setIndex(idx);
  const radii = Array.from({ length: n }, (_, i) => radius(i / (n - 1)));
  const [sN, sB] = aspect;

  const write = (pts: readonly THREE.Vector3[]) => {
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      _t.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]);
      if (_t.lengthSq() < 1e-14) _t.copy(AX_X);
      _t.normalize();
      _n.crossVectors(ref, _t);
      if (_n.lengthSq() < 1e-10) _n.crossVectors(Math.abs(_t.y) < 0.9 ? AX_Y : AX_X, _t);
      _n.normalize();
      _b.crossVectors(_t, _n);
      const r = radii[i];
      for (let j = 0; j < radial; j++) {
        const ang = (j / radial) * Math.PI * 2;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const o = (i * radial + j) * 3;
        pos[o] = p.x + r * (c * _n.x * sN + s * _b.x * sB);
        pos[o + 1] = p.y + r * (c * _n.y * sN + s * _b.y * sB);
        pos[o + 2] = p.z + r * (c * _n.z * sN + s * _b.z * sB);
        if (r < 1e-9) {
          _a.copy(_t).multiplyScalar(i === 0 ? -1 : 1);
        } else {
          _a.set(c * _n.x / sN + s * _b.x / sB, c * _n.y / sN + s * _b.y / sB, c * _n.z / sN + s * _b.z / sB).normalize();
          if (soften > 0) _a.lerp(AX_Z, soften).normalize(); // shade like the surface it lies on (+Z, facing out)
        }
        nrm[o] = _a.x;
        nrm[o + 1] = _a.y;
        nrm[o + 2] = _a.z;
      }
    }
    pAttr.needsUpdate = true;
    nAttr.needsUpdate = true;
    geo.computeBoundingSphere();
  };
  return { geo, write };
}

/** A tube built once along fixed points (brows, X-eyes, beak). */
function staticTube(pts: THREE.Vector3[], radial: number, radius: (s: number) => number, ref = AX_Z, aspect: [number, number] = [1, 1]) {
  const t = makeTube(pts.length, radial, radius, ref, aspect);
  t.write(pts);
  return t.geo;
}

const bezier = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const u = 1 - t;
    return new THREE.Vector3()
      .addScaledVector(p0, u * u * u)
      .addScaledVector(p1, 3 * u * u * t)
      .addScaledVector(p2, 3 * u * t * t)
      .addScaledVector(p3, t * t * t);
  });

/** A unit sphere's cap around +Z, half-angle `theta`. */
function capZ(r: number, theta: number, w = 32, h = 12) {
  const g = new THREE.SphereGeometry(r, w, h, 0, Math.PI * 2, 0, theta);
  g.rotateX(Math.PI / 2);
  return g;
}

/** Blend every normal of `g` toward `dir` by `k` (0 keeps them, 1 makes them all `dir`). */
function bendNormals(g: THREE.BufferGeometry, dir: THREE.Vector3, k: number) {
  const nrm = g.attributes.normal;
  const v = new THREE.Vector3();
  const d = dir.clone().normalize();
  for (let i = 0; i < nrm.count; i++) {
    v.fromBufferAttribute(nrm, i).lerp(d, k).normalize();
    nrm.setXYZ(i, v.x, v.y, v.z);
  }
  nrm.needsUpdate = true;
}

const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, name = '') => {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};

// ---------------------------------------------------------------------------------------------- mouth shapes

/**
 * One mouth shape, in units of the half-width. Upper lip y = c·u² + up·(1−u²)^p, lower lip y = c·u² − lo·(1−u²)^p,
 * x = w·u, u ∈ [−1, 1]; `fwd` pushes the centre forward (pucker). p < 1 squares the opening, p ≈ 0.5 rounds it.
 */
interface ShapeDef {
  w: number;
  c: number;
  up: number;
  lo: number;
  p: number;
  fwd: number;
  /** How far a beak opens for this shape (0..1). */
  beak: number;
}
const SHAPES: Record<MouthShape, ShapeDef> = {
  neutral: { w: 1, c: -0.03, up: 0, lo: 0, p: 1, fwd: 0, beak: 0 },
  smile: { w: 1.06, c: 0.3, up: 0, lo: 0.02, p: 1, fwd: 0, beak: 0.05 },
  grin: { w: 1.15, c: 0.32, up: 0.06, lo: 0.4, p: 0.8, fwd: 0, beak: 0.3 },
  o: { w: 0.5, c: 0, up: 0.34, lo: 0.36, p: 0.5, fwd: 0.18, beak: 0.45 },
  ew: { w: 1.02, c: -0.12, up: 0.1, lo: 0.13, p: 0.25, fwd: 0, beak: 0.12 },
  yawn: { w: 0.82, c: 0, up: 0.3, lo: 1.0, p: 0.55, fwd: 0, beak: 1 },
  whistle: { w: 0.3, c: 0, up: 0.11, lo: 0.11, p: 0.5, fwd: 0.35, beak: 0.1 },
  gargle: { w: 0.7, c: 0.04, up: 0.24, lo: 0.52, p: 0.6, fwd: 0, beak: 0.55 },
};
const SHAPE_NAMES = Object.keys(SHAPES) as MouthShape[];

interface MuzzleDef {
  lipR: number; // lip radius, in half-widths
  wrap: number; // corners curve back by wrap·u²
  openD: number; // lower lip drop at mouthOpen = 1
  /** Teeth across the front band, the band half-span (in half-widths), tooth height (half-widths), band thickness (in tooth widths). */
  teeth: number;
  teethSpan: number;
  toothH: number;
  toothT: number;
  skin: string;
  lip: string;
  /** Lip section [height, depth] and how far the lip normals are bent toward the face (see makeTube). */
  lipAspect: [number, number];
  lipSoften: number;
  /** How deep the grooves between the teeth are cut (1 = cartoon-chunky; small = a clean, smooth strip). */
  groove: number;
}
const MUZZLES: Record<Exclude<Muzzle, 'beak'>, MuzzleDef> = {
  buffalo: { lipR: 0.075, wrap: 0.35, openD: 0.8, teeth: 5, teethSpan: 0.6, toothH: 0.3, toothT: 0.42, skin: PAL.bholu, lip: PAL.bholuLip, lipAspect: [1, 0.55], lipSoften: 0.55, groove: 1 },
  girl: { lipR: 0.055, wrap: 0.25, openD: 0.7, teeth: 6, teethSpan: 0.56, toothH: 0.19, toothT: 0.4, skin: PAL.munniSkin, lip: '#b5605a', lipAspect: [1, 1], lipSoften: 0, groove: 0.12 }, // a clean white strip: barely-there grooves
};

const MOUTH_N = 17;

/** Normalised shape weights (sum 1, 'neutral' takes whatever is left). */
function shapeWeights(m: FaceControls['mouth']): number[] {
  const w = SHAPE_NAMES.map((s) => Math.max(0, m[s] ?? 0));
  const total = w.reduce((a, b) => a + b, 0);
  if (total > 1) for (let i = 0; i < w.length; i++) w[i] /= total;
  const left = 1 - Math.min(1, total);
  w[0] += left; // SHAPE_NAMES[0] is 'neutral'
  return w;
}

// ---------------------------------------------------------------------------------------------- the rig

const LID_T = Math.PI * 0.6; // lid shell half-coverage from its pole
const LID_EDGE = Math.PI / 2 - LID_T; // = −0.314: front elevation of an unrotated upper lid's rim

export function buildFace(opts: FaceOpts): { group: THREE.Group; set(f: FaceControls): void } {
  const r = opts.eyeSize;
  const group = new THREE.Group();
  group.name = 'face';
  const inner = new THREE.Group(); // squash/stretch lives here so the character can move `group` freely
  group.add(inner);

  const isBeak = opts.muzzle === 'beak';
  const mz = isBeak ? null : MUZZLES[opts.muzzle as Exclude<Muzzle, 'beak'>];
  const skinCol = opts.skinColor ?? (isBeak ? PAL.mithu : mz!.skin);

  // materials (one set per face, so per-character values never leak)
  const M = {
    white: new THREE.MeshPhysicalMaterial({ color: PAL.eyeWhite, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06 }),
    iris: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04 }),
    spark: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
    lid: clay(skinCol, 0.66),
    lash: clay(opts.browColor, 0.7),
    brow: clay(opts.browColor, 0.72),
    dark: clay(PAL.pupil, 0.5),
    blush: new THREE.MeshPhysicalMaterial({ color: PAL.blush, roughness: 0.8, transparent: true, opacity: 0, depthWrite: false }),
    cheek: clay(opts.mouthSkinColor ?? skinCol, 0.66),
  };
  M.lid.side = THREE.DoubleSide;

  // ---- eyes
  const aspect = opts.eyeAspect ?? [1, 1.08, 0.92];
  const irisCol = new THREE.Color(opts.irisColor ?? PAL.irisBrown);
  const irisGeo = (() => {
    const theta = 0.56;
    const g = capZ(r * 1.004, theta, 32, 14);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const pupil = new THREE.Color(PAL.pupil);
    const light = irisCol.clone().lerp(new THREE.Color('#ffffff'), 0.3);
    const rim = irisCol.clone().lerp(new THREE.Color('#000000'), 0.55);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const v = _a.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
      const k = Math.acos(clamp(v.z, -1, 1)) / theta; // 0 centre … 1 rim
      if (k < 0.45) c.copy(pupil);
      else if (k < 0.62) c.copy(pupil).lerp(light, (k - 0.45) / 0.17);
      else c.copy(light).lerp(rim, (k - 0.62) / 0.38);
      c.toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  })();
  const ballGeo = new THREE.SphereGeometry(r, 36, 24);
  const upperLidGeo = new THREE.SphereGeometry(r * 1.07, 36, 14, 0, Math.PI * 2, 0, LID_T);
  const lowerLidGeo = new THREE.SphereGeometry(r * 1.06, 36, 14, 0, Math.PI * 2, Math.PI - LID_T, LID_T);
  // The lids are shells round the eyeball, so where they ring an open eye their true normals point out
  // sideways and they shade as dark circles round the eyes. Bend the normals halfway toward the face's
  // forward direction (as seen from each lid at its open rest angle) so lids shade like the skin they grow from.
  bendNormals(upperLidGeo, new THREE.Vector3(0, -Math.sin(1.2), Math.cos(1.2)), 0.5);
  bendNormals(lowerLidGeo, new THREE.Vector3(0, Math.sin(1.06), Math.cos(1.06)), 0.5);
  const rimGeo = (rad: number, thick: number, y: number) => {
    const g = new THREE.TorusGeometry(rad, thick, 8, 28, Math.PI);
    g.rotateX(Math.PI / 2); // front half-circle in the XZ plane
    g.translate(0, y, 0);
    return g;
  };
  const upperRimGeo = rimGeo(r * 1.07 * Math.sin(LID_T), r * 0.06, r * 1.07 * Math.cos(LID_T));
  const lowerRimGeo = rimGeo(r * 1.06 * Math.sin(LID_T), r * 0.035, -r * 1.06 * Math.cos(LID_T));
  const sparkGeo = new THREE.SphereGeometry(1, 16, 10);
  const xGeo = (() => {
    const L = r * 0.75;
    const prof = (s: number) => r * 0.13 * Math.pow(Math.sin(Math.PI * s), 0.35);
    const a = staticTube([new THREE.Vector3(-L, -L, 0), new THREE.Vector3(0, 0, 0), new THREE.Vector3(L, L, 0)], 10, prof);
    const b = staticTube([new THREE.Vector3(-L, L, 0), new THREE.Vector3(0, 0, 0.01 * r), new THREE.Vector3(L, -L, 0)], 10, prof);
    return [a, b];
  })();

  interface Eye {
    side: 1 | -1;
    look: THREE.Group;
    iris: THREE.Mesh;
    upper: THREE.Group;
    lower: THREE.Group;
    sparks: THREE.Group;
    x: THREE.Group;
  }
  const eyes: Eye[] = ([1, -1] as const).map((side) => {
    const eye = new THREE.Group();
    eye.name = side === 1 ? 'eyeL' : 'eyeR';
    eye.position.set((side * opts.eyeSpacing) / 2, 0, 0);
    eye.rotation.z = side * (opts.eyeTilt ?? 0);
    inner.add(eye);
    const shape = new THREE.Group();
    shape.scale.set(aspect[0], aspect[1], aspect[2]);
    eye.add(shape);
    shape.add(mesh(ballGeo, M.white, 'eyeball'));
    const look = new THREE.Group();
    const iris = mesh(irisGeo, M.iris, 'iris');
    look.add(iris);
    shape.add(look);
    // two highlights fixed to the eye (reflections of the key light), flattened onto the cornea
    const sparks = new THREE.Group();
    const addSpark = (dir: THREE.Vector3, size: number) => {
      const s = mesh(sparkGeo, M.spark);
      s.castShadow = false;
      dir.normalize();
      s.position.copy(dir).multiplyScalar(r * 1.012);
      s.quaternion.setFromUnitVectors(AX_Z, dir);
      s.scale.set(size * r, size * r * 1.15, size * r * 0.22);
      sparks.add(s);
    };
    addSpark(new THREE.Vector3(-0.36, 0.42, 0.83), 0.17);
    addSpark(new THREE.Vector3(0.3, -0.28, 0.91), 0.075);
    shape.add(sparks);
    const upper = new THREE.Group();
    upper.add(mesh(upperLidGeo, M.lid, 'lidUpper'), mesh(upperRimGeo, M.lash));
    const lower = new THREE.Group();
    lower.add(mesh(lowerLidGeo, M.lid, 'lidLower'), mesh(lowerRimGeo, M.lid));
    shape.add(upper, lower);
    const x = new THREE.Group();
    x.position.z = r * 1.12;
    for (const g of xGeo) x.add(mesh(g, M.dark));
    shape.add(x);
    return { side, look, iris, upper, lower, sparks, x };
  });

  // ---- brows
  interface Brow {
    side: 1 | -1;
    g: THREE.Group;
    y0: number;
  }
  const brows: Brow[] = [];
  if (opts.brows !== false) {
    const bw = r * 0.95;
    const browPts = (side: 1 | -1) =>
      Array.from({ length: 13 }, (_, i) => {
        const s = i / 12; // 0 inner … 1 outer
        const x = (s * 2 - 1) * bw * side;
        const u = s * 2 - 1;
        return new THREE.Vector3(x, r * 0.2 * (1 - u * u), -r * 0.18 * u * u);
      });
    const prof = (s: number) => r * 0.17 * Math.pow(Math.sin(Math.PI * s), 0.45) * (1.15 - 0.45 * s);
    for (const side of [1, -1] as const) {
      const g = new THREE.Group();
      g.name = side === 1 ? 'browL' : 'browR';
      const y0 = r * aspect[1] * 1.42;
      g.position.set((side * opts.eyeSpacing) / 2, y0, r * aspect[2] * 0.55);
      g.add(mesh(staticTube(browPts(side), 12, prof, AX_Z, [1, 0.62]), M.brow, 'brow'));
      inner.add(g);
      brows.push({ side, g, y0 });
    }
  }

  // ---- blush
  const blushGeo = new THREE.SphereGeometry(r * 0.55, 20, 12);
  blushGeo.scale(1.25, 0.8, 0.22);
  const bp = opts.blushPos ?? [opts.eyeSpacing / 2 + r * 0.35, -r * 1.3, r * 0.75];
  const blushes = ([1, -1] as const).map((side) => {
    const b = mesh(blushGeo, M.blush, 'blush');
    b.castShadow = false;
    b.position.set(bp[0] * side, bp[1], bp[2]);
    inner.add(b);
    return b;
  });

  // ---- mouth
  const mouth = new THREE.Group();
  mouth.name = 'mouth';
  const mp = opts.mouthPos ?? [0, -r * 2.4, r * 0.4];
  mouth.position.set(mp[0], mp[1], mp[2]);
  inner.add(mouth);
  const cheekGeo = new THREE.SphereGeometry(1, 24, 16);
  const cheeks: THREE.Mesh[] = [];

  let setMouth: (f: FaceControls, w: number[]) => void;
  const setTeeth: ((f: FaceControls) => void)[] = [];

  if (isBeak) {
    const R0 = opts.mouthWidth / 2;
    const L = opts.mouthWidth * 1.5;
    const beakMat = clay(opts.beakColor ?? PAL.beak, 0.45);
    const base = (s: number) => Math.sqrt(Math.min(1, s / 0.07));
    const upperPts = bezier(new THREE.Vector3(0, R0 * 0.15, -R0 * 0.4), new THREE.Vector3(0, R0 * 0.2, L * 0.55), new THREE.Vector3(0, -L * 0.05, L * 0.85), new THREE.Vector3(0, -L * 0.5, L * 0.72), 22);
    const upperBeak = mesh(staticTube(upperPts, 16, (s) => R0 * base(s) * Math.pow(1 - s, 0.75), AX_X, [0.85, 1.05]), beakMat, 'beakUpper');
    mouth.add(upperBeak);
    const jaw = new THREE.Group();
    jaw.name = 'beakJaw';
    jaw.position.set(0, -R0 * 0.45, -R0 * 0.2);
    const lowerPts = bezier(new THREE.Vector3(0, 0, -R0 * 0.2), new THREE.Vector3(0, -R0 * 0.25, L * 0.3), new THREE.Vector3(0, -R0 * 0.2, L * 0.45), new THREE.Vector3(0, -R0 * 0.05, L * 0.55), 16);
    jaw.add(mesh(staticTube(lowerPts, 14, (s) => R0 * 0.62 * base(s) * Math.pow(1 - s, 0.8), AX_X, [0.6, 0.95]), beakMat, 'beakLower'));
    const tongue = mesh(new THREE.SphereGeometry(R0 * 0.32, 16, 10), clay(PAL.tongue, 0.5), 'tongue');
    tongue.scale.set(1, 0.45, 1.4);
    tongue.position.set(0, R0 * 0.08, L * 0.18);
    jaw.add(tongue);
    mouth.add(jaw);
    const gullet = mesh(new THREE.SphereGeometry(R0 * 0.55, 16, 12), clay(PAL.mouthIn, 0.8), 'mouthIn');
    gullet.position.set(0, -R0 * 0.3, R0 * 0.05);
    mouth.add(gullet);
    for (const side of [1, -1]) {
      const c = mesh(cheekGeo, M.cheek, 'cheek');
      c.position.set(side * R0 * 1.15, -R0 * 0.2, -R0 * 0.35);
      mouth.add(c);
      cheeks.push(c);
    }
    setMouth = (f, w) => {
      let open = 0;
      SHAPE_NAMES.forEach((s, i) => (open += w[i] * SHAPES[s].beak));
      jaw.rotation.x = 0.8 * clamp(open + f.mouthOpen * 0.8, 0, 1.2);
      const puff = clamp(f.cheekPuff);
      for (const c of cheeks) {
        c.visible = puff > 0.01;
        c.scale.setScalar(Math.max(1e-3, R0 * 0.5 * puff));
      }
    };
  } else {
    const def = mz!;
    const hw = opts.mouthWidth / 2;
    const R = def.lipR * hw;
    // per-shape lip curves, precomputed
    const curves = SHAPE_NAMES.map((s) => {
      const d = SHAPES[s];
      const up: THREE.Vector3[] = [];
      const lo: THREE.Vector3[] = [];
      for (let i = 0; i < MOUTH_N; i++) {
        const u = (i / (MOUTH_N - 1)) * 2 - 1;
        const q = 1 - u * u;
        const bump = Math.pow(q, d.p);
        const z = (d.fwd * q - def.wrap * u * u) * hw;
        up.push(new THREE.Vector3(d.w * u * hw, (d.c * u * u + d.up * bump) * hw, z));
        lo.push(new THREE.Vector3(d.w * u * hw, (d.c * u * u - d.lo * bump) * hw, z));
      }
      return { up, lo };
    });
    const UP = Array.from({ length: MOUTH_N }, () => new THREE.Vector3());
    const LO = Array.from({ length: MOUTH_N }, () => new THREE.Vector3());
    const lipMat = clay(opts.lipColor ?? def.lip, 0.55);
    const lipProf = (s: number) => R * (0.5 + 0.5 * Math.pow(Math.sin(Math.PI * s), 0.7));
    const upperLip = makeTube(MOUTH_N, 12, lipProf, AX_Z, def.lipAspect, def.lipSoften);
    const lowerLip = makeTube(MOUTH_N, 12, (s) => lipProf(s) * 1.1, AX_Z, def.lipAspect, def.lipSoften);
    mouth.add(mesh(upperLip.geo, lipMat, 'lipUpper'), mesh(lowerLip.geo, lipMat, 'lipLower'));
    const cornerGeo = new THREE.SphereGeometry(R * 0.5, 14, 10);
    const corners = [mesh(cornerGeo, lipMat, 'lipCorner'), mesh(cornerGeo, lipMat, 'lipCorner')];
    mouth.add(...corners);

    // interior: a strip between the lip curves, set back a little
    const inPos = new Float32Array(MOUTH_N * 2 * 3);
    const inNrm = new Float32Array(MOUTH_N * 2 * 3);
    for (let i = 0; i < MOUTH_N * 2; i++) inNrm[i * 3 + 2] = 1;
    const inIdx: number[] = [];
    for (let i = 0; i < MOUTH_N - 1; i++) {
      const a = i * 2;
      inIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const inGeo = new THREE.BufferGeometry();
    const inAttr = new THREE.BufferAttribute(inPos, 3);
    inGeo.setAttribute('position', inAttr);
    inGeo.setAttribute('normal', new THREE.BufferAttribute(inNrm, 3));
    inGeo.setIndex(inIdx);
    const inMat = clay(PAL.mouthIn, 0.85);
    inMat.side = THREE.DoubleSide;
    const interior = mesh(inGeo, inMat, 'mouthIn');
    interior.castShadow = false;
    mouth.add(interior);

    // tongue
    const tongue = mesh(new THREE.SphereGeometry(1, 24, 14), clay(PAL.tongue, 0.5), 'tongue');
    tongue.castShadow = false;
    mouth.add(tongue);

    // sample a blended curve at u ∈ [−1, 1]
    const sample = (arr: THREE.Vector3[], u: number, out: THREE.Vector3) => {
      const f = ((u + 1) / 2) * (MOUTH_N - 1);
      const i = Math.min(MOUTH_N - 2, Math.floor(f));
      return out.lerpVectors(arr[i], arr[i + 1], f - i);
    };
    const _u = new THREE.Vector3();
    const _l = new THREE.Vector3();

    // teeth: cartoon tooth BANDS, not separate beads. The front set is one continuous rounded strip that hangs
    // from the upper lip along the mouth arc (soft bevelled edges, shallow grooves between the teeth), plus a
    // matching lower strip that rises from the lower lip only when the mouth opens wide. The back set is four
    // short strips near the corners, upper and lower. Each strip is clipped column by column to the opening
    // between the lips, so it never pokes through a closed lip. Dirt is the material colour (dirty → clean)
    // times a static plaque mask in the vertex colours (gumline, between the teeth, soft patches and streaks)
    // that fades out as the teeth get clean.
    if (opts.hasTeeth) {
      const span = def.teethSpan;
      const pitch = (2 * span * hw) / def.teeth;
      const toothH = def.toothH * hw;
      const T = pitch * def.toothT; // band thickness (front to back)
      const RAD = 20;
      const dirty = new THREE.Color(PAL.teethDirty);
      const clean = new THREE.Color(PAL.teethClean);
      // the plaque multiplier, so dirty × plaqueMul = PAL.teethPlaque
      const plaque = new THREE.Color(PAL.teethPlaque);
      const plaqueMul = new THREE.Color(Math.min(1, plaque.r / dirty.r), Math.min(1, plaque.g / dirty.g), Math.min(1, plaque.b / dirty.b));
      // a rounded-rectangle section: a superellipse, bevelled rather than boxy
      const sp = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
      const SEC = Array.from({ length: RAD }, (_, j) => {
        const a = (j / RAD) * Math.PI * 2;
        return { c: Math.cos(a), s: Math.sin(a), sz: sp(Math.cos(a), 0.45), sy: sp(Math.sin(a), 0.4) };
      });

      interface Band {
        mesh: THREE.Mesh;
        /** Rewrite the strip for the current lip curves and plaque amount (0 clean … 1 fully dirty). */
        write(dirt: number): void;
      }
      /**
       * One strip from u0 to u1 along the mouth. `top`: hangs from the upper lip (else rises from the lower).
       * `teeth`: how many teeth the grooves divide it into. `h`: full height. `depth`: how far behind the lip.
       * `room(i)`: the column's share of the lip gap it may fill.
       */
      const makeBand = (
        mat: THREE.Material,
        u0: number,
        u1: number,
        top: boolean,
        teeth: number,
        h: number,
        depth: number,
        room: (gap: number) => number,
        seed: number,
      ): Band => {
        const NU = Math.max(9, Math.round(Math.abs(u1 - u0) * 40) + 1);
        const pos = new Float32Array(NU * RAD * 3);
        const col = new Float32Array(NU * RAD * 3);
        const idx: number[] = [];
        for (let i = 0; i < NU - 1; i++) {
          for (let j = 0; j < RAD; j++) {
            const a = i * RAD + j;
            const b = i * RAD + ((j + 1) % RAD);
            idx.push(a, a + RAD, b, b, a + RAD, b + RAD);
          }
        }
        const geo = new THREE.BufferGeometry();
        const pAttr = new THREE.BufferAttribute(pos, 3);
        const cAttr = new THREE.BufferAttribute(col, 3);
        geo.setAttribute('position', pAttr);
        geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(NU * RAD * 3), 3));
        geo.setAttribute('color', cAttr);
        geo.setIndex(idx);
        const m = mesh(geo, mat, 'teethBand');
        m.castShadow = false;

        // static per-column values: the groove between teeth, the end taper, and the plaque mask per vertex
        const rnd = rng(seed);
        const blobs = Array.from({ length: 3 + Math.round(teeth * 0.6) }, () => ({
          u: rnd(),
          v: 0.15 + rnd() * 0.7,
          ru: 0.04 + rnd() * 0.07,
          rv: 0.12 + rnd() * 0.2,
          k: 0.55 + rnd() * 0.45,
        }));
        const streakPhase = rnd() * 6.28;
        const cols = Array.from({ length: NU }, (_, i) => {
          const s = i / (NU - 1);
          const ut = s * teeth;
          const dd = Math.abs(ut - Math.round(ut)); // distance to the nearest tooth boundary, in teeth
          const inside = Math.round(ut) > 0 && Math.round(ut) < teeth; // the strip's own ends are not grooves
          // (a shallow groove is also a wider, softer one, so it never shades as a thin dark line)
          const gw = 0.08 / Math.sqrt(Math.max(0.1, def.groove));
          const groove = inside ? Math.exp(-Math.pow(dd / gw, 2)) : 0;
          const end = Math.sqrt(Math.min(1, Math.min(s, 1 - s) / 0.05)); // closes each end smoothly
          const arc = 0.78 + 0.22 * Math.pow(Math.sin(Math.PI * s), 0.6); // shorter teeth toward the corners
          return { u: lerp(u0, u1, s), s, groove, end, arc };
        });
        const mask = new Float32Array(NU * RAD);
        for (let i = 0; i < NU; i++) {
          const { s, groove } = cols[i];
          for (let j = 0; j < RAD; j++) {
            const v = top ? (1 - SEC[j].sy) / 2 : (1 + SEC[j].sy) / 2; // 0 at the gum … 1 at the biting edge
            const gum = 1 - sm(0.05, 0.42, v);
            let blob = 0;
            for (const b of blobs) blob = Math.max(blob, b.k * Math.exp(-Math.pow((s - b.u) / b.ru, 2) - Math.pow((v - b.v) / b.rv, 2)));
            const streak = 0.45 * Math.pow(0.5 + 0.5 * Math.sin(s * teeth * 4.7 + streakPhase + 2.2 * Math.sin(v * 3.1)), 8) * (1 - sm(0.3, 0.9, v));
            mask[i * RAD + j] = clamp(Math.max(0.95 * gum, 0.85 * groove * (1 - 0.4 * v), blob, streak));
          }
        }

        const P = new THREE.Vector3();
        const Q = new THREE.Vector3();
        const tmp = new THREE.Vector3();
        const write = (dirt: number) => {
          let tallest = 0;
          for (let i = 0; i < NU; i++) {
            const { u, groove, end, arc } = cols[i];
            sample(UP, u, _u);
            sample(LO, u, _l);
            const hc = Math.min(h * arc, room(_u.y - _l.y - R * 0.6)) * end;
            tallest = Math.max(tallest, hc);
            // the outward direction of the mouth arc at this column (in XZ), so the strip wraps with the corners
            const du = 0.02;
            sample(top ? UP : LO, clamp(u + du, -1, 1), P);
            sample(top ? UP : LO, clamp(u - du, -1, 1), Q);
            tmp.subVectors(P, Q);
            let nx = -tmp.z;
            let nz = tmp.x;
            const nl = Math.hypot(nx, nz) || 1;
            nx /= nl;
            nz /= nl;
            const base = top ? _u : _l;
            const cy = top ? base.y - hc / 2 : base.y + hc / 2;
            const cx = base.x - nx * depth;
            const cz = base.z - nz * depth;
            const th = T * end;
            for (let j = 0; j < RAD; j++) {
              const { c, s: sn, sz, sy } = SEC[j];
              const front = Math.pow(Math.max(0, c), 1.5);
              const off = (sz * th) / 2 - def.groove * groove * front * th * 0.16; // a soft groove between the teeth on the front face
              // a little scallop on the biting edge where two teeth meet
              const edge = top ? Math.max(0, -sn) : Math.max(0, sn);
              const y = cy + (sy * hc) / 2 + (top ? 1 : -1) * def.groove * groove * edge * hc * 0.06;
              const o = (i * RAD + j) * 3;
              pos[o] = cx + nx * off;
              pos[o + 1] = y;
              pos[o + 2] = cz + nz * off;
              const k = mask[i * RAD + j] * dirt;
              col[o] = lerp(1, plaqueMul.r, k);
              col[o + 1] = lerp(1, plaqueMul.g, k);
              col[o + 2] = lerp(1, plaqueMul.b, k);
            }
          }
          m.visible = tallest > h * 0.04;
          pAttr.needsUpdate = true;
          cAttr.needsUpdate = true;
          geo.computeVertexNormals();
          geo.computeBoundingSphere();
        };
        return { mesh: m, write };
      };

      const makeSet = (name: string, key: 'teethClean' | 'backTeethClean', bands: ((mat: THREE.Material) => Band)[]) => {
        const g = new THREE.Group();
        g.name = name;
        mouth.add(g);
        const mat = new THREE.MeshPhysicalMaterial({ color: PAL.teethClean, vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 });
        const list = bands.map((b) => b(mat));
        for (const b of list) g.add(b.mesh);
        setTeeth.push((f) => {
          const k = clamp(f[key]);
          mat.color.lerpColors(dirty, clean, k);
          mat.roughness = lerp(0.55, 0.26, k);
          mat.clearcoat = lerp(0.15, 1, k);
          mat.clearcoatRoughness = lerp(0.4, 0.08, k);
          for (const b of list) b.write(1 - k); // after setMouth, so the lips are already in place
        });
      };
      const lowH = toothH * 0.8;
      makeSet('teethFront', 'teethClean', [
        (mat) => makeBand(mat, -span, span, true, def.teeth, toothH, R * 0.3 + T * 0.1, (gap) => Math.max(0, gap), 7),
        // the lower strip rises only once the opening is taller than the upper teeth
        (mat) => makeBand(mat, -span * 0.85, span * 0.85, false, Math.max(3, def.teeth - 1), lowH, R * 0.45 + T * 0.2, (gap) => Math.max(0, gap - toothH * 1.5), 11),
      ]);
      const backH = toothH * 0.7;
      const backBands: ((mat: THREE.Material) => Band)[] = [];
      for (const [a, b] of [
        [-0.93, -0.68],
        [0.68, 0.93],
      ]) {
        backBands.push(
          (mat) => makeBand(mat, a, b, true, 2, backH, R * 0.7 + T * 0.4, (gap) => Math.max(0, gap * 0.5), Math.round(13 + a * 10)),
          (mat) => makeBand(mat, a, b, false, 2, backH, R * 0.7 + T * 0.4, (gap) => Math.max(0, gap * 0.5), Math.round(17 + b * 10)),
        );
      }
      makeSet('teethBack', 'backTeethClean', backBands);
    }

    for (const side of [1, -1]) {
      const c = mesh(cheekGeo, M.cheek, 'cheek');
      c.position.set(side * hw * 1.15, hw * 0.05, -R - def.wrap * hw);
      mouth.add(c);
      cheeks.push(c);
    }

    setMouth = (f, w) => {
      for (let i = 0; i < MOUTH_N; i++) {
        UP[i].set(0, 0, 0);
        LO[i].set(0, 0, 0);
        for (let s = 0; s < SHAPE_NAMES.length; s++) {
          if (w[s] === 0) continue;
          UP[i].addScaledVector(curves[s].up[i], w[s]);
          LO[i].addScaledVector(curves[s].lo[i], w[s]);
        }
      }
      // jaw drop on top of the shape
      const open = clamp(f.mouthOpen, 0, 1.2);
      for (let i = 0; i < MOUTH_N; i++) {
        const u = (i / (MOUTH_N - 1)) * 2 - 1;
        const q = Math.pow(1 - u * u, 0.6);
        LO[i].y -= open * def.openD * hw * q;
        UP[i].y += open * 0.06 * hw * q;
        UP[i].x *= 1 - 0.12 * open;
        LO[i].x *= 1 - 0.12 * open;
      }
      upperLip.write(UP);
      lowerLip.write(LO);
      corners[0].position.copy(UP[0]);
      corners[1].position.copy(UP[MOUTH_N - 1]);
      for (let i = 0; i < MOUTH_N; i++) {
        inPos.set([UP[i].x, UP[i].y, UP[i].z - R * 0.6], i * 6);
        inPos.set([LO[i].x, LO[i].y, LO[i].z - R * 0.6], i * 6 + 3);
      }
      inAttr.needsUpdate = true;
      inGeo.computeBoundingSphere();

      const wb = (UP[MOUTH_N - 1].x - UP[0].x) / (2 * hw);
      const gap = UP[(MOUTH_N - 1) / 2].y - LO[(MOUTH_N - 1) / 2].y;
      const k = clamp((gap - 0.1 * hw) / (0.45 * hw));
      tongue.visible = k > 0.01;
      tongue.scale.set(hw * 0.42 * clamp(wb, 0.3, 1), Math.max(1e-3, hw * 0.16 * k), hw * 0.3);
      const mid = LO[(MOUTH_N - 1) / 2];
      tongue.position.set(0, mid.y + hw * 0.1 * k, mid.z - R * 0.5);

      const puff = clamp(f.cheekPuff);
      for (const c of cheeks) {
        c.visible = puff > 0.01;
        c.scale.setScalar(Math.max(1e-3, hw * 0.45 * puff));
      }
    };
  }

  // ---------------------------------------------------------------------------------------- set
  const set = (f: FaceControls) => {
    const w = shapeWeights(f.mouth);
    const smileW = clamp((f.mouth.smile ?? 0) + (f.mouth.grin ?? 0));
    const xe = clamp(f.xEyes ?? 0);

    for (const e of eyes) {
      const open = clamp(e.side === 1 ? f.eyeOpenL : f.eyeOpenR, 0, 1.3);
      const upperEdge = lerp(-0.25, 0.886, open); // rim front elevation (rad); 0.886 ≈ wide open
      e.upper.rotation.set(LID_EDGE - upperEdge, 0, 0);
      const lowerEdge = lerp(-0.22, -0.75 + 0.32 * smileW, clamp(open)); // smiles push the lower lid up
      e.lower.rotation.set(-LID_EDGE - lowerEdge, 0, 0);
      // cross: each pupil turns toward the nose (the left eye, +X, turns toward −X)
      e.look.rotation.set(-clamp(f.lookY, -1, 1) * 0.45, clamp(f.lookX, -1, 1) * 0.55 - e.side * clamp(f.cross ?? 0) * 0.5, 0);
      e.iris.visible = xe < 0.5;
      e.sparks.visible = xe < 0.5;
      e.x.visible = xe > 0.01;
      e.x.scale.setScalar(Math.max(1e-3, xe));
    }

    for (const b of brows) {
      const v = clamp(b.side === 1 ? f.browL : f.browR, -1, 1);
      // L (+X): its inner end is toward −X, so raising the inner end is a negative Z roll; mirrored for R
      b.g.rotation.set(0, 0, -b.side * v * 0.42);
      b.g.position.y = b.y0 + clamp(f.browUp, -1, 1) * r * 0.45 + Math.min(0, v) * r * 0.15;
    }

    const bl = clamp(f.blush);
    M.blush.opacity = 0.7 * bl;
    for (const b of blushes) b.visible = bl > 0.01;

    setMouth(f, w);
    for (const t of setTeeth) t(f);

    const s = clamp(f.squash, -1, 1);
    inner.scale.set(1 + 0.12 * s, 1 - 0.22 * s, 1 + 0.12 * s);
  };

  set(NEUTRAL_FACE);
  return { group, set };
}
