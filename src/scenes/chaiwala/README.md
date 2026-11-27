# The Chaiwala & the Camel

A 30-second film that plays live in the browser at **`/chaiwala`**. An old chaiwala rides his decorated camel into a Rawalpindi bazaar at dawn and pours chai from height for the street.

There are no asset files. Every mesh, texture, character and musical note is generated in code when the page loads. The only libraries are the ones the project already uses: `three` and `postprocessing` for the picture, `react` for the page, and `lucide-react` for the icons.

## Run it on a new computer

1. Install **Node.js 18 or newer**. Vite 6 does not run on Node 16. On Windows with nvm: `nvm install 24` then `nvm use 24`.
2. Clone and install:

   ```bash
   git clone https://github.com/RadiqaBatool-19/neon-district.git
   cd neon-district
   npm install
   ```

3. Start the dev server and open the film:

   ```bash
   npm run dev
   ```

   Then go to <http://localhost:5173/chaiwala>. It is also linked from the home page and the top nav.

4. Press **Play with sound**. Browsers only allow audio after a click.

To check types or build for production: `npm run typecheck` / `npm run build`.

**Needs:** a desktop browser with WebGL 2 (recent Chrome, Edge, Firefox or Safari) and hardware acceleration turned on. An internet connection is optional: it only loads the Urdu and title fonts from Google Fonts, and without it the text falls back to system fonts.

## Controls

| Key | Action |
|---|---|
| `Space` | Pause / play |
| `R` | Restart |
| `M` | Mute |
| `F` | Full screen |
| `←` `→` | Jump back / forward 2.5 s |
| Click the timeline | Seek |

## How it works

One note list, `score.ts`, is read by both the synthesiser and the picture, so sound and image cannot drift apart:

| Music | What it moves on screen |
|---|---|
| Bansuri (flute) | The steam ribbon over the kettle: height = pitch, width = breath |
| Tabla *dha* accents (bars 6–8) | Every pour from height lands on one |
| Rabab bass | The camel's bells swing and ring in the bass note's pitch |
| Footfalls | On the beat (left legs even beats, right legs odd) |
| Wood hits in the intro | Shop shutters roll up |
| Glass clinks | Each cup handed to a customer |

Everything on screen is a pure function of film time `t`, so seeking always lands on the exact same frame.

## Files (`src/scenes/chaiwala/`)

| File | What it makes |
|---|---|
| `score.ts` | Tempo (96 BPM, 12 bars = 30 s), melody, tabla, bass, story cues, and the queries the picture uses |
| `synth.ts`, `synth.worker.ts`, `audio.ts` | Synthesises every instrument sample by sample in a Web Worker, then plays it with a little reverb. The audio clock is the film clock |
| `path.ts` | Where the camel is at time `t` |
| `look.ts` | Palette, materials, canvas-painted textures (truck-art saddle, signs, bricks, shutters) |
| `world.ts` | The bazaar street, shops, wires, bunting, mosque, hills, sky, pigeons |
| `camel.ts` | Camel rig with pacing gait, bells, saddle cloth, and the chai stall on its back |
| `chaiwala.ts` | The old man, his arm IK, and the pour / serve / wave choreography |
| `crowd.ts` | Shopkeepers, customers, the kid, the old man on the charpai, passers-by |
| `fx.ts` | Steam ribbon, chai stream, splashes, dust in the light |
| `film.ts` | Shot list: 7 shots, cuts on bar lines |
| `engine.ts` | Renderer, morning light, post-processing (depth of field, bloom, tone mapping, vignette, grain) |

The page is `src/pages/ChaiwalaPage.tsx` with styles in `src/styles/chaiwala.css`.

**Debugging:** in the browser console, `__chaiwala.audio.pause(); __chaiwala.engine.render(16)` shows any moment of the film, here 16 s.

## Status and next steps

- The 30 s prototype is finished. All shots have been reviewed and fixed.
- Ideas: tune the sound mix, export to MP4 (needs `ffmpeg`, or record the canvas in the browser), and extend it into the full morning-to-night film.
- Next project: a 1-minute vertical kids' video, **"Bholu's Big Stinky Yawn"**. The approved, fully original script is in `src/scenes/bholu/SCRIPT.md`. Its lyrics must stay original, so do not reuse lines from the reference video.
