// WORLD: the village johad (pond) and the morning sky (spec §6 "World").
// A pond with lily pads, lotus and reeds; the mud bank where Bholu wallows; a big keekar tree; flat-roofed
// mud-brick houses (one roof for the rooster), a hand pump and a charpai; mustard fields to the horizon.
//
// Layout (metres, Bholu is ~1.4 m long): the trodden mud bank and the cast's spot sit round the origin, the pond
// lies behind it (−Z), the village is off to the left-front (−X, +Z) between the pond and the rising sun, and
// the mustard fields run out to the horizon all round.
//
// Everything built once is static (merged with Batch, or instanced); update(t) sets the few things that move
// (sky, water ripples, mist, the floating lily pads) from t alone, so a frame is a pure function of time.
import * as THREE from 'three';
import { Batch, clamp, lerp, mat, mergeAll, noise1, rng, sm, TAU } from '../chaiwala/util';
import { PAL, canvasTex, clay } from './look';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { B, SCENES, SFX } from './score';
import { bez, buildJoints, cap, ell, geoOf, lump, mottled, sculpt, skinnedOf, skinWeights, smax, smin, type P3, type Sculpt, type SkinBone } from './characters/sculpt';

// ============================================================================================ the pond and the land

/** The johad: an ellipse in the ground plane. */
export const POND = Object.freeze({ cx: 0, cz: -9, rx: 8, rz: 5.5 });
/** The still water surface. */
export const WATER_Y = -0.14;

/** True when (x, z) is over the pond's water. */
export function inPond(x: number, z: number): boolean {
  const dx = (x - POND.cx) / POND.rx;
  const dz = (z - POND.cz) / POND.rz;
  return dx * dx + dz * dz < 1;
}

/** Signed distance (metres, along the ray from the pond's centre) to the shore: negative over the water. */
export function shoreDist(x: number, z: number) {
  const dx = x - POND.cx;
  const dz = z - POND.cz;
  const d = Math.hypot(dx / POND.rx, dz / POND.rz);
  if (d < 1e-6) return -Math.min(POND.rx, POND.rz);
  return Math.hypot(dx, dz) * (1 - 1 / d);
}

const BANK_XZ = [0.6, -2.3] as const; // Bholu's wallow: dark wet mud a metre up from the water, in front of the cast's spot
const VILLAGE = { x: -11, z: 7 };

/** Ground height at (x, z): the pond bottom, the shore, the flat trodden bank, the gently rising land. */
export function heightAt(x: number, z: number): number {
  const e = shoreDist(x, z);
  // the waterline sits on the ellipse (inPond), give or take a few centimetres; the bottom shelves away inside
  let y = WATER_Y - 0.04 + 0.18 * sm(-0.5, 1.6, e) - 0.75 * sm(0, 3.2, -e);
  // the wallow: a soft hollow in the mud, wet-looking but above the water
  y -= 0.045 * (1 - sm(0.2, 1.0, Math.hypot(x - BANK_XZ[0], z - BANK_XZ[1])));
  const r0 = Math.hypot(x, z);
  // a hand-made roll to the ground, kept off the flat spot where the cast stands
  y += 0.035 * Math.sin(x * 1.7 + z * 0.9) * Math.sin(z * 1.3 - x * 0.4) * sm(2.2, 4, r0) * sm(0.5, 1.5, e);
  // the land rises gently away from the pond, and rolls a little out in the fields
  y += 0.3 * sm(8, 22, r0) * sm(1, 3, e);
  y += 0.7 * sm(25, 80, r0) * (0.5 + 0.5 * Math.sin(x * 0.031 + 1) * Math.sin(z * 0.027 + 2));
  return y;
}

/** Munni's footpath from the village down to the bank (scene 3a). */
export const MUNNI_PATH: readonly THREE.Vector3[] = Object.freeze(
  ([[-8.0, 3.1], [-6.0, 1.2], [-3.7, -1.0], [-1.6, -2.6]] as const).map(([x, z]) => Object.freeze(new THREE.Vector3(x, heightAt(x, z), z))),
);

function pathDist(x: number, z: number) {
  let best = Infinity;
  for (let i = 0; i < MUNNI_PATH.length - 1; i++) {
    const a = MUNNI_PATH[i];
    const b = MUNNI_PATH[i + 1];
    const bx = b.x - a.x;
    const bz = b.z - a.z;
    const h = clamp(((x - a.x) * bx + (z - a.z) * bz) / (bx * bx + bz * bz));
    best = Math.min(best, Math.hypot(x - a.x - bx * h, z - a.z - bz * h));
  }
  return best;
}

// ---- the village: house footprints (centre, size, height); each faces the pond
interface House {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rot: number;
}
const HOUSES: House[] = (
  [
    [-10, 4, 4.2, 3.6, 2.8, 0.05], // the rooster's roof
    [-15, 9.5, 5, 4, 3.0, -0.12],
    [-7.2, 11.5, 3.6, 3.2, 2.6, 0.18],
    [9.5, 7, 4.4, 3.8, 2.9, -0.1],
  ] as const
).map(([x, z, w, d, h, j]) => ({ x, z, w, d, h, rot: Math.atan2(-x, -z) + j }));

function houseMatrix(H: House) {
  return mat(H.x, heightAt(H.x, H.z) - 0.08, H.z, 0, H.rot, 0);
}

/** Mustard everywhere beyond the pond's surroundings, except round the houses and on the field bunds. */
function fieldMask(x: number, z: number) {
  const q = Math.hypot(x - POND.cx, z - POND.cz);
  let m = sm(16, 20, q);
  m *= sm(10, 14, Math.hypot(x - VILLAGE.x, z - VILLAGE.z));
  m *= sm(5, 8, Math.hypot(x - HOUSES[3].x, z - HOUSES[3].z));
  // field bunds on a skewed 16 m grid
  const a = x * 0.955 + z * 0.296;
  const b = -x * 0.296 + z * 0.955;
  const da = Math.abs((((a / 16) % 1) + 1) % 1 - 0.5) * 16;
  const db = Math.abs((((b / 16) % 1) + 1) % 1 - 0.5) * 16;
  const bund = 1 - sm(7.2, 7.6, Math.max(da, db));
  return m * bund;
}
/** 0..1 per field: some fields are in full flower, some still leafy. */
function fieldBloom(x: number, z: number) {
  const a = Math.floor((x * 0.955 + z * 0.296) / 16);
  const b = Math.floor((-x * 0.296 + z * 0.955) / 16);
  const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return 0.55 + 0.45 * (h - Math.floor(h));
}

// ============================================================================================ places

const _house0 = houseMatrix(HOUSES[0]);
const at = (x: number, z: number) => Object.freeze(new THREE.Vector3(x, heightAt(x, z), z));
const onWater = (x: number, z: number) => Object.freeze(new THREE.Vector3(x, WATER_Y + 0.012, z));

/** Named spots the acts use (world positions, y at the ground or the water). */
export const PLACES = Object.freeze({
  /** Bholu's wallow in the wet mud at the water's edge. */
  bankMud: at(BANK_XZ[0], BANK_XZ[1]),
  /** The lily pad the fly faints onto (scenes 1 and 4), near Bholu. */
  lilyFly: onWater(1.7, -4.9),
  /** The frog's lily pad. */
  lilyFrog: onWater(-2.4, -6.0),
  /** Where Munni's path from the village reaches the bank. */
  munniPath: MUNNI_PATH[MUNNI_PATH.length - 1],
  /** The flat bank where the three stand in a row facing the camera (scene 9). */
  rowFacingCam: at(0, 0.2),
  /** Where Bholu's gargle fountain lands: the muddy bank, aside and away from the water (scene 10). */
  spitSpot: at(2.9, -2.3),
  /** Where Bholu sleeps in the water with only his head out (scene 2c) and hides (scene 6c). */
  pondSwim: Object.freeze(new THREE.Vector3(0.3, WATER_Y, -5.4)),
  /** The front corner of the rooster's roof parapet (scene 2b). */
  roosterRoof: Object.freeze(new THREE.Vector3(HOUSES[0].w / 2 - 0.12, HOUSES[0].h + 0.3, HOUSES[0].d / 2 - 0.12).applyMatrix4(_house0)),
});
export type PlaceName = keyof typeof PLACES;

/**
 * (Task 13, scene 6c–6d) One long reed that grows from the bank right of the wallow and arches out over the water,
 * its tip low in front of where Bholu hides nose-up (PLACES.pondSwim). Mithu tiptoes down it and tickles Bholu's
 * nose from its tip. A quadratic Bézier; it does not sway (Mithu stands on it).
 */
