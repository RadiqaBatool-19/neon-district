// EXPORT: "The Chaiwala & the Camel" as an MP4 through the shared exporter (src/utils/videoExport.ts): 31 s at
// 30 fps (the 30-second film and the second the end card holds), the WebGL picture with the title and end cards
// drawn over it as they appear on the page, and the score through the same room reverb as playback.
import * as V from '../../utils/videoExport';
import { LOOP } from './audio';

export const FPS = 30;
export const FILM: V.Film = Object.freeze({ fps: FPS, frames: Math.round(LOOP * FPS) });
export const FILE_NAME = 'the-chaiwala-and-the-camel.mp4';

/** The two exports: the 16:9 film, and a 9:16 vertical one for YouTube Shorts / Reels. */
export type Format = 'wide' | 'vertical';
export const SIZES: Readonly<Record<Format, { width: number; height: number; name: string }>> = Object.freeze({
  wide: { width: 1920, height: 1080, name: FILE_NAME },
  vertical: { width: 1080, height: 1920, name: 'the-chaiwala-and-the-camel-vertical.mp4' },
});

/** The page's title card and end card opacity at film time t (the same curves as ChaiwalaPage). */
export const titleAlpha = (t: number) => Math.max(0, Math.min(1, (t - 0.4) / 0.8, (4.6 - t) / 0.8));
export const endAlpha = (t: number) => Math.max(0, Math.min(1, (t - 28.6) / 1.2));

const URDU = "'Noto Nastaliq Urdu', 'Segoe UI', Tahoma, serif";
const SERIF = 'Fraunces, Georgia, serif';
const UI = 'Inter, system-ui, sans-serif';
const INK = '#fff8ea';

/** Wait for the cards' fonts (up to 3 s), so the export matches the page. */
export async function cardFontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.race([
    Promise.all([document.fonts.load(`700 44px 'Noto Nastaliq Urdu'`), document.fonts.load(`600 58px Fraunces`), document.fonts.load(`500 15px Inter`)]).catch(() => undefined),
    new Promise((r) => setTimeout(r, 3000)),
  ]);
}

/** Text with the cards' soft warm shadow, letter-spaced if asked. */
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, font: string, spacing = 0) {
  ctx.font = font;
  ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(s, x, y);
  ctx.letterSpacing = '0px';
}

/** Draw the title and end cards for film time t onto a w×h frame (sizes as on a 1080-pixel page; in a tall frame
 * they scale to its width, and sit a little lower). */
export function drawCards(ctx: CanvasRenderingContext2D, t: number, w: number, h: number) {
  const u = Math.min(w, h) / 1080;
  const tall = h > w;
  const ta = titleAlpha(t);
  const ea = endAlpha(t);
  if (ta <= 0 && ea <= 0) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(60, 30, 10, 0.55)';
  ctx.shadowBlur = 18 * u;
  ctx.shadowOffsetY = 2 * u;
  ctx.fillStyle = INK;
  if (ta > 0) {
    ctx.globalAlpha = ta;
    let y = h * (tall ? 0.24 : 0.18) + 42 * u;
    ctx.direction = 'rtl';
    text(ctx, 'چائے والا', w / 2, y, `700 ${44 * u}px ${URDU}`);
    ctx.direction = 'ltr';
    y += 42 * u + 9 * u + 30 * u;
    text(ctx, 'The Chaiwala & the Camel', w / 2, y, `600 ${(tall ? 64 : 58) * u}px ${SERIF}`);
    y += 30 * u + 12 * u + 14 * u;
    ctx.globalAlpha = ta * 0.85;
    text(ctx, 'A MORNING IN OLD RAWALPINDI', w / 2, y, `500 ${15 * u}px ${UI}`, 3.3 * u);
  }
  if (ea > 0) {
    ctx.globalAlpha = ea;
    const s = 92 * u;
    const cy = h / 2 - 22 * u;
    ctx.shadowColor = 'rgba(80, 20, 10, 0.35)';
    ctx.shadowBlur = 40 * u;
    ctx.shadowOffsetY = 10 * u;
    ctx.fillStyle = '#c4362a';
    ctx.beginPath();
    ctx.roundRect(w / 2 - s / 2, cy - s / 2, s, s, 14 * u);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#fff3c4';
    ctx.direction = 'rtl';
    text(ctx, 'چائے', w / 2, cy + 4 * u, `700 ${30 * u}px ${URDU}`);
    ctx.direction = 'ltr';
    ctx.shadowColor = 'rgba(60, 30, 10, 0.55)';
    ctx.shadowBlur = 18 * u;
    ctx.fillStyle = INK;
    text(ctx, 'Every mesh, texture and note in this film is generated in code.', w / 2, cy + s / 2 + 18 * u + 10 * u, `500 ${14 * u}px ${UI}`);
  }
  ctx.restore();
}

export const checkMp4Support = (format: Format = 'wide') => V.checkMp4Support(FPS, undefined, SIZES[format]);
export const defaultTarget = (format: Format = 'wide') => V.defaultTarget({ fps: FPS, ...SIZES[format] });
export class ExportSession extends V.ExportSession {
  constructor(deps: V.ExportDeps) {
    super(deps, FILM);
  }
}
export { WIDTH, HEIGHT, browserCodecs, canStreamToDisk, saveBlob } from '../../utils/videoExport';
