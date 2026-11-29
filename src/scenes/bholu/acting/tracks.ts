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
import { sm } from '../../chaiwala/util';
import { blendPose, type Pose } from '../characters/character';
import { STATES, type Who } from './states';

export type { Who, StateFn } from './states';

export interface Track {
  who: Who;
  state: string;
  t0: number;
  t1: number;
  p?: Record<string, number>;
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
    if (!(tr.t1 >= tr.t0)) throw new Error(`track ${tr.who}.${tr.state} ends before it starts (${tr.t0} → ${tr.t1})`);
    ALL.push(Object.freeze({ ...tr, p: tr.p ? Object.freeze({ ...tr.p }) : undefined }));
  }
  byWho = null;
}

/** Every registered track, in registration order. */
export function TRACKS(): readonly Track[] {
  return ALL;
}

/** Remove every track (tests). */
export function clearTracks() {
  ALL.length = 0;
  byWho = null;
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
const REST: Pose = { joints: {}, face: {} };

/** Track i's pose at t (with its crossfade from track i−1). */
function trackPose(list: Track[], i: number, t: number): Pose {
  const tr = list[i];
  const dur = tr.t1 - tr.t0;
  const local = Math.min(Math.max(0, t - tr.t0), dur);
  const own = STATES[tr.who][tr.state](local, dur, tr.p ?? EMPTY);
  if (i > 0 && t < tr.t0 + FADE && t >= tr.t0) {
    const k = sm(0, 1, (t - tr.t0) / FADE);
    return blendPose(trackPose(list, i - 1, t), own, k);
  }
  return own;
}

/** The pose of `who` at film time t. Pure. */
export function poseAt(who: Who, t: number): Pose {
  const list = tracksOf(who);
  if (list.length === 0) return REST;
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
  if (at < 0) return trackPose(list, 0, list[0].t0); // before the first track: its pose at local 0
  return trackPose(list, at, t);
}
