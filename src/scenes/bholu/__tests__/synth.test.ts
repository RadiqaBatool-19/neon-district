import { describe, it, expect } from 'vitest';
import { synth, renderLead } from '../synth';
import { renderGuide, clickTrack } from '../guide';
import { B, DUR, SCENES } from '../score';

const SR = 8000;
const peak = (a: Float32Array, i0 = 0, i1 = a.length) => {
  let m = 0;
  for (let i = Math.max(0, i0); i < Math.min(a.length, i1); i++) m = Math.max(m, Math.abs(a[i]));
  return m;
};

describe('synth', () => {
  const s = synth(SR);

  it('synth length & silence', () => {
    expect(s.SR).toBe(SR);
    for (const st of [s.music, s.sfx]) {
      for (const ch of [st.L, st.R]) {
        expect(ch.length).toBe(1320000);
        expect(peak(ch, ch.length - 0.1 * SR)).toBeLessThan(1e-3);
      }
    }
    expect(Math.max(peak(s.music.L), peak(s.music.R))).toBeGreaterThan(0.1);
    expect(Math.max(peak(s.sfx.L), peak(s.sfx.R))).toBeGreaterThan(0.1);
  }, 60000);

  it('synth deterministic', () => {
    const t = synth(SR);
    for (const k of ['music', 'sfx'] as const) {
      for (const c of ['L', 'R'] as const) {
        const a = new Uint32Array(t[k][c].buffer);
        const b = new Uint32Array(s[k][c].buffer);
        let same = a.length === b.length;
        for (let i = 0; same && i < a.length; i++) same = a[i] === b[i];
        expect(same).toBe(true);
      }
    }
  }, 60000);
});

describe('renderGuide', () => {
  it('is film length with a click within 5 ms of every bar in scene 3', () => {
    const g = renderGuide(SR);
    expect(g.L.length).toBe(DUR * SR);
    expect(g.R.length).toBe(DUR * SR);
    const c = clickTrack(SR);
    const sc = SCENES[2];
    for (let n = sc.bar0; n < sc.bar1; n++) {
      const i = Math.round(B(n) * SR);
      expect(peak(c, i - 0.005 * SR, i + 0.005 * SR + 1)).toBeGreaterThan(0.1);
      // and silent between beats
      const j = Math.round(B(n, 0.5) * SR);
      expect(peak(c, j - 0.005 * SR, j + 0.005 * SR)).toBeLessThan(1e-3);
    }
    // the guide is the lead plus the clicks
    const lead = renderLead(SR, 0.5);
    for (const i of [Math.round(B(7) * SR) + 3, Math.round(B(30, 1.3) * SR)]) expect(g.L[i]).toBeCloseTo(lead.L[i] + c[i], 5);
  }, 60000);
});
