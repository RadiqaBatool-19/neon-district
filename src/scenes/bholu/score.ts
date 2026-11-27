// THE SCORE: the single time grid and scene table for "Bholu's Big Stinky Yawn".
// 96 BPM, 4/4, 66 bars = 165 s exactly, no tail. Export is 30 fps = 4,950 frames.
// Pure data + pure functions: it is also imported by the audio Worker, so it must not
// touch the DOM or three.js.

export const BPM = 96;
export const BEAT = 60 / BPM; // 0.625 s
export const BAR = BEAT * 4; // 2.5 s
export const BARS = 66;
export const DUR = BAR * BARS; // 165 s
export const FPS = 30;
export const FRAMES = DUR * FPS; // 4950

/** Film seconds of a bar (0-based) plus an optional beat offset. */
export function B(bar: number, beat = 0): number {
  return bar * BAR + beat * BEAT;
}

export interface Scene {
  id: number;
  name: string;
  bar0: number;
  bar1: number;
  t0: number;
  t1: number;
}

const TABLE: [string, number, number][] = [
  ['The Stinky Yawn', 0, 3],
  ['Village Morning', 3, 7],
  ['Wake Up, Bholu!', 7, 16],
  ['Stink Explosion', 16, 21],
  ["Mithu's Arrival", 21, 26],
  ["Bholu's Escape", 26, 34],
  ['First Brushing Song', 34, 42],
  ['The Mirror Surprise', 42, 46],
  ['Everybody Brushes', 46, 54],
  ['Gargle and Rainbow', 54, 57],
  ['Sparkling Smile', 57, 62],
  ['The Fly Returns', 62, 66],
];

export const SCENES: Scene[] = TABLE.map(([name, bar0, bar1], i) => ({
  id: i + 1,
  name,
  bar0,
  bar1,
  t0: B(bar0),
  t1: B(bar1),
}));

/** The scene playing at film time t (clamped to [0, DUR)). */
export function sceneAt(t: number): Scene {
  for (let i = SCENES.length - 1; i >= 0; i--) {
    if (t >= SCENES[i].t0) return SCENES[i];
  }
  return SCENES[0];
}

/** Scene 2a rewind: the 3D picture plays scene 1 backwards over this span. */
export const REWIND = { t0: 7.5, t1: 9.375 };

// =============================================================================================
// THE SONG AND THE SOUND. G major, 96 BPM. Everything below is data built once at import time.
// =============================================================================================

/** One timed event. `m` is MIDI pitch (0 for unpitched), `v` velocity 0..1, `k` a tag
 * (dholak stroke, 'fill' for instrumental notes between sung lines), `notes` a chord. */
export interface Ev {
  t: number;
  d: number;
  m: number;
  v: number;
  k?: string;
  notes?: number[];
}

export type MusicTrack = 'lead' | 'marimba' | 'harmonium' | 'dholak' | 'bass';
export type SfxName =
  | 'yawn' | 'stink' | 'buzz' | 'faint' | 'bonk' | 'splash' | 'rooster' | 'snore' | 'squawk' | 'swoosh'
  | 'plip' | 'scrub' | 'pop' | 'achoo' | 'gargle' | 'spit' | 'ting' | 'giggle' | 'quack' | 'croak'
  | 'rewind' | 'whistle';
const SFX_NAMES: SfxName[] = [
  'yawn', 'stink', 'buzz', 'faint', 'bonk', 'splash', 'rooster', 'snore', 'squawk', 'swoosh',
  'plip', 'scrub', 'pop', 'achoo', 'gargle', 'spit', 'ting', 'giggle', 'quack', 'croak',
  'rewind', 'whistle',
];

export const MUSIC: Record<MusicTrack, Ev[]> = { lead: [], marimba: [], harmonium: [], dholak: [], bass: [] };
export const SFX = Object.fromEntries(SFX_NAMES.map((n) => [n, [] as Ev[]])) as Record<SfxName, Ev[]>;

const mus = (tr: MusicTrack, t: number, d: number, m: number, v: number, x: Partial<Ev> = {}) =>
  MUSIC[tr].push({ t, d, m, v, ...x });
const sfx = (n: SfxName, t: number, d: number, v = 0.8) => SFX[n].push({ t, d, m: 0, v });

