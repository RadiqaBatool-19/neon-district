// PROPS (spec §5–6): toothbrushes, the toothpaste tube and its pea-sized dot, the neem datun, Mithu's little hand mirror,
// Munni's steel lota and cup, Mithu's tickling feather. Clay-look sculpts (sculpt.ts), colours from PAL.
//
// Props ride their holders' anchors, purely in t: a hold says who holds a prop from a time on, and the prop's
// world matrix at t is the holder's anchor matrix at t × a fixed grip offset (PROP_OFFSETS). A handoff
// (the hold's t) blends from the previous holder's grip to the new one over HANDOFF seconds, both evaluated
// at the current t. Nothing is re-parented and nothing remembers the last frame, so seeking is exact.
//
// Special hold anchors:
// - who 'world': the anchor names a spot registered with registerSpots (a world transform; no grip offset);
//   an unregistered spot is an error
// - rides (the paste only, who 'world'): anchor 'tube' sits the dot on the tube's nozzle, anchor 'brush' on
//   the brush's bristles, whoever holds that prop; holderAt('paste') is then the tube's or brush's holder
// - anchor 'hidden': the prop is not shown from that time on
import * as THREE from 'three';
import { PAL, clay } from './look';
import type { Character, Vec3 } from './characters/character';
import { cap, ell, geoOf, lump, meshOf, mottled, sculpt, smax, smin, type Sculpt } from './characters/sculpt';
import type { Who } from './acting/states';

export type PropId = 'brush' | 'miniBrush' | 'paste' | 'tube' | 'datun' | 'mirror' | 'lota' | 'cup' | 'feather';
export const PROP_IDS: readonly PropId[] = Object.freeze(['brush', 'miniBrush', 'paste', 'tube', 'datun', 'mirror', 'lota', 'cup', 'feather'] as PropId[]);

export interface Hold {
  prop: PropId;
  who: Who | 'world';
  anchor: string;
  t: number;
}

/** Seconds a handoff takes to blend from the old grip to the new one. */
export const HANDOFF = 0.25;

/** The toothpaste dot: pea-sized (for a kid's brush in a buffalo's hoof). */
export const PASTE_DOT_RADIUS = 0.0095; // ≤ 0.12 × BRUSH_HEAD_LENGTH (Task 13 checks it)
/** Length of the brush head (the bristle block) along the handle. */
export const BRUSH_HEAD_LENGTH = 0.08;

// ============================================================================================ prop frames
// Each prop is built in its own frame:
// - brush, miniBrush: handle along +Z (butt at z ≈ −0.03), the head at the +Z end, bristles facing +Y
// - paste: the dot centred on its origin, flattened a little in Y
// - tube: the crimped end at the origin, the body along +Z, the nozzle at +Z (TUBE_NOZZLE_Z), the flip-top
//   cap hinged open to the +X side
// - datun: a twig along +Z from 0, the chewed, frayed end at +Z
// - mirror: the grip at the origin, the handle down −Y, the glass above facing +Z
// - lota, cup: standing on the origin, +Y up
// - feather: the quill at the origin, the vane along +Z, flat in XZ

const BRUSH_LEN = 0.32; // butt to tip
const BRUSH_HEAD_Z = 0.29; // centre of the head
const BRISTLE_TOP_Y = 0.048;
const MINI = 0.32; // Mithu's tiny brush, as a fraction of Bholu's

/** Each tool's working end in its prop frame (the brush heads' bristle tops, the datun's chewed end): the FX tool tip. */
export const PROP_TIPS: Readonly<Record<'brush' | 'miniBrush' | 'datun', Readonly<Vec3>>> = Object.freeze({
  brush: Object.freeze([0, BRISTLE_TOP_Y, BRUSH_HEAD_Z] as Vec3),
  miniBrush: Object.freeze([0, BRISTLE_TOP_Y * MINI, BRUSH_HEAD_Z * MINI] as Vec3),
  datun: Object.freeze([0, 0.004, 0.19] as Vec3),
});

