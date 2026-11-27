import { describe, it, expect } from 'vitest';
import { B, DUR, REWIND, SCENES, MUSIC, SFX, last, env, type Ev } from '../score';
import { LYRICS, BUBBLES, CARDS, lyricAt } from '../lyrics';

const EXPECTED_LYRICS = [
  // scene 3
  'Rise and shine, Bholu, sleepy head,',
  'The sun is up, get out of bed!',
  'Bholu stretches, big and slow,',
  'Gives a yawn… oh no, oh no!',
  // scene 4
  'The ducks swim off, the flies fall down,',
  'The stinkiest yawn in the whole village round!',
  // scene 6
  '"Brush? Not me!" said Bholu with a grin,',
  'He hid the brush and he jumped right in!',
  'Under the water, just his nose in sight…',
  'Mithu gave a tickle. ACHOO! What a fright!',
  // scene 7 chorus
  'Little circles, round we go,',
  'Front teeth, back teeth, top and below,',
  'Tickle your tongue and give a swish,',
  'Clean as a brand-new china dish!',
  // scene 9: the same chorus
  'Little circles, round we go,',
  'Front teeth, back teeth, top and below,',
  'Tickle your tongue and give a swish,',
  'Clean as a brand-new china dish!',
  // scene 10
  'Gargle, gargle, spit it out,',
  "Now let's see that grin, no doubt!",
  // scene 11
  'Look at Bholu, bright as day,',
  'The ducks come back to swim and play!',
];

const EXPECTED_BUBBLES = [
  'Bholu! When did you last brush?!',
  'Smile, Bholu!',
  'Bholu! When did you last brush?!',
  '…Who, me?',
  'Squawk! Tooth trouble? Mithu to the rescue!',
  'Back teeth!',
  'Say aaah!',
  'EWWW!',
  'Two minutes, every morning and every night! Squawk!',
  'Your turn! Show me your sparkle!',
];