// ---- harmony: one chord per bar ---------------------------------------------------------------
const CHORD: Record<string, { root: number; notes: number[] }> = {
  G: { root: 43, notes: [55, 59, 62, 67] },
  C: { root: 48, notes: [55, 60, 64, 67] },
  D: { root: 38, notes: [54, 57, 62, 66] },
  Em: { root: 40, notes: [55, 59, 64, 67] },
  Am: { root: 45, notes: [57, 60, 64, 69] },
};
const CHORUS_PROG = ['G', 'D', 'C', 'G', 'Em', 'C', 'D', 'G'];
/** The chord of every bar, 0..65. */
export const PROG: string[] = [
  'G', 'Em', 'G', // 1 the stinky yawn
  'G', 'G', 'C', 'D', // 2 village morning
  'G', 'D', 'C', 'D', 'G', 'Em', 'C', 'D', 'D', // 3 wake up (bar 11 instrumental)
  'G', 'D', 'C', 'D', 'G', // 4 stink explosion (bar 20 "...Who, me?")
  'G', 'D', 'G', 'C', 'D', // 5 Mithu's arrival
  'G', 'C', 'G', 'D', 'Em', 'C', 'Am', 'D', // 6 escape
  ...CHORUS_PROG, // 7 chorus 1
  'C', 'Em', 'G', 'D', // 8 mirror
  ...CHORUS_PROG, // 9 chorus 2
  'G', 'C', 'D', // 10 gargle
  'G', 'G', 'C', 'D', 'G', // 11 sparkle
  'G', 'D', 'C', 'G', // 12 fly returns; final chord on bar 65
];

/** Arrangement intensity per bar: 0 stop-time, 1 sparse, 2 verse groove, 3 full groove, 4 biggest. */
const LEVEL: number[] = PROG.map((_, b) => {
  if (b <= 3) return 1; // scene 1 and the rewind bar are scored by hand below
  if (b <= 6) return 1;
  if (b === 20 || b === 42 || b === 43) return 0;
  if (b >= 34 && b <= 41) return 3;
  if (b >= 46 && b <= 53) return 4;
  if (b >= 58 && b <= 61) return 3;
  if (b >= 64) return 1;
  return 2;
});

// ---- the sung melody: the single source of lead notes AND karaoke word timing ---------------
/** [midi, beats, syllable]. midi 0 is a rest. A syllable ending in '~' continues into the next
 * one as the same word ('Bho~','lu' = "Bholu"; 'brand-~','new' = "brand-new"). */
export type Syl = [number, number, string];
export interface SongLine {
  scene: number;
  text: string;
  /** slot: the line owns bars [bar, bar + bars) */
  bar: number;
  bars: number;
  notes: Syl[];
}
const rest = (beats: number): Syl => [0, beats, ''];

const CHORUS: [string, Syl[]][] = [
  ['Little circles, round we go,',
    [[67, 0.5, 'Lit~'], [71, 0.5, 'tle'], [74, 0.5, 'cir~'], [71, 0.5, 'cles'], [72, 1, 'round'], [71, 1, 'we'], [69, 2, 'go']]],
  ['Front teeth, back teeth, top and below,',
    [[76, 0.5, 'Front'], [76, 1, 'teeth'], [74, 0.5, 'back'], [74, 1, 'teeth'], [72, 0.5, 'top'], [71, 0.5, 'and'], [69, 1, 'be~'], [67, 1.5, 'low']]],
  // a pickup after Mithu's "Back teeth!" so "tongue" lands on bar 39, where he sticks it out
  ['Tickle your tongue and give a swish,',
    [rest(2.5), [71, 0.5, 'Tic~'], [72, 0.5, 'kle'], [74, 0.5, 'your'], [76, 1, 'tongue'], [74, 0.5, 'and'], [72, 0.5, 'give'], [74, 0.5, 'a'], [76, 1, 'swish']]],
  ['Clean as a brand-new china dish!',
    [[74, 1, 'Clean'], [76, 0.5, 'as'], [78, 0.5, 'a'], [79, 1, 'brand-~'], [78, 1, 'new'], [71, 1, 'chi~'], [69, 1, 'na'], [67, 1.5, 'dish']]],
];
const chorusAt = (scene: number, bar0: number): SongLine[] =>
  CHORUS.map(([text, notes], i) => ({ scene, text, bar: bar0 + i * 2, bars: 2, notes }));