/** The dot on the bristles, in the brush's frame. */
const PASTE_ON_BRUSH = new THREE.Matrix4().makeTranslation(0, BRISTLE_TOP_Y + PASTE_DOT_RADIUS * 0.6, BRUSH_HEAD_Z + 0.002);
/** The tip of the tube's nozzle, in the tube's frame. */
export const TUBE_NOZZLE_Z = 0.112;
/** The dot just squeezed out of the nozzle, in the tube's frame. */
const PASTE_ON_TUBE = new THREE.Matrix4().makeTranslation(0, 0, TUBE_NOZZLE_Z + PASTE_DOT_RADIUS * 0.8);
/** The props the paste can ride, and where on them it sits. */
const RIDES: Record<string, { base: PropId; local: THREE.Matrix4 }> = { brush: { base: 'brush', local: PASTE_ON_BRUSH }, tube: { base: 'tube', local: PASTE_ON_TUBE } };

// ============================================================================================ grip offsets

interface Grip {
  pos: Vec3;
  rot: Vec3;
}

/** A grip from the prop's axes expressed in the anchor's frame (right-handed: X = Y × Z) and a position. */
function grip(pos: Vec3, yAxis: Vec3 = [0, 1, 0], zAxis: Vec3 = [0, 0, 1]): Grip {
  const Y = new THREE.Vector3(...yAxis).normalize();
  const Z = new THREE.Vector3(...zAxis).normalize();
  const X = new THREE.Vector3().crossVectors(Y, Z);
  const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  return { pos, rot: [e.x, e.y, e.z] };
}

const gripMatrix = (g: Grip) => new THREE.Matrix4().compose(new THREE.Vector3(...g.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...g.rot)), new THREE.Vector3(1, 1, 1));

function gripOf(m: THREE.Matrix4): Grip {
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  m.decompose(p, q, new THREE.Vector3());
  const e = new THREE.Euler().setFromQuaternion(q);
  return { pos: [p.x, p.y, p.z], rot: [e.x, e.y, e.z] };
}

// Bholu's hoof grips: local +Z out of the toe, +Y up the leg. The handle runs out of the hoof along the grip's
// −Y (up, when the hoof is curled in front of his chest), the bristles face the grip's −Z, clasped 11 cm up.
const HOOF_BRUSH = grip([0, 0.11, -0.012], [0, 0, -1], [0, -1, 0]);
// Munni's palm grips: local +Y up the arm, +Z out of the palm. A handle lies across the fist.
const FIST_R = (along: number): Grip => grip([along, 0, 0.012], [0, 0, 1], [-1, 0, 0]);
const FIST_L = (along: number): Grip => grip([-along, 0, 0.012], [0, 0, 1], [1, 0, 0]);
// Mithu's feet and beak: a twig or handle held crosswise (along the anchor's X)
const CROSS = (along: number, y = 0, z = 0): Grip => grip([-along, y, z], [0, 1, 0], [1, 0, 0]);

const brushGrips: Record<string, Grip> = {
  hoofGripR: HOOF_BRUSH,
  hoofGripL: HOOF_BRUSH,
  handR: FIST_R(0.06),
  handL: FIST_L(0.06),
};

/** The paste's offset on every anchor that can hold the brush: the brush grip × the dot on the bristles. */
const pasteOnBrushGrips = Object.fromEntries(Object.entries(brushGrips).map(([a, g]) => [a, gripOf(gripMatrix(g).multiply(PASTE_ON_BRUSH))]));

/** Deep-freeze the grip table, so the matrix cache below can never go stale. */
function freezeGrips<T extends Record<string, Record<string, Grip>>>(o: T): T {
  for (const anchors of Object.values(o)) {
    for (const g of Object.values(anchors)) {
      Object.freeze(g.pos);
      Object.freeze(g.rot);
      Object.freeze(g);
    }
    Object.freeze(anchors);
  }
  return Object.freeze(o);
}

