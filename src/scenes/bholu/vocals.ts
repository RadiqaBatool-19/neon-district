// VOCALS (spec §7.1, the vocal slot): the film's built-in spoken lines, voiced with ElevenLabs (one voice per
// character), placed on the film's timeline as the `vocals` stem. The page loads them at start-up; "Vocals…" can
// still replace the whole stem with one recording.
//
// Each cue says when its FIRST WORD starts (`voiceAt`), not when the file starts: placeVocals trims the clip's
// leading and trailing silence, evens out its level, fades its edges and puts the voiced part there. So a clip
// re-generated with different padding still lands on the same moment.
//
// Timing notes (see SCRIPT.md):
// - "When did you last brush?!" starts 0.4 s before Munni's shot (5.0 s) so it ends before the rewind (7.5 s); the
//   same take plays again for the wide angle in scene 4 (the same moment, 40 s later).
// - Mithu's rescue line starts after the squawk sound effect (57.5 s), which stands in for its "Squawk!".
// - The closing pair is tight: Mithu starts 0.45 s before his close-up so that Munni's last line ends before 2:45.
// - The song lines (Lauren, ElevenLabs: a soft female voice, spoken rather than sung) start on each line's
//   first karaoke word (lyrics.ts) and may run on until the next line starts. The chorus clips are used twice
//   (scenes 7 and 9). Munni's "When did you last brush?!" is not repeated at 0:45: it would sit on the song.
import type { Stereo } from './mix';
import { LYRICS } from './lyrics';

export interface VocalCue {
  file: string;
  who: 'munni' | 'bholu' | 'mithu' | 'singer';
  text: string;
  /** Film time (s) of the first word. */
  voiceAt: number;
  /** The latest film time the line may still be sounding (the next line, a cut, the end of the film). */
  until: number;
}

const DIR = '/bholu/vocals/';
/** The spoken lines (one per speech bubble). */
export const DIALOGUE_CUES: readonly VocalCue[] = Object.freeze([
  { file: `${DIR}munni-when-did-you-last-brush.mp3`, who: 'munni', text: 'Bholu! When did you last brush?!', voiceAt: 4.6, until: 7.5 },
  { file: `${DIR}munni-smile-bholu.mp3`, who: 'munni', text: 'Smile, Bholu!', voiceAt: 27.5, until: 30 },
  { file: `${DIR}bholu-who-me.mp3`, who: 'bholu', text: '…Who, me?', voiceAt: 50, until: 52.5 },
  { file: `${DIR}mithu-tooth-trouble.mp3`, who: 'mithu', text: 'Squawk! Tooth trouble? Mithu to the rescue!', voiceAt: 58, until: 63.75 },
  { file: `${DIR}mithu-back-teeth.mp3`, who: 'mithu', text: 'Back teeth!', voiceAt: 95, until: 96.5 },
  { file: `${DIR}mithu-say-aaah.mp3`, who: 'mithu', text: 'Say aaah!', voiceAt: 105, until: 107.4 },
  { file: `${DIR}bholu-ewww.mp3`, who: 'bholu', text: 'EWWW!', voiceAt: 107.5, until: 110 },
  { file: `${DIR}mithu-two-minutes.mp3`, who: 'mithu', text: 'Two minutes, every morning and every night! Squawk!', voiceAt: 159.55, until: 162.25 },
  { file: `${DIR}munni-your-turn.mp3`, who: 'munni', text: 'Your turn! Show me your sparkle!', voiceAt: 162.3, until: 165 },
]);

/** The song clips, one per distinct lyric line, in the order they were recorded (song/line-01 … line-18). */
export const SONG_CLIP_TEXTS: readonly string[] = Object.freeze([...new Set(LYRICS.map((l) => l.text))]);
const songFile = (text: string) => `${DIR}song/line-${String(SONG_CLIP_TEXTS.indexOf(text) + 1).padStart(2, '0')}.mp3`;

/** Every cue, in time order: each song line on its first word, running on until the next cue starts. */
export const VOCAL_CUES: readonly VocalCue[] = Object.freeze(
  (() => {
    const sung: VocalCue[] = LYRICS.map((l) => ({ file: songFile(l.text), who: 'singer' as const, text: l.text, voiceAt: l.words[0].t0, until: 0 }));
    const all = [...DIALOGUE_CUES.map((c) => ({ ...c })), ...sung].sort((a, b) => a.voiceAt - b.voiceAt);
    all.forEach((c, i) => {
      if (c.who === 'singer') c.until = i + 1 < all.length ? all[i + 1].voiceAt : 165;
    });
    return all.map((c) => Object.freeze(c));
  })(),
);

