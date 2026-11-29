# Bholu's Big Stinky Yawn: production blueprint

Date: 2026-11-27 · Status: approved (characters approved at the Task 7 gate, 2026-11-29) · Route: `/bholu`

## 1. Intent

A **2:45 landscape (16:9, 1920×1080) animated kids' song video** for YouTube (a regular video, not a Short) that teaches children to brush their teeth, morning and night. It is built in this repo as a procedural Three.js film, in the same way as `/chaiwala` (`src/scenes/chaiwala/`): every mesh, texture, note and sound is generated in code, and every frame is a pure function of film time `t`. The deliverable is the **MP4 file**. The in-browser player exists to preview the film and to produce that file.

The source story is `src/scenes/bholu/SCRIPT.md` (Munni, Bholu the buffalo, Mithu the parrot, at a Pakistani village pond). This blueprint expands that ~60 s vertical script to 2:45 landscape, following the user's notes: a longer opening gag, more personality for Bholu, brushing broken into small events, a fly callback that pays off, and no crowding.

## 2. Goals, non-goals, anti-goals

**Goals**
- It reads as a coherent children's animated film: a polished, stylised **clay-toy look**, appealing proportions, expressive faces, soft light and a detailed village pond.
- Bholu is memorable because of his acting (proud dirty grin, sniffing his own breath, hiding the brush, disgust at the mirror), not because of dialogue.
- The brushing lesson is clear and visual: a pea-sized amount of toothpaste, front teeth, back teeth, tongue, rinse with clean water, two minutes, morning and night.
- The music and picture are locked: one score drives the synth, the captions and the acting.
- One-click export of a 1080p MP4 with sound, with captions burned in.

**Non-goals**
- *Generating* sung vocals or voice acting in code. The built-in soundtrack is instrumental: the melody plays the tune of the lyrics, karaoke captions carry the words, and spoken lines appear as comic speech bubbles with character sounds (squawk, giggle, achoo). **Real vocals are planned for as an optional track** (see §7.1): recordings can be dropped in later without changing any scene timing.
- Rigged Blender/GLB characters now. The character system only has to make that swap possible later (approach C).
- A vertical Short version, and other languages.
- Interactivity beyond the player controls.

**Anti-goals** (failures even if it technically works)
- It looks like "a collection of basic Three.js shapes".
- A character looks different from one scene to the next.
- The frame is crowded, or a character is on screen with nothing to do.
- Any line or plot beat copied from the reference video (the baby, the buffalo fruit cart, the cow with brushes). All lyrics stay original.
- Gross or scary content for small kids: the stink is a cute green cloud, and the fly faints with stars and later recovers. Nothing dies.
- Lecturing: the lesson comes from what happens on screen, plus one closing line.

## 3. Constraints

- Same stack as the repo: `three` 0.169 + `postprocessing`, React page, Vite 6, TypeScript strict. Imperative Three.js like Chaiwala, not React Three Fiber.
- No asset files for characters, world, textures or audio: all of it is generated in code. Google Fonts may be loaded for caption text, with a system-font fallback.
- Deterministic: the same `t` always gives the same frame (seeded RNG, no `Math.random`, no frame-to-frame state in the picture).
- It must not change or break `/`, `/cyberpunk-city`, `/digital-twin` or `/chaiwala`.
- Desktop browser with WebGL 2. MP4 export needs WebCodecs (Chrome/Edge).

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | Characters built procedurally in code, like Chaiwala | Fast, consistent, no external tools; stylised toy look, not Pixar |
| B | Rigged GLB characters modelled in Blender, with animation clips | Highest ceiling; needs weeks of 3D-artist work or mismatched store models; no buffalo or parrot animation libraries exist |
| **C (chosen)** | **A now, behind a common character interface so GLB rigs can replace the procedural bodies later** | A little more structure up front |

**Chosen: C**, picked by the user. Also decided: **no GSAP**. The score clock is the only timeline.

## 5. Architecture

Folder `src/scenes/bholu/`, page `src/pages/BholuPage.tsx`, styles `src/styles/bholu.css`, route `/bholu` (lazy-loaded like the others), linked from the home page and `SiteNav`.