// the tube in a fist: the nozzle points down out of the little-finger side (the hand's −Y), its flat face to
// the palm; held round its middle
const FIST_TUBE = grip([0, 0.05, 0.015], [0, 0, 1], [0, -1, 0]);

export const PROP_OFFSETS: Record<PropId, Readonly<Record<string, { pos: Vec3; rot: Vec3 }>>> = freezeGrips({
  brush: brushGrips,
  miniBrush: {
    footR: CROSS(0.03, -0.004),
    footL: CROSS(0.03, -0.004),
    beak: CROSS(0.03, 0, -0.004),
    handR: FIST_R(0.02),
    handL: FIST_L(0.02),
  },
  // the brush-head offset on each anchor that can hold the brush (R5); before it lands the dot rides the tube
  paste: pasteOnBrushGrips,
  tube: { handL: FIST_TUBE, handR: FIST_TUBE },
  datun: {
    footR: CROSS(0.09, -0.004),
    footL: CROSS(0.09, -0.004),
    beak: CROSS(0.09, 0, -0.006),
    handR: FIST_R(0.05),
    handL: FIST_L(0.05),
  },
  mirror: {
    footR: grip([0, -0.004, 0.01]),
    footL: grip([0, -0.004, 0.01]),
    beak: grip([0, -0.03, 0.01]),
    handR: grip([0, 0.01, 0.015]),
    handL: grip([0, 0.01, 0.015]),
  },
  lota: {
    // held by the neck, the pot hanging below the fist
    handR: grip([0, -0.15, 0.035]),
    handL: grip([0, -0.15, 0.035]),
    hoofGripR: grip([0, 0.15, -0.05], [0, -1, 0], [0, 0, -1]),
    hoofGripL: grip([0, 0.15, -0.05], [0, -1, 0], [0, 0, -1]),
  },
  cup: {
    handR: grip([0, -0.035, 0.035]),
    handL: grip([0, -0.035, 0.035]),
    // pinched in the hoof cleft, upright when the hoof is curled up in front of him
    hoofGripR: grip([0, 0.035, -0.04], [0, -1, 0], [0, 0, -1]),
    hoofGripL: grip([0, 0.035, -0.04], [0, -1, 0], [0, 0, -1]),
  },
  feather: {
    beak: grip([0, 0, -0.004]),
    footR: grip([0, -0.004, 0], [0, 0, 1], [0, 1, 0]),
    footL: grip([0, -0.004, 0], [0, 0, 1], [0, 1, 0]),
  },
});

const OFFSET_M = new Map<string, THREE.Matrix4>();
function offsetMatrix(prop: PropId, anchor: string): THREE.Matrix4 {
  const key = `${prop}|${anchor}`;
  let m = OFFSET_M.get(key);
  if (!m) {
    const g = PROP_OFFSETS[prop][anchor];
    if (!g) throw new Error(`no grip for ${prop} on anchor ${anchor}`);
    m = gripMatrix(g);
    OFFSET_M.set(key, m);
  }
  return m;
}

// ============================================================================================ holds

const HOLDS: Hold[] = [];
let byProp: Map<PropId, Hold[]> | null = null;
const SPOTS = new Map<string, THREE.Matrix4>();

/** Add holds (the act files call this once each, at import). */
export function registerHolds(list: Hold[]) {
  for (const h of list) {
    if (!Number.isFinite(h.t)) throw new Error(`hold of ${h.prop} at a non-finite time`);
    const ride = h.prop === 'paste' && RIDES[h.anchor];
    if (ride && h.who !== 'world') throw new Error(`the paste riding the ${h.anchor} must say who: 'world' (the ${h.anchor}'s holder decides), not ${h.who}`);
    if (!ride && h.who !== 'world' && h.anchor !== 'hidden' && !PROP_OFFSETS[h.prop][h.anchor]) throw new Error(`no grip for ${h.prop} on ${h.who}.${h.anchor}`);
    HOLDS.push(Object.freeze({ ...h }));
  }
  byProp = null;
}

