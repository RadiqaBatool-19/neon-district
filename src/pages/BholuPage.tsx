import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Film, Maximize2, Mic, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { SiteNav } from '../components/shared/SiteNav';
import { FailureScreen } from '../components/shared/ErrorBoundary';
import { isTypingTarget, isWebGL2Available } from '../utils/webgl';
import '../styles/bholu.css';

type EngineMod = typeof import('../scenes/bholu/engine');
type ShowcaseMod = typeof import('../scenes/bholu/showcase');
type OverlayMod = typeof import('../scenes/bholu/overlay');
type AudioMod = typeof import('../scenes/bholu/audio');
type ScoreMod = typeof import('../scenes/bholu/score');
type ExportMod = typeof import('../scenes/bholu/export');
type Engine = Awaited<ReturnType<EngineMod['createEngine']>>;
type FilmAudio = InstanceType<AudioMod['FilmAudio']>;
type Stems = Awaited<ReturnType<AudioMod['renderStems']>>;

const params = () => new URLSearchParams(window.location.search);
const TITLE = 'Bholu’s Big Stinky Yawn';
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/**
 * "Bholu's Big Stinky Yawn" at `/bholu`: the 2:45 kids' film, rendered live with its synthesised soundtrack,
 * karaoke captions and speech bubbles. `?t=<seconds>` starts at that time. In development, `/bholu?showcase` is
 * the character showcase (spec §10.1).
 */
export default function BholuPage() {
  const [showcase] = useState(() => import.meta.env.DEV && params().has('showcase'));
  const [webgl] = useState(isWebGL2Available);
  useEffect(() => {
    document.title = `${TITLE} · NEON DISTRICT`;
  }, []);
  if (!webgl) {
    return <FailureScreen variant="dark" title="WebGL 2 is not available" message="The film renders live in the browser and needs WebGL 2. Try a recent Chrome, Edge, Firefox or Safari with hardware acceleration on." />;
  }
  return showcase ? <ShowcasePlayer /> : <FilmPlayer />;
}

// ============================================================================================ the film

type Phase = 'loading' | 'ready' | 'running' | 'error';
interface Mods {
  engine: EngineMod;
  overlay: OverlayMod;
  audio: AudioMod;
  score: ScoreMod;
}
interface ExportUi {
  open: boolean;
  /** 'mp4' or 'webm' while one runs */
  busy: '' | 'mp4' | 'webm';
  k: number;
  eta: number;
  from: string;
  to: string;
  msg: string;
}

