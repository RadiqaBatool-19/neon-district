// SOUND: the whole score and every effect, computed sample by sample from score.ts's event lists.
// No samples, no audio files, seeded noise only (bit-identical on every run). Runs in a Worker
// (synth.worker.ts). Returns two stems, music and sfx, exactly DUR long; both are silent by 164.9 s.
// Instrument and reverb techniques adapted from src/scenes/chaiwala/synth.ts.
import { BEAT, DUR, REWIND, MUSIC, SFX, type Ev, type SfxName } from './score';
import type { Stereo, Stems } from './mix';

export type { Stereo, Stems } from './mix';

const TAU = Math.PI * 2;
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** attack / release envelope over [0, d]: 0 at both ends, never negative. */
const ar = (t: number, d: number, a: number, r: number) => clamp01(t / a) * clamp01((d - t) / r);
/** The fade every stem gets: full until 164.3 s, silent from 164.9 s. */
const END0 = DUR - 0.7;
const END1 = DUR - 0.1;

type Pan = [number, number];
const panG = (p: number): Pan => {
  const a = ((Math.max(-1, Math.min(1, p)) + 1) * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
};

/** A stereo bus with an optional mono reverb send, and its own seeded noise. */
interface Kit {
  SR: number;
  N: number;
  L: Float32Array;
  R: Float32Array;
  send: Float32Array | null;
  rnd: () => number;
  /** scales everything put() writes (the sfx stem's per-effect balance) */
  gain: number;
  put: (i: number, v: number, g: Pan, s?: number) => void;
}
function kit(SR: number, seed: number, withSend: boolean): Kit {
  const N = Math.round(DUR * SR);
  const L = new Float32Array(N);
  const R = new Float32Array(N);
  const send = withSend ? new Float32Array(N) : null;
  let st = seed >>> 0 || 1;
  const rnd = () => {
    st ^= st << 13;
    st ^= st >>> 17;
    st ^= st << 5;
    return ((st >>> 0) / 4294967296) * 2 - 1;
  };
  const k: Kit = {
    SR, N, L, R, send, rnd, gain: 1,
    put: (i, v, g, s = 0) => {
      if (i < 0 || i >= N) return;
      const x = v * k.gain;
      L[i] += x * g[0];
      R[i] += x * g[1];
      if (send && s) send[i] += x * s;
    },
  };
  return k;
}

// ---- filters ------------------------------------------------------------------------------------
type BP = ((x: number) => number) & { set: (f: number, q: number) => void };
/** RBJ biquad band-pass (0 dB peak); .set(f, q) retunes it without losing its state. */
function bandpass(SR: number, f0: number, q0: number): BP {
  let b0 = 0;
  let b2 = 0;
  let a1 = 0;
  let a2 = 0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  const fn = ((x: number) => {
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  }) as BP;
  fn.set = (f: number, q: number) => {
    const w = (TAU * Math.max(20, Math.min(f, SR * 0.45))) / SR;
    const al = Math.sin(w) / (2 * q);
    const a0 = 1 + al;
    b0 = al / a0;
    b2 = -al / a0;
    a1 = (-2 * Math.cos(w)) / a0;
    a2 = (1 - al) / a0;
  };
  fn.set(f0, q0);
  return fn;
}
type LP = ((x: number) => number) & { set: (f: number) => void };
/** One-pole low-pass; .set(f) retunes it. */
function lowpass(SR: number, f0: number): LP {
  let k = 0;
  let y = 0;
  const fn = ((x: number) => (y += (x - y) * k)) as LP;
  fn.set = (f: number) => {
    k = 1 - Math.exp((-TAU * Math.min(f, SR * 0.45)) / SR);
  };
  fn.set(f0);
  return fn;
}
/** One-pole high-pass. */
function highpass(SR: number, f: number) {
  const lp = lowpass(SR, f);
  return (x: number) => x - lp(x);
}

// ---- wavetables -----------------------------------------------------------------------------------
const TBL = 2048;
function table(amps: number[]) {
  const t = new Float32Array(TBL + 1);
  for (let i = 0; i <= TBL; i++) {
    let s = 0;
    for (let k = 0; k < amps.length; k++) s += amps[k] * Math.sin((TAU * (k + 1) * i) / TBL);
    t[i] = s;
  }
  let mx = 0;
  for (let i = 0; i <= TBL; i++) mx = Math.max(mx, Math.abs(t[i]));
  for (let i = 0; i <= TBL; i++) t[i] /= mx;
  return t;
}
const read = (t: Float32Array, ph: number) => {
  const f = (ph - Math.floor(ph)) * TBL;
  const i = f | 0;
  return t[i] + (t[i + 1] - t[i]) * (f - i);
};
const REED = table([1, 0.62, 0.48, 0.36, 0.3, 0.22, 0.17, 0.12, 0.09, 0.06, 0.04, 0.03]);
const FLUTE = table([1, 0.22, 0.09, 0.04, 0.015]);
const SAW = table(Array.from({ length: 16 }, (_, k) => 1 / (k + 1)));

// =================================================================================================
// MUSIC
// =================================================================================================

/** The whistle/flute lead: one tongued note per syllable, a little glide from the note before,
 * breath on the pitch and a delayed vibrato. `fillGain` scales the instrumental ('fill') notes. */
function leadInto(k: Kit, evs: Ev[], gain: number, fillGain: number) {
  const { SR } = k;
  const g = panG(0.04);
  const bp = bandpass(SR, 800, 3);
  const hp = highpass(SR, 2500);
  let prev: Ev | null = null;
  for (const e of evs) {
    const legato = prev !== null && e.t - (prev.t + prev.d) < 0.02 && e.t > prev.t;
    const m0 = legato && prev ? prev.m : e.m;
    const hold = Math.max(0.06, e.d - Math.min(0.05, e.d * 0.12)); // a breath gap before the next note
    const rel = 0.07;
    const len = hold + rel;
    const i0 = Math.round(e.t * SR);
    const n = Math.floor(len * SR);
    const amp = 0.24 * e.v * gain * (e.k === 'fill' ? fillGain : 1);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const glide = legato ? Math.exp(-t / 0.018) : 0;
      const vib = 0.14 * clamp01((t - 0.18) / 0.25) * Math.sin(TAU * 5.4 * (e.t + t));
      const f = mtof(e.m + (m0 - e.m) * glide + vib);
      ph += f / SR;
      if (i % 64 === 0) bp.set(f, 3);
      const att = clamp01(t / (legato ? 0.012 : 0.022));
      const env = att * (t > hold ? Math.max(0, 1 - (t - hold) / rel) : 1);
      const chiff = !legato && t < 0.035 ? hp(k.rnd()) * (1 - t / 0.035) * 0.5 : 0;
      const s = read(FLUTE, ph) * 0.9 + bp(k.rnd()) * 0.28 + chiff;
      k.put(i0 + i, s * env * amp, g, 0.22);
    }
    prev = e;
  }
}

