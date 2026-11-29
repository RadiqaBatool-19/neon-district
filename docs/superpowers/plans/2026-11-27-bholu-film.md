# Bholu's Big Stinky Yawn Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A 2:45, 1920×1080, 30 fps procedural Three.js kids' film at `/bholu`, with in-browser preview and deterministic MP4 export.

**Architecture:**
- A pure score (`score.ts` + `lyrics.ts`) is the master clock's map. It drives the synth stems, the karaoke captions, the acting tracks and the camera.
- Characters are geometry behind one `Character` interface. Acting is pure functions of `t` that produce `Pose`s.
- `engine.render(t)` composes everything, `overlay` paints the 2D text, and `export` renders frame `i` at `t = i/30` and encodes it with WebCodecs.

**Tech Stack:**
- Existing: TypeScript (strict), React 18, Vite 6, three 0.169, postprocessing 6.
- New: `mp4-muxer` (runtime) and `vitest` 3.x (dev, for tests).

**Spec:** `docs/superpowers/specs/2026-11-27-bholu-film-design.md`. Read it before any task. Scene beats, copy and look rules live there and are not repeated here.

## Global Constraints

- Runtime is **exactly 165 s = 66 bars at 96 BPM (bar = 2.5 s)**, with no tail. The export is **exactly 4,950 frames at 30 fps**.
- Every pose, prop, FX, camera and overlay value is a pure function of film time `t`. There is no `Math.random`, no `Date.now` in picture code, and no state carried from the previous frame. Use seeded `rng` / `noise1` from `src/scenes/chaiwala/util.ts`.
- **Do not modify any file under `src/scenes/chaiwala/` or `src/pages/ChaiwalaPage.tsx`.** Importing from them is fine.
- There are no asset files: geometry, textures and audio are generated in code. Google Fonts (Baloo 2) is allowed, with a system fallback.
- Imperative three.js like Chaiwala: no React Three Fiber, no GSAP.
- Lyrics, dialogue and on-screen text are copied **verbatim** from spec §8. No line may come from the reference video.
- Bholu is a cartoon buffalo: he walks and swims on four legs and sits on his haunches; his front hooves stay cloven hooves (no fingers) but can grip.
- Gargle water comes from Munni's lota, never the pond. The toothpaste is a pea-sized dot.
- MP4 export only runs if `VideoEncoder` supports H.264 1920×1080@30 **and** `AudioEncoder` supports AAC 48 kHz stereo. Otherwise the button is disabled with the reason. WebM is a separate, labelled button.
- The other routes (`/`, `/cyberpunk-city`, `/digital-twin`, `/chaiwala`) keep working. **Every task's commit step is preceded by `npm test && npm run typecheck && npm run build`, all green**, whether or not the step repeats it.
- **Time has three layers, and nothing else remaps time** (Task 11 owns them):
  - `t` is film time, used by the audio, overlay and camera.
  - `pictureTime(t)` applies the rewind only.
  - `poseTimeFor(who, t)` and `fxTimeFor(fx, t)` apply the rewind, then the scene 4 *replay* of the scene 1 yawn, and only for the performers and effects listed in `REPLAYS`.
- **Quality gate:** Task 7 ends with the user approving character screenshots. Tasks 8+ do not start before that.

## Review Focus

1. **Scrubbing out of order** (seek to 2:00, then 0:10, then back to 2:00) must give identical frames to linear play. Tests: Task 8 `poseAt is order-independent`, Task 10 `fx is order-independent`.
2. **A vocal file that doesn't match the film** (different sample rate, a few seconds longer or shorter, mono) must still play in sync: it is resampled, trimmed or padded to 165 s, upmixed to stereo, and warns when the length is off by more than 0.5 s. Test: Task 3 `fitStem`.
3. **Cancelling or failing an export, then exporting again** must give a complete, correct file with no reload. Test: Task 17 `ExportSession cancel then rerun`.
4. **A browser window that isn't 16:9** must letterbox the preview to 16:9, so the captions and bubbles sit where they will in the export. Test: Task 16 `fitRect`.
5. **Captions rendered before the Baloo 2 font has loaded** would export with the wrong font. The preview and export both wait for `document.fonts.load` (up to 3 s) and share one font stack, so if the font fails they both fall back to the same one. Test: Task 17 `export waits for fonts`.
6. **Seeking during a prop handoff** (the brush moving from Munni to Bholu) must not depend on where the playhead was before. Test: Task 8 `attachProps is order-independent`.

---

## File map

```
src/scenes/bholu/
  score.ts        tempo, grid, SCENES, REWIND, music + sfx event tracks, query helpers
  lyrics.ts       LYRICS (word timings), BUBBLES, CARDS, lyricAt()
  synth.ts        synth(SR): Stems          synth.worker.ts   worker wrapper
  mix.ts          AUDIO_CONFIG, mixStems, fitStem          wav.ts   encodeWav
  guide.ts        renderGuide(SR)            audio.ts  renderStems(), FilmAudio
  look.ts         PAL, clay materials, canvasTex (node-safe)
  characters/character.ts   types + blendPose + NEUTRAL_FACE
  characters/face.ts        buildFace(): shared eye/brow/mouth rig
  characters/bholu.ts munni.ts mithu.ts critters.ts
  props.ts        prop meshes + HOLDS + holderAt()
  acting/states.ts  acting/tracks.ts  acting/act1.ts act2.ts act3.ts
  world.ts  fx.ts  film.ts  engine.ts  overlay.ts  export.ts
  __tests__/*.test.ts
src/pages/BholuPage.tsx   src/styles/bholu.css
modify: src/App.tsx, src/components/shared/SiteNav.tsx, src/pages/HomePage.tsx,
        package.json, README.md, src/scenes/bholu/SCRIPT.md
```

---

### Task 1: Test harness, the time grid and the scene table

**Files:**
- Modify: `package.json` (add devDependency `vitest@^3.0.5`, script `"test": "vitest run"`)
- Create: `src/scenes/bholu/score.ts`, `src/scenes/bholu/__tests__/score.test.ts`

**Interfaces:**
- Produces:
  - constants `BPM=96`, `BEAT=0.625`, `BAR=2.5`, `BARS=66`, `DUR=165`, `FPS=30`, `FRAMES=4950`
  - `B(bar: number, beat?: number): number`
  - `interface Scene { id: number; name: string; bar0: number; bar1: number; t0: number; t1: number }`
  - `SCENES: Scene[]` (12 entries)
  - `sceneAt(t: number): Scene` (clamped to [0, DUR))
  - `REWIND = { t0: 7.5, t1: 9.375 }`

