# Bholu's Big Stinky Yawn: the voice-over script (final, 2:45)

An original story and lyrics. No line comes from the reference video.

**Format:** 16:9, 1920×1080, 2:45 (165 s, 66 bars at 96 BPM; 1 bar = 2.5 s) · English · a Pakistani village pond.

**Characters:** Munni (a girl, about 7) · Bholu (a sleepy water buffalo) · Mithu (a bossy green parrot "dentist")

The times below are film times from 0:00. They come from the score (`score.ts`: the sung lines) and the speech bubbles (`lyrics.ts`), so they match the picture, the karaoke captions and the instrumental exactly.

---

## How to record it

1. **Get the guide track.** On `/bholu`, start the film and click **Guide track** in the controls bar. It downloads `bholu-singers-guide.wav`: the melody (one note per sung syllable) and a count-in click, at the film's exact tempo and length.
2. **Record one take over it, from 0:00 to 2:45.** Wear headphones, so the guide doesn't bleed into your recording. Sing the lyric lines on the melody. Speak the bubble lines, in character, at their times.
3. **Load it.** Save the take as WAV or MP3, click **Vocals…** and pick it. The player resamples it, trims or pads it to exactly 2:45, makes mono into stereo and mixes it in. It warns you if the file is more than half a second too long or too short. The vocal is then in both playback and the MP4 export.

Keep the recording aligned to the start: 0:00 in your file is 0:00 in the film. Leave silence where nobody speaks or sings.

---

## What's recorded so far

- **Spoken lines: done.** All ten are voiced (ElevenLabs, one voice per character), in `public/bholu/vocals/`. The film loads them at start-up as its vocal track. The cue sheet with each line's exact time is `src/scenes/bholu/vocals.ts`.
- **Song lines: done, spoken.** All 18 distinct lines are voiced by "Lauren" (ElevenLabs, a soft female voice), in `public/bholu/vocals/song/line-01 … line-18.mp3`, in lyric order. The chorus clips play twice (1:25 and 1:55). The voice speaks the lines rather than sings them; each starts on its line's first karaoke word. Munni's 0:45 repeat is dropped, because it would sit on the song.
- To replace the whole vocal track with one recording (for example a real singer plus the dialogue), load it with **Vocals…**.

## Sung lines (lyrics)

The sung lines are your melody line. Each lyric line lasts 2 bars (5 s), except in scene 10, where each line gets 1 bar (2.5 s).

| Time | Scene | Line |
|---|---|---|
| 0:17.5 | 3. Wake Up, Bholu! | Rise and shine, Bholu, sleepy head, |
| 0:22.5 | | The sun is up, get out of bed! |
| *0:27.5–0:30* | | *(instrumental bar: Munni's "Smile, Bholu!" and the proud grin)* |
| 0:30 | | Bholu stretches, big and slow, |
| 0:35 | | Gives a yawn… oh no, oh no! |
| 0:40 | 4. Stink Explosion | The ducks swim off, the flies fall down, |
| 0:45 | | The stinkiest yawn in the whole village round! |
| 1:05 | 6. Bholu's Escape | "Brush? Not me!" said Bholu with a grin, |
| 1:10 | | He hid the brush and he jumped right in! |
| 1:15 | | Under the water, just his nose in sight… |
| 1:20 | | Mithu gave a tickle. ACHOO! What a fright! |
| 1:25 | 7. First Brushing Song | Little circles, round we go, |
| 1:30 | | Front teeth, back teeth, top and below, |
| 1:35 | | Tickle your tongue and give a swish, |
| 1:40 | | Clean as a brand-new china dish! |
| 1:55 | 9. Everybody Brushes (the big chorus) | Little circles, round we go, |
| 2:00 | | Front teeth, back teeth, top and below, |
| 2:05 | | Tickle your tongue and give a swish, |
| 2:10 | | Clean as a brand-new china dish! |
| 2:17.5 | 10. Gargle and Rainbow | Gargle, gargle, spit it out, |
| 2:20 | | Now let's see that grin, no doubt! |
| 2:25 | 11. Sparkling Smile | Look at Bholu, bright as day, |
| 2:30 | | The ducks come back to swim and play! |

Note: the sung "ACHOO!" (about 1:22) is where the sneeze sound effect lands. Sing it big.

---

## Spoken lines (speech bubbles)

| Time | Who | Line | How |
|---|---|---|---|
| 0:05 | Munni | Bholu! When did you last brush?! | A big, dramatic double-take, hands on her cheeks |
| 0:27.5 | Munni | Smile, Bholu! | Cheerful, before she sees his teeth |
| 0:45 | Munni | Bholu! When did you last brush?! | The same moment seen again from the wide shot. Say it the same way (or reuse the 0:05 take) |
| 0:50 | Bholu | …Who, me? | Innocent, confused, sniffing his own breath |
| 0:57.5 | Mithu | Squawk! Tooth trouble? Mithu to the rescue! | Bossy, heroic parrot |
| 1:35 | Mithu | Back teeth! | Pointing, a quick bossy call |
| 1:45 | Mithu | Say aaah! | The dentist voice |
| 1:47.5 | Bholu | EWWW! | A huge, exaggerated disgust |
| 2:40 | Mithu | Two minutes, every morning and every night! Squawk! | The closing reminder, clear and slow enough to follow |
| 2:42.5 | Munni | Your turn! Show me your sparkle! | Straight to the camera, to the kids watching |

Each spoken line has about 2–5 seconds before the next one. The bubble on screen shows for that long, so a line can run a little after its start time.

---

## Optional extras (no lines, but sounds a voice can add)

These are already in the synthesised sound effects. Leave them out unless you want them voiced.

- 0:00–0:02: Bholu's slow, groaning yawn
- 0:40–0:42: the same yawn, seen wide
- 2:35–2:37: his clean yawn at the end (gentler)
- 1:47–1:55 (scene 8c): Bholu laughing, Munni giggling (giggles at about 1:51 and 1:52.5)
- 2:22.5 (scene 11a): a "ting!" off his clean teeth

---

## Scene list (for reference)

| # | Scene | Time |
|---|---|---|
| 1 | The Stinky Yawn | 0:00–0:07.5 |
| 2 | Village Morning ("Earlier that morning…") | 0:07.5–0:17.5 |
| 3 | Wake Up, Bholu! | 0:17.5–0:40 |
| 4 | Stink Explosion | 0:40–0:52.5 |
| 5 | Mithu's Arrival | 0:52.5–1:05 |
| 6 | Bholu's Escape | 1:05–1:25 |
| 7 | First Brushing Song | 1:25–1:45 |
| 8 | The Mirror Surprise | 1:45–1:55 |
| 9 | Everybody Brushes | 1:55–2:15 |
| 10 | Gargle and Rainbow | 2:15–2:22.5 |
| 11 | Sparkling Smile | 2:22.5–2:35 |
| 12 | The Fly Returns | 2:35–2:45 |

The full scene-by-scene picture description is in `docs/superpowers/specs/2026-11-27-bholu-film-design.md` §8.