export const SONG: SongLine[] = [
  // scene 3: lines 1-2 bars 7-11, instrumental bar 11, lines 3-4 bars 12-16
  { scene: 3, bar: 7, bars: 2, text: 'Rise and shine, Bholu, sleepy head,',
    notes: [[67, 0.5, 'Rise'], [71, 0.5, 'and'], [74, 1, 'shine'], [76, 0.5, 'Bho~'], [74, 0.5, 'lu'], [71, 0.5, 'slee~'], [72, 0.5, 'py'], [74, 2, 'head']] },
  { scene: 3, bar: 9, bars: 2, text: 'The sun is up, get out of bed!',
    notes: [[74, 0.5, 'The'], [76, 1, 'sun'], [74, 0.5, 'is'], [72, 1.5, 'up'], [71, 0.5, 'get'], [72, 1, 'out'], [71, 0.5, 'of'], [69, 1.5, 'bed']] },
  { scene: 3, bar: 12, bars: 2, text: 'Bholu stretches, big and slow,',
    notes: [[67, 0.5, 'Bho~'], [71, 0.5, 'lu'], [76, 1, 'stret~'], [74, 1, 'ches'], [71, 1, 'big'], [72, 1, 'and'], [76, 2, 'slow']] },
  { scene: 3, bar: 14, bars: 2, text: 'Gives a yawn… oh no, oh no!',
    notes: [[69, 0.5, 'Gives'], [71, 0.5, 'a'], [74, 2.5, 'yawn'], rest(0.5), [74, 0.5, 'oh'], [76, 1, 'no'], [76, 0.5, 'oh'], [78, 1.5, 'no']] },
  // scene 4: bars 16-20
  { scene: 4, bar: 16, bars: 2, text: 'The ducks swim off, the flies fall down,',
    notes: [[74, 0.5, 'The'], [71, 1, 'ducks'], [74, 0.5, 'swim'], [79, 1.5, 'off'], [76, 0.5, 'the'], [74, 1, 'flies'], [71, 0.5, 'fall'], [69, 1.5, 'down']] },
  { scene: 4, bar: 18, bars: 2, text: 'The stinkiest yawn in the whole village round!',
    notes: [[72, 0.5, 'The'], [76, 0.5, 'stin~'], [76, 0.5, 'ki~'], [76, 0.5, 'est'], [79, 1.5, 'yawn'], [76, 0.5, 'in'], [74, 0.5, 'the'], [74, 0.5, 'whole'], [72, 0.5, 'vil~'], [71, 0.5, 'lage'], [69, 1.5, 'round']] },
  // scene 6: bars 26-34, one line per shot 6a-6d
  { scene: 6, bar: 26, bars: 2, text: '"Brush? Not me!" said Bholu with a grin,',
    notes: [[74, 1, 'Brush'], rest(0.5), [71, 0.5, 'Not'], [74, 1, 'me'], [71, 0.5, 'said'], [69, 0.5, 'Bho~'], [72, 0.5, 'lu'], [71, 0.5, 'with'], [72, 0.5, 'a'], [76, 1.5, 'grin']] },
  { scene: 6, bar: 28, bars: 2, text: 'He hid the brush and he jumped right in!',
    notes: [[74, 0.5, 'He'], [76, 1, 'hid'], [74, 0.5, 'the'], [71, 1, 'brush'], [72, 0.5, 'and'], [74, 0.5, 'he'], [78, 0.5, 'jumped'], [76, 0.5, 'right'], [69, 1.5, 'in']] },
  { scene: 6, bar: 30, bars: 2, text: 'Under the water, just his nose in sight…',
    notes: [[64, 0.5, 'Un~'], [67, 0.5, 'der'], [71, 0.5, 'the'], [67, 0.5, 'wa~'], [64, 1, 'ter'], [66, 0.5, 'just'], [67, 0.5, 'his'], [72, 1, 'nose'], [71, 0.5, 'in'], [67, 1.5, 'sight']] },
  { scene: 6, bar: 32, bars: 2, text: 'Mithu gave a tickle. ACHOO! What a fright!',
    notes: [[69, 0.5, 'Mi~'], [71, 0.5, 'thu'], [72, 0.5, 'gave'], [74, 0.5, 'a'], [76, 0.5, 'tic~'], [74, 0.5, 'kle'], rest(0.5), [76, 0.5, 'A~'], [78, 1, 'CHOO'], [74, 0.5, 'What'], [72, 0.5, 'a'], [69, 1.5, 'fright']] },
  ...chorusAt(7, 34),
  ...chorusAt(9, 46),
  // scene 10: bar 54 is the pour, one quick bar per line
  { scene: 10, bar: 55, bars: 1, text: 'Gargle, gargle, spit it out,',
    notes: [[72, 0.5, 'Gar~'], [76, 0.5, 'gle'], [72, 0.5, 'gar~'], [76, 0.5, 'gle'], [79, 0.5, 'spit'], [76, 0.5, 'it'], [76, 1, 'out']] },
  { scene: 10, bar: 56, bars: 1, text: "Now let's see that grin, no doubt!",
    notes: [[69, 0.5, 'Now'], [71, 0.5, "let's"], [72, 0.5, 'see'], [74, 0.5, 'that'], [78, 1, 'grin'], [76, 0.5, 'no'], [74, 0.5, 'doubt']] },
  // scene 11: bar 57 is the TING, lines at 58-62
  { scene: 11, bar: 58, bars: 2, text: 'Look at Bholu, bright as day,',
    notes: [[67, 0.5, 'Look'], [71, 0.5, 'at'], [74, 0.5, 'Bho~'], [76, 0.5, 'lu'], [79, 1, 'bright'], [76, 1, 'as'], [79, 2, 'day']] },
  { scene: 11, bar: 60, bars: 2, text: 'The ducks come back to swim and play!',
    notes: [[74, 0.5, 'The'], [78, 1, 'ducks'], [76, 0.5, 'come'], [74, 1.5, 'back'], [72, 0.5, 'to'], [71, 1, 'swim'], [69, 0.5, 'and'], [67, 1.5, 'play']] },
];