/** Named world transforms for props set down (who: 'world'). */
export function registerSpots(spots: Record<string, { pos: Vec3; rot: Vec3 }>) {
  for (const [name, g] of Object.entries(spots)) SPOTS.set(name, gripMatrix(g));
}

/** Remove every hold and spot (tests). */
export function clearHolds() {
  HOLDS.length = 0;
  SPOTS.clear();
  byProp = null;
}

function holdsOf(prop: PropId): Hold[] {
  if (!byProp) {
    byProp = new Map();
    const sorted = HOLDS.map((h, i) => [h, i] as const).sort((a, b) => a[0].t - b[0].t || a[1] - b[1]);
    for (const [h] of sorted) {
      const l = byProp.get(h.prop) ?? [];
      l.push(h);
      byProp.set(h.prop, l);
    }
  }
  return byProp.get(prop) ?? [];
}

/** Index of the last hold of `prop` with hold.t ≤ t (−1 before the first). */
function holdIndex(list: Hold[], t: number) {
  let lo = 0;
  let hi = list.length - 1;
  let at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].t <= t) {
      at = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return at;
}

const rideOf = (prop: PropId, h: Hold) => (prop === 'paste' && h.who === 'world' ? RIDES[h.anchor] : undefined);

/** Who holds `prop` at t (the paste riding the tube or brush reports that prop's holder), or null before any hold. */
export function holderAt(prop: PropId, t: number): Hold | null {
  const list = holdsOf(prop);
  const i = holdIndex(list, t);
  if (i < 0) return null;
  const h = list[i];
  const ride = rideOf(prop, h);
  if (ride) return holderAt(ride.base, t);
  return h;
}

/** Is the prop shown at t: it has a holder, is not hidden, and (riding the brush) the brush is shown. */
export function propVisibleAt(prop: PropId, t: number): boolean {
  const list = holdsOf(prop);
  const i = holdIndex(list, t);
  if (i < 0) return false;
  const h = list[i];
  if (h.anchor === 'hidden') return false;
  const ride = rideOf(prop, h);
  if (ride) return propVisibleAt(ride.base, t);
  return true;
}

// ============================================================================================ world matrices

type Cast = Partial<Record<Who, Character>>;

function anchorWorld(cast: Cast, who: Who, anchor: string): THREE.Matrix4 {
  const ch = cast[who];
  if (!ch) throw new Error(`props: ${who} is not in the cast`);
  const a = ch.anchors[anchor] ?? ch.joints[anchor];
  if (!a) throw new Error(`props: ${who} has no anchor ${anchor}`);
  a.updateWorldMatrix(true, false); // from the pose already applied for this t
  return a.matrixWorld;
}

/** One hold's grip at t (no handoff). */
function holdMatrix(prop: PropId, h: Hold, t: number, cast: Cast): THREE.Matrix4 {
  const ride = rideOf(prop, h);
  if (ride) return propWorldAt(ride.base, t, cast).multiply(ride.local);
  if (h.who === 'world') {
    const spot = SPOTS.get(h.anchor);
    if (!spot) throw new Error(`props: no world spot '${h.anchor}' registered (registerSpots) for the ${prop}`);
    return spot.clone();
  }
  return anchorWorld(cast, h.who, h.anchor).clone().multiply(offsetMatrix(prop, h.anchor));
}

const _pa = new THREE.Vector3();
const _pb = new THREE.Vector3();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _sa = new THREE.Vector3();
const _sb = new THREE.Vector3();

/**
 * The prop's world matrix at t. Pure in t: reads only the holders' anchors as posed for this t (the cast must
 * already have poseAt(…, t) applied) and the fixed grip offsets. Inside [hold.t, hold.t + HANDOFF) it blends
 * (position lerp, quaternion slerp, smoothstep) from the previous holder's grip to the new one, both at t.
 */
