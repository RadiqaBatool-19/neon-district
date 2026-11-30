// ENGINE: renderer, the film's light, the lens (DOF, bloom, AgX, vignette, light grain), and one frame = one pure
// function of film time t.
//
// Two modes share the renderer, light and lens:
// - film (default): the village world, the whole cast, the props and the FX, posed from the acting tracks through
//   the time map (acting/timemap.ts), the daylight of dayAt, and the shot cameras of film.ts. A frame is
//     poseAt(who, poseTimeFor(who, t)) for every performer → attachProps (each prop on its holder's clock)
//     → fx.update(t, anchors, fxTimeFor) → world.update(t, dayTimeFor(t)) → view(shotTime(t)) → composer.
// - showcase (dev only): the character showcase (spec §10.1). showcase.ts is imported dynamically, so the film
//   bundle never carries it.
//
// Purity: nothing here remembers the last frame. The shadow box size is an idempotent cache; the grain's time
// is set from t (the composer's own clock is never advanced).
import * as THREE from 'three';
import { BlendFunction, BloomEffect, BrightnessContrastEffect, DepthOfFieldEffect, EffectComposer, EffectPass, HueSaturationEffect, NoiseEffect, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect, type EffectMaterial } from 'postprocessing';
import { buildBholu } from './characters/bholu';
import { buildMunni } from './characters/munni';
import { buildMithu } from './characters/mithu';
import { buildDuck, buildFly, buildFrog } from './characters/critters';
import type { Character, Vec3 } from './characters/character';
import type { Speaker } from './lyrics';
import { buildWorld, dayAt, heightAt, PLACES, WATER_Y, type Day, type World } from './world';
import { SCENES } from './score';
import { dayTimeFor, onStage, pictureScene, shotTime, SHOTS, view, type CamAnchors } from './film';
import { poseTimeFor, fxTimeFor } from './acting/timemap';
import './acting/act1'; // Act 1 (scenes 1–4): tracks, holds, replay and shot cameras, registered on import
import './acting/act2'; // Act 2 (scenes 5–8): tracks, holds, teeth and shot cameras, registered on import
import './acting/act3'; // Act 3 (scenes 9–12): tracks, holds, teeth and shot cameras, registered on import
import { poseAt, TRACKS, type Who } from './acting/tracks';
import { attachProps, buildProps, holderAt, propVisibleAt, PROP_IDS, PROP_TIPS, type PropId } from './props';
import { buildFX, type FX, type FxAnchors } from './fx';
import type { ShowcaseCam, Who as ShowWho } from './showcase';

export interface Engine {
  render(t: number): void;
  resize(w: number, h: number): void;
  dispose(): void;
  info(): { calls: number; tris: number; scene: number; shot: number };
  /** Normalised 0..1 screen positions (y down) of each speaker's `headTop` anchor after the last render. */
  heads(): Record<Speaker, { x: number; y: number; visible: boolean }>;
}

/** Dev-only extras (not part of the film's Engine contract). */
export interface EngineDebug {
  /** Showcase only: override parts of the showcase camera for inspection (null restores it). */
  cam(c: Partial<ShowcaseCam> | null): void;
  /** Render t and read an n×n RGBA block from the centre of the drawing buffer. */
  centrePixels(t: number, n?: number): Uint8Array;
}

export interface EngineOpts {
  /** Render the character showcase instead of the film (dev only). */
  showcase?: boolean;
}

/** The renderer's pixel ratio rule (the page's stills use the same one). */
export function pixelRatio(): number {
  return Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 1.5);
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * The film's clear morning: a warm, fairly low sun as the key (from the front-left of a character facing the
 * lens), a cool sky fill and a warm ground bounce. The showcase holds it; the film runs dayAt(t), which reaches it.
 */
export const MORNING = {
  sunDir: new THREE.Vector3(-0.55, 0.62, 0.56).normalize(),
  sun: '#ffd09a',
  sunI: 3.5,
  hemiSky: '#d9dde2', // a near-neutral sky fill: shadows stay slate, not navy
  hemiGround: '#d2a77c',
  hemiI: 1.0,
  /** warm light bounced up off the sunlit bank into the undersides (chins, chests, bellies) */
  bounce: '#f0bf8c',
  bounceI: 0.55,
  zen: '#5a9be2',
  hor: '#f6e7cc',
  glow: '#ffd79c',
  fog: '#f1e6d0',
  fogD: 0.0055,
  env: 0.5,
};