export interface SungNote {
  line: number;
  t: number;
  d: number;
  m: number;
  syl: string;
}
/** Every sung syllable with its film time, in order. Lead notes and lyric words both come from here. */
export const SUNG: SungNote[] = SONG.flatMap((ln, line) => {
  let beat = 0;
  const out: SungNote[] = [];
  for (const [m, beats, syl] of ln.notes) {
    if (m > 0) out.push({ line, t: B(ln.bar, beat), d: beats * BEAT, m, syl });
    beat += beats;
  }
  return out;
});

export interface SungWord {
  text: string;
  t0: number;
  t1: number;
}
/** The words of each SONG line, grouped from SUNG ('~' joins syllables). lyrics.ts uses these as-is. */
export const SONG_WORDS: SungWord[][] = SONG.map((_, i) => {
  const words: SungWord[] = [];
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
  return words;
});

// ---- helpers ----------------------------------------------------------------------------------
const SCALE = [0, 2, 4, 5, 7, 9, 11]; // G major, relative to G
/** Move a G-major note n scale steps (n may be negative). */
function step(m: number, n: number): number {
  const rel = m - 67;
  const oct = Math.floor(rel / 12);
  let deg = SCALE.indexOf(((rel % 12) + 12) % 12);
  if (deg < 0) deg = SCALE.findIndex((p) => p > ((rel % 12) + 12) % 12);
  const idx = deg + n;
  const o = Math.floor(idx / 7);
  return 67 + (oct + o) * 12 + SCALE[((idx % 7) + 7) % 7];
}
/** Play [midi, beats] notes on a track from bar/beat. */
function phrase(tr: MusicTrack, bar: number, beat: number, notes: [number, number][], v: number, k?: string) {
  let b = beat;
  for (const [m, d] of notes) {
    if (m > 0) mus(tr, B(bar, b), d * BEAT, m, v, k ? { k } : {});
    b += d;
  }
}