```
score.ts            tempo, bars, melody (one note per lyric syllable), chords, drums, SFX cues,
                    lyric lines with per-word timing, scene table. Pure data; also imported by the Worker.
synth.ts / synth.worker.ts / audio.ts
                    adapted from chaiwala: kids'-song instruments + all SFX, rendered in a Worker;
                    the audio clock is the film clock
characters/
  character.ts      the common interface (below); the only thing the rest of the film talks to
  face.ts           reusable face rig: eyes, lids, pupils, highlights, brows, mouth shapes, blush
  bholu.ts munni.ts mithu.ts
                    procedural bodies: geometry only, implementing the interface
  critters.ts       fly, 3 ducks, frog (lightweight, the same interface)
acting/
  states.ts         reusable action states per character (below), each a pure pose function
  tracks.ts         per scene: a list of {character, state, t0, t1, params}; blends between states
world.ts            village pond environment, sky, sun path (sunrise → morning)
props.ts            toothbrushes, toothpaste tube, neem datun, Mithu's mirror, Munni's lota
fx.ts               stink cloud, snore bubbles, foam bubbles, splashes, gargle fountain, rainbow,
                    TING sparkle, fainting-fly stars, rewind effect
film.ts             scenes → shots → camera (position/target/fov/focus), cuts on bar lines
overlay.ts          2D canvas layer: karaoke captions, speech bubbles, title and end cards, on-screen text
engine.ts           renderer, lights, post (DOF, bloom, AgX, vignette, light grain), render(t)
export.ts           offline frame-by-frame MP4 export
```

Shared helpers (`clamp`, `lerp`, `sm`, `smoother`, `rng`, `noise1`, `mat`, `Batch`) are imported from `src/scenes/chaiwala/util.ts`, not copied. Chaiwala itself is left untouched.

**Character interface** (the swap point for approach C)

```ts
interface Character {
  root: THREE.Object3D;                 // placed by the film
  joints: Record<JointName, THREE.Object3D>; // named rig: hips, spine, neck, head, jaw, limbs, tail, wings…
  face: FaceControls;                   // eyeOpen L/R, look (x,y), brow L/R (angle, height), mouth shape + open,
                                        // squash/stretch, blush, teethClean 0..1 (Bholu)
  anchors: Record<string, THREE.Object3D>; // mouth, nose tip, hand/foot/beak grip, head top: for FX and props
  apply(pose: Pose): void;              // pose = joint rotations + face values; geometry never reads time
}
```

Bodies only build geometry and apply poses. `acting/` computes poses from `t`. A GLB model later implements the same interface by mapping `JointName` to its bones and `FaceControls` to its morph targets.

**Acting rules:**
- *Timestamp-driven only.* Every pose, position, prop and FX value is computed from the requested film time, e.g. `bholu.apply(bholuPose(t))`. Nothing is incremented from the previous frame. That is what makes seeking, replay, the rewind and the export exact.
- *Props ride their anchors.* A held prop (toothbrush, cup, mirror, datun) is parented to the holder's grip anchor (for Bholu, his hoof-grip). When he hides the brush behind his back, it stays attached to the hoof and moves with it; the scene never positions a held prop by itself. Hand-offs (Munni gives Bholu the brush) re-parent at an exact cue time, keeping the prop's world transform so it doesn't jump.
- *One performance, many angles.* Shared moments, above all the yawn and the fly faint in scenes 1 and 4, use one set of tracks. Scene 4 reuses scene 1's Bholu, fly and Munni tracks as-is and only *adds* tracks (ducks, frog, flowers, shockwave). There is never a second animation of the fly.

**Action states** (pure functions `(localT, params) → Pose`, blended over about 0.2–0.4 s at the edges of each state)
- Bholu: idle, sleeping (with snore cycle), waking, stretching, yawning, proud_grin, sniff_confused, hide_behind_back, whistle_innocent, dive, hiding_nose_only, sneeze_launch, brushing (front / side L / side R / tongue), disgust, laughing, gargling, spit_fountain, sparkle_grin, lean_to_camera.
- Munni: walk, splash, shocked, point, giggle, brush_own_teeth, cheer, lean_to_camera.
- Mithu: fly, swoop, land, talk, point, hold_mirror, brush_with_datun, laugh, flap_cheer.
- Fly: buzz, dizzy_spin, faint_drop (stars), wobble_recover, fly_through, land_wiggle.
- Ducks / frog: paddle, flee (ducks), hold_nose_dive (frog), return.

