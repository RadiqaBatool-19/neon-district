/// <reference types="dom-webcodecs" />
// VIDEO EXPORT (shared by the films): an offline, frame-by-frame MP4 — H.264 1920×1080 plus AAC 48 kHz stereo —
// and, as a separate option, a real-time WebM recording. Each film passes its own frame rate and frame count.
//
// - The MP4 path only runs when the browser accepts both codecs (checkMp4Support); it uses the exact configs the
//   browser accepted. It never silently falls back to another format.
// - Frame i is rendered at t = first/fps + i/fps by the caller's renderFrame (picture + any 2D overlay), stamped
//   timestamp = round(i·1e6/fps) and duration = round(1e6/fps) — the last frame too, so the track ends on time.
// - The audio is the caller's final mix, resampled to 48 kHz and fed in 1024-sample chunks stamped from the
//   sample index: video and audio come from the same t.
// - It waits for fonts before frame 0, throttles on the encoder queue, checks the two durations match after
//   flushing, and on cancel or error closes the encoders and the target, so the same session can run again.
import { ArrayBufferTarget, FileSystemWritableFileStreamTarget, Muxer } from 'mp4-muxer';

export type Stereo = { L: Float32Array; R: Float32Array };
/** A film's timing: its frame rate and how many frames make the whole film. */
export interface Film {
  fps: number;
  frames: number;
}

export const WIDTH = 1920;
export const HEIGHT = 1080;
export const AUDIO_SR = 48000;
export const AUDIO_CHUNK = 1024;
export const KEYFRAME_EVERY = 60;
export const MAX_QUEUE = 4;
/** H.264 High, Main and Baseline, all level 4.0 (1920×1080 @ 30). */
export const AVC_CANDIDATES = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'] as const;
const VIDEO_BITRATE = 8_000_000;
const AUDIO_BITRATE = 128_000;

export const frameDurationUs = (fps: number) => Math.round(1_000_000 / fps);

// ============================================================================================ ranges and checks

/** The frames to export: the whole film, or the frames whose time lies in [t0, t1). */
export function frameRange(film: Film, range?: { t0: number; t1: number }): { first: number; count: number } {
  if (!range) return { first: 0, count: film.frames };
  const first = Math.max(0, Math.min(film.frames - 1, Math.round(range.t0 * film.fps)));
  const end = Math.max(first + 1, Math.min(film.frames, Math.round(range.t1 * film.fps)));
  return { first, count: end - first };
}

/** Do the video and audio track lengths agree to within one frame? */
export function durationsMatch(videoS: number, audioS: number, fps: number): boolean {
  return Math.abs(videoS - audioS) <= 1 / fps + 1e-9;
}

export type Support = { ok: true; video: VideoEncoderConfig; audio: AudioEncoderConfig } | { ok: false; reason: string };
export interface CodecApi {
  VideoEncoder?: { isConfigSupported(c: VideoEncoderConfig): Promise<VideoEncoderSupport> };
  AudioEncoder?: { isConfigSupported(c: AudioEncoderConfig): Promise<AudioEncoderSupport> };
}

/**
 * Can this browser export the MP4? Tries each AVC candidate at 1920×1080 / fps / 8 Mbps, then AAC-LC at 48 kHz
 * stereo / 128 kbps, and returns the exact configs it accepted (or why not).
 */
export async function checkMp4Support(fps: number, api: CodecApi = globalThis as unknown as CodecApi, size: { width: number; height: number } = { width: WIDTH, height: HEIGHT }): Promise<Support> {
  const NEEDS = 'MP4 export needs a recent Chrome or Edge on desktop';
  if (!api.VideoEncoder || !api.AudioEncoder) return { ok: false, reason: `This browser has no WebCodecs encoder. ${NEEDS}.` };
  let video: VideoEncoderConfig | null = null;
  for (const codec of AVC_CANDIDATES) {
    const cfg: VideoEncoderConfig = { codec, width: size.width, height: size.height, framerate: fps, bitrate: VIDEO_BITRATE, avc: { format: 'avc' } };
    try {
      const r = await api.VideoEncoder.isConfigSupported(cfg);
      if (r.supported === true) {
        video = (r.config as VideoEncoderConfig) ?? cfg;
        break;
      }
    } catch {
      /* try the next profile */
    }
  }
  if (!video) return { ok: false, reason: `This browser can't encode H.264 video at ${size.width}×${size.height}. ${NEEDS}.` };
  const acfg: AudioEncoderConfig = { codec: 'mp4a.40.2', sampleRate: AUDIO_SR, numberOfChannels: 2, bitrate: AUDIO_BITRATE };
  let audio: AudioEncoderConfig | null = null;
  try {
    const r = await api.AudioEncoder.isConfigSupported(acfg);
    if (r.supported === true) audio = (r.config as AudioEncoderConfig) ?? acfg;
  } catch {
    audio = null;
  }
  if (!audio) return { ok: false, reason: `This browser can't encode AAC audio (48 kHz stereo). ${NEEDS}.` };
  return { ok: true, video, audio };
}

