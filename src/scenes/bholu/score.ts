// THE SCORE: the single time grid and scene table for "Bholu's Big Stinky Yawn".
// 96 BPM, 4/4, 66 bars = 165 s exactly, no tail. Export is 30 fps = 4,950 frames.
// Pure data + pure functions: it is also imported by the audio Worker, so it must not
// touch the DOM or three.js.

export const BPM = 96;
export const BEAT = 60 / BPM; // 0.625 s
export const BAR = BEAT * 4; // 2.5 s
export const BARS = 66;
export const DUR = BAR * BARS; // 165 s
export const FPS = 30;
export const FRAMES = DUR * FPS; // 4950

/** Film seconds of a bar (0-based) plus an optional beat offset. */
export function B(bar: number, beat = 0): number {
  return bar * BAR + beat * BEAT;
}

export interface Scene {
  id: number;
  name: string;
  bar0: number;
  bar1: number;
  t0: number;
  t1: number;
}

const TABLE: [string, number, number][] = [
  ['The Stinky Yawn', 0, 3],
  ['Village Morning', 3, 7],
  ['Wake Up, Bholu!', 7, 16],
  ['Stink Explosion', 16, 21],
  ["Mithu's Arrival", 21, 26],
  ["Bholu's Escape", 26, 34],
  ['First Brushing Song', 34, 42],
  ['The Mirror Surprise', 42, 46],
  ['Everybody Brushes', 46, 54],
  ['Gargle and Rainbow', 54, 57],
  ['Sparkling Smile', 57, 62],
  ['The Fly Returns', 62, 66],
];

export const SCENES: Scene[] = TABLE.map(([name, bar0, bar1], i) => ({
  id: i + 1,
  name,
  bar0,
  bar1,
  t0: B(bar0),
  t1: B(bar1),
}));

/** The scene playing at film time t (clamped to [0, DUR)). */
export function sceneAt(t: number): Scene {
  for (let i = SCENES.length - 1; i >= 0; i--) {
    if (t >= SCENES[i].t0) return SCENES[i];
  }
  return SCENES[0];
}

/** Scene 2a rewind: the 3D picture plays scene 1 backwards over this span. */
export const REWIND = { t0: 7.5, t1: 9.375 };
