import { describe, it, expect, vi } from 'vitest';
import { mixStems, fitStem, AUDIO_CONFIG, type Stems, type Stereo } from '../mix';
import { encodeWav } from '../wav';
import { FilmAudio, type AudioPort } from '../audio';

const SR = 8000;
const N = 1000;
const fill = (n: number, f: (i: number) => number) => Float32Array.from({ length: n }, (_, i) => f(i));
const stems = (): Stems => ({
  SR,
  music: { L: fill(N, (i) => Math.sin(i * 0.1) * 0.7), R: fill(N, (i) => Math.cos(i * 0.1) * 0.7) },
  sfx: { L: fill(N, () => 0.5), R: fill(N, () => -0.5) },
});

describe('mixStems', () => {
  it('mixStems gains: vocals only when music and sfx are 0', () => {
    const v: Stereo = { L: fill(N, (i) => Math.sin(i * 0.03) * 0.6), R: fill(N, (i) => Math.sin(i * 0.05) * 0.6) };
    const out = mixStems(stems(), { music: 0, sfx: 0, vocals: 1 }, v);
    for (let i = 0; i < N; i++) {
      expect(out.L[i]).toBeCloseTo(v.L[i], 4);
      expect(out.R[i]).toBeCloseTo(v.R[i], 4);
    }
  });
  it('limits softly at 0.98 and defaults to no vocals', () => {
    expect(AUDIO_CONFIG).toEqual({ music: 1, sfx: 0.9, vocals: 1 });
    const loud = mixStems(stems(), { music: 3, sfx: 3, vocals: 1 }, null);
    let m = 0;
    for (let i = 0; i < N; i++) m = Math.max(m, Math.abs(loud.L[i]), Math.abs(loud.R[i]));
    expect(m).toBeLessThanOrEqual(0.98);
    expect(m).toBeGreaterThan(0.9);
    const quiet = mixStems(stems(), { music: 0.2, sfx: 0, vocals: 1 });
    expect(quiet.L[5]).toBeCloseTo(0.2 * stems().music.L[5], 6);
  });
});

describe('fitStem', () => {
  it('resamples mono 44.1 kHz to stereo 48 kHz at film length', () => {
    const mono = fill(167 * 44100, (i) => Math.sin((i * 2 * Math.PI * 440) / 44100) * 0.5);
    const { stem, lengthErrorS } = fitStem([mono], 44100, 48000, 165);
    expect(stem.L.length).toBe(165 * 48000);
    expect(stem.R.length).toBe(165 * 48000);
    expect(lengthErrorS).toBeCloseTo(2, 6);
    let same = true;
    for (let i = 0; i < stem.L.length; i++) if (stem.L[i] !== stem.R[i]) same = false;
    expect(same).toBe(true);
    // a 440 Hz sine survives the resample: compare with the ideal at 48 kHz
    const i = 100 * 48000 + 17;
    expect(stem.L[i]).toBeCloseTo(Math.sin((i * 2 * Math.PI * 440) / 48000) * 0.5, 3);
  }, 30000);
  it('pads short audio with zeros', () => {
    const mono = fill(160 * 44100, () => 0.25);
    const { stem, lengthErrorS } = fitStem([mono], 44100, 48000, 165);
    expect(stem.L.length).toBe(165 * 48000);
    expect(lengthErrorS).toBeCloseTo(-5, 6);
    expect(stem.L[80 * 48000]).toBeCloseTo(0.25, 4);
    expect(stem.L[162 * 48000]).toBe(0);
    expect(stem.L[165 * 48000 - 1]).toBe(0);
  }, 30000);
  it('fitStem anti-aliases a 20 kHz sine going to 22.05 kHz', () => {
    const src = fill(48000, (i) => Math.sin((i * 2 * Math.PI * 20000) / 48000));
    const { stem } = fitStem([src, src], 48000, 22050, 1);
    let s = 0;
    let n = 0;
    for (let i = 2205; i < 22050 - 2205; i++) {
      s += stem.L[i] * stem.L[i];
      n++;
    }
    expect(Math.sqrt(s / n)).toBeLessThan(0.01);
  });
});