/** A decaying sine, A e^(-t/dec) sin(2 pi f t), by the two-pole recurrence (no sin/exp per sample). */
function modes(SR: number, parts: [number, number, number][]) {
  const st = parts
    .filter(([f]) => f < SR * 0.45)
    .map(([f, a, dec]) => {
      const w = (TAU * f) / SR;
      const r = Math.exp(-1 / (dec * SR));
      return { c1: 2 * r * Math.cos(w), c2: -r * r, y1: a * r * Math.sin(w), y2: 0 };
    });
  // sample 0 is 0 for every mode; each call returns the next sample
  let first = true;
  return () => {
    if (first) {
      first = false;
      return 0;
    }
    let s = 0;
    for (const m of st) {
      s += m.y1;
      const y = m.c1 * m.y1 + m.c2 * m.y2;
      m.y2 = m.y1;
      m.y1 = y;
    }
    return s;
  };
}

/** Marimba: a modal bar (1 : 3.93 : 9.2) with a soft mallet tick; it rings past the event. */
function marimbaInto(k: Kit, evs: Ev[]) {
  const { SR } = k;
  for (const e of evs) {
    const f = mtof(e.m);
    const dec0 = Math.max(0.18, Math.min(0.75, 0.75 * Math.sqrt(220 / f)));
    const bar = modes(SR, [[f, 1, dec0], [f * 3.93, 0.22, dec0 * 0.18], [f * 9.2, 0.05, dec0 * 0.06]]);
    const len = Math.min(dec0 * 4.5, 2.2);
    const n = Math.floor(len * SR);
    const i0 = Math.round(e.t * SR);
    const g = panG(Math.max(-0.5, Math.min(0.5, (e.m - 74) / 24)));
    const amp = 0.3 * e.v;
    const lp = lowpass(SR, 3000);
    const tick = Math.floor(0.004 * SR);
    for (let i = 0; i < n; i++) {
      let s = bar();
      if (i < tick) s += lp(k.rnd()) * 0.6 * (1 - i / tick);
      const fade = i > n - 200 ? (n - i) / 200 : 1;
      k.put(i0 + i, s * amp * fade, g, 0.3);
    }
  }
}

