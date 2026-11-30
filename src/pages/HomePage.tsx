import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { SiteNav } from '../components/shared/SiteNav';
import '../styles/home.css';

/** Bholu by the village pond, grinning, a bubble rising (SVG, no WebGL) for the Bholu card. */
function BholuPreview() {
  return (
    <svg className="home-preview__svg" viewBox="0 0 380 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="bh-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fd0f2" />
          <stop offset="1" stopColor="#fbe9c4" />
        </linearGradient>
      </defs>
      <rect width="380" height="260" fill="url(#bh-sky)" />
      <path d="M40 120 A 140 140 0 0 1 320 120" stroke="#ff6fa8" strokeWidth="7" fill="none" opacity="0.55" />
      <path d="M52 120 A 128 128 0 0 1 308 120" stroke="#ffb627" strokeWidth="7" fill="none" opacity="0.55" />
      <path d="M64 120 A 116 116 0 0 1 296 120" stroke="#7cc96e" strokeWidth="7" fill="none" opacity="0.55" />
      <rect y="132" width="380" height="18" fill="#e7c64a" />
      <ellipse cx="190" cy="196" rx="210" ry="58" fill="#7cc3c9" />
      <rect y="214" width="380" height="46" fill="#c99a6b" />
      {[60, 92, 290, 322].map((x, i) => (
        <ellipse key={i} cx={x} cy={196 + (i % 2) * 6} rx="14" ry="5" fill="#5aa35d" />
      ))}
      {/* Bholu */}
      <g transform="translate(190 150)">
        <path d="M-58 -34 Q -96 -52 -88 -12 Q -74 -26 -48 -22 Z" fill="#6f5a48" />
        <path d="M58 -34 Q 96 -52 88 -12 Q 74 -26 48 -22 Z" fill="#6f5a48" />
        <ellipse cx="0" cy="46" rx="62" ry="40" fill="#1f2a42" />
        <ellipse cx="0" cy="0" rx="54" ry="46" fill="#26324d" />
        <ellipse cx="-60" cy="-2" rx="16" ry="8" fill="#26324d" />
        <ellipse cx="60" cy="-2" rx="16" ry="8" fill="#26324d" />
        <ellipse cx="0" cy="22" rx="36" ry="22" fill="#3a3f4f" />
        <circle cx="-20" cy="-12" r="11" fill="#fff" />
        <circle cx="20" cy="-12" r="11" fill="#fff" />
        <circle cx="-18" cy="-11" r="5" fill="#2a1a0e" />
        <circle cx="22" cy="-11" r="5" fill="#2a1a0e" />
        <path d="M-24 26 Q 0 46 24 26 Z" fill="#fffaf0" stroke="#2a1a0e" strokeWidth="2" />
        <path d="M-28 -60 l 6 10 l 6 -10 l 6 10" stroke="#fff6a8" strokeWidth="2.5" fill="none" />
      </g>
      {[[262, 98, 9], [276, 72, 6], [252, 60, 4]].map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill="#ffffff" opacity="0.8" stroke="#bfe6f5" />
      ))}
    </svg>
  );
}

/** Neon skyline illustration (SVG, no WebGL) for the Cyberpunk card. */
function CyberPreview() {
  const towers = [
    [18, 120, 24], [46, 160, 30], [80, 90, 22], [106, 200, 34], [146, 130, 26], [176, 230, 28], [208, 150, 30], [242, 185, 24], [270, 110, 30], [304, 170, 26], [334, 95, 34],
  ];
  return (
    <svg className="home-preview__svg" viewBox="0 0 380 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="cp-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#06061a" />
          <stop offset="0.65" stopColor="#24103d" />
          <stop offset="1" stopColor="#45205a" />
        </linearGradient>
        <pattern id="cp-win" width="6" height="8" patternUnits="userSpaceOnUse">
          <rect width="6" height="8" fill="#0a0d1a" />
          <rect x="1.5" y="2" width="3" height="3.5" fill="#8fd8ff" opacity="0.55" />
        </pattern>
        <pattern id="cp-win2" width="6" height="8" patternUnits="userSpaceOnUse">
          <rect width="6" height="8" fill="#0d0a16" />
          <rect x="1.5" y="2" width="3" height="3.5" fill="#ff9be6" opacity="0.4" />
        </pattern>
        <filter id="cp-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
      </defs>
      <rect width="380" height="260" fill="url(#cp-sky)" />
      {Array.from({ length: 40 }, (_, i) => (
        <circle key={i} cx={(i * 97) % 380} cy={(i * 53) % 110} r={i % 5 === 0 ? 0.9 : 0.5} fill="#cfe0ff" opacity={0.5} />
      ))}
      {towers.map(([x, h, w], i) => (
        <g key={i}>
          <rect x={x} y={260 - h} width={w} height={h} fill={i % 3 === 1 ? 'url(#cp-win2)' : 'url(#cp-win)'} />
          <rect x={x} y={260 - h} width={w} height="2" fill={i % 3 === 1 ? '#ff2bd6' : '#3ef0ff'} filter="url(#cp-glow)" />
          <rect x={x} y={260 - h} width={w} height="1.2" fill={i % 3 === 1 ? '#ff7be6' : '#9ff7ff'} />
        </g>
      ))}
      <path d="M0 214 C 90 200, 160 222, 380 206" stroke="#3ef0ff" strokeWidth="2" fill="none" filter="url(#cp-glow)" />
      <path d="M0 214 C 90 200, 160 222, 380 206" stroke="#bff9ff" strokeWidth="0.8" fill="none" />
      <rect x="114" y="120" width="10" height="34" fill="#ff2bd6" opacity="0.9" filter="url(#cp-glow)" />
      <rect x="114" y="120" width="10" height="34" fill="#ff7be6" />
      <rect x="0" y="246" width="380" height="14" fill="#07070f" />
    </svg>
  );
}