// ============================================================================================ the session

/** The parts of VideoEncoder / AudioEncoder the session uses. */
export interface EncoderLike {
  configure(cfg: VideoEncoderConfig | AudioEncoderConfig): void;
  encode(data: unknown, opts?: { keyFrame?: boolean }): void;
  flush(): Promise<void>;
  close(): void;
  readonly encodeQueueSize: number;
  readonly state?: string;
}
export interface EncoderInit<C> {
  output: (chunk: C, meta?: unknown) => void;
  error: (e: unknown) => void;
}
/** Where the muxed file goes. */
export interface ExportTarget {
  kind: 'file' | 'memory';
  addVideoChunk(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata): void;
  addAudioChunk(chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata): void;
  /** Finalise the file: the in-memory Blob, or 'saved' when it was streamed to disk. */
  finish(): Promise<Blob | 'saved'>;
  /** Give up: release the file handle (a cancelled or failed export). */
  abort(): Promise<void>;
}
export interface ExportDeps {
  /** The composited 1920×1080 frame (picture + overlay) at film time t. */
  renderFrame(t: number): CanvasImageSource;
  /** The final stereo mix and its sample rate. */
  audio(): { mix: Stereo; SR: number };
  support(): Promise<Support>;
  makeVideoEncoder(init: EncoderInit<EncodedVideoChunk>): EncoderLike;
  makeAudioEncoder(init: EncoderInit<EncodedAudioChunk>): EncoderLike;
  makeVideoFrame(source: CanvasImageSource, init: { timestamp: number; duration: number }): { close(): void };
  makeAudioData(init: { timestamp: number; numberOfFrames: number; data: Float32Array }): { close(): void };
  makeTarget(): Promise<ExportTarget>;
  fontsReady(): Promise<unknown>;
}

export interface RunOpts {
  range?: { t0: number; t1: number };
  onProgress?: (k: number, etaS: number) => void;
  signal: AbortSignal;
}

const abortError = () => new DOMException('The export was cancelled.', 'AbortError');
const nextTick = () => new Promise<void>((r) => setTimeout(r, 0));

/** Linear resampling of `src` (at srcSR) from second `from`, `n` samples at dstSR. */
export function resampleRange(src: Float32Array, srcSR: number, dstSR: number, from: number, n: number): Float32Array {
  const out = new Float32Array(n);
  const r = srcSR / dstSR;
  const s0 = from * srcSR;
  for (let i = 0; i < n; i++) {
    const x = s0 + i * r;
    const j = Math.floor(x);
    const f = x - j;
    const a = j >= 0 && j < src.length ? src[j] : 0;
    const b = j + 1 >= 0 && j + 1 < src.length ? src[j + 1] : 0;
    out[i] = a + (b - a) * f;
  }
  return out;
}

export class ExportSession {
  private running = false;
  constructor(
    private deps: ExportDeps,
    private film: Film,
  ) {}

