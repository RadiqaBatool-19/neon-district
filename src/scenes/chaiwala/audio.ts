// AUDIO: the rendered score, played through Web Audio with a little room around it. Its clock is the film's clock.
import type { SynthOut } from './synth';

export const LOOP = 31; // the film loops a second after the last bar (the end card holds)

/** Render the score in a Worker (falls back to the main thread). */
export async function renderScore(): Promise<SynthOut> {
  const SR = 44100;
  try {
    const w = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' });
    return await new Promise<SynthOut>((resolve, reject) => {
      w.onmessage = (e: MessageEvent<SynthOut>) => {
        w.terminate();
        resolve(e.data);
      };
      w.onerror = (e) => {
        w.terminate();
        reject(e);
      };
      w.postMessage({ SR });
    });
  } catch {
    const { synth } = await import('./synth');
    return synth(SR);
  }
}

/** A plain exponential-decay noise impulse: a small stone street, a bit of slap from the houses. */
function impulse(ctx: BaseAudioContext, seconds: number, decay: number) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let s = 1234 + c * 777;
    for (let i = 0; i < n; i++) {
      s = (s * 16807) % 2147483647;
      const r = (s / 2147483647) * 2 - 1;
      const t = i / ctx.sampleRate;
      const slap = Math.abs(t - 0.045) < 0.004 ? 0.6 : 0;
      d[i] = (r * Math.exp(-t / decay) + slap * r) * (t < 0.01 ? t / 0.01 : 1);
    }
  }
  return b;
}

export class FilmAudio {
  private ctx: AudioContext | null = null;
  private buf: AudioBuffer | null = null;
  private src: AudioBufferSourceNode | null = null;
  private out: GainNode | null = null;
  private dry: GainNode | null = null;
  private verb: ConvolverNode | null = null;
  private startAt = 0; // ctx time at which film time 0 played
  private pausedAt = 0;
  private wallStart = 0; // fallback clock when there is no audio
  private _playing = false;
  private _muted = false;

  constructor(private data: SynthOut) {}

  get playing() {
    return this._playing;
  }
  get muted() {
    return this._muted;
  }

  /** Must be called from a user gesture the first time. */
  private ensure() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC({ latencyHint: 'playback' });
      const buf = ctx.createBuffer(2, this.data.L.length, this.data.SR);
      buf.copyToChannel(this.data.L, 0);
      buf.copyToChannel(this.data.R, 1);
      const out = ctx.createGain();
      out.gain.value = this._muted ? 0 : 1;
      const dry = ctx.createGain();
      dry.gain.value = 0.9;
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      const verb = ctx.createConvolver();
      verb.buffer = impulse(ctx, 1.8, 0.42);
      dry.connect(out);
      verb.connect(wet).connect(out);
      out.connect(ctx.destination);
      this.ctx = ctx;
      this.buf = buf;
      this.out = out;
      this.dry = dry;
      this.verb = verb;
    } catch {
      this.ctx = null;
    }
  }

  /** Film time now. */
  time(): number {
    if (!this._playing) return this.pausedAt;
    const t = this.ctx ? this.ctx.currentTime - this.startAt : (performance.now() - this.wallStart) / 1000;
    if (t >= LOOP) {
      this.play(0);
      return 0;
    }
    return t;
  }

  play(from = this.pausedAt) {
    this.ensure();
    this.stopSource();
    this._playing = true;
    this.pausedAt = from;
    if (this.ctx && this.buf && this.dry && this.verb) {
      void this.ctx.resume();
      const s = this.ctx.createBufferSource();
      s.buffer = this.buf;
      s.connect(this.dry);
      s.connect(this.verb);
      const when = this.ctx.currentTime + 0.03;
      if (from < this.buf.duration) s.start(when, from);
      this.startAt = when - from;
      this.src = s;
    } else {
      this.wallStart = performance.now() - from * 1000;
    }
  }

  pause() {
    this.pausedAt = this.time();
    this._playing = false;
    this.stopSource();
  }

  seek(t: number) {
    const v = Math.max(0, Math.min(LOOP - 0.05, t));
    if (this._playing) this.play(v);
    else this.pausedAt = v;
  }

  setMuted(m: boolean) {
    this._muted = m;
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.03);
  }

  private stopSource() {
    if (this.src) {
      try {
        this.src.stop();
      } catch {
        /* already stopped */
      }
      this.src.disconnect();
      this.src = null;
    }
  }

  dispose() {
    this.stopSource();
    void this.ctx?.close();
    this.ctx = null;
  }
}

/**
 * The mix as the player sounds, rendered offline for the video export: the score through the same room
 * (dry 0.9 + the stone-street reverb at 0.22), `seconds` long.
 */
export async function renderMix(data: SynthOut, seconds: number): Promise<SynthOut> {
  const n = Math.ceil(seconds * data.SR);
  const ctx = new OfflineAudioContext(2, n, data.SR);
  const buf = ctx.createBuffer(2, data.L.length, data.SR);
  buf.copyToChannel(data.L, 0);
  buf.copyToChannel(data.R, 1);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const dry = ctx.createGain();
  dry.gain.value = 0.9;
  const wet = ctx.createGain();
  wet.gain.value = 0.22;
  const verb = ctx.createConvolver();
  verb.buffer = impulse(ctx, 1.8, 0.42);
  src.connect(dry).connect(ctx.destination);
  src.connect(verb).connect(wet).connect(ctx.destination);
  src.start(0);
  const out = await ctx.startRendering();
  return { L: out.getChannelData(0).slice(), R: out.getChannelData(1).slice(), SR: data.SR };
}
