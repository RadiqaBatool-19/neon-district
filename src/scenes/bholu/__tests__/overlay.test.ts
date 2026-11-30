import { describe, it, expect } from 'vitest';
import { FONT_STACK, drawOverlay, fontsReady, overlayState, type Heads } from '../overlay';
import { BUBBLES, CARDS, LYRICS } from '../lyrics';
import { DUR, REWIND } from '../score';
import { SHOTS } from '../film';

/** A recording stand-in for a 2D context: every method is a no-op that logs its name; measureText is width ∝ length. */
function fakeCtx() {
  const calls: { fn: string; args: unknown[] }[] = [];
  const state: Record<string, unknown> = { font: '10px sans-serif' };
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop === 'measureText') return (s: string) => ({ width: s.length * (parseFloat(String(target.font).split(' ')[1]) || 10) * 0.5 });
      if (prop in target) return target[prop];
      return (...args: unknown[]) => {
        calls.push({ fn: prop, args });
      };
    },
    set(target, prop: string, v) {
      target[prop] = v;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, state };
}
const HEADS: Heads = { munni: { x: 0.3, y: 0.3, visible: true }, bholu: { x: 0.6, y: 0.25, visible: true }, mithu: { x: 0.8, y: 0.2, visible: true } };

describe('overlay state', () => {
  it('hidden during rewind', () => {
    for (let t = REWIND.t0; t < REWIND.t1; t += 0.05) {
      const s = overlayState(t);
      expect(s.lyric).toBeNull();
      expect(s.bubbles).toEqual([]);
      expect(s.cards).toEqual([]);
    }
  });

  it('title card', () => {
    const c1 = SHOTS.find((s) => s.name === '1c')!;
    const mid = (c1.t0 + c1.t1) / 2;
    expect(overlayState(mid).cards.map((c) => c.c.kind)).toContain('title');
    expect(overlayState(mid).cards.find((c) => c.c.kind === 'title')!.alpha).toBeGreaterThan(0.9);
    for (let t = REWIND.t0; t < REWIND.t0 + 10; t += 0.1) expect(overlayState(t).cards.some((c) => c.c.kind === 'title')).toBe(false);
  });

  it('active word', () => {
    const w = LYRICS[0].words[2];
    expect(overlayState((w.t0 + w.t1) / 2).lyric!.active).toBe(2);
  });

  it('end card', () => {
    const end = overlayState(164.5).cards.find((c) => c.c.kind === 'end')!;
    expect(end.alpha).toBe(1);
    // and it holds to the last frame
    expect(overlayState(DUR - 1 / 30).cards.find((c) => c.c.kind === 'end')!.alpha).toBe(1);
  });

  it('every bubble and card shows (fully popped) in its middle, and is gone outside it', () => {
    for (const b of BUBBLES) {
      const mid = overlayState((b.t0 + b.t1) / 2).bubbles.find((x) => x.b === b)!;
      expect(mid.pop, b.text).toBeGreaterThan(0.99);
      expect(overlayState(b.t1 + 0.01).bubbles.some((x) => x.b === b)).toBe(false);
    }
    for (const c of CARDS) expect(overlayState((c.t0 + c.t1) / 2).cards.find((x) => x.c === c)!.alpha).toBeGreaterThan(0.99);
  });

  it('pure: the same t gives the same state whatever came before', () => {
    const a = JSON.stringify(overlayState(100.3));
    overlayState(12);
    overlayState(160);
    expect(JSON.stringify(overlayState(100.3))).toBe(a);
  });
});

describe('overlay drawing', () => {
  it('draws the karaoke line, bubbles (with icons) and cards without throwing, at any size', () => {
    for (const [w, h] of [[1920, 1080], [640, 360], [400, 700]] as const) {
      for (const t of [5.5, 18.5, 57.6, 160.5, 164.0]) {
        const { ctx, calls } = fakeCtx();
        drawOverlay(ctx, overlayState(t), HEADS, w, h);
        expect(calls.some((c) => c.fn === 'fillText'), `t=${t} ${w}x${h}`).toBe(true);
      }
    }
  });

  it('a speaker off screen still gets a bubble inside the frame', () => {
    const b = BUBBLES.find((x) => x.speaker === 'mithu')!;
    const t = (b.t0 + b.t1) / 2;
    for (const head of [{ x: -3, y: 0.5, visible: false }, { x: 2, y: -1, visible: false }, { x: NaN, y: NaN, visible: false }]) {
      const { ctx, calls } = fakeCtx();
      drawOverlay(ctx, overlayState(t), { ...HEADS, mithu: head }, 1920, 1080);
      const texts = calls.filter((c) => c.fn === 'fillText').map((c) => c.args as [string, number, number]);
      expect(texts.length).toBeGreaterThan(0);
      for (const [, x, y] of texts) {
        expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      }
    }
  });

  it('one shared font stack, and fontsReady resolves (false) where there is no document', async () => {
    expect(FONT_STACK.startsWith("'Baloo 2'")).toBe(true);
    await expect(fontsReady(10)).resolves.toBe(false);
  });
});

describe('overlay layout', () => {
  it('no karaoke line plays under the title or end card (both sit in the lower third)', () => {
    for (const c of CARDS.filter((x) => x.kind !== 'earlier')) {
      for (let t = c.t0; t < c.t1; t += 0.1) expect(overlayState(t).lyric, `${c.kind} t=${t}`).toBeNull();
    }
  });
});
