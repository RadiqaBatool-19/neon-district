import { describe, it, expect } from 'vitest';
import { SONG_CLIP_TEXTS, TARGET_RMS, VOCAL_CUES, placeVocals, voicedRange, type VocalCue } from '../vocals';
import { BUBBLES, LYRICS } from '../lyrics';
import { DUR, REWIND } from '../score';

const SR = 8000;
/** A test clip: `pad` s of silence, `len` s of a tone at amplitude amp, `pad` s of silence. */
function clip(len: number, amp: number, pad = 0.3): Float32Array {
  const p = Math.round(pad * SR);
  const x = new Float32Array(Math.round(len * SR) + 2 * p);
  for (let i = 0; i < Math.round(len * SR); i++) x[p + i] = amp * Math.sin((2 * Math.PI * 220 * i) / SR);
  return x;
}

describe('built-in vocals', () => {
  it('places the voiced part at voiceAt, trimming the silence before it', () => {
    const cue: VocalCue = { file: 'x', who: 'munni', text: 'x', voiceAt: 10, until: 20 };
    const out = placeVocals([clip(1, 0.5)], [cue], SR, 30);
    const { a, b } = voicedRange(out.L);
    expect(Math.abs(a / SR - 10)).toBeLessThan(0.02);
    expect(Math.abs(b / SR - 11)).toBeLessThan(0.05);
    expect(out.R).toEqual(out.L);
  });

  it('evens out the level: a quiet clip and a loud one come out alike', () => {
    const cues: VocalCue[] = [
      { file: 'a', who: 'bholu', text: 'a', voiceAt: 1, until: 3 },
      { file: 'b', who: 'mithu', text: 'b', voiceAt: 5, until: 7 },
    ];
    const out = placeVocals([clip(1, 0.05), clip(1, 0.8)], cues, SR, 8);
    const rms = (t0: number, t1: number) => {
      let s = 0;
      for (let i = Math.round(t0 * SR); i < Math.round(t1 * SR); i++) s += out.L[i] ** 2;
      return Math.sqrt(s / ((t1 - t0) * SR));
    };
    expect(rms(1.2, 1.8)).toBeCloseTo(TARGET_RMS, 2);
    expect(rms(5.2, 5.8)).toBeCloseTo(TARGET_RMS, 2);
  });

  it('cuts a line at its `until` (and at the end of the film), faded, never past it', () => {
    const cue: VocalCue = { file: 'x', who: 'munni', text: 'x', voiceAt: 2, until: 2.5 };
    const out = placeVocals([clip(1, 0.5)], [cue], SR, 4);
    expect(voicedRange(out.L, 1e-4).b / SR).toBeLessThanOrEqual(2.5);
    const end = placeVocals([clip(1, 0.5)], [{ ...cue, voiceAt: 3.6, until: 99 }], SR, 4);
    expect(end.L.length).toBe(4 * SR);
  });

  it('the cue sheet: in order, each line on its speech bubble, inside its window, the film and before the rewind', () => {
    for (let i = 0; i < VOCAL_CUES.length; i++) {
      const c = VOCAL_CUES[i];
      expect(c.until).toBeGreaterThan(c.voiceAt);
      expect(c.until).toBeLessThanOrEqual(DUR);
      if (i > 0) expect(c.voiceAt).toBeGreaterThanOrEqual(VOCAL_CUES[i - 1].until - 1e-9);
      if (c.who === 'singer') {
        // a song line starts on its first karaoke word
        const line = LYRICS.find((l) => l.text === c.text && Math.abs(l.words[0].t0 - c.voiceAt) < 1e-9);
        expect(line, `${c.text} @ ${c.voiceAt}`).toBeTruthy();
      } else {
        // a bubble with the same speaker starts within half a second of the line
        const near = BUBBLES.filter((b) => b.speaker === c.who && Math.abs(b.t0 - c.voiceAt) <= 0.55);
        expect(near.length, `${c.who} @ ${c.voiceAt}`).toBe(1);
      }
    }
    expect(VOCAL_CUES[0].until).toBeLessThanOrEqual(REWIND.t0);
  });

  it('every lyric line is voiced, by one of 18 song clips (the chorus used twice)', () => {
    expect(SONG_CLIP_TEXTS).toHaveLength(18);
    expect(VOCAL_CUES.filter((c) => c.who === 'singer')).toHaveLength(LYRICS.length);
    expect(SONG_CLIP_TEXTS[0]).toBe('Rise and shine, Bholu, sleepy head,');
    expect(SONG_CLIP_TEXTS[17]).toBe('The ducks come back to swim and play!');
  });
});