/** Isometric block-model illustration for the Digital Twin card. */
function TwinPreview() {
  const iso = (x: number, y: number, z: number) => [190 + (x - y) * 0.87, 150 + (x + y) * 0.5 - z] as const;
  const box = (x: number, y: number, w: number, d: number, h: number, fill: string, key: string) => {
    const p = (a: number, b: number, c: number) => iso(a, b, c).join(',');
    return (
      <g key={key}>
        <polygon points={`${p(x, y + d, 0)} ${p(x + w, y + d, 0)} ${p(x + w, y + d, h)} ${p(x, y + d, h)}`} fill={fill} stroke="#64748b" strokeWidth="0.4" />
        <polygon points={`${p(x + w, y, 0)} ${p(x + w, y + d, 0)} ${p(x + w, y + d, h)} ${p(x + w, y, h)}`} fill={fill} opacity="0.78" stroke="#64748b" strokeWidth="0.4" />
        <polygon points={`${p(x, y, h)} ${p(x + w, y, h)} ${p(x + w, y + d, h)} ${p(x, y + d, h)}`} fill="#f8fafc" stroke="#64748b" strokeWidth="0.4" />
      </g>
    );
  };
  const tile = [iso(-90, -90, 0), iso(90, -90, 0), iso(90, 90, 0), iso(-90, 90, 0)].map((p) => p.join(',')).join(' ');
  const blocks: [number, number, number, number, number, string][] = [
    [-80, -80, 22, 18, 10, '#e3d6bf'], [-52, -80, 18, 16, 8, '#e3d6bf'], [-28, -78, 20, 18, 12, '#dfe3ea'], [-80, -50, 18, 20, 9, '#e3d6bf'],
    [-54, -48, 22, 16, 11, '#dfe3ea'], [10, -80, 26, 22, 14, '#dfe3ea'], [44, -76, 20, 18, 10, '#e3d6bf'], [-78, 20, 70, 50, 22, '#cbd5e1'],
    [-70, 26, 14, 14, 92, '#93b4e0'], [-48, 26, 14, 14, 92, '#93b4e0'], [-26, 26, 14, 14, 92, '#93b4e0'], [10, 20, 46, 34, 4, '#f2c38b'],
  ];
  return (
    <svg className="home-preview__svg" viewBox="0 0 380 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="380" height="260" fill="#e8ecf1" />
      {Array.from({ length: 14 }, (_, i) => (
        <line key={i} x1={i * 30} y1="0" x2={i * 30 - 150} y2="260" stroke="#d4dae2" strokeWidth="0.6" />
      ))}
      <polygon points={tile} fill="#f1f1ec" stroke="#94a3b8" strokeWidth="0.8" />
      <polyline points={[iso(-90, 8, 0), iso(90, 8, 0)].map((p) => p.join(',')).join(' ')} stroke="#ffffff" strokeWidth="7" />
      <polyline points={[iso(0, -90, 0), iso(0, 90, 0)].map((p) => p.join(',')).join(' ')} stroke="#ffffff" strokeWidth="5" />
      <polygon points={[iso(60, 30, 0), iso(88, 30, 0), iso(88, 88, 0), iso(60, 88, 0)].map((p) => p.join(',')).join(' ')} fill="#cfe6c3" />
      {blocks.map(([x, y, w, d, h, c], i) => box(x, y, w, d, h, c, `b${i}`))}
      <polyline points={[iso(-60, -20, 2), iso(40, -20, 2)].map((p) => p.join(',')).join(' ')} stroke="#1d4ed8" strokeWidth="1.6" strokeDasharray="4 2" />
      <circle cx={iso(-60, -20, 2)[0]} cy={iso(-60, -20, 2)[1]} r="2.6" fill="#1d4ed8" />
      <circle cx={iso(40, -20, 2)[0]} cy={iso(40, -20, 2)[1]} r="2.6" fill="#1d4ed8" />
      <rect x={iso(-10, -20, 2)[0] - 22} y={iso(-10, -20, 2)[1] - 18} width="44" height="13" rx="3" fill="#0f172a" />
      <text x={iso(-10, -20, 2)[0]} y={iso(-10, -20, 2)[1] - 8.8} textAnchor="middle" fontSize="7.5" fill="#fff" fontFamily="Inter, sans-serif" fontWeight="600">
        362.9 m
      </text>
    </svg>
  );
}

