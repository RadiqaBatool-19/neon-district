// The common character interface: the only thing the rest of the film talks to (spec §5).
// Bodies build geometry and apply poses; acting/ computes poses from film time. A pose is pure data, and
// apply() is stateless: it resets the whole rig to rest before applying, so seeking gives identical frames.
import * as THREE from 'three';

export type MouthShape = 'neutral' | 'smile' | 'grin' | 'o' | 'ew' | 'yawn' | 'whistle' | 'gargle';

/**
 * Face values. Ranges (soft, not clamped by the type):
 * - eyeOpenL/R 0 closed … 1 open (up to ~1.2 wide)
 * - lookX/lookY -1 … 1: +lookX turns the gaze toward +X (the character's own left, screen right when facing the camera), +lookY up
 * - browL/browR -1 angry (inner end down) … 1 worried (inner end up); browUp -1 low … 1 raised
 * - mouth: weights per shape; whatever is left of 1 is 'neutral'
 * - mouthOpen 0 … 1 jaw drop on top of the shape; cheekPuff, blush 0 … 1
 * - squash -1 stretched … 1 squashed
 * - teethClean (front) and backTeethClean (back) 0 dirty … 1 bright white, independent
 * - xEyes 0 … 1 fainted X-eyes (the fly)
 * - cross 0 … 1 cross-eyed: both pupils turn inward (Task 14: Bholu watching the fly on his nose)
 */
export interface FaceControls {
  eyeOpenL: number;
  eyeOpenR: number;
  lookX: number;
  lookY: number;
  browL: number;
  browR: number;
  browUp: number;
  mouth: Partial<Record<MouthShape, number>>;
  mouthOpen: number;
  cheekPuff: number;
  blush: number;
  squash: number;
  teethClean: number;
  backTeethClean: number;
  xEyes?: number;
  cross?: number;
}

export const NEUTRAL_FACE: FaceControls = Object.freeze({
  eyeOpenL: 1,
  eyeOpenR: 1,
  lookX: 0,
  lookY: 0,
  browL: 0,
  browR: 0,
  browUp: 0,
  mouth: Object.freeze({}) as Partial<Record<MouthShape, number>>,
  mouthOpen: 0,
  cheekPuff: 0,
  blush: 0,
  squash: 0,
  teethClean: 1,
  backTeethClean: 1,
  xEyes: 0,
  cross: 0,
}) as FaceControls;

export type Vec3 = [number, number, number];

/**
 * A pose. `joints` are Euler XYZ offsets in radians from each joint's rest rotation (missing = rest);
 * `root.pos` / `root.rotY` are offsets from the root's rest transform (missing = rest);
 * `face` is merged onto NEUTRAL_FACE.
 */
export interface Pose {
  root?: { pos: Vec3; rotY: number };
  joints: Record<string, Vec3>;
  face: Partial<FaceControls>;
}

export interface Character {
  name: string;
  root: THREE.Group;
  joints: Record<string, THREE.Object3D>;
  anchors: Record<string, THREE.Object3D>;
  apply(p: Pose): void;
  dispose(): void;
}

/** a·(1−k) + b·k: exact at both ends (k=0 gives a, k=1 gives b, bit for bit). */
const mix = (a: number, b: number, k: number) => a * (1 - k) + b * k;
const mix3 = (a: Vec3, b: Vec3, k: number): Vec3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const ZERO3: Vec3 = [0, 0, 0];
/**
 * Turn from a to b along the shorter arc. Within half a turn it is plain mix (exact at both ends); farther
 * apart it goes the short way round and ends on an angle equal to b modulo 2π.
 */
const mixAngle = (a: number, b: number, k: number) => {
  const d = b - a;
  if (Math.abs(d) <= Math.PI) return mix(a, b, k);
  const w = d - 2 * Math.PI * Math.round(d / (2 * Math.PI));
  return a + w * k;
};

type ScalarFaceKey = Exclude<keyof FaceControls, 'mouth'>;

/**
 * Lerp two poses. Joints missing from one side count as 0 (rest); face keys missing from one side take
 * NEUTRAL_FACE; mouth weights lerp per key (missing = 0); the root turn (rotY) goes the shorter way round.
 * The result holds only keys present in a or b.
 */
