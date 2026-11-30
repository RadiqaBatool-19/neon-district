import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Maximize2, Mic, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { SiteNav } from '../components/shared/SiteNav';
import { FailureScreen } from '../components/shared/ErrorBoundary';
import { isTypingTarget, isWebGL2Available } from '../utils/webgl';
import '../styles/bholu.css';

type EngineMod = typeof import('../scenes/bholu/engine');
type ShowcaseMod = typeof import('../scenes/bholu/showcase');
type OverlayMod = typeof import('../scenes/bholu/overlay');
type AudioMod = typeof import('../scenes/bholu/audio');
type ScoreMod = typeof import('../scenes/bholu/score');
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

  const [phase, setPhase] = useState<Phase>('loading');
  const [progress, setProgress] = useState({ k: 0, label: 'Preparing' });
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [idle, setIdle] = useState(false);
  const [scene, setScene] = useState(1);
  const [note, setNote] = useState('');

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
        (window as unknown as { __bholu?: unknown }).__bholu = { engine, audio, capture, frameHash };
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
