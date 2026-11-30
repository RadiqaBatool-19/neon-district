// FILM: the shot list (spec §8 beats 1a…12d), the camera as a pure function of time, and the rewind's time map.
//
// - pictureTime(t): the 3D picture's clock. Inside REWIND (scene 2a) it runs linearly from B(3) back down to 0, so
//   the picture plays scene 1 backwards; everywhere else it is t. That is all it does.
// - The camera is view(pictureTime(t), …): during the rewind the scene 1 shots replay in reverse; elsewhere the
//   camera runs on film time, including scene 4 (the cold open's second, wide angle on the same yawn).
// - Each shot's camera is a pure function (k, lin, anchors) → framing: lin is 0…1 linear progress through the
//   shot, k the same eased. The act tasks register the real cameras with registerShotCams; until then every
//   shot has a placeholder framing of the world and cast (PLACEHOLDER below).
import * as THREE from 'three';
import { B, DUR, REWIND, SCENES, sceneAt } from './score';
import type { Who } from './acting/states';

export interface View {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  /** The DOF focus point. */
  focus: THREE.Vector3;
  /** Bokeh scale (0 = everything sharp). */
  bokeh: number;
  /** Index into SHOTS. */
  shot: number;
}

export interface Shot {
  scene: number;
  name: string;
  t0: number;
  t1: number;
}

/** World positions the cameras frame, read from the cast as posed for this frame. */
export interface CamAnchors {
  bholu: THREE.Vector3;
  bholuHead: THREE.Vector3;
  bholuMouth: THREE.Vector3;
  munni: THREE.Vector3;
  munniHead: THREE.Vector3;
  mithu: THREE.Vector3;
  mithuHead: THREE.Vector3;
  fly: THREE.Vector3;
}

export type ShotCam = (k: number, lin: number, a: CamAnchors) => Omit<View, 'shot'>;

// ============================================================================================ the shot list

/**
 * [name, bar0, bar1] per scene, from spec §8. Scenes 7 and 10 list their beats by bar without letters; their ids
 * (7a…7f, 10a…10c) are one per listed event (builder's call). 2a holds the rewind and the "Earlier that
 * morning…" caption; 9a is the first chorus line, 9b the cuts on lines 2–3, 9c the freeze on the last line.
 */
const BEATS: [string, number, number][][] = [
  [['1a', 0, 1], ['1b', 1, 2], ['1c', 2, 3]],
  [['2a', 3, 4], ['2b', 4, 5], ['2c', 5, 7]],
  [['3a', 7, 11], ['3b', 11, 12], ['3c', 12, 16]],
  [['4a', 16, 20], ['4b', 20, 21]],
  [['5a', 21, 23], ['5b', 23, 26]],
  [['6a', 26, 28], ['6b', 28, 30], ['6c', 30, 32], ['6d', 32, 34]],
  [['7a', 34, 35], ['7b', 35, 36], ['7c', 36, 38], ['7d', 38, 39], ['7e', 39, 41], ['7f', 41, 42]],
  [['8a', 42, 43], ['8b', 43, 44], ['8c', 44, 46]],
  [['9a', 46, 48], ['9b', 48, 52], ['9c', 52, 54]],
  [['10a', 54, 55], ['10b', 55, 56], ['10c', 56, 57]],
  [['11a', 57, 58], ['11b', 58, 62]],
  [['12a', 62, 63], ['12b', 63, 64], ['12c', 64, 65], ['12d', 65, 66]],
];

export const SHOTS: Shot[] = BEATS.flatMap((beats, i) => beats.map(([name, b0, b1]) => Object.freeze({ scene: SCENES[i].id, name, t0: B(b0), t1: B(b1) })));
Object.freeze(SHOTS);

