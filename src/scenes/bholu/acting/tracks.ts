// ACTING TRACKS (spec §5): per scene, a list of {who, state, t0, t1, params}. poseAt(who, t) is a pure
// function of t and the registered tracks: it never remembers the last frame, so seeking, replay, the rewind
// and the export all give identical poses.
//
// Rules:
// - The active track at t is the last one (by t0; ties keep registration order) with t0 ≤ t. A later track
//   overrides an earlier one that is still running.
// - Each track crossfades in from the previous one over FADE seconds (smoothstep), the previous one evaluated
//   at the same t (itself crossfading from its own predecessor if it is still inside its fade).
// - Past its t1 a track holds its last pose (local clamped to its duration), so outside all tracks the
//   character holds the last pose. Before its first track, it holds that track's pose at local 0.
// - PLACEMENT: every track must carry its own placement (p.x / p.y / p.z / p.ry, and x1… for travel). A
//   state's root is an offset from the character's rest transform built only from its own params, so a track
//   that leaves them out puts the character back at the origin, and the crossfade slides him there over
//   FADE. Act tasks should check each boundary with placementAcross (below) in their tests.
// - TEETH: Bholu's teeth are not a track param. They are one separate pure curve (registerTeeth / teethAt),
//   overlaid on his pose after blending, so a crossfade can never change them.
import { sm } from '../../chaiwala/util';
import { blendPose, type Pose } from '../characters/character';
import * as THREE from 'three';
import { STATES, clonePose, type Who } from './states';
import type { Character } from '../characters/character';
import { buildBholu } from '../characters/bholu';
import { buildMunni } from '../characters/munni';
import { buildMithu } from '../characters/mithu';
import { buildDuck, buildFly, buildFrog } from '../characters/critters';

export type { Who, StateFn } from './states';

export interface Track {
  who: Who;
  state: string;
  t0: number;
  t1: number;
  p?: Record<string, number>;
  /** (Task 14) The track starts on a picture cut: it snaps in with no crossfade (a new place, a new posture). */
  cut?: boolean;
}

/** Crossfade into each track, seconds. */
export const FADE = 0.3;

const ALL: Track[] = [];
let byWho: Map<Who, Track[]> | null = null;

/** Add tracks (the act files call this once each, at import). */
export function registerTracks(list: Track[]) {
  for (const tr of list) {
    const fns = STATES[tr.who];
    if (!fns || !fns[tr.state]) throw new Error(`unknown state ${tr.who}.${tr.state}`);
    if (!Number.isFinite(tr.t0) || !Number.isFinite(tr.t1) || !(tr.t1 > tr.t0)) throw new Error(`track ${tr.who}.${tr.state} must end after it starts (${tr.t0} → ${tr.t1})`);
    if (tr.p && 'teeth' in tr.p) throw new Error(`track ${tr.who}.${tr.state}: teeth are not a track param; use registerTeeth`);
    ALL.push(Object.freeze({ ...tr, p: tr.p ? Object.freeze({ ...tr.p }) : undefined }));
  }
  byWho = null;
}

/** Every registered track, in registration order. */
export function TRACKS(): readonly Track[] {
  return ALL;
}

/** Remove every track and teeth key (tests). */
export function clearTracks() {
  ALL.length = 0;
  byWho = null;
  TEETH.length = 0;
}

function tracksOf(who: Who): Track[] {
  if (!byWho) {
    byWho = new Map();
    // a stable sort by t0 keeps registration order on ties
    const sorted = ALL.map((tr, i) => [tr, i] as const).sort((a, b) => a[0].t0 - b[0].t0 || a[1] - b[1]);
    for (const [tr] of sorted) {
      const l = byWho.get(tr.who) ?? [];
      l.push(tr);
      byWho.set(tr.who, l);
    }
  }
  return byWho.get(who) ?? [];
}

const EMPTY: Readonly<Record<string, number>> = Object.freeze({});

/** Track i's pose at t (with its crossfade from track i−1). */
function trackPose(list: Track[], i: number, t: number): Pose {
  const tr = list[i];
  const dur = tr.t1 - tr.t0;
  const local = Math.min(Math.max(0, t - tr.t0), dur);
  const own = STATES[tr.who][tr.state](local, dur, tr.p ?? EMPTY);
  if (i > 0 && !tr.cut && t < tr.t0 + FADE && t >= tr.t0) {
    const k = sm(0, 1, (t - tr.t0) / FADE);
    return blendPose(trackPose(list, i - 1, t), own, k);
  }
  return own;
}