/** Harmonium: two slightly detuned reeds per chord tone, bellows tremolo (from Chaiwala). */
function harmoniumInto(k: Kit, evs: Ev[]) {
  const { SR } = k;
  const g = panG(-0.3);
  for (const e of evs) {
    const notes = e.notes ?? [];
    const i0 = Math.round(e.t * SR);
    const rel = 0.12;
    const n = Math.floor((e.d + rel * 4) * SR);
    const v = notes.map((m, j) => ({ f: mtof(m), ph1: j * 0.13, ph2: j * 0.41, lp: lowpass(SR, 2200) }));
    const relK = Math.exp(-1 / (rel * SR));
    let relEnv = 1;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      if (t > e.d) relEnv *= relK;
      const env = Math.min(1, t / 0.07) * relEnv;
      const trem = 1 + 0.07 * Math.sin(TAU * 0.6 * (e.t + t));
      let s = 0;
      for (const o of v) {
        o.ph1 += (o.f * 1.0015) / SR;
        o.ph2 += (o.f * 0.9985) / SR;
        s += o.lp((read(REED, o.ph1) + read(REED, o.ph2)) * 0.5);
      }
      k.put(i0 + i, s * env * trem * 0.03 * e.v, g, 0.2);
    }
  }
}

/** Bass: a round plucked bass, sine body + a quickly fading 2nd/3rd harmonic for the attack. */
function bassInto(k: Kit, evs: Ev[]) {
  const { SR } = k;
  const g = panG(0);
  for (const e of evs) {
    const f = mtof(e.m);
    const rel = 0.06;
    const len = e.d + rel;
    const n = Math.floor(len * SR);
    const i0 = Math.round(e.t * SR);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      ph += f / SR;
      const s = Math.sin(TAU * ph) + 0.45 * Math.sin(2 * TAU * ph) * Math.exp(-t / 0.12) + 0.2 * Math.sin(3 * TAU * ph) * Math.exp(-t / 0.06);
      const env = Math.min(1, t / 0.006) * Math.exp(-t / 0.9) * (t > e.d ? Math.max(0, 1 - (t - e.d) / rel) : 1);
      k.put(i0 + i, s * env * 0.34 * e.v, g, 0.04);
    }
  }
}

/** Dholak: the bass head (ge, a bending boom), the treble head (na, ringing; ti, a slap; te, muted). */
function dholakInto(k: Kit, evs: Ev[]) {
  const { SR } = k;
  const gBass = panG(-0.15);
  const gTreb = panG(0.2);
  const ge = (t0: number, v: number) => {
    const i0 = Math.round(t0 * SR);
    const n = Math.floor(0.5 * SR);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const f = (95 + 60 * Math.exp(-t * 30)) * (1 + 0.12 * Math.sin(Math.min(Math.PI, t * 8)));
      ph += f / SR;
      const s = Math.sin(TAU * ph) * Math.exp(-t / 0.18) + (t < 0.005 ? k.rnd() * 0.3 * (1 - t / 0.005) : 0);
      k.put(i0 + i, s * v * 0.45 * (i > n - 100 ? (n - i) / 100 : 1), gBass, 0.12);
    }
  };
  const ring = (t0: number, v: number, f0: number, amps: number[], dec: number, noise: number) => {
    const i0 = Math.round(t0 * SR);
    const n = Math.floor(dec * 4 * SR);
    const head = modes(SR, [1, 1.59, 2.14, 2.65].map((r, p): [number, number, number] => [f0 * r, amps[p], dec * (1 - p * 0.2)]));
    const bp = bandpass(SR, 3000, 1.2);
    const tick = Math.floor(0.006 * SR);
    for (let i = 0; i < n; i++) {
      let s = head();
      if (i < tick) s += bp(k.rnd()) * noise * (1 - i / tick);
      k.put(i0 + i, s * v * 0.17 * (i > n - 100 ? (n - i) / 100 : 1), gTreb, 0.12);
    }
  };
  const muted = (t0: number, v: number, f: number) => {
    const i0 = Math.round(t0 * SR);
    const n = Math.floor(0.08 * SR);
    const bp = bandpass(SR, f, 2.5);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      k.put(i0 + i, bp(k.rnd()) * Math.exp(-t / 0.016) * v * 0.6, gTreb, 0.08);
    }
  };
  const NA = mtof(74);
  for (const e of evs) {
    switch (e.k) {
      case 'dha':
        ge(e.t, e.v);
        ring(e.t, e.v, NA, [1, 0.5, 0.3, 0.15], 0.14, 2);
        break;
      case 'ge':
        ge(e.t, e.v);
        break;
      case 'na':
        ring(e.t, e.v, NA, [1, 0.5, 0.3, 0.15], 0.12, 2);
        break;
      case 'ti':
        ring(e.t, e.v * 0.8, NA * 1.5, [0.5, 1, 0.4, 0.2], 0.04, 3);
        break;
      case 'te':
        muted(e.t, e.v, 1700);
        break;
    }
  }
}