export const REED_BEND = Object.freeze({
  p0: Object.freeze(new THREE.Vector3(1.45, WATER_Y - 0.05, -3.5)),
  p1: Object.freeze(new THREE.Vector3(1.12, 0.72, -3.84)),
  p2: Object.freeze(new THREE.Vector3(0.452, 0.026, -4.414)),
  /** The stalk's radius at the tip (it tapers from twice this at the root). */
  r: 0.011,
});
/** The top of the bent reed's stalk at u (0 root … 1 tip): where Mithu's feet go. A fresh vector. */
export function reedPoint(u: number): THREE.Vector3 {
  const { p0, p1, p2, r } = REED_BEND;
  const a = (1 - u) * (1 - u);
  const b = 2 * u * (1 - u);
  const c = u * u;
  return new THREE.Vector3(a * p0.x + b * p1.x + c * p2.x, a * p0.y + b * p1.y + c * p2.y + r * (2 - u), a * p0.z + b * p1.z + c * p2.z);
}

// ============================================================================================ the lotus in the stink

/** Scene 4a's yawn (the stink that sends the shockwave across the pond). */
const STINK4_T = SFX.stink.find((e) => e.t >= SCENES[3].t0 && e.t < SCENES[3].t1)!.t;
/** fx.ts drawShockwave's ring: radius R(age) = 9.5 (1 − e^(−1.3 age)) / (1 − e^(−1.3 · 2.6)), round Bholu's mouth. */
const SHOCK_R = 9.5;
const SHOCK_N = 1 - Math.exp(-1.3 * 2.6);
/** Where the ring starts (Bholu's mouth at the yawn, on the bank in front of his wallow). */
const SHOCK_O = [PLACES.bankMud.x - 0.3, PLACES.bankMud.z + 1.0] as const;
/** Scene 11b: the flowers perk up as the ducks come back. */
const PERK_T = B(58, 2);

/**
 * How far the lotus flower at (x, z) droops at time `light` (0 upright … 1 wilted): it wilts as the scene-4
 * shockwave reaches it and perks up again in scene 11b. Pure. It reads the frame's "moment" clock (the one
 * daylight uses), so scene 1, the cold open on the same yawn, and the rewind show the same moment.
 */
export function lotusDroop(light: number, x: number, z: number): number {
  const d = Math.hypot(x - SHOCK_O[0], z - SHOCK_O[1]);
  const f = Math.min(0.999, (d * SHOCK_N) / SHOCK_R);
  const reach = STINK4_T + Math.min(2.6, -Math.log(1 - f) / 1.3);
  return sm(reach, reach + 0.5, light) * (1 - sm(PERK_T, PERK_T + 1.2, light));
}

// ============================================================================================ the morning

export interface Day {
  sunDir: THREE.Vector3;
  sun: THREE.Color;
  sunI: number;
  zen: THREE.Color;
  hor: THREE.Color;
  fog: THREE.Color;
  fogD: number;
  mist: number;
}

const S2 = SCENES[1];
const S4 = SCENES[3];
const S11 = SCENES[10];
// the sun keeps one bearing (front-left of the cast, the film's key) and climbs
const SUN_AZ = new THREE.Vector2(-0.55, 0.56).normalize();
const EL0 = 0.03; // just over the fields at dawn
const EL2 = 0.669; // the clear morning: the showcase key (engine MORNING.sunDir)
const C = (h: string) => new THREE.Color(h);
const DAWN = { sun: C('#ffa468'), zen: C('#84a9de'), hor: C('#ffc69a'), fog: C('#f7d5b6'), glow: C('#ffb070') };
const DAY = { sun: C('#ffd09a'), zen: C('#5a9be2'), hor: C('#f6e7cc'), fog: C('#f1e6d0'), glow: C('#ffd79c') };

/** 0 at dawn, 1 in the clear morning (non-decreasing in t). */
function morning(t: number) {
  const u = clamp((t - S2.t1) / (S11.t0 - S2.t1));
  return 0.27 * sm(S2.t0, S2.t1, t) + 0.73 * (1 - Math.pow(1 - u, 2.2));
}

/**
 * The light of the film at time t: the sun rises through scene 2 and reaches a clear morning by scene 11.
 * Pure in t. Note: scene 1 is a flash-forward to scene 4's yawn; the film engine may pass scene 4's time
 * for it so the two angles share one light.
 */
export function dayAt(t: number): Day {
  const k = morning(t);
  const el = EL0 + (EL2 - EL0) * k;
  const sunDir = new THREE.Vector3(SUN_AZ.x * Math.cos(el), Math.sin(el), SUN_AZ.y * Math.cos(el));
  const kc = sm(0, 0.75, k); // the warm dawn tint goes a little sooner than the sun's climb
  const mist = 1 - sm(S2.t1 - 1, S4.t0 + 4, t);
  return {
    sunDir,
    sun: DAWN.sun.clone().lerp(DAY.sun, kc),
    sunI: lerp(1.5, 3.5, Math.pow(k, 0.7)),
    zen: DAWN.zen.clone().lerp(DAY.zen, kc),
    hor: DAWN.hor.clone().lerp(DAY.hor, kc),
    fog: DAWN.fog.clone().lerp(DAY.fog, kc),
    fogD: lerp(0.0055, 0.0105, mist),
    mist,
  };
}

// ============================================================================================ the sky

export interface SkyUniforms {
  zen: { value: THREE.Color };
  hor: { value: THREE.Color };
  glow: { value: THREE.Color };
  sunDir: { value: THREE.Vector3 };
  mist: { value: number };
}

function buildSky(u: SkyUniforms) {
  const m = new THREE.ShaderMaterial({
    uniforms: u as unknown as Record<string, THREE.IUniform>,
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
      uniform vec3 zen; uniform vec3 hor; uniform vec3 glow; uniform vec3 sunDir; uniform float mist;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);
        // warm band at the horizon, then a clear light blue, then the deeper zenith (never a grey mix of the two)
        vec3 mid = mix(zen * 1.3, hor, 0.22);
        vec3 c = mix(hor, mid, smoothstep(-0.02, 0.14, h));
        c = mix(c, zen, smoothstep(0.1, 0.65, h));
        vec3 sd = normalize(sunDir);
        float s = max(0.0, dot(d, sd));
        float low = 1.0 - smoothstep(0.05, 0.6, sd.y);
        c += glow * ((0.22 + 0.4 * low) * pow(s, 6.0) + 0.5 * pow(s, 60.0));
        c += glow * 2.4 * smoothstep(0.99955, 0.99972, s);
        // morning haze hugging the horizon: warm and light, never grey
        c = mix(c, mix(hor, vec3(1.0, 0.95, 0.88), 0.4), mist * 0.45 * (1.0 - smoothstep(0.0, 0.22, h)));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), m);
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  // centred on whichever camera renders it
  sky.onBeforeRender = (_r, _s, cam) => {
    sky.position.copy(cam.position);
    sky.updateMatrixWorld();
  };
  return sky;
}

// ============================================================================================ build helpers

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const compose = (x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy = sx, sz = sx) =>
  _m4.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));

/** A vertex-coloured geometry assembled from primitives with Batch. */
function colGeo(fill: (b: Batch) => void): THREE.BufferGeometry {
  const b = new Batch();
  fill(b);
  const tmp = new THREE.MeshBasicMaterial();
  const g = b.build({ g: tmp });
  tmp.dispose();
  return (g.children[0] as THREE.Mesh).geometry;
}

/** Sculpt data as a non-indexed geometry (with uv) ready for mergeAll, optionally placed by a matrix. */
function sculptGeo(s: Sculpt, m?: THREE.Matrix4) {
  const ix = geoOf(s);
  const g = ix.toNonIndexed();
  ix.dispose();
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (m) g.applyMatrix4(m);
  return g;
}

function vclay(rough: number, sheen = 0.2) {
  const m = clay('#ffffff', rough);
  m.vertexColors = true;
  m.sheen = sheen;
  return m;
}

/** Rounded box (half extents b, corner radius r). */
function rbox(x: number, y: number, z: number, cx: number, cy: number, cz: number, bx: number, by: number, bz: number, r: number) {
  const qx = Math.abs(x - cx) - bx + r;
  const qy = Math.abs(y - cy) - by + r;
  const qz = Math.abs(z - cz) - bz + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const oz = Math.max(qz, 0);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
}

