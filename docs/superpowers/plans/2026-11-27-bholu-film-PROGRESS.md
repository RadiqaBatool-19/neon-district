# Bholu film: build progress

Last updated: 2026-11-30 · Branch: `feat/bholu-film` (pushed to origin)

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
| 9 | Village pond world and morning sky (plus the rooster, which no other task builds) | ✅ Done, review approved after 1 fix round | `f9b1d63`, `9e7a102` |
| 10 | Effects (`FxAnchors` gains `munniPos` and `toolTip`) | ✅ Done, review approved after 1 fix round | `ed1b6cf`, `62bc924` |
| 11 | Film camera, time mapping, rewind, full engine (with performer culling) | ✅ Done, review approved after 1 fix round | `b97b4d2`, `9f17f15` |
| 12 | Act 1: scenes 1–4 | ✅ Done, review approved after 1 fix round | `b04d5b2`, `75b4ed8` |
| 13 | Act 2: scenes 5–8 | 🔄 Interrupted by a usage limit. Unfinished, uncommitted edits are in the working tree: `acting/act2.ts`, `states.ts`, `world.ts`, and a scratch test. Not pushed. | |
| 14 | Act 3: scenes 9–12 | ⏳ | |
| 15 | Overlay: karaoke, bubbles, cards | ⏳ | |
| 16 | Player page, route, navigation | ⏳ | |
| 17 | MP4 export (+ separate WebM) | ⏳ | |
| 18 | Docs and final check | ⏳ | |

**Next step:** Task 13 (Act 2: scenes 5–8). It stopped mid-build on 2026-11-30. Two ways to continue: resume its builder, or give a fresh builder the uncommitted files and the brief at `.superpowers/sdd/2026-11-27-bholu-film/task-13-brief.md`. Delete `__tests__/zz_scratch.test.ts` before committing. If its commit is missing, redo it from its brief; if it exists but isn't reviewed, review it. No user gate is pending: the user approved the characters and asked us to keep building and fix visual issues along the way.

**Carry to Task 11:**
- map scene 1 and the 2a rewind to scene 4's time for `dayAt`
- apply `dayAt`'s sun, `sunI`, fog and `fogD` to the engine's light, fog and env
- dispose the rooster's skeleton (`SkinnedMesh.skeleton`) in `engine.dispose`
- feed every `FxAnchors` field every frame, including `munniPos` and `toolTip` (the tip of Mithu's tool in scene 5)
- `FX.update(t, a, fxTimeFor)`
- the geyser base is `PLACES.pondSwim`

**Carry to the act tasks (12–14):**
- Act 1 exports `YAWN_OFFSET` and `ACT1_CAMS`, and Munni's states gained `alarm`, `wince`, `cheeks` and `set_down`
- `PERK_T = B(58,2)` (the lotus perk) in `world.ts` is Task 14's to retime
- final polish list (later): the stink cloud covers Bholu's face in 1b/4a, the fly is tiny in 4a, the `hold_nose` pinch, `set_down` runs 0.15 s past the 3a cut
- `ON_STAGE` in `film.ts` sets who is visible per scene; widen it for continuity (the fainted fly on its pad in scenes 5–11, the ducks and frog in wide shots of scenes 3 and 12)
- shot ids for scenes 7 and 10 are 7a–7f and 10a–10c
- register real shot cameras through `registerShotCams`
- poses and effects run on `shotTime`
- every track carries its own placement (`x`, `y`, `z`, `ry`)
- Bholu's teeth come from `registerTeeth` keys, not from tracks
- start the paste's tube ride at the squeeze (bar 35)
- keep authored `ry` values within π of each other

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
- **Task 7 gate:** Bholu was redesigned as a water buffalo: dark blue-black `#1f2a42`, a charcoal muzzle, swept-back crescent horns, and ears sticking out sideways. The teeth are continuous cartoon bands. The horns don't cast a shadow, which also removes them from the ground shadow; revisit later.
- **Task 8:** `'tube'` was added to `PropId`. The paste rides the tube nozzle, then the brush. Bholu's teeth are a pure curve (`registerTeeth`/`teethAt`, dirty by default) that `poseAt` overlays.
- **Task 9:** the rooster lives in `world.ts`; no other task builds it.
- **Task 3:** The builders can't listen to audio. The builder checks the mix objectively instead, and the user listens at the Task 7 gate.