/** Freeverb-style stereo room (8 damped combs + 4 all-passes per side) on the send bus. */
function reverbInto(k: Kit, wet: number) {
  const send = k.send;
  if (!send) return;
  const sc = k.SR / 44100;
  const COMB = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
  const AP = [556, 441, 341, 225];
  const fb = 0.82;
  const damp = 0.28;
  for (const [ch, spread] of [[k.L, 0], [k.R, 23]] as const) {
    const combs = COMB.map((d) => ({ b: new Float32Array(Math.max(1, Math.round((d + spread) * sc))), i: 0, f: 0 }));
    const aps = AP.map((d) => ({ b: new Float32Array(Math.max(1, Math.round((d + spread) * sc))), i: 0 }));
    for (let n = 0; n < k.N; n++) {
      const x = send[n] * 0.015;
      let out = 0;
      for (const c of combs) {
        const y = c.b[c.i];
        c.f = y * (1 - damp) + c.f * damp;
        c.b[c.i] = x + c.f * fb;
        if (++c.i >= c.b.length) c.i = 0;
        out += y;
      }
      for (const a of aps) {
        const bo = a.b[a.i];
        a.b[a.i] = out + bo * 0.5;
        out = bo - out;
        if (++a.i >= a.b.length) a.i = 0;
      }
      ch[n] += out * wet;
    }
  }
}

// =================================================================================================
// SFX: cartoony, kid-friendly, each inside its event's duration
// =================================================================================================

/** A buzzy source (band-limited saw) through parallel formant band-passes. */
function voice(
  k: Kit,
  t0: number,
  d: number,
  freq: (t: number) => number,
  amp: (t: number) => number,
  formants: (t: number) => [number, number, number][],
  g: Pan,
  breath = 0,
) {
  const { SR } = k;
  const i0 = Math.round(t0 * SR);
  const n = Math.floor(d * SR);
  const F0 = formants(0);
  const bps = F0.map(([f, q]) => bandpass(SR, f, q));
  let gains = F0.map((x) => x[2]);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if (i % 32 === 0) {
      const F = formants(t);
      F.forEach(([f, q], j) => bps[j].set(f, q));
      gains = F.map((x) => x[2]);
    }
    ph += freq(t) / SR;
    const src = read(SAW, ph) + k.rnd() * breath;
    let s = 0;
    for (let j = 0; j < bps.length; j++) s += bps[j](src) * gains[j];
    k.put(i0 + i, s * amp(t), g);
  }
}

/** A sine whose pitch follows f(t), shaped by amp(t). */
function tone(k: Kit, t0: number, d: number, f: (t: number) => number, amp: (t: number) => number, g: Pan, h2 = 0) {
  const { SR } = k;
  const i0 = Math.round(t0 * SR);
  const n = Math.floor(d * SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    ph += f(t) / SR;
    k.put(i0 + i, (Math.sin(TAU * ph) + h2 * Math.sin(2 * TAU * ph)) * amp(t), g);
  }
}

/** Noise through a band-pass whose centre follows fc(t). */
function hiss(k: Kit, t0: number, d: number, fc: (t: number) => number, q: number, amp: (t: number) => number, pan: (t: number) => number) {
  const { SR } = k;
  const i0 = Math.round(t0 * SR);
  const n = Math.floor(d * SR);
  const bp = bandpass(SR, fc(0), q);
  let g = panG(pan(0));
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if (i % 32 === 0) {
      bp.set(fc(t), q);
      g = panG(pan(t));
    }
    k.put(i0 + i, bp(k.rnd()) * amp(t), g);
  }
}

/** A water droplet: a quick upward sine chirp. */
const drop = (k: Kit, t0: number, f0: number, a: number, g: Pan) =>
  tone(k, t0, 0.05, (t) => f0 * (1 + t * 18), (t) => Math.exp(-t / 0.013) * clamp01(t / 0.001) * a, g);

/** Per-effect balance against the music, in dB: the story beats (stink, bonk, achoo, ting) sit on
 * top of the band, the rhythmic ones (scrub, pop) underneath it. */
const SFX_DB: Record<SfxName, number> = {
  yawn: 16, stink: -6, buzz: 1, faint: -4, bonk: -19, splash: 1.5, rooster: 9, snore: 10, squawk: 12,
  swoosh: 12, plip: 14, scrub: 8, pop: 12, achoo: 7, gargle: 18, spit: 10, ting: 8, giggle: 13,
  quack: 11, croak: 13, rewind: 6, whistle: 3.5,
};
/** Fixed sfx-stem level (no peak normalisation, so one effect's balance never moves the others). */
const SFX_MASTER = 0.536;