/** A gentle sway for reeds and mustard, driven by the shared world time (no per-frame state). */
function sway(m: THREE.Material, time: { value: number }, amp: number, key: string) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 swO = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
      #else
        vec2 swO = vec2(0.0);
      #endif
      float swK = position.y * position.y * ${amp.toFixed(4)};
      transformed.x += swK * sin(uTime * 1.3 + swO.x * 0.7 + swO.y * 0.4);
      transformed.z += swK * 0.7 * sin(uTime * 1.05 + swO.y * 0.9);`,
    );
  };
  m.customProgramCacheKey = () => key;
}

// ============================================================================================ pieces

function buildGround(): THREE.Mesh {
  const N = 256;
  const R = 320;
  const A = 0.08; // fine in the middle, coarse at the horizon
  const warp = (u: number) => R * u * (A + (1 - A) * u * u);
  const geo = new THREE.PlaneGeometry(2, 2, N, N).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const tmp = new THREE.Color();
  const K = {
    mudWet: C(PAL.mudWet),
    mud: C(PAL.mud),
    bank: C(PAL.bank),
    grass: C(PAL.grass),
    grassD: C(PAL.grassD),
    bottom: C('#4f5a3c'),
    path: C('#bf9a6c'),
    dust: C('#c9a77a'),
    mustard: C(PAL.mustard),
    leafy: C('#9db53c'),
  };
  for (let i = 0; i < pos.count; i++) {
    const x = warp(pos.getX(i));
    const z = warp(pos.getZ(i));
    pos.setX(i, x);
    pos.setZ(i, z);
    pos.setY(i, heightAt(x, z));
    const e = shoreDist(x, z);
    if (e < 0) {
      c.copy(K.mudWet).lerp(K.bottom, sm(0.2, 3, -e));
    } else {
      // grass, the trodden mud bank in front, wet mud at the water, the path, the dusty village, the fields
      c.copy(K.grass).lerp(K.grassD, 0.5 + 0.5 * Math.sin(x * 0.9) * Math.sin(z * 1.1 + 2));
      const mudArea = 1 - sm(3.4, 6.2, Math.hypot((x - 0.3) * 0.8, z + 2.0) + 0.5 * Math.sin(x * 1.3) * Math.sin(z * 1.7));
      tmp.copy(K.bank).lerp(K.mud, 0.35 + 0.25 * Math.sin(x * 3.1 + z * 2.3) * Math.sin(z * 2.7));
      c.lerp(tmp, mudArea);
      c.lerp(K.mudWet, 1 - sm(0, 1.1, e));
      c.lerp(K.mudWet, 0.75 * (1 - sm(0.4, 1.4, Math.hypot(x - BANK_XZ[0], z - BANK_XZ[1])))); // the wallow
      c.lerp(K.dust, (1 - sm(6, 9.5, Math.hypot(x - VILLAGE.x, z - VILLAGE.z))) * 0.85);
      c.lerp(K.dust, (1 - sm(2.8, 4.5, Math.hypot(x - HOUSES[3].x, z - HOUSES[3].z))) * 0.8);
      c.lerp(K.path, (1 - sm(0.3, 0.75, pathDist(x, z))) * sm(0.6, 1.4, e));
      const f = fieldMask(x, z);
      if (f > 0) c.lerp(tmp.copy(K.leafy).lerp(K.mustard, fieldBloom(x, z)), f);
    }
    c.multiplyScalar(1 + 0.06 * Math.sin(x * 23.1 + z * 7.7) * Math.sin(z * 19.3 - x * 3.1));
    c.toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const m = vclay(0.92, 0.1);
  const ground = new THREE.Mesh(geo, m);
  ground.name = 'ground';
  ground.receiveShadow = true;
  return ground;
}

function buildWater(time: { value: number }): THREE.Mesh {
  // the disc reaches a little past the ellipse (under the rising shore) and fades out toward its rim, so the
  // waterline is soft rather than a hard cut
  const RIM = 0.35;
  const geo = new THREE.RingGeometry(0, 1, 72, 24);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 4);
  const shore = POND.rx / (POND.rx + RIM);
  const deep = C('#2c8b8c');
  const edge = C('#7db58f');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const rho = Math.hypot(x, y);
    c.copy(deep).lerp(edge, sm(0.55, 0.92, rho));
    c.toArray(col, i * 4);
    col[i * 4 + 3] = lerp(1, 0.25, sm(shore - 0.08, shore + 0.01, rho));
    pos.setXY(i, x * (POND.rx + RIM), y * (POND.rz + RIM));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingSphere();
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.88 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWXZ;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWXZ;\nuniform float uTime;').replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      {
        vec2 p = vWXZ; float T = uTime; vec2 g = vec2(0.0); vec2 k;
        k = vec2(1.3, 0.6);   g += k * 0.020 * cos(dot(p, k) + T * 0.9);
        k = vec2(-0.7, 1.6);  g += k * 0.015 * cos(dot(p, k) + T * 1.1);
        k = vec2(3.1, -2.2);  g += k * 0.006 * cos(dot(p, k) + T * 1.7);
        k = vec2(-4.3, -3.7); g += k * 0.004 * cos(dot(p, k) + T * 2.3);
        normal = normalize((viewMatrix * vec4(normalize(vec3(-g.x, 1.0, -g.y)), 0.0)).xyz);
      }`,
    );
  };
  m.customProgramCacheKey = () => 'bholu-water';
  const w = new THREE.Mesh(geo, m);
  w.name = 'pond';
  w.position.set(POND.cx, WATER_Y, POND.cz);
  w.receiveShadow = true;
  return w;
}

interface Pad {
  x: number;
  z: number;
  s: number;
  rot: number;
  ph: number;
  bob: number;
}

function placePads(): Pad[] {
  const R = rng(4417);
  const pads: Pad[] = [
    { x: PLACES.lilyFly.x, z: PLACES.lilyFly.z, s: 0.3, rot: 0.6, ph: 0, bob: 0 },
    { x: PLACES.lilyFrog.x, z: PLACES.lilyFrog.z, s: 0.36, rot: 2.2, ph: 0, bob: 0 },
  ];
  const clear = (x: number, z: number, s: number) => pads.every((p) => Math.hypot(p.x - x, p.z - z) > p.s + s + 0.05);
  for (let i = 0; i < 400 && pads.length < 40; i++) {
    // pads gather in drifts on the far and side water, leaving open water in front for Bholu and the ducks
    const a = R() * TAU;
    const rr = Math.sqrt(R()) * 0.86;
    const x = POND.cx + Math.cos(a) * rr * POND.rx;
    const z = POND.cz + Math.sin(a) * rr * POND.rz;
    const s = 0.14 + R() * 0.2;
    const open = Math.hypot((x - 0.3) * 0.7, z + 5.6) < 2.4;
    const drift = 0.5 + 0.5 * Math.sin(x * 0.8 + 1) * Math.sin(z * 0.9);
    if (open || R() > drift + 0.25 || !clear(x, z, s)) continue;
    pads.push({ x, z, s, rot: R() * TAU, ph: R() * TAU, bob: 1 });
  }
  return pads;
}