**Rendering a frame**: `engine.render(t)` → acting poses → camera from `film.ts` → FX → WebGL frame; then `overlay.draw(t)` paints captions and bubbles. The player shows the WebGL canvas with the overlay canvas on top. Export composites both into one frame.

## 6. Look and characters

**Art direction**: clay-toy, like a handmade stop-motion set. Soft rounded forms with no hard edges, slightly matte materials (roughness ~0.6–0.75) with a light sheen on skin and fur, a warm sun key light, a cool sky fill, soft shadows, a gentle DOF, and a bright, saturated but warm palette. Shapes are sculpted (lathe/tube/displaced spheres merged into smooth bodies), not raw primitives. Faces get large glossy eyes with two highlights.

**Bholu** (water buffalo, the star). Chibi proportions: the head is ~40 % of his body. Deep blue-black slate body (#1f2a42) with paler grey stockings, a broad dark flat nose pad with wide-set nostrils, a pale chin, big flattened dark grey-brown crescent horns that sweep out and back from a broad base (ringed), ears sticking out sideways below them, the head carried low and forward, heavy sleepy eyelids, a stubby tail (user feedback, character gate: he must read as a water buffalo, not a cow). A big readable mouth with a continuous band of broad flat teeth and a tongue. `teethClean` 0→1 blends the tooth band from stale yellow with green-yellow plaque at the gumline and between the teeth to bright white. Silhouette test: the horns and the wide muzzle make him recognisable in shadow.

*Body plan (decided by the user): a cartoon animal, not a human in a buffalo suit.*
- **Walking:** on four legs, with a slight funny wobble.
- **Swimming:** four-legged paddling with his head above the water.
- **Sitting:** on his hindquarters like a dog or bear.
- **Front hooves:** he uses them like hands to hold the toothbrush, hide it behind his back (sitting) and wave one hoof. The hooves stay recognisably **buffalo hooves** (cloven, no fingers), with enough stylised flex at the pastern and fetlock to grip, and props attach to a hoof-grip anchor.
- **Face:** flexible brows, lids, mouth and cheeks.
- **Rig joints:** hips, spine ×2, neck, head, jaw, ears, tail, and per leg: shoulder or hip, elbow or knee, fetlock, hoof. A future GLB rig must match this plan.

**Munni** (about 7). The head is ~1/3 of her height. Two dark braids with red ribbons, a marigold-and-pink shalwar kameez with a small block-print pattern (canvas texture), big brown eyes, very expressive brows, chappals. No dupatta (it would need cloth simulation).

**Mithu** (rose-ringed parakeet, the bossy "dentist"). Bright green, red hooked beak, a black-and-pink neck ring, and a tiny dentist's head mirror on a white band. He carries the neem datun and a tiny toothbrush. His wings fold and flap.

**Supporting cast**: the fly (tiny, huge eyes, X-eyes when fainted), 3 white ducks, a green frog on a lily pad. They appear only when they react to the stink and when they return.

**Consistency rule**: each character is built once. Scale, colours and proportions are constants in one place, so there are no per-scene variants.

**World**: a village johad (pond) with lily pads and lotus, reeds, a mud bank where Bholu wallows, a big keekar tree, flat-roofed mud-brick houses, a hand pump, a charpai, and mustard fields to the horizon. The sky runs from sunrise mist (scene 2) to a clear bright morning by the end. The rising sun and the rooster are the "morning" time cue. The closing line covers night.

## 7. Music

96 BPM, 4/4, so 1 bar = 2.5 s. **66 bars = 165 s = 2:45, exactly.** There is no tail past bar 66: the final chord lands on bar 65 and it and the reverb decay and fade to silence inside bar 66, so the film, the soundtrack and the 4,950 frames all describe the same 165 s. A bright major key (G major). The instruments, all synthesised:
- a whistle/flute lead playing the lyric melody, one note per syllable
- marimba-like plucks
- harmonium chords
- dholak/tabla groove
- bass

The arrangement builds: sparse for the dawn scene, the full groove at chorus 1, and the biggest sound for chorus 2.

**It must stand on its own without vocals.** It should be a complete, catchy children's arrangement, not an empty karaoke backing:
- the lead always carries a clear, singable melody;
- counter-melodies and fills (marimba answers, flute trills, dholak fills) go in the gaps between lines;
- there's an instrumental hook that comes back between sections.

SFX are synthesised too: yawn (low groan), stink "whoomp", fly buzz, faint "dweeoo" with a bonk, splash, rooster, snore, squawk, swoosh, toothpaste plop, brushing scrub on the beat, bubble pops, achoo, gargle, spit fountain, TING, giggle, duck quacks, frog croak, and a rewind whirr.

### 7.1 Master clock and the optional vocal track

- **One master clock.** Film time `t` in seconds is the only clock. During playback it comes from the Web Audio context playing the mix, as in Chaiwala; during export it is `frame / 30`. The music, SFX, karaoke word timing, speech bubbles, acting, camera and FX all read `t` (or bar/beat times derived from it in `score.ts`). Nothing keeps its own timer.
- **Audio is built from stems:** `music` (instruments), `sfx`, and an optional `vocals` stem. The synth renders music and sfx as separate buffers, and the player and export mix them with per-stem gain (`audioConfig: { music, sfx, vocals }` in one file).
- **Vocals slot:** if a vocal recording exists (a WAV or MP3 of exactly the film's length, aligned to `t = 0`), it is loaded as the `vocals` stem and mixed into both playback and export. With no file, the slot is silent and nothing changes. Adding vocals later never touches the scene timing, because the bar grid is fixed.
- **Singer's guide:** a "Download guide track" button exports a WAV of the melody plus a count-in click, at the exact tempo and length, so a singer can record lines that line up with the film.

## 8. Final script and scene list

Times in seconds; every scene boundary sits on a bar line.

| # | Scene | Bars | Time |
|---|---|---|---|
| 1 | The Stinky Yawn | 0–3 | 0:00–0:07.5 |
| 2 | Village Morning | 3–7 | 0:07.5–0:17.5 |
| 3 | Wake Up, Bholu! | 7–16 | 0:17.5–0:40 |
| 4 | Stink Explosion | 16–21 | 0:40–0:52.5 |
| 5 | Mithu's Arrival | 21–26 | 0:52.5–1:05 |
| 6 | Bholu's Escape | 26–34 | 1:05–1:25 |
| 7 | First Brushing Song | 34–42 | 1:25–1:45 |
| 8 | The Mirror Surprise | 42–46 | 1:45–1:55 |
| 9 | Everybody Brushes | 46–54 | 1:55–2:15 |
| 10 | Gargle and Rainbow | 54–57 | 2:15–2:22.5 |
| 11 | Sparkling Smile | 57–62 | 2:22.5–2:35 |
| 12 | The Fly Returns | 62–66 | 2:35–2:45 |

### Scene 1: The Stinky Yawn (0:00–0:07.5)
The joke has room to land before the rewind. **Continuity (builder's call):** scene 1 is a flash-forward to the same yawn that scene 3 leads into and scene 4 shows wide. It is staged once, with one set of acting tracks (Bholu's position, the fly's path, the lily pad it faints onto, Munni's blocking), and filmed as two angles: close in scene 1 and wide in scene 4. Munni's "When did you last brush?!" belongs to that moment, so scene 4a includes it from the wide angle, and 4b continues straight on from it. The fly that recovers in scene 12 is this same fly.
- **1a** Medium close-up on Bholu by the pond, eyes half-shut. He opens his mouth wide, slowly (bar 0), revealing yellow teeth.
- **1b** A green stink cloud curls out (bar 1). The fly buzzes into frame, enters the cloud, spins in a dizzy circle with stars, and drops onto a lily pad with a bonk (bars 1–2).
- **1c** Cut to Munni: a big dramatic double-take, hands on cheeks. Bubble: **"Bholu! When did you last brush?!"** (bar 2). The title card *Bholu's Big Stinky Yawn* pops in.

### Scene 2: Village Morning (0:07.5–0:17.5)
- **2a** Rewind: the film literally plays scene 1 backwards at speed (render `t` decreasing), with a whirr and a wobble/scanline effect. **Only the 3D picture runs backwards.** The overlay (title card, speech bubbles, captions) is hidden during the rewind and never plays in reverse. Then the caption **"Earlier that morning…"** appears, playing forwards as normal (bar 3).
- **2b** A wide establishing shot at sunrise: mist on the pond, the sun lifting over the mustard fields, a rooster crows on a roof (bars 4–5).
- **2c** A slow push in on Bholu asleep in the water, only his head out, snore bubbles rising in rhythm. The ducks paddle nearby, and the frog sits on its lily pad (bars 5–7).

### Scene 3: Wake Up, Bholu! (0:17.5–0:40)
9 bars (builder's call): lines 1–2 at bars 7–11, an instrumental bar 11–12 for the grin (3b), lines 3–4 at bars 12–16. Scene 4 shrinks to 5 bars to keep the 66-bar total. Lyrics (2 bars per line):
> Rise and shine, Bholu, sleepy head,
> The sun is up, get out of bed!
> Bholu stretches, big and slow,
> Gives a yawn… oh no, oh no!
- **3a** Munni skips down the bank with a steel lota and splashes Bholu on the beat (lines 1–2). He wakes in stages: one eye, then the other, then a confused blink.
- **3b** Munni: bubble **"Smile, Bholu!"**. Bholu gives a **proud, beaming grin** with dirty teeth, chest out. Munni winces politely (instrumental bar).
- **3c** Bholu climbs out and stretches front legs, back legs and tail (line 3). On "oh no, oh no!" his mouth starts to open and Munni's eyes go wide. Hard cut on the bar line.

### Scene 4: Stink Explosion (0:40–0:52.5)
Lyrics:
> The ducks swim off, the flies fall down,
> The stinkiest yawn in the whole village round!
- **4a** A wide shot of the same yawn as scene 1: a stink-cloud shockwave rolls across the pond, the fly faints onto its lily pad, the ducks flee quacking, the flowers droop, and the frog pinches its nose and dives. Munni's "When did you last brush?!" plays from this angle (bars 16–20).
- **4b** Close-up: Bholu **sniffs his own breath**, cross-eyed, then looks around confused. Bubble: **"…Who, me?"**. Munni nods hard, holding her nose (bar 20–21).

### Scene 5: Mithu's Arrival (0:52.5–1:05)
- **5a** A squawk off-screen. Mithu swoops down over the pond in an arc, trailing a swoosh (bars 21–23).
- **5b** He lands on Bholu's horn and flips his head mirror down. Bubble: **"Squawk! Tooth trouble? Mithu to the rescue!"** He shows the neem datun, then the tiny toothbrush, with a sparkle on each (bars 23–26).

### Scene 6: Bholu's Escape (1:05–1:25)
Lyrics (new verse):
> "Brush? Not me!" said Bholu with a grin,
> He hid the brush and he jumped right in!
> Under the water, just his nose in sight…
> Mithu gave a tickle. ACHOO! What a fright!
- **6a** Munni hands Bholu the toothbrush. He **hides it behind his back** and whistles innocently, looking at the sky. Mithu taps his foot (line 1).
- **6b** Bholu backflops into the pond with a big splash (line 2).
- **6c** A low water-level shot: only Bholu's nostrils and eyes are above the surface, eyes darting left and right. Mithu tiptoes along a reed (line 3).
- **6d** Mithu tickles Bholu's nose with a feather. A huge **ACHOO** launches Bholu up out of the water in a geyser. He lands sitting on the bank, dripping and sheepish (line 4).

### Scene 7: First Brushing Song (1:25–1:45)
The lesson, broken into small events, one per bar:
> Little circles, round we go,
> Front teeth, back teeth, top and below,
> Tickle your tongue and give a swish,
> Clean as a brand-new china dish!
- bar 34: Bholu reluctantly **picks up the toothbrush**
- bar 35: Munni squeezes the tube, and a **pea-sized dot of toothpaste** lands on the brush with a small satisfying bounce and a "plip". Mithu nods approvingly (that's the right amount).
- bars 36–37: a close-up of him **brushing the front teeth** in little circles; foam starts
- bar 38: Mithu **points to the back teeth** with the datun ("back teeth!")
- bars 39–40: Bholu **brushes the other side**; on "tongue" he sticks it out and brushes it, with a funny face
- bar 41: **bubbles start filling the screen**, popping on the beat

Bholu's `teethClean` rises 0 → 0.7 across this scene.

### Scene 8: The Mirror Surprise (1:45–1:55)
- **8a** Mithu: bubble **"Say aaah!"**. He holds the little mirror up to Bholu's mouth (bar 42).
- **8b** An over-the-shoulder shot into the mirror: the back teeth are still yellow. Bholu makes a **huge, exaggerated disgusted face** (tongue out, eyes squeezed, whole body shudder). Bubble: **"EWWW!"** (bars 43–44).
- **8c** He bursts out laughing, and a cloud of foam bubbles blasts onto Munni. She giggles, covered in foam (bars 44–46).

### Scene 9: Everybody Brushes (1:55–2:15)
The chorus again, the biggest musical moment:
- **9a** The three of them in a row, facing the camera: Bholu, Munni (brushing her own teeth) and Mithu (with his datun) brush in sync on the beat, a "brush along with us" framing for the kids watching.
- **9b** Cut on each line between close-ups doing the moves from the lyrics: circles, back teeth, tongue, swish.
- **9c** On the last line, everyone freezes in a pose, with bubbles everywhere. Bholu's `teethClean` goes 0.7 → 1.0 here, back teeth included.

### Scene 10: Gargle and Rainbow (2:15–2:22.5)
> Gargle, gargle, spit it out,
> Now let's see that grin, no doubt!
The water is **clean water from Munni's steel lota**, never pond water.
- bar 54: Munni pours clean water from her lota into a small steel cup and hands it to Bholu (front hooves).
- line 1: Bholu takes a sip and gargles, cheeks wobbling hugely, eyes rolling.
- line 2: he turns aside and spits a tall fountain onto the muddy bank, away from the pond.
- bar 56: the sun catches the spray and a **rainbow** arcs over the pond.

### Scene 11: Sparkling Smile (2:22.5–2:35)
> Look at Bholu, bright as day,
> The ducks come back to swim and play!
- **11a** Bholu's clean **sparkle grin**, with a TING star glinting off a tooth (bar 57).
- **11b** A wide shot: the ducks paddle back, the flowers perk up, and the frog pops up on its lily pad (bars 58–62).

### Scene 12: The Fly Returns (2:35–2:45)
- **12a** Bholu yawns again; Munni and Mithu flinch. The same fly (now recovered) buzzes straight through the yawn, unbothered (bar 62).
- **12b** The fly **lands on Bholu's clean nose**, does a happy wiggle, and flies away. Bholu goes cross-eyed watching it (bar 63).
- **12c** Mithu: bubble **"Two minutes, every morning and every night! Squawk!"**, with little sun and moon icons and a small 2-minute timer icon (bar 64). This is the closing reminder that real brushing takes two minutes. The film's brushing scenes are a demonstration, not a full session.
- **12d** Bholu and Munni lean into the camera. Munni: **"Your turn! Show me your sparkle!"**. End card: **"Your turn! 🪥😁"** (bar 65 to the end).

## 9. Captions and on-screen text

- Sung lyrics: karaoke along the bottom-centre, one line at a time, each word lighting up as its melody notes play (word timing comes from `score.ts`). Font: a rounded kids' font from Google Fonts (e.g. Baloo 2), with a fallback. White text, a dark soft outline.
- Spoken lines: comic speech bubbles that pop in near the speaker's head (projected from a character anchor) and pop out after the line.
- Title card (scene 1), "Earlier that morning…" (scene 2), and the end card.
- All of it is drawn in `overlay.ts` as a pure function of `t`, so it is burned into the export.

## 10. Player and export

- The page works like Chaiwala's: a loading screen with progress, "Play with sound", a timeline with scene names, Space / R / M / F / arrow keys, and `?t=` to start at a time. A debug handle (`__bholu`) can render any moment.
- **Export MP4**: offline, frame by frame, at a **fixed 30 fps: exactly 4,950 frames for 165 s**, no more and no fewer. For each frame `i` it calls `render(i / 30)`, composites the WebGL frame and the overlay into a 1920×1080 canvas, and encodes it with WebCodecs `VideoEncoder` (H.264, keyframe every 2 s). The audio is the final stem mix (§7.1), encoded with `AudioEncoder` (AAC, 48 kHz stereo). The two are muxed with the small `mp4-muxer` package, the one new dependency. It shows progress and an estimated time left. Rendering offline means a slow GPU never drops frames, but it does make the export take longer.
- **Codec check before export:** before starting, the page calls `VideoEncoder.isConfigSupported` (H.264, 1920×1080, 30 fps) and `AudioEncoder.isConfigSupported` (AAC, 48 kHz stereo). If either is unsupported, or WebCodecs is missing, the **Export MP4 button is disabled** and explains that it needs a recent Chrome or Edge on desktop. MP4 is never silently replaced with another format.
- **Separate WebM option (secondary):** a clearly labelled "Export WebM (real-time)" button records with `MediaRecorder`. It is offered only as its own option, with a note that slow machines may drop frames.
- **Export reliability:**
  - *Sync:* audio chunk timestamps and video frame timestamps both come from the same `t`. The export checks that the muxed audio and video durations match to within one frame before offering the file.
  - *Memory:* when the browser supports `showSaveFilePicker`, the muxer streams straight to the chosen file on disk, so nothing large sits in memory. Otherwise it buffers in memory (about 150–250 MB at ~8 Mbps), with a warning. The encoder queue is throttled: the next frame isn't rendered until `encodeQueueSize` is small, so frames never pile up in memory.
  - *Retry:* a failed or cancelled export releases its encoder and file and can be started again from the same page. There is no reload, and the loaded film and audio are reused. An optional "export range" (start/end time) re-renders just part of the film for checking a scene.

## 10.1 Build order and the character quality gate

Build Bholu first, not the whole film first.
1. **Character showcase** (a dev-only `/bholu?showcase`): Bholu, Munni and Mithu on a plain clay backdrop, in the final lighting and materials. It shows:
   - front view and side view
   - the expression set (sleepy, proud grin, confused sniff, disgust, laughing, sparkle grin)
   - sitting and holding a prop
   - Bholu's `teethClean` from 0 to 1
2. **Gate:** screenshots of the showcase go to the user. Nothing past this step is built until the user agrees the characters look charming, expressive and coherent (not "basic shapes"). Fixes loop here.
3. Score and audio with the scene table, then the world, then the scenes in order, each checked with screenshots, then the overlay, then the export.

## 11. Definition of done

- `/bholu` plays the full 2:45 with sound, captions and bubbles, with all 12 scenes as described.
- The export produces a 1920×1080, 30 fps MP4 (4,950 frames for the 165 s film) with AAC audio, the same length as the film, with the audio in sync. A failed export can be retried without reloading. On a browser without H.264/AAC encoding, the MP4 button is disabled with an explanation.
- The scene table in `score.ts` is checked in code: the bars sum to 66 and the film lasts 165 s.
- Dropping a vocal file into the vocals slot plays it in sync, in both preview and export.
- Seeking to any `t` twice gives the same frame.
- `npm run typecheck` and `npm run build` pass, and the other routes are unchanged.
- The look passes the anti-goals: reviewed scene by scene with screenshots, and fixed until it reads as a coherent clay-toy film.
- The README gains a Bholu section; `SCRIPT.md` is updated to this final 2:45 script.

## 12. Left to the builder

- The exact melody, chords and drum patterns, inside the tempo, key and bar grid above.
- Exact camera numbers, lens choices and blend timings within each shot.
- How the bodies are sculpted (which geometry techniques), as long as they meet the look and silhouette rules.
- Whether the audio code is adapted from Chaiwala's files or factored out to share. Chaiwala must keep working unchanged.
- Performance tuning for real-time preview. The export never drops frames, though it runs slower on slower GPUs.
