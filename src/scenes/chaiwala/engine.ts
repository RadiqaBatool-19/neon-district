// ENGINE: renderer, light of the morning, post-processing, and one frame = one pure function of film time t.
import * as THREE from 'three';
import { BlendFunction, BloomEffect, DepthOfFieldEffect, EffectComposer, EffectPass, NoiseEffect, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { DUR, SHUTTERS } from './score';
import { camelAt } from './path';
import { buildWorld } from './world';
import { buildCamel } from './camel';
import { buildChaiwala } from './chaiwala';
import { buildCrowd } from './crowd';
import { buildFX, setMotePixelRatio } from './fx';
import { view } from './film';
import { clamp, lerp, sm, V3 } from './util';

export interface Engine {
  render(t: number): void;
  resize(w: number, h: number): void;
  dispose(): void;
  info(): { calls: number; tris: number; shot: number };
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** Light of the morning, keyed to film time: dawn at 0 s, a clear warm morning by the end. */
function dayAt(t: number) {
  const k = clamp(t / DUR);
  const elev = THREE.MathUtils.degToRad(lerp(12, 22, k));
  const dir = V3(0.92, Math.tan(elev), 0.2).normalize();
  const c = (a: string, b: string) => new THREE.Color(a).lerp(new THREE.Color(b), sm(0, 1, k));
  return {
    dir,
    sun: c('#ffb27a', '#ffe2b8'),
    sunI: lerp(2.6, 3.4, k),
    zen: c('#5f7fb5', '#4f86cc'),
    hor: c('#f4b98c', '#f0d6b2'),
    sky: c('#ffc890', '#ffe6c0'),
    fog: c('#e9c39f', '#e6d3b8'),
    fogD: lerp(0.0115, 0.0075, k),
    hemiSky: c('#9fb6dc', '#b2cbec'),
    hemiGround: c('#c08a62', '#c9a07a'),
    hemiI: lerp(0.75, 1.0, k),
  };
}

/**
 * The shots are framed for 16:9 (their fov is the vertical angle at 16:9). In a frame narrower than 16:9 (a
 * portrait phone, the 9:16 export for Shorts) the vertical angle widens so that PORTRAIT_KEEP of the 16:9 frame's
 * width stays in view, instead of the bare centre strip a plain crop would leave.
 */
const PORTRAIT_KEEP = 0.55;
export function fovFor(fov: number, aspect: number): number {
  const wide = 16 / 9;
  if (aspect >= wide) return fov;
  const keep = Math.min(1, PORTRAIT_KEEP + (1 - PORTRAIT_KEEP) * Math.max(0, (aspect - 9 / 16) / (wide - 9 / 16)));
  const halfW = Math.tan((fov * Math.PI) / 360) * wide * keep;
  const halfH = Math.max(Math.tan((fov * Math.PI) / 360), halfW / aspect);
  return (Math.atan(halfH) * 360) / Math.PI;
}

export async function createEngine(canvas: HTMLCanvasElement, progress: (k: number, label: string) => void): Promise<Engine> {
  const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: true });
  R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.toneMapping = THREE.NoToneMapping;
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.info.autoReset = false;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.08, 1500);
  scene.fog = new THREE.FogExp2('#e9c39f', 0.011);

  progress(0.05, 'Laying the bricks');
  await tick();
  const world = buildWorld();
  scene.add(world.group);
  progress(0.35, 'Painting the signs');
  await tick();
  const camel = buildCamel();
  scene.add(camel.group);
  progress(0.5, 'Saddling the camel');
  await tick();
  const chaiwala = buildChaiwala();
  chaiwala.group.rotation.y = Math.PI; // he faces the lens side of the street
  camel.seat.add(chaiwala.group);
  progress(0.6, 'Brewing the chai');
  await tick();
  // the shopkeepers stand at the shops that open on the beat
  const shutT = world.cueX.map((_, i) => SHUTTERS[i]);
  const crowd = buildCrowd(world.cueX, shutT);
  scene.add(crowd.group);
  progress(0.72, 'Waking the street');
  await tick();
  const fx = buildFX();
  scene.add(fx.group);

  // ---- light ----
  const sun = new THREE.DirectionalLight('#ffd2a0', 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.025;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 160;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight('#a9c4e8', '#c49a6c', 0.9);
  scene.add(hemi);
  const coal = new THREE.PointLight('#ff7a2a', 1.2, 2.2, 2);
  coal.position.set(0.17, 2.75, 0.3); // camel space: over the stove
  camel.group.add(coal);

  // environment light from the sky itself
  progress(0.8, 'Lighting the sky');
  await tick();
  {
    const pm = new THREE.PMREMGenerator(R);
    const envScene = new THREE.Scene();
    const d0 = dayAt(8);
    world.skyU.sunDir.value.copy(d0.dir);
    world.skyU.zen.value.copy(d0.zen);
    world.skyU.hor.value.copy(d0.hor);
    world.skyU.sunCol.value.copy(d0.sky);
    const skyClone = world.sky.clone();
    envScene.add(skyClone);
    const groundM = new THREE.Mesh(new THREE.CircleGeometry(800, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8a6e55' }));
    groundM.position.y = -1;
    envScene.add(groundM);
    scene.environment = pm.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = 0.45;
    pm.dispose();
    groundM.geometry.dispose();
    (groundM.material as THREE.Material).dispose();
  }

  // ---- lens ----
  progress(0.9, 'Polishing the lens');
  await tick();
  const composer = new EffectComposer(R, { multisampling: 4, frameBufferType: THREE.HalfFloatType });
  composer.addPass(new RenderPass(scene, cam));
  const dof = new DepthOfFieldEffect(cam, { worldFocusDistance: 6, worldFocusRange: 2.2, bokehScale: 1.5, resolutionScale: 0.5 });
  const bloom = new BloomEffect({ intensity: 0.55, luminanceThreshold: 0.82, luminanceSmoothing: 0.25, mipmapBlur: true, radius: 0.7 });
  const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.5 });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
  const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
  grain.blendMode.opacity.value = 0.06;
  composer.addPass(new EffectPass(cam, dof));
  composer.addPass(new EffectPass(cam, bloom, tone, vignette, grain));

  const cup = V3();
  const face = V3();
  const spout = V3();
  const pFrom = V3();
  const pTo = V3();
  const cs = { x: 0, z: 0, speed: 0, w: 0, phase: 0, stride: 0 };
  let lastShadowSize = 0;
  let shot = 0;

  function render(t: number) {
    const st = camelAt(t, cs);
    camel.update(t, st);
    chaiwala.update(t);
    world.update(t);
    crowd.update(t);
    scene.updateMatrixWorld();
    camel.spout.getWorldPosition(spout);
    chaiwala.pourSpout.getWorldPosition(pFrom);
    chaiwala.cupMouth.getWorldPosition(pTo);
    cup.copy(pTo);
    face.copy(pTo);
    const pour = chaiwala.pourAmount(t);
    const rising = pour >= chaiwala.pourAmount(t - 0.01);
    const v = view(t, { cup, face });
    shot = v.shot;
    cam.position.copy(v.pos);
    cam.lookAt(v.target);
    const fov = fovFor(v.fov, cam.aspect);
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    fx.update(t, cam, spout, pFrom, pTo, pour, rising);

    // light of the morning
    const d = dayAt(t);
    world.skyU.sunDir.value.copy(d.dir);
    world.skyU.zen.value.copy(d.zen);
    world.skyU.hor.value.copy(d.hor);
    world.skyU.sunCol.value.copy(d.sky);
    world.sky.position.copy(cam.position);
    sun.color.copy(d.sun);
    sun.intensity = d.sunI;
    hemi.color.copy(d.hemiSky);
    hemi.groundColor.copy(d.hemiGround);
    hemi.intensity = d.hemiI;
    (scene.fog as THREE.FogExp2).color.copy(d.fog);
    (scene.fog as THREE.FogExp2).density = d.fogD;
    coal.intensity = 1.0 + 0.4 * Math.sin(t * 13) * Math.sin(t * 7.3);
    // the shadow box follows what we look at; wide shots get a bigger one
    const wide = shot === 0 || shot === 6 ? 26 : shot === 1 || shot === 2 || shot === 5 ? 15 : 7;
    if (wide !== lastShadowSize) {
      const c = sun.shadow.camera;
      c.left = -wide;
      c.right = wide;
      c.top = wide;
      c.bottom = -wide;
      c.updateProjectionMatrix();
      lastShadowSize = wide;
    }
    const f = shot === 0 ? V3(9, 0, -1) : v.focus;
    sun.target.position.set(f.x, 0, f.z);
    sun.position.copy(sun.target.position).addScaledVector(d.dir, 80);
    sun.target.updateMatrixWorld();

    dof.target = v.focus;
    dof.bokehScale = v.bokeh;
    R.info.reset();
    composer.render();
  }

  function resize(w: number, h: number) {
    R.setSize(w, h, false);
    composer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    setMotePixelRatio(fx, R.getPixelRatio() * (h / 900));
  }

  function dispose() {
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
  return { render, resize, dispose, info: () => ({ calls: R.info.render.calls, tris: R.info.render.triangles, shot }) };
}