// ---- the hook: the instrumental tune that comes back between sections -----------------------
const HOOK_1: [number, number][] = [[71, 0.5], [74, 0.5], [79, 1], [78, 0.5], [79, 0.5], [74, 1]];
const HOOK_OPEN: [number, number][] = [[76, 0.5], [74, 0.5], [72, 0.5], [71, 0.5], [69, 2]];
const HOOK_HOME: [number, number][] = [[76, 0.5], [74, 0.5], [72, 0.5], [69, 0.5], [67, 2]];
const hook = (bar: number, part: [number, number][], v: number, marimba = true) => {
  phrase('lead', bar, 0, part, v, 'fill');
  if (marimba) phrase('marimba', bar, 0, part.map(([m, d]) => [m - 12, d]), v * 0.5, 'fill');
};

// ---- lead: sung lines ----------------------------------------------------------------------------
for (const n of SUNG) {
  const sc = SONG[n.line].scene;
  mus('lead', n.t, n.d, n.m, sc === 9 ? 0.95 : sc === 7 ? 0.9 : 0.85);
}

// ---- lead: instrumental passages (all marked 'fill') ------------------------------------------
// scene 1: a sleepy yawn of a tune, the fly's dizzy spiral, then the hook as the title sting
phrase('lead', 0, 0, [[74, 2], [71, 1], [67, 1]], 0.5, 'fill');
phrase('lead', 1, 0, [[79, 0.5], [76, 0.5], [78, 0.5], [74, 0.5], [76, 0.5], [72, 0.5], [74, 0.5]], 0.45, 'fill');
hook(2, HOOK_1, 0.8);
// scene 2: the dawn, soft; then a rising wake-up call
mus('marimba', REWIND.t1, BEAT, 79, 0.35, { k: 'fill' }); // a chime for "Earlier that morning..."
hook(4, HOOK_1, 0.45);
hook(5, HOOK_HOME, 0.45);
phrase('lead', 6, 0, [[74, 1], [76, 1], [78, 1.5]], 0.55, 'fill');
// scene 3b: the grin bar
hook(11, HOOK_1, 0.7);
// scene 5: Mithu to the rescue, the hook twice and a run up into the escape
hook(21, HOOK_1, 0.85);
hook(22, HOOK_OPEN, 0.85);
hook(23, HOOK_1, 0.6);
hook(24, HOOK_HOME, 0.6);
phrase('lead', 25, 0, [[74, 0.5], [76, 0.5], [78, 0.5], [79, 0.5], [78, 1], [74, 1]], 0.7, 'fill');
// scene 8: "Say aaah!", the EWWW stop, then laughing into chorus 2
phrase('lead', 42, 0, [[74, 1], [76, 1], [79, 2]], 0.45, 'fill');
hook(44, HOOK_1, 0.85);
hook(45, HOOK_OPEN, 0.85);
// chorus 2: a flute answer where chorus 1 left room for "Back teeth!"
phrase('lead', 50, 0, [[79, 0.5], [78, 0.5], [76, 0.5], [74, 1]], 0.7, 'fill');
// scene 10 pour, scene 11 TING
hook(54, HOOK_1, 0.8);
hook(57, HOOK_1, 0.8);
// scene 12: the hook one last time, home to the final G
hook(62, HOOK_1, 0.75);
hook(63, HOOK_OPEN, 0.7);
hook(64, HOOK_HOME, 0.55);
mus('lead', B(65), 2, 67, 0.5, { k: 'fill' });