function buildLilies(pads: Pad[]) {
  const g = new THREE.Group();
  const padGeo = colGeo((b) => {
    b.add('g', new THREE.CircleGeometry(1, 24, 0.25, TAU - 0.5).rotateX(-Math.PI / 2), mat(), PAL.lily);
    b.add('g', new THREE.CircleGeometry(0.55, 16, 0.25, TAU - 0.5).rotateX(-Math.PI / 2), mat(0, 0.002, 0), '#5fae55');
  });
  const padMesh = new THREE.InstancedMesh(padGeo, vclay(0.55, 0.3), pads.length);
  padMesh.name = 'lilyPads';
  padMesh.receiveShadow = true;
  const R = rng(77);
  const c = new THREE.Color();
  for (let i = 0; i < pads.length; i++) padMesh.setColorAt(i, c.set('#ffffff').multiplyScalar(0.85 + 0.25 * R()));
  g.add(padMesh);

  // lotus: open flowers and buds standing just above the pads
  const petals = colGeo((b) => {
    const petal = new THREE.SphereGeometry(1, 8, 6);
    for (let ring = 0; ring < 2; ring++) {
      const n = ring ? 6 : 8;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + ring * 0.4;
        const tilt = ring ? 0.45 : 0.95;
        const m = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(tilt)).multiply(new THREE.Matrix4().makeTranslation(0, 0.05, 0)).multiply(new THREE.Matrix4().makeScale(0.028, 0.06, 0.012));
        b.add('g', petal, new THREE.Matrix4().makeTranslation(0, 0.02, 0).multiply(m), ring ? '#f7bfd3' : PAL.lotus);
      }
    }
    b.add('g', new THREE.SphereGeometry(0.022, 10, 6), mat(0, 0.035, 0, 0, 0, 0, 1, 0.6, 1), '#f2cf3c');
    b.add('g', new THREE.CylinderGeometry(0.008, 0.01, 0.06, 5), mat(0, 0.0, 0), PAL.grassD);
  });
  const bud = colGeo((b) => {
    b.add('g', new THREE.SphereGeometry(1, 10, 8), mat(0, 0.08, 0, 0, 0, 0, 0.035, 0.06, 0.035), PAL.lotus);
    b.add('g', new THREE.ConeGeometry(0.02, 0.03, 8), mat(0, 0.15, 0), PAL.lotus);
    b.add('g', new THREE.CylinderGeometry(0.007, 0.009, 0.1, 5), mat(0, 0.03, 0), PAL.grassD);
  });
  const flowers = pads.filter((_, i) => i >= 2 && i % 5 === 2).slice(0, 8);
  const buds = pads.filter((_, i) => i >= 2 && i % 7 === 4).slice(0, 6);
  const lotus = new THREE.InstancedMesh(petals, vclay(0.6, 0.35), flowers.length);
  lotus.name = 'lotus';
  lotus.castShadow = true;
  const blooms = flowers.map((p) => ({ x: p.x + p.s * 0.55, z: p.z + p.s * 0.2, rot: p.rot, s: 1.2 + 0.4 * R() }));
  /** Pose the open flowers for a droop level per flower (0 upright … 1 wilted: tipped over, petals sagging). */
  const poseLotus = (droop: (x: number, z: number) => number) => {
    blooms.forEach((b, i) => {
      const k = droop(b.x, b.z);
      lotus.setMatrixAt(i, compose(b.x, WATER_Y + 0.01 - 0.015 * k, b.z, 1.05 * k, b.rot, 0.25 * k, b.s, b.s * (1 - 0.35 * k), b.s));
    });
    lotus.instanceMatrix.needsUpdate = true;
  };
  poseLotus(() => 0);
  const budMesh = new THREE.InstancedMesh(bud, vclay(0.6, 0.35), buds.length);
  budMesh.name = 'lotusBuds';
  budMesh.castShadow = true;
  buds.forEach((p, i) => budMesh.setMatrixAt(i, compose(p.x - p.s * 0.6, WATER_Y, p.z - p.s * 0.3, 0.1 * (R() - 0.5), 0, 0.1 * (R() - 0.5), 1 + 0.4 * R())));
  g.add(lotus, budMesh);
  return { group: g, pads: padMesh, poseLotus };
}

function buildReeds(time: { value: number }) {
  const R = rng(5150);
  const reedGeo = new THREE.ConeGeometry(0.014, 1, 5, 1).translate(0, 0.5, 0);
  const headGeo = new THREE.CapsuleGeometry(0.022, 0.12, 2, 5).translate(0, 0.86, 0);
  const n = 380;
  const mats: THREE.Matrix4[] = [];
  const thetas: number[] = [];
  for (let k = 0; k < 15; k++) {
    const th = (k / 15) * TAU + 0.21 + 0.25 * Math.sin(k * 3.7);
    // leave the front bank (where the cast stands, Bholu wallows and Munni comes down) open
    if (Math.abs(((th - Math.PI / 2 + Math.PI) % TAU + TAU) % TAU - Math.PI) < 0.72) continue;
    thetas.push(th);
  }
  for (let i = 0; i < n; i++) {
    const th = thetas[i % thetas.length] + (R() - 0.5) * 0.16;
    const ox = Math.cos(th);
    const oz = Math.sin(th);
    const off = -0.7 + R() * 1.0; // metres from the shore line, mostly in the shallows
    const x = POND.cx + ox * (POND.rx + off);
    const z = POND.cz + oz * (POND.rz + off);
    const h = 0.6 + R() * 0.9;
    mats.push(compose(x, heightAt(x, z) - 0.02, z, (R() - 0.5) * 0.25, R() * 6, (R() - 0.5) * 0.25, 1 + R() * 0.6, h, 1 + R() * 0.6).clone());
  }
  const reedMat = clay(PAL.grassD, 0.7);
  sway(reedMat, time, 0.05, 'bholu-reed');
  const reeds = new THREE.InstancedMesh(reedGeo, reedMat, n);
  reeds.name = 'reeds';
  reeds.castShadow = true;
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    reeds.setMatrixAt(i, mats[i]);
    reeds.setColorAt(i, c.set('#ffffff').lerp(C('#c8d890'), R() * 0.5));
  }
  const heads = mats.filter((_, i) => i % 6 === 0);
  const headMat = clay('#6b4a30', 0.75);
  sway(headMat, time, 0.05, 'bholu-reed');
  const cattails = new THREE.InstancedMesh(headGeo, headMat, heads.length);
  cattails.name = 'cattails';
  cattails.castShadow = true;
  heads.forEach((m, i) => cattails.setMatrixAt(i, m));
  // the one bent reed (REED_BEND): a tapering tube along the curve, and a cattail at the bank end; no sway
  const { p0, p1, p2, r } = REED_BEND;
  const curve = new THREE.QuadraticBezierCurve3(p0.clone(), p1.clone(), p2.clone());
  const tube = new THREE.TubeGeometry(curve, 40, 1, 6, false);
  const pos = tube.attributes.position;
  const v = new THREE.Vector3();
  const segs = 40;
  const ring = 6 + 1;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const ctr = curve.getPoint(u);
    const rad = r * (2 - u);
    for (let j = 0; j < ring; j++) {
      const k = i * ring + j;
      v.fromBufferAttribute(pos, k).sub(ctr).multiplyScalar(rad).add(ctr);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  tube.computeVertexNormals();
  const bent = new THREE.Mesh(tube, clay(PAL.grassD, 0.7));
  bent.name = 'reedBend';
  bent.castShadow = true;
  return [reeds, cattails, bent];
}

function buildKeekar(): THREE.Mesh {
  const bark = C('#6b5442');
  const barkHi = C('#8a7562');
  const barkD = C('#4a392d');
  const trunk = sculpt(
    (x, y, z) => {
      let f = cap(x, y, z, [0, -0.2, 0], [0.15, 1.4, 0.05], 0.28, 0.2);
      f = smin(f, cap(x, y, z, [0.15, 1.4, 0.05], [-0.9, 2.7, 0.35], 0.17, 0.08), 0.12);
      f = smin(f, cap(x, y, z, [0.15, 1.4, 0.05], [1.1, 2.9, -0.45], 0.16, 0.07), 0.12);
      f = smin(f, cap(x, y, z, [0.55, 2.0, -0.15], [0.2, 3.1, 0.9], 0.09, 0.05), 0.08);
      f = smin(f, cap(x, y, z, [-0.5, 2.15, 0.2], [-1.6, 2.9, -0.6], 0.08, 0.04), 0.08);
      f = smin(f, ell(x, y, z, 0, 0.05, 0, 0.45, 0.25, 0.42), 0.15);
      f += 0.01 * Math.sin(Math.atan2(z, x) * 9 + y * 2.5);
      return smax(f, -0.15 - y, 0.05);
    },
    [-2.0, -0.3, -1.1],
    [1.7, 3.4, 1.4],
    0.045,
    (x, y, z, out) => {
      out.copy(bark).lerp(barkHi, sm(1.5, 3, y) * 0.5);
      out.lerp(barkD, 0.5 * sm(0.3, 1, Math.sin(Math.atan2(z, x) * 9 + y * 2.5)));
      mottled(out, x * 2, y * 2, z * 2, 0.08);
    },
  );
  const leaf = C(PAL.keekar);
  const leafHi = C('#86a24a');
  const leafD = C('#3d5728');
  const flower = C('#ecc94a');
  const tips: [number, number, number][] = [
    [-0.9, 2.95, 0.35],
    [1.1, 3.15, -0.45],
    [0.2, 3.35, 0.9],
    [-1.6, 3.15, -0.6],
    [0.0, 3.45, 0.0],
  ];
  const canopy = sculpt(
    (x, y, z) => {
      let f = ell(x, y, z, tips[0][0], tips[0][1], tips[0][2], 1.3, 0.42, 1.2);
      for (let i = 1; i < tips.length; i++) f = smin(f, ell(x, y, z, tips[i][0], tips[i][1], tips[i][2], 1.3, 0.42, 1.2), 0.5);
      return f + 0.07 * Math.sin(x * 5.3) * Math.sin(y * 6.1 + x) * Math.sin(z * 5.7) + 0.02 * lump(x * 0.4, y * 0.4, z * 0.4);
    },
    [-3.7, 2.0, -2.8],
    [3.3, 4.4, 3.1],
    0.09,
    (x, y, z, out) => {
      out.copy(leafD).lerp(leaf, sm(2.8, 3.4, y)).lerp(leafHi, sm(3.45, 3.9, y) * 0.8);
      mottled(out, x, y, z, 0.12);
      if (Math.sin(x * 21.3 + z * 3.1) * Math.sin(z * 19.7 - y * 5.3) * Math.sin(y * 17.1 + x * 7.7) > 0.72 && y > 3.3) out.copy(flower);
    },
  );
  const geo = mergeAll([sculptGeo(trunk), sculptGeo(canopy)]);
  const m = new THREE.Mesh(geo, vclay(0.78, 0.25));
  m.name = 'keekar';
  m.castShadow = true;
  m.receiveShadow = true;
  const kx = 5.8;
  const kz = -1.6;
  m.position.set(kx, heightAt(kx, kz) - 0.05, kz);
  m.rotation.y = -0.4;
  return m;
}

