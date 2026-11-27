# Bholu film: build progress

Last updated: 2026-11-27 · Branch: `feat/bholu-film` (local only, not pushed)

- **Plan:** `docs/superpowers/plans/2026-11-27-bholu-film.md` (18 tasks)
- **Design / spec:** `docs/superpowers/specs/2026-11-27-bholu-film-design.md`
- **Build method chosen by the user:** one task at a time. A fresh builder implements each task, then a separate reviewer checks the real code and tests against the plan, then tests + typecheck + build, then the next task.

## Status

| # | Task | Status | Commits |
|---|---|---|---|
| 1 | Test harness, time grid, scene table | ✅ Done, review approved | `c229de8` |
| 2 | Lyrics, dialogue, cards, music/SFX score | ✅ Done, review approved | `351d728`, `6c5221b` |
| 3 | Audio: synth stems, mixing, vocal slot, guide track, player clock | 🔧 Built (`378c5c9`). Review found 1 bug, fix in progress (see below) | `378c5c9` |
| 4 | Character core: interface, face rig, pose blending, clay look | ⏳ | |
| 5 | Bholu | ⏳ | |
| 6 | Munni, Mithu, fly, ducks, frog | ⏳ | |
| 7 | **Character showcase: STOP for the user's approval** | ⏳ | |
| 8 | Acting system and props | ⏳ | |
| 9 | Village pond world and morning sky | ⏳ | |
| 10 | Effects | ⏳ | |
| 11 | Film camera, time mapping, rewind, full engine | ⏳ | |
| 12 | Act 1: scenes 1–4 | ⏳ | |
| 13 | Act 2: scenes 5–8 | ⏳ | |
| 14 | Act 3: scenes 9–12 | ⏳ | |
| 15 | Overlay: karaoke, bubbles, cards | ⏳ | |
| 16 | Player page, route, navigation | ⏳ | |
| 17 | MP4 export (+ separate WebM) | ⏳ | |
| 18 | Docs and final check | ⏳ | |

**Next decision for the user:** at Task 7, approve the character screenshots, and listen to the soundtrack WAV that Task 3 writes to the session scratchpad (`bholu-mix.wav`). Regenerate it if the scratchpad has been cleared.

## How to resume in a new session

1. Open Claude Code in `D:\Personal\Personal\Cyper city\neon-district` and run `git checkout feat/bholu-film`.
2. Say: *"Continue the Bholu film build from `docs/superpowers/plans/2026-11-27-bholu-film-PROGRESS.md`, using subagent-driven development."*
3. Check `git log --oneline` and `git status`. Task 3 is committed (`378c5c9`), but one review fix may be unfinished:
   - **The bug:** in `src/scenes/bholu/audio.ts`, `play()` and `seek()` to the end (t ≥ 165) while playing set `playing=false` without stopping the old audio source, so the sound keeps going.
   - **The fix:** always stop the current source before the conditional start. Also reset or reject `play()` after `dispose()`, and make the "suspended context" clock test assert `playing===true` with a frozen clock.
   - **The test:** in `__tests__/mix.test.ts`, while playing, `seek(165)` and `play(165)` must stop the port, with `playing===false` and `time()===165`.
   - **If there is no `fix(bholu): …` commit after `378c5c9`,** do this fix first (discard any half-done uncommitted edits to `audio.ts` / `mix.test.ts`), have it re-reviewed, and then start Task 4.
   - **Otherwise,** start at the first ⏳ task in the table above.
4. The detailed ledger (per-task reports, review files) lives in `.superpowers/sdd/2026-11-27-bholu-film/progress.md`. It is git-ignored local scratch and survives as long as the folder isn't cleaned. This file is the committed copy of what matters.

## Decisions made during the build (binding on later tasks)

- **R1:** The scene 4 Munni bubble sits at the scene 1 bubble's time + `B(16)` (40 s), to line up with the replayed yawn. Task 12 defines `YAWN_OFFSET = B(16)`.
- **R2:** `FaceControls` gets an optional `xEyes?: number` (used only by the fly) in Task 4.
- **R3:** Bholu's states also include `walk`, `swim`, `sit`, `pick_up` and `sip` (Task 8).
- **R4:** `props.ts` (Task 8) exports `PASTE_DOT_RADIUS` and `BRUSH_HEAD_LENGTH`.
- **R5:** The paste dot uses the brush's holder and anchor, with a brush-head offset. Task 13 tests that `holderAt('paste', t)` equals `holderAt('brush', t)`.
- **R6:** `fx.ts` (Task 10) exports `fountainTarget()`, which returns `PLACES.spitSpot`.
- **R7:** The signature is `FX.update(t, anchors, timeOf = (_n, t) => t)`, and Task 11 passes `fxTimeFor`.
- **R8:** `overlay.ts` (Task 15) defines `FONT_STACK` and `fontsReady()`. Task 16 and Task 17 use them.
- **Task 2:** The achoo sound lands on the sung word "ACHOO!" (B(32, 3.5) = 81.875 s), derived from the lyric timing.
- **Task 2:** `Ev.k` carries dholak strokes (`dha ge na ti te`), `'fill'`, `'double'` (chorus 2 marimba doubling) and chord names on harmonium events.
- **Task 3:** The builders can't listen to audio. The builder checks the mix objectively instead, and the user listens at the Task 7 gate.