export function propWorldAt(prop: PropId, t: number, cast: Cast): THREE.Matrix4 {
  const list = holdsOf(prop);
  if (list.length === 0) return new THREE.Matrix4();
  let i = holdIndex(list, t);
  if (i < 0) return new THREE.Matrix4(); // before the first hold: not shown, nowhere in particular
  // hidden: stays where it was last held (it is not shown)
  while (i > 0 && list[i].anchor === 'hidden') i--;
  const h = list[i];
  if (h.anchor === 'hidden') return new THREE.Matrix4();
  const now = holdMatrix(prop, h, t, cast);
  const prev = i > 0 ? list[i - 1] : null;
  if (!prev || prev.anchor === 'hidden' || t >= h.t + HANDOFF || t < h.t) return now;
  const was = holdMatrix(prop, prev, t, cast);
  const x = (t - h.t) / HANDOFF;
  const k = x * x * (3 - 2 * x);
  was.decompose(_pa, _qa, _sa);
  now.decompose(_pb, _qb, _sb);
  _pa.lerp(_pb, k);
  _qa.slerp(_qb, k);
  _sa.lerp(_sb, k);
  return new THREE.Matrix4().compose(_pa, _qa, _sa);
}

const _inv = new THREE.Matrix4();

/**
 * Place every prop for time t (the cast already posed for t). Props stay wherever they are parented (the scene
 * root); only their matrices and visibility are set, from propWorldAt. No re-parenting, no hidden state.
 */
export function attachProps(props: Partial<Record<PropId, THREE.Object3D>>, cast: Cast, t: number) {
  for (const id of PROP_IDS) {
    const o = props[id];
    if (!o) continue;
    o.visible = propVisibleAt(id, t);
    if (holdsOf(id).length === 0) continue;
    const m = propWorldAt(id, t, cast);
    if (o.parent) {
      o.parent.updateWorldMatrix(true, false);
      m.premultiply(_inv.copy(o.parent.matrixWorld).invert());
    }
    o.matrixAutoUpdate = false;
    o.matrix.copy(m);
    m.decompose(o.position, o.quaternion, o.scale);
    o.updateMatrixWorld(true);
  }
}

// ============================================================================================ the sculpts

const col = (c: string) => new THREE.Color(c);

function brushSculpt(handle: string, cell: number): Sculpt {
  const body = col(handle);
  const bristle = col(PAL.paste);
  const field = (x: number, y: number, z: number) => {
    let d = cap(x, y, z, [0, 0, -0.03], [0, 0.006, 0.2], 0.019, 0.013); // chunky kid's handle
    d = smin(d, cap(x, y, z, [0, 0.006, 0.2], [0, 0.01, BRUSH_HEAD_Z], 0.011, 0.014), 0.02); // neck
    d = smin(d, ell(x, y, z, 0, 0.012, BRUSH_HEAD_Z, 0.019, 0.011, BRUSH_HEAD_LENGTH / 2), 0.012); // head
    d = smin(d, ell(x, y, z, 0, 0.032, BRUSH_HEAD_Z, 0.017, 0.016, BRUSH_HEAD_LENGTH / 2 - 0.003), 0.006); // bristle block
    return d + 0.0006 * lump(x * 3, y * 3, z * 3);
  };
  const paint = (x: number, y: number, z: number, out: THREE.Color) => {
    if (y > 0.022 && z > BRUSH_HEAD_Z - BRUSH_HEAD_LENGTH / 2 - 0.005) out.copy(bristle).multiplyScalar(0.94 + 0.06 * Math.sin(z * 900 + x * 600));
    else mottled(out.copy(body), x, y, z, 0.05);
  };
  return sculpt(field, [-0.04, -0.03, -0.06], [0.04, 0.07, BRUSH_LEN + 0.03], cell, paint);
}