function buildSky(zenK = 1) {
  const uniforms = {
    zen: { value: new THREE.Color(MORNING.hor).lerp(new THREE.Color(MORNING.zen), zenK) },
    hor: { value: new THREE.Color(MORNING.hor) },
    glow: { value: new THREE.Color(MORNING.glow) },
    sunDir: { value: MORNING.sunDir.clone() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 zen; uniform vec3 hor; uniform vec3 glow; uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);
        vec3 c = mix(hor, zen, pow(smoothstep(-0.04, 0.5, h), 0.6));
        float s = max(0.0, dot(d, normalize(sunDir)));
        c += glow * (0.35 * pow(s, 8.0) + 0.6 * pow(s, 90.0));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), mat);
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  return sky;
}

/** Free everything under `root`: geometries, materials and their textures, skeletons, instanced meshes. */
function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
      mat.dispose();
    }
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton?.dispose();
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
  });
}

// ============================================================================================ the film's cast

const PERFORMERS: readonly Who[] = ['bholu', 'munni', 'mithu', 'fly', 'duck0', 'duck1', 'duck2', 'frog'];

const ground = (x: number, z: number): Vec3 => [x, heightAt(x, z), z];
/**
 * PLACEHOLDER marks (until the act tasks register tracks): where a performer with no tracks at all stands, so
 * the world and cast frame readably. A performer with any track is placed by its tracks alone.
 */
const HOME: Record<Who, { pos: Vec3; rotY: number }> = {
  bholu: { pos: [PLACES.bankMud.x, PLACES.bankMud.y, PLACES.bankMud.z], rotY: 0.15 },
  munni: { pos: ground(-1.2, -1.7), rotY: 0.55 },
  mithu: { pos: ground(1.9, -1.6), rotY: -0.5 },
  fly: { pos: [PLACES.lilyFly.x, PLACES.lilyFly.y + 0.45, PLACES.lilyFly.z], rotY: 0.4 },
  duck0: { pos: [-1.2, WATER_Y, -6.6], rotY: 0.6 },
  duck1: { pos: [-0.3, WATER_Y, -7.3], rotY: 0.9 },
  duck2: { pos: [0.9, WATER_Y, -6.9], rotY: -0.4 },
  frog: { pos: [PLACES.lilyFrog.x, PLACES.lilyFrog.y, PLACES.lilyFrog.z], rotY: 0.3 },
};

type Cast = Record<Who, Character>;

interface Mode {
  render(t: number): { target: THREE.Vector3; focus: THREE.Vector3; fov: number; shadow: number; range: number; bokeh: number; day: Day | null; scene: number; shot: number };
  speakers: Partial<Record<Speaker, Character>>;
  /** Every character the mode built (disposed through Character.dispose). */
  characters: Character[];
  debugCam?(c: Partial<ShowcaseCam> | null): void;
}

const _v = new THREE.Vector3();
const tuple = (o: THREE.Object3D): Vec3 => {
  o.getWorldPosition(_v);
  return [_v.x, _v.y, _v.z];
};
const tipOf = (o: THREE.Object3D, local: Readonly<Vec3>): Vec3 => {
  _v.set(local[0], local[1], local[2]).applyMatrix4(o.matrixWorld);
  return [_v.x, _v.y, _v.z];
};

