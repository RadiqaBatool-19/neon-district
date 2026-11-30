import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Maximize2, Pause, Play, RotateCcw, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { SiteNav } from '../components/shared/SiteNav';
import { FailureScreen } from '../components/shared/ErrorBoundary';
import { isTypingTarget, isWebGL2Available } from '../utils/webgl';
import '../styles/chaiwala.css';

type Phase = 'loading' | 'ready' | 'running' | 'error';
type EngineMod = typeof import('../scenes/chaiwala/engine');
type AudioMod = typeof import('../scenes/chaiwala/audio');
type Engine = Awaited<ReturnType<EngineMod['createEngine']>>;
type FilmAudio = InstanceType<AudioMod['FilmAudio']>;
type Score = Awaited<ReturnType<AudioMod['renderScore']>>;
type ExportFormat = 'wide' | 'vertical';

const SHOT_NAMES = ['Dawn street', 'The camel', 'Into the chowk', 'The pour', 'From height', 'Chai for everyone', 'On his way'];

/** "The Chaiwala & the Camel": a 30-second procedural film. Every mesh, texture and note is generated in code. */
export default function ChaiwalaPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const audioRef = useRef<FilmAudio | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [progress, setProgress] = useState({ k: 0, label: 'Preparing' });
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [shot, setShot] = useState(0);
  const [idle, setIdle] = useState(false);
  const [webgl] = useState(isWebGL2Available);
  const loopLen = useRef(31);
  const scoreRef = useRef<Score | null>(null);
  const resizeRef = useRef<(() => void) | null>(null);
  const exportAbort = useRef<AbortController | null>(null);
  const [mp4, setMp4] = useState<Record<'wide' | 'vertical', { ok: boolean; reason: string }> | null>(null);
  const [ex, setEx] = useState({ busy: false, k: 0, eta: 0, msg: '' });

  // ---- build the world and render the score in parallel ----
  useEffect(() => {
    document.title = 'The Chaiwala & the Camel · NEON DISTRICT';
    if (!webgl) return;
    let alive = true;
    let raf = 0;
    let onResize: (() => void) | null = null;
    const canvas = canvasRef.current!;
    (async () => {
      try {
        // the shop signs are painted with Noto Nastaliq Urdu when it arrives in time; never block on it
        await Promise.race([document.fonts?.load('bold 54px "Noto Nastaliq Urdu"').catch(() => undefined), new Promise((r) => setTimeout(r, 1500))]);
        const [engineMod, audioMod] = await Promise.all([import('../scenes/chaiwala/engine'), import('../scenes/chaiwala/audio')]);
        loopLen.current = audioMod.LOOP;
        let musicDone = false;
        let engineK = 0;
        const report = (label: string) => alive && setProgress({ k: engineK * 0.8 + (musicDone ? 0.2 : 0), label });
        const music = audioMod.renderScore().then((d) => {
          musicDone = true;
          report('Tuning the tabla');
          return d;
        });
        const engine = await engineMod.createEngine(canvas, (k, label) => {
          engineK = k;
          report(label);
        });
        if (!alive) {
          engine.dispose();
          return;
        }
        engineRef.current = engine;
        onResize = () => engine.resize(canvas.clientWidth, canvas.clientHeight);
        resizeRef.current = onResize;
        onResize();
        window.addEventListener('resize', onResize);
        const data = await music;
        if (!alive) return;
        scoreRef.current = data;
        // can this browser export the MP4? The button says so before anyone clicks.
        void import('../scenes/chaiwala/export').then(async (m) => {
          const [w, v] = await Promise.all([m.checkMp4Support('wide'), m.checkMp4Support('vertical')]);
          if (alive) setMp4({ wide: { ok: w.ok, reason: w.ok ? '' : w.reason }, vertical: { ok: v.ok, reason: v.ok ? '' : v.reason } });
        });
        audioRef.current = new audioMod.FilmAudio(data);
        // a still of the first frame behind the start card
        engine.render(Number(new URLSearchParams(window.location.search).get('t') ?? 0.5));
        setPhase('ready');
        let lastShot = -1;
        const loop = () => {
          raf = requestAnimationFrame(loop);
          const a = audioRef.current;
          if (!a || !a.playing) return;
          const t = a.time();
          engine.render(t);
          const info = engine.info();
          if (info.shot !== lastShot) {
            lastShot = info.shot;
            setShot(info.shot);
          }
          if (barRef.current) barRef.current.style.transform = `scaleX(${Math.min(1, t / loopLen.current)})`;
          if (timeRef.current) timeRef.current.textContent = `0:${String(Math.floor(t)).padStart(2, '0')}`;
          if (titleRef.current) titleRef.current.style.opacity = String(Math.max(0, Math.min(1, (t - 0.4) / 0.8, (4.6 - t) / 0.8)));
          if (endRef.current) endRef.current.style.opacity = String(Math.max(0, Math.min(1, (t - 28.6) / 1.2)));
        };
        raf = requestAnimationFrame(loop);
        (window as unknown as { __chaiwala: unknown }).__chaiwala = { engine, audio: audioRef.current };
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
      audioRef.current?.dispose();
      engineRef.current?.dispose();
      audioRef.current = null;
      engineRef.current = null;
    };
  }, [webgl]);

  const start = useCallback((withSound: boolean) => {
    const a = audioRef.current;
    if (!a) return;
    a.setMuted(!withSound);
    setMuted(!withSound);
    a.play(0);
    setPlaying(true);
    setPhase('running');
  }, []);

  const togglePlay = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    if (a.playing) {
      a.pause();
      setPlaying(false);
    } else {
      a.play();
      setPlaying(true);
    }
  }, []);

  const restart = useCallback(() => {
    audioRef.current?.seek(0);
    if (audioRef.current && !audioRef.current.playing) {
      audioRef.current.play(0);
      setPlaying(true);
    }
  }, []);

  const toggleMute = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    a.setMuted(!a.muted);
    setMuted(a.muted);
  }, []);

  const seekTo = useCallback((t: number) => {
    const a = audioRef.current;
    const e = engineRef.current;
    if (!a || !e) return;
    a.seek(t);
    if (!a.playing) {
      e.render(a.time());
      if (barRef.current) barRef.current.style.transform = `scaleX(${Math.min(1, a.time() / loopLen.current)})`;
    }
  }, []);

  // ---- export: the picture plus the title and end cards, frame by frame, as an MP4: 16:9 (1920×1080) or
  // vertical 9:16 (1080×1920, for YouTube Shorts / Reels; the camera widens to keep the action in frame) ----
  const exportMp4 = useCallback(async (format: ExportFormat) => {
    const engine = engineRef.current;
    const audio = audioRef.current;
    const score = scoreRef.current;
    const canvas = canvasRef.current;
    if (!engine || !audio || !score || !canvas || exportAbort.current) return;
    const [exp, audioMod] = await Promise.all([import('../scenes/chaiwala/export'), import('../scenes/chaiwala/audio')]);
    if (audio.playing) {
      audio.pause();
      setPlaying(false);
    }
    const { width: W, height: H, name } = exp.SIZES[format];
    const comp = document.createElement('canvas');
    comp.width = W;
    comp.height = H;
    const cx = comp.getContext('2d')!;
    const pr = Math.min(window.devicePixelRatio || 1, 1.5);
    engine.resize(W / pr, H / pr);
    const ac = new AbortController();
    exportAbort.current = ac;
    setEx({ busy: true, k: 0, eta: 0, msg: '' });
    try {
      const mix = await audioMod.renderMix(score, loopLen.current);
      const session = new exp.ExportSession({
        renderFrame: (t) => {
          engine.render(t);
          cx.drawImage(canvas, 0, 0, W, H);
          exp.drawCards(cx, t, W, H);
          return comp;
        },
        audio: () => ({ mix, SR: score.SR }),
        support: () => exp.checkMp4Support(format),
        makeTarget: () => exp.defaultTarget(format),
        fontsReady: () => exp.cardFontsReady(),
        ...exp.browserCodecs,
      });
      const out = await session.run({ signal: ac.signal, onProgress: (k, eta) => setEx((e) => ({ ...e, k, eta })) });
      if (out === 'saved') setEx((e) => ({ ...e, msg: 'MP4 saved.' }));
      else {
        exp.saveBlob(out, name);
        setEx((e) => ({ ...e, msg: 'MP4 saved to your downloads.' }));
      }
    } catch (e) {
      const cancelled = e instanceof DOMException && e.name === 'AbortError';
      if (!cancelled) console.error(e);
      setEx((x) => ({ ...x, msg: cancelled ? 'Export cancelled.' : `Export failed: ${e instanceof Error ? e.message : String(e)}` }));
    } finally {
      exportAbort.current = null;
      resizeRef.current?.();
      engine.render(audio.time());
      setEx((x) => ({ ...x, busy: false }));
    }
  }, []);

  const fullscreen = useCallback(() => {
    const el = document.documentElement;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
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

  if (!webgl) {
    return <FailureScreen variant="dark" title="WebGL 2 is not available" message="This film renders live in the browser and needs WebGL 2. Try a recent Chrome, Edge, Firefox or Safari with hardware acceleration on." />;
  }
  if (phase === 'error') {
    return <FailureScreen variant="dark" title="The film failed to load" message={error} />;
  }

  const chromeHidden = phase === 'running' && playing && idle;
  return (
    <div className={`cw-root${chromeHidden ? ' is-idle' : ''}`}>
      <canvas ref={canvasRef} className="cw-canvas" />

      <header className="cw-top">
        <SiteNav variant="dark" />
      </header>

      <div ref={titleRef} className="cw-title" style={{ opacity: 0 }} aria-hidden={phase !== 'running'}>
        <div className="cw-title__urdu" lang="ur" dir="rtl">
          چائے والا
        </div>
        <h1>The Chaiwala &amp; the Camel</h1>
        <p>A morning in old Rawalpindi</p>
      </div>
      <div ref={endRef} className="cw-end" style={{ opacity: 0 }} aria-hidden="true">
        <div className="cw-end__seal">چائے</div>
        <p>Every mesh, texture and note in this film is generated in code.</p>
      </div>

      {phase === 'loading' && (
        <div className="cw-card" role="status" aria-live="polite">
          <div className="cw-card__urdu" lang="ur" dir="rtl">
            چائے والا
          </div>
          <h1>The Chaiwala &amp; the Camel</h1>
          <div className="cw-progress">
            <span style={{ transform: `scaleX(${Math.max(0.03, progress.k)})` }} />
          </div>
          <div className="cw-card__label">{progress.label}…</div>
        </div>
      )}

      {phase === 'ready' && (
        <div className="cw-card cw-card--ready">
          <div className="cw-card__urdu" lang="ur" dir="rtl">
            چائے والا
          </div>
          <h1>The Chaiwala &amp; the Camel</h1>
          <p className="cw-card__lede">A 30-second film that plays live in your browser. The tabla, bansuri, tanpura and camel bells are synthesised note by note, and every note moves something on screen.</p>
          <button type="button" className="cw-btn cw-btn--primary" onClick={() => start(true)} autoFocus>
            <Play size={18} /> Play with sound
          </button>
          <button type="button" className="cw-btn cw-btn--ghost" onClick={() => start(false)}>
            Play muted
          </button>
          <ul className="cw-legend">
            <li>
              <b>Bansuri</b> → the steam over the kettle
            </li>
            <li>
              <b>Tabla accents</b> → every pour from height
            </li>
            <li>
              <b>Rabab bass</b> → the camel's bells
            </li>
            <li>
              <b>Footfalls</b> → on the beat
            </li>
          </ul>
        </div>
      )}

      {phase === 'running' && (
        <div className="cw-controls">
          <button type="button" className="cw-icon" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} title="Space">
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <button type="button" className="cw-icon" onClick={restart} aria-label="Restart" title="R">
            <RotateCcw size={17} />
          </button>
          <div
            className="cw-scrub"
            role="slider"
            aria-label="Film time"
            aria-valuemin={0}
            aria-valuemax={loopLen.current}
            tabIndex={0}
            onPointerDown={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              seekTo(((e.clientX - r.left) / r.width) * loopLen.current);
            }}
          >
            <div className="cw-scrub__track">
              <div ref={barRef} className="cw-scrub__fill" />
            </div>
          </div>
          <span ref={timeRef} className="cw-time">
            0:00
          </span>
          <span className="cw-shot">{SHOT_NAMES[shot]}</span>
          <button type="button" className="cw-icon" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'} title="M">
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <button
            type="button"
            className="cw-icon"
            onClick={() => void exportMp4('wide')}
            disabled={!mp4?.wide.ok || ex.busy}
            aria-label="Export MP4 (16:9)"
            title={mp4 && !mp4.wide.ok ? mp4.wide.reason : 'Export MP4, 16:9 (1920×1080, 30 fps)'}
          >
            <Download size={17} />
          </button>
          <button
            type="button"
            className="cw-icon"
            onClick={() => void exportMp4('vertical')}
            disabled={!mp4?.vertical.ok || ex.busy}
            aria-label="Export vertical MP4 for Shorts (9:16)"
            title={mp4 && !mp4.vertical.ok ? mp4.vertical.reason : 'Export vertical MP4 for YouTube Shorts / Reels, 9:16 (1080×1920, 30 fps)'}
          >
            <Smartphone size={17} />
          </button>
          <button type="button" className="cw-icon" onClick={fullscreen} aria-label="Full screen" title="F">
            <Maximize2 size={17} />
          </button>
        </div>
      )}

      {(ex.busy || ex.msg) && (
        <div className="cw-export" role="status" aria-live="polite">
          {ex.busy ? (
            <>
              <span>
                Exporting MP4 {Math.round(ex.k * 100)}%{ex.k > 0.02 ? ` · about ${Math.ceil(ex.eta)} s left` : ''}
              </span>
              <div className="cw-export__bar">
                <span style={{ transform: `scaleX(${Math.max(0.01, ex.k)})` }} />
              </div>
              <button type="button" onClick={() => exportAbort.current?.abort()}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <span>{ex.msg}</span>
              <button type="button" onClick={() => setEx((x) => ({ ...x, msg: '' }))} aria-label="Dismiss">
                ×
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
