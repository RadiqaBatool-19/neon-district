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
| 13 | Act 2: scenes 5–8 | ✅ Done (redone from the plan on 2026-11-30; the interrupted edits from the other machine were never pushed). Tests, typecheck, build green; visual review of 5a–8c done and reframed. | see `git log` |
| 14 | Act 3: scenes 9–12 | ✅ Done 2026-11-30. Tests, typecheck, build green; visual review of 9a–12d done and reframed. | see `git log` |
| 15 | Overlay: karaoke, bubbles, cards | ✅ Done 2026-11-30. Checked over real frames (1c, 2a, 3a, 4a, 5b, 7d, 8b, 12c, 12d) with Baloo 2 loaded. | see `git log` |
| 16 | Player page, route, navigation | ✅ Done 2026-11-30. Checked in the browser: plays (audio clock), repeat seeks give identical frame hashes, a hidden tab pauses, a test vocal WAV loads (5 s short → warning), ends at 2:45 on the end card; `/`, `/cyberpunk-city`, `/digital-twin`, `/chaiwala` still load. | see `git log` |
| 17 | MP4 export (+ separate WebM) | ✅ Done 2026-11-30. Unit tests with fake encoders cover every plan check (4,950 frames, timestamps, keyframes, audio coverage, accepted configs, cancel-then-rerun, fonts first, unsupported codecs). In Chrome: a 4 s range exported as a playable 1920×1080 MP4, duration 4.011 s. **Not yet done: a full-film export run in the browser** (about 5–6 min; skipped to save the session). | see `git log` |
| 18 | Docs and final check | ⏳ | |

**Next step:** Task 18 (docs and final check). Before it, run one full-film MP4 export in Chrome (Export → Export MP4) and check the file is 165.0 s ± 0.04 at 1920×1080. No user gate is pending: the user approved the characters and asked us to keep building and fix visual issues along the way.

**Carry to Task 11:**
- map scene 1 and the 2a rewind to scene 4's time for `dayAt`
- apply `dayAt`'s sun, `sunI`, fog and `fogD` to the engine's light, fog and env
- dispose the rooster's skeleton (`SkinnedMesh.skeleton`) in `engine.dispose`
- feed every `FxAnchors` field every frame, including `munniPos` and `toolTip` (the tip of Mithu's tool in scene 5)
- `FX.update(t, a, fxTimeFor)`
- the geyser base is `PLACES.pondSwim`

**From Task 16 (for 17):**
- The film now plays in production too (the old placeholder is gone); `?showcase` stays dev-only.
- `BholuPage.tsx` FilmPlayer: a `.bh-stage` placed by `fitRect` holds the WebGL canvas and the overlay canvas; `draw(t)` = `engine.render(t)` → `engine.heads()` → `drawOverlay`. `window.__bholu = { engine, audio, capture, frameHash }` in every build. The export buttons belong in the controls row next to Vocals… / Guide track.
- The home page hero still says "Three independent WebGL projects" while it now lists four (Chaiwala already made it four); left as is.

**From Task 15 (for 16–17):**
- `overlay.ts` exports `FONT_STACK`, `fontsReady(timeoutMs = 3000)` (injects the Baloo 2 stylesheet, waits for it, resolves false on timeout), `overlayState(t)` and `drawOverlay(ctx, state, heads, w, h)`. Heads must come from a render at the same aspect as the canvas being drawn (the engine's `heads()` after `render(t)`).
- The title and end cards both sit in the lower third (no karaoke plays under them, test-guarded); "Earlier that morning…" is a lower-third caption.

**From Task 14 (for 15–18):**
- `Track.cut` (tracks.ts): a track starting on a picture cut snaps in with no crossfade. Act 3 uses it at B(46), B(54), B(57) to move the cast to the row (`PLACES.rowFacingCam`).
- `anchorWorld(who, anchor, t)` is exported from `acting/tracks.ts` (builds its own cast once, no renderer).
- New face control `cross` (0 … 1, both pupils inward), used by Bholu's `watch_nose` in 12b.
- `PERK_T = B(58, 2)` in `world.ts` was checked and kept: it lands on the first returning duck's quack.
- 12c is a close shot on Mithu, on the ground on the row's right; the overlay's sun / moon / timer icons go with that bubble. 12d is Bholu and Munni leaning in, centre-left of frame; the end card should leave them visible.

**Carry to Task 14 (from Task 13):**
- Act 2 ends with Bholu sitting on the wallow (`PLACES.bankMud`, ry −0.3) holding the brush (`hoofGripR`); Munni at `ground(-0.8, -1.15)` with ry `1.35 + 2π` (her headings in 6d–8 carry +2π so consecutive tracks never jump > π; crossfades turn the short way anyway); Mithu on the bank at `TAP` (`acting/act2.ts`), ry −2.0. Tube, paste, datun, feather and mirror are hidden at the end of scene 8.
- Teeth keys end at `{ t: B(42), front: 0.7, back: 0.12 }`; Task 14 adds the 0.7 → 1.0 rise in scene 9.
- New state params (states.ts): `brushing` takes `p.side` (0 front, 1 L, 2 R) or `p.tongue`; `pick_up {low, at}` (takes from a hand, holds the brush out low); `disgust` / `laughing` take `p.sit`; new `say_aah` (Bholu), `tiptoe` (Mithu), Munni `pick_up`; `squeeze {lift}`, Mithu `point {foot}`, `hold_mirror {hover}`, `tickle {lean}`.
- `world.ts` now has one bent reed (`REED_BEND`, `reedPoint(u)`) arching from the bank over Bholu's hiding spot.
- `ON_STAGE.fly` widened to scenes 1, 4–12 (fainted on its pad until it recovers).
- `PASTE_DOT_RADIUS` is now 0.0095 (the plan's ≤ 0.12 × brush-head check).
- The mirror prop is clay, not a real reflector: 8b looks up into the mouth past Mithu instead of "into the mirror". A real reflection would need a render-to-texture; not planned.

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
