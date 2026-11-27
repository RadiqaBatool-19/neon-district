// MIX: the stem types, the per-stem gains (the one audioConfig of spec 7.1), the soft-limited
// sum of music + sfx + optional vocals, and fitting a loaded vocal recording to the film.
// Pure: used by the player, the export and the Worker alike.

export type Stereo = { L: Float32Array; R: Float32Array };
export interface Stems {
  SR: number;
  music: Stereo;
  sfx: Stereo;
}

export interface AudioConfig {
  music: number;
  sfx: number;
  vocals: number;
}
/** Per-stem gain, for playback and export. */
export const AUDIO_CONFIG: AudioConfig = { music: 1, sfx: 0.9, vocals: 1 };

const CEIL = 0.979; // the shoulder's asymptote, a hair under 0.98 so float32 rounding never exceeds it
const KNEE = 0.8;
/** Linear below the knee, then a tanh shoulder that never reaches the ceiling. */
function limit(x: number): number {
  const a = Math.abs(x);
  if (a <= KNEE) return x;
  const y = KNEE + (CEIL - KNEE) * Math.tanh((a - KNEE) / (CEIL - KNEE));
  return x < 0 ? -y : y;
}

/** music*g.music + sfx*g.sfx + vocals*g.vocals, soft-limited at +-0.98. Length is the music stem's. */
export function mixStems(s: Stems, g: AudioConfig, vocals: Stereo | null = null): Stereo {
  const n = s.music.L.length;
  const out: Stereo = { L: new Float32Array(n), R: new Float32Array(n) };
  for (const c of ['L', 'R'] as const) {
    const o = out[c];
    const m = s.music[c];
    const f = s.sfx[c];
    const v = vocals ? vocals[c] : null;
    for (let i = 0; i < n; i++) {
      let x = m[i] * g.music + (i < f.length ? f[i] : 0) * g.sfx;
      if (v && i < v.length) x += v[i] * g.vocals;
      o[i] = limit(x);
    }
  }
  return out;
}

// ---- resampling: windowed sinc (Lanczos, a = 8), tabulated ------------------------------------
const A = 8;
const RES = 2048; // table points per unit of x
const LANCZOS = (() => {
  const t = new Float32Array(A * RES + 2);
  t[0] = 1;
  for (let i = 1; i < t.length; i++) {
    const x = i / RES;
    if (x >= A) break;
    const px = Math.PI * x;
    t[i] = (A * Math.sin(px) * Math.sin(px / A)) / (px * px);
  }
  return t;
})();
const kernel = (x: number) => {
  const ax = Math.abs(x) * RES;
  const i = ax | 0;
  if (i >= A * RES) return 0;
  return LANCZOS[i] + (LANCZOS[i + 1] - LANCZOS[i]) * (ax - i);
};

function resample(x: Float32Array, srcSR: number, SR: number, n: number): Float32Array {
  const out = new Float32Array(n);
  const step = srcSR / SR; // source samples per output sample
  const r = Math.min(1, SR / srcSR); // cutoff, as a fraction of the source Nyquist
  const half = A / r;
  for (let j = 0; j < n; j++) {
    const pos = j * step;
    if (pos - half >= x.length) break; // past the end of the recording: zeros
    const i0 = Math.floor(pos - half) + 1;
    const i1 = Math.floor(pos + half);
    let s = 0;
    let w = 0;
    for (let i = i0; i <= i1; i++) {
      const k = kernel((pos - i) * r);
      w += k;
      if (i >= 0 && i < x.length) s += x[i] * k;
    }
    // normalise by the whole kernel's weight (unity DC gain), counting taps that fall outside
    // the recording as zeros, so its ends fade instead of jumping
    out[j] = w !== 0 ? s / w : 0;
  }
  return out;
}

/** Fit a decoded recording (1 or 2 channels at srcSR) to `dur` seconds at SR: resampled, then
 * truncated or zero-padded. lengthErrorS = recording length - dur (positive = too long). */
export function fitStem(chans: Float32Array[], srcSR: number, SR: number, dur: number): { stem: Stereo; lengthErrorS: number } {
  const n = Math.round(dur * SR);
  const L = resample(chans[0], srcSR, SR, n);
  const R = chans.length > 1 ? resample(chans[1], srcSR, SR, n) : L.slice();
  return { stem: { L, R }, lengthErrorS: chans[0].length / srcSR - dur };
}