// ---- fills between sung lines ---------------------------------------------------------------------
SONG.forEach((ln, i) => {
  const notes = SUNG.filter((n) => n.line === i);
  const lastN = notes[notes.length - 1];
  const end = lastN.t + lastN.d;
  const slotEnd = B(ln.bar + ln.bars);
  const chorus = ln.scene === 7 || ln.scene === 9;
  // flute trill in the chorus gaps: four sixteenths and a landing note
  if (chorus && slotEnd - end >= 1.5 * BEAT - 1e-9) {
    const p = lastN.m;
    [p, step(p, 1), p, step(p, 1)].forEach((m, j) => mus('lead', end + j * BEAT * 0.25, BEAT * 0.25, m, 0.6, { k: 'fill' }));
    mus('lead', end + BEAT, BEAT * 0.5, step(p, 2), 0.65, { k: 'fill' });
  }
  // marimba answers: the end of the line echoed an octave up, in eighths
  if (!chorus || ln.scene === 9) {
    const start = Math.ceil(end / (BEAT / 2) - 1e-9) * (BEAT / 2);
    const echo = notes.slice(-3).map((n) => n.m + 12);
    echo.forEach((m, j) => {
      const t = start + j * BEAT * 0.5;
      if (t + BEAT * 0.5 <= slotEnd + 1e-9) mus('marimba', t, BEAT * 0.5, m, 0.45, { k: 'fill' });
    });
  }
});
// chorus 2: the marimba doubles the tune an octave up
for (const n of SUNG) if (SONG[n.line].scene === 9) mus('marimba', n.t, n.d, n.m + 12, 0.3, { k: 'double' });
// comic bits
phrase('marimba', 20, 1, [[67, 0.5], [71, 0.5], [74, 0.5], [76, 1.5]], 0.5, 'fill'); // "...Who, me?" (a question)
phrase('marimba', 38, 0, [[83, 0.5], [83, 0.5]], 0.5, 'fill'); // ting-ting: Mithu points to the back teeth
phrase('marimba', 43, 1, [[71, 0.75], [70, 0.75], [69, 0.75], [68, 1.75]], 0.55, 'fill'); // EWWW wah-wah-wah-wahh

// ---- harmonium, bass, marimba groove, dholak --------------------------------------------------------
type Hit = [number, string, number]; // [beat, stroke, velocity]
const DHOLAK: Record<number, Hit[]> = {
  1: [[0, 'ge', 0.45], [2, 'na', 0.3]],
  2: [[0, 'dha', 0.85], [0.5, 'na', 0.3], [1, 'ti', 0.45], [1.5, 'ge', 0.5], [2, 'na', 0.6], [3, 'dha', 0.7], [3.5, 'na', 0.35]],
  3: [[0, 'dha', 1], [0.5, 'na', 0.4], [1, 'ti', 0.55], [1.5, 'ge', 0.6], [2, 'dha', 0.8], [2.5, 'na', 0.4], [3, 'dha', 0.75], [3.5, 'ge', 0.5]],
};
/** Bars that end a section: their last beat is a dholak roll into the next. */
const ROLL_BARS = new Set([6, 15, 19, 25, 33, 41, 45, 53, 56, 61]);