async function filmMode(scene: THREE.Scene, cam: THREE.PerspectiveCamera, world: World, progress: (k: number, label: string) => void): Promise<Mode> {
  // Sculpting is a one-time cost (about 2 s for Bholu): it all happens here, never during playback.
  progress(0.1, 'Sculpting Bholu');
  await tick();
  const add = <C extends Character>(c: C) => (scene.add(c.root), c);
  const bholu = add(buildBholu());
  progress(0.45, 'Plaiting Munni’s braids');
  await tick();
  const munni = add(buildMunni());
  progress(0.6, 'Polishing Mithu’s mirror');
  await tick();
  const mithu = add(buildMithu());
  progress(0.7, 'Waking the pond');
  await tick();
  const cast: Cast = { bholu, munni, mithu, fly: add(buildFly()), duck0: add(buildDuck(0)), duck1: add(buildDuck(1)), duck2: add(buildDuck(2)), frog: add(buildFrog()) };
  progress(0.8, 'Finding a toothbrush');
  await tick();
  const props = buildProps();
  for (const o of Object.values(props)) scene.add(o);
  const fx: FX = buildFX();
  scene.add(fx.group);

  const A: CamAnchors = {
    bholu: new THREE.Vector3(),
    bholuHead: new THREE.Vector3(),
    bholuMouth: new THREE.Vector3(),
    munni: new THREE.Vector3(),
    munniHead: new THREE.Vector3(),
    mithu: new THREE.Vector3(),
    mithuHead: new THREE.Vector3(),
    fly: new THREE.Vector3(),
  };

  /**
   * Each prop runs on its holder's clock (the brush always on Bholu's). The holder is looked up at the holder's
   * own pose time (replay-aware): start on the picture clock and follow the holder's clock until it settles
   * (a fixed number of steps, so it stays pure).
   */
  const propTime = (id: PropId, t: number) => {
    if (id === 'brush') return poseTimeFor('bholu', t);
    const base = shotTime(t);
    let tt = base;
    for (let i = 0; i < 3; i++) {
      const h = holderAt(id, tt);
      const next = h && h.who !== 'world' ? poseTimeFor(h.who, t) : base;
      if (next === tt) break;
      tt = next;
    }
    return tt;
  };
  const frustum = new THREE.Frustum();
  const projView = new THREE.Matrix4();
  const sphere = new THREE.Sphere();
  /** Small critters are also culled against the camera (their skinned meshes never are); radius in metres. */
  const CULL_R: Partial<Record<Who, number>> = { fly: 0.6, duck0: 1, duck1: 1, duck2: 1, frog: 0.8 };

  /** The tip of the tool Mithu is holding (the most recently taken of the datun and his tiny brush), or his beak. */
  const toolTip = (t: number): Vec3 => {
    const tm = poseTimeFor('mithu', t);
    let best: PropId | null = null;
    let since = -Infinity;
    for (const id of ['datun', 'miniBrush'] as const) {
      const h = holderAt(id, tm);
      if (h && h.who === 'mithu' && propVisibleAt(id, tm) && h.t > since) {
        best = id;
        since = h.t;
      }
    }
    return best ? tipOf(props[best], PROP_TIPS[best as 'datun' | 'miniBrush']) : tuple(mithu.anchors.beak);
  };

  return {
    speakers: { bholu, munni, mithu },
    characters: Object.values(cast),
    render(t) {
      // 1. the cast, each on its own clock
      const tracked = new Set(TRACKS().map((tr) => tr.who));
      for (const who of PERFORMERS) {
        const p = poseAt(who, poseTimeFor(who, t));
        if (!tracked.has(who)) p.root = { pos: [...HOME[who].pos], rotY: HOME[who].rotY };
        cast[who].apply(p);
      }
      scene.updateMatrixWorld();
      // 2. the props, on their holders
      for (const id of PROP_IDS) attachProps({ [id]: props[id] }, cast, propTime(id, t));
      // 3. the effects
      const mouth = tuple(bholu.anchors.mouth);
      const a: FxAnchors = {
        bholuMouth: mouth,
        bholuNose: tuple(bholu.anchors.noseTip),
        flyPos: tuple(cast.fly.anchors.body),
        brushHead: props.brush.visible ? tipOf(props.brush, PROP_TIPS.brush) : tuple(bholu.anchors.hoofGripR),
        spitFrom: [...mouth],
        munniPos: tuple(munni.anchors.mouth),
        toolTip: toolTip(t),
      };
      fx.update(t, a, fxTimeFor);
      // 4. the world: water on film time, daylight on the scene's moment
      const dt = dayTimeFor(t);
      world.update(t, dt);
      // 5. the camera; then only the performers of the picture's scene (and, for critters, in view) are drawn,
      // set every frame
      bholu.root.getWorldPosition(A.bholu);
      bholu.anchors.headTop.getWorldPosition(A.bholuHead);
      bholu.anchors.mouth.getWorldPosition(A.bholuMouth);
      munni.root.getWorldPosition(A.munni);
      munni.anchors.headTop.getWorldPosition(A.munniHead);
      mithu.root.getWorldPosition(A.mithu);
      mithu.anchors.headTop.getWorldPosition(A.mithuHead);
      cast.fly.anchors.body.getWorldPosition(A.fly);
      const v = view(shotTime(t), A);
      cam.position.copy(v.pos);
      cam.lookAt(v.target);
      if (cam.fov !== v.fov) {
        cam.fov = v.fov;
        cam.updateProjectionMatrix();
      }
      cam.updateMatrixWorld();
      projView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projView);
      for (const who of PERFORMERS) {
        const r = cast[who].root;
        let vis = onStage(who, t);
        const rad = CULL_R[who];
        if (vis && rad !== undefined) {
          r.getWorldPosition(sphere.center);
          sphere.radius = rad;
          vis = frustum.intersectsSphere(sphere);
        }
        r.visible = vis;
      }
      // a prop in the hands of an off-stage performer goes with them
      for (const id of PROP_IDS) {
        const h = holderAt(id, propTime(id, t));
        if (h && h.who !== 'world' && !cast[h.who].root.visible) props[id].visible = false;
      }
      const dist = v.pos.distanceTo(v.focus);
      const shadow = dist < 3 ? 3 : dist < 7 ? 6 : 14;
      return { target: v.target, focus: v.focus, fov: v.fov, shadow, range: Math.max(0.5, dist * 0.4), bokeh: v.bokeh, day: dayAt(dt), scene: pictureScene(t), shot: v.shot };
    },
  };
}