function pasteSculpt(): Sculpt {
  const r = PASTE_DOT_RADIUS;
  const white = col(PAL.paste);
  const stripe = col(PAL.pasteStripe);
  return sculpt(
    (x, y, z) => smin(ell(x, y, z, 0, 0, 0, r, r * 0.75, r), ell(x, y, z, 0.002, r * 0.55, -0.001, r * 0.45, r * 0.4, r * 0.45), r * 0.4), // a blob with a little curl on top
    [-r * 1.4, -r * 1.2, -r * 1.4],
    [r * 1.4, r * 1.4, r * 1.4],
    r / 9,
    (x, y, z, out) => {
      out.copy(white).lerp(stripe, Math.sin(Math.atan2(z, x) * 3 + y * 300) > 0.55 ? 0.75 : 0);
    },
  );
}

function tubeSculpt(): Sculpt {
  const body = col(PAL.tube);
  const band = col(PAL.pasteStripe);
  const capCol = col(PAL.tubeCap);
  const crimp = col(PAL.tubeCrimp);
  const N = TUBE_NOZZLE_Z;
  return sculpt(
    (x, y, z) => {
      // the body: round at the shoulder, squashed flat toward the crimped end
      const s = Math.min(1, Math.max(0, z / 0.085));
      const w = 0.017 + 0.003 * s;
      const h = 0.003 + 0.014 * Math.pow(s, 0.6);
      let d = Math.max(ell(x, y, 0, 0, 0, 0, w, h, 1), -z + 0.006, z - 0.085);
      d = smin(d, ell(x, y, z, 0, 0, 0.085, w, 0.017, 0.012), 0.008); // the shoulder
      d = smin(d, cap(x, y, z, [0, 0, 0.09], [0, 0, N - 0.002], 0.007, 0.0055), 0.004); // the nozzle
      d = smin(d, Math.max(Math.abs(x) - 0.021, Math.abs(y) - 0.0022 - 0.0006 * Math.sin(x * 900), Math.abs(z - 0.005) - 0.006), 0.002); // the crimped, ridged end
      d = smax(d, -cap(x, y, z, [0, 0, N - 0.006], [0, 0, N + 0.01], 0.0025, 0.0025), 0.001); // the opening
      // the flip-top cap, hinged open to the side of the nozzle
      d = Math.min(d, cap(x, y, z, [0.017, 0, 0.098], [0.03, 0, 0.096], 0.0085, 0.0085));
      return d + 0.0003 * lump(x * 5, y * 5, z * 5);
    },
    [-0.03, -0.022, -0.006],
    [0.045, 0.022, N + 0.008],
    0.0012,
    (x, y, z, out) => {
      if (x > 0.011 && z > 0.088 && z < 0.108 && Math.abs(y) < 0.01) out.copy(capCol);
      else if (z < 0.012) out.copy(crimp);
      else if (z > 0.04 && z < 0.058) out.copy(band);
      else out.copy(body);
      mottled(out, x * 3, y * 3, z * 3, 0.03);
    },
  );
}

function datunSculpt(): Sculpt {
  const bark = col(PAL.neem);
  const fray = col(PAL.neemFray);
  const L = 0.18;
  return sculpt(
    (x, y, z) => {
      let d = cap(x, y, z, [0, 0, 0], [0.004, 0.002, L * 0.5], 0.0072, 0.0068);
      d = smin(d, cap(x, y, z, [0.004, 0.002, L * 0.5], [0, 0.004, L], 0.0068, 0.0064), 0.004); // a gentle bend
      d = smin(d, ell(x, y, z, 0.003, 0.002, L * 0.42, 0.0085, 0.0085, 0.006), 0.004); // a knot
      // the chewed end splays into fibres
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        d = smin(d, cap(x, y, z, [0, 0.004, L - 0.004], [0.006 * Math.cos(a), 0.004 + 0.006 * Math.sin(a), L + 0.012], 0.0028, 0.0016), 0.003);
      }
      return d + 0.0005 * lump(x * 6, y * 6, z * 6);
    },
    [-0.02, -0.018, -0.012],
    [0.022, 0.024, L + 0.02],
    0.0016,
    (x, y, z, out) => {
      out.copy(bark).lerp(fray, Math.min(1, Math.max(0, (z - (0.18 - 0.012)) / 0.008)));
      mottled(out, x * 4, y * 4, z * 4, 0.08);
    },
  );
}