export function blendPose(a: Pose, b: Pose, k: number): Pose {
  const joints: Record<string, Vec3> = {};
  for (const name of new Set([...Object.keys(a.joints), ...Object.keys(b.joints)])) {
    joints[name] = mix3(a.joints[name] ?? ZERO3, b.joints[name] ?? ZERO3, k);
  }

  const face: Partial<FaceControls> = {};
  const keys = new Set([...Object.keys(a.face), ...Object.keys(b.face)]) as Set<keyof FaceControls>;
  for (const key of keys) {
    if (key === 'mouth') {
      const ma = a.face.mouth ?? {};
      const mb = b.face.mouth ?? {};
      const mouth: Partial<Record<MouthShape, number>> = {};
      for (const s of new Set([...Object.keys(ma), ...Object.keys(mb)]) as Set<MouthShape>) {
        mouth[s] = mix(ma[s] ?? 0, mb[s] ?? 0, k);
      }
      face.mouth = mouth;
    } else {
      const sk = key as ScalarFaceKey;
      face[sk] = mix(a.face[sk] ?? NEUTRAL_FACE[sk] ?? 0, b.face[sk] ?? NEUTRAL_FACE[sk] ?? 0, k);
    }
  }

  const out: Pose = { joints, face };
  if (a.root || b.root) {
    const ra = a.root ?? { pos: ZERO3, rotY: 0 };
    const rb = b.root ?? { pos: ZERO3, rotY: 0 };
    out.root = { pos: mix3(ra.pos, rb.pos, k), rotY: mixAngle(ra.rotY, rb.rotY, k) };
  }
  return out;
}

/** The full face for a partial one: NEUTRAL_FACE with the given values merged in (a fresh object). */
export function resolveFace(f: Partial<FaceControls>): FaceControls {
  return { ...NEUTRAL_FACE, ...f, mouth: { ...NEUTRAL_FACE.mouth, ...(f.mouth ?? {}) } };
}

/** Dispose every geometry, material and texture under `o`. */
export function disposeObject(o: THREE.Object3D) {
  const mats = new Set<THREE.Material>();
  const geos = new Set<THREE.BufferGeometry>();
  o.traverse((n) => {
    const m = n as THREE.Mesh;
    if (!m.isMesh) return;
    geos.add(m.geometry);
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mats.add(mat);
  });
  for (const g of geos) g.dispose();
  for (const mat of mats) {
    for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
    mat.dispose();
  }
}

interface Rest {
  pos: THREE.Vector3;
  rot: THREE.Euler;
  scale: THREE.Vector3;
}
const restOf = (o: THREE.Object3D): Rest => ({ pos: o.position.clone(), rot: o.rotation.clone(), scale: o.scale.clone() });
const resetTo = (o: THREE.Object3D, r: Rest) => {
  o.position.copy(r.pos);
  o.rotation.copy(r.rot);
  o.scale.copy(r.scale);
};

export interface CharacterSpec {
  name: string;
  root: THREE.Group;
  joints: Record<string, THREE.Object3D>;
  anchors?: Record<string, THREE.Object3D>;
  /** The face rig (from buildFace); set() is always called with a full face. */
  face?: { set(f: FaceControls): void };
  /**
   * Character-specific extras (ear flop from head turn, squash on the head…), run after the reset and the
   * joint/face application. Must be a pure function of `pose` and `face` and may only write to objects
   * that apply() resets (joints and root) or that it sets fully every call.
   */
  extra?: (pose: Pose, face: FaceControls) => void;
}

/**
 * Wrap a built rig as a Character. The rest transforms of the root and every joint are captured now
 * (build the rig in its rest pose first); apply() restores them before each pose.
 */
export function makeCharacter(spec: CharacterSpec): Character {
  const { name, root, joints, face, extra } = spec;
  const anchors = spec.anchors ?? {};
  const rootRest = restOf(root);
  const jointRest = Object.entries(joints).map(([n, o]) => [n, o, restOf(o)] as const);

  return {
    name,
    root,
    joints,
    anchors,
    apply(p: Pose) {
      resetTo(root, rootRest);
      if (p.root) {
        root.position.x += p.root.pos[0];
        root.position.y += p.root.pos[1];
        root.position.z += p.root.pos[2];
        root.rotation.y += p.root.rotY;
      }
      for (const [n, o, r] of jointRest) {
        resetTo(o, r);
        const v = p.joints[n];
        if (v) o.rotation.set(r.rot.x + v[0], r.rot.y + v[1], r.rot.z + v[2], r.rot.order);
      }
      const f = resolveFace(p.face);
      face?.set(f);
      extra?.(p, f);
    },
    dispose() {
      root.removeFromParent();
      disposeObject(root);
    },
  };
}