  /** Render, encode and mux the film (or a range of it). Rejects with an AbortError when the signal fires. */
  async run(opts: RunOpts): Promise<Blob | 'saved'> {
    if (this.running) throw new Error('An export is already running.');
    this.running = true;
    const { deps } = this;
    const { fps } = this.film;
    const frameUs = frameDurationUs(fps);
    const { signal } = opts;
    const check = () => {
      if (signal.aborted) throw abortError();
    };
    let venc: EncoderLike | null = null;
    let aenc: EncoderLike | null = null;
    let target: ExportTarget | null = null;
    let failure: unknown = null;
    let finished = false;
    try {
      check();
      // the file first (a save picker needs the click's user activation), then the codecs
      target = await deps.makeTarget();
      check();
      const sup = await deps.support();
      if (!sup.ok) throw new Error(sup.reason);
      const { first, count } = frameRange(this.film, opts.range);
      const t0 = first / fps;
      const seconds = count / fps;

      const tgt = target;
      venc = deps.makeVideoEncoder({ output: (c, m) => tgt.addVideoChunk(c, m as EncodedVideoChunkMetadata), error: (e) => (failure = e) });
      venc.configure(sup.video);
      aenc = deps.makeAudioEncoder({ output: (c, m) => tgt.addAudioChunk(c, m as EncodedAudioChunkMetadata), error: (e) => (failure = e) });
      aenc.configure(sup.audio);

      // the fonts, before any frame is drawn
      await deps.fontsReady();
      check();

      // audio: the range of the final mix at 48 kHz, in 1024-sample chunks stamped from the sample index
      const { mix, SR } = deps.audio();
      const nAudio = Math.round(seconds * AUDIO_SR);
      const L = resampleRange(mix.L, SR, AUDIO_SR, t0, nAudio);
      const R = resampleRange(mix.R, SR, AUDIO_SR, t0, nAudio);
      let audioSamples = 0;
      for (let s = 0; s < nAudio; s += AUDIO_CHUNK) {
        const n = Math.min(AUDIO_CHUNK, nAudio - s);
        const planar = new Float32Array(n * 2);
        planar.set(L.subarray(s, s + n), 0);
        planar.set(R.subarray(s, s + n), n);
        const data = deps.makeAudioData({ timestamp: Math.round((s * 1e6) / AUDIO_SR), numberOfFrames: n, data: planar });
        aenc.encode(data);
        data.close();
        audioSamples += n;
        if (s % (AUDIO_CHUNK * 64) === 0) {
          check();
          await nextTick();
        }
      }

      // video: frame by frame, throttled on the encoder queue
      const started = performance.now();
      for (let k = 0; k < count; k++) {
        check();
        if (failure) throw failure;
        while (venc.encodeQueueSize > MAX_QUEUE) {
          await nextTick();
          check();
        }
        const src = deps.renderFrame((first + k) / fps);
        const frame = deps.makeVideoFrame(src, { timestamp: Math.round((k * 1e6) / fps), duration: frameUs });
        venc.encode(frame, { keyFrame: k % KEYFRAME_EVERY === 0 });
        frame.close();
        if (opts.onProgress && (k % 5 === 0 || k === count - 1)) {
          const el = (performance.now() - started) / 1000;
          opts.onProgress((k + 1) / count, ((count - k - 1) * el) / (k + 1));
        }
        if (k % 10 === 0) await nextTick();
      }
      check();
      await venc.flush();
      await aenc.flush();
      if (failure) throw failure;
      check();
      const videoS = (Math.round(((count - 1) * 1e6) / fps) + frameUs) / 1e6;
      const audioS = audioSamples / AUDIO_SR;
      if (!durationsMatch(videoS, audioS, fps)) throw new Error(`The video (${videoS.toFixed(3)} s) and audio (${audioS.toFixed(3)} s) lengths differ by more than a frame.`);
      const out = await target.finish();
      finished = true;
      return out;
    } catch (e) {
      if (target && !finished) await target.abort().catch(() => undefined);
      throw e;
    } finally {
      for (const enc of [venc, aenc]) {
        try {
          if (enc && enc.state !== 'closed') enc.close();
        } catch {
          /* already closed */
        }
      }
      this.running = false;
    }
  }
}

// ============================================================================================ browser defaults

interface SavePicker {
  showSaveFilePicker?: (o: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<{ createWritable(): Promise<FileSystemWritableFileStream> }>;
}

/** Can the export stream straight to a file on disk (no big buffer in memory)? */
export const canStreamToDisk = () => typeof window !== 'undefined' && typeof (window as unknown as SavePicker).showSaveFilePicker === 'function';

/**
 * The default target: streams to a file the user picks when the browser allows it (`showSaveFilePicker`),
 * otherwise buffers in memory. `memory: true` forces the buffer.
 */
export async function defaultTarget(opts: { fps: number; name: string; memory?: boolean; width?: number; height?: number }): Promise<ExportTarget> {
  const video = { codec: 'avc' as const, width: opts.width ?? WIDTH, height: opts.height ?? HEIGHT, frameRate: opts.fps };
  const audio = { codec: 'aac' as const, numberOfChannels: 2, sampleRate: AUDIO_SR };
  if (!opts.memory && canStreamToDisk()) {
    const handle = await (window as unknown as Required<SavePicker>).showSaveFilePicker({
      suggestedName: opts.name,
      types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }],
    });
    const stream = await handle.createWritable();
    const muxer = new Muxer({ target: new FileSystemWritableFileStreamTarget(stream), video, audio, fastStart: false });
    return {
      kind: 'file',
      addVideoChunk: (c, m) => muxer.addVideoChunk(c, m),
      addAudioChunk: (c, m) => muxer.addAudioChunk(c, m),
      finish: async () => {
        muxer.finalize();
        await stream.close();
        return 'saved';
      },
      abort: async () => {
        await stream.abort().catch(() => undefined);
      },
    };
  }
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, video, audio, fastStart: 'in-memory' });
  return {
    kind: 'memory',
    addVideoChunk: (c, m) => muxer.addVideoChunk(c, m),
    addAudioChunk: (c, m) => muxer.addAudioChunk(c, m),
    finish: async () => {
      muxer.finalize();
      return new Blob([target.buffer], { type: 'video/mp4' });
    },
    abort: async () => undefined,
  };
}