- [ ] **Step 1: Write failing tests** in `score.test.ts`:
  - `grid`: `expect(DUR).toBe(165); expect(BARS*BAR).toBe(165); expect(FRAMES).toBe(DUR*FPS)`
  - `scene table matches spec`: `SCENES.map(s=>[s.bar0,s.bar1])` equals `[[0,3],[3,7],[7,16],[16,21],[21,26],[26,34],[34,42],[42,46],[46,54],[54,57],[57,62],[62,66]]`, and the names equal spec §8's (`'The Stinky Yawn'` … `'The Fly Returns'`)
  - `scenes are contiguous`: each `s.t0 === prev.t1`, and the last `t1 === DUR`
  - `sceneAt`: `sceneAt(0).id===1`, `sceneAt(40).id===4`, `sceneAt(39.99).id===3`, `sceneAt(164.99).id===12`, `sceneAt(500).id===12`, `sceneAt(-1).id===1`
- [ ] **Step 2:** `npm install` then `npx vitest run src/scenes/bholu/__tests__/score.test.ts`. Expect a FAIL (module not found).
- [ ] **Step 3:** Implement `score.ts`. Its header comment states that it is pure data and imported by the Worker, so it must not touch the DOM or three.js.
- [ ] **Step 4:** Run the tests: PASS. Then `npm run typecheck`: clean.
- [ ] **Step 5:** Commit: `feat(bholu): time grid and scene table`

### Task 2: Lyrics, dialogue, cards and the music/SFX score

**Files:**
- Create: `src/scenes/bholu/lyrics.ts`, `__tests__/lyrics.test.ts`
- Modify: `src/scenes/bholu/score.ts` (add tracks)

**Interfaces:**
- Consumes: Task 1 grid, `B`, `SCENES`, `REWIND`.
- Produces (score.ts):
  - `interface Ev { t: number; d: number; m: number; v: number; k?: string; notes?: number[] }`
  - `MUSIC = { lead, marimba, harmonium, dholak, bass }: Record<string, Ev[]>`
  - `SFX: Record<SfxName, Ev[]>` with `SfxName` = `'yawn'|'stink'|'buzz'|'faint'|'bonk'|'splash'|'rooster'|'snore'|'squawk'|'swoosh'|'plip'|'scrub'|'pop'|'achoo'|'gargle'|'spit'|'ting'|'giggle'|'quack'|'croak'|'rewind'|'whistle'`
  - `last(ev: Ev[], t): Ev|null`, `env(ev: Ev[], t, decay): number`
- Produces (lyrics.ts):
  - `interface LyricWord { text: string; t0: number; t1: number }`
  - `interface LyricLine { scene: number; text: string; words: LyricWord[]; t0: number; t1: number }`
  - `LYRICS: LyricLine[]`, `lyricAt(t): { line: LyricLine; word: number } | null` (`word` = index of the word being sung, −1 before the first)
  - `type Speaker = 'munni'|'bholu'|'mithu'`
  - `interface Bubble { speaker: Speaker; text: string; t0: number; t1: number; icons?: ('sun'|'moon'|'timer')[] }`, `BUBBLES: Bubble[]`
  - `interface Card { kind: 'title'|'earlier'|'end'; text: string; t0: number; t1: number }`, `CARDS: Card[]`

The melody is the source of word timing. Write each lyric line as syllable notes `[midi, beats, syllable]`, where a word is one or more syllables. `lead` events and `LyricWord` times are both derived from that one array, so they cannot disagree. The exact melody, chords and drums are the builder's call (spec §12): G major, singable, with marimba/flute fills between lines and a recurring instrumental hook (spec §7).

- [ ] **Step 1: Write failing tests:**
  - `lyric copy is verbatim`: `LYRICS.map(l=>l.text)` deep-equals the 22 sung lines of spec §8, in time order: scene 3 ×4, scene 4 ×2, scene 6 ×4, scene 7 chorus ×4, scene 9 the same chorus ×4, scene 10 ×2, scene 11 ×2. Keep the expected array literally in the test.
  - `lines sit in their scenes`: each `line.t0 >= SCENES[line.scene-1].t0 && line.t1 <= …t1`
  - `scene 3 leaves bar 11 free`: no word of any line overlaps `[B(11), B(12))`
  - `words ordered`: within a line, `w.t0 < w.t1 <= next.t0`, and `line.words.map(w=>w.text).join(' ')` equals the text without punctuation
  - `lead matches words`: every lead `Ev` lies inside exactly one `LyricWord`, except for marked fills (`k==='fill'`)
  - `bubble copy`: `BUBBLES.map(b=>b.text)` equals the spoken lines of spec §8 verbatim, in time order. There are 10 entries:
    - Munni's `'Bholu! When did you last brush?!'` appears twice, in 1c and again in 4a
    - `'Smile, Bholu!'`
    - `'…Who, me?'`
    - `'Squawk! Tooth trouble? Mithu to the rescue!'`
    - `'Back teeth!'` (B(38))
    - `'Say aaah!'`
    - `'EWWW!'`
    - `'Two minutes, every morning and every night! Squawk!'` with `icons:['sun','moon','timer']`
    - `'Your turn! Show me your sparkle!'`
  - `nothing in the rewind`: no bubble, card or lyric overlaps `[REWIND.t0, REWIND.t1)`. The `'earlier'` card starts at or after `REWIND.t1`.
  - `no tail`: every music and sfx `Ev` has `t + d <= DUR`. The final harmonium chord starts at `B(65)`.
  - `lyricAt`: at the midpoint of the 3rd word of line 0 it returns `{line: LYRICS[0], word: 2}`; at `B(11)+0.1` it returns null.
- [ ] **Step 2:** Run: FAIL.
- [ ] **Step 3:** Implement `lyrics.ts` and the tracks in `score.ts`. Place SFX cues at the spec §8 beat each one names. For example, `achoo` lands at the start of scene 6's line 4, `plip` at `B(35)`, and `ting` at `B(57)`.
- [ ] **Step 4:** Run: PASS. `npm run typecheck`: clean.
- [ ] **Step 5:** Commit: `feat(bholu): lyrics, dialogue and score`

### Task 3: Audio: synth stems, mixing, vocal slot, guide track, player

**Files:**
- Create: `synth.ts`, `synth.worker.ts`, `mix.ts`, `wav.ts`, `guide.ts`, `audio.ts`
- Create: `__tests__/mix.test.ts`, `__tests__/synth.test.ts`