const overlaps = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && a1 > b0;
const strip = (s: string) =>
  s.replace(/[,.!?…"]/g, ' ').replace(/\s+/g, ' ').trim();
const EPS = 1e-9;

describe('lyrics', () => {
  it('lyric copy is verbatim', () => {
    expect(LYRICS.map((l) => l.text)).toEqual(EXPECTED_LYRICS);
  });

  it('lines sit in their scenes, in time order', () => {
    expect(LYRICS.map((l) => l.scene)).toEqual([
      3, 3, 3, 3, 4, 4, 6, 6, 6, 6, 7, 7, 7, 7, 9, 9, 9, 9, 10, 10, 11, 11,
    ]);
    LYRICS.forEach((l, i) => {
      const s = SCENES[l.scene - 1];
      expect(l.t0).toBeGreaterThanOrEqual(s.t0);
      expect(l.t1).toBeLessThanOrEqual(s.t1);
      if (i > 0) expect(l.t0).toBeGreaterThanOrEqual(LYRICS[i - 1].t1);
    });
  });

  it('scene 3 leaves bar 11 free', () => {
    for (const l of LYRICS)
      for (const w of l.words) expect(overlaps(w.t0, w.t1, B(11), B(12))).toBe(false);
  });

  it('words ordered and spell the line', () => {
    for (const l of LYRICS) {
      l.words.forEach((w, i) => {
        expect(w.t0).toBeLessThan(w.t1);
        expect(w.t0).toBeGreaterThanOrEqual(l.t0);
        expect(w.t1).toBeLessThanOrEqual(l.t1);
        if (i < l.words.length - 1) expect(w.t1).toBeLessThanOrEqual(l.words[i + 1].t0);
      });
      expect(l.words.map((w) => w.text).join(' ')).toBe(strip(l.text));
    }
  });

  it('lead matches words', () => {
    const words = LYRICS.flatMap((l) => l.words);
    let sung = 0;
    for (const e of MUSIC.lead) {
      if (e.k === 'fill') continue;
      const inside = words.filter((w) => e.t >= w.t0 - EPS && e.t + e.d <= w.t1 + EPS);
      expect(inside.length).toBe(1);
      sung++;
    }
    // every word is sung by at least one lead note
    for (const w of words)
      expect(MUSIC.lead.some((e) => e.k !== 'fill' && e.t >= w.t0 - EPS && e.t + e.d <= w.t1 + EPS)).toBe(true);
    expect(sung).toBeGreaterThan(0);
  });

  it('lyricAt', () => {
    const w = LYRICS[0].words[2];
    expect(lyricAt((w.t0 + w.t1) / 2)).toEqual({ line: LYRICS[0], word: 2 });
    expect(lyricAt(B(11) + 0.1)).toBeNull();
    expect(lyricAt(0)).toBeNull();
    expect(lyricAt(DUR - 0.01)).toBeNull();
  });
});

describe('bubbles and cards', () => {
  it('bubble copy', () => {
    expect(BUBBLES.map((b) => b.text)).toEqual(EXPECTED_BUBBLES);
    BUBBLES.forEach((b, i) => {
      expect(b.t0).toBeLessThan(b.t1);
      if (i > 0) expect(b.t0).toBeGreaterThanOrEqual(BUBBLES[i - 1].t0);
    });
    expect(BUBBLES.map((b) => b.speaker)).toEqual([
      'munni', 'munni', 'munni', 'bholu', 'mithu', 'mithu', 'mithu', 'bholu', 'mithu', 'munni',
    ]);
    const back = BUBBLES.find((b) => b.text === 'Back teeth!')!;
    expect(back.t0).toBe(B(38));
    const two = BUBBLES.find((b) => b.text.startsWith('Two minutes'))!;
    expect(two.icons).toEqual(['sun', 'moon', 'timer']);
  });

  it('the 4a bubble replays the scene-1 bubble exactly 40 s later', () => {
    const [b1, , b4a] = BUBBLES;
    expect(B(16)).toBe(40);
    expect(b4a.t0).toBe(b1.t0 + B(16));
    expect(b4a.t1 - b4a.t0).toBe(b1.t1 - b1.t0);
    expect(b1.t0).toBeGreaterThanOrEqual(B(2));
    expect(b4a.t1).toBeLessThanOrEqual(SCENES[3].t1);
  });

  it('cards', () => {
    expect(CARDS.map((c) => [c.kind, c.text])).toEqual([
      ['title', "Bholu's Big Stinky Yawn"],
      ['earlier', 'Earlier that morning…'],
      ['end', 'Your turn! 🪥😁'],
    ]);
    const [title, , end] = CARDS;
    expect(title.t0).toBeGreaterThanOrEqual(B(2));
    expect(title.t1).toBeLessThanOrEqual(REWIND.t0);
    expect(end.t0).toBe(B(65));
    expect(end.t1).toBe(DUR);
  });

  it('nothing in the rewind', () => {
    const spans = [
      ...BUBBLES.map((b) => [b.t0, b.t1]),
      ...CARDS.map((c) => [c.t0, c.t1]),
      ...LYRICS.map((l) => [l.t0, l.t1]),
    ];
    for (const [a, b] of spans) expect(overlaps(a, b, REWIND.t0, REWIND.t1)).toBe(false);
    expect(CARDS.find((c) => c.kind === 'earlier')!.t0).toBeGreaterThanOrEqual(REWIND.t1);
  });
});

describe('music and sfx', () => {
  const all = (): Ev[] => [...Object.values(MUSIC).flat(), ...Object.values(SFX).flat()];

  it('no tail', () => {
    for (const e of all()) {
      expect(e.t).toBeGreaterThanOrEqual(0);
      expect(e.d).toBeGreaterThan(0);
      expect(e.t + e.d).toBeLessThanOrEqual(DUR + EPS);
    }
    const h = MUSIC.harmonium;
    expect(h[h.length - 1].t).toBe(B(65));
    expect(h.every((e) => e.t <= B(65))).toBe(true);
  });

  it('every track is populated and sorted', () => {
    for (const k of ['lead', 'marimba', 'harmonium', 'dholak', 'bass'] as const) {
      const tr = MUSIC[k];
      expect(tr.length).toBeGreaterThan(0);
      tr.forEach((e, i) => i > 0 && expect(e.t).toBeGreaterThanOrEqual(tr[i - 1].t));
    }
    for (const tr of Object.values(SFX)) {
      expect(tr.length).toBeGreaterThan(0);
      tr.forEach((e, i) => i > 0 && expect(e.t).toBeGreaterThanOrEqual(tr[i - 1].t));
    }
  });

  it('the lead is monophonic', () => {
    const l = MUSIC.lead;
    l.forEach((e, i) => i > 0 && expect(e.t).toBeGreaterThanOrEqual(l[i - 1].t + l[i - 1].d - EPS));
  });

  it('music is silent during the rewind', () => {
    for (const e of Object.values(MUSIC).flat())
      expect(overlaps(e.t, e.t + e.d, REWIND.t0, REWIND.t1)).toBe(false);
  });

  it('sfx land on their spec beats', () => {
    expect(SFX.plip.map((e) => e.t)).toContain(B(35));
    expect(SFX.ting.map((e) => e.t)).toContain(B(57));
    // 6d: the sneeze lands on the sung word "ACHOO!", not the start of its line
    const achoo = LYRICS[9].words.find((w) => w.text === 'ACHOO')!;
    expect(SFX.achoo[0].t).toBe(achoo.t0);
    expect(SFX.achoo[0].t).toBe(B(32, 3.5));
    expect(SFX.rewind[0].t).toBe(REWIND.t0);
    expect(SFX.rewind[0].d).toBeCloseTo(REWIND.t1 - REWIND.t0, 9);
    expect(SFX.yawn[0].t).toBe(B(0));
    expect(SFX.rooster[0].t).toBe(B(4));
    expect(SFX.gargle[0].t).toBe(B(55));
    expect(SFX.spit[0].t).toBe(B(56));
    // scene 4a replays the scene-1 yawn performance exactly 40 s later
    for (const k of ['yawn', 'stink', 'buzz', 'faint', 'bonk'] as const) {
      const early = SFX[k].filter((e) => e.t < B(3));
      expect(early.length).toBeGreaterThan(0);
      for (const e of early) expect(SFX[k].some((f) => f.t === e.t + B(16) && f.d === e.d)).toBe(true);
    }
    // nothing in the rewind but the whirr
    for (const [k, tr] of Object.entries(SFX))
      if (k !== 'rewind') for (const e of tr) expect(overlaps(e.t, e.t + e.d, REWIND.t0, REWIND.t1)).toBe(false);
  });

  it('last and env', () => {
    const tr: Ev[] = [
      { t: 1, d: 0.1, m: 0, v: 1 },
      { t: 2, d: 0.1, m: 0, v: 0.5 },
    ];
    expect(last(tr, 0.5)).toBeNull();
    expect(last(tr, 1)).toBe(tr[0]);
    expect(last(tr, 5)).toBe(tr[1]);
    expect(env(tr, 0.5, 0.2)).toBe(0);
    expect(env(tr, 1, 0.2)).toBeCloseTo(1, 9);
    expect(env(tr, 2, 0.2)).toBeCloseTo(0.5 + Math.exp(-1 / 0.2), 9);
  });
});