/** The real WebCodecs pieces for ExportDeps. */
export const browserCodecs = {
  makeVideoEncoder: (init: EncoderInit<EncodedVideoChunk>): EncoderLike => new VideoEncoder(init as VideoEncoderInit) as unknown as EncoderLike,
  makeAudioEncoder: (init: EncoderInit<EncodedAudioChunk>): EncoderLike => new AudioEncoder(init as AudioEncoderInit) as unknown as EncoderLike,
  makeVideoFrame: (source: CanvasImageSource, init: { timestamp: number; duration: number }) => new VideoFrame(source as CanvasImageSource & VideoFrame, init),
  makeAudioData: (init: { timestamp: number; numberOfFrames: number; data: Float32Array }) =>
    new AudioData({ format: 'f32-planar', sampleRate: AUDIO_SR, numberOfChannels: 2, numberOfFrames: init.numberOfFrames, timestamp: init.timestamp, data: init.data }),
};

/** Save a Blob as a download. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ============================================================================================ WebM (real time)

const WEBM_TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
/** Is the real-time WebM recording available here? */
export const canRecordWebm = () => typeof MediaRecorder !== 'undefined' && WEBM_TYPES.some((m) => MediaRecorder.isTypeSupported(m));

/**
 * Record the film in real time with MediaRecorder: `draw(t)` paints the composited frame into `canvas` on every
 * animation frame, on the clock of a private AudioContext playing the same mix into the recording. A slow machine
 * may drop frames — that is why the MP4 export is the main path.
 */
export async function exportWebmRealtime(o: { canvas: HTMLCanvasElement; draw: (t: number) => void; mix: Stereo; SR: number; duration: number; fps: number; signal: AbortSignal; onProgress?: (k: number) => void }): Promise<Blob> {
  const mime = WEBM_TYPES.find((m) => MediaRecorder.isTypeSupported(m))!;
  const ctx = new AudioContext({ sampleRate: o.SR });
  const buf = ctx.createBuffer(2, o.mix.L.length, o.SR);
  buf.copyToChannel(o.mix.L, 0);
  buf.copyToChannel(o.mix.R, 1);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const dest = ctx.createMediaStreamDestination();
  src.connect(dest);
  const video = o.canvas.captureStream(o.fps);
  const stream = new MediaStream([...video.getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const done = new Promise<Blob>((resolve, reject) => {
    rec.onstop = () => (o.signal.aborted ? reject(abortError()) : resolve(new Blob(parts, { type: 'video/webm' })));
    rec.onerror = (e) => reject((e as unknown as { error?: unknown }).error ?? new Error('Recording failed.'));
  });
  let raf = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    try {
      src.stop();
    } catch {
      /* not started */
    }
    if (rec.state !== 'inactive') rec.stop();
    for (const tr of stream.getTracks()) tr.stop();
    void ctx.close();
  };
  o.signal.addEventListener('abort', stop, { once: true });
  await ctx.resume();
  o.draw(0);
  rec.start(1000);
  const start = ctx.currentTime + 0.15;
  src.start(start);
  const loop = () => {
    const t = ctx.currentTime - start;
    if (t >= o.duration) {
      o.draw(o.duration - 1e-3);
      stop();
      return;
    }
    o.draw(Math.max(0, t));
    o.onProgress?.(Math.max(0, t) / o.duration);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  try {
    return await done;
  } finally {
    o.signal.removeEventListener('abort', stop);
  }
}