const SFX_FN: Record<SfxName, (k: Kit, e: Ev) => void> = {
  // a big low "hoo-aaah-mmm" groan, rising then sinking
  yawn: (k, e) => {
    const d = e.d;
    voice(k, e.t, d,
      (t) => { const x = t / d; return x < 0.3 ? 150 + 110 * (x / 0.3) : 260 - 150 * ((x - 0.3) / 0.7); },
      (t) => ar(t, d, 0.18, d * 0.3) * 0.55 * e.v,
      (t) => { const x = t / d; return [[750 - 250 * x, 5, 1], [1150 - 300 * x, 6, 0.7], [2500, 8, 0.2]]; },
      panG(0), 0.15);
  },
  // the stink cloud bursting out: a deep "whoomp"
  stink: (k, e) => {
    const d = e.d;
    tone(k, e.t, d, (t) => 45 + 120 * Math.exp(-t / 0.12), (t) => ar(t, d, 0.02, d * 0.5) * Math.exp(-t / 0.35) * 0.9 * e.v, panG(0), 0.3);
    const { SR } = k;
    const lp = lowpass(SR, 1200);
    const i0 = Math.round(e.t * SR);
    for (let i = 0; i < d * SR; i++) {
      const t = i / SR;
      if (i % 32 === 0) lp.set(150 + 1100 * Math.exp(-t / 0.15));
      k.put(i0 + i, lp(k.rnd()) * ar(t, d, 0.01, d * 0.5) * Math.exp(-t / 0.3) * (1 + 0.3 * Math.sin(TAU * 18 * t)) * 1.1 * e.v, panG(0));
    }
  },
  // a wobbly fly, buzzing around the stereo field
  buzz: (k, e) => {
    const d = e.d;
    const ph0 = (k.rnd() + 1) * Math.PI;
    voice(k, e.t, d,
      (t) => 210 + 30 * Math.sin(TAU * 7 * t + ph0) + 20 * Math.sin(TAU * 2.3 * t),
      (t) => ar(t, d, 0.12, 0.25) * (0.75 + 0.25 * Math.sin(TAU * 31 * t)) * 0.5 * e.v,
      () => [[900, 1.2, 1], [2400, 2, 0.5]],
      panG(0));
    // a second, detuned wing beat off to one side, swelling in and out
    voice(k, e.t, d,
      (t) => 214 + 30 * Math.sin(TAU * 7 * t + ph0 + 1),
      (t) => ar(t, d, 0.12, 0.25) * (0.5 + 0.5 * Math.sin(TAU * 0.8 * t + ph0)) * 0.25 * e.v,
      () => [[1100, 1.5, 1]],
      panG(Math.sin(ph0) * 0.7));
  },
  // the fly fainting: "dweeeoooo"
  faint: (k, e) => {
    const d = e.d;
    tone(k, e.t, d, (t) => 180 + 920 * Math.exp(-t / (d * 0.35)) + 30 * Math.sin(TAU * 9 * t) * (t / d), (t) => ar(t, d, 0.01, d * 0.25) * 0.4 * e.v, panG(0.15), 0.25);
  },
  // a hollow woodblock "bonk"
  bonk: (k, e) => {
    const d = e.d;
    tone(k, e.t, d, (t) => 260 + 300 * Math.exp(-t / 0.02), (t) => Math.exp(-t / 0.07) * clamp01((d - t) / 0.05) * 0.8 * e.v, panG(0.1), 0.4);
    tone(k, e.t, Math.min(d, 0.1), () => 1150, (t) => Math.exp(-t / 0.015) * 0.25 * e.v, panG(0.1));
  },
  // water: a slap, a spray and droplets
  splash: (k, e) => {
    const d = e.d;
    hiss(k, e.t, d, (t) => 2200 - 800 * (t / d), 0.7, (t) => clamp01(t / 0.004) * Math.exp(-t / (d * 0.25)) * clamp01((d - t) / 0.1) * 1.3 * e.v, () => 0);
    hiss(k, e.t, Math.min(d, 0.3), () => 500, 0.9, (t) => clamp01(t / 0.003) * Math.exp(-t / 0.06) * 1.4 * e.v, () => 0);
    for (let j = 0; j < 12; j++) {
      const tt = e.t + 0.05 + ((k.rnd() + 1) / 2) * d * 0.7;
      drop(k, tt, 900 + ((k.rnd() + 1) / 2) * 1500, 0.12 * e.v, panG(k.rnd() * 0.6));
    }
  },
  // "cock-a-doodle-dooo!"
  rooster: (k, e) => {
    const s = e.d / 1.8;
    const sy: [number, number, number, number][] = [ // [start, len, f0, f1]
      [0, 0.12, 560, 640], [0.15, 0.1, 620, 700], [0.29, 0.22, 760, 820], [0.55, 0.85, 860, 560],
    ];
    for (const [a, l, f0, f1] of sy) {
      const L = l * s;
      voice(k, e.t + a * s, L,
        (t) => { const x = t / L; return f0 + (f1 - f0) * x + (L > 0.5 ? 120 * Math.sin(Math.PI * Math.min(1, x * 2)) : 0); },
        (t) => ar(t, L, 0.02, Math.min(0.1, L * 0.4)) * (0.8 + 0.2 * Math.sin(TAU * 38 * t)) * 0.5 * e.v,
        () => [[1100, 4, 1], [2500, 5, 0.6], [3400, 6, 0.25]],
        panG(-0.4), 0.05);
    }
  },
  // a rattly snore in, a little whistle out
  snore: (k, e) => {
    const d = e.d;
    const a = d * 0.6;
    voice(k, e.t, a, () => 72, (t) => ar(t, a, a * 0.5, a * 0.2) * (0.6 + 0.4 * Math.sin(TAU * 24 * t)) * 0.7 * e.v, () => [[400, 1.5, 1], [900, 3, 0.4]], panG(0.1), 0.3);
    const b = d - a;
    tone(k, e.t + a, b, (t) => 950 - 300 * (t / b), (t) => ar(t, b, 0.05, b * 0.5) * 0.12 * e.v, panG(0.1));
  },
  // Mithu the parrot: "SKRAAK!"
  squawk: (k, e) => {
    const d = e.d;
    const a = d * 0.55;
    voice(k, e.t, a, (t) => 1400 - 500 * (t / a), (t) => ar(t, a, 0.008, 0.05) * (0.7 + 0.3 * Math.sin(TAU * 60 * t)) * 0.55 * e.v, () => [[2000, 2, 1], [3200, 3, 0.5]], panG(0.3), 0.1);
    const b = d * 0.35;
    voice(k, e.t + d * 0.6, b, (t) => 1600 - 400 * (t / b), (t) => ar(t, b, 0.006, 0.04) * 0.45 * e.v, () => [[2200, 2, 1], [3400, 3, 0.5]], panG(0.3), 0.1);
  },
  // wings swooping across, left to right
  swoosh: (k, e) => {
    const d = e.d;
    hiss(k, e.t, d, (t) => 400 * Math.pow(8, Math.sin((Math.PI * t) / d)), 1.4, (t) => Math.pow(Math.sin((Math.PI * t) / d), 2) * 1.2 * e.v, (t) => -0.8 + 1.6 * (t / d));
  },
  // toothpaste: "plip"
  plip: (k, e) => {
    tone(k, e.t, Math.min(e.d, 0.1), (t) => 320 * Math.exp(t * 22), (t) => clamp01(t / 0.002) * Math.exp(-t / 0.035) * 0.5 * e.v, panG(0));
    tone(k, e.t + 0.12, Math.min(e.d - 0.12, 0.08), (t) => 500 * Math.exp(t * 20), (t) => clamp01(t / 0.002) * Math.exp(-t / 0.02) * 0.2 * e.v, panG(0));
  },
  // a brush stroke on the beat: "ch-ff"
  scrub: (k, e) => {
    const d = Math.min(e.d, 0.22);
    const side = Math.round(e.t / BEAT) % 2 ? 0.3 : -0.3;
    hiss(k, e.t, d, (t) => 3800 - 1500 * (t / d), 1.3, (t) => ar(t, d, 0.012, d * 0.6) * 0.5 * e.v, () => side);
  },
  // a soap bubble popping
  pop: (k, e) => {
    const f0 = 700 + ((k.rnd() + 1) / 2) * 800;
    const g = panG(k.rnd() * 0.6);
    tone(k, e.t, 0.04, (t) => f0 * (1 + t * 30), (t) => clamp01(t / 0.001) * Math.exp(-t / 0.01) * 0.45 * e.v, g);
    if (e.d > 0.1) tone(k, e.t + 0.07, 0.04, (t) => f0 * 1.4 * (1 + t * 30), (t) => clamp01(t / 0.001) * Math.exp(-t / 0.008) * 0.22 * e.v, g);
  },
  // "Ahh... CHOO!" with the CHOO half a beat in, on the sung syllable
  achoo: (k, e) => {
    const a = BEAT * 0.5;
    voice(k, e.t, a, (t) => 300 + 200 * (t / a), (t) => clamp01(t / (a * 0.8)) * clamp01((a - t) / 0.02) * 0.35 * e.v, () => [[800, 5, 1], [1250, 6, 0.6]], panG(0), 0.6);
    const b = e.d - a;
    hiss(k, e.t + a, b, (t) => 3000 - 1500 * (t / b), 0.8, (t) => clamp01(t / 0.004) * Math.exp(-t / 0.12) * clamp01((b - t) / 0.08) * 1.6 * e.v, () => 0);
    tone(k, e.t + a, Math.min(b, 0.3), (t) => 380 - 150 * (t / 0.3), (t) => clamp01(t / 0.004) * Math.exp(-t / 0.08) * 0.3 * e.v, panG(0));
  },
  // a long bubbly gargle
  gargle: (k, e) => {
    const d = e.d;
    voice(k, e.t, d,
      (t) => 135 + 12 * Math.sin(TAU * 3 * t),
      (t) => ar(t, d, 0.1, 0.25) * (0.45 + 0.55 * Math.max(0, Math.sin(TAU * 17 * t + 2 * Math.sin(TAU * 3.3 * t)))) * 0.55 * e.v,
      (t) => [[Math.sin(TAU * 2.5 * t) > 0 ? 450 : 700, 4, 1], [1000, 4, 0.5]],
      panG(0), 0.2);
    for (let j = 0; j < 16; j++) drop(k, e.t + 0.1 + ((k.rnd() + 1) / 2) * (d - 0.35), 350 + ((k.rnd() + 1) / 2) * 500, 0.1 * e.v, panG(k.rnd() * 0.4));
  },
  // "p-TOOEY!" and the fountain of water
  spit: (k, e) => {
    const d = e.d;
    hiss(k, e.t, 0.02, () => 1500, 0.7, (t) => Math.exp(-t / 0.004) * 1.2 * e.v, () => 0);
    voice(k, e.t + 0.03, 0.2, (t) => 400 + 1500 * t, (t) => ar(t, 0.2, 0.01, 0.06) * 0.45 * e.v, () => [[600, 5, 1], [2300, 6, 0.7]], panG(0), 0.2);
    const b = d - 0.2;
    hiss(k, e.t + 0.2, b, (t) => 2000 - 900 * (t / b), 0.9, (t) => ar(t, b, 0.03, b * 0.6) * 0.7 * e.v, (t) => 0.4 * Math.sin(TAU * 1.5 * t));
    for (let j = 0; j < 10; j++) drop(k, e.t + 0.3 + ((k.rnd() + 1) / 2) * (b - 0.2), 1000 + ((k.rnd() + 1) / 2) * 1400, 0.1 * e.v, panG(k.rnd() * 0.7));
  },
  // the sparkle on the clean smile: a bright bell and a shimmer
  ting: (k, e) => {
    const d = e.d;
    const { SR } = k;
    const f0 = mtof(100); // E7
    const ratios = [1, 2.0, 2.76, 4.1];
    const decs = [0.5, 0.3, 0.18, 0.1];
    const amps = [1, 0.4, 0.3, 0.12];
    const i0 = Math.round(e.t * SR);
    const g = panG(0.1);
    for (let i = 0; i < d * SR; i++) {
      const t = i / SR;
      let s = 0;
      for (let p = 0; p < 4; p++) if (f0 * ratios[p] < SR * 0.45) s += amps[p] * Math.sin(TAU * f0 * ratios[p] * t) * Math.exp(-t / decs[p]);
      k.put(i0 + i, s * clamp01(t / 0.001) * clamp01((d - t) / 0.2) * 0.35 * e.v, g);
    }
    [91, 95, 98, 103, 107].forEach((m, j) =>
      tone(k, e.t + 0.06 + j * 0.06, 0.25, () => mtof(m), (t) => clamp01(t / 0.002) * Math.exp(-t / 0.06) * clamp01((0.25 - t) / 0.05) * 0.12 * e.v, panG(-0.5 + j * 0.25)));
  },
  // "hee-hee-hee-hee!"
  giggle: (k, e) => {
    const d = e.d;
    const base = 470 + k.rnd() * 60;
    const step = 0.15;
    for (let j = 0; j * step + 0.12 < d; j++) {
      const f0 = base * (1 - j * 0.03);
      voice(k, e.t + j * step, 0.11, (t) => f0 * (1 - t * 1.2), (t) => ar(t, 0.11, 0.01, 0.05) * 0.5 * e.v * (1 - j * 0.06), () => [[350, 5, 1], [2300, 6, 0.7], [3000, 7, 0.3]], panG(-0.1), 0.3);
    }
  },
  // a duck: "quack"
  quack: (k, e) => {
    const d = Math.min(e.d, 0.28);
    const f0 = 280 + k.rnd() * 25;
    voice(k, e.t, d, (t) => f0 - 60 * (t / d), (t) => ar(t, d, 0.01, d * 0.5) * (0.75 + 0.25 * Math.sin(TAU * 45 * t)) * 0.55 * e.v, () => [[1100, 4, 1], [2600, 6, 0.6]], panG(0.35), 0.05);
  },
  // a frog: "rib-bit"
  croak: (k, e) => {
    const L = Math.min(0.13, e.d * 0.35);
    for (const a of [0, e.d * 0.45]) {
      voice(k, e.t + a, L, () => 62, (t) => ar(t, L, 0.008, 0.04) * 0.9 * e.v, () => [[450, 3, 1], [950, 4, 0.5]], panG(-0.3), 0.05);
    }
  },
  // the rewind: a tape whirr racing up, with backwards chatter
  rewind: (k, e) => {
    const d = e.d;
    voice(k, e.t, d,
      (t) => 260 * Math.pow(6, t / d) * (1 + 0.06 * Math.sin(TAU * 22 * t)),
      (t) => ar(t, d, 0.12, 0.18) * (0.6 + 0.4 * Math.max(0, Math.sin(TAU * 9 * t))) * 0.3 * e.v,
      (t) => [[700 + 1500 * (t / d), 2, 1], [2600, 3, 0.4]],
      panG(0), 0.1);
    hiss(k, e.t, d, (t) => 1500 + 2500 * (t / d), 1.5, (t) => ar(t, d, 0.12, 0.18) * 0.25 * e.v, (t) => 0.5 * Math.sin(TAU * 1.3 * t));
  },
  // Bholu whistling innocently: "fwee-fwoo"
  whistle: (k, e) => {
    const d = e.d;
    tone(k, e.t, d, (t) => { const x = t / d; return (x < 0.4 ? 1760 + 340 * (x / 0.4) : 2100 - 650 * ((x - 0.4) / 0.6)) * (1 + 0.012 * Math.sin(TAU * 6 * t)); },
      (t) => ar(t, d, 0.03, 0.1) * (t / d > 0.38 && t / d < 0.44 ? 0.5 : 1) * 0.3 * e.v, panG(0.1));
  },
};

