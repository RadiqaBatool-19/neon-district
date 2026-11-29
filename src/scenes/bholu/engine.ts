// ENGINE: renderer, the film's morning light, the lens (DOF, bloom, AgX, vignette, light grain), and one frame
// = one pure function of time t. First version: the character showcase (spec §10.1) on the pond bank of the
// village world (world.ts). The film's scenes plug into the same renderer, light and lens later.
import * as THREE from 'three';
import { BlendFunction, BloomEffect, BrightnessContrastEffect, DepthOfFieldEffect, EffectComposer, EffectPass, HueSaturationEffect, NoiseEffect, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { buildBholu } from './characters/bholu';
import { buildMunni } from './characters/munni';
import { buildMithu } from './characters/mithu';
import type { Character } from './characters/character';
import type { Speaker } from './lyrics';
import { buildWorld } from './world';
import { SCENES } from './score';
import { buildPerchRock, buildShowcaseBrush, showcaseFrame, type ShowcaseCam, type Who } from './showcase';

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
  /** Override parts of the showcase camera for inspection (null restores it). */
  cam(c: Partial<ShowcaseCam> | null): void;
}

export interface EngineOpts {
  /** Render the character showcase (the only mode in this first version). */
  showcase?: boolean;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * The film's morning: a warm, fairly low sun as the key (from the front-left of a character facing the
 * lens), a cool sky fill and a warm ground bounce. Shared by the showcase and the film.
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

export async function createEngine(canvas: HTMLCanvasElement, progress: (k: number, label: string) => void, opts: EngineOpts = { showcase: true }): Promise<Engine & { debug: EngineDebug }> {
  void opts; // the showcase is the only mode so far
  const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: true, preserveDrawingBuffer: false });
  R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.toneMapping = THREE.NoToneMapping;
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.info.autoReset = false;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(32, 16 / 9, 0.03, 900);
  scene.fog = new THREE.FogExp2(MORNING.fog, MORNING.fogD);

  progress(0.04, 'Filling the johad');
  await tick();
  // the village pond world, held at the clear morning the showcase light (MORNING) matches; its sky follows the camera
  const world = buildWorld();
  scene.add(world.group);
  const worldT = SCENES[10].t0;

  // Sculpting is a one-time cost (about 2 s for Bholu): it all happens here, never during playback.
  progress(0.1, 'Sculpting Bholu');
  await tick();
  const bholu = buildBholu();
  progress(0.55, 'Plaiting Munni’s braids');
  await tick();
  const munni = buildMunni();
  progress(0.75, 'Polishing Mithu’s mirror');
  await tick();
  const mithu = buildMithu();
  const cast: Record<Who, Character> = { bholu, munni, mithu };
  for (const c of Object.values(cast)) scene.add(c.root);
  progress(0.85, 'Finding a toothbrush');
  await tick();
  const brush = buildShowcaseBrush();
  bholu.anchors.hoofGripR.add(brush);
  const rock = buildPerchRock();
  scene.add(rock);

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
    envScene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }

  // ---- lens
  progress(0.96, 'Polishing the lens');
  await tick();
  const composer = new EffectComposer(R, { multisampling: 4, frameBufferType: THREE.HalfFloatType });
  composer.addPass(new RenderPass(scene, cam));
  const dof = new DepthOfFieldEffect(cam, { worldFocusDistance: 4, worldFocusRange: 1.6, bokehScale: 1.4, resolutionScale: 0.5 });
  const bloom = new BloomEffect({ intensity: 0.45, luminanceThreshold: 0.85, luminanceSmoothing: 0.25, mipmapBlur: true, radius: 0.65 });
  const vignette = new VignetteEffect({ offset: 0.38, darkness: 0.32 });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
  const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
  grain.blendMode.opacity.value = 0.025;
  composer.addPass(new EffectPass(cam, dof));
  // AgX is gentle on highlights but greys a bright palette down; a touch of saturation and contrast after it
  // gives back the saturated-but-warm look of the art direction
  const sat = new HueSaturationEffect({ saturation: 0.16 });
  const contrast = new BrightnessContrastEffect({ brightness: 0.0, contrast: 0.1 });
  composer.addPass(new EffectPass(cam, bloom, tone, sat, contrast, vignette, grain));

  const target = new THREE.Vector3();
  const focus = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let lastShadow = 0;
  let camOverride: Partial<ShowcaseCam> | null = null;
  let station = 0;
  let shot = 0;
  const heads: Record<Speaker, { x: number; y: number; visible: boolean }> = {
    munni: { x: 0, y: 0, visible: false },
    bholu: { x: 0, y: 0, visible: false },
    mithu: { x: 0, y: 0, visible: false },
  };

  function render(t: number) {
    const f = showcaseFrame(t);
    station = f.station;
    shot = f.slot;
    for (const who of Object.keys(cast) as Who[]) {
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

    // the sun's shadow box follows what we look at; close-ups get a tight one for crisp contact shadows
    if (c.shadow !== lastShadow) {
      const sc = sun.shadow.camera;
      sc.left = -c.shadow;
      sc.right = c.shadow;
      sc.top = c.shadow;
      sc.bottom = -c.shadow;
      sc.updateProjectionMatrix();
      lastShadow = c.shadow;
    }
    sun.target.position.set(target.x, 0, target.z);
    sun.position.copy(sun.target.position).addScaledVector(MORNING.sunDir, 15);
    sun.target.updateMatrixWorld();
    bounce.target.position.copy(sun.target.position);
    bounce.position.set(sun.target.position.x + 3, -6, sun.target.position.z + 6);
    bounce.target.updateMatrixWorld();

    focus.copy(target);
    dof.target = focus;
    dof.cocMaterial.worldFocusRange = c.range;
    dof.bokehScale = c.bokeh;

    R.info.reset();
    composer.render();

    // where the heads are on screen, for speech bubbles
    for (const who of Object.keys(heads) as Speaker[]) {
      const ch = cast[who];
      const h = heads[who];
      if (!ch.root.visible) {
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
    for (const c of Object.values(cast)) c.dispose();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    scene.environment?.dispose();
    composer.dispose();
    R.dispose();
  }

  progress(1, 'Ready');
  return {
    render,
    resize,
    dispose,
    info: () => ({ calls: R.info.render.calls, tris: R.info.render.triangles, scene: station, shot }),
    heads: () => ({ munni: { ...heads.munni }, bholu: { ...heads.bholu }, mithu: { ...heads.mithu } }),
    debug: {
      cam: (c) => {
        camOverride = c;
      },
    },
  };
}