describe('encodeWav', () => {
  it('writes a 16-bit PCM stereo RIFF/WAVE header', () => {
    const st: Stereo = { L: fill(N, () => 0.5), R: fill(N, () => -0.5) };
    const buf = encodeWav(st, SR);
    const dv = new DataView(buf);
    const str = (o: number) => String.fromCharCode(...new Uint8Array(buf, o, 4));
    expect(str(0)).toBe('RIFF');
    expect(str(8)).toBe('WAVE');
    expect(dv.getUint32(24, true)).toBe(SR);
    expect(dv.getUint32(40, true)).toBe(N * 4);
    expect(buf.byteLength).toBe(44 + N * 4);
    expect(dv.getInt16(44, true)).toBe(Math.round(0.5 * 32767));
    expect(dv.getInt16(46, true)).toBe(Math.round(-0.5 * 32767));
  });
});

describe('FilmAudio clock', () => {
  const fakePort = (): AudioPort & { starts: number[]; gains: number[]; stops: () => number } => {
    const p = {
      starts: [] as number[],
      gains: [] as number[],
      load: vi.fn(),
      start: (offset: number) => void p.starts.push(offset),
      stop: vi.fn(),
      stops: () => p.stop.mock.calls.length,
      setGain: (g: number) => void p.gains.push(g),
      resume: vi.fn(),
      close: vi.fn(),
    };
    return p;
  };
  it('is an offset clock: seek, play, pause, mute, suspend, end', () => {
    let clock = 100;
    const port = fakePort();
    const a = new FilmAudio(stems(), () => clock, () => port);
    a.seek(60);
    expect(a.time()).toBe(60);
    a.play();
    expect(a.playing).toBe(true);
    expect(port.starts).toEqual([60]);
    clock = 103;
    expect(a.time()).toBe(63);
    a.pause();
    expect(a.playing).toBe(false);
    clock = 110;
    expect(a.time()).toBe(63);
    a.play();
    clock = 112;
    expect(a.time()).toBe(65);
    a.setMuted(true);
    expect(port.gains[port.gains.length - 1]).toBe(0);
    expect(a.time()).toBe(65);
    // suspended context: the clock stops, so film time stops, while still "playing"
    a.setMuted(false);
    expect(a.playing).toBe(true);
    expect(a.time()).toBe(65);
    expect(a.time()).toBe(65);
    expect(a.playing).toBe(true);
    // seek while playing restarts the source with a new origin
    a.seek(10);
    expect(port.starts[port.starts.length - 1]).toBe(10);
    clock = 113;
    expect(a.time()).toBe(11);
    a.play(164);
    clock += 5;
    expect(a.time()).toBe(165);
    expect(a.playing).toBe(false);
    clock += 5;
    expect(a.time()).toBe(165);
    a.dispose();
    expect(port.close).toHaveBeenCalled();
    // a disposed player never starts again (no wall-time clock behind a closed context)
    const nStarts = port.starts.length;
    a.play(20);
    expect(a.playing).toBe(false);
    expect(port.starts.length).toBe(nStarts);
  });
  it('seek or play at DUR while playing stops the source', () => {
    let clock = 0;
    const port = fakePort();
    const a = new FilmAudio(stems(), () => clock, () => port);
    a.play(30);
    const stops0 = port.stops();
    a.seek(165);
    expect(port.stops()).toBeGreaterThan(stops0);
    expect(port.starts).toEqual([30]);
    expect(a.playing).toBe(false);
    expect(a.time()).toBe(165);
    a.play(40);
    clock = 1;
    const stops1 = port.stops();
    a.play(165);
    expect(port.stops()).toBeGreaterThan(stops1);
    expect(port.starts).toEqual([30, 40]);
    expect(a.playing).toBe(false);
    expect(a.time()).toBe(165);
  });
  it('works without an audio device and mixes vocals in', () => {
    let clock = 0;
    const a = new FilmAudio(stems(), () => clock, () => null);
    a.play(5);
    clock = 1.5;
    expect(a.time()).toBe(6.5);
    const v: Stereo = { L: fill(N, () => 0.1), R: fill(N, () => 0.1) };
    const before = a.mixed().L[3];
    a.setVocals(v);
    expect(a.mixed().L[3]).toBeCloseTo(before + 0.1, 5);
    expect(a.time()).toBe(6.5);
  });
});