// =================================================================================================
// RENDER
// =================================================================================================

/** Fade-out every stem gets: silent from END1 (164.9 s). */
function endFade(st: Stereo, SR: number) {
  for (const ch of [st.L, st.R]) {
    for (let i = Math.floor(END0 * SR); i < ch.length; i++) {
      const t = i / SR;
      const x = clamp01((END1 - t) / (END1 - END0));
      ch[i] *= x * x * (3 - 2 * x);
    }
  }
}

/** Nothing but the whirr sounds during the rewind: gate the music stem shut over it. */
function rewindGate(st: Stereo, SR: number) {
  const a = REWIND.t0 - 0.03;
  for (const ch of [st.L, st.R]) {
    for (let i = Math.floor(a * SR); i < Math.ceil((REWIND.t1 + 0.005) * SR); i++) {
      const t = i / SR;
      const g = t < REWIND.t0 ? (REWIND.t0 - t) / 0.03 : t < REWIND.t1 ? 0 : (t - REWIND.t1) / 0.005;
      ch[i] *= clamp01(g);
    }
  }
}

function peakOf(st: Stereo) {
  let p = 0;
  for (const ch of [st.L, st.R]) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i]));
  return p;
}

/** The lead line alone (raw level, before mastering): the singer's guide melody. */
export function renderLead(SR: number, fillGain = 1): Stereo {
  const k = kit(SR, 0x1ead, false);
  leadInto(k, MUSIC.lead, 2, fillGain);
  endFade(k, SR);
  return { L: k.L, R: k.R };
}

