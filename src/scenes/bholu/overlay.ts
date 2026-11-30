// OVERLAY (spec §9): the 2D layer over the picture — karaoke captions, comic speech bubbles, the title, "Earlier
// that morning…" and end cards. overlayState(t) is a pure function of film time; drawOverlay paints a state onto a
// canvas of any size (the preview's, or the export's 1920×1080 frame), so what you see is what is exported.
//
// - Nothing shows during the rewind (the picture runs backwards; the overlay never does).
// - Karaoke: bottom centre, one line at a time; sung words white, the active word marigold, words to come dimmer.
// - Bubbles pop in above the speaker's head (Engine.heads(), screen 0…1), clamped inside the frame; a speaker off
//   screen gets the bubble at the nearest frame edge.
// - Text is Baloo 2 with a dark soft outline. FONT_STACK and fontsReady() are shared with the page and the export
//   (R8): both wait for the font (up to 3 s), and if it fails both fall back to the same stack.
import { DUR, REWIND } from './score';
import { BUBBLES, CARDS, lyricAt, type Bubble, type Card, type Speaker } from './lyrics';

// ============================================================================================ fonts

export const FONT_STACK = "'Baloo 2', 'Nunito', 'Trebuchet MS', 'Segoe UI', system-ui, sans-serif";
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;800&display=swap';

let fontsPromise: Promise<boolean> | null = null;
/**
 * Load Baloo 2 (once) and wait for it, up to `timeoutMs`. Resolves true if it is ready, false if it timed out or
 * failed (the overlay then draws in the fallback of FONT_STACK, the same in the preview and the export).
 */
export function fontsReady(timeoutMs = 3000): Promise<boolean> {
  if (typeof document === 'undefined' || !document.fonts) return Promise.resolve(false);
  if (fontsPromise) return fontsPromise;
  // the stylesheet must define the @font-face before document.fonts.load can find it
  let link = document.querySelector<HTMLLinkElement>(`link[href="${FONT_CSS}"]`);
  const sheet = new Promise<void>((res) => {
    if (link?.sheet) return res();
    if (!link) {
      link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = FONT_CSS;
      document.head.appendChild(link);
    }
    link.addEventListener('load', () => res(), { once: true });
    link.addEventListener('error', () => res(), { once: true });
  });
  const load = sheet.then(() => Promise.all([document.fonts.load(`800 48px 'Baloo 2'`), document.fonts.load(`600 48px 'Baloo 2'`)])).then(
    (r) => r.every((faces) => faces.length > 0),
    () => false,
  );
  const timeout = new Promise<boolean>((res) => setTimeout(() => res(false), timeoutMs));
  fontsPromise = Promise.race([load, timeout]);
  return fontsPromise;
}

// ============================================================================================ state

export interface OverlayState {
  lyric: { words: string[]; active: number; fade: number } | null;
  bubbles: { b: Bubble; pop: number }[];
  cards: { c: Card; alpha: number }[];
}

/** Ease-in / ease-out length, seconds. */
const EASE = 0.2;
const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};
/** 0 → 1 over EASE after t0, 1 → 0 over EASE before t1 (no fade-out at the very end of the film). */
const window01 = (t: number, t0: number, t1: number) => smooth((t - t0) / EASE) * (t1 >= DUR ? 1 : smooth((t1 - t) / EASE));

/** What the overlay shows at film time t. Pure. */
export function overlayState(t: number): OverlayState {
  if (t >= REWIND.t0 && t < REWIND.t1) return { lyric: null, bubbles: [], cards: [] };
  const la = lyricAt(t);
  const lyric = la ? { words: la.line.words.map((w) => w.text), active: la.word, fade: window01(t, la.line.t0, la.line.t1) } : null;
  const bubbles = BUBBLES.filter((b) => t >= b.t0 && t < b.t1).map((b) => ({ b, pop: window01(t, b.t0, b.t1) }));
  const cards = CARDS.filter((c) => t >= c.t0 && t < c.t1).map((c) => ({ c, alpha: window01(t, c.t0, c.t1) }));
  return { lyric, bubbles, cards };
}

// ============================================================================================ drawing

export type Heads = Record<Speaker, { x: number; y: number; visible: boolean }>;

const INK = 'rgba(42, 24, 12, 0.88)';
const MARIGOLD = '#ffb627';
const EDGE: Record<Speaker, string> = { munni: '#e8577e', bholu: '#3b4a6b', mithu: '#3fa34d' };