function houseSculpt(H: House): Sculpt {
  const hw = H.w / 2;
  const hd = H.d / 2;
  const doorX = -hw * 0.35;
  const winX = hw * 0.45;
  const plaster = C('#cc9862');
  const dado = C('#9c6b48');
  const lime = C('#efe3cc');
  const brick = C('#b4623f');
  const mortar = C('#d8c3a5');
  const field = (x: number, y: number, z: number) => {
    let f = rbox(x, y, z, 0, H.h / 2, 0, hw, H.h / 2, hd, 0.14);
    const rim = rbox(x, y, z, 0, H.h + 0.14, 0, hw, 0.16, hd, 0.08);
    const inner = rbox(x, y, z, 0, H.h + 0.3, 0, hw - 0.17, 0.3, hd - 0.17, 0.05);
    f = smin(f, smax(rim, -inner, 0.04), 0.06);
    f = smin(f, rbox(x, y, z, 0, 0.08, 0, hw + 0.1, 0.16, hd + 0.1, 0.08), 0.08);
    f = smax(f, -rbox(x, y, z, doorX, 0.95, hd, 0.42, 0.95, 0.14, 0.06), 0.03);
    f = smax(f, -rbox(x, y, z, winX, 1.45, hd, 0.3, 0.28, 0.12, 0.05), 0.03);
    f += 0.008 * Math.sin(x * 9.1 + z * 3.7) * Math.sin(y * 8.3 - x * 2.9);
    return smax(f, -0.1 - y, 0.05);
  };
  return sculpt(field, [-hw - 0.35, -0.3, -hd - 0.35], [hw + 0.35, H.h + 0.55, hd + 0.35], 0.12, (x, y, z, out) => {
    out.copy(plaster);
    if (y < 0.55) out.lerp(dado, sm(0.55, 0.45, y));
    if (y > H.h + 0.08) out.lerp(lime, 0.7);
    // lime-washed surrounds round the door and the window
    const nearDoor = Math.abs(x - doorX) < 0.56 && y < 2.05 && z > hd - 0.2;
    const nearWin = Math.abs(x - winX) < 0.42 && Math.abs(y - 1.45) < 0.4 && z > hd - 0.2;
    if (nearDoor || nearWin) out.lerp(lime, 0.85);
    // plaster worn off in patches shows the mud bricks underneath
    const patch = Math.sin(x * 1.7 + z * 1.3 + 1.1) * Math.sin(y * 2.3 + x * 0.7) * Math.sin(z * 1.9 - y * 0.5 + 2);
    if (patch > 0.32 && y > 0.6 && y < H.h - 0.1 && !nearDoor && !nearWin) {
      const row = Math.floor(y / 0.09);
      const u = x + z + (row % 2) * 0.11;
      const fy = y / 0.09 - row;
      const fu = u / 0.22 - Math.floor(u / 0.22);
      if (fy < 0.16 || fu < 0.09) out.copy(mortar);
      else out.copy(brick).multiplyScalar(0.9 + 0.2 * (0.5 + 0.5 * Math.sin(row * 7.1 + Math.floor(u / 0.22) * 3.3)));
    }
    mottled(out, x, y, z, 0.07);
  });
}

function buildVillage(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'village';
  const geos: THREE.BufferGeometry[] = [];
  const b = new Batch();
  // soft-edged primitives so the props read as clay too: a rounded box and a cylinder with rolled rims
  const box = new RoundedBoxGeometry(1, 1, 1, 2, 0.14);
  const cyl = new THREE.LatheGeometry(
    ([[0, -0.5], [0.82, -0.5], [0.96, -0.46], [1, -0.36], [1, 0.36], [0.96, 0.46], [0.82, 0.5], [0, 0.5]] as const).map(([r, y]) => new THREE.Vector2(r, y)),
    10,
  );
  const sph = new THREE.SphereGeometry(1, 12, 8);
  const on = (base: THREE.Matrix4, ...a: Parameters<typeof mat>) => base.clone().multiply(mat(...a));
  for (const H of HOUSES) {
    const M = houseMatrix(H);
    geos.push(sculptGeo(houseSculpt(H), M));
    const hw = H.w / 2;
    const hd = H.d / 2;
    const doorX = -hw * 0.35;
    const winX = hw * 0.45;
    // a turquoise wooden door with two planks and a dark gap, a blue shutter, a roof spout
    b.add('paint', box, on(M, doorX - 0.2, 0.92, hd - 0.11, 0, 0, 0, 0.39, 1.78, 0.06), '#3a9aa5');
    b.add('paint', box, on(M, doorX + 0.2, 0.92, hd - 0.11, 0, 0, 0, 0.39, 1.78, 0.06), '#3592a0');
    b.add('paint', sph, on(M, doorX + 0.06, 1.0, hd - 0.075, 0, 0, 0, 0.025), '#c9a24a');
    b.add('clay', box, on(M, winX, 1.45, hd - 0.1, 0, 0, 0, 0.56, 0.52, 0.03), '#2e2420');
    for (let k = -1; k <= 1; k++) b.add('paint', cyl, on(M, winX + k * 0.14, 1.45, hd - 0.08, 0, 0, 0, 0.014, 0.52, 0.014), '#2f5f86');
    b.add('paint', box, on(M, winX - 0.42, 1.45, hd - 0.02, 0, 0.5, 0, 0.26, 0.54, 0.035), '#3d86c6');
    b.add('clay', cyl, on(M, hw * 0.5, H.h + 0.18, -hd - 0.12, Math.PI / 2, 0, 0, 0.05, 0.4, 0.05), '#a77a52');
    // a step at the door
    b.add('clay', box, on(M, doorX, 0.08, hd + 0.18, 0, 0, 0, 1.1, 0.16, 0.36), '#b79066');
  }
  // round clay grain bin on the rooster's roof
  {
    const M = houseMatrix(HOUSES[0]);
    b.add('clay', sph, on(M, -HOUSES[0].w * 0.25, HOUSES[0].h + 0.35, -HOUSES[0].d * 0.2, 0, 0, 0, 0.35, 0.42, 0.35), '#b98a5e');
  }
  const ground = (x: number, z: number) => heightAt(x, z);

  // ---- the hand pump on its cement platform, with a bucket and a pair of clay pots
  {
    const px = -6.7;
    const pz = 3.7;
    const M = mat(px, ground(px, pz) - 0.03, pz, 0, 2.2, 0);
    b.add('clay', cyl, on(M, 0, 0.05, 0, 0, 0, 0, 0.62, 0.14, 0.62), '#bdb6aa');
    b.add('clay', box, on(M, 0.75, 0.02, 0, 0, 0, 0, 0.9, 0.08, 0.22), '#aaa395');
    b.add('paint', cyl, on(M, 0, 0.55, 0, 0, 0, 0, 0.075, 0.9, 0.075), '#2f6a58');
    b.add('paint', cyl, on(M, 0, 1.06, 0, 0, 0, 0, 0.095, 0.2, 0.095), '#2f6a58');
    b.add('paint', sph, on(M, 0, 1.17, 0, 0, 0, 0, 0.09, 0.05, 0.09), '#2f6a58');
    b.add('paint', cyl, on(M, 0.16, 0.86, 0, 0, 0, Math.PI / 2 - 0.35, 0.03, 0.3, 0.03), '#2f6a58');
    b.add('paint', cyl, on(M, -0.32, 1.22, 0, 0, 0, Math.PI / 2 + 0.3, 0.022, 0.75, 0.022), '#2a2e33');
    b.add('paint', sph, on(M, -0.67, 1.33, 0, 0, 0, 0, 0.04), '#2a2e33');
    b.add('paint', cyl, on(M, 0.36, 0.3, 0.05, 0, 0, 0, 0.13, 0.24, 0.13), '#c9ced4');
    const pot = new THREE.LatheGeometry([[0.01, 0], [0.14, 0.03], [0.2, 0.14], [0.17, 0.28], [0.08, 0.33], [0.09, 0.38]].map(([r, y]) => new THREE.Vector2(r, y)), 12);
    b.add('clay', pot, on(M, -0.5, 0.11, 0.55, 0, 0, 0, 1), '#b5603a');
    b.add('clay', pot, on(M, -0.85, 0.0, 0.35, 0, 0, 0, 0.85), '#a8553a');
  }

  // ---- a charpai against the rooster house: a wooden frame, turned legs, a woven rope top
  {
    const cx = -8.2;
    const cz = 6.4;
    const M = mat(cx, ground(cx, cz), cz, 0, 1.2, 0);
    const wood = '#8a5a34';
    for (const [lx, lz] of [[-0.9, -0.42], [0.9, -0.42], [-0.9, 0.42], [0.9, 0.42]]) {
      b.add('clay', cyl, on(M, lx, 0.22, lz, 0, 0, 0, 0.04, 0.44, 0.04), wood);
      b.add('clay', sph, on(M, lx, 0.15, lz, 0, 0, 0, 0.055, 0.07, 0.055), wood);
    }
    for (const s of [-1, 1]) {
      b.add('clay', box, on(M, 0, 0.42, s * 0.42, 0, 0, 0, 1.9, 0.06, 0.06), wood);
      b.add('clay', box, on(M, s * 0.9, 0.42, 0, 0, 0, 0, 0.06, 0.06, 0.9), wood);
    }
    for (let k = 0; k < 9; k++) b.add('clay', box, on(M, 0, 0.44, -0.36 + k * 0.09, 0, 0, 0, 1.78, 0.018, 0.035), '#dcc28c');
    for (let k = 0; k < 18; k++) b.add('clay', box, on(M, -0.84 + k * 0.099, 0.447, 0, 0, 0, 0, 0.04, 0.018, 0.82), '#cfb47c');
  }

  // ---- haystacks by the fields
  const hay = new THREE.LatheGeometry([[0.01, 0], [1.1, 0], [1.2, 0.5], [1.05, 1.2], [0.6, 1.9], [0.12, 2.3], [0.01, 2.35]].map(([r, y]) => new THREE.Vector2(r, y)), 18);
  for (const [hx, hz, s] of [[-14.2, 2.4, 1], [-15.8, 4.2, 0.8], [12.6, 4.2, 0.9]]) b.add('clay', hay, mat(hx, ground(hx, hz) - 0.05, hz, 0, hx, 0, s), '#d8b35c');

  const houseMesh = new THREE.Mesh(mergeAll(geos), vclay(0.85, 0.15));
  houseMesh.name = 'houses';
  houseMesh.castShadow = true;
  houseMesh.receiveShadow = true;
  geos.forEach((q) => q.dispose());
  g.add(houseMesh);
  const paint = vclay(0.5, 0.2);
  g.add(b.build({ clay: vclay(0.8, 0.15), paint }));
  box.dispose();
  cyl.dispose();
  sph.dispose();
  return g;
}

