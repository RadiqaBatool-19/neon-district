# Bholu's Big Stinky Yawn — script (approved direction, ~60 s)

Original story and lyrics, written to avoid copying the reference kids' video
(no baby + buffalo fruit cart + cow-with-brushes plot, none of its lines).

**Format:** vertical 9:16 · English · instrumental music generated in code + karaoke captions drawn into the picture · Pakistani village pond setting.

**Characters:** Munni (little girl) · Bholu (sleepy pond buffalo) · Mithu (bossy green parrot "dentist")

| Time | Picture | Lyrics / lines |
|---|---|---|
| 0:00–0:04 HOOK | Bholu yawns, a fly faints mid-air and drops. Text: "EVEN THE FLY FAINTED! 🪰😵" | Munni: "Bholu! When did you last brush?!" |
| 0:04–0:08 | Rewind to sunrise at the village pond, Bholu asleep in the water | "Earlier that morning…" |
| 0:08–0:16 | Munni splashes Bholu awake | Rise and shine, Bholu, sleepy head, / The sun is up, get out of bed! / Bholu stretches, big and slow, / Gives a yawn… oh no, oh no! |
| 0:16–0:22 | Ducks paddle away, flowers droop | The ducks swim off, the flies fall down, / The stinkiest yawn in the whole village round! |
| 0:22–0:30 | Mithu swoops in with a neem twig (datun) and a tiny toothbrush | Mithu: "Squawk! Tooth trouble? Mithu to the rescue!" |
| 0:30–0:42 CHORUS | Munni and Mithu brush Bholu's teeth, bubbles on the beat | Little circles, round we go, / Front teeth, back teeth, top and below, / Tickle your tongue and give a swish, / Clean as a brand-new china dish! (×2) |
| 0:42–0:46 | Bholu gargles pond water and spits a fountain | Gargle, gargle, spit it out, / Now let's see that grin, no doubt! |
| 0:46–0:56 | Bholu grins with a TING sparkle, ducks return, flowers perk up | Look at Bholu, bright as day, / The ducks come back to swim and play! |
| 0:56–1:00 END HOOK | Bholu and Munni lean into the camera. Text: "Your turn! 🪥😁" | Munni: "Show me your sparkle!" |

## Build notes
- `score.ts` in this folder still holds the OLD lyrics (fruit cart / cow version) — rewrite it to this script before anything else.
- Plan: reuse the Chaiwala engine pieces (`src/scenes/chaiwala/util.ts`, `look.ts`, synth/worker pattern, shot list),
  render to a 1080×1920 2D canvas with captions drawn in, and add a "Record video" button (MediaRecorder: MP4 if the browser supports it, else WebM).