function mirrorSculpt(): Sculpt {
  const rim = col(PAL.mirrorRim);
  const glass = col(PAL.mirror);
  const R = 0.03;
  const C: Vec3 = [0, 0.045, 0];
  return sculpt(
    (x, y, z) => {
      let d = cap(x, y, z, [0, -0.045, 0], [0, C[1] - R * 0.9, 0], 0.0065, 0.0055); // handle
      d = smin(d, ell(x, y, z, C[0], C[1], C[2], R, R, 0.007), 0.006); // the round frame
      d = smax(d, -ell(x, y, z, C[0], C[1], 0.0075, R * 0.82, R * 0.82, 0.0035), 0.002); // the glass sits in a shallow dish
      return d;
    },
    [-0.04, -0.055, -0.014],
    [0.04, 0.085, 0.014],
    0.0018,
    (x, y, z, out) => {
      const r = Math.hypot(x - C[0], y - C[1]);
      out.copy(z > 0.002 && r < R * 0.8 ? glass : rim);
    },
  );
}

function lotaSculpt(): Sculpt {
  const steel = col(PAL.lota);
  const dark = col(PAL.steelD);
  return sculpt(
    (x, y, z) => {
      let d = ell(x, y, z, 0, 0.068, 0, 0.078, 0.07, 0.078); // the round belly
      d = smin(d, cap(x, y, z, [0, 0.11, 0], [0, 0.165, 0], 0.036, 0.032), 0.025); // the neck
      d = smin(d, ell(x, y, z, 0, 0.172, 0, 0.05, 0.012, 0.05), 0.012); // the flared lip
      d = smin(d, ell(x, y, z, 0, 0.006, 0, 0.042, 0.008, 0.042), 0.02); // a small foot ring
      d = smax(d, -cap(x, y, z, [0, 0.09, 0], [0, 0.2, 0], 0.026, 0.035), 0.006); // open mouth
      d = smax(d, -y, 0.004); // flat base
      return d;
    },
    [-0.1, -0.01, -0.1],
    [0.1, 0.2, 0.1],
    0.0035,
    (x, y, z, out) => {
      out.copy(steel).lerp(dark, Math.max(0, Math.min(1, (0.15 - y) / 0.03)) * (Math.hypot(x, z) < 0.03 ? 1 : 0)); // darker inside the neck
      out.multiplyScalar(1 + 0.05 * Math.sin(y * 260)); // spun-metal rings
    },
  );
}

function cupSculpt(): Sculpt {
  const steel = col(PAL.steel);
  const dark = col(PAL.steelD);
  return sculpt(
    (x, y, z) => {
      const r = Math.hypot(x, z);
      const R = 0.03 + 0.004 * (y / 0.07); // a tumbler, a little wider at the top
      let d = Math.max(r - R, Math.abs(y - 0.035) - 0.035);
      d = smin(d, ell(x, y, z, 0, 0.07, 0, R + 0.003, 0.004, R + 0.003), 0.004); // rolled rim
      d = smax(d, -Math.max(r - (R - 0.004), 0.006 - y), 0.003); // hollow
      return d;
    },
    [-0.045, -0.01, -0.045],
    [0.045, 0.085, 0.045],
    0.0022,
    (x, y, z, out) => {
      out.copy(steel).lerp(dark, Math.hypot(x, z) < 0.027 && y < 0.068 ? 0.6 : 0);
      out.multiplyScalar(1 + 0.04 * Math.sin(y * 300));
    },
  );
}

