// THE SCORE: one list of notes that both the synthesiser and the picture read.
// 96 BPM, 4/4, 12 bars = 30 s. Raag Bhupali colours (D E F# A B) over a tanpura drone on D.
// Everything that moves to the music asks this module, so sound and picture can never drift apart.
// Pure data + pure functions: it is also imported by the audio Worker (no DOM, no three.js).

export const BPM = 96;
export const BEAT = 60 / BPM; // 0.625 s
export const BAR = BEAT * 4; // 2.5 s
export const BARS = 12;
export const DUR = BAR * BARS; // 30 s
export const TAIL = 3; // reverb / ring-out after the last bar

/** Story cues in film seconds. */
export const CUE = {
  enter: 3.2, // the camel starts walking in from the far end of the street
  arrive: 15, // stops at the stall spot (bar 6 downbeat)
  pour0: 15,
  pourEnd: 20,
  serve0: 20,
  leave: 25, // bar 10: walks on
  end: DUR,
  scatter: 12.5, // pigeons take off as the camel gets close
};

export type Stroke = 'dha' | 'ge' | 'na' | 'tin' | 'ke' | 'dhin' | 'te';
export interface Ev {
  t: number;
  d: number;
  m: number;
  v: number;
  k?: string;
  i?: number;
  notes?: number[];
}

export const tracks = {
  flute: [] as Ev[],
  tabla: [] as Ev[],
  harmonium: [] as Ev[],
  tanpura: [] as Ev[],
  bass: [] as Ev[],
  bell: [] as Ev[],
  step: [] as Ev[],
  pour: [] as Ev[],
  shutter: [] as Ev[],
  clink: [] as Ev[],
  bird: [] as Ev[],
  coo: [] as Ev[],
};
export type TrackName = keyof typeof tracks;

const add = (tr: TrackName, t: number, d: number, m: number, v: number, x: Partial<Ev> = {}) => {
  const e: Ev = { t, d, m, v, ...x };
  tracks[tr].push(e);
  return e;
};
const B = (bar: number, beat = 0) => bar * BAR + beat * BEAT;

// ---- harmony ----------------------------------------------------------------------------------------------
const CH: Record<string, number[]> = {
  D: [50, 54, 57, 62],
  Dsus: [50, 57, 62, 64],
  Bm: [47, 50, 54, 59],
  G: [43, 50, 55, 59],
  A: [45, 52, 57, 61],
};
export const PROG = ['Dsus', 'D', 'D', 'Bm', 'G', 'A', 'Bm', 'A', 'D', 'Bm', 'G', 'D'];
const ROOT: Record<string, number> = { D: 38, Dsus: 38, Bm: 47, G: 43, A: 45 };
PROG.forEach((c, b) => add('harmonium', B(b), BAR, CH[c][0], b < 2 ? 0.55 + b * 0.2 : 0.8, { notes: CH[c], k: c }));

// tanpura: Pa Sa Sa Sa(low), one pluck per beat, all the way through
for (let i = 0; i < (BARS * 4 + 2); i++) {
  const m = [45, 50, 50, 38][i % 4];
  add('tanpura', i * BEAT * 1.0, 3.2, m, i % 4 === 0 ? 0.8 : 0.65);
}

// ---- melody (bar, [beat, beats, midi]) — bansuri --------------------------------------------------------
const MEL: [number, [number, number, number][]][] = [
  [2, [[0, 2, 69], [2, 1, 71], [3, 1, 74]]],
  [3, [[0, 1.5, 76], [1.5, 0.5, 74], [2, 1, 71], [3, 1, 69]]],
  [4, [[0, 1, 71], [1, 0.5, 74], [1.5, 0.5, 76], [2, 1.5, 78], [3.5, 0.5, 76]]],
  [5, [[0, 1, 74], [1, 1, 71], [2, 2, 74]]],
  [6, [[0, 2, 81], [2, 2, 78]]],
  [7, [[0, 1, 76], [1, 1, 78], [2, 2, 81]]],
  [8, [[0, 1.5, 83], [1.5, 0.5, 81], [2, 1, 78], [3, 1, 76]]],
  [9, [[0, 1, 78], [1, 1, 76], [2, 1, 74], [3, 1, 71]]],
  [10, [[0, 1, 69], [1, 1, 71], [2, 1, 74], [3, 1, 76]]],
  [11, [[0, 1.5, 74], [1.5, 0.5, 71], [2, 2.6, 74]]],
];
for (const [bar, notes] of MEL) for (const [b, d, m] of notes) add('flute', B(bar, b), d * BEAT, m, 0.85);
// a little opening call from far away, before the camel is seen
add('flute', B(1, 1), BEAT * 1.5, 74, 0.45);
add('flute', B(1, 2.5), BEAT * 0.5, 76, 0.45);
add('flute', B(1, 3), BEAT * 1, 74, 0.45);