for (let b = 0; b < BARS; b++) {
  const c = CHORD[PROG[b]];
  const lv = LEVEL[b];
  const t0 = B(b);
  if (b === 65) {
    // the final chord, fading out inside the last bar
    mus('harmonium', t0, 2, c.root, 0.6, { notes: [...c.notes, c.notes[2] + 12], k: PROG[b] });
    mus('bass', t0, 2, c.root, 0.6);
    mus('marimba', t0, 1.5, 79, 0.4);
    mus('dholak', t0, 0.3, 0, 0.8, { k: 'dha' });
    continue;
  }
  // harmonium
  if (b === 3) mus('harmonium', REWIND.t1, B(4) - REWIND.t1, c.root, 0.3, { notes: c.notes, k: PROG[b] });
  else if (b === 20) mus('harmonium', t0, BEAT, c.root, 0.4, { notes: c.notes, k: PROG[b] });
  else if (b !== 43) {
    const v = b < 3 ? [0.3, 0.35, 0.6][b] : lv === 0 ? 0.3 : [0.3, 0.32, 0.45, 0.55, 0.65][lv];
    const notes = lv === 4 ? [...c.notes, c.notes[1] + 12] : c.notes;
    mus('harmonium', t0, BAR, c.root, v, { notes, k: PROG[b] });
  }
  // bass
  if (b === 0) mus('bass', t0, BAR, c.root, 0.3);
  else if (b === 2) mus('bass', t0, BEAT * 1.5, c.root, 0.6);
  else if (b === 6) mus('bass', t0, BAR, c.root, 0.5);
  else if (b === 20 || b === 42) mus('bass', t0, BEAT, c.root, 0.5);
  else if (lv >= 2 && b !== 43) {
    const v = lv === 4 ? 0.9 : 0.8;
    if (lv === 4) {
      mus('bass', t0, BEAT, c.root, v);
      mus('bass', B(b, 1.5), BEAT * 0.5, c.root, v * 0.7);
      mus('bass', B(b, 2), BEAT, c.root + 7, v * 0.8);
      mus('bass', B(b, 3), BEAT * 0.5, c.root + 12, v * 0.6);
      mus('bass', B(b, 3.5), BEAT * 0.5, c.root + 7, v * 0.6);
    } else {
      mus('bass', t0, BEAT * 1.5, c.root, v);
      mus('bass', B(b, 2), BEAT, c.root + 7, v * 0.75);
      if (lv === 3) mus('bass', B(b, 3.5), BEAT * 0.5, c.root + 12, v * 0.55);
    }
  }
  // marimba groove: chord plucks under the tune
  if (b >= 4 && lv >= 1) {
    const n = c.notes;
    if (lv === 1) {
      mus('marimba', B(b, 1), BEAT, n[1], 0.25);
      mus('marimba', B(b, 3), BEAT, n[2], 0.25);
    } else if (lv === 2) {
      [n[1], n[2], n[3], n[2]].forEach((m, i) => mus('marimba', B(b, 0.5 + i), BEAT * 0.5, m, 0.32));
    } else {
      [n[0], n[2], n[1], n[3], n[2], n[1], n[3], n[2]].forEach((m, i) =>
        mus('marimba', B(b, i * 0.5), BEAT * 0.5, m, (i % 2 ? 0.34 : 0.42) * (lv === 4 ? 1.1 : 1)));
    }
  }
  // dholak
  if (b === 2) {
    mus('dholak', t0, 0.3, 0, 1, { k: 'dha' }); // Munni's double-take
    mus('dholak', B(2, 0.25), 0.3, 0, 0.6, { k: 'ge' });
  } else if (b === 20) {
    mus('dholak', t0, 0.3, 0, 0.8, { k: 'dha' });
  } else if (b === 42) {
    mus('dholak', B(b, 1), 0.2, 0, 0.3, { k: 'na' });
    mus('dholak', B(b, 3), 0.2, 0, 0.3, { k: 'na' });
  } else if (b === 43) {
    [0, 0.25, 0.5].forEach((x, i) => mus('dholak', B(b, x), 0.25, 0, 0.8 - i * 0.2, { k: 'ge' })); // shudder
  } else if (b >= 6) {
    const pat = DHOLAK[Math.min(3, lv)] ?? [];
    const roll = ROLL_BARS.has(b);
    for (const [x, k, v] of pat) {
      if (roll && x >= 3) continue;
      mus('dholak', B(b, x), 0.3, 0, v * (lv === 4 ? 1.12 : 1), { k });
    }
    if (roll) for (let i = 0; i < 4; i++) mus('dholak', B(b, 3 + i * 0.25), 0.12, 0, 0.35 + i * 0.15, { k: 'te' });
    else if (lv === 4 && b % 2 === 1) {
      mus('dholak', B(b, 3.25), 0.12, 0, 0.4, { k: 'te' });
      mus('dholak', B(b, 3.75), 0.12, 0, 0.45, { k: 'te' });
    }
  }
}

