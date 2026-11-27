// GUIDE: the singer's guide track (spec 7.1): the melody, a one-bar count-in before the first
// sung line and a click on every beat, exactly the film's length and tempo, aligned to t = 0.
import { BAR, BEAT, BARS, DUR, SUNG } from './score';
import { renderLead } from './synth';
import type { Stereo } from './mix';

/** Instrumental lead notes are kept, quieter, so the singer hears where the gaps are filled. */
const FILL_GAIN = 0.5;

/** The click alone (mono): a tick on every beat, accented on the downbeat, louder and higher
 * through the count-in bar. */
export function clickTrack(SR: number): Float32Array {
  const N = Math.round(DUR * SR);
  const out = new Float32Array(N);
  const countBar = Math.floor(SUNG[0].t / BAR + 1e-9) - 1;
  const len = Math.floor(0.04 * SR);
  for (let b = 0; b < BARS * 4; b++) {
    const bar = Math.floor(b / 4);
    const down = b % 4 === 0;
    const count = bar === countBar;
    const f = count ? (down ? 2400 : 1900) : down ? 1600 : 1200;
    const a = count ? 0.6 : down ? 0.35 : 0.25;
    const i0 = Math.round(b * BEAT * SR);
    for (let i = 0; i < len && i0 + i < N; i++) {
      const t = i / SR;
      const tail = Math.min(1, (len - i) / (0.01 * SR));
      out[i0 + i] += Math.sin(2 * Math.PI * f * t + Math.PI / 2) * Math.exp(-t / 0.006) * tail * a;
    }
  }
  return out;
}

export function renderGuide(SR: number): Stereo {
  const lead = renderLead(SR, FILL_GAIN);
  const c = clickTrack(SR);
  for (let i = 0; i < c.length; i++) {
    lead.L[i] += c[i];
    lead.R[i] += c[i];
  }
  return lead;
}