/** Sunrise down a bazaar street, a camel carrying a chai stall, steam writing a tune (SVG, no WebGL). */
function ChaiPreview() {
  const steam = Array.from({ length: 40 }, (_, i) => {
    const x = 196 + i * 4.2;
    const y = 104 - [0, 6, 10, 14, 10, 18, 22, 16, 12, 8][Math.floor(i / 4)] - Math.sin(i * 0.7) * 2;
    return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg className="home-preview__svg" viewBox="0 0 380 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="cw-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6f8fc0" />
          <stop offset="0.55" stopColor="#f2c49a" />
          <stop offset="1" stopColor="#f6d9b4" />
        </linearGradient>
        <radialGradient id="cw-sun" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fff6dc" />
          <stop offset="0.35" stopColor="#ffd9a0" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffb070" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="380" height="260" fill="url(#cw-sky)" />
      <circle cx="300" cy="150" r="70" fill="url(#cw-sun)" />
      <circle cx="300" cy="150" r="13" fill="#fff4dc" />
      <polygon points="0,40 120,96 120,196 0,236" fill="#d9a7a0" />
      <polygon points="0,40 120,96 120,108 0,64" fill="#c48f88" />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={14 + i * 26} y={92 + i * 12} width="12" height={22 - i * 3} fill="#2a3440" transform={`skewY(${24 - i * 2})`} opacity="0.85" />
      ))}
      <polygon points="380,60 330,112 330,196 380,236" fill="#a9c9c0" opacity="0.9" />
      <polygon points="120,196 330,196 380,260 0,260" fill="#c79a74" />
      <path d="M0 236 L120 196 M380 236 L330 196" stroke="#a07a5a" strokeWidth="2" />
      <path d="M20 54 Q 190 120 360 70" stroke="#26262a" strokeWidth="1" fill="none" />
      <path d="M10 70 Q 200 130 370 84" stroke="#26262a" strokeWidth="0.8" fill="none" />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <polygon key={i} points={`${40 + i * 34},${78 + Math.sin(i * 0.9) * 4 + i * 2} ${50 + i * 34},${79 + i * 2} ${45 + i * 34},${90 + i * 2}`} fill={['#cf3a2b', '#f2c232', '#2f9a63', '#2f6db5', '#e46f8f'][i % 5]} />
      ))}
      {/* camel */}
      <g fill="#c99a62">
        <ellipse cx="200" cy="170" rx="38" ry="17" />
        <ellipse cx="200" cy="156" rx="18" ry="13" fill="#b48552" />
        <path d="M232 166 Q 246 176 250 158 Q 254 140 262 138 L 270 140 Q 272 146 264 148 Q 258 150 256 164 Q 252 184 234 178 Z" />
        <rect x="174" y="180" width="5" height="34" rx="2" />
        <rect x="186" y="180" width="5" height="34" rx="2" />
        <rect x="210" y="180" width="5" height="34" rx="2" />
        <rect x="222" y="180" width="5" height="34" rx="2" />
      </g>
      <path d="M170 160 Q 200 140 230 160 L 228 176 Q 200 168 172 176 Z" fill="#cf3a2b" />
      <path d="M172 170 Q 200 162 228 170" stroke="#f2c232" strokeWidth="2" fill="none" />
      <rect x="178" y="138" width="44" height="3" fill="#8a5a35" />
      <rect x="180" y="108" width="2" height="30" fill="#8a5a35" />
      <rect x="218" y="108" width="2" height="30" fill="#8a5a35" />
      <path d="M174 110 Q 200 100 226 110 L 226 114 L 174 114 Z" fill="#2f9a63" />
      <circle cx="196" cy="130" r="5" fill="#f2ebdb" />
      <path d="M190 138 Q 196 126 202 138 Z" fill="#6b2430" />
      <circle cx="207" cy="135" r="3" fill="#d4a53f" />
      <path d={steam} stroke="#fffaf0" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.85" />
    </svg>
  );
}

