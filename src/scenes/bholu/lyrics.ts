// LYRICS, SPEECH BUBBLES AND CARDS for "Bholu's Big Stinky Yawn". Copy is verbatim from spec §8.
// Word timing is derived from the sung melody in score.ts (SONG / SUNG), the same notes the lead
// plays, so captions and music cannot disagree. Pure data + pure functions (no DOM, no three.js).

import { B, BEAT, DUR, REWIND, SONG, SUNG } from './score';

export interface LyricWord {
  text: string;
  t0: number;
  t1: number;
}
export interface LyricLine {
  scene: number;
  text: string;
  words: LyricWord[];
  /** the line's slot: it is on screen for [t0, t1) */
  t0: number;
  t1: number;
}

export const LYRICS: LyricLine[] = SONG.map((ln, i) => {
  const words: LyricWord[] = [];
  let open = false;
  for (const n of SUNG.filter((s) => s.line === i)) {
    const cont = n.syl.endsWith('~');
    const piece = cont ? n.syl.slice(0, -1) : n.syl;
    if (open) {
      const w = words[words.length - 1];
      w.text += piece;
      w.t1 = n.t + n.d;
    } else words.push({ text: piece, t0: n.t, t1: n.t + n.d });
    open = cont;
  }
  return { scene: ln.scene, text: ln.text, words, t0: B(ln.bar), t1: B(ln.bar + ln.bars) };
});

/** The lyric line on screen at t and the index of the word being sung (-1 before its first word). */
export function lyricAt(t: number): { line: LyricLine; word: number } | null {
  const line = LYRICS.find((l) => t >= l.t0 && t < l.t1);
  if (!line) return null;
  let word = -1;
  line.words.forEach((w, i) => {
    if (w.t0 <= t) word = i;
  });
  return { line, word };
}

export type Speaker = 'munni' | 'bholu' | 'mithu';
export interface Bubble {
  speaker: Speaker;
  text: string;
  t0: number;
  t1: number;
  icons?: ('sun' | 'moon' | 'timer')[];
}

const WHEN: Bubble = { speaker: 'munni', text: 'Bholu! When did you last brush?!', t0: B(2), t1: B(2, 3.6) };

export const BUBBLES: Bubble[] = [
  WHEN, // 1c, gone before the rewind
  { speaker: 'munni', text: 'Smile, Bholu!', t0: B(11), t1: B(11, 3) }, // 3b, the instrumental bar
  // 4a: the same moment from the wide angle, the scene-1 performance replayed 40 s (16 bars) later
  { ...WHEN, t0: WHEN.t0 + B(16), t1: WHEN.t1 + B(16) },
  { speaker: 'bholu', text: '…Who, me?', t0: B(20), t1: B(20, 3.5) }, // 4b
  { speaker: 'mithu', text: 'Squawk! Tooth trouble? Mithu to the rescue!', t0: B(23), t1: B(25, 2) }, // 5b
  { speaker: 'mithu', text: 'Back teeth!', t0: B(38), t1: B(38, 2.5) }, // bar 38, before "Tickle your tongue"
  { speaker: 'mithu', text: 'Say aaah!', t0: B(42), t1: B(42, 3) }, // 8a
  { speaker: 'bholu', text: 'EWWW!', t0: B(43), t1: B(44) }, // 8b
  {
    speaker: 'mithu',
    text: 'Two minutes, every morning and every night! Squawk!',
    t0: B(64),
    t1: B(65),
    icons: ['sun', 'moon', 'timer'],
  }, // 12c
  { speaker: 'munni', text: 'Your turn! Show me your sparkle!', t0: B(65), t1: B(65, 3.5) }, // 12d
];

export interface Card {
  kind: 'title' | 'earlier' | 'end';
  text: string;
  t0: number;
  t1: number;
}

export const CARDS: Card[] = [
  { kind: 'title', text: "Bholu's Big Stinky Yawn", t0: B(2, 1), t1: REWIND.t0 - 0.1 }, // 1c, hidden for the rewind
  { kind: 'earlier', text: 'Earlier that morning…', t0: REWIND.t1, t1: B(4) + 3 * BEAT }, // 2a, after the whirr
  { kind: 'end', text: 'Your turn! 🪥😁', t0: B(65), t1: DUR }, // 12d, to the end
];