function buildMustard(time: { value: number }) {
  const R = rng(9091);
  const plant = colGeo((b) => {
    b.add('g', new THREE.CylinderGeometry(0.008, 0.012, 1, 4, 1, true), mat(0, 0.5, 0), '#6f9a3a');
    b.add('g', new THREE.OctahedronGeometry(1), mat(0.05, 0.25, 0, 0, 0, 0.4, 0.09, 0.02, 0.04), '#5f8f36');
    // a loose crown of flower clusters, big enough to read as a yellow sea from across the pond
    b.add('g', new THREE.IcosahedronGeometry(0.13, 0), mat(0, 1.0, 0, 0, 0, 0, 1, 0.8, 1), PAL.mustard);
    b.add('g', new THREE.IcosahedronGeometry(0.1, 0), mat(0.1, 0.9, 0.05), '#f5d43c');
    b.add('g', new THREE.IcosahedronGeometry(0.09, 0), mat(-0.08, 0.88, -0.07), '#ecc021');
  });
  const n = 1300;
  const m = vclay(0.7, 0.25);
  sway(m, time, 0.04, 'bholu-mustard');
  const inst = new THREE.InstancedMesh(plant, m, n);
  inst.name = 'mustard';
  const c = new THREE.Color();
  let k = 0;
  for (let i = 0; i < n * 8 && k < n; i++) {
    const a = R() * TAU;
    const r = 17 + 45 * Math.pow(R(), 1.6);
    const x = POND.cx + Math.cos(a) * r;
    const z = POND.cz + Math.sin(a) * r;
    const f = fieldMask(x, z);
    if (f < 0.6 || R() > f) continue;
    const s = 0.8 + R() * 0.5;
    inst.setMatrixAt(k, compose(x, heightAt(x, z) - 0.02, z, (R() - 0.5) * 0.15, R() * TAU, (R() - 0.5) * 0.15, s * (0.9 + R() * 0.3), s, s));
    inst.setColorAt(k, c.set('#ffffff').multiplyScalar(0.85 + 0.25 * fieldBloom(x, z)));
    k++;
  }
  inst.count = k;
  return inst;
}

function buildGrass() {
  const R = rng(1907);
  const tuft = colGeo((b) => {
    const blade = new THREE.ConeGeometry(0.013, 0.13, 3, 1).translate(0, 0.065, 0);
    for (let k = 0; k < 5; k++) b.add('g', blade, mat(0, 0, 0, 0, k * 1.3, ((k - 2) / 2) * 0.55), k % 2 ? PAL.grass : '#8db552');
  });
  const n = 1000;
  const inst = new THREE.InstancedMesh(tuft, vclay(0.75, 0.2), n);
  inst.name = 'tufts';
  let k = 0;
  for (let i = 0; i < n * 6 && k < n; i++) {
    const x = (R() - 0.5) * 44;
    const z = (R() - 0.5) * 44 - 4;
    const mud = Math.hypot((x - 0.3) * 0.8, z + 2.0);
    if (mud < 4.2 || shoreDist(x, z) < 0.9 || fieldMask(x, z) > 0.3 || pathDist(x, z) < 0.8) continue;
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 8 || Math.hypot(x - HOUSES[3].x, z - HOUSES[3].z) < 4) continue;
    inst.setMatrixAt(k++, compose(x, heightAt(x, z) - 0.01, z, 0, R() * 6, 0, 0.8 + R() * 1.5));
  }
  inst.count = k;
  return inst;
}

function buildStones() {
  const R = rng(3301);
  const base = C('#a8977f');
  const rock = sculpt(
    (x, y, z) => smax(smin(ell(x, y, z, 0, 0.1, 0, 0.5, 0.32, 0.42), ell(x, y, z, 0.25, 0.05, 0.2, 0.3, 0.2, 0.28), 0.12) + 0.01 * lump(x, y, z), -0.05 - y, 0.04),
    [-0.6, -0.2, -0.55],
    [0.65, 0.5, 0.6],
    0.065,
    (x, y, z, out) => {
      out.copy(base).multiplyScalar(0.9 + 0.15 * sm(0, 0.4, y));
      mottled(out, x * 2, y * 2, z * 2, 0.1);
    },
  );
  const geo = geoOf(rock);
  const rocks = new THREE.InstancedMesh(geo, vclay(0.85, 0.1), 14);
  rocks.name = 'rocks';
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  for (let i = 0; i < 14; i++) {
    // along the shore, away from the front bank
    const th = Math.PI / 2 + 0.9 + (i / 14) * (TAU - 1.8) + (R() - 0.5) * 0.2;
    const off = 0.2 + R() * 0.8;
    const x = POND.cx + Math.cos(th) * (POND.rx + off);
    const z = POND.cz + Math.sin(th) * (POND.rz + off);
    rocks.setMatrixAt(i, compose(x, heightAt(x, z) - 0.06, z, 0, R() * TAU, 0, 0.5 + R() * 0.9));
  }
  // pebbles on the trodden bank
  const pebN = 50;
  const peb = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), clay(PAL.pebble, 0.85), pebN);
  peb.name = 'pebbles';
  peb.castShadow = true;
  peb.receiveShadow = true;
  for (let i = 0; i < pebN; i++) {
    const a = R() * TAU;
    const rr = 1.3 + R() * 3.2;
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr * 0.8 - 0.5;
    const s = 0.015 + R() * 0.035;
    peb.setMatrixAt(i, compose(x, heightAt(x, z) + s * 0.2, z, R(), R() * 6, R(), s * (1 + R() * 0.6), s * 0.6, s));
  }
  return [rocks, peb];
}

