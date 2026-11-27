// SOUND: the whole score and every effect, computed sample by sample from the score's own note list.
// No samples, no audio files. Runs in a Worker (see synth.worker.ts); returns a stereo mix.
import { BEAT, CUE, DUR, TAIL, tracks, flute as fluteAt, type Ev } from './score';
import { camelAt } from './path';

export interface SynthOut {
  L: Float32Array;
  R: Float32Array;
  SR: number;
}

export function synth(SR = 44100): SynthOut {
  const N = Math.ceil((DUR + TAIL) * SR);
  const L = new Float32Array(N);
  const R = new Float32Array(N);
  const TAU = Math.PI * 2;
  const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
  let seed = 0x2f6e2b1;
  const rnd = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) / 4294967296) * 2 - 1;
  };
  const panG = (p: number): [number, number] => {
    const a = ((Math.max(-1, Math.min(1, p)) + 1) * Math.PI) / 4;
    return [Math.cos(a), Math.sin(a)];
  };
  const put = (i: number, v: number, g: [number, number]) => {
    if (i < 0 || i >= N) return;
    L[i] += v * g[0];
    R[i] += v * g[1];
  };
  // RBJ biquad band-pass (constant 0 dB peak); .set(f, q) retunes it without losing its state
  const bandpass = (f0: number, q0: number) => {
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
    }) as ((x: number) => number) & { set: (f: number, q: number) => void };
    fn.set = (f: number, q: number) => {
      const w = (TAU * Math.min(f, SR * 0.45)) / SR;
      const al = Math.sin(w) / (2 * q);
      const a0 = 1 + al;
      b0 = al / a0;
      b2 = -al / a0;
      a1 = (-2 * Math.cos(w)) / a0;
      a2 = (1 - al) / a0;
    };
    fn.set(f0, q0);
    return fn;
  };
  const lowpass = (f: number) => {
    const k = 1 - Math.exp((-TAU * f) / SR);
    let y = 0;
    return (x: number) => (y += (x - y) * k);
  };
  // camel distance: bells and steps are quiet while it is far down the street, and pan with it
  const camelGain = (t: number) => {
    const x = camelAt(t).x;
    return { g: 1 / (1 + Math.max(0, x - 3) / 6), p: Math.max(-0.6, Math.min(0.6, x / 22)) };
  };

  // ---- wavetables ----
  const TBL = 2048;
  const table = (amps: number[]) => {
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
  };
  const read = (t: Float32Array, ph: number) => {
    const f = (ph - Math.floor(ph)) * TBL;
    const i = f | 0;
    return t[i] + (t[i + 1] - t[i]) * (f - i);
  };
  const REED = table([1, 0.62, 0.48, 0.36, 0.3, 0.22, 0.17, 0.12, 0.09, 0.06, 0.04, 0.03]);
  const FLUTE = table([1, 0.16, 0.07, 0.02]);

  // ---- Karplus-Strong pluck (tanpura, rabab) ----
  const pluck = (t0: number, f: number, dur: number, amp: number, fb: number, bright: number, buzz: number, g: [number, number]) => {
    const p = Math.max(2, Math.round(SR / f));
    const buf = new Float32Array(p);
    const lp = lowpass(SR * 0.12 * bright);
    for (let i = 0; i < p; i++) buf[i] = lp(rnd());
    const n = Math.floor(dur * SR);
    const i0 = Math.floor(t0 * SR);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const a = buf[k];
      const b = buf[(k + 1) % p];
      buf[k] = (a + b) * 0.5 * fb;
      k = (k + 1) % p;
      const fade = i > n - 2000 ? (n - i) / 2000 : 1;
      put(i0 + i, (a + buzz * a * Math.abs(a)) * amp * fade, g); // jawari: the bridge buzz, on the way out only
    }
  };

  // ---- tanpura drone ----
  for (const e of tracks.tanpura as Ev[]) pluck(e.t, mtof(e.m), e.d, 0.11 * e.v, 0.9993, 0.5, 0.35, panG(e.m === 38 ? 0 : Math.round(e.t / BEAT) % 2 ? 0.35 : -0.35));

  // ---- harmonium ----
  for (const e of tracks.harmonium as Ev[]) {
    const notes = e.notes ?? [];
    const i0 = Math.floor(e.t * SR);
    const n = Math.floor((e.d + 0.35) * SR);
    const g = panG(-0.25);
    notes.forEach((m, j) => {
      const f = mtof(m + 12);
      let ph1 = j * 0.13;
      let ph2 = j * 0.41;
      const lp = lowpass(1800);
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const env = Math.min(1, t / 0.12) * (t > e.d ? Math.exp(-(t - e.d) / 0.09) : 1);
        const trem = 1 + 0.07 * Math.sin(TAU * 0.6 * (e.t + t));
        ph1 += (f * 1.0015) / SR;
        ph2 += (f * 0.9985) / SR;
        const s = (read(REED, ph1) + read(REED, ph2)) * 0.5;
        put(i0 + i, lp(s) * env * trem * 0.032 * e.v, g);
      }
    });
  }

  // ---- bansuri: one continuous voice, gliding between notes ----
  {
    const fl = tracks.flute as Ev[];
    const tA = fl[0].t;
    const tB = fl[fl.length - 1].t + fl[fl.length - 1].d + 0.8;
    const bp = bandpass(800, 2.5);
    const hp = bandpass(3500, 0.7);
    let ph = 0;
    let mS = fl[0].m;
    let bS = 0;
    const g = panG(0.18);
    for (let i = Math.floor(tA * SR); i < Math.min(N, tB * SR); i++) {
      const t = i / SR;
      const st = fluteAt(t);
      mS += (st.m - mS) * 0.004;
      bS += (st.breath - bS) * 0.0025;
      // find note start for vibrato / chiff
      let start = -1;
      for (const e of fl) if (e.t <= t) start = e.t;
      const age = t - start;
      const vib = 0.16 * Math.min(1, Math.max(0, (age - 0.25) / 0.4)) * Math.sin(TAU * 5.2 * t);
      const f = mtof(mS + vib);
      ph += f / SR;
      const tone = read(FLUTE, ph);
      const breathNoise = bp(rnd()) * 0.5;
      const chiff = age < 0.05 ? hp(rnd()) * (1 - age / 0.05) * 0.6 : 0;
      put(i, (tone * 0.85 + breathNoise * 0.35 + chiff) * bS * 0.2, g);
      if (i % 64 === 0) bp.set(f, 2.5); // keep the breath noise on the pitch
    }
  }

  // ---- tabla ----
  const SA = mtof(62); // dayan tuned to Sa (D4)
  const bayan = (t0: number, v: number, gamak: number, g: [number, number]) => {
    const i0 = Math.floor(t0 * SR);
    const n = Math.floor(0.6 * SR);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const f = (88 + 55 * Math.exp(-t * 28)) * (1 + gamak * 0.22 * Math.sin(Math.min(Math.PI, t * 9)));
      ph += f / SR;
      const s = Math.sin(TAU * ph) * Math.exp(-t / 0.22) + (t < 0.006 ? rnd() * 0.3 * (1 - t / 0.006) : 0);
      put(i0 + i, s * v * 0.42, g);
    }
  };
  const dayan = (t0: number, v: number, amps: number[], ring: number, g: [number, number]) => {
    const i0 = Math.floor(t0 * SR);
    const n = Math.floor(ring * 3 * SR);
    const ratios = [1, 2, 3, 4.02, 5.05];
    const dec = [1, 0.7, 0.45, 0.3, 0.2];
    const bp = bandpass(3200, 1.2);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      let s = 0;
      for (let k = 0; k < 5; k++) s += amps[k] * Math.sin(TAU * SA * ratios[k] * t) * Math.exp(-t / (ring * dec[k]));
      if (t < 0.005) s += bp(rnd()) * 2.5 * (1 - t / 0.005);
      put(i0 + i, s * v * 0.16, g);
    }
  };
  const muted = (t0: number, v: number, f: number, g: [number, number]) => {
    const i0 = Math.floor(t0 * SR);
    const n = Math.floor(0.09 * SR);
    const bp = bandpass(f, 3);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      put(i0 + i, bp(rnd()) * Math.exp(-t / 0.018) * v * 0.55, g);
    }
  };
  for (const e of tracks.tabla as Ev[]) {
    const g = panG(-0.22);
    const v = e.v;
    switch (e.k) {
      case 'dha':
        bayan(e.t, v, 0.4, g);
        dayan(e.t, v, [1, 0.6, 0.35, 0.2, 0.1], 0.32, g);
        break;
      case 'dhin':
        bayan(e.t, v * 0.9, 0.3, g);
        dayan(e.t, v, [0.4, 1, 0.4, 0.2, 0.1], 0.38, g);
        break;
      case 'ge':
        bayan(e.t, v, 1, g);
        break;
      case 'na':
        dayan(e.t, v, [1, 0.55, 0.3, 0.2, 0.1], 0.22, g);
        break;
      case 'tin':
        dayan(e.t, v * 0.9, [0.35, 1, 0.45, 0.2, 0.1], 0.3, g);
        break;
      case 'ke':
        muted(e.t, v, 380, g);
        break;
      case 'te':
        muted(e.t, v, 1400, g);
        break;
    }
  }

  // ---- rabab bass ----
  for (const e of tracks.bass as Ev[]) pluck(e.t, mtof(e.m), Math.min(2.2, e.d + 1.2), 0.32 * e.v, 0.997, 0.9, 0.05, panG(0.05));

  // ---- the camel's bells: one brass bell singing the bass note + a shiver of tiny ghungroo ----
  const bell = (t0: number, f0: number, amp: number, dur: number, g: [number, number]) => {
    const i0 = Math.floor(t0 * SR);
    const n = Math.floor(dur * SR);
    const ratios = [0.5, 1, 1.19, 1.5, 2.0, 2.66];
    const amps = [0.25, 1, 0.45, 0.3, 0.35, 0.18];
    const decs = [1.0, 0.8, 0.6, 0.5, 0.35, 0.25];
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      let s = 0;
      for (let k = 0; k < 6; k++) s += amps[k] * Math.sin(TAU * f0 * ratios[k] * t + k) * Math.exp(-t / (dur * 0.5 * decs[k]));
      put(i0 + i, s * amp, g);
    }
  };
  const jingle = (t0: number, amp: number, count: number, g: [number, number]) => {
    for (let j = 0; j < count; j++) {
      const f = 3200 + (rnd() * 0.5 + 0.5) * 3400;
      bell(t0 + (rnd() * 0.5 + 0.5) * 0.045, f, amp * 0.35, 0.16, g);
    }
  };
  for (const e of tracks.bell as Ev[]) {
    const c = camelGain(e.t);
    const g = panG(c.p);
    bell(e.t, mtof(e.m), 0.05 * e.v * c.g, 1.6, g);
    jingle(e.t, 0.05 * e.v * c.g, 3, g);
  }

  // ---- footfalls: soft pads, and the anklet bells ----
  for (const e of tracks.step as Ev[]) {
    const c = camelGain(e.t);
    const g = panG(c.p);
    const i0 = Math.floor(e.t * SR);
    const lp = lowpass(260);
    for (let i = 0; i < 0.14 * SR; i++) {
      const t = i / SR;
      put(i0 + i, (Math.sin(TAU * 58 * t) * 0.6 + lp(rnd()) * 1.4) * Math.exp(-t / 0.04) * 0.22 * e.v * c.g, g);
    }
    jingle(e.t + 0.02, 0.035 * e.v * c.g, 2, g);
  }

  // ---- the pour: a stream of chai from height, the splash, the bubbles ----
  for (const e of tracks.pour as Ev[]) {
    const g = panG(0.1);
    const big = e.v > 0.9;
    const tS = e.t - 0.3;
    const len = big ? 0.9 : 0.55;
    const i0 = Math.floor(tS * SR);
    const bp1 = bandpass(2400, 0.9);
    const bp2 = bandpass(900, 1.4);
    for (let i = 0; i < len * SR; i++) {
      const t = i / SR;
      const a = Math.min(1, t / 0.08) * Math.min(1, (len - t) / 0.12);
      const land = t > 0.3 ? 1.6 : 0.5; // brighter once it hits the cup
      put(i0 + i, (bp1(rnd()) * land + bp2(rnd()) * 0.6) * a * 0.12 * e.v, g);
    }
    // splash + bubbles at the landing
    const j0 = Math.floor(e.t * SR);
    const lp = lowpass(1800);
    for (let i = 0; i < 0.12 * SR; i++) {
      const t = i / SR;
      put(j0 + i, lp(rnd()) * Math.exp(-t / 0.03) * 0.5 * e.v, g);
    }
    for (let b = 0; b < (big ? 14 : 7); b++) {
      const tb = e.t + (rnd() * 0.5 + 0.5) * (big ? 0.5 : 0.28);
      const f0 = 600 + (rnd() * 0.5 + 0.5) * 900;
      const k0 = Math.floor(tb * SR);
      let ph = 0;
      for (let i = 0; i < 0.05 * SR; i++) {
        const t = i / SR;
        ph += (f0 * (1 + t * 14)) / SR;
        put(k0 + i, Math.sin(TAU * ph) * Math.exp(-t / 0.014) * 0.05 * e.v, g);
      }
    }
  }

  // ---- shutters rolling up ----
  for (const e of tracks.shutter as Ev[]) {
    const g = panG(((e.i ?? 0) % 2 ? 0.5 : -0.4) * 0.9);
    const i0 = Math.floor(e.t * SR);
    const bp = bandpass(950, 1.6);
    for (let i = 0; i < 0.75 * SR; i++) {
      const t = i / SR;
      const rattle = Math.pow(Math.abs(Math.sin(TAU * 26 * t)), 3);
      put(i0 + i, bp(rnd()) * rattle * Math.exp(-t / 0.35) * 0.14, g);
    }
    bell(e.t + 0.62, 420, 0.025, 0.25, g);
  }

  // ---- cups handed down: a glass clink ----
  for (const e of tracks.clink as Ev[]) {
    const g = panG(0.25);
    bell(e.t, 2600, 0.03, 0.3, g);
    bell(e.t + 0.014, 3150, 0.022, 0.25, g);
  }

  // ---- sparrows, pigeons ----
  for (const e of tracks.bird as Ev[]) {
    const g = panG(rnd() * 0.8);
    const k = e.i ?? 0;
    const reps = 2 + k;
    for (let r = 0; r < reps; r++) {
      const i0 = Math.floor((e.t + r * 0.075) * SR);
      let ph = 0;
      for (let i = 0; i < 0.05 * SR; i++) {
        const t = i / SR;
        const f = [5200, 4300, 6100][k] - t * [42000, 30000, 52000][k];
        ph += f / SR;
        put(i0 + i, Math.sin(TAU * ph) * Math.sin((Math.PI * t) / 0.05) * 0.03 * e.v, g);
      }
    }
  }
  for (const e of tracks.coo as Ev[]) {
    const g = panG(rnd() * 0.5);
    const i0 = Math.floor(e.t * SR);
    let ph = 0;
    for (let i = 0; i < 0.6 * SR; i++) {
      const t = i / SR;
      const f = 380 - t * 60;
      ph += f / SR;
      const am = 0.6 + 0.4 * Math.sin(TAU * 24 * t);
      put(i0 + i, Math.sin(TAU * ph) * am * Math.sin((Math.PI * t) / 0.6) * 0.03 * e.v, g);
    }
  }
  {
    // the flock takes off
    const i0 = Math.floor(CUE.scatter * SR);
    const bp = bandpass(1100, 0.8);
    const g = panG(-0.1);
    for (let i = 0; i < 1.6 * SR; i++) {
      const t = i / SR;
      const flap = 0.5 + 0.5 * Math.sin(TAU * (11 + t * 3) * t);
      put(i0 + i, bp(rnd()) * flap * Math.exp(-t / 0.55) * 0.22, g);
    }
  }

  // ---- the street breathing underneath ----
  {
    const lp = lowpass(320);
    let b = 0;
    for (let i = 0; i < N; i++) {
      b = b * 0.995 + rnd() * 0.05;
      const t = i / SR;
      const fade = Math.min(1, t / 3) * Math.min(1, (DUR + TAIL - t) / 2);
      const v = lp(b) * 0.06 * fade;
      L[i] += v;
      R[i] += v * 0.9;
    }
  }

  // ---- master: gentle limiter, normalise ----
  let peak = 0;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const pre = peak > 0 ? 1.25 / peak : 1;
  let peak2 = 0;
  for (let i = 0; i < N; i++) {
    L[i] = Math.tanh(L[i] * pre);
    R[i] = Math.tanh(R[i] * pre);
    peak2 = Math.max(peak2, Math.abs(L[i]), Math.abs(R[i]));
  }
  const post = 0.9 / Math.max(1e-6, peak2);
  for (let i = 0; i < N; i++) {
    L[i] *= post;
    R[i] *= post;
  }
  return { L, R, SR };
}