/** easeOutBack for the bubble pop: a little overshoot. */
const popScale = (k: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = Math.min(1, Math.max(0, k));
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

function font(ctx: CanvasRenderingContext2D, weight: number, px: number) {
  ctx.font = `${weight} ${px}px ${FONT_STACK}`;
}

/** Fill text with a dark soft outline (a wide round stroke under the fill). */
function outlined(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, u: number, width = 10) {
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.strokeStyle = INK;
  ctx.lineWidth = width * u;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** Split text into lines no wider than maxW. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxW) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawLyric(ctx: CanvasRenderingContext2D, l: NonNullable<OverlayState['lyric']>, w: number, h: number, u: number) {
  if (l.fade <= 0) return;
  const px = 54 * u;
  font(ctx, 800, px);
  const space = ctx.measureText(' ').width;
  const widths = l.words.map((wd) => ctx.measureText(wd).width);
  const total = widths.reduce((a, b) => a + b, 0) + space * (l.words.length - 1);
  // shrink to fit a narrow frame
  const fit = Math.min(1, (w * 0.9) / total);
  ctx.save();
  ctx.globalAlpha = l.fade;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const y = h - 78 * u;
  ctx.translate(w / 2, y);
  ctx.scale(fit, fit);
  let x = -total / 2;
  l.words.forEach((wd, i) => {
    const active = i === l.active;
    const fill = i < l.active ? '#ffffff' : active ? MARIGOLD : 'rgba(255, 255, 255, 0.62)';
    if (active) {
      ctx.save();
      ctx.translate(x + widths[i] / 2, -px * 0.32);
      ctx.scale(1.08, 1.08);
      outlined(ctx, wd, -widths[i] / 2, px * 0.32, fill, u, 11);
      ctx.restore();
    } else outlined(ctx, wd, x, 0, fill, u, 10);
    x += widths[i] + space;
  });
  ctx.restore();
}

/** Small vector icons for the reminder bubble. */
function icon(ctx: CanvasRenderingContext2D, kind: 'sun' | 'moon' | 'timer', cx: number, cy: number, r: number) {
  ctx.save();
  ctx.lineWidth = r * 0.22;
  ctx.lineCap = 'round';
  if (kind === 'sun') {
    ctx.fillStyle = '#ffb627';
    ctx.strokeStyle = '#f08c00';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.66, cy + Math.sin(a) * r * 0.66);
      ctx.lineTo(cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95);
      ctx.stroke();
    }
  } else if (kind === 'moon') {
    ctx.fillStyle = '#5b6fd6';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.38, cy - r * 0.22, r * 0.66, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
  } else {
    ctx.strokeStyle = '#2f3b52';
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.08, r * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.2, cy - r * 0.9);
    ctx.lineTo(cx + r * 0.2, cy - r * 0.9);
    ctx.stroke();
    // two minutes: the hand two-thirds of the way round, a filled wedge behind it
    ctx.fillStyle = 'rgba(63, 163, 77, 0.55)';
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.08);
    ctx.arc(cx, cy + r * 0.08, r * 0.6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (2 / 3));
    ctx.closePath();
    ctx.fill();
    font(ctx, 800, r * 0.62);
    ctx.fillStyle = '#2f3b52';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('2', cx, cy + r * 0.1);
  }
  ctx.restore();
}