**Interfaces:**
- Consumes: `MUSIC`, `SFX`, `DUR`.
- Produces:
  - `type Stereo = { L: Float32Array; R: Float32Array }`
  - `interface Stems { SR: number; music: Stereo; sfx: Stereo }`
  - `synth(SR: number): Stems` (each channel is `Math.round(DUR*SR)` samples)
  - `interface AudioConfig { music: number; sfx: number; vocals: number }`, `AUDIO_CONFIG: AudioConfig = { music: 1, sfx: 0.9, vocals: 1 }`
  - `mixStems(s: Stems, g: AudioConfig, vocals?: Stereo|null): Stereo` (soft limiter at ±0.98)
  - `fitStem(chans: Float32Array[], srcSR: number, SR: number, dur: number): { stem: Stereo; lengthErrorS: number }`
  - `encodeWav(st: Stereo, SR: number): ArrayBuffer` (16-bit PCM)
  - `renderGuide(SR: number): Stereo` (lead + a 1-bar count-in click before the first sung line + a click on every beat, at film length)
  - `renderStems(): Promise<Stems>` (Worker, falls back to the main thread)
  - `class FilmAudio { constructor(s: Stems, clock?: () => number); play(from?: number); pause(); seek(t: number); time(): number; readonly playing: boolean; setMuted(m: boolean); setVocals(v: Stereo|null); mixed(): Stereo; dispose() }`. `clock` defaults to `() => ctx.currentTime` and is injectable for tests.

Adapt the instrument and reverb techniques from `src/scenes/chaiwala/synth.ts` and `audio.ts` by copying them into the new files. Do not edit the Chaiwala files. Every effect is faded out by 164.9 s.

**Master clock: `FilmAudio.time()` is an offset clock, never the raw `AudioContext.currentTime`.**
- `play(from)` records `startFilm = from` and `startCtx = clock()`, and starts the source at offset `from`.
- `time()` returns `clamp(startFilm + (clock() - startCtx), 0, DUR)` while playing, and the frozen `pausedAt` while paused.
- `pause()` freezes `pausedAt = time()`. `seek(t)` while playing restarts the source at `t` with a new `startCtx`; while paused it just sets `pausedAt = t`.
- Muting changes the gain only and never touches the clock.
- If the context is suspended (a hidden tab), `clock()` stops advancing, so `time()` stops too.
- At `DUR`, playback stops and `time()` holds `DUR`.

`fitStem` resamples with a windowed-sinc (Lanczos, a=8) anti-aliasing resampler, not linear interpolation.