// ---- tabla ------------------------------------------------------------------------------------------------
// keherwa over two bars, in eighths: [eighth, stroke, velocity]
const KEHERWA: [number, Stroke, number][] = [
  [0, 'dha', 1], [2, 'ge', 0.55], [3, 'na', 0.45], [4, 'na', 0.6], [6, 'tin', 0.55], [7, 'na', 0.4],
  [8, 'na', 0.7], [10, 'ke', 0.5], [12, 'dhin', 0.8], [14, 'na', 0.6], [15, 'ge', 0.4],
];
const groove = (bar0: number, bars: number, gain = 1) => {
  for (let c = 0; c < bars; c += 2)
    for (const [e, k, v] of KEHERWA) {
      const t = B(bar0 + c) + e * BEAT * 0.5;
      if (t < B(bar0 + bars) - 1e-6) add('tabla', t, 0.3, 0, v * gain, { k });
    }
};
add('tabla', B(1, 3), 0.3, 0, 0.35, { k: 'ge' });
add('tabla', B(1, 3.5), 0.3, 0, 0.45, { k: 'ge' });
groove(2, 4);
// fill into the pour: ti-ra-ki-ta on the last beat of bar 5
for (let i = 0; i < 4; i++) add('tabla', B(5, 3) + i * BEAT * 0.25, 0.1, 0, 0.35 + i * 0.12, { k: 'te' });

// THE POUR: every drum accent is a pour from height. The final one lands on sam (bar 8, beat 1).
export const POURS = [B(6, 0), B(6, 2), B(6, 3), B(7, 0), B(7, 1.5), B(7, 3), B(8, 0)];
POURS.forEach((t, i) => {
  const big = i === POURS.length - 1;
  add('pour', t, 0.5, 0, big ? 1 : 0.75, { i });
  add('tabla', t, 0.3, 0, big ? 1.15 : 0.95, { k: 'dha' });
});
// soft rolls between pours so the tension keeps ticking
for (let b = 6; b < 8; b++)
  for (let e = 0; e < 8; e++) {
    const t = B(b) + e * BEAT * 0.5;
    if (POURS.some((p) => Math.abs(p - t) < BEAT * 0.4)) continue;
    add('tabla', t, 0.1, 0, e % 2 ? 0.22 : 0.3, { k: e % 2 ? 'te' : 'na' });
  }
groove(8, 2, 0.85);
groove(10, 1, 0.7);
add('tabla', B(11, 0), 0.3, 0, 0.9, { k: 'dha' });
add('tabla', B(11, 2), 0.3, 0, 1.0, { k: 'dha' });
add('tabla', B(11, 2), 0.3, 0, 0.6, { k: 'ge' });

// ---- rabab bass: the camel's bells ring with every bass note, in its pitch, four octaves up ------------
for (let b = 1; b < BARS; b++) {
  const r = ROOT[PROG[b]];
  if (b === 1) {
    add('bass', B(1, 2), BEAT * 2, r, 0.45);
    continue;
  }
  if (b === 6 || b === 7) {
    add('bass', B(b), BAR, r, 0.8);
    continue;
  }
  add('bass', B(b), BEAT * 1.5, r, 0.85);
  add('bass', B(b, 2), BEAT * 1.0, r + 7, 0.6);
  if (b % 2 === 1) add('bass', B(b, 3.5), BEAT * 0.5, r + 12, 0.45);
}
for (const e of tracks.bass) add('bell', e.t, 1.2, e.m + 48, e.v);