export default function HomePage() {
  useEffect(() => {
    document.title = 'NEON DISTRICT · Three 3D experiences';
  }, []);

  return (
    <div className="home">
      <header className="home__header">
        <span className="home__wordmark">
          NEON <b>DISTRICT</b>
        </span>
        <SiteNav variant="dark" />
      </header>

      <main className="home__main">
        <section className="home__intro">
          <p className="home__eyebrow">Three independent WebGL projects</p>
          <h1>
            One cinematic city of the future.
            <br />
            <span>One measurable model of a real one.</span>
          </h1>
          <p className="home__lede">Each experience runs its own scene, data pipeline and interface, and loads only when you open it.</p>
        </section>

        <div className="home__grid">
          <Link to="/cyberpunk-city" className="home-card home-card--cyber">
            <div className="home-preview">
              <CyberPreview />
              <span className="home-card__tag">Procedural · Fictional</span>
            </div>
            <div className="home-card__body">
              <div className="home-card__index">01</div>
              <h2>Cyberpunk City Explorer</h2>
              <p>A procedurally generated night city of neon, rain and elevated highways. Fly through five districts, inspect towers and switch on simulated data lenses.</p>
              <ul>
                <li>Instanced procedural architecture</li>
                <li>Bloom, fog, rain & living traffic</li>
                <li>Cinematic camera & intro</li>
              </ul>
              <span className="home-card__cta">
                Enter the city <ArrowUpRight size={16} />
              </span>
            </div>
          </Link>

          <Link to="/digital-twin" className="home-card home-card--twin">
            <div className="home-preview">
              <TwinPreview />
              <span className="home-card__tag">OpenStreetMap · Copernicus DEM</span>
            </div>
            <div className="home-card__body">
              <div className="home-card__index">02</div>
              <h2>Interactive 3D Digital Twin</h2>
              <p>Blue Area West, Islamabad, built from a real OpenStreetMap extract prepared in QGIS and draped on terrain. Inspect buildings and roads, filter, and measure.</p>
              <ul>
                <li>GeoJSON pipeline · shared regional origin</li>
                <li>Recorded vs. estimated heights, clearly marked</li>
                <li>Ellipsoidal distance, area & elevation tools</li>
              </ul>
              <span className="home-card__cta">
                Open the twin <ArrowUpRight size={16} />
              </span>
            </div>
          </Link>
          <Link to="/chaiwala" className="home-card home-card--chai">
            <div className="home-preview">
              <ChaiPreview />
              <span className="home-card__tag">Procedural film · Score-driven</span>
            </div>
            <div className="home-card__body">
              <div className="home-card__index">03</div>
              <h2>The Chaiwala &amp; the Camel</h2>
              <p>A 30-second film that plays live in the browser: an old chaiwala rides his decorated camel into a Rawalpindi bazaar at dawn and pours chai from height for the street. One score drives both the music and the picture.</p>
              <ul>
                <li>Tabla, bansuri, tanpura &amp; bells synthesised in code</li>
                <li>Every pour lands on a tabla accent; the steam traces the melody</li>
                <li>Rigged characters, shot list cut on the bar lines</li>
              </ul>
              <span className="home-card__cta">
                Watch the film <ArrowUpRight size={16} />
              </span>
            </div>
          </Link>
          <Link to="/bholu" className="home-card home-card--chai home-card--bholu">
            <div className="home-preview">
              <BholuPreview />
              <span className="home-card__tag">Kids' song film · Sing-along</span>
            </div>
            <div className="home-card__body">
              <div className="home-card__index">04</div>
              <h2>Bholu's Big Stinky Yawn</h2>
              <p>A 2:45 sing-along about brushing your teeth. Bholu the water buffalo would rather hide in the pond, until Munni and Mithu the parrot dentist get him brushing. Karaoke captions follow every word of the song.</p>
              <ul>
                <li>Flute, marimba, harmonium &amp; dholak synthesised in code</li>
                <li>Clay-toy characters, all made from code, acted on the beat</li>
                <li>Drop in a sung vocal track; download the singer's guide</li>
              </ul>
              <span className="home-card__cta">
                Watch the film <ArrowUpRight size={16} />
              </span>
            </div>
          </Link>
        </div>
      </main>

      <footer className="home__footer">
        <span>Built with React, Three.js & React Three Fiber.</span>
        <span>
          Twin data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL) · Copernicus DEM GLO-30. Metrics in both experiences are simulated unless stated otherwise.
        </span>
      </footer>
    </div>
  );
}