async function showcaseMode(scene: THREE.Scene, cam: THREE.PerspectiveCamera, world: World, progress: (k: number, label: string) => void): Promise<Mode> {
  const sc = await import('./showcase');
  // the village pond world, held at the clear morning the showcase light (MORNING) matches
  const worldT = SCENES[10].t0;
  progress(0.1, 'Sculpting Bholu');
  await tick();
  const bholu = buildBholu();
  progress(0.55, 'Plaiting Munni’s braids');
  await tick();
  const munni = buildMunni();
  progress(0.75, 'Polishing Mithu’s mirror');
  await tick();
  const mithu = buildMithu();
  const cast: Record<ShowWho, Character> = { bholu, munni, mithu };
  for (const c of Object.values(cast)) scene.add(c.root);
  progress(0.85, 'Finding a toothbrush');
  await tick();
  const brush = sc.buildShowcaseBrush();
  bholu.anchors.hoofGripR.add(brush);
  const rock = sc.buildPerchRock();
  scene.add(rock);

  const target = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let camOverride: Partial<ShowcaseCam> | null = null;
  return {
    speakers: cast,
    characters: Object.values(cast),
    debugCam: (c) => {
      camOverride = c;
    },
    render(t) {
      const f = sc.showcaseFrame(t);
      for (const who of Object.keys(cast) as ShowWho[]) {
        const p = f.poses[who];
        cast[who].root.visible = !!p;
        if (p) cast[who].apply(p);
      }
      brush.visible = f.brush;
      rock.visible = !!f.rock;
      if (f.rock) rock.position.set(...f.rock);
      scene.updateMatrixWorld();

      // camera: orbit round a point or a character's anchor
      const c = camOverride ? { ...f.cam, ...camOverride } : f.cam;
      if (Array.isArray(c.target)) target.set(...c.target);
      else {
        cast[c.target.who].anchors[c.target.anchor].getWorldPosition(target);
        if (c.target.offset) target.add(tmp.set(...c.target.offset));
      }
      cam.position.set(target.x - Math.sin(c.az) * Math.cos(c.el) * c.dist, target.y + Math.sin(c.el) * c.dist, target.z + Math.cos(c.az) * Math.cos(c.el) * c.dist);
      cam.lookAt(target);
      if (cam.fov !== c.fov) {
        cam.fov = c.fov;
        cam.updateProjectionMatrix();
      }
      cam.updateMatrixWorld();
      world.update(worldT + t);
      return { target, focus: target, fov: c.fov, shadow: c.shadow, range: c.range, bokeh: c.bokeh, day: null, scene: f.station, shot: f.slot };
    },
  };
}

// ============================================================================================ the engine