// ---- SFX, each on the beat spec §8 names ---------------------------------------------------------
/** Scene 1's yawn performance. Scene 4a is the same performance seen wide, exactly 40 s (16 bars) later. */
const YAWN_TAKE: [SfxName, number, number, number][] = [
  ['yawn', B(0), 2.2, 0.9],
  ['stink', B(1), 1.2, 0.9],
  ['buzz', B(1, 0.5), 1.6, 0.6],
  ['faint', B(1, 2.5), 0.6, 0.8],
  ['bonk', B(1, 3.5), 0.3, 0.9],
];
for (const off of [0, B(16)]) for (const [n, t, d, v] of YAWN_TAKE) sfx(n, t + off, d, v);
sfx('rewind', REWIND.t0, REWIND.t1 - REWIND.t0, 0.9);
sfx('rooster', B(4), 1.8, 0.8);
for (const t of [B(5), B(5, 2), B(6), B(6, 2)]) sfx('snore', t, 1.0, 0.5);
sfx('quack', B(6, 1), 0.3, 0.35);
sfx('croak', B(6, 3), 0.4, 0.4);
sfx('splash', B(7), 0.8, 0.8); // the lota, on the beat of lines 1 and 2
sfx('splash', B(9), 0.8, 0.8);
for (const t of [B(17, 1), B(17, 1.75), B(17, 2.5)]) sfx('quack', t, 0.3, 0.8); // the ducks flee
sfx('croak', B(18), 0.4, 0.6); // the frog dives
sfx('squawk', B(21), 0.5, 0.8); // off-screen
sfx('swoosh', B(21, 2), 1.8, 0.8);
sfx('squawk', B(23), 0.5, 0.7); // "Squawk! Tooth trouble?"
sfx('whistle', B(27, 3), 0.6, 0.6); // 6a: whistling innocently
sfx('splash', B(29, 1), 1.2, 1.0); // 6b: the backflop, on "in"
// 6d: the sneeze lands on the sung word "ACHOO!" (scene 6, line 4), taken from the word timing
const ACHOO_LINE = SONG.findIndex((l) => l.scene === 6 && l.text.includes('ACHOO'));
const ACHOO_T = SONG_WORDS[ACHOO_LINE].find((w) => w.text === 'ACHOO')!.t0;
sfx('achoo', ACHOO_T, 0.8, 1.0);
sfx('splash', ACHOO_T + BEAT * 0.5, 1.0, 0.9); // the geyser
sfx('plip', B(35), 0.3, 0.8);
for (const b of [36, 37, 39, 40]) for (let x = 0; x < 4; x++) sfx('scrub', B(b, x), 0.3, 0.6);
for (let x = 0; x < 4; x++) sfx('pop', B(41, x), 0.25, 0.6);
sfx('giggle', B(44, 2), 1.2, 0.8); // Bholu bursts out laughing
for (let x = 0; x < 2; x += 0.5) sfx('pop', B(44, x), 0.25, 0.5); // the foam blast
sfx('giggle', B(45), 1.2, 0.7); // Munni, covered in foam
for (let b = 46; b < 52; b++) for (let x = 0; x < 4; x++) sfx('scrub', B(b, x), 0.3, 0.7);
for (const b of [52, 53]) for (let x = 0; x < 4; x++) sfx('pop', B(b, x), 0.25, 0.7);
sfx('gargle', B(55), 2.2, 0.9);
sfx('spit', B(56), 1.0, 0.9);
sfx('ting', B(57), 1.2, 1.0);
for (const t of [B(58, 2), B(59, 1), B(59, 2)]) sfx('quack', t, 0.3, 0.6); // the ducks come back
sfx('croak', B(60), 0.4, 0.6); // the frog pops up
sfx('yawn', B(62), 2.0, 0.6); // a clean yawn this time
sfx('buzz', B(62, 1), 2.0, 0.6); // the recovered fly flies straight through it
sfx('buzz', B(63, 2), 1.5, 0.5); // and away off his nose
sfx('squawk', B(64, 3), 0.5, 0.7);

// ---- finish: nothing sounds during the rewind (only the whirr), and every track is sorted -------
for (const k of Object.keys(MUSIC) as MusicTrack[]) {
  MUSIC[k] = MUSIC[k]
    .filter((e) => !(e.t >= REWIND.t0 && e.t < REWIND.t1))
    .map((e) => (e.t < REWIND.t0 && e.t + e.d > REWIND.t0 ? { ...e, d: REWIND.t0 - e.t } : e))
    .sort((a, b) => a.t - b.t);
}
for (const k of SFX_NAMES) SFX[k].sort((a, b) => a.t - b.t);

// ---- queries --------------------------------------------------------------------------------------
/** Latest event at or before t (tracks are sorted by t). */
export function last(ev: Ev[], t: number): Ev | null {
  let lo = 0;
  let hi = ev.length - 1;
  let r = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (ev[mid].t <= t) {
      r = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return r >= 0 ? ev[r] : null;
}

/** Summed exponential envelope of recent events: about v right after a hit, decaying to 0. */
export function env(ev: Ev[], t: number, decay: number): number {
  let s = 0;
  for (let i = ev.length - 1; i >= 0; i--) {
    const e = ev[i];
    if (e.t > t) continue;
    const age = t - e.t;
    if (age > decay * 8) break;
    s += e.v * Math.exp(-age / decay);
  }
  return s;
}