/** Voiced-part level every clip is brought to (RMS), and the peak cap. */
export const TARGET_RMS = 0.12;
const PEAK_CAP = 0.89;
const SILENCE = 0.02;
const FADE_S = 0.012;

/** The voiced part of a clip: the first and last sample louder than the silence threshold. */
export function voicedRange(x: Float32Array, threshold = SILENCE): { a: number; b: number } {
  let a = 0;
  let b = x.length - 1;
  while (a < x.length && Math.abs(x[a]) < threshold) a++;
  while (b > a && Math.abs(x[b]) < threshold) b--;
  return { a, b: Math.max(a, b) };
}

/**
 * Place mono clips (already at SR, one per cue, in VOCAL_CUES order) on a stereo track `dur` seconds long: the
 * voiced part of each starts at its cue's voiceAt, levelled to TARGET_RMS (peaks ≤ PEAK_CAP), faded in and out, and
 * cut at `until` (and the end of the film) with a fade. Pure.
 */
export function placeVocals(clips: Float32Array[], cues: readonly VocalCue[], SR: number, dur: number): Stereo {
  const n = Math.round(dur * SR);
  const L = new Float32Array(n);
  const fade = Math.max(1, Math.round(FADE_S * SR));
  cues.forEach((cue, i) => {
    const x = clips[i];
    if (!x || x.length === 0) return;
    const { a, b } = voicedRange(x);
    let sum = 0;
    let peak = 0;
    for (let j = a; j <= b; j++) {
      sum += x[j] * x[j];
      peak = Math.max(peak, Math.abs(x[j]));
    }
    const rms = Math.sqrt(sum / Math.max(1, b - a + 1));
    const gain = rms > 0 ? Math.min(TARGET_RMS / rms, PEAK_CAP / Math.max(peak, 1e-9)) : 0;
    const start = Math.round(cue.voiceAt * SR);
    const stop = Math.min(n, Math.round(Math.min(cue.until, dur) * SR));
    // keep a few ms before the first loud sample (the attack of the word), and the tail after the last
    const from = Math.max(0, a - fade);
    const to = Math.min(x.length - 1, b + 4 * fade);
    const len = Math.min(to - from + 1, stop - (start - (a - from)));
    const at0 = start - (a - from);
    for (let j = 0; j < len; j++) {
      const k = at0 + j;
      if (k < 0 || k >= n) continue;
      const fi = Math.min(1, j / fade);
      const fo = Math.min(1, (len - 1 - j) / fade);
      L[k] += x[from + j] * gain * fi * fo;
    }
  });
  return { L, R: L.slice() };
}

/** Fetch and decode the cue clips at SR and place them (browser). Resolves null if any clip can't be loaded. */
export async function loadBuiltInVocals(SR: number, dur: number, cues: readonly VocalCue[] = VOCAL_CUES): Promise<Stereo | null> {
  try {
    const ctx = new OfflineAudioContext(1, 1, SR);
    const cache = new Map<string, Promise<Float32Array>>();
    const clip = (url: string) => {
      let p = cache.get(url);
      if (!p) {
        p = fetch(url)
          .then((r) => {
            if (!r.ok) throw new Error(`${url}: ${r.status}`);
            return r.arrayBuffer();
          })
          .then((buf) => ctx.decodeAudioData(buf))
          .then((ab) => {
            // mono: average the channels
            const out = new Float32Array(ab.length);
            for (let c = 0; c < ab.numberOfChannels; c++) {
              const d = ab.getChannelData(c);
              for (let i = 0; i < d.length; i++) out[i] += d[i] / ab.numberOfChannels;
            }
            return out;
          });
        cache.set(url, p);
      }
      return p;
    };
    const clips = await Promise.all(cues.map((c) => clip(c.file)));
    return placeVocals(clips, cues, SR, dur);
  } catch (e) {
    console.warn('Bholu: the built-in vocals did not load; playing without them.', e);
    return null;
  }
}
