// TIME MAP: which clock each performer and each effect reads at film time t. Pure in t.
//
// - Everything starts from the picture clock shotTime(t) (film.ts): pictureTime, held just inside scene 1 at the
//   rewind's first instant, so the camera, light, cast, props and effects all read one clock on every frame.
//   The rewind plays scene 1 backwards for the whole picture.
// - A Replay re-runs listed performers and effects from an earlier take: inside [t0, t1) they are evaluated at
//   t − offset (scene 4a is scene 1's yawn seen wide). Task 12 fills REPLAYS; it is empty until then.
// - The rewind's own overlay effect (fx 'rewindFx': whirr wobble and scanlines) is not part of the picture
//   being rewound, so it always runs on film time t (on picture time it would never play).
// The engine calls poseAt(who, poseTimeFor(who, t)) and gives each effect fxTimeFor(name, t). Props follow their
// holder's clock. The camera, world (sky, water) and overlay use t (the camera via pictureTime).
import { shotTime } from '../film';
import type { FxName } from '../fx';
import type { Who } from './states';

export type { FxName } from '../fx';

export interface Replay {
  performers: Who[];
  fx: FxName[];
  t0: number;
  t1: number;
  offset: number;
}

export const REPLAYS: Replay[] = [];

/** Add replays (the act files call this once each, at import). */
export function registerReplays(list: Replay[]) {
  for (const r of list) {
    if (![r.t0, r.t1, r.offset].every(Number.isFinite) || !(r.t1 > r.t0)) throw new Error(`replay ${r.t0} → ${r.t1} is not a valid window`);
    REPLAYS.push(Object.freeze({ ...r, performers: [...r.performers], fx: [...r.fx] }));
  }
}

/** Remove every replay (tests). */
export function clearReplays() {
  REPLAYS.length = 0;
}

/** The pose clock of `who` at film time t. */
export function poseTimeFor(who: Who, t: number): number {
  const p = shotTime(t);
  for (const r of REPLAYS) if (t >= r.t0 && t < r.t1 && r.performers.includes(who)) return p - r.offset;
  return p;
}

/** The clock of effect `fx` at film time t. */
export function fxTimeFor(fx: FxName, t: number): number {
  if (fx === 'rewindFx') return t;
  const p = shotTime(t);
  for (const r of REPLAYS) if (t >= r.t0 && t < r.t1 && r.fx.includes(fx)) return p - r.offset;
  return p;
}