/** The pose of `who` at film time t (a fresh object). Pure. */
export function poseAt(who: Who, t: number): Pose {
  const list = tracksOf(who);
  let out: Pose;
  if (list.length === 0) out = { joints: {}, face: {} };
  else {
    // the last track with t0 ≤ t (binary search: tracks are sorted by t0)
    let lo = 0;
    let hi = list.length - 1;
    let at = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].t0 <= t) {
        at = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    // before the first track: its pose at local 0
    out = clonePose(at < 0 ? trackPose(list, 0, list[0].t0) : trackPose(list, at, t));
  }
  if (who === 'bholu') {
    const teeth = teethAt(t);
    out.face.teethClean = teeth.front;
    out.face.backTeethClean = teeth.back;
  }
  return out;
}

// ============================================================================================ Bholu's teeth

/** A key on Bholu's teeth curve: front and back cleanliness, 0 dirty … 1 bright white. */
export interface TeethKey {
  t: number;
  front: number;
  back: number;
}

const TEETH: TeethKey[] = [];
let teethSorted = true;

/** Add keys to Bholu's teeth curve (the act files call this). */
export function registerTeeth(keys: TeethKey[]) {
  for (const k of keys) {
    if (![k.t, k.front, k.back].every(Number.isFinite)) throw new Error(`teeth key at ${k.t} is not finite`);
    TEETH.push(Object.freeze({ ...k }));
  }
  teethSorted = false;
}

/**
 * Bholu's teeth at t: piecewise-linear between keys (sorted by t; ties keep registration order, the later one
 * wins from its time on). With no keys they are dirty (0, 0); before the first key they hold its values
 * (dirty unless the keys say otherwise); after the last key they hold it.
 */
export function teethAt(t: number): { front: number; back: number } {
  if (!teethSorted) {
    const idx = TEETH.map((k, i) => [k, i] as const).sort((a, b) => a[0].t - b[0].t || a[1] - b[1]);
    TEETH.splice(0, TEETH.length, ...idx.map(([k]) => k));
    teethSorted = true;
  }
  if (TEETH.length === 0) return { front: 0, back: 0 };
  if (t <= TEETH[0].t) return { front: TEETH[0].front, back: TEETH[0].back };
  const last = TEETH[TEETH.length - 1];
  if (t >= last.t) return { front: last.front, back: last.back };
  let i = 0;
  while (i + 1 < TEETH.length && TEETH[i + 1].t <= t) i++;
  const a = TEETH[i];
  const b = TEETH[i + 1];
  const k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
  return { front: a.front + (b.front - a.front) * k, back: a.back + (b.back - a.back) * k };
}

// ============================================================================================ test helpers

/**
 * How smoothly `who`'s placement crosses a track boundary at t0: samples the root from just before t0 to just
 * after the fade and returns the largest root speed (m/s) and turn rate (rad/s) between samples. Act tasks
 * assert these stay under a sensible limit (a track that forgot its placement shows as a big speed).
 */
export function placementAcross(who: Who, t0: number, dt = 1 / 240): { maxSpeed: number; maxTurn: number } {
  let maxSpeed = 0;
  let maxTurn = 0;
  const rootOf = (t: number) => poseAt(who, t).root ?? { pos: [0, 0, 0], rotY: 0 };
  let prev = rootOf(t0 - 0.05);
  for (let t = t0 - 0.05 + dt; t <= t0 + FADE + 0.05; t += dt) {
    const r = rootOf(t);
    const d = Math.hypot(r.pos[0] - prev.pos[0], r.pos[1] - prev.pos[1], r.pos[2] - prev.pos[2]);
    maxSpeed = Math.max(maxSpeed, d / dt);
    maxTurn = Math.max(maxTurn, Math.abs(r.rotY - prev.rotY) / dt);
    prev = r;
  }
  return { maxSpeed, maxTurn };
}

let CAST: Record<Who, Character> | null = null;

/**
 * (Task 14) The world position of `who`'s anchor (or joint) at film time t: builds the cast once (no renderer),
 * applies poseAt(who, t) and reads the anchor. For tests and for act files that stage one performer on another.
 */
export function anchorWorld(who: Who, anchor: string, t: number): THREE.Vector3 {
  if (!CAST) CAST = { bholu: buildBholu(), munni: buildMunni(), mithu: buildMithu(), fly: buildFly(), duck0: buildDuck(0), duck1: buildDuck(1), duck2: buildDuck(2), frog: buildFrog() };
  const ch = CAST[who];
  ch.apply(poseAt(who, t));
  ch.root.updateMatrixWorld(true);
  const a = ch.anchors[anchor] ?? ch.joints[anchor];
  if (!a) throw new Error(`anchorWorld: ${who} has no anchor ${anchor}`);
  return a.getWorldPosition(new THREE.Vector3());
}