function buildFarTrees() {
  const R = rng(6060);
  const leaf = C('#5d8a3c');
  const leafD = C('#3b5f2c');
  const tree = sculpt(
    (x, y, z) => {
      let f = cap(x, y, z, [0, -0.2, 0], [0, 2.6, 0], 0.25, 0.16);
      f = smin(f, ell(x, y, z, 0, 3.4, 0, 2.0, 1.4, 2.0), 0.4);
      f = smin(f, ell(x, y, z, 0.9, 3.0, 0.5, 1.3, 1.0, 1.2), 0.5);
      f = smin(f, ell(x, y, z, -0.8, 3.9, -0.4, 1.2, 1.0, 1.2), 0.5);
      return smax(f + 0.08 * Math.sin(x * 3.1) * Math.sin(y * 2.9) * Math.sin(z * 3.3), -0.1 - y, 0.05);
    },
    [-2.8, -0.3, -2.8],
    [2.8, 5.4, 2.8],
    0.42,
    (x, y, z, out) => {
      if (y < 2.2 && Math.hypot(x, z) < 0.4) out.set('#6b5442');
      else out.copy(leafD).lerp(leaf, sm(2.4, 4.4, y));
      mottled(out, x, y, z, 0.1);
    },
  );
  const n = 40;
  const inst = new THREE.InstancedMesh(geoOf(tree), vclay(0.85, 0.15), n);
  inst.name = 'farTrees';
  const c = new THREE.Color();
  let k = 0;
  for (let i = 0; i < 400 && k < n; i++) {
    const a = R() * TAU;
    const r = 26 + 120 * Math.pow(R(), 0.8);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 6;
    if (Math.hypot(x - POND.cx, z - POND.cz) < 20) continue;
    const s = 0.9 + R() * 0.9;
    inst.setMatrixAt(k, compose(x, heightAt(x, z) - 0.1, z, 0, R() * TAU, 0, s, s * (0.8 + R() * 0.5), s));
    inst.setColorAt(k, c.set('#ffffff').multiplyScalar(0.85 + 0.25 * R()));
    k++;
  }
  inst.count = k;
  return inst;
}

interface Wisp {
  s: THREE.Sprite;
  x: number;
  y: number;
  z: number;
  v: number;
  ph: number;
}

function buildMist(): { group: THREE.Group; wisps: Wisp[]; mat: THREE.SpriteMaterial } {
  // a round soft puff (the sprite's scale makes it a long low ellipse): it fades to nothing well inside every edge
  // of the texture, so a wisp never shows a hard rectangular rim
  const tex = canvasTex(64, 64, (ctx) => {
    const gr = ctx.createRadialGradient(32, 32, 0, 32, 32, 31);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.15)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 64, 64);
  });
  const m = new THREE.SpriteMaterial({ map: tex, color: '#fff1e2', transparent: true, depthWrite: false, opacity: 0 });
  const g = new THREE.Group();
  g.name = 'mist';
  const R = rng(2024);
  const wisps: Wisp[] = [];
  // low mist over the water, and a few broad banks lying on the fields
  for (let i = 0; i < 11; i++) {
    const far = i >= 7;
    const s = new THREE.Sprite(m);
    const a = R() * TAU;
    const rr = far ? 26 + R() * 20 : R() * 0.7;
    const x = far ? Math.cos(a) * rr : POND.cx + Math.cos(a) * rr * POND.rx;
    const z = far ? Math.sin(a) * rr - 6 : POND.cz + Math.sin(a) * rr * POND.rz;
    const w = far ? 30 + R() * 16 : 6 + R() * 4;
    s.scale.set(w, w * (far ? 0.14 : 0.24), 1);
    s.renderOrder = 2;
    g.add(s);
    wisps.push({ s, x, y: far ? 1.2 : 0.35 + R() * 0.25, z, v: 0.04 + R() * 0.05, ph: R() * TAU });
  }
  return { group: g, wisps, mat: m };
}

// ============================================================================================ the rooster

const ROOSTER_REST: Record<string, P3> = {
  hip: [0, 0.12, 0],
  body: [0, 0.2, -0.02],
  neck: [0, 0.26, 0.07],
  head: [0, 0.35, 0.095],
  jaw: [0, 0.358, 0.135],
  wingL: [0.08, 0.25, 0.04],
  wingR: [-0.08, 0.25, 0.04],
  tail: [0, 0.24, -0.1],
};
const ROOSTER_PARENT: Record<string, string | null> = { hip: null, body: 'hip', neck: 'body', head: 'neck', jaw: 'head', wingL: 'body', wingR: 'body', tail: 'body' };
const ROOSTER_BONES: SkinBone[] = [
  { name: 'hip', a: [0, 0, 0], b: [0, 0.13, 0], r: 0.05 },
  { name: 'body', a: [0, 0.18, -0.1], b: [0, 0.22, 0.06], r: 0.1 },
  { name: 'neck', a: [0, 0.26, 0.07], b: [0, 0.33, 0.09], r: 0.04 },
  { name: 'head', a: [0, 0.36, 0.09], b: [0, 0.37, 0.15], r: 0.04 },
  { name: 'jaw', a: [0, 0.353, 0.135], b: [0, 0.351, 0.168], r: 0.012 },
  { name: 'wingL', a: [0.085, 0.24, 0.05], b: [0.09, 0.2, -0.12], r: 0.04 },
  { name: 'wingR', a: [-0.085, 0.24, 0.05], b: [-0.09, 0.2, -0.12], r: 0.04 },
  { name: 'tail', a: [0, 0.24, -0.11], b: [0, 0.4, -0.3], r: 0.08 },
];
/** The crow, on the score's rooster SFX (scene 2b). */
export const ROOSTER_CROW = Object.freeze({ t: SFX.rooster[0].t, d: SFX.rooster[0].d });

/** The lower beak's vertices: nearer the lower beak than the upper, at the front of the face. */
const isJaw = (x: number, y: number, z: number) =>
  z > 0.14 && cap(x, y, z, [0, 0.351, 0.14], [0, 0.349, 0.17], 0.008, 0.002) < Math.min(0.004, cap(x, y, z, [0, 0.368, 0.14], [0, 0.357, 0.18], 0.013, 0.003));

/** Sickle feathers: cubic Béziers fanned across the tail. */
const FEATHERS: P3[][] = [-2, -1, 0, 1, 2].map((i) => [
  [i * 0.012, 0.24, -0.1],
  [i * 0.02, 0.43 - Math.abs(i) * 0.02, -0.15],
  [i * 0.03, 0.47 - Math.abs(i) * 0.03, -0.27],
  [i * 0.034, 0.32 - Math.abs(i) * 0.015, -0.33 + Math.abs(i) * 0.02],
]);
const FEATHER_SEGS: [P3, P3, number, number][] = FEATHERS.flatMap((f) => {
  const out: [P3, P3, number, number][] = [];
  for (let k = 0; k < 6; k++) {
    const a = bez(f, k / 6);
    const b = bez(f, (k + 1) / 6);
    out.push([[a.x, a.y, a.z], [b.x, b.y, b.z], 0.019 - k * 0.0016, 0.019 - (k + 1) * 0.0016]);
  }
  return out;
});