function drawBubble(ctx: CanvasRenderingContext2D, b: Bubble, pop: number, head: { x: number; y: number; visible: boolean } | undefined, w: number, h: number, u: number) {
  if (pop <= 0) return;
  const px = 38 * u;
  font(ctx, 800, px);
  const lines = wrap(ctx, b.text, Math.min(560 * u, w * 0.7));
  const lh = px * 1.15;
  const iconR = 26 * u;
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const pad = 22 * u;
  const bw = Math.max(textW, b.icons ? b.icons.length * iconR * 2.6 : 0) + pad * 2;
  const bh = lines.length * lh + pad * 2 + (b.icons ? iconR * 2.4 : 0);
  // the head on screen (clamped to the frame edge when off screen or unknown)
  const m = 24 * u;
  const hx = Math.min(w - m, Math.max(m, (Number.isFinite(head?.x) ? head!.x : 0.5) * w));
  const hy = Math.min(h - m, Math.max(m, (Number.isFinite(head?.y) ? head!.y : 0.15) * h));
  // the bubble sits above the head, kept inside the frame
  let cx = hx;
  let cy = hy - 40 * u - bh / 2;
  if (cy - bh / 2 < m) cy = hy + 40 * u + bh / 2; // no room above: below the head
  cx = Math.min(w - m - bw / 2, Math.max(m + bw / 2, cx));
  cy = Math.min(h - m - bh / 2 - 120 * u, Math.max(m + bh / 2, cy)); // and clear of the karaoke line
  const s = popScale(pop);
  ctx.save();
  ctx.globalAlpha = Math.min(1, pop * 1.5);
  ctx.translate(hx, hy);
  ctx.scale(s, s);
  ctx.translate(-hx, -hy);
  // the tail, toward the head
  const tx = Math.min(cx + bw / 2 - 30 * u, Math.max(cx - bw / 2 + 30 * u, hx));
  const below = cy > hy;
  const ty = below ? cy - bh / 2 : cy + bh / 2;
  ctx.fillStyle = '#fffdf7';
  ctx.strokeStyle = EDGE[b.speaker];
  ctx.lineWidth = 5 * u;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
  ctx.shadowBlur = 14 * u;
  ctx.shadowOffsetY = 4 * u;
  roundRect(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 26 * u);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(tx - 16 * u, ty);
  ctx.lineTo(hx + (tx - hx) * 0.35, below ? hy + 10 * u : hy - 10 * u);
  ctx.lineTo(tx + 16 * u, ty);
  ctx.fill();
  ctx.stroke();
  // cover the seam where the tail meets the bubble
  ctx.fillRect(tx - 13 * u, below ? ty : ty - 4 * u, 26 * u, 4 * u);
  ctx.fillStyle = '#2a1a0e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  font(ctx, 800, px);
  lines.forEach((l, i) => ctx.fillText(l, cx, cy - bh / 2 + pad + lh * (i + 0.5)));
  if (b.icons) {
    const y = cy + bh / 2 - pad - iconR;
    b.icons.forEach((k, i) => icon(ctx, k, cx + (i - (b.icons!.length - 1) / 2) * iconR * 2.6, y, iconR));
  }
  ctx.restore();
}

function drawCard(ctx: CanvasRenderingContext2D, c: Card, alpha: number, w: number, h: number, u: number) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (c.kind === 'earlier') {
    // a lower-third caption
    font(ctx, 700, 46 * u);
    outlined(ctx, c.text, w / 2, h - 150 * u, '#fff6df', u, 10);
  } else {
    // title and end: a big wobbly-cheerful card, popping in
    const big = c.kind === 'title' ? 92 : 104;
    const s = 0.85 + 0.15 * popScale(alpha);
    // both sit in the lower third, under the faces and their bubbles (1c: Munni's double-take; 12d: the lean-in);
    // no line is sung under either
    const y = h * 0.8;
    ctx.translate(w / 2, y);
    ctx.scale(s, s);
    font(ctx, 800, big * u);
    const tw = Math.min(ctx.measureText(c.text).width, w * 0.86);
    const fit = Math.min(1, (w * 0.86) / ctx.measureText(c.text).width);
    ctx.scale(fit, fit);
    ctx.fillStyle = c.kind === 'title' ? 'rgba(255, 182, 39, 0.92)' : 'rgba(232, 87, 126, 0.92)';
    roundRect(ctx, -tw / fit / 2 - 46 * u, -big * u * 0.78, tw / fit + 92 * u, big * u * 1.56, 40 * u);
    ctx.fill();
    ctx.lineWidth = 6 * u;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    outlined(ctx, c.text, 0, big * u * 0.06, '#ffffff', u, 12);
  }
  ctx.restore();
}

/** Paint the overlay state onto a w×h canvas (clears nothing: draw it over the picture). */
export function drawOverlay(ctx: CanvasRenderingContext2D, s: OverlayState, heads: Heads, w: number, h: number): void {
  const u = h / 1080;
  for (const { c, alpha } of s.cards) drawCard(ctx, c, alpha, w, h, u);
  for (const { b, pop } of s.bubbles) drawBubble(ctx, b, pop, heads[b.speaker], w, h, u);
  if (s.lyric) drawLyric(ctx, s.lyric, w, h, u);
}

// ============================================================================================ layout

/**
 * The largest `aspect` rectangle centred inside a w×h box (letterbox or pillarbox): the stage both canvases fill,
 * so the captions and bubbles sit in the preview where they will sit in the 16:9 export.
 */
export function fitRect(w: number, h: number, aspect = 16 / 9): { x: number; y: number; w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { x: 0, y: 0, w: 0, h: 0 };
  if (w / h > aspect) {
    const fw = h * aspect;
    return { x: (w - fw) / 2, y: 0, w: fw, h };
  }
  const fh = w / aspect;
  return { x: 0, y: (h - fh) / 2, w, h: fh };
}