// ---- the morning street -----------------------------------------------------------------------------------
// shopkeepers roll their shutters up on the beat
export const SHUTTERS = [B(0, 1), B(0, 3), B(1, 0), B(1, 2), B(2, 0)];
SHUTTERS.forEach((t, i) => add('shutter', t, 0.9, 0, 0.8, { i }));

// cups handed down to the crowd
export const SERVES = [B(8, 2), B(9, 0), B(9, 2), B(9, 3)];
SERVES.forEach((t, i) => add('clink', t, 0.4, 0, 0.8, { i }));

// sparrows and pigeons (deterministic)
{
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let t = 0.3; t < DUR; t += 0.35 + r() * (t < 6 ? 0.6 : 2.2)) add('bird', t, 0.12, 0, (t < 6 ? 0.5 : 0.25) * (0.5 + r() * 0.5), { i: Math.floor(r() * 3) });
  for (let t = 1.0; t < CUE.scatter; t += 1.8 + r() * 1.5) add('coo', t, 0.7, 0, 0.35, {});
}

// ---- camel walk -----------------------------------------------------------------------------------------
/** Speed factor 0..1 of the camel at film time t (the shape the walk follows). */
export function walkFactor(t: number) {
  const s = (a: number, b: number, x: number) => {
    const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  const w1 = s(CUE.enter, CUE.enter + 1.2, t) * (1 - s(CUE.arrive - 1.8, CUE.arrive, t));
  const w2 = s(CUE.leave, CUE.leave + 1.4, t);
  return t < CUE.arrive ? w1 : w2;
}
// footfalls on every beat while walking: left pair on even beats, right pair on odd (camels pace)
for (let i = 0; i * BEAT < DUR + TAIL; i++) {
  const t = i * BEAT;
  const w = walkFactor(t);
  if (w > 0.12) add('step', t, 0.2, 0, w, { i: i % 2 });
}

for (const k of Object.keys(tracks) as TrackName[]) tracks[k].sort((a, b) => a.t - b.t);

// ---- queries ----------------------------------------------------------------------------------------------
/** Latest event at or before t. */
export function last(tr: TrackName, t: number): Ev | null {
  const a = tracks[tr];
  let lo = 0;
  let hi = a.length - 1;
  let r = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid].t <= t) {
      r = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return r >= 0 ? a[r] : null;
}
/** First event after t. */
export function next(tr: TrackName, t: number): Ev | null {
  const a = tracks[tr];
  for (const e of a) if (e.t > t) return e;
  return null;
}
/** Summed exponential envelope of recent events: ~1 right after a full-velocity hit, decaying to 0. */
export function env(tr: TrackName, t: number, decay: number, filter?: (e: Ev) => boolean) {
  const a = tracks[tr];
  let s = 0;
  for (let i = a.length - 1; i >= 0; i--) {
    const e = a[i];
    if (e.t > t) continue;
    const age = t - e.t;
    if (age > decay * 6) break;
    if (filter && !filter(e)) continue;
    s += e.v * Math.exp(-age / decay);
  }
  return s;
}

/** The bansuri at time t: current (gliding) pitch and breath 0..1. */
export function flute(t: number): { m: number; breath: number } {
  const a = tracks.flute;
  let cur: Ev | null = null;
  let prev: Ev | null = null;
  for (const e of a) {
    if (e.t <= t) {
      prev = cur;
      cur = e;
    } else break;
  }
  if (!cur) return { m: 69, breath: 0 };
  const end = cur.t + cur.d;
  let m = cur.m;
  if (prev && Math.abs(prev.t + prev.d - cur.t) < 0.02) {
    const g = Math.min(1, (t - cur.t) / 0.07); // meend: a short glide from the last note
    m = prev.m + (cur.m - prev.m) * (g * g * (3 - 2 * g));
  }
  const attack = Math.min(1, (t - cur.t) / 0.06);
  let breath = cur.v * (0.82 + 0.18 * attack);
  if (t > end) breath *= Math.exp(-(t - end) / 0.16);
  return { m, breath };
}

export const bar = (t: number) => ({ i: Math.floor(t / BAR), f: (t / BAR) % 1 });
export const beat = (t: number) => ({ i: Math.floor(t / BEAT), f: (t / BEAT) % 1 });