/** Each part's distance at a point (the field is their smooth union; paint picks the nearest). */
function roosterParts(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let tail = Infinity;
  for (const [a, b, ra, rb] of FEATHER_SEGS) tail = Math.min(tail, cap(x, y, z, a, b, ra, rb));
  return {
    body: smin(ell(x, y, z, 0, 0.21, -0.02, 0.095, 0.085, 0.135), ell(x, y, z, 0, 0.225, 0.06, 0.08, 0.085, 0.075), 0.04),
    neck: cap(x, y, z, [0, 0.25, 0.065], [0, 0.34, 0.09], 0.05, 0.034),
    head: ell(x, y, z, 0, 0.372, 0.1, 0.043, 0.046, 0.05),
    comb: Math.min(
      ell(x, y, z, 0, 0.42, 0.13, 0.01, 0.026, 0.018),
      ell(x, y, z, 0, 0.43, 0.1, 0.011, 0.032, 0.02),
      ell(x, y, z, 0, 0.42, 0.07, 0.01, 0.026, 0.018),
    ),
    wattle: ell(ax, y, z, 0.01, 0.33, 0.135, 0.013, 0.026, 0.013),
    beak: Math.min(cap(x, y, z, [0, 0.368, 0.14], [0, 0.357, 0.18], 0.013, 0.003), cap(x, y, z, [0, 0.351, 0.14], [0, 0.349, 0.17], 0.008, 0.002)),
    wing: ell(ax, y, z, 0.083, 0.22, -0.03, 0.028, 0.06, 0.11),
    tail,
    leg: Math.min(
      cap(ax, y, z, [0.035, 0.0, 0.005], [0.035, 0.14, -0.01], 0.011, 0.013),
      cap(ax, y, z, [0.035, 0.005, 0.005], [0.04, 0.005, 0.06], 0.006, 0.005),
      cap(ax, y, z, [0.035, 0.005, 0.005], [0.07, 0.005, 0.04], 0.006, 0.005),
      cap(ax, y, z, [0.035, 0.005, 0.005], [0.03, 0.005, -0.035], 0.006, 0.005),
    ),
  };
}

function buildRooster(): { group: THREE.Group; pose(t: number): void } {
  const col: Record<string, THREE.Color> = {
    body: C(PAL.rooster),
    neck: C(PAL.roosterHackle),
    head: C(PAL.roosterHackle),
    comb: C(PAL.comb),
    wattle: C(PAL.comb),
    beak: C(PAL.roosterBeak),
    wing: C(PAL.roosterWing),
    tail: C(PAL.roosterTail),
    leg: C(PAL.roosterBeak),
  };
  const s = sculpt(
    (x, y, z) => {
      const p = roosterParts(x, y, z);
      let f = smin(p.body, p.neck, 0.03);
      f = smin(f, p.head, 0.025);
      f = smin(f, p.wing, 0.015);
      f = smin(f, p.tail, 0.02);
      f = smin(f, p.leg, 0.012);
      f = Math.min(f, p.comb, p.wattle, p.beak);
      return smax(f, -0.002 - y, 0.004);
    },
    [-0.16, -0.03, -0.4],
    [0.16, 0.5, 0.22],
    0.013,
    (x, y, z, out) => {
      const p = roosterParts(x, y, z) as Record<string, number>;
      let best = 'body';
      for (const k of Object.keys(p)) if (p[k] < p[best]) best = k;
      out.copy(col[best]);
      if (best === 'body' && y > 0.24 && z > 0.02) out.lerp(col.neck, 0.6); // hackles fall over the shoulders
      if (best === 'tail') out.lerp(C('#3d6b4e'), 0.35 * (0.5 + 0.5 * Math.sin(z * 60)));
      // a round dark eye with an orange ring and a catch-light
      const ex = Math.abs(x) - 0.036;
      const de = Math.hypot(ex, y - 0.378, z - 0.112);
      if (best === 'head' && de < 0.015) {
        out.set(de < 0.0095 ? PAL.pupil : '#e8892a');
        if (Math.hypot(ex, y - 0.382, z - 0.116) < 0.0035) out.set(PAL.eyeWhite);
      }
      mottled(out, x * 8, y * 8, z * 8, 0.05);
    },
  );
  const sk = { ...s, ...skinWeights(s.pos, ROOSTER_BONES, (b, x, y, z) => {
    if (b.name === 'jaw') return isJaw(x, y, z);
    if (isJaw(x, y, z)) return false;
    if (b.name === 'wingL') return x > 0.05;
    if (b.name === 'wingR') return x < -0.05;
    if (b.name === 'tail') return z < -0.08;
    if (b.name === 'hip') return y < 0.14;
    return true;
  }) };
  const group = new THREE.Group();
  group.name = 'rooster';
  const rig = new THREE.Group();
  group.add(rig);
  const J = buildJoints(rig, ROOSTER_REST, ROOSTER_PARENT, true);
  skinnedOf(sk, vclay(0.55, 0.35), ROOSTER_BONES, J, rig, 'roosterBody');
  const R0 = PLACES.roosterRoof;
  group.position.copy(R0);
  group.rotation.y = Math.atan2(-R0.x, -R0.z) - 0.5; // three-quarters to the pond and the sunrise
  group.scale.setScalar(1.5);

  function pose(t: number) {
    const { t: T0, d: D } = ROOSTER_CROW;
    const k = sm(T0 - 0.35, T0 + 0.05, t) * (1 - sm(T0 + D - 0.3, T0 + D + 0.4, t));
    const flap = sm(T0 - 0.35, T0 - 0.1, t) * (1 - sm(T0, T0 + 0.35, t));
    const idle = 1 - k;
    const peck = Math.pow(Math.max(0, Math.sin(t * 1.7)), 6);
    J.body.rotation.set(-0.28 * k, 0, 0);
    J.body.scale.setScalar(1 + 0.07 * k);
    J.neck.rotation.set(-0.55 * k + 0.12 * idle * peck, 0, 0);
    J.head.rotation.set(-0.35 * k + 0.3 * idle * peck, 0.5 * idle * noise1(t * 0.45, 3), 0);
    J.jaw.rotation.set(0.6 * k * (0.75 + 0.25 * Math.sin((t - T0) * 18)), 0, 0);
    const wing = 0.35 * k + 0.25 * flap * Math.sin(t * 22);
    J.wingL.rotation.set(0, 0, wing);
    J.wingR.rotation.set(0, 0, -wing);
    J.tail.rotation.set(-0.12 * k, 0, 0);
  }
  pose(0);
  return { group, pose };
}

// ============================================================================================ the world

export interface World {
  group: THREE.Group;
  skyU: SkyUniforms;
  water: { u: { time: { value: number } } };
  /** Set what moves for film time t. `light` is the time whose daylight (sky, mist) to show; default t. */
  update(t: number, light?: number): void;
}

/** Build the whole set once. Static parts are merged or instanced; update(t) sets what moves from t. */
export function buildWorld(): World {
  const group = new THREE.Group();
  group.name = 'world';
  const time = { value: 0 };
  const d0 = dayAt(0);
  const skyU: SkyUniforms = {
    zen: { value: d0.zen.clone() },
    hor: { value: d0.hor.clone() },
    glow: { value: DAWN.glow.clone() },
    sunDir: { value: d0.sunDir.clone() },
    mist: { value: d0.mist },
  };
  group.add(buildSky(skyU));
  group.add(buildGround());
  group.add(buildWater(time));
  const pads = placePads();
  const lilies = buildLilies(pads);
  group.add(lilies.group);
  group.add(...buildReeds(time));
  group.add(buildKeekar());
  group.add(buildVillage());
  group.add(buildMustard(time));
  group.add(buildGrass());
  group.add(...buildStones());
  group.add(buildFarTrees());
  const mist = buildMist();
  group.add(mist.group);
  const rooster = buildRooster();
  group.add(rooster.group);

  function update(t: number, light = t) {
    time.value = t;
    const d = dayAt(light);
    skyU.zen.value.copy(d.zen);
    skyU.hor.value.copy(d.hor);
    skyU.glow.value.copy(DAWN.glow).lerp(DAY.glow, sm(0, 0.75, morning(light)));
    skyU.sunDir.value.copy(d.sunDir);
    skyU.mist.value = d.mist;

    // the pads ride the ripples (the fly's and the frog's stay put, so what sits on them doesn't sink)
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      const y = WATER_Y + 0.006 + p.bob * 0.006 * Math.sin(t * 0.9 + p.ph);
      const r = p.rot + p.bob * 0.06 * Math.sin(t * 0.23 + p.ph);
      lilies.pads.setMatrixAt(i, compose(p.x, y, p.z, 0, r, 0, p.s));
    }
    lilies.pads.instanceMatrix.needsUpdate = true;
    lilies.poseLotus((x, z) => lotusDroop(light, x, z));
    rooster.pose(t);

    // mist drifts slowly and thins out as the sun climbs
    mist.group.visible = d.mist > 0.01;
    mist.mat.opacity = d.mist * 0.55;
    for (const w of mist.wisps) w.s.position.set(w.x + w.v * t, w.y + 0.05 * Math.sin(t * 0.3 + w.ph), w.z);
  }
  update(0);
  return { group, skyU, water: { u: { time } }, update };
}