- [ ] **Step 1: Write failing tests:**
  - `synth length & silence` (with `SR=8000` to keep it fast): both stems have length 1320000, `max(|x|)` over the last 0.1 s is `< 1e-3`, and the music stem's peak is `> 0.1`
  - `synth deterministic`: two calls are bit-identical
  - `mixStems gains`: with `music:0, sfx:0`, the vocals-only output equals the vocals (within the limiter's tolerance)
  - `fitStem`: mono 44.1 kHz audio 167 s long → stereo at 48 kHz with length `165*48000` and `lengthErrorS≈2`. Audio of 160 s is padded with zeros. L equals R for mono input.
  - `encodeWav`: the header starts with `RIFF` and contains `WAVE`, the data size is `n*4`, and the sample rate field is `SR`
  - `renderGuide`: length `DUR*SR`, with a non-zero click within 5 ms of each `B(n)` in scene 3
  - `fitStem anti-aliases`: a 20 kHz sine at 48 kHz, resampled to 22.05 kHz, comes out with RMS < 0.01, where a naive resampler would alias it to ~2 kHz at full level
  - `FilmAudio clock` (fake `clock`, with the AudioContext stubbed):
    - clock=100, `seek(60)`, `play()`, clock→103: `time()` is 63
    - `pause()`, clock→110: `time()` is still 63
    - `play()`, clock→112: `time()` is 65
    - `setMuted(true)`: `time()` is unchanged
    - clock frozen (suspended context): `time()` is constant
    - `play(164)` and clock +5: `time()` is 165
- [ ] **Step 2:** Run: FAIL.
- [ ] **Step 3:** Implement the files.
- [ ] **Step 4:** Run: PASS (the synth test should take under ~20 s). `npm run typecheck`: clean. Write a full-rate WAV of `mixStems(synth(44100), AUDIO_CONFIG)` to the scratchpad and listen through. It must sound like a complete children's arrangement without vocals (spec §7), not an empty backing track. Rework the arrangement in `score.ts` if it doesn't.
- [ ] **Step 5:** Commit: `feat(bholu): synthesised stems, vocal slot and guide track`

### Task 4: Character core: interface, face rig, pose blending, clay look

**Files:**
- Create: `characters/character.ts`, `characters/face.ts`, `look.ts`, `__tests__/character.test.ts`

**Interfaces:**
- Produces:
  - `type MouthShape = 'neutral'|'smile'|'grin'|'o'|'ew'|'yawn'|'whistle'|'gargle'`
  - `interface FaceControls { eyeOpenL: number; eyeOpenR: number; lookX: number; lookY: number; browL: number; browR: number; browUp: number; mouth: Partial<Record<MouthShape, number>>; mouthOpen: number; cheekPuff: number; blush: number; squash: number; teethClean: number; backTeethClean: number }`. `teethClean` covers the front teeth and `backTeethClean` the back teeth; they blend independently.
  - `NEUTRAL_FACE: FaceControls`
  - `type Vec3 = [number, number, number]`
  - `interface Pose { root?: { pos: Vec3; rotY: number }; joints: Record<string, Vec3>; face: Partial<FaceControls> }`, where joint values are Euler XYZ in radians
  - `blendPose(a: Pose, b: Pose, k: number): Pose` (lerp; mouth weights lerp per key; missing joints count as 0)
  - `interface Character { name: string; root: THREE.Group; joints: Record<string, THREE.Object3D>; anchors: Record<string, THREE.Object3D>; apply(p: Pose): void; dispose(): void }`
  - `buildFace(opts: FaceOpts): { group: THREE.Group; set(f: FaceControls): void }`, where `FaceOpts` = eye spacing and size, brow colour, mouth width, `hasTeeth`, `muzzle: 'buffalo'|'girl'|'beak'`
  - look.ts:
    - `PAL` (spec §6 colours: Bholu body `#4d5666`, …)
    - `clay(color, rough = 0.68): THREE.MeshPhysicalMaterial` (sheen 0.3)
    - `canvasTex(w, h, draw: (ctx) => void): THREE.Texture`, which returns a 1×1 `DataTexture` when `typeof document === 'undefined'` so tests run in Node

`apply()` resets **everything** to rest, then applies the pose: every joint's rotation, the root's position and rotation, and every face control (to `NEUTRAL_FACE` before the pose's face values are merged in). So applying pose A, then pose B, gives the same result as applying B alone (no state is carried over).

- [ ] **Step 1: Write failing tests:**
  - `blendPose midpoint`: joint `[0,0,0]`→`[1,2,0]` at k=0.5 gives `[0.5,1,0]`. Mouth `{grin:1}`→`{o:1}` gives `{grin:0.5,o:0.5}`.
  - `blendPose endpoints`: k=0 deep-equals a, k=1 deep-equals b (for keys in both)
  - `buildFace set is idempotent`: `set(f)` twice gives the same world matrices
  - `blendPose teeth independent`: `{teethClean:1, backTeethClean:0}`→`{teethClean:1, backTeethClean:1}` at k=0.5 gives `{teethClean:1, backTeethClean:0.5}`
- [ ] **Step 2:** Run: FAIL. **Step 3:** Implement. **Step 4:** Run: PASS, typecheck clean.
- [ ] **Step 5:** Commit: `feat(bholu): character interface, face rig and clay materials`

### Task 5: Bholu

**Files:**
- Create: `characters/bholu.ts`, `__tests__/bholu.test.ts`

**Interfaces:**
- Consumes: Task 4.
- Produces:
  - `buildBholu(): Character`
  - `BHOLU_JOINTS`: `['hips','spine1','spine2','neck','head','jaw','earL','earR','tail']`, plus for each leg `L ∈ {FL,FR,BL,BR}`: `` `leg${L}_upper` ``, `` `leg${L}_lower` ``, `` `leg${L}_fetlock` ``, `` `leg${L}_hoof` ``
  - anchors: `mouth`, `noseTip`, `headTop`, `hoofGripL`, `hoofGripR` (on the front hooves)

Sculpt to spec §6:
- chibi proportions, with the head about 40% of his body
- horns, a wide muzzle and heavy lids
- a row of flat teeth plus a tongue
- cloven front hooves with flex at the fetlock

`face.teethClean` blends the front teeth from stained yellow-green to white, and `face.backTeethClean` does the same for the back teeth (Task 4's `FaceControls`). That lets scene 8 show clean front teeth while the back teeth are still dirty.

- [ ] **Step 1: Write failing tests:**
  - `has every joint and anchor`: every name in `BHOLU_JOINTS` and every anchor above exists
  - `apply is stateless`: `apply(A); apply(B)` gives the same world matrices **and face/teeth material values** as `apply(B)` on a fresh build, where A moves the root and sets `teethClean=1` and B sets neither
  - `teethClean drives colour`: the front-tooth colour at 0 differs from the colour at 1, and at 1 it is within 0.05 of `PAL.teethClean`
  - `back teeth independent`: `face.teethClean=1, backTeethClean=0` leaves the back-tooth colour stained
  - `sitting pose keeps hooves free`: in `SIT_POSE` (exported) the `hoofGripR` world position is above the hips
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS, typecheck clean.
- [ ] **Step 5:** Commit: `feat(bholu): Bholu the cartoon buffalo`

### Task 6: Munni, Mithu and the critters

**Files:**
- Create: `characters/munni.ts`, `characters/mithu.ts`, `characters/critters.ts`, `__tests__/cast.test.ts`

**Interfaces:**
- Produces:
  - `buildMunni(): Character`
    - joints: `hips, spine, neck, head, jaw, braidL, braidR, armL_upper, armL_lower, handL, armR_upper, armR_lower, handR, legL_upper, legL_lower, legR_upper, legR_lower`
    - anchors: `handL, handR, mouth, headTop`
  - `buildMithu(): Character`
    - joints: `body, neck, head, beak, headMirror, wingL, wingR, tail, legL, legR`
    - anchors: `footL, footR, beak, headTop`
  - `buildFly(): Character`
    - joints: `body, wingL, wingR`
    - anchors: `body`
  - `buildDuck(seed: number): Character`
    - joints: `body, neck, head, tail`
  - `buildFrog(): Character`
    - joints: `body, head, armL, armR, legL, legR`
    - anchors: `handL` (for pinching its nose)

Follow spec §6:
- Munni: braids with red ribbons and a marigold/pink block-print kameez (`canvasTex`). No dupatta.
- Mithu: neck ring and a flip-down head mirror.
- Fly: huge eyes and an `xEyes` face flag (add `xEyes?: number` to the fly's face set).

- [ ] **Step 1: Write failing tests:** for each builder, every listed joint and anchor exists and `apply` is stateless (the same pattern as Task 5). Also `three ducks differ`: `buildDuck(1)` and `buildDuck(2)` differ in at least one colour or scale.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS, typecheck clean.
- [ ] **Step 5:** Commit: `feat(bholu): Munni, Mithu, fly, ducks and frog`

### Task 7: Character showcase and the quality gate

**Files:**
- Create: `engine.ts` (first version: renderer, clay lighting, post pipeline like Chaiwala's, `createEngine(canvas, progress, { showcase: true })`)
- Create: `src/pages/BholuPage.tsx` (first version: loads the engine and renders the showcase when `?showcase` is present), `src/styles/bholu.css`
- Modify: `src/App.tsx` (lazy route `/bholu`)

**Interfaces:**
- Produces: `interface Engine { render(t: number): void; resize(w: number, h: number): void; dispose(): void; info(): { calls: number; tris: number; scene: number; shot: number }; heads(): Record<Speaker, { x: number; y: number; visible: boolean }> }`. `heads()` returns normalised 0..1 screen positions of the `headTop` anchors after the last `render`.
- Showcase: `render(t)` cycles every 4 s through these stations, with a turntable camera, **under the film's actual morning key, fill and post-processing, on a patch of the pond-bank ground** (not a studio light):
  1. front, side and three-quarter views of each character
  2. Bholu's expressions (sleepy, proud_grin, sniff_confused, disgust, laughing, sparkle_grin)
  3. Bholu's eye movements: a look left/right/up/down, a blink, and the heavy-lid droop
  4. Bholu's four-legged wobbly walk cycle (a temporary in-place loop; the real `walk` state comes in Task 8), then him sitting on his haunches
  5. Bholu sitting and holding the toothbrush in `hoofGripR`, with a close-up on the hoof grip, plus hiding it behind his back
  6. `teethClean` / `backTeethClean` sweeping 0→1
  7. Munni's expressions, then Mithu with his mirror flipped down

- [ ] **Step 1:** Implement the showcase engine and page, then `npm run dev`.
- [ ] **Step 2:** Capture screenshots at `http://localhost:5173/bholu?showcase&t=<station start>` for each station (browser tool or manual), and save them to `docs/superpowers/showcase/` (git-ignored if they're large).
- [ ] **Step 3:** Self-check against spec §6 and the anti-goals:
  - no visible primitive seams
  - recognisable silhouettes
  - eyes with two highlights
  - hooves read as hooves
  - consistent palette

  Fix anything that fails and capture again.
- [ ] **Step 4:** `npm run typecheck && npm run build`: clean. Commit: `feat(bholu): character showcase`
- [ ] **Step 5: STOP. Send the screenshots to the user and ask for approval.** Loop on their feedback (Tasks 5–7 files only) until they approve. Record the approval date in the spec's status line and commit.

### Task 8: Acting system and props

**Files:**
- Create: `acting/states.ts`, `acting/tracks.ts`, `props.ts`, `__tests__/acting.test.ts`

**Interfaces:**
- Consumes: Pose types; the characters' joint names.
- Produces:
  - `type Who = 'bholu'|'munni'|'mithu'|'fly'|'duck0'|'duck1'|'duck2'|'frog'`
  - `type StateFn = (local: number, dur: number, p: Record<string, number>) => Pose`
  - `STATES: Record<Who, Record<string, StateFn>>`, containing every state in spec §5 "Action states"
  - `interface Track { who: Who; state: string; t0: number; t1: number; p?: Record<string, number> }`
  - `registerTracks(list: Track[])` (the act files call it). `TRACKS(): readonly Track[]`.
  - `poseAt(who: Who, t: number): Pose`: the active track's state, with a 0.3 s `blendPose` crossfade into each track from the previous one. Outside all tracks, the character holds the last pose. Before its first track, it holds the first track's pose at local 0.
  - `type PropId = 'brush'|'miniBrush'|'paste'|'tube'|'datun'|'mirror'|'lota'|'cup'|'feather'`
  - (Added in Task 8's fix round.) Teeth come from a pure curve, not from tracks: `interface TeethKey { t; front; back }`, `registerTeeth(keys)`, `teethAt(t)`, overlaid by `poseAt('bholu')`. They are dirty (0,0) when there are no keys. The act files register teeth keys. The paste rides the tube nozzle until it is handed to the brush.
  - `interface Hold { prop: PropId; who: Who | 'world'; anchor: string; t: number }`
  - `registerHolds(list: Hold[])`, `holderAt(prop, t): Hold | null`
  - `buildProps(): Record<PropId, THREE.Object3D>`
  - `HANDOFF = 0.25` (s)
  - `PROP_OFFSETS: Record<PropId, Record<string /*anchor*/, { pos: Vec3; rot: Vec3 }>>`: the fixed grip offset of each prop on each anchor it can be held by
  - `propWorldAt(prop, t, cast): THREE.Matrix4`: **pure in `t`**. It reads only the holders' anchor world matrices *at this `t`* (the cast must already have `poseAt(…, t)` applied) and the fixed `PROP_OFFSETS`. Outside a handoff, the result is anchor × offset. Inside `[hold.t, hold.t + HANDOFF)`, it interpolates (position lerp, quaternion slerp, smoothstep k) between the *previous* holder's anchor × offset and the new holder's anchor × offset, both evaluated at the current `t`. It never reads a prop's previously rendered transform.
  - `attachProps(props, cast, t)`: keeps every prop parented to the scene root and sets its matrix to `propWorldAt(prop, t, cast)`. There is no re-parenting, so there's no hidden state.

- [ ] **Step 1: Write failing tests** (register synthetic tracks in the test):
  - `poseAt deterministic`: called twice at the same t, it deep-equals itself
  - `poseAt is order-independent`: `poseAt('bholu',100)` then `poseAt('bholu',5)` deep-equals `poseAt('bholu',5)` in a fresh module (`vi.resetModules`)
  - `crossfade continuity`: at each track boundary `t0`, the joint difference between `t0-1e-4` and `t0+1e-4` is `< 0.01` rad
  - `every state exists`: every state named in spec §5 is a key of `STATES[who]`
  - `holderAt`: with holds `[brush→munni.handR @0, brush→bholu.hoofGripR @10]`, `holderAt('brush',9.9).who==='munni'` and `holderAt('brush',10).who==='bholu'`
  - `attachProps is order-independent`: build the cast and props. Evaluate the brush's world matrix at t=10.1 (mid-handoff) after each of three seek sequences, with the cast posed at each t before `attachProps`: (a) 10.1 directly; (b) 10 → 30 → 10.1; (c) 50 → 8 → 10.1. All three matrices are equal (to 1e-9).
  - `handoff has no jump`: the brush's world position at `10 - 1e-4` and at `10 + 1e-4` differs by < 1e-3
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS, typecheck clean.
- [ ] **Step 5:** Commit: `feat(bholu): pure acting tracks and prop holds`

### Task 9: The village pond world and the morning sky

**Files:**
- Create: `world.ts`, `__tests__/world.test.ts`

**Interfaces:**
- Produces:
  - `buildWorld(): { group: THREE.Group; skyU: SkyUniforms; water: { u: { time: { value: number } } }; update(t: number): void }`
  - `dayAt(t): { sunDir: THREE.Vector3; sun: THREE.Color; sunI: number; zen: THREE.Color; hor: THREE.Color; fog: THREE.Color; fogD: number; mist: number }`
  - `POND: { cx: number; cz: number; rx: number; rz: number }`, `inPond(x: number, z: number): boolean`
  - `PLACES`: named spots used by the acts: `bankMud`, `lilyFly`, `lilyFrog`, `munniPath`, `rowFacingCam`, `spitSpot`

Contents from spec §6:
- the johad with lily pads, lotus and reeds
- the mud bank
- a keekar tree
- flat-roofed mud-brick houses, a hand pump and a charpai
- mustard fields
- a roof for the rooster

The sun rises through scene 2 and reaches a clear morning by scene 11. `spitSpot` is on the bank, outside the pond.

- [ ] **Step 1: Write failing tests:**
  - `sun rises`: the elevation of `dayAt(t).sunDir` is non-decreasing over t = 0, 5, …, 165, and is higher at 160 than at 10
  - `mist fades`: `dayAt(10).mist > dayAt(100).mist`
  - `spit spot is on land`: `inPond(PLACES.spitSpot.x, PLACES.spitSpot.z) === false`
  - `lilies are in the pond`: `inPond` is true for `lilyFly` and `lilyFrog`
- [ ] **Step 2:** FAIL. **Step 3:** Implement. Batch static geometry with `Batch` from Chaiwala's util. **Step 4:** PASS, typecheck clean.
- [ ] **Step 5:** Commit: `feat(bholu): village pond world and morning sky`

### Task 10: Effects

**Files:**
- Create: `fx.ts`, `__tests__/fx.test.ts`

**Interfaces:**
- Consumes: `SFX` cue times; character anchors (passed in as world positions each frame).
- Produces:
  - `buildFX(): FX`
  - `interface FX { group: THREE.Group; update(t: number, a: FxAnchors): void }`
  - `interface FxAnchors { bholuMouth: Vec3; bholuNose: Vec3; flyPos: Vec3; brushHead: Vec3; spitFrom: Vec3; munniPos: Vec3; toolTip: Vec3 }` (munniPos and toolTip were added in Task 10’s fix round)
  - `FX_CUES` holds the times each effect plays, derived from `SFX`:
    - `stinkCloud`
    - `shockwave` (scene 4 only)
    - `faintStars`
    - `snoreBubbles`
    - `splash[]`
    - `geyser` (the achoo)
    - `foam` (scenes 7–9)
    - `bubbleFill` (B(41) onward)
    - `fountain`
    - `rainbow`
    - `ting`
    - `pasteBounce` (B(35))
    - `toolSparkles[]` (scene 5)
    - `rewindFx`
  - `fxState(t: number): Record<string, number>`: a pure per-effect intensity, 0..1

- [ ] **Step 1: Write failing tests:**
  - `fx is order-independent`: `fxState(120)` then `fxState(20)` deep-equals a fresh `fxState(20)`
  - `cues`: `fxState(B(35)+0.05)` is 0 for `foam` and > 0 for `pasteBounce`. `rainbow` is 0 before `B(56)` and > 0.5 at `B(56)+1`. `shockwave` is 0 throughout scene 1.
  - `bubbles fill`: `fxState(B(41.9)).bubbleFill > fxState(B(41)).bubbleFill`
- [ ] **Step 2:** FAIL. **Step 3:** Implement. Use instanced particles, seeded per particle; the position is a closed-form function of `(t - spawn)`. **Step 4:** PASS, typecheck clean.
- [ ] **Step 5:** Commit: `feat(bholu): procedural effects`

### Task 11: Film camera, time mapping, the rewind and the full engine

**Files:**
- Create: `film.ts`, `acting/timemap.ts`, `__tests__/film.test.ts`, `__tests__/timemap.test.ts`
- Modify: `engine.ts` (full film mode: world + cast + props + fx + camera + DOF focus), `BholuPage.tsx` (film mode renders with `?t=`)

**Interfaces:**
- Produces:
  - `interface View { pos: THREE.Vector3; target: THREE.Vector3; fov: number; focus: THREE.Vector3; bokeh: number; shot: number }`
  - `interface Shot { scene: number; name: string; t0: number; t1: number }`
  - `SHOTS: Shot[]` (the beats 1a…12d from spec §8)
  - `registerShotCams(fns: Record<string, (k: number, lin: number, a: CamAnchors) => Omit<View,'shot'>>)`
  - `view(t, a: CamAnchors): View`
  - In `film.ts`:
    - `pictureTime(t): number`: inside `REWIND`, it maps linearly from `B(3)` down to `0`; everywhere else it returns `t`. This is the **only** thing `pictureTime` does.
    - The camera is `view(pictureTime(t), …)`. During the rewind, the scene 1 shots replay in reverse. Elsewhere the camera always runs on real film time, including scene 4.
  - In `acting/timemap.ts`:
    - `type FxName = keyof ReturnType<typeof fxState>`
    - `interface Replay { performers: Who[]; fx: FxName[]; t0: number; t1: number; offset: number }`. Inside `[t0, t1)`, the listed performers and effects are evaluated at `t - offset`.
    - `REPLAYS: Replay[]`, filled in by Task 12. It is empty until then.
    - `poseTimeFor(who: Who, t: number): number` returns `pictureTime(t)`, then minus `offset` if a replay covering `t` lists `who`
    - `fxTimeFor(fx: FxName, t: number): number`: the same, for effects
    - The engine calls `poseAt(who, poseTimeFor(who, t))` and gives each effect `fxTimeFor(name, t)`. Props use the cast as already posed, evaluated at `poseTimeFor('bholu', t)` for the brush and the same rule for each holder. The camera, world (sky, water) and overlay use `t` (the camera via `pictureTime`).

- [ ] **Step 1: Write failing tests:**
  - `shots tile the film`: they are contiguous from 0 to DUR, and each `t0` is a multiple of `BEAT` (to 1e-9)
  - `every scene has its beats`: the shot names per scene equal spec §8's beat ids (`['1a','1b','1c']`, …)
  - `rewind`: `pictureTime(REWIND.t0)≈B(3)`, `pictureTime(REWIND.t1-1e-6)≈0`, it is strictly decreasing inside the rewind, and `pictureTime(20)===20` and `pictureTime(42.5)===42.5`
  - `timemap only touches listed performers` (register a test replay `{performers:['fly'], fx:['faintStars'], t0:40, t1:47.5, offset:40}`):
    - `poseTimeFor('fly',42.5)===2.5` and `poseTimeFor('duck0',42.5)===42.5`
    - `fxTimeFor('faintStars',42.5)===2.5` and `fxTimeFor('shockwave',42.5)===42.5`
    - outside the window, `poseTimeFor('fly',48)===48`
    - in the rewind, `poseTimeFor('fly',8)===pictureTime(8)`
- [ ] **Step 2:** FAIL. **Step 3:** Implement `film.ts` (with placeholder shot cameras) and `timemap.ts`. Wire the full engine: `render(t)` = per-`Who` `poseAt(who, poseTimeFor(who,t))` → `attachProps` → `fx.update` (per-effect `fxTimeFor`) → `world.update(t)` → `view(pictureTime(t))` → composer.
- [ ] **Step 4:** PASS. Then `npm run dev`: `/bholu?t=30` renders the world and cast without errors. **Repeat-render check** in the browser console:
  - `__bholu.engine.render(30)`, read the pixels of a 64×64 centre crop into a hash, then `render(120)`, `render(30)`, and hash again: the two hashes are equal
  - the same check with `render(30)` called twice in a row

  Add a dev-only `__bholu.frameHash(t)` helper for this.
- [ ] **Step 5:** typecheck and build clean. Commit: `feat(bholu): camera, rewind and film engine`

### Task 12: Act 1, scenes 1–4

**Files:**
- Create: `acting/act1.ts` (tracks, holds and shot cameras for scenes 1–4), `__tests__/act1.test.ts`

**Interfaces:**
- Consumes: `registerTracks`, `registerHolds`, `registerShotCams`, `PLACES`, `B`.
- Produces: `ACT1_TRACKS: Track[]` (also registered on import).

The beats are in spec §8, scenes 1–4.

**One performance, replayed:** the yawn, the stink cloud, the fly faint and Munni's double-take are written once, in scene 1's time range (bars 0–3, 7.5 s). The scene 4 wide angle (4a, bars 16–20) replays that moment through `REPLAYS` (Task 11), not through `pictureTime`. `act1` registers:
- `YAWN_OFFSET = B(16)` (40 s)
- `{ performers: ['bholu','munni','fly'], fx: ['stinkCloud','faintStars'], t0: B(16), t1: B(19), offset: YAWN_OFFSET }`

That covers exactly the 7.5 s of the original. From `B(19)` to `B(21)`, Bholu and Munni run on their own scene 4 tracks: Bholu closes his mouth and does the 4b sniff and "Who, me?", and Munni holds her nose. The fly stays fainted on its lily pad, holding the final `faint_drop` pose. The ducks, frog, flowers and `shockwave` have their own tracks at real film time from `B(16)` and are not in the replay. The camera runs on real time and frames the wide shot. The second `'Bholu! When did you last brush?!'` bubble sits at the scene 1 bubble's time plus `YAWN_OFFSET`, so it lines up with the replayed Munni.

- [ ] **Step 1: Write failing tests:**
  - `one fly faint`: exactly one fly track has `state==='faint_drop'`, and it lies inside `[B(1), B(2)]`
  - `scene 4 replays it`:
    - `poseTimeFor('fly', B(17))===B(1)`, `poseTimeFor('bholu', B(17))===B(1)`, `poseTimeFor('duck0', B(17))===B(17)`, `fxTimeFor('shockwave', B(17))===B(17)`
    - `poseTimeFor('bholu', B(19.5))===B(19.5)`: the replay has ended
    - no fly track starts inside `[B(16), B(21)]`
  - `fly stays fainted after the replay`: the fly's root position at `B(20)` equals its position at the end of `faint_drop` (to 1e-6)
  - `replayed bubble lines up`: the scene 4 Munni bubble's `t0` equals the scene 1 bubble's `t0 + YAWN_OFFSET`
  - `proud grin in the free bar`: Bholu's track covering `[B(11), B(12)]` has `state==='proud_grin'`
  - `ducks and frog only react`: the duck and frog tracks lie only in scenes 2, 4 and 11, plus static idle holds that are off-screen in other shots
- [ ] **Step 2:** FAIL. **Step 3:** Implement the tracks, holds (Munni's lota) and shot cameras. **Step 4:** PASS.
- [ ] **Step 5: Visual review:** screenshot `/bholu?t=` at the middle of each beat 1a–4b. Check each against the spec text, fix it and capture it again. typecheck/build clean. Commit: `feat(bholu): act 1, scenes 1-4`

### Task 13: Act 2, scenes 5–8

**Files:**
- Create: `acting/act2.ts`, `__tests__/act2.test.ts`

The beats are in spec §8, scenes 5–8.

- [ ] **Step 1: Write failing tests:**
  - `brush stays on the hoof while hidden`: across the whole of beat 6a, `holderAt('brush',t)` gives `{who:'bholu', anchor:'hoofGripR'}`, and Bholu's state is `hide_behind_back` then `whistle_innocent`
  - `handoff before 6a`: the brush is held by Munni (`handR`) just before 6a's start, and by Bholu at it
  - `pea-sized paste`: the `paste` prop is held by world/`brush` from `B(35)`, and the exported `PASTE_DOT_RADIUS <= 0.12 * BRUSH_HEAD_LENGTH`
  - `brushing order`: Bholu's states in scene 7 are, in time order, `pick_up`, `brushing` (`p.side=0`, front), the Mithu `point` track at `B(38)`, `brushing` (`p.side=1`), then `brushing` (`p.tongue=1`)
  - `mirror shows dirty back teeth`: Bholu's pose in scene 8 has `face.teethClean >= 0.7` and `backTeethClean <= 0.2`
- [ ] **Step 2:** FAIL. **Step 3:** Implement. Bholu's `teethClean` rises 0→0.7 across scene 7. **Step 4:** PASS.
- [ ] **Step 5: Visual review** of beats 5a–8c, as in Task 12. Commit: `feat(bholu): act 2, scenes 5-8`

### Task 14: Act 3, scenes 9–12

**Files:**
- Create: `acting/act3.ts`, `__tests__/act3.test.ts`

The beats are in spec §8, scenes 9–12.

- [ ] **Step 1: Write failing tests:**
  - `clean by the end of 9`: Bholu's `teethClean` and `backTeethClean` are both 1 at `B(54)`
  - `lota water, not the pond`: `holderAt('lota', B(54))` is held by Munni, `holderAt('cup', B(54)+1)` by Bholu (`hoofGripR`), and the fountain target from `fx` equals `PLACES.spitSpot` (on land)
  - `fly callback`: in scene 12 the fly has `fly_through` and then `land_wiggle`, and its root position during `land_wiggle` is within 0.05 of Bholu's `noseTip` anchor (evaluated with `anchorWorld(who, anchor, t)`, a helper exported from `acting/tracks.ts` that builds the cast once without a renderer, applies `poseAt` and reads the anchor's world position)
  - `ducks return`: the duck tracks in scene 11 have `state==='return'`
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5: Visual review** of beats 9a–12d. Commit: `feat(bholu): act 3, scenes 9-12`

### Task 15: Overlay: karaoke, bubbles and cards

**Files:**
- Create: `overlay.ts`, `__tests__/overlay.test.ts`

**Interfaces:**
- Consumes: `lyricAt`, `BUBBLES`, `CARDS`, `REWIND`, `Engine.heads()`.
- Produces:
  - `interface OverlayState { lyric: { words: string[]; active: number; fade: number } | null; bubbles: { b: Bubble; pop: number }[]; cards: { c: Card; alpha: number }[] }`
  - `overlayState(t): OverlayState` (pure; pop and alpha come from ease-in/ease-out of about 0.2 s)
  - `drawOverlay(ctx: CanvasRenderingContext2D, s: OverlayState, heads: Engine['heads'] return, w: number, h: number): void`

Layout:
- Karaoke sits bottom-centre, with sung words in white and the active word in a marigold highlight.
- Text uses Baloo 2 with a dark soft outline.
- A bubble anchors above its speaker's head and is clamped inside the frame. If the speaker is off-screen, it attaches to the nearest frame edge.
- Icons are drawn as small vector glyphs.

- [ ] **Step 1: Write failing tests:**
  - `hidden during rewind`: for t across REWIND, `overlayState(t)` has a null lyric, no bubbles and no cards
  - `title card`: present in scene 1 (beat 1c), gone by `REWIND.t0`
  - `active word`: at the midpoint of `LYRICS[0].words[2]`, `lyric.active===2`
  - `end card`: the `'end'` card's alpha is 1 at `164.5`
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit: `feat(bholu): karaoke captions, bubbles and cards`

### Task 16: The player page, the route and navigation

**Files:**
- Modify: `BholuPage.tsx` (full player), `bholu.css`, `src/components/shared/SiteNav.tsx` (add `{ to: '/bholu', label: 'Bholu' }`), `src/pages/HomePage.tsx` (add a card like the Chaiwala one)
- Create: `__tests__/layout.test.ts`

**Interfaces:**
- Produces: `fitRect(w: number, h: number, aspect = 16/9): { x: number; y: number; w: number; h: number }` (letterbox), exported from `overlay.ts`.

The player mirrors `ChaiwalaPage`:
- loading progress while the engine and `renderStems()` load in parallel
- a "Play with sound" button
- a timeline with the scene names from `SCENES`
- keys: Space, R, M, F, ←/→ (±2.5 s)
- `?t=` to start at a given time
- `window.__bholu = { engine, audio }`

The WebGL canvas and the overlay canvas are stacked inside a 16:9 letterboxed stage. The loop calls `engine.render(audio.time())`, then `drawOverlay`. Pausing, a hidden tab or a suspended AudioContext freezes `time()`, and the picture follows. Add a "Vocals…" file input (`decodeAudioData` → `fitStem` → `audio.setVocals`) that warns when `lengthErrorS > 0.5`, and a "Download guide track" button (`renderGuide` → `encodeWav`).

- [ ] **Step 1: Write the failing test:** `fitRect`. `(1920,1080)` gives the full rect. `(1000,1000)` gives `{x:0, y:218.75, w:1000, h:562.5}`. `(3000,1000)` gives `w = 1777.78…` centred.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. Then in `npm run dev`:
  - play the film through once
  - seek around and check the frames match on a second seek
  - switch tabs mid-play: the picture freezes with the audio
  - load a test WAV as vocals
  - check that `/`, `/cyberpunk-city`, `/digital-twin` and `/chaiwala` still load
- [ ] **Step 5:** typecheck/build clean. Commit: `feat(bholu): film player page, nav and home card`

### Task 17: MP4 export (and the separate WebM option)

**Files:**
- Modify: `package.json` (add `mp4-muxer@^5.1.3`), `BholuPage.tsx` (export UI)
- Create: `export.ts`, `__tests__/export.test.ts`

**Interfaces:**
- Consumes: `Engine`, `drawOverlay`, `overlayState`, `FilmAudio.mixed()`, `FPS`, `FRAMES`, `DUR`.
- Produces:
  - `frameRange(range?: { t0: number; t1: number }): { first: number; count: number }` (full film = `{0, 4950}`)
  - `AVC_CANDIDATES = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']` (High, Main and Baseline, all level 4.0)
  - `checkMp4Support(): Promise<{ ok: true; video: VideoEncoderConfig; audio: AudioEncoderConfig } | { ok: false; reason: string }>`:
    - tries each AVC candidate at 1920×1080, 30 fps, ~8 Mbps with `VideoEncoder.isConfigSupported`, and keeps the first whose result has `supported === true`
    - then checks `mp4a.40.2` at 48 kHz, 2 channels, 128 kbps with `AudioEncoder.isConfigSupported`
    - returns the **exact configs the browser accepted**; the export uses those, nothing assumed
  - `FRAME_DURATION_US = Math.round(1_000_000 / FPS)` (33333)
  - `durationsMatch(videoS: number, audioS: number, fps = FPS): boolean` (|Δ| ≤ 1/fps)
  - `class ExportSession { constructor(deps: ExportDeps); run(opts: { range?; onProgress(k: number, etaS: number): void; signal: AbortSignal }): Promise<Blob | 'saved'>; }`
  - `ExportDeps` lets tests inject:
    - `renderFrame(t): CanvasImageSource`
    - `audio(): Stereo`
    - `makeVideoEncoder`, `makeAudioEncoder`
    - `makeTarget(): { kind: 'file'|'memory'; ... }`
    - `fontsReady(): Promise<void>`
  - `exportWebmRealtime(stage: HTMLCanvasElement, audio: FilmAudio, signal): Promise<Blob>`

Behaviour (spec §10):
- Waits for `fontsReady()` (`document.fonts.load('bold 48px "Baloo 2"')`, with a 3 s cap) before frame 0.
- Throttles: it does not render frame i+1 while `encodeQueueSize > 4`.
- Keyframe every 60 frames. Every `VideoFrame` is created with `timestamp: Math.round(i * 1e6 / FPS)` and `duration: FRAME_DURATION_US`, **including the last frame**, so the video track ends at 165 s.
- Preview and export draw text with the same `FONT_STACK = '"Baloo 2", "Trebuchet MS", system-ui, sans-serif'` (exported from `overlay.ts`). The page awaits the same `fontsReady()` before its first overlay draw. If Baloo 2 hasn't loaded after 3 s, both use the fallback, so preview and export always match.
- Audio is resampled to 48 kHz and fed in 1024-frame chunks with timestamps derived from the sample index.
- Uses the `showSaveFilePicker` → `FileSystemWritableFileStreamTarget` when available, otherwise `ArrayBufferTarget` with a memory warning.
- After `finalize`, checks `durationsMatch`.
- On abort or error, closes the encoders and the target in `finally`, so a new `run` works.
- The UI disables Export MP4 with `reason` when `checkMp4Support` fails. "Export WebM (real-time)" is a separate button.

- [ ] **Step 1: Write failing tests** (with fake encoders that record `encode` calls):
  - `frameRange`: full gives `{first:0,count:4950}`; `{t0:85,t1:105}` gives `{first:2550,count:600}`
  - `durationsMatch`: `(165,165.02)` is true, `(165,165.05)` is false
  - `ExportSession encodes every frame once`:
    - the fake video encoder receives 4950 frames with `timestamp === Math.round(i*1e6/30)` and `duration === 33333`; the last frame's `timestamp + duration` is ≥ 164_999_000 µs
    - keyframes fall at multiples of 60
    - the audio chunks cover 165 s
  - `uses the accepted configs`: when `checkMp4Support` only accepts `avc1.4d0028`, the fake encoder is configured with exactly that codec string
  - `ExportSession cancel then rerun`:
    - the first `run` gets `AbortController` #1, which is aborted at frame 100: it rejects with `AbortError`, and the fake encoders and target are closed
    - a second `run` on the same session with a **fresh** `AbortController` #2 completes with 4950 frames
    - controller #2's signal is never aborted
  - `export waits for fonts`: `renderFrame` is not called before the `fontsReady` promise resolves
  - `unsupported codec blocks export`:
    - with every AVC candidate stubbed as `{supported:false}`, `checkMp4Support()` returns `ok:false` with a reason that mentions H.264
    - with AVC supported but AAC `{supported:false}`, it returns `ok:false` with a reason that mentions AAC
- [ ] **Step 2:** FAIL. **Step 3:** Implement and wire the UI (progress bar, ETA, cancel, range fields). **Step 4:** PASS. Then, in Chrome, export the full film. Check that the file plays and that `ffprobe` (if available) or the browser's `<video>.duration` reports 165.0 s ±0.04, at 1920×1080. Then export a range and cancel-retry once.
- [ ] **Step 5:** typecheck/build clean. Commit: `feat(bholu): deterministic MP4 export`

### Task 18: Docs and the final check

**Files:**
- Modify: `README.md` (add a Bholu section modelled on the Chaiwala section: route, controls, export, vocals slot), `src/scenes/bholu/SCRIPT.md` (replace it with the final 2:45 script from spec §8), and the spec status line

- [ ] **Step 1:** Write the docs.
- [ ] **Step 2:** `npm test && npm run typecheck && npm run build`: all green.
- [ ] **Step 3:** Run through spec §11 "Definition of done" item by item and note the evidence for each one in the commit body.
- [ ] **Step 4:** Commit: `docs(bholu): README section and final script`