export function synth(SR = 44100): Stems {
  // ---- music ----
  const m = kit(SR, 0x2f6e2b1, true);
  leadInto(m, MUSIC.lead, 1, 1);
  marimbaInto(m, MUSIC.marimba);
  harmoniumInto(m, MUSIC.harmonium);
  bassInto(m, MUSIC.bass);
  dholakInto(m, MUSIC.dholak);
  reverbInto(m, 1.1);
  const music: Stereo = { L: m.L, R: m.R };
  rewindGate(music, SR);
  // gentle saturation on the peaks, then a fixed headroom (Chaiwala's master)
  const pre = 1.25 / Math.max(1e-6, peakOf(music));
  for (const ch of [music.L, music.R]) for (let i = 0; i < ch.length; i++) ch[i] = Math.tanh(ch[i] * pre);
  const post = 0.72 / Math.max(1e-6, peakOf(music));
  for (const ch of [music.L, music.R]) for (let i = 0; i < ch.length; i++) ch[i] *= post;
  endFade(music, SR);

  // ---- sfx ----
  const s = kit(SR, 0x5f0c3, false);
  for (const name of Object.keys(SFX) as SfxName[]) {
    s.gain = SFX_MASTER * Math.pow(10, SFX_DB[name] / 20);
    for (const e of SFX[name]) SFX_FN[name](s, e);
  }
  const sfx: Stereo = { L: s.L, R: s.R };
  // a soft ceiling on the stem: noisy effects (splash, swoosh) have tall peaks for their loudness
  for (const ch of [sfx.L, sfx.R]) for (let i = 0; i < ch.length; i++) ch[i] = 0.9 * Math.tanh(ch[i] / 0.9);
  endFade(sfx, SR);

  return { SR, music, sfx };
}