/** Index of the shot playing at t (clamped to the film). */
export function shotIndexAt(t: number): number {
  if (!(t >= 0)) return 0;
  let lo = 0;
  let hi = SHOTS.length - 1;
  let at = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (SHOTS[mid].t0 <= t) {
      at = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return at;
}

// ============================================================================================ time

const inRewind = (t: number) => t >= REWIND.t0 && t < REWIND.t1;

/** The 3D picture's clock: inside REWIND it maps linearly from B(3) down to 0; everywhere else it is t. */
export function pictureTime(t: number): number {
  if (!inRewind(t)) return t;
  return B(3) * (1 - (t - REWIND.t0) / (REWIND.t1 - REWIND.t0));
}

/**
 * The time the camera reads: pictureTime, held just inside scene 1 for the rewind's first instant (where
 * pictureTime is exactly B(3), the first frame of 2a), so the whole rewind is scene 1 seen backwards.
 */
export function shotTime(t: number): number {
  const p = pictureTime(t);
  return inRewind(t) ? Math.min(p, B(3) - 1e-6) : p;
}

/**
 * The time whose daylight (dayAt) a frame shows. Scene 1 is a cold open on the same moment as scene 4, so it (and
 * the rewind, which replays it) takes scene 4's light: picture time + B(16). Everywhere else it is t.
 */
export function dayTimeFor(t: number): number {
  const p = shotTime(t);
  return p < B(3) ? p + B(16) : t;
}

/**
 * Who is on stage in each scene (spec §8), read on the picture clock: a performer is drawn only in these scenes.
 * The fly is the yawn's fly (1, 4) and returns in 12; the ducks and the frog are in the dawn (2), flee the stink
 * (4) and come back (11). Act tasks may widen a list if their staging needs it.
 */
export const ON_STAGE: Readonly<Record<Who, readonly number[]>> = Object.freeze({
  bholu: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  munni: [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  mithu: [5, 6, 7, 8, 9, 10, 11, 12],
  fly: [1, 4, 5, 6, 7, 8, 9, 10, 11, 12], // fainted on its pad from scene 4 until it recovers in 12 (Task 13)
  duck0: [2, 4, 11],
  duck1: [2, 4, 11],
  duck2: [2, 4, 11],
  frog: [2, 4, 11],
});

/** The scene the picture shows at film time t (during the rewind: scene 1, backwards). */
export function pictureScene(t: number): number {
  return sceneAt(shotTime(t)).id;
}

/** Is `who` on stage at film time t. Pure. */
export function onStage(who: Who, t: number): boolean {
  return ON_STAGE[who].includes(pictureScene(t));
}

// ============================================================================================ cameras

const CAMS = new Map<string, ShotCam>();

/** Register the cameras of some shots by name (the act tasks call this). A later registration replaces one. */
export function registerShotCams(fns: Record<string, ShotCam>) {
  for (const [name, fn] of Object.entries(fns)) {
    if (!SHOTS.some((s) => s.name === name)) throw new Error(`registerShotCams: no shot named ${name}`);
    CAMS.set(name, fn);
  }
}

/** Remove every registered camera (tests). */
export function clearShotCams() {
  CAMS.clear();
}

const smooth = (x: number) => x * x * (3 - 2 * x);

/** The camera at time t (the engine passes shotTime(t)). Pure: a fresh View every call. */
export function view(t: number, a: CamAnchors): View {
  const tc = Math.min(Math.max(t, 0), DUR - 1e-9);
  const shot = shotIndexAt(tc);
  const s = SHOTS[shot];
  const lin = Math.min(1, Math.max(0, (tc - s.t0) / (s.t1 - s.t0)));
  const fn = CAMS.get(s.name) ?? PLACEHOLDER[s.name] ?? PLACEHOLDER['2b'];
  const v = fn(smooth(lin), lin, a);
  return { pos: v.pos.clone(), target: v.target.clone(), fov: v.fov, focus: v.focus.clone(), bokeh: v.bokeh, shot };
}

// ---- placeholder framings (Tasks 12–14 replace them): readable views of the world and the cast

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * Orbit `target` at bearing az (0 = straight in front, +Z; positive swings to the camera's right … toward −X),
 * elevation el, distance dist, dollying in by `push` (a fraction of dist) over the shot.
 */
function orbit(target: THREE.Vector3, az: number, el: number, dist: number, fov: number, bokeh: number, k: number, push = 0.08): Omit<View, 'shot'> {
  const d = dist * (1 - push * k);
  const pos = V(target.x - Math.sin(az) * Math.cos(el) * d, target.y + Math.sin(el) * d, target.z + Math.cos(az) * Math.cos(el) * d);
  return { pos, target: target.clone(), fov, focus: target.clone(), bokeh };
}
const mid = (...p: THREE.Vector3[]) => p.reduce((s, v) => s.add(v), V(0, 0, 0)).multiplyScalar(1 / p.length);

const close: ShotCam = (k, _l, a) => orbit(a.bholuMouth.clone().lerp(a.bholuHead, 0.4), 0.22, 0.08, 2.1, 30, 1.6, k);
const munniClose: ShotCam = (k, _l, a) => orbit(a.munniHead.clone().add(V(0, -0.12, 0)), -0.25, 0.05, 1.5, 30, 1.6, k);
const mithuClose: ShotCam = (k, _l, a) => {
  const t = a.mithuHead.clone().lerp(a.bholuHead, 0.45);
  return { ...orbit(t, -0.15, 0.1, 3.4, 32, 1.2, k), focus: a.mithuHead.clone() };
};
const medium: ShotCam = (k, _l, a) => {
  const t = mid(a.bholuHead, a.munniHead).add(V(0, -0.35, 0));
  return { ...orbit(t, 0.12, 0.12, 5.2, 34, 1.0, k), focus: a.bholuHead.clone() };
};
const flyShot: ShotCam = (k, _l, a) => {
  const t = a.bholuMouth.clone().lerp(a.fly, 0.45);
  return { ...orbit(t, 0.35, 0.12, 3.4, 34, 1.2, k), focus: a.bholuMouth.clone() };
};
const row: ShotCam = (k, _l, a) => {
  const t = mid(a.bholu, a.munni, a.mithu).add(V(0, 0.75, 0));
  return { ...orbit(t, 0.0, 0.1, 5.4, 34, 0.8, k, 0.04), focus: t.clone() };
};
const wide: ShotCam = (k) => {
  const t = V(0, 0.4, -5.5);
  return { pos: V(5.5 - 1.2 * k, 3.4, 8.5 - 0.8 * k), target: t, fov: 42, focus: V(0.6, 0.6, -2.3), bokeh: 0.4 };
};
const village: ShotCam = (k) => ({ pos: V(7.5, 2.2, 9.5), target: V(-4 - 2 * k, 2.2, -8), fov: 44, focus: V(-6, 2, -4), bokeh: 0.3 });
const water: ShotCam = (k, _l, a) => {
  const t = a.bholuHead.clone();
  return { ...orbit(t, 0.18, 0.02, 2.6 - 0.4 * k, 32, 1.4, k, 0) };
};

const PLACEHOLDER: Record<string, ShotCam> = {
  '1a': close, '1b': flyShot, '1c': munniClose,
  '2a': wide, '2b': village, '2c': water,
  '3a': medium, '3b': close, '3c': medium,
  '4a': wide, '4b': close,
  '5a': wide, '5b': mithuClose,
  '6a': medium, '6b': wide, '6c': water, '6d': medium,
  '7a': medium, '7b': medium, '7c': close, '7d': mithuClose, '7e': close, '7f': medium,
  '8a': mithuClose, '8b': close, '8c': medium,
  '9a': row, '9b': close, '9c': row,
  '10a': medium, '10b': close, '10c': wide,
  '11a': close, '11b': wide,
  '12a': medium, '12b': close, '12c': mithuClose, '12d': row,
};