export async function createEngine(canvas: HTMLCanvasElement, progress: (k: number, label: string) => void, opts: EngineOpts = {}): Promise<Engine & { debug: EngineDebug }> {
  const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: true, preserveDrawingBuffer: false });
  const scene = new THREE.Scene();
  let composer: EffectComposer | null = null;
  try {
    return await build(R, scene, (c) => (composer = c), progress, opts);
  } catch (e) {
    // a partial build: free what was made, then the renderer
    disposeTree(scene);
    scene.environment?.dispose();
    (composer as EffectComposer | null)?.dispose();
    R.dispose();
    throw e;
  }
}

async function build(R: THREE.WebGLRenderer, scene: THREE.Scene, own: (c: EffectComposer) => void, progress: (k: number, label: string) => void, opts: EngineOpts): Promise<Engine & { debug: EngineDebug }> {
  R.setPixelRatio(pixelRatio());
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.toneMapping = THREE.NoToneMapping;
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.info.autoReset = false;

  const cam = new THREE.PerspectiveCamera(32, 16 / 9, 0.03, 900);
  const fog = new THREE.FogExp2(MORNING.fog, MORNING.fogD);
  scene.fog = fog;

  progress(0.04, 'Filling the johad');
  await tick();
  const world = buildWorld();
  scene.add(world.group);

  // ---- light
  const sun = new THREE.DirectionalLight(MORNING.sun, MORNING.sunI);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  // tuned so the small sculpted lids and brows don't show acne, without peter-panning at the hooves
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 3;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 40;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(MORNING.hemiSky, MORNING.hemiGround, MORNING.hemiI);
  scene.add(hemi);
  const bounce = new THREE.DirectionalLight(MORNING.bounce, MORNING.bounceI);
  scene.add(bounce, bounce.target);

  const mode = opts.showcase ? await showcaseMode(scene, cam, world, progress) : await filmMode(scene, cam, world, progress);

  progress(0.9, 'Lighting the sky');
  await tick();
  {
    const pm = new THREE.PMREMGenerator(R);
    const envScene = new THREE.Scene();
    envScene.add(buildSky(0.3)); // a softer sky for the fill, so shadows read cool but not navy
    const groundM = new THREE.Mesh(new THREE.CircleGeometry(300, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#9a7a58' }));
    groundM.position.y = -2;
    envScene.add(groundM);
    scene.environment = pm.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = MORNING.env;
    pm.dispose();
    disposeTree(envScene);
  }

  // ---- lens
  progress(0.96, 'Polishing the lens');
  await tick();
  const composer = new EffectComposer(R, { multisampling: 4, frameBufferType: THREE.HalfFloatType });
  own(composer);
  composer.addPass(new RenderPass(scene, cam));
  const dof = new DepthOfFieldEffect(cam, { worldFocusDistance: 4, worldFocusRange: 1.6, bokehScale: 1.4, resolutionScale: 0.5 });
  const bloom = new BloomEffect({ intensity: 0.45, luminanceThreshold: 0.85, luminanceSmoothing: 0.25, mipmapBlur: true, radius: 0.65 });
  const vignette = new VignetteEffect({ offset: 0.38, darkness: 0.32 });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
  const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
  grain.blendMode.opacity.value = 0.025;
  const dofPass = new EffectPass(cam, dof);
  composer.addPass(dofPass);
  // AgX is gentle on highlights but greys a bright palette down; a touch of saturation and contrast after it
  // gives back the saturated-but-warm look of the art direction
  const sat = new HueSaturationEffect({ saturation: 0.16 });
  const contrast = new BrightnessContrastEffect({ brightness: 0.0, contrast: 0.1 });
  const lookPass = new EffectPass(cam, bloom, tone, sat, contrast, vignette, grain);
  composer.addPass(lookPass);
  const passes = [dofPass, lookPass];

  const focus = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const morning = { sun: new THREE.Color(MORNING.sun), hemiSky: new THREE.Color(MORNING.hemiSky), bounce: new THREE.Color(MORNING.bounce), fog: new THREE.Color(MORNING.fog) };
  let lastShadow = 0;
  let sceneNo = 0;
  let shot = 0;
  const heads: Record<Speaker, { x: number; y: number; visible: boolean }> = {
    munni: { x: 0, y: 0, visible: false },
    bholu: { x: 0, y: 0, visible: false },
    mithu: { x: 0, y: 0, visible: false },
  };

  /** The key, fill, fog and sky-light of a day (null: the showcase's fixed MORNING). */
  function light(day: Day | null) {
    const dir = day ? day.sunDir : MORNING.sunDir;
    sun.color.copy(day ? day.sun : morning.sun);
    sun.intensity = day ? day.sunI : MORNING.sunI;
    fog.color.copy(day ? day.fog : morning.fog);
    fog.density = day ? day.fogD : MORNING.fogD;
    // the fill and the environment follow the sun's climb cheaply (no PMREM per frame): dawn is a little dimmer
    // and warmer, the clear morning is exactly MORNING
    const k = day ? THREE.MathUtils.clamp((day.sunI - 1.5) / (MORNING.sunI - 1.5), 0, 1) : 1;
    hemi.color.copy(morning.hemiSky);
    if (day) hemi.color.lerp(day.hor, 0.35 * (1 - k));
    hemi.intensity = MORNING.hemiI * (0.8 + 0.2 * k);
    bounce.color.copy(morning.bounce);
    if (day) bounce.color.lerp(day.sun, 0.4 * (1 - k));
    scene.environmentIntensity = MORNING.env * (0.75 + 0.25 * k);
    return dir;
  }

  function render(t: number) {
    const f = mode.render(t);
    sceneNo = f.scene;
    shot = f.shot;
    const sunDir = light(f.day);

    // the sun's shadow box follows what we look at; close-ups get a tight one for crisp contact shadows
    if (f.shadow !== lastShadow) {
      const sc = sun.shadow.camera;
      sc.left = -f.shadow;
      sc.right = f.shadow;
      sc.top = f.shadow;
      sc.bottom = -f.shadow;
      sc.updateProjectionMatrix();
      lastShadow = f.shadow;
    }
    sun.target.position.set(f.target.x, 0, f.target.z);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 15);
    sun.target.updateMatrixWorld();
    bounce.target.position.copy(sun.target.position);
    bounce.position.set(sun.target.position.x + 3, -6, sun.target.position.z + 6);
    bounce.target.updateMatrixWorld();

    focus.copy(f.focus);
    dof.target = focus;
    dof.cocMaterial.worldFocusRange = f.range;
    dof.bokehScale = f.bokeh;

    // the grain's pattern comes from the film frame, not from the composer's wall clock
    const frame = Math.floor(t * 30 + 1e-6);
    const gt = 1 + (((frame * 0.6180339887) % 1) + 1) % 1;
    for (const p of passes) (p.fullscreenMaterial as EffectMaterial).time = gt;
    R.info.reset();
    composer.render(0);

    // where the heads are on screen, for speech bubbles
    for (const who of Object.keys(heads) as Speaker[]) {
      const ch = mode.speakers[who];
      const h = heads[who];
      if (!ch || !ch.root.visible) {
        h.visible = false;
        continue;
      }
      ch.anchors.headTop.getWorldPosition(tmp);
      tmp.project(cam);
      h.x = (tmp.x + 1) / 2;
      h.y = (1 - tmp.y) / 2;
      h.visible = tmp.z > -1 && tmp.z < 1 && h.x >= 0 && h.x <= 1 && h.y >= 0 && h.y <= 1;
    }
  }

  function resize(w: number, h: number) {
    R.setSize(w, h, false);
    composer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }

  function dispose() {
    for (const c of mode.characters) c.dispose();
    disposeTree(scene);
    scene.environment?.dispose();
    composer.dispose();
    R.dispose();
  }

  function centrePixels(t: number, n = 64): Uint8Array {
    render(t);
    const gl = R.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const out = new Uint8Array(n * n * 4);
    R.setRenderTarget(null);
    gl.readPixels(Math.max(0, Math.floor((w - n) / 2)), Math.max(0, Math.floor((h - n) / 2)), n, n, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return out;
  }

  progress(1, 'Ready');
  return {
    render,
    resize,
    dispose,
    info: () => ({ calls: R.info.render.calls, tris: R.info.render.triangles, scene: sceneNo, shot }),
    heads: () => ({ munni: { ...heads.munni }, bholu: { ...heads.bholu }, mithu: { ...heads.mithu } }),
    debug: {
      cam: (c) => mode.debugCam?.(c),
      centrePixels,
    },
  };
}

/** The shot list, for the page's HUD and stepping. */
export { SHOTS };
