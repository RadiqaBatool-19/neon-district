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
type Mode = 'film' | 'showcase';

const params = () => new URLSearchParams(window.location.search);

/**
 * "Bholu's Big Stinky Yawn". In development: the film at `/bholu` (silent, on a wall clock until the soundtrack
 * is wired in) and the character showcase at `/bholu?showcase` (spec §10.1); `?t=<seconds>` opens either paused
 * at that time. In production the page is a placeholder until the film is finished.
 */
export default function BholuPage() {
  const [mode] = useState<Mode>(() => (import.meta.env.DEV && params().has('showcase') ? 'showcase' : 'film'));
  const [webgl] = useState(isWebGL2Available);
  useEffect(() => {
    document.title = 'Bholu’s Big Stinky Yawn · NEON DISTRICT';
  }, []);

  if (!import.meta.env.DEV) {
    return (
      <div className="bh-root">
        <header className="bh-top">
          <SiteNav variant="dark" />
        </header>
        <div className="bh-card">
          <h1>Bholu’s Big Stinky Yawn</h1>
          <p>A kids’ song film about brushing your teeth, in production.</p>
        </div>
      </div>
    );
  }
  if (!webgl) {
    return <FailureScreen variant="dark" title="WebGL 2 is not available" message="The film renders live in the browser and needs WebGL 2." />;
  }
  return <Player mode={mode} />;
}

interface Hud {
  t: number;
  name: string;
  /** showcase: the station (1-based); film: the scene */
  station: number;
}

function Player({ mode }: { mode: Mode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const engineModRef = useRef<EngineMod | null>(null);
  const showRef = useRef<ShowcaseMod | null>(null);
  const clock = useRef({ t: 0, at: 0, playing: true });
  const [phase, setPhase] = useState<Phase>('loading');
  const [progress, setProgress] = useState({ k: 0, label: 'Preparing' });
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(true);
  const [hud, setHud] = useState<Hud>({ t: 0, name: '', station: 1 });

  /** The current playback time. */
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
        const showMod = mode === 'showcase' ? await import('../scenes/bholu/showcase') : null;
        engineModRef.current = engineMod;
        showRef.current = showMod;
        const engine = await engineMod.createEngine(canvas, (k, label) => alive && setProgress({ k, label }), { showcase: mode === 'showcase' });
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
        const { SHOTS } = engineMod;
        const DUR = SHOTS[SHOTS.length - 1].t1;
        let last = '';
        const loop = () => {
          raf = requestAnimationFrame(loop);
          let t = now();
          const c = clock.current;
          if (mode === 'film' && t >= DUR) {
            // the film holds its last frame at the end
            c.t = DUR - 1e-3;
            c.at = performance.now();
            if (c.playing) {
              c.playing = false;
              setPlaying(false);
            }
            t = c.t;
          }
          if (c.playing || last === '') engine.render(t);
          let h: Hud;
          if (showMod) {
            const f = showMod.showcaseFrame(t);
            h = { t: ((t % showMod.SHOWCASE_DUR) + showMod.SHOWCASE_DUR) % showMod.SHOWCASE_DUR, name: f.name, station: f.station };
          } else {
            const i = engine.info();
            h = { t, name: SHOTS[i.shot]?.name ?? '', station: i.scene };
          }
          const key = `${h.name}|${Math.floor(t * 4)}`;
          if (key !== last) {
            last = key;
            setHud(h);
          }
        };
        raf = requestAnimationFrame(loop);
        if (import.meta.env.DEV) {
          // dev-only debug handle: capture a still at any time, at any size (1920×1080 by default), and hash a frame
          const capture = (t: number, w = 1920, h = 1080, quality = 0.9) => {
            const pr = engineMod.pixelRatio();
            engine.resize(w / pr, h / pr);
            engine.render(t);
            const url = canvas.toDataURL('image/jpeg', quality);
            engine.resize(canvas.clientWidth, canvas.clientHeight);
            engine.render(now());
            return url;
          };
          /** FNV-1a of the 64×64 centre crop of the frame at t (the repeat-render purity check). */
          const frameHash = (t: number) => {
            const px = engine.debug.centrePixels(t, 64);
            let hsh = 0x811c9dc5;
            for (let i = 0; i < px.length; i++) hsh = Math.imul(hsh ^ px[i], 0x01000193);
            return (hsh >>> 0).toString(16).padStart(8, '0');
          };
          (window as unknown as { __bholu?: unknown }).__bholu = { engine, capture, frameHash, showcase: showMod ?? undefined };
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
      if (import.meta.env.DEV) delete (window as unknown as { __bholu?: unknown }).__bholu;
    };
  }, [mode, now]);

  const seek = useCallback((t: number) => {
    clock.current.t = t;
    clock.current.at = performance.now();
    engineRef.current?.render(t);
  }, []);

  const togglePlay = useCallback(() => {
    const c = clock.current;
    if (c.playing) c.t = c.t + (performance.now() - c.at) / 1000;
    // the film held on its last frame: play again from the start
    const shots = engineModRef.current?.SHOTS;
    if (mode === 'film' && !c.playing && shots && c.t >= shots[shots.length - 1].t1 - 0.01) c.t = 0;
    c.at = performance.now();
    c.playing = !c.playing;
    setPlaying(c.playing);
    engineRef.current?.render(c.t);
  }, [mode]);

  useEffect(() => {
    if (phase !== 'ready') return;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const m = showRef.current;
      const shots = engineModRef.current?.SHOTS;
      const t = now();
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (m) {
        if (e.key >= '1' && e.key <= '7') seek(m.STATION_START[Number(e.key)]);
        else if (e.key === 'ArrowRight') seek(Math.floor(t / m.SLOT_DUR + 1) * m.SLOT_DUR);
        else if (e.key === 'ArrowLeft') seek(Math.max(0, Math.floor(t / m.SLOT_DUR - 1) * m.SLOT_DUR));
      } else if (shots) {
        // film: step by shot
        if (e.key === 'ArrowRight') {
          const next = shots.find((s) => s.t0 > t + 1e-6);
          if (next) seek(next.t0);
        } else if (e.key === 'ArrowLeft') {
          const prev = [...shots].reverse().find((s) => s.t0 < t - 0.25);
          seek(prev ? prev.t0 : 0);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, togglePlay, seek, now]);

  if (phase === 'error') return <FailureScreen variant="dark" title={mode === 'showcase' ? 'The showcase failed to load' : 'The film failed to load'} message={error} />;

  const m = showRef.current;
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
      {phase === 'ready' && (
        <div className="bh-hud">
          <button type="button" className="bh-icon" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} title="Space">
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          {m && (
            <div className="bh-stations" role="group" aria-label="Stations">
              {m.STATION_NAMES.map((n, i) => (
                <button type="button" key={n} className={`bh-station${hud.station === i + 1 ? ' is-on' : ''}`} onClick={() => seek(m.STATION_START[i + 1])} title={`${i + 1}: ${n}`}>
                  {i + 1}
                </button>
              ))}
            </div>
          )}
          <span className="bh-hud__name">{m ? hud.name : `Scene ${hud.station} · ${hud.name}`}</span>
          <span className="bh-hud__time">{hud.t.toFixed(1)} s</span>
        </div>
      )}
    </div>
  );
}
