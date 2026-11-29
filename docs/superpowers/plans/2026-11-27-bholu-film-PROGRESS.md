# Bholu film: build progress

Last updated: 2026-11-28 · Branch: `feat/bholu-film` (local only, not pushed)

- **Plan:** `docs/superpowers/plans/2026-11-27-bholu-film.md` (18 tasks)
- **Design / spec:** `docs/superpowers/specs/2026-11-27-bholu-film-design.md`
- **Build method chosen by the user:** one task at a time. A fresh builder implements each task, then a separate reviewer checks the real code and tests against the plan, then tests + typecheck + build, then the next task.

## Status

| # | Task | Status | Commits |
|---|---|---|---|
| 1 | Test harness, time grid, scene table | ✅ Done, review approved | `c229de8` |
| 2 | Lyrics, dialogue, cards, music/SFX score | ✅ Done, review approved | `351d728`, `6c5221b` |
| 3 | Audio: synth stems, mixing, vocal slot, guide track, player clock | ✅ Done, review approved after 1 fix round | `378c5c9`, `82878d9`, `e4f8297` |
| 4 | Character core: interface, face rig, pose blending, clay look | ✅ Done, review approved | `153351b` |
| 5 | Bholu | ✅ Done, review approved | `2332ee1` |
| 6 | Munni, Mithu, fly, ducks, frog (and move the sculpt kit to `characters/sculpt.ts`) | ✅ Done, review approved | `88f0ecb`, `9511b8f` |
| 7 | **Character showcase: STOP for the user's approval** | ✅ **Approved by the user on 2026-11-29**, after two polish rounds (round 2: Bholu redesigned as a water buffalo, plus continuous tooth bands). The screenshots in `docs/superpowers/showcase/` predate the polish. The user authorised fixing visual issues found along the way. | `5df2058`, `352fd8a`, `96e7a20` |
| 8 | Acting system and props (plus character touch-ups, teeth curve, toothpaste tube) | ✅ Done, review approved | `166f8ed`, `fc59de6`, `142314d` |
| 9 | Village pond world and morning sky | 🔄 In progress | |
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
3. Check `git log --oneline` and `git status`. The task marked 🔄 may have been interrupted:
   - **If its commit (the subject is in the plan's task, e.g. `feat(bholu): character interface…`) is missing,** discard its uncommitted files and redo the task from its brief.
   - **If its commit exists but is not marked reviewed,** run its review first.
   - **Then** continue with the first ⏳ task.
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