function featherSculpt(): Sculpt {
  const base = col(PAL.feather);
  const tip = col(PAL.featherTip);
  const L = 0.12;
  return sculpt(
    (x, y, z) => {
      const s = Math.min(1, Math.max(0, z / L));
      const w = 0.004 + 0.02 * Math.sin(Math.PI * Math.pow(s, 0.8)); // the vane's half-width
      const bend = 0.012 * s * s; // curls up toward the tip
      let d = Math.max(Math.abs(x) - w, Math.abs(y - bend) - 0.0018, -z, z - L);
      d = smin(d, cap(x, y, z, [0, 0, -0.012], [0, bend, L * 0.95], 0.0022, 0.0012), 0.002); // the quill
      return d;
    },
    [-0.03, -0.01, -0.02],
    [0.03, 0.025, 0.13],
    0.0012,
    (x, _y, z, out) => {
      out.copy(base).lerp(tip, Math.min(1, Math.max(0, (z - 0.07) / 0.05)));
      out.multiplyScalar(1 - 0.08 * Math.abs(Math.sin(z * 400 + Math.abs(x) * 300))); // barbs
    },
  );
}

interface Sculpts {
  brush: Sculpt;
  miniBrush: Sculpt;
  paste: Sculpt;
  tube: Sculpt;
  datun: Sculpt;
  mirror: Sculpt;
  lota: Sculpt;
  cup: Sculpt;
  feather: Sculpt;
}
let SCULPTS: Sculpts | null = null;
function sculpts(): Sculpts {
  if (SCULPTS) return SCULPTS;
  SCULPTS = {
    brush: brushSculpt(PAL.brushPink, 0.0032),
    miniBrush: brushSculpt(PAL.brushBlue, 0.0032),
    paste: pasteSculpt(),
    tube: tubeSculpt(),
    datun: datunSculpt(),
    mirror: mirrorSculpt(),
    lota: lotaSculpt(),
    cup: cupSculpt(),
    feather: featherSculpt(),
  };
  return SCULPTS;
}

/** Build one of every prop (each build owns its geometries and materials). Parent them to the scene root. */
export function buildProps(): Record<PropId, THREE.Object3D> {
  const S = sculpts();
  const mat = (rough: number, opts: Partial<THREE.MeshPhysicalMaterialParameters> = {}) => {
    const m = clay('#ffffff', rough);
    m.vertexColors = true;
    m.setValues(opts);
    return m;
  };
  const plastic = mat(0.45);
  const wood = mat(0.8);
  const steel = mat(0.3, { metalness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.25 }); // clay-steel: a soft polished sheen
  const glass = mat(0.15, { metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.05 });
  const paste = mat(0.35, { clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const feather = mat(0.85, { sheen: 0.6, side: THREE.DoubleSide });

  const wrap = (name: string, s: Sculpt, m: THREE.Material, scale = 1) => {
    const g = new THREE.Group();
    g.name = name;
    const mesh = meshOf(geoOf(s), m, name);
    if (scale !== 1) mesh.scale.setScalar(scale);
    g.add(mesh);
    g.matrixAutoUpdate = false;
    return g;
  };
  return {
    brush: wrap('brush', S.brush, plastic),
    miniBrush: wrap('miniBrush', S.miniBrush, plastic, MINI),
    paste: wrap('paste', S.paste, paste),
    tube: wrap('tube', S.tube, mat(0.4, { clearcoat: 0.4, clearcoatRoughness: 0.3 })),
    datun: wrap('datun', S.datun, wood),
    mirror: wrap('mirror', S.mirror, glass),
    lota: wrap('lota', S.lota, steel),
    cup: wrap('cup', S.cup, steel),
    feather: wrap('feather', S.feather, feather),
  };
}
