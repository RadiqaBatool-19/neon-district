import { describe, it, expect } from 'vitest';
import { AUDIO_SR, AVC_CANDIDATES, ExportSession, FRAME_DURATION_US, KEYFRAME_EVERY, checkMp4Support, durationsMatch, frameRange, type ExportDeps, type ExportTarget, type Support } from '../export';
import { DUR, FPS, FRAMES } from '../score';

// ---- fakes ----------------------------------------------------------------------------------------------

interface Rec {
  video: { timestamp: number; duration: number; keyFrame: boolean }[];
  audio: { timestamp: number; frames: number }[];
  configured: { video?: VideoEncoderConfig; audio?: AudioEncoderConfig };
  closed: { video: number; audio: number; targetAborted: number; targetFinished: number };
  rendered: number[];
}

const SUPPORT: Support = { ok: true, video: { codec: 'avc1.640028', width: 1920, height: 1080, framerate: 30 }, audio: { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2 } };

function fakeDeps(over: Partial<ExportDeps> = {}, hooks: { onRender?: (t: number) => void } = {}): { deps: ExportDeps; rec: Rec } {
  const rec: Rec = { video: [], audio: [], configured: {}, closed: { video: 0, audio: 0, targetAborted: 0, targetFinished: 0 }, rendered: [] };
  const SR = 8000;
  const mix = { L: new Float32Array(Math.round(DUR * SR)), R: new Float32Array(Math.round(DUR * SR)) };
  const enc = (kind: 'video' | 'audio') => {
    let state = 'unconfigured';
    return {
      configure(cfg: VideoEncoderConfig | AudioEncoderConfig) {
        state = 'configured';
        if (kind === 'video') rec.configured.video = cfg as VideoEncoderConfig;
        else rec.configured.audio = cfg as AudioEncoderConfig;
      },
      encode(data: unknown, opts?: { keyFrame?: boolean }) {
        const d = data as { timestamp: number; duration?: number; numberOfFrames?: number };
        if (kind === 'video') rec.video.push({ timestamp: d.timestamp, duration: d.duration!, keyFrame: !!opts?.keyFrame });
        else rec.audio.push({ timestamp: d.timestamp, frames: d.numberOfFrames! });
      },
      flush: async () => undefined,
      close() {
        state = 'closed';
        rec.closed[kind]++;
      },
      get encodeQueueSize() {
        return 0;
      },
      get state() {
        return state;
      },
    };
  };
  const target: ExportTarget = {
    kind: 'memory',
    addVideoChunk: () => undefined,
    addAudioChunk: () => undefined,
    finish: async () => {
      rec.closed.targetFinished++;
      return new Blob([]);
    },
    abort: async () => {
      rec.closed.targetAborted++;
    },
  };
  const deps: ExportDeps = {
    renderFrame: (t) => {
      rec.rendered.push(t);
      hooks.onRender?.(t);
      return {} as CanvasImageSource;
    },
    audio: () => ({ mix, SR }),
    support: async () => SUPPORT,
    makeVideoEncoder: () => enc('video'),
    makeAudioEncoder: () => enc('audio'),
    makeVideoFrame: (_s, init) => ({ ...init, close: () => undefined }),
    makeAudioData: (init) => ({ timestamp: init.timestamp, numberOfFrames: init.numberOfFrames, close: () => undefined }) as unknown as { close(): void },
    makeTarget: async () => target,
    fontsReady: async () => undefined,
    ...over,
  };
  return { deps, rec };
}

// ---- tests ----------------------------------------------------------------------------------------------

describe('export: ranges and checks', () => {
  it('frameRange', () => {
    expect(frameRange()).toEqual({ first: 0, count: 4950 });
    expect(frameRange({ t0: 85, t1: 105 })).toEqual({ first: 2550, count: 600 });
    expect(FRAMES).toBe(4950);
  });

  it('durationsMatch', () => {
    expect(durationsMatch(165, 165.02)).toBe(true);
    expect(durationsMatch(165, 165.05)).toBe(false);
  });

  it('unsupported codec blocks export', async () => {
    const no = { isConfigSupported: async () => ({ supported: false }) };
    const yes = { isConfigSupported: async (c: object) => ({ supported: true, config: c }) };
    const v = await checkMp4Support({ VideoEncoder: no as never, AudioEncoder: yes as never });
    expect(v.ok).toBe(false);
    expect(!v.ok && v.reason).toMatch(/H\.264/);
    const a = await checkMp4Support({ VideoEncoder: yes as never, AudioEncoder: no as never });
    expect(a.ok).toBe(false);
    expect(!a.ok && a.reason).toMatch(/AAC/);
    const none = await checkMp4Support({});
    expect(none.ok).toBe(false);
  });

  it('uses the accepted configs', async () => {
    const VideoEncoder = { isConfigSupported: async (c: VideoEncoderConfig) => ({ supported: c.codec === 'avc1.4d0028', config: c }) };
    const AudioEncoder = { isConfigSupported: async (c: AudioEncoderConfig) => ({ supported: true, config: c }) };
    const sup = await checkMp4Support({ VideoEncoder: VideoEncoder as never, AudioEncoder: AudioEncoder as never });
    expect(sup.ok && sup.video.codec).toBe('avc1.4d0028');
    expect(AVC_CANDIDATES).toContain('avc1.4d0028');
    const { deps, rec } = fakeDeps({ support: async () => sup });
    await new ExportSession(deps).run({ range: { t0: 10, t1: 11 }, signal: new AbortController().signal });
    expect(rec.configured.video!.codec).toBe('avc1.4d0028');
    expect(rec.configured.audio!.codec).toBe('mp4a.40.2');
  });
});

