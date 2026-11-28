import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { SiteNav } from '../components/shared/SiteNav';
import { FailureScreen } from '../components/shared/ErrorBoundary';
import { isTypingTarget, isWebGL2Available } from '../utils/webgl';
import '../styles/bholu.css';

type Phase = 'loading' | 'ready' | 'error';
type EngineMod = typeof import('../scenes/bholu/engine');
type ShowcaseMod = typeof import('../scenes/bholu/showcase');
type Engine = Awaited<ReturnType<EngineMod['createEngine']>>;

const params = () => new URLSearchParams(window.location.search);

/**
 * "Bholu's Big Stinky Yawn". First version: the dev-only character showcase at `/bholu?showcase`
 * (spec §10.1). `&t=<seconds>` opens it paused at that time. The film itself comes later.
 */
export default function BholuPage() {
  const [showcase] = useState(() => params().has('showcase'));
  const [webgl] = useState(isWebGL2Available);
  useEffect(() => {
    document.title = 'Bholu’s Big Stinky Yawn · NEON DISTRICT';
  }, []);

  if (!showcase) {
    return (
      <div className="bh-root">
        <header className="bh-top">
          <SiteNav variant="dark" />
        </header>
        <div className="bh-card">
          <h1>Bholu’s Big Stinky Yawn</h1>
          <p>A kids’ song film about brushing your teeth, in production. The characters are waiting for approval.</p>
          <a className="bh-btn" href="/bholu?showcase">
            See the character showcase
          </a>
        </div>
      </div>
    );
  }
  if (!webgl) {
    return <FailureScreen variant="dark" title="WebGL 2 is not available" message="The showcase renders live in the browser and needs WebGL 2." />;
  }
  return <Showcase />;
}

function Showcase() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const modRef = useRef<ShowcaseMod | null>(null);
  const clock = useRef({ t: 0, at: 0, playing: true });
  const [phase, setPhase] = useState<Phase>('loading');
  const [progress, setProgress] = useState({ k: 0, label: 'Preparing' });
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(true);
  const [hud, setHud] = useState({ t: 0, name: '', station: 1 });

  const now = () => {
    const c = clock.current;
    return c.playing ? c.t + (performance.now() - c.at) / 1000 : c.t;
  };

  useEffect(() => {
    let alive = true;
    let raf = 0;
    let onResize: (() => void) | null = null;
    const canvas = canvasRef.current!;
    (async () => {
      try {
        const [engineMod, showMod] = await Promise.all([import('../scenes/bholu/engine'), import('../scenes/bholu/showcase')]);
        modRef.current = showMod;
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
        setPhase('ready');
        let last = '';
        const loop = () => {
          raf = requestAnimationFrame(loop);
          const t = now();
          const c = clock.current;
          if (c.playing || last === '') engine.render(t);
          const f = showMod.showcaseFrame(t);
          const key = `${f.name}|${Math.floor(t * 4)}`;
          if (key !== last) {
            last = key;
            setHud({ t: ((t % showMod.SHOWCASE_DUR) + showMod.SHOWCASE_DUR) % showMod.SHOWCASE_DUR, name: f.name, station: f.station });
          }
        };
        raf = requestAnimationFrame(loop);
        if (import.meta.env.DEV) {
          // dev-only debug handle: capture a still at any time, at any size (1920×1080 by default)
          const capture = (t: number, w = 1920, h = 1080, quality = 0.9) => {
            const pr = Math.min(window.devicePixelRatio || 1, 1.5);
            engine.resize(w / pr, h / pr);
            engine.render(t);
            const url = canvas.toDataURL('image/jpeg', quality);
            engine.resize(canvas.clientWidth, canvas.clientHeight);
            engine.render(now());
            return url;
          };
          (window as unknown as { __bholu: unknown }).__bholu = { engine, capture, showcase: showMod };
        }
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
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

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
    if (phase !== 'ready') return;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const m = modRef.current;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (m && e.key >= '1' && e.key <= '7') seek(m.STATION_START[Number(e.key)]);
      else if (m && e.key === 'ArrowRight') seek(Math.floor(clock.current.t / m.SLOT_DUR + 1) * m.SLOT_DUR);
      else if (m && e.key === 'ArrowLeft') seek(Math.max(0, Math.floor(clock.current.t / m.SLOT_DUR - 1) * m.SLOT_DUR));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, togglePlay, seek]);

  if (phase === 'error') return <FailureScreen variant="dark" title="The showcase failed to load" message={error} />;

  const m = modRef.current;
  return (
    <div className="bh-root">
      <canvas ref={canvasRef} className="bh-canvas" />
      <header className="bh-top">
        <SiteNav variant="dark" />
      </header>
      {phase === 'loading' && (
        <div className="bh-card" role="status" aria-live="polite">
          <h1>Bholu’s Big Stinky Yawn</h1>
          <div className="bh-progress">
            <span style={{ transform: `scaleX(${Math.max(0.03, progress.k)})` }} />
          </div>
          <div className="bh-card__label">{progress.label}…</div>
        </div>
      )}
      {phase === 'ready' && m && (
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