function FilmPlayer() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const audioRef = useRef<FilmAudio | null>(null);
  const stemsRef = useRef<Stems | null>(null);
  const modsRef = useRef<Mods | null>(null);
  const dirty = useRef(true);
  const barRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const startAt = useRef(0);
  const resizeRef = useRef<(() => void) | null>(null);
  const exporting = useRef(false);
  const exportAbort = useRef<AbortController | null>(null);
  const exportSession = useRef<InstanceType<ExportMod['ExportSession']> | null>(null);
  const [mp4, setMp4] = useState<{ ok: boolean; reason: string } | null>(null);
  const [webm, setWebm] = useState(false);
  const [ex, setEx] = useState<ExportUi>({ open: false, busy: '', k: 0, eta: 0, from: '0', to: '165', msg: '' });

  const [phase, setPhase] = useState<Phase>('loading');
  const [progress, setProgress] = useState({ k: 0, label: 'Preparing' });
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [idle, setIdle] = useState(false);
  const [scene, setScene] = useState(1);
  const [note, setNote] = useState('');

  // ---- export (spec §10): composite picture + overlay at 1920×1080, frame by frame (MP4) or in real time (WebM) ----
  const runExport = async (kind: 'mp4' | 'webm', o: { range?: { t0: number; t1: number }; memory?: boolean } = {}): Promise<Blob | 'saved' | null> => {
    const engine = engineRef.current;
    const audio = audioRef.current;
    const mods = modsRef.current;
    const stems = stemsRef.current;
    if (!engine || !audio || !mods || !stems || exporting.current) return null;
    const exp = await import('../scenes/bholu/export');
    const W = exp.WIDTH;
    const H = exp.HEIGHT;
    const comp = document.createElement('canvas');
    comp.width = W;
    comp.height = H;
    const cx = comp.getContext('2d')!;
    const webgl = canvasRef.current!;
    const drawFrame = (t: number) => {
      engine.render(t);
      const heads = engine.heads();
      cx.drawImage(webgl, 0, 0, W, H);
      mods.overlay.drawOverlay(cx, mods.overlay.overlayState(t), heads, W, H);
      return comp;
    };
    if (audio.playing) audio.pause();
    setPlaying(false);
    exporting.current = true;
    const pr = mods.engine.pixelRatio();
    engine.resize(W / pr, H / pr);
    const ac = new AbortController();
    exportAbort.current = ac;
    setEx((e) => ({ ...e, busy: kind, k: 0, eta: 0, msg: '' }));
    try {
      if (kind === 'webm') {
        const blob = await exp.exportWebmRealtime({ canvas: comp, draw: drawFrame, mix: audio.mixed(), SR: stems.SR, signal: ac.signal, onProgress: (k) => setEx((e) => ({ ...e, k })) });
        save(blob, 'bholu-big-stinky-yawn.webm');
        setEx((e) => ({ ...e, msg: 'WebM saved to your downloads.' }));
        return blob;
      }
      if (!exportSession.current) {
        exportSession.current = new exp.ExportSession({
          renderFrame: drawFrame,
          audio: () => ({ mix: audio.mixed(), SR: stems.SR }),
          support: () => exp.checkMp4Support(),
          makeTarget: () => exp.defaultTarget({ memory: memoryRef.current }),
          fontsReady: () => mods.overlay.fontsReady(),
          ...exp.browserCodecs,
        });
      }
      memoryRef.current = !!o.memory;
      const out = await exportSession.current.run({ range: o.range, signal: ac.signal, onProgress: (k, eta) => setEx((e) => ({ ...e, k, eta })) });
      if (out === 'saved') setEx((e) => ({ ...e, msg: 'MP4 saved.' }));
      else if (!o.memory) {
        save(out, 'bholu-big-stinky-yawn.mp4');
        setEx((e) => ({ ...e, msg: 'MP4 saved to your downloads.' }));
      } else setEx((e) => ({ ...e, msg: 'MP4 ready.' }));
      return out;
    } catch (e) {
      const cancelled = e instanceof DOMException && e.name === 'AbortError';
      if (!cancelled) console.error(e);
      setEx((x) => ({ ...x, msg: cancelled ? 'Export cancelled.' : `Export failed: ${e instanceof Error ? e.message : String(e)}` }));
      if (!cancelled && o.memory) throw e;
      return null;
    } finally {
      exporting.current = false;
      exportAbort.current = null;
      resizeRef.current?.();
      setEx((x) => ({ ...x, busy: '' }));
    }
  };
  const memoryRef = useRef(false);
  const save = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  // ---- load the engine, the soundtrack and the font together ----
  useEffect(() => {
    let alive = true;
    let raf = 0;
    let onResize: (() => void) | null = null;
    let onVis: (() => void) | null = null;
    const canvas = canvasRef.current!;
    const overlay = overlayRef.current!;
    const octx = overlay.getContext('2d')!;
    (async () => {
      try {
        const [engineMod, overlayMod, audioMod, scoreMod] = await Promise.all([import('../scenes/bholu/engine'), import('../scenes/bholu/overlay'), import('../scenes/bholu/audio'), import('../scenes/bholu/score')]);
        const mods: Mods = { engine: engineMod, overlay: overlayMod, audio: audioMod, score: scoreMod };
        modsRef.current = mods;
        let stemsDone = false;
        let engineK = 0;
        let engineLabel = 'Preparing';
        const report = () => alive && setProgress({ k: 0.8 * engineK + (stemsDone ? 0.2 : 0), label: engineK >= 1 && !stemsDone ? 'Tuning the dholak and harmonium' : engineLabel });
        const stemsP = audioMod.renderStems().then((s) => {
          stemsDone = true;
          report();
          return s;
        });
        const enginP = engineMod.createEngine(canvas, (k, label) => {
          engineK = k;
          engineLabel = label;
          report();
        });
        const [engine, stems] = await Promise.all([enginP, stemsP, overlayMod.fontsReady()]);
        if (!alive) {
          engine.dispose();
          return;
        }
        engineRef.current = engine;
        stemsRef.current = stems;
        const audio = new audioMod.FilmAudio(stems);
        audioRef.current = audio;
        const DUR = scoreMod.DUR;
        // the built-in voices (Munni, Bholu, Mithu) on the vocal slot; "Vocals…" can replace them
        setProgress({ k: 0.98, label: 'Warming up the voices' });
        const voices = await (await import('../scenes/bholu/vocals')).loadBuiltInVocals(stems.SR, DUR);
        if (!alive) return;
        if (voices) audio.setVocals(voices);
        startAt.current = Math.min(DUR - 0.01, Math.max(0, Number(params().get('t')) || 0));
        audio.seek(startAt.current);

        // the 16:9 stage, letterboxed in the window; both canvases fill it
        const draw = (t: number) => {
          engine.render(t);
          const heads = engine.heads();
          octx.setTransform(1, 0, 0, 1, 0, 0);
          octx.clearRect(0, 0, overlay.width, overlay.height);
          overlayMod.drawOverlay(octx, overlayMod.overlayState(t), heads, overlay.width, overlay.height);
        };
        onResize = () => {
          const r = overlayMod.fitRect(window.innerWidth, window.innerHeight);
          const st = stageRef.current!.style;
          st.left = `${r.x}px`;
          st.top = `${r.y}px`;
          st.width = `${r.w}px`;
          st.height = `${r.h}px`;
          engine.resize(r.w, r.h);
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          overlay.width = Math.round(r.w * dpr);
          overlay.height = Math.round(r.h * dpr);
          dirty.current = true;
        };
        onResize();
        resizeRef.current = onResize;
        window.addEventListener('resize', onResize);
        // a hidden tab pauses the film (the picture and the sound stop together)
        onVis = () => {
          if (document.hidden && audio.playing) {
            audio.pause();
            setPlaying(false);
          }
        };
        document.addEventListener('visibilitychange', onVis);
        setPhase('ready');

        let lastScene = 0;
        let wasPlaying = false;
        const loop = () => {
          raf = requestAnimationFrame(loop);
          const t = audio.time();
          if (exporting.current) return; // the export owns the canvases
          if (audio.playing || dirty.current) {
            draw(t);
            dirty.current = false;
          }
          if (wasPlaying && !audio.playing) setPlaying(false); // reached the end
          wasPlaying = audio.playing;
          const s = scoreMod.sceneAt(t).id;
          if (s !== lastScene) {
            lastScene = s;
            setScene(s);
          }
          if (barRef.current) barRef.current.style.transform = `scaleX(${t / DUR})`;
          if (timeRef.current) timeRef.current.textContent = `${fmt(t)} / ${fmt(DUR)}`;
        };
        raf = requestAnimationFrame(loop);

        // the debug handle (spec §10): render any moment, capture a still, hash a frame
        const capture = (t: number, w = 1920, h = 1080, quality = 0.9) => {
          const pr = engineMod.pixelRatio();
          engine.resize(w / pr, h / pr);
          engine.render(t);
          const url = canvas.toDataURL('image/jpeg', quality);
          onResize?.();
          return url;
        };
        const frameHash = (t: number) => {
          const px = engine.debug.centrePixels(t, 64);
          let hsh = 0x811c9dc5;
          for (let i = 0; i < px.length; i++) hsh = Math.imul(hsh ^ px[i], 0x01000193);
          return (hsh >>> 0).toString(16).padStart(8, '0');
        };
        (window as unknown as { __bholu?: unknown }).__bholu = { engine, audio, capture, frameHash, exportMp4: (o: { range?: { t0: number; t1: number }; memory?: boolean } = {}) => runExport('mp4', o) };
        // can this browser export the MP4 (and record WebM)? The buttons say so before anyone clicks.
        void import('../scenes/bholu/export').then(async (m) => {
          const sup = await m.checkMp4Support();
          if (alive) {
            setMp4({ ok: sup.ok, reason: sup.ok ? '' : sup.reason });
            setWebm(m.canRecordWebm());
          }
        });
      } catch (e) {
        console.error(e);
        if (alive) {
          setError(e instanceof Error ? e.message : String(e));
          setPhase('error');
        }
      }
    })();
    return () => {
      alive = false;
      exportAbort.current?.abort();
      cancelAnimationFrame(raf);
      if (onResize) window.removeEventListener('resize', onResize);
      if (onVis) document.removeEventListener('visibilitychange', onVis);
      audioRef.current?.dispose();
      engineRef.current?.dispose();
      audioRef.current = null;
      engineRef.current = null;
      delete (window as unknown as { __bholu?: unknown }).__bholu;
    };
  }, []);

  // ---- transport ----
  const start = useCallback((withSound: boolean) => {
    const a = audioRef.current;
    if (!a) return;
    a.setMuted(!withSound);
    setMuted(!withSound);
    a.play(startAt.current);
    setPlaying(true);
    setPhase('running');
  }, []);

  const togglePlay = useCallback(() => {
    const a = audioRef.current;
    const DUR = modsRef.current?.score.DUR ?? Infinity;
    if (!a) return;
    if (a.playing) {
      a.pause();
      setPlaying(false);
    } else {
      a.play(a.time() >= DUR - 0.01 ? 0 : a.time());
      setPlaying(true);
    }
  }, []);

  const restart = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    a.play(0);
    setPlaying(true);
    dirty.current = true;
  }, []);

  const toggleMute = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    a.setMuted(!a.muted);
    setMuted(a.muted);
  }, []);

  const seekTo = useCallback((t: number) => {
    const a = audioRef.current;
    const DUR = modsRef.current?.score.DUR ?? 0;
    if (!a) return;
    a.seek(Math.min(DUR - 0.01, Math.max(0, t)));
    dirty.current = true;
  }, []);

  const fullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  }, []);

  // ---- vocals and the singer's guide ----
  const loadVocals = useCallback(async (file: File) => {
    const a = audioRef.current;
    const stems = stemsRef.current;
    const mods = modsRef.current;
    if (!a || !stems || !mods) return;
    setNote(`Loading ${file.name}…`);
    try {
      const { fitStem } = await import('../scenes/bholu/mix');
      const ctx = new OfflineAudioContext(2, 1, stems.SR);
      const buf = await ctx.decodeAudioData(await file.arrayBuffer());
      const chans = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
      const { stem, lengthErrorS } = fitStem(chans, buf.sampleRate, stems.SR, mods.score.DUR);
      a.setVocals(stem);
      const off = Math.abs(lengthErrorS);
      setNote(
        off > 0.5
          ? `Vocals loaded, but ${file.name} is ${off.toFixed(1)} s ${lengthErrorS > 0 ? 'longer' : 'shorter'} than the film: it was ${lengthErrorS > 0 ? 'trimmed' : 'padded'} to 2:45. Check it lines up.`
          : `Vocals loaded: ${file.name}`,
      );
    } catch (e) {
      console.error(e);
      setNote(`Couldn't read ${file.name} as audio.`);
    }
  }, []);

  const downloadGuide = useCallback(async () => {
    const stems = stemsRef.current;
    if (!stems) return;
    setNote('Rendering the guide track…');
    const [{ renderGuide }, { encodeWav }] = await Promise.all([import('../scenes/bholu/guide'), import('../scenes/bholu/wav')]);
    const wav = encodeWav(renderGuide(stems.SR), stems.SR);
    const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bholu-singers-guide.wav';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setNote('Guide track downloaded: the melody and a count-in click, at the film’s exact tempo and length.');
  }, []);

  // ---- keys ----
  useEffect(() => {
    if (phase !== 'running') return;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const a = audioRef.current;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'r' || e.key === 'R') restart();
      else if (e.key === 'm' || e.key === 'M') toggleMute();
      else if (e.key === 'f' || e.key === 'F') fullscreen();
      else if (e.key === 'ArrowRight' && a) seekTo(a.time() + 2.5);
      else if (e.key === 'ArrowLeft' && a) seekTo(a.time() - 2.5);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, togglePlay, restart, toggleMute, fullscreen, seekTo]);

  // ---- hide the chrome while watching ----
  useEffect(() => {
    if (phase !== 'running') return;
    let to = 0;
    const wake = () => {
      setIdle(false);
      clearTimeout(to);
      to = window.setTimeout(() => setIdle(true), 2600);
    };
    wake();
    window.addEventListener('pointermove', wake);
    window.addEventListener('keydown', wake);
    return () => {
      clearTimeout(to);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [phase]);

  if (phase === 'error') return <FailureScreen variant="dark" title="The film failed to load" message={error} />;

  const scenes = modsRef.current?.score.SCENES ?? [];
  const DUR = modsRef.current?.score.DUR ?? 1;
  const scrubAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    seekTo(((e.clientX - r.left) / r.width) * DUR);
  };
  const chromeHidden = phase === 'running' && playing && idle;
  return (
    <div className={`bh-root bh-root--film${chromeHidden ? ' is-idle' : ''}`}>
      <div ref={stageRef} className="bh-stage">
        <canvas ref={canvasRef} className="bh-canvas" />
        <canvas ref={overlayRef} className="bh-overlay" aria-hidden="true" />
      </div>
      <header className="bh-top">
        <SiteNav variant="dark" />
      </header>

      {phase === 'loading' && (
        <div className="bh-card" role="status" aria-live="polite">
          <h1>{TITLE}</h1>
          <div className="bh-progress">
            <span style={{ transform: `scaleX(${Math.max(0.03, progress.k)})` }} />
          </div>
          <div className="bh-card__label">{progress.label}…</div>
        </div>
      )}

      {phase === 'ready' && (
        <div className="bh-card bh-card--ready">
          <h1>{TITLE}</h1>
          <p className="bh-card__lede">A 2:45 sing-along about brushing your teeth, with Bholu the buffalo, Munni and Mithu the parrot. It plays live in your browser: the village, the characters and every note of the song are made in code.</p>
          <button type="button" className="bh-btn bh-btn--primary" onClick={() => start(true)} autoFocus>
            <Play size={18} /> Play with sound
          </button>
          <button type="button" className="bh-btn bh-btn--ghost" onClick={() => start(false)}>
            Play muted
          </button>
          <p className="bh-card__keys">Space play/pause · R restart · M mute · F full screen · ←/→ 2.5 s</p>
        </div>
      )}

      {phase === 'running' && (
        <div className="bh-controls">
          <div className="bh-controls__row">
            <button type="button" className="bh-icon" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} title="Space">
              {playing ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <button type="button" className="bh-icon" onClick={restart} aria-label="Restart" title="R">
              <RotateCcw size={17} />
            </button>
            <span ref={timeRef} className="bh-time">
              0:00
            </span>
            <span className="bh-scene">
              {scene}. {scenes[scene - 1]?.name}
            </span>
            <label className="bh-tool" title="Load a sung vocal track (WAV or MP3, aligned to the start of the film)">
              <Mic size={15} /> Vocals…
              <input
                type="file"
                accept="audio/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void loadVocals(f);
                  e.target.value = '';
                }}
              />
            </label>
            <button type="button" className="bh-tool" onClick={() => void downloadGuide()} title="A WAV of the melody and a count-in click, for a singer to record to">
              <Download size={15} /> Guide track
            </button>
            <button type="button" className={`bh-tool${ex.open ? ' is-on' : ''}`} onClick={() => setEx((e) => ({ ...e, open: !e.open }))} aria-expanded={ex.open} title="Export the film as a video file">
              <Film size={15} /> Export
            </button>
            <button type="button" className="bh-icon" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'} title="M">
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <button type="button" className="bh-icon" onClick={fullscreen} aria-label="Full screen" title="F">
              <Maximize2 size={17} />
            </button>
          </div>
          <div
            className="bh-timeline"
            role="slider"
            aria-label="Film time"
            aria-valuemin={0}
            aria-valuemax={DUR}
            tabIndex={0}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              scrubAt(e);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) scrubAt(e);
            }}
          >
            <div className="bh-timeline__scenes">
              {scenes.map((s) => (
                <span key={s.id} className={`bh-timeline__scene${s.id === scene ? ' is-on' : ''}`} style={{ flexGrow: s.t1 - s.t0 }} title={`${s.id}. ${s.name}`}>
                  {s.name}
                </span>
              ))}
            </div>
            <div className="bh-timeline__track">
              <div ref={barRef} className="bh-timeline__fill" />
            </div>
          </div>
          {ex.open && (
            <div className="bh-export" role="group" aria-label="Export">
              {ex.busy ? (
                <>
                  <div className="bh-export__progress" aria-live="polite">
                    <div className="bh-progress">
                      <span style={{ transform: `scaleX(${Math.max(0.01, ex.k)})` }} />
                    </div>
                    <span>
                      {ex.busy === 'mp4' ? 'Rendering MP4' : 'Recording WebM'} {Math.round(ex.k * 100)}%{ex.busy === 'mp4' && ex.k > 0.01 ? ` · about ${fmt(ex.eta)} left` : ''}
                    </span>
                  </div>
                  <button type="button" className="bh-tool" onClick={() => exportAbort.current?.abort()}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <label className="bh-export__field">
                    From <input type="number" min={0} max={165} step={0.5} value={ex.from} onChange={(e) => setEx((x) => ({ ...x, from: e.target.value }))} /> s
                  </label>
                  <label className="bh-export__field">
                    to <input type="number" min={0} max={165} step={0.5} value={ex.to} onChange={(e) => setEx((x) => ({ ...x, to: e.target.value }))} /> s
                  </label>
                  <button
                    type="button"
                    className="bh-btn bh-btn--primary bh-btn--small"
                    disabled={!mp4?.ok}
                    title={mp4 && !mp4.ok ? mp4.reason : '1920×1080, 30 fps, H.264 + AAC, rendered frame by frame (no dropped frames)'}
                    onClick={() => {
                      const t0 = Math.max(0, Number(ex.from) || 0);
                      const t1 = Math.min(165, Number(ex.to) || 165);
                      void runExport('mp4', t0 > 0 || t1 < 165 ? { range: { t0, t1: Math.max(t1, t0 + 1 / 30) } } : {});
                    }}
                  >
                    Export MP4
                  </button>
                  <button type="button" className="bh-tool" disabled={!webm} onClick={() => void runExport('webm')} title="Records the whole film in real time with MediaRecorder; a slow machine may drop frames">
                    Export WebM (real-time)
                  </button>
                  <span className="bh-export__hint">
                    {mp4 === null
                      ? 'Checking the video encoder…'
                      : !mp4.ok
                        ? mp4.reason
                        : (typeof window !== 'undefined' && 'showSaveFilePicker' in window)
                          ? 'MP4 streams straight to a file you choose. WebM records in real time and may drop frames on a slow machine.'
                          : 'MP4 is built in memory (about 150–250 MB for the whole film). WebM records in real time and may drop frames on a slow machine.'}
                  </span>
                </>
              )}
              {ex.msg && <span className="bh-export__msg">{ex.msg}</span>}
            </div>
          )}
          {note && (
            <div className="bh-note" role="status">
              {note}
              <button type="button" onClick={() => setNote('')} aria-label="Dismiss">
                ×
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================================ the showcase (dev)

interface Hud {
  t: number;
  name: string;
  station: number;
}

/** The character showcase (dev only): the stations on a wall clock, no sound. */
function ShowcasePlayer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const showRef = useRef<ShowcaseMod | null>(null);
  const clock = useRef({ t: 0, at: 0, playing: true });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState('');
  const [progress, setProgress] = useState({ k: 0, label: 'Preparing' });
  const [playing, setPlaying] = useState(true);
  const [hud, setHud] = useState<Hud>({ t: 0, name: '', station: 1 });

  const now = useCallback(() => {
    const c = clock.current;
    return c.playing ? c.t + (performance.now() - c.at) / 1000 : c.t;
  }, []);

  useEffect(() => {
    let alive = true;
    let raf = 0;
    let onResize: (() => void) | null = null;
    const canvas = canvasRef.current!;
    (async () => {
      try {
        const engineMod = await import('../scenes/bholu/engine');
        const showMod = await import('../scenes/bholu/showcase');
        showRef.current = showMod;
        const engine = await engineMod.createEngine(canvas, (k, label) => alive && setProgress({ k, label }), { showcase: true });
        if (!alive) {
          engine.dispose();
          return;
        }
        engineRef.current = engine;
        onResize = () => {
          engine.resize(canvas.clientWidth, canvas.clientHeight);
          engine.render(now());
        };
        window.addEventListener('resize', onResize);
        engine.resize(canvas.clientWidth, canvas.clientHeight);
        const t0 = params().get('t');
        clock.current = { t: t0 !== null ? Number(t0) || 0 : 0, at: performance.now(), playing: t0 === null };
        setPlaying(t0 === null);
        setReady(true);
        let last = '';
        const loop = () => {
          raf = requestAnimationFrame(loop);
          const t = now();
          if (clock.current.playing || last === '') engine.render(t);
          const f = showMod.showcaseFrame(t);
          const h = { t: ((t % showMod.SHOWCASE_DUR) + showMod.SHOWCASE_DUR) % showMod.SHOWCASE_DUR, name: f.name, station: f.station };
          const key = `${h.name}|${Math.floor(t * 4)}`;
          if (key !== last) {
            last = key;
            setHud(h);
          }
        };
        raf = requestAnimationFrame(loop);
        (window as unknown as { __bholu?: unknown }).__bholu = { engine, showcase: showMod };
      } catch (e) {
        console.error(e);
        if (alive) setFailed(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      if (onResize) window.removeEventListener('resize', onResize);
      engineRef.current?.dispose();
      engineRef.current = null;
      delete (window as unknown as { __bholu?: unknown }).__bholu;
    };
  }, [now]);

  const seek = useCallback((t: number) => {
    clock.current.t = t;
    clock.current.at = performance.now();
    engineRef.current?.render(t);
  }, []);

  const togglePlay = useCallback(() => {
    const c = clock.current;
    if (c.playing) c.t = c.t + (performance.now() - c.at) / 1000;
    c.at = performance.now();
    c.playing = !c.playing;
    setPlaying(c.playing);
    engineRef.current?.render(c.t);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const m = showRef.current;
      const t = now();
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (m) {
        if (e.key >= '1' && e.key <= '7') seek(m.STATION_START[Number(e.key)]);
        else if (e.key === 'ArrowRight') seek(Math.floor(t / m.SLOT_DUR + 1) * m.SLOT_DUR);
        else if (e.key === 'ArrowLeft') seek(Math.max(0, Math.floor(t / m.SLOT_DUR - 1) * m.SLOT_DUR));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ready, togglePlay, seek, now]);

  if (failed) return <FailureScreen variant="dark" title="The showcase failed to load" message={failed} />;
  const m = showRef.current;
  return (
    <div className="bh-root">
      <canvas ref={canvasRef} className="bh-canvas bh-canvas--full" />
      <header className="bh-top">
        <SiteNav variant="dark" />
      </header>
      {!ready && (
        <div className="bh-card" role="status" aria-live="polite">
          <h1>{TITLE}</h1>
          <div className="bh-progress">
            <span style={{ transform: `scaleX(${Math.max(0.03, progress.k)})` }} />
          </div>
          <div className="bh-card__label">{progress.label}…</div>
        </div>
      )}
      {ready && m && (
        <div className="bh-hud">
          <button type="button" className="bh-icon" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} title="Space">
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <div className="bh-stations" role="group" aria-label="Stations">
            {m.STATION_NAMES.map((n, i) => (
              <button type="button" key={n} className={`bh-station${hud.station === i + 1 ? ' is-on' : ''}`} onClick={() => seek(m.STATION_START[i + 1])} title={`${i + 1}: ${n}`}>
                {i + 1}
              </button>
            ))}
          </div>
          <span className="bh-hud__name">{hud.name}</span>
          <span className="bh-hud__time">{hud.t.toFixed(1)} s</span>
        </div>
      )}
    </div>
  );
}
