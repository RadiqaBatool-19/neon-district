// AUDIO: renders the stems off the main thread and plays the mix through Web Audio.
// FilmAudio.time() is THE film clock (spec 7.1): an offset clock over the context's clock, never
// the raw AudioContext.currentTime. All Web Audio calls sit behind AudioPort so the clock is testable.
import { DUR } from './score';
import { AUDIO_CONFIG, mixStems, type Stems, type Stereo } from './mix';

/** Render both stems in a Worker (falls back to the main thread). */
export async function renderStems(): Promise<Stems> {
  const SR = 44100;
  try {
    const w = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' });
    return await new Promise<Stems>((resolve, reject) => {
      w.onmessage = (e: MessageEvent<Stems>) => {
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

/** The small seam between the clock logic and Web Audio. */
export interface AudioPort {
  /** Replace the buffer that start() plays. */
  load(mix: Stereo, SR: number): void;
  /** Start playing the buffer now, from `offset` seconds into it (stops any previous source). */
  start(offset: number): void;
  stop(): void;
  setGain(g: number): void;
  resume(): void;
  close(): void;
}

class WebAudioPort implements AudioPort {
  private buf: AudioBuffer | null = null;
  private src: AudioBufferSourceNode | null = null;
  private out: GainNode;
  constructor(readonly ctx: AudioContext) {
    this.out = ctx.createGain();
    this.out.connect(ctx.destination);
  }
  load(mix: Stereo, SR: number) {
    const b = this.ctx.createBuffer(2, mix.L.length, SR);
    b.copyToChannel(mix.L, 0);
    b.copyToChannel(mix.R, 1);
    this.buf = b;
  }
  start(offset: number) {
    this.stop();
    if (!this.buf || offset >= this.buf.duration) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.buf;
    s.connect(this.out);
    s.start(0, offset);
    this.src = s;
  }
  stop() {
    if (!this.src) return;
    try {
      this.src.stop();
    } catch {
      /* already stopped */
    }
    this.src.disconnect();
    this.src = null;
  }
  setGain(g: number) {
    this.out.gain.setTargetAtTime(g, this.ctx.currentTime, 0.03);
  }
  resume() {
    void this.ctx.resume();
  }
  close() {
    this.stop();
    void this.ctx.close();
  }
}

/** Default port: a real AudioContext, or null where there is none (then the clock runs on wall time). */
function webAudioPort(): WebAudioPort | null {
  try {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const AC = w.AudioContext ?? w.webkitAudioContext;
    return AC ? new WebAudioPort(new AC({ latencyHint: 'playback' })) : null;
  } catch {
    return null;
  }
}

const clamp = (t: number) => Math.max(0, Math.min(DUR, t));

export class FilmAudio {
  private port: AudioPort | null = null;
  private ready = false;
  private clock: () => number;
  private vocals: Stereo | null = null;
  private mix: Stereo | null = null;
  private startFilm = 0;
  private startCtx = 0;
  private pausedAt = 0;
  private _playing = false;
  private _muted = false;
  private disposed = false;

  /** `clock` defaults to the AudioContext's currentTime (wall time if there is no audio device).
   * `makePort` is the Web Audio seam; it is called once, on the first play (a user gesture). */
  constructor(
    private stems: Stems,
    clock?: () => number,
    private makePort: () => AudioPort | null = webAudioPort,
  ) {
    this.clock =
      clock ??
      (() => (this.port instanceof WebAudioPort ? this.port.ctx.currentTime : performance.now() / 1000));
  }

  get playing() {
    return this._playing;
  }
  get muted() {
    return this._muted;
  }

  private ensure() {
    if (this.ready) return;
    this.ready = true;
    this.port = this.makePort();
    if (this.port) {
      this.port.load(this.mixed(), this.stems.SR);
      this.port.setGain(this._muted ? 0 : 1);
    }
  }

  /** The mix the player plays (and the export writes): music + sfx + vocals at AUDIO_CONFIG. */
  mixed(): Stereo {
    if (!this.mix) this.mix = mixStems(this.stems, AUDIO_CONFIG, this.vocals);
    return this.mix;
  }

  /** Film time in seconds, 0..DUR. */
  time(): number {
    if (!this._playing) return this.pausedAt;
    const t = this.startFilm + (this.clock() - this.startCtx);
    if (t >= DUR) {
      this._playing = false;
      this.pausedAt = DUR;
      this.port?.stop();
      return DUR;
    }
    return clamp(t);
  }

  /** Start (or restart) playback from film time `from`. A no-op once disposed. */
  play(from = this.pausedAt) {
    if (this.disposed) return;
    this.ensure();
    const f = clamp(from);
    this.startFilm = f;
    this.startCtx = this.clock();
    this.pausedAt = f;
    this._playing = f < DUR;
    if (this.port) {
      this.port.resume();
      // always silence the old source first: at DUR there is nothing new to start
      this.port.stop();
      if (this._playing) this.port.start(f);
    }
  }

  pause() {
    this.pausedAt = this.time();
    this._playing = false;
    this.port?.stop();
  }

  seek(t: number) {
    if (this._playing) this.play(t);
    else this.pausedAt = clamp(t);
  }

  /** Gain only: never touches the clock. */
  setMuted(m: boolean) {
    this._muted = m;
    this.port?.setGain(m ? 0 : 1);
  }

  /** Load (or clear) the optional vocal stem; playback carries on from the same film time. */
  setVocals(v: Stereo | null) {
    this.vocals = v;
    this.mix = null;
    if (!this.port) return;
    this.port.load(this.mixed(), this.stems.SR);
    if (this._playing) this.play(this.time());
  }

  dispose() {
    this.disposed = true;
    this._playing = false;
    this.port?.close();
    this.port = null;
  }
}