describe('export: the session', () => {
  it('ExportSession encodes every frame once', async () => {
    const { deps, rec } = fakeDeps();
    const out = await new ExportSession(deps).run({ signal: new AbortController().signal });
    expect(out).toBeInstanceOf(Blob);
    expect(rec.video).toHaveLength(4950);
    rec.video.forEach((f, i) => {
      expect(f.timestamp).toBe(Math.round((i * 1e6) / 30));
      expect(f.duration).toBe(33333);
      expect(f.keyFrame).toBe(i % KEYFRAME_EVERY === 0);
    });
    const last = rec.video[rec.video.length - 1];
    expect(last.timestamp + last.duration).toBeGreaterThanOrEqual(164_999_000);
    expect(FRAME_DURATION_US).toBe(33333);
    // each frame rendered once, at i / FPS
    expect(rec.rendered).toHaveLength(4950);
    rec.rendered.forEach((t, i) => expect(t).toBe(i / FPS));
    // the audio covers 165 s, contiguous
    let next = 0;
    let samples = 0;
    for (const a of rec.audio) {
      expect(a.timestamp).toBe(Math.round((samples * 1e6) / AUDIO_SR));
      samples += a.frames;
      next = samples;
    }
    expect(next / AUDIO_SR).toBeCloseTo(165, 6);
    expect(rec.closed).toMatchObject({ targetFinished: 1, targetAborted: 0 });
  }, 60000);

  it('ExportSession cancel then rerun', async () => {
    const ac1 = new AbortController();
    let n = 0;
    const { deps, rec } = fakeDeps({}, { onRender: () => ++n === 100 && ac1.abort() });
    const session = new ExportSession(deps);
    await expect(session.run({ signal: ac1.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(rec.closed.video).toBe(1);
    expect(rec.closed.audio).toBe(1);
    expect(rec.closed.targetAborted).toBe(1);
    expect(rec.closed.targetFinished).toBe(0);
    // a fresh controller, the same session
    rec.video.length = 0;
    const ac2 = new AbortController();
    const out = await session.run({ signal: ac2.signal });
    expect(out).toBeInstanceOf(Blob);
    expect(rec.video).toHaveLength(4950);
    expect(ac2.signal.aborted).toBe(false);
    expect(rec.closed.targetFinished).toBe(1);
  }, 60000);

  it('export waits for fonts', async () => {
    let release!: () => void;
    const fonts = new Promise<void>((r) => (release = r));
    let fontsDone = false;
    const { deps, rec } = fakeDeps({
      fontsReady: () => fonts.then(() => void (fontsDone = true)),
      renderFrame: (t) => {
        expect(fontsDone).toBe(true);
        rec.rendered.push(t);
        return {} as CanvasImageSource;
      },
    });
    const run = new ExportSession(deps).run({ range: { t0: 0, t1: 1 }, signal: new AbortController().signal });
    await new Promise((r) => setTimeout(r, 30));
    expect(rec.rendered).toHaveLength(0);
    release();
    await run;
    expect(rec.rendered).toHaveLength(30);
  });

  it('a range exports just its frames, its audio starting at the range', async () => {
    const { deps, rec } = fakeDeps();
    await new ExportSession(deps).run({ range: { t0: 85, t1: 105 }, signal: new AbortController().signal });
    expect(rec.video).toHaveLength(600);
    expect(rec.rendered[0]).toBe(2550 / FPS);
    expect(rec.video[0].timestamp).toBe(0);
    expect(rec.audio.reduce((s, a) => s + a.frames, 0)).toBe(20 * AUDIO_SR);
  });

  it('an unsupported browser fails the run with the reason, and closes the target', async () => {
    const { deps, rec } = fakeDeps({ support: async () => ({ ok: false, reason: 'needs H.264' }) });
    await expect(new ExportSession(deps).run({ signal: new AbortController().signal })).rejects.toThrow(/H\.264/);
    expect(rec.closed.targetAborted).toBe(1);
  });
});
