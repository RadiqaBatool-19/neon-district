// FX: the film's procedural effects (spec §6 look, §8 beats): the stink cloud and its scene-4 shockwave, the
// fly's faint stars, snore bubbles, splashes, the ACHOO geyser, toothpaste foam, the bubbles that fill the
// screen, the spit fountain, the rainbow, the TING glint, the paste bounce, the tool sparkles and the rewind.
//
// Look: clay-toy and soft. Puffs and foam are little matte clay blobs that grow and shrink away (a clay set
// does not fade, it squashes out), bubbles and droplets are glossy, the stars are puffy five-point clay
// stars and the rainbow is a soft clay arc. Only mist and glints are camera-facing points.
//
// Purity: every effect is a closed-form function of its own clock. Each particle has fixed seeded randoms
// and its state is computed from (t − spawn); update(t) clears and rewrites every instance, point and
// opacity, so any frame can be drawn in any order (seeking, the rewind, the export).
//
// Cost: ten draw calls in all (one instanced mesh per material, two point clouds, the geyser column, the
// rainbow and the rewind overlay), no textures, no shadows.
import * as THREE from 'three';
import { clamp, lerp, rng, sm, TAU } from '../chaiwala/util';
import { clay } from './look';
import { BAR, BEAT, SCENES, SFX, env, type Ev } from './score';
import { PLACES, POND, WATER_Y } from './world';
import type { Vec3 } from './characters/character';

// ============================================================================================ cues

/** One play of an effect: start t, length d (film seconds) and a size/strength v. */
export interface FxCue {
  readonly t: number;
  readonly d: number;
  readonly v: number;
}

const cue = (t: number, d: number, v = 1): FxCue => Object.freeze({ t, d, v });
const fz = (a: FxCue[]): readonly FxCue[] => Object.freeze(a);
/** Scene number (1-based) at film time t. */
const sceneOf = (t: number) => SCENES.findIndex((s) => t >= s.t0 && t < s.t1) + 1;

const ACHOO_T = SFX.achoo[0].t;
/** The splash that follows the ACHOO is the geyser, not an ordinary splash. */
const isGeyser = (e: Ev) => e.t > ACHOO_T && e.t - ACHOO_T < 1;
/** Events a beat or less apart, grouped into runs. */
function runsOf(ev: Ev[]): Ev[][] {
  const out: Ev[][] = [];
  for (const e of ev) {
    const r = out[out.length - 1];
    if (r && e.t - r[r.length - 1].t <= BEAT + 1e-6) r.push(e);
    else out.push([e]);
  }
  return out;
}
const POP_RUNS = runsOf(SFX.pop);
/** The scene-8 pops are the foam blast onto Munni; the others are the screen-filling bubbles. */
const BLAST_RUN = POP_RUNS.find((r) => sceneOf(r[0].t) === 8)!;
/** "Squawk! Tooth trouble?": Mithu then shows the datun (a bar later) and the tiny brush (two bars later). */
const S5_SQUAWKS = SFX.squawk.filter((e) => sceneOf(e.t) === 5);
const TOOL_SHOW = S5_SQUAWKS[S5_SQUAWKS.length - 1].t;
const FOAM_T0 = SFX.scrub[0].t; // foam starts with the first scrub (bar 36)
const SPIT = SFX.spit[0];

const CUES = {
  /**
   * One cue per stink SFX (both takes of the yawn). Scene 4a replays scene 1's cloud and faint stars through
   * REPLAYS (acting/act1.ts), so the scene-4 stinkCloud and faintStars cues are never drawn: they end before the
   * replay window does (B(19)). They stay only to keep one cue per SFX.
   */
  stinkCloud: fz(SFX.stink.map((e) => cue(e.t, 4.6))),
  shockwave: fz(SFX.stink.filter((e) => sceneOf(e.t) === 4).map((e) => cue(e.t, 2.6))),
  faintStars: fz(SFX.faint.map((e) => cue(e.t, 3.2))),
  snoreBubbles: fz(SFX.snore.map((e) => cue(e.t, 1.2))),
  /** The two lota splashes (scene 3a) and the backflop (6b). */
  splash: fz(SFX.splash.filter((e) => !isGeyser(e)).map((e) => cue(e.t, 0.9 + 0.6 * e.d, e.v))),
  geyser: fz(SFX.splash.filter(isGeyser).map((e) => cue(e.t, 1.9, e.v))),
  /** [0] the foam at Bholu's mouth, scenes 7–9; [1] the laughing foam blast (8c). */
  foam: fz([cue(FOAM_T0, SCENES[8].t1 - FOAM_T0), cue(BLAST_RUN[0].t, 2.2)]),
  /** Each run of pops, from its first pop to the end of its last pop's beat: the last bubble pops on the last pop. */
  bubbleFill: fz(POP_RUNS.filter((r) => sceneOf(r[0].t) !== 8).map((r) => cue(r[0].t, r[r.length - 1].t + BEAT - r[0].t))),
  fountain: fz([cue(SPIT.t, 1.7)]),
  /** The sun catches the spray a moment after the spit; the arc stays until the fly returns. */
  rainbow: fz([cue(SPIT.t + 0.25, SCENES[11].t0 + 1.5 - SPIT.t - 0.25)]),
  ting: fz(SFX.ting.map((e) => cue(e.t, 1.4))),
  /** fx 'pasteBounce' is the SFX 'plip'. */
  pasteBounce: fz(SFX.plip.map((e) => cue(e.t, 0.55))),
  toolSparkles: fz([cue(TOOL_SHOW + BAR, 1.1), cue(TOOL_SHOW + 2 * BAR, 1.1)]),
  rewindFx: fz(SFX.rewind.map((e) => cue(e.t, e.d))),
};
export type FxName = keyof typeof CUES;
/** When each effect plays, derived from the SFX cue times. */
export const FX_CUES: Readonly<Record<FxName, readonly FxCue[]>> = Object.freeze(CUES);
const NAMES = Object.keys(CUES) as FxName[];

/** [attack, release] seconds of each effect's intensity envelope. */
const ENV: Record<Exclude<FxName, 'foam' | 'bubbleFill'>, [number, number]> = {
  stinkCloud: [0.6, 1.4],
  shockwave: [0.1, 1.2],
  faintStars: [0.2, 0.5],
  snoreBubbles: [0.3, 0.15],
  splash: [0.03, 0.6],
  geyser: [0.05, 0.6],
  fountain: [0.05, 0.5],
  rainbow: [0.7, 1.5],
  ting: [0.04, 0.6],
  pasteBounce: [0.02, 0.3],
  toolSparkles: [0.05, 0.5],
  rewindFx: [0.1, 0.1],
};

/** The cue playing at te (the latest one started), or null. */
function activeCue(cues: readonly FxCue[], te: number): FxCue | null {
  for (let i = cues.length - 1; i >= 0; i--) {
    const c = cues[i];
    if (c.t <= te) return te < c.t + c.d ? c : null;
  }
  return null;
}
const envelope = (age: number, d: number, a: number, r: number) => clamp(sm(0, a, age) * (1 - sm(d - r, d, age)));

function foamLevel(te: number): number {
  const [span, blast] = FX_CUES.foam;
  let l = 0;
  if (te >= span.t && te < span.t + span.d) {
    const scrub = clamp(env(SFX.scrub, te, 0.4));
    l = sm(0, BAR, te - span.t) * (1 - sm(span.d - 0.6, span.d, te - span.t)) * (0.8 + 0.2 * scrub);
  }
  if (te >= blast.t && te < blast.t + blast.d) l = Math.max(l, envelope(te - blast.t, blast.d, 0.05, 0.8));
  return clamp(l);
}

/** Intensity 0..1 of one effect at its own time te. */
function level(n: FxName, te: number): number {
  if (n === 'foam') return foamLevel(te);
  const c = activeCue(FX_CUES[n], te);
  if (!c) return 0;
  const age = te - c.t;
  if (n === 'bubbleFill') return envelope(age, c.d, c.d - BEAT, 0.6 * BEAT);
  const [a, r] = ENV[n];
  return envelope(age, c.d, a, r);
}

/** Pure per-effect intensity 0..1 at film time t. */
export function fxState(t: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const n of NAMES) out[n] = level(n, t);
  return out;
}

/** Where the spit fountain lands: the muddy bank, never the pond (a fresh copy of PLACES.spitSpot). */
const FOUNTAIN_T: Readonly<Vec3> = Object.freeze([PLACES.spitSpot.x, PLACES.spitSpot.y, PLACES.spitSpot.z] as Vec3);
export function fountainTarget(): Vec3 {
  return [FOUNTAIN_T[0], FOUNTAIN_T[1], FOUNTAIN_T[2]];
}
/** The default clock: every effect at film time. */
const SAME_TIME = (_n: FxName, t: number) => t;

// ============================================================================================ the interface

export interface FxAnchors {
  bholuMouth: Vec3;
  bholuNose: Vec3;
  flyPos: Vec3;
  /** The head of Bholu's toothbrush (the paste bounce). */
  brushHead: Vec3;
  /** Munni's face/chest: the 8c foam blast lands on her. */
  munniPos: Vec3;
  /** Scene 5: the tip of the tool Mithu is showing (the datun, then his tiny brush). */
  toolTip: Vec3;
  spitFrom: Vec3;
}

export interface FX {
  group: THREE.Group;
  /** Draw every effect at film time t. timeOf gives each effect its own clock (scene-4 replays, the rewind). */
  update(t: number, a: FxAnchors, timeOf?: (n: FxName, t: number) => number): void;
}

// ============================================================================================ pools

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/** Per-slot seeded randoms: k numbers in [0,1) for each of n slots. */
function table(seed: number, n: number, k: number): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(n * k);
  for (let i = 0; i < out.length; i++) out[i] = r();
  return out;
}

class Slots {
  n = 0;
  take(k: number) {
    const b = this.n;
    this.n += k;
    return b;
  }
}

/** One instanced mesh; every update clears it and writes the live instances. */
class IPool {
  mesh: THREE.InstancedMesh;
  private arr: Float32Array;
  private used = false;
  constructor(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, cap: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, cap));
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.arr = this.mesh.instanceMatrix.array as Float32Array;
    this.reset();
    this.commit();
  }
  color(i0: number, n: number, pick: (i: number) => THREE.ColorRepresentation) {
    for (let i = 0; i < n; i++) this.mesh.setColorAt(i0 + i, _c.set(pick(i)));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  reset() {
    this.arr.fill(0);
    this.used = false;
  }
  set(i: number, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
    if (!(sx > 1e-5 && sy > 1e-5 && sz > 1e-5)) return;
    _p.set(x, y, z);
    _q.setFromEuler(_e.set(rx, ry, rz));
    _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s).toArray(this.arr, i * 16);
    this.used = true;
  }
  commit() {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = this.used;
  }
}

const POINT_VS = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute float aRot;
attribute vec3 aColor;
uniform float uViewH;
varying vec3 vC;
varying float vA;
varying float vR;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * projectionMatrix[1][1] * uViewH * 0.5 / max(0.05, -mv.z);
  vC = aColor;
  vA = aAlpha;
  vR = aRot;
}`;
const POINT_FS = /* glsl */ `
varying vec3 vC;
varying float vA;
varying float vR;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
#ifdef STAR
  float c = cos(vR), s = sin(vR);
  p = mat2(c, -s, s, c) * p;
  float ray = max(0.0, 1.0 - abs(p.x) * 9.0 - abs(p.y) * 1.05) + max(0.0, 1.0 - abs(p.y) * 9.0 - abs(p.x) * 1.05);
  float a = clamp(ray + smoothstep(0.32, 0.0, r) + 0.35 * smoothstep(0.7, 0.0, r), 0.0, 1.0) * vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vC * a, 1.0); // additive: ONE·rgb, alpha 1 so SRC_ALPHA blending does not dim it twice
#else
  float a = smoothstep(1.0, 0.0, r);
  a = a * a * vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vC, a);
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Camera-facing soft points (mist) or star glints; attributes rewritten every update. */
class PPool {
  points: THREE.Points;
  private pos: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private rot: Float32Array;
  private col: Float32Array;
  private used = false;
  constructor(name: string, cap: number, star: boolean) {
    const n = Math.max(1, cap);
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.rot = new Float32Array(n);
    this.col = new Float32Array(n * 3).fill(1);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    const m = new THREE.ShaderMaterial({
      name,
      vertexShader: POINT_VS,
      fragmentShader: POINT_FS,
      uniforms: { uViewH: { value: 1080 } },
      defines: star ? { STAR: '' } : {},
      transparent: true,
      depthWrite: false,
      blending: star ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.name = name;
    this.points.frustumCulled = false;
    this.points.renderOrder = star ? 3 : 2;
    const vh = new THREE.Vector2();
    // the point size in pixels follows the drawing buffer, read at draw time (no per-frame state)
    this.points.onBeforeRender = (renderer) => {
      m.uniforms.uViewH.value = renderer.getDrawingBufferSize(vh).y;
    };
    this.reset();
    this.commit();
  }
  color(i0: number, n: number, pick: (i: number) => THREE.ColorRepresentation) {
    for (let i = 0; i < n; i++) _c.set(pick(i)).toArray(this.col, (i0 + i) * 3);
    this.points.geometry.attributes.aColor.needsUpdate = true;
  }
  reset() {
    this.pos.fill(0);
    this.size.fill(0);
    this.alpha.fill(0);
    this.rot.fill(0);
    this.used = false;
  }
  set(i: number, x: number, y: number, z: number, size: number, alpha: number, rot = 0) {
    if (!(size > 1e-4 && alpha > 1e-3)) return;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.size[i] = size;
    this.alpha[i] = Math.min(1, alpha);
    this.rot[i] = rot;
    this.used = true;
  }
  commit() {
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = a.aRot.needsUpdate = true;
    this.points.visible = this.used;
  }
}

// ============================================================================================ geometry

/** A puffy five-point clay star, about 2 units across. */
function starGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.48 : 1;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) s.moveTo(r * Math.cos(a), r * Math.sin(a));
    else s.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.22, bevelSize: 0.2, bevelSegments: 3, curveSegments: 1 });
  g.center();
  return g;
}

const RAINBOW = Object.freeze({ cx: POND.cx, cz: POND.cz - 2.2, r: 6.2, w: 1.05, depth: 0.22, seg: 96, ring: 36 });
const RAINBOW_COLS = ['#f2453f', '#ff8f1f', '#ffd21f', '#4cc24a', '#2f8ee8', '#8a5ce0']; // outer → inner, soft clay pastels

/**
 * The rainbow: one puffy ribbon along a half circle (in the XY plane, facing +Z), its soft stripes in vertex
 * colours. Segments run along the arc, so drawRange sweeps it in from the left.
 */
function rainbowGeometry(): THREE.BufferGeometry {
  const { r: R, w: W, depth: D, seg: S, ring: M } = RAINBOW;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const cols = RAINBOW_COLS.map((h) => new THREE.Color(h));
  for (let j = 0; j <= S; j++) {
    const th = Math.PI * (1 - j / S);
    const taper = Math.min(1, sm(0, 3, j) + 0.25, sm(0, 3, S - j) + 0.25);
    const cx = Math.cos(th);
    const cy = Math.sin(th);
    for (let i = 0; i < M; i++) {
      const ph = (i / M) * TAU;
      const u = Math.cos(ph); // across the band: +1 outer edge, −1 inner edge
      const rr = R + (W / 2) * u * taper;
      const z = (D / 2) * Math.sin(ph) * taper;
      pos.push(cx * rr, cy * rr, z);
      const nr = Math.cos(ph) / (W / 2);
      const nz = Math.sin(ph) / (D / 2);
      const l = Math.hypot(nr, nz);
      nor.push((cx * nr) / l, (cy * nr) / l, nz / l);
      const f = clamp((1 - u) / 2) * (cols.length - 1); // 0 outer red … 5 inner violet
      const k = Math.min(cols.length - 2, Math.floor(f));
      const c = cols[k].clone().lerp(cols[k + 1], sm(0.25, 0.75, f - k));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < S; j++)
    for (let i = 0; i < M; i++) {
      const a = j * M + i;
      const b = j * M + ((i + 1) % M);
      const c = a + M;
      const d = b + M;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** A rising water column, 1 unit tall and 1 wide at the base, bulging at the top. */
function columnGeometry(): THREE.BufferGeometry {
  const prof: THREE.Vector2[] = [];
  const pts: [number, number][] = [[0.001, 0], [0.5, 0], [0.42, 0.15], [0.3, 0.45], [0.28, 0.7], [0.38, 0.86], [0.36, 0.96], [0.2, 1.02], [0.001, 1.04]];
  for (const [x, y] of pts) prof.push(new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(prof, 20);
}

const REWIND_VS = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const REWIND_FS = /* glsl */ `
uniform float uI;
uniform float uT;
varying vec2 vUv;
void main() {
  float scan = 0.5 + 0.5 * sin(vUv.y * 900.0);
  float band = smoothstep(0.08, 0.0, abs(fract(vUv.y - uT * 1.7) - 0.5) - 0.02);
  vec2 q = vUv - 0.5;
  float vig = smoothstep(0.25, 0.75, length(q * vec2(1.2, 1.0)));
  vec3 c = mix(vec3(0.55, 0.65, 1.0), vec3(1.0, 0.95, 0.85), band);
  float a = uI * (0.13 * scan + 0.22 * band + 0.3 * vig);
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;

// ============================================================================================ build

const STINK_COLS = ['#8ab52c', '#b5c534', '#6f9a2c', '#a3bf3e'];
const FOAM_COLS = ['#ffffff', '#f3f9fc', '#e6f5f2'];
const WATER_RING = '#e2f4f3';

export function buildFX(): FX {
  const group = new THREE.Group();
  group.name = 'fx';

  // ---- slot layout
  const L = { blobs: new Slots(), bubbles: new Slots(), drops: new Slots(), rings: new Slots(), stars: new Slots(), haze: new Slots(), glints: new Slots() };
  const N = { stink: 36, stinkHaze: 14, shock: 48, shockHaze: 24, stars: 5, snoreSmall: 3, splash: 40, splashRings: 3, splashHaze: 8, geyser: 60, geyserRings: 3, geyserHaze: 10, foam: 24, foamBub: 10, blast: 30, blastBub: 24, fill: 70, fountain: 50, splat: 12, fountainGl: 12, rainbowGl: 10, tingGl: 9, pasteGl: 4, toolStars: 3, toolGl: 5 };
  const S = {
    stink: L.blobs.take(N.stink),
    shock: L.blobs.take(N.shock),
    foam: L.blobs.take(N.foam),
    blast: L.blobs.take(N.blast),
    snore: L.bubbles.take(1 + N.snoreSmall),
    foamBub: L.bubbles.take(N.foamBub),
    blastBub: L.bubbles.take(N.blastBub),
    fill: L.bubbles.take(N.fill),
    splash: L.drops.take(N.splash),
    geyser: L.drops.take(N.geyser),
    fountain: L.drops.take(N.fountain),
    splat: L.drops.take(N.splat),
    shockRing: L.rings.take(1),
    splashRings: L.rings.take(N.splashRings),
    geyserRings: L.rings.take(N.geyserRings),
    fountainRings: L.rings.take(2),
    pasteRing: L.rings.take(1),
    faint: L.stars.take(N.stars),
    tingStar: L.stars.take(1),
    toolStars: L.stars.take(N.toolStars),
    stinkHaze: L.haze.take(N.stinkHaze),
    shockHaze: L.haze.take(N.shockHaze),
    splashHaze: L.haze.take(N.splashHaze),
    geyserHaze: L.haze.take(N.geyserHaze),
    snoreGl: L.glints.take(4),
    fillGl: L.glints.take(N.fill),
    fountainGl: L.glints.take(N.fountainGl),
    rainbowGl: L.glints.take(N.rainbowGl),
    tingGl: L.glints.take(N.tingGl),
    pasteGl: L.glints.take(N.pasteGl),
    toolGl: L.glints.take(N.toolGl),
  };

  // ---- materials and pools
  const blobMat = clay('#ffffff', 0.82);
  const bubbleMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.04,
    metalness: 0,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    iridescence: 1,
    iridescenceIOR: 1.3,
    iridescenceThicknessRange: [150, 450],
  });
  const waterMat = (opacity: number) =>
    new THREE.MeshPhysicalMaterial({ color: '#bfe5ee', roughness: 0.12, metalness: 0, transparent: true, opacity, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.08 });
  const ringMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45, transparent: true, opacity: 0.55, depthWrite: false });
  const starMat = clay('#ffffff', 0.45);
  starMat.emissive.set('#4a3a08');

  const blobs = new IPool('fx.blobs', new THREE.SphereGeometry(1, 14, 10), blobMat, L.blobs.n);
  const bubbles = new IPool('fx.bubbles', new THREE.SphereGeometry(1, 18, 12), bubbleMat, L.bubbles.n);
  const drops = new IPool('fx.drops', new THREE.SphereGeometry(1, 10, 8), waterMat(0.82), L.drops.n);
  const rings = new IPool('fx.rings', new THREE.TorusGeometry(1, 0.08, 8, 48).rotateX(Math.PI / 2), ringMat, L.rings.n);
  const stars = new IPool('fx.stars', starGeometry(), starMat, L.stars.n);
  const haze = new PPool('fx.haze', L.haze.n, false);
  const glints = new PPool('fx.glints', L.glints.n, true);
  const RING_TUBE = 0.08;

  blobs.color(S.stink, N.stink, (i) => STINK_COLS[i % STINK_COLS.length]);
  blobs.color(S.shock, N.shock, (i) => STINK_COLS[(i * 3) % STINK_COLS.length]);
  blobs.color(S.foam, N.foam + N.blast, (i) => FOAM_COLS[i % FOAM_COLS.length]);
  rings.color(0, L.rings.n, () => WATER_RING);
  rings.color(S.shockRing, 1, () => '#b4cc4c');
  rings.color(S.pasteRing, 1, () => '#ffffff');
  stars.color(S.faint, N.stars, (i) => (i % 2 ? '#ffe680' : '#ffcc33'));
  stars.color(S.tingStar, 1, () => '#fff6c8');
  stars.color(S.toolStars, N.toolStars, () => '#ffd84a');
  haze.color(S.stinkHaze, N.stinkHaze, (i) => (i % 2 ? '#b9cf5e' : '#a4c04a'));
  haze.color(S.shockHaze, N.shockHaze, (i) => (i % 2 ? '#bdd35f' : '#9fbb48'));
  haze.color(S.splashHaze, N.splashHaze + N.geyserHaze, () => '#f2fbff');
  glints.color(0, L.glints.n, () => '#fffdf2');
  glints.color(S.toolGl, N.toolGl, () => '#fff2b8');
  glints.color(S.rainbowGl, N.rainbowGl, () => '#fff8e6');

  const column = new THREE.Mesh(columnGeometry(), waterMat(0.7));
  column.name = 'fx.geyserColumn';
  column.frustumCulled = false;
  const rainbowMat = clay('#ffffff', 0.6);
  rainbowMat.vertexColors = true;
  rainbowMat.transparent = true;
  rainbowMat.side = THREE.DoubleSide;
  rainbowMat.sheen = 0; // keep the stripes saturated
  const rainbow = new THREE.Mesh(rainbowGeometry(), rainbowMat);
  rainbow.name = 'fx.rainbow';
  rainbow.position.set(RAINBOW.cx, WATER_Y - 0.3, RAINBOW.cz);
  rainbow.frustumCulled = false;
  rainbow.updateMatrix();
  const RB_IDX_PER_SEG = RAINBOW.ring * 6;
  const rewindMat = new THREE.ShaderMaterial({
    name: 'fx.rewind',
    vertexShader: REWIND_VS,
    fragmentShader: REWIND_FS,
    uniforms: { uI: { value: 0 }, uT: { value: 0 } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const rewind = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), rewindMat);
  rewind.name = 'fx.rewind';
  rewind.frustumCulled = false;
  rewind.renderOrder = 999;

  group.add(blobs.mesh, bubbles.mesh, drops.mesh, rings.mesh, stars.mesh, column, rainbow, haze.points, glints.points, rewind);

  // ---- per-particle randoms
  const R = {
    stink: table(101, N.stink, 8),
    shock: table(102, N.shock, 4),
    splash: table(103, N.splash, 6),
    geyser: table(104, N.geyser + N.geyserHaze, 5),
    foam: table(105, N.foam + N.foamBub, 6),
    blast: table(106, N.blast + N.blastBub, 6),
    fill: table(107, N.fill, 7),
    fountain: table(108, N.fountain + N.splat + N.fountainGl, 5),
    rainbow: table(109, N.rainbowGl, 3),
    small: table(110, 32, 4),
  };

  // ---- the effects (te = that effect's own time) ---------------------------------------------------

  function drawStink(te: number, a: FxAnchors) {
    const c = activeCue(FX_CUES.stinkCloud, te);
    if (!c) return;
    const age = te - c.t;
    const k = c.v;
    const fade = 1 - sm(c.d - 1.4, c.d, age);
    const L0 = level('stinkCloud', te);
    const [mx, my, mz] = a.bholuMouth;
    const r = R.stink;
    for (let i = 0; i < N.stink; i++) {
      const o = i * 8;
      const aa = age - (i / N.stink) * 1.1; // puffed out over the first second, curling as they go
      if (aa <= 0) continue;
      const out = 1 - Math.exp(-aa * 1.6);
      const rad = k * (0.1 + 0.34 * r[o + 1]) * out;
      const th = r[o + 2] * TAU + aa * (0.7 + 0.6 * r[o + 3]) * (r[o + 4] < 0.5 ? -1 : 1);
      const x = mx + Math.cos(th) * rad;
      const y = my + 0.02 + k * (0.09 * aa + 0.2 * out * r[o + 5]);
      const z = mz + Math.sin(th) * rad * 0.8;
      const sz = k * (0.055 + 0.075 * r[o + 6]) * sm(0, 0.35, aa) * fade * (1 + 0.08 * Math.sin(te * 3 + r[o + 7] * 9));
      blobs.set(S.stink + i, x, y, z, sz * 1.15, sz * 0.92, sz, r[o + 2] * 3, r[o + 3] * 3, 0);
      if (i % 2 === 0 && i / 2 < N.stinkHaze) haze.set(S.stinkHaze + i / 2, x, y + 0.03, z, k * 0.42 * fade, 0.3 * L0);
    }
  }

  function drawShockwave(te: number, a: FxAnchors) {
    const c = activeCue(FX_CUES.shockwave, te);
    if (!c) return;
    const age = te - c.t;
    const Rr = (9.5 * (1 - Math.exp(-1.3 * age))) / (1 - Math.exp(-1.3 * c.d));
    const fade = (1 - sm(0.45 * c.d, c.d, age)) * sm(0, 0.12, age);
    const [ox, , oz] = a.bholuMouth;
    const y = WATER_Y + 0.12;
    rings.set(S.shockRing, ox, y, oz, Rr, (0.3 * fade) / RING_TUBE, Rr);
    const r = R.shock;
    for (let i = 0; i < N.shock; i++) {
      const o = i * 4;
      const ph = (i / N.shock) * TAU + r[o] * 0.12;
      const rr = Rr * (0.93 + 0.12 * r[o + 1]);
      const sz = (0.16 + 0.18 * r[o + 2]) * fade * (0.5 + 0.5 * Math.min(1, Rr / 3));
      blobs.set(S.shock + i, ox + Math.cos(ph) * rr, y + 0.06 + 0.1 * r[o + 3] + 0.06 * Math.sin(ph * 3 + age * 4), oz + Math.sin(ph) * rr, sz * 1.2, sz * 0.85, sz, age * 2 + ph, ph, 0);
    }
    for (let i = 0; i < N.shockHaze; i++) {
      const ph = ((i + 0.5) / N.shockHaze) * TAU;
      haze.set(S.shockHaze + i, ox + Math.cos(ph) * Rr, y + 0.25, oz + Math.sin(ph) * Rr, 1.5 * (0.6 + 0.4 * Math.min(1, Rr / 3)), 0.3 * fade);
    }
  }

  function drawFaintStars(te: number, a: FxAnchors) {
    const c = activeCue(FX_CUES.faintStars, te);
    if (!c) return;
    const age = te - c.t;
    const L0 = level('faintStars', te);
    const [fx, fy, fz] = a.flyPos;
    for (let i = 0; i < N.stars; i++) {
      const ph = (i / N.stars) * TAU + age * 4;
      const sz = 0.032 * L0;
      stars.set(S.faint + i, fx + Math.cos(ph) * 0.11, fy + 0.08 + 0.015 * Math.sin(age * 6 + i * 1.3), fz + Math.sin(ph) * 0.11, sz, sz, sz, 0, -ph + Math.PI / 2, age * 3 + i);
    }
  }

  function drawSnore(te: number, a: FxAnchors) {
    const c = activeCue(FX_CUES.snoreBubbles, te);
    if (!c) return;
    const age = te - c.t;
    const d = c.d;
    const [nx, ny, nz] = a.bholuNose;
    const pop = 0.86 * d;
    let rad = (0.02 + 0.09 * sm(0, 0.8 * d, age)) * (1 + 0.06 * Math.sin(age * 14));
    rad *= 1 + 0.25 * sm(0.8 * d, pop, age);
    const by = ny + rad * 0.85;
    if (age < pop) bubbles.set(S.snore, nx, by, nz, rad * 1.04, rad * 0.97, rad);
    else {
      const k = (age - pop) / (d - pop);
      for (let j = 0; j < 4; j++) {
        const ph = (j / 4) * TAU + 0.4;
        glints.set(S.snoreGl + j, nx + Math.cos(ph) * rad * (1 + k), by + Math.sin(ph) * rad * (1 + k), nz, 0.07, 1 - k, ph);
      }
    }
    for (let j = 0; j < N.snoreSmall; j++) {
      const aa = age - 0.15 * (j + 1);
      if (aa <= 0 || aa > 0.95) continue;
      const rs = (0.014 + 0.006 * j) * sm(0, 0.15, aa) * (1 - sm(0.8, 0.95, aa));
      bubbles.set(S.snore + 1 + j, nx + 0.03 * Math.sin(aa * 7 + j * 2), ny + 0.06 + 0.4 * aa, nz + 0.02 * Math.cos(aa * 5 + j), rs);
    }
  }

  /** Droplet ballistics: up vy, out vh, gravity, from (ox, oy, oz); returns false once it falls back in. */
  function drop(pool: IPool, i: number, ox: number, oy: number, oz: number, ph: number, vh: number, vy: number, aa: number, s: number, floor: number): boolean {
    if (aa <= 0) return false;
    const y = oy + vy * aa - 4.9 * aa * aa;
    if (y < floor) return false;
    const vyy = vy - 9.8 * aa;
    const st = 1 + 0.35 * Math.min(1, Math.abs(vyy) / 4); // stretched along the fall
    pool.set(i, ox + Math.cos(ph) * vh * aa, y, oz + Math.sin(ph) * vh * aa, s / Math.sqrt(st), s * st, s / Math.sqrt(st));
    return true;
  }

  function waterRings(i0: number, n: number, x: number, y: number, z: number, age: number, k: number, d: number) {
    for (let j = 0; j < n; j++) {
      const aa = age - j * 0.15;
      if (aa <= 0) continue;
      const rr = (0.15 + (1.0 + j * 0.45) * k * (1 - Math.exp(-aa * 2.2))) * 1;
      const h = 0.02 * k * (1 - sm(0, d - j * 0.15, aa));
      rings.set(i0 + j, x, y, z, rr, h / RING_TUBE, rr);
    }
  }

  function drawSplash(te: number, a: FxAnchors) {
    const c = activeCue(FX_CUES.splash, te);
    if (!c) return;
    const age = te - c.t;
    const big = c.v >= 1;
    const k = big ? 1.5 : 0.75;
    const [nx, ny, nz] = a.bholuNose;
    const oy = big ? WATER_Y : Math.max(WATER_Y, ny - 0.1); // the backflop hits the water; the lota water hits his head
    const r = R.splash;
    for (let i = 0; i < N.splash; i++) {
      const o = i * 6;
      const v0 = (1.5 + 1.4 * r[o]) * Math.sqrt(k);
      drop(drops, S.splash + i, nx, oy, nz, r[o + 1] * TAU, v0 * (0.25 + 0.35 * r[o + 2]), v0 * (0.7 + 0.5 * r[o + 3]), age - r[o + 4] * 0.08, (0.022 + 0.025 * r[o + 5]) * Math.sqrt(k), WATER_Y);
    }
    waterRings(S.splashRings, N.splashRings, nx, WATER_Y + 0.01, nz, age, k, c.d);
    const L0 = level('splash', te);
    for (let i = 0; i < N.splashHaze; i++) {
      const ph = (i / N.splashHaze) * TAU;
      const rr = 0.25 * k * (0.5 + age);
      haze.set(S.splashHaze + i, nx + Math.cos(ph) * rr, oy + 0.2 * k + 0.25 * age, nz + Math.sin(ph) * rr, 0.45 * k, 0.4 * L0 * (1 - age / c.d));
    }
  }

  function drawGeyser(te: number) {
    const c = activeCue(FX_CUES.geyser, te);
    if (!c) return;
    const age = te - c.t;
    const P = PLACES.pondSwim; // where Bholu hides, nose only, in 6c
    const H = (h: number) => 2.1 * sm(0, 0.22, h) * (1 - sm(0.75, 1.75, h));
    const Hn = H(age);
    const L0 = level('geyser', te);
    if (Hn > 0.02) {
      const w = 0.85 * (0.8 + 0.2 * sm(0, 0.2, age)) * (1 - 0.5 * sm(1.0, 1.8, age));
      column.position.set(P.x, WATER_Y - 0.02, P.z);
      column.scale.set(w, Hn, w);
      column.rotation.set(0, age * 2, 0);
      (column.material as THREE.MeshPhysicalMaterial).opacity = 0.72 * L0;
      column.visible = true;
    }
    const r = R.geyser;
    for (let i = 0; i < N.geyser; i++) {
      const o = i * 5;
      const s0 = r[o] * 1.1;
      drop(drops, S.geyser + i, P.x, WATER_Y + H(s0), P.z, r[o + 1] * TAU, 0.5 + 1.3 * r[o + 2], 0.6 + 1.9 * r[o + 3], age - s0, 0.03 + 0.03 * r[o + 4], WATER_Y);
    }
    waterRings(S.geyserRings, N.geyserRings, P.x, WATER_Y + 0.01, P.z, age, 1.6, c.d);
    for (let i = 0; i < N.geyserHaze; i++) {
      const o = (N.geyser + i) * 5;
      const ph = r[o] * TAU;
      haze.set(S.geyserHaze + i, P.x + Math.cos(ph) * 0.35, WATER_Y + Hn * (0.6 + 0.4 * r[o + 1]), P.z + Math.sin(ph) * 0.35, 0.7, 0.35 * L0);
    }
  }

  function drawFoam(te: number, a: FxAnchors) {
    const [span, blast] = FX_CUES.foam;
    const [mx, my, mz] = a.bholuMouth;
    if (te >= span.t && te < span.t + span.d) {
      const scrub = clamp(env(SFX.scrub, te, 0.4));
      const lf = sm(0, BAR, te - span.t) * (1 - sm(span.d - 0.6, span.d, te - span.t));
      const r = R.foam;
      const beat = (TAU / BEAT) * te;
      for (let i = 0; i < N.foam; i++) {
        const o = i * 6;
        const spread = 0.6 + 0.4 * lf;
        const ph = r[o] * TAU;
        const x = mx + Math.cos(ph) * 0.085 * spread * (0.5 + 0.5 * r[o + 1]);
        const y = my - 0.012 + (r[o + 2] - 0.5) * 0.06 * spread;
        const z = mz + Math.sin(ph) * 0.07 * spread * (0.5 + 0.5 * r[o + 1]);
        const sz = (0.016 + 0.02 * r[o + 3]) * lf * (1 + 0.12 * Math.sin(beat + r[o + 4] * 6) + 0.15 * scrub);
        blobs.set(S.foam + i, x, y, z, sz * 1.1, sz * 0.9, sz, r[o + 4] * 3, r[o + 5] * 3, 0);
      }
      for (let i = 0; i < N.foamBub; i++) {
        const o = (N.foam + i) * 6;
        const per = 1.4;
        const aa = (((te + r[o] * per) % per) + per) % per;
        const rs = (0.008 + 0.01 * r[o + 1]) * lf * sm(0, 0.15, aa) * (1 - sm(1.1, 1.4, aa));
        bubbles.set(S.foamBub + i, mx + (r[o + 2] - 0.5) * 0.12 + 0.02 * Math.sin(aa * 6), my + 0.02 + 0.16 * aa, mz + (r[o + 3] - 0.5) * 0.1, rs);
      }
    }
    const b = te - blast.t;
    if (b >= 0 && b < blast.d) {
      // a cone of foam from his laughing mouth onto Munni: every piece flies to a spot on or around her
      // (closed-form ease, a little lob), the clay blobs that hit her (every third) stay stuck on and
      // squash away at the end, the rest splat round her and slide down.
      const [ux, uy, uz] = a.munniPos;
      const shrink = sm(0, 0.1, b) * (1 - sm(blast.d - 0.6, blast.d, b));
      const r = R.blast;
      for (let i = 0; i < N.blast + N.blastBub; i++) {
        const o = i * 6;
        const stick = i < N.blast && i % 3 === 0;
        const spread = stick ? 0.12 : 0.22 + 0.25 * r[o + 1];
        const ph = r[o] * TAU;
        const el = (r[o + 2] - 0.5) * Math.PI;
        const tx = ux + Math.cos(ph) * Math.cos(el) * spread;
        const ty = uy + Math.sin(el) * spread * 0.8;
        const tz = uz + Math.sin(ph) * Math.cos(el) * spread;
        const fly = 0.28 + 0.25 * r[o + 5]; // seconds to reach her
        const k = Math.min(1, (1 - Math.exp((-3.5 * b) / fly)) / (1 - Math.exp(-3.5)));
        const lob = 0.18 * Math.sin(Math.PI * k) * (0.5 + r[o + 4]);
        const after = Math.max(0, b - fly);
        const slide = stick ? 0 : 0.05 * after * after * (i < N.blast ? 1 : -1); // foam slides off, bubbles float up
        const x = lerp(mx, tx, k);
        const y = lerp(my, ty, k) + lob - slide;
        const z = lerp(mz, tz, k);
        if (i < N.blast) {
          const sz = (0.03 + 0.04 * r[o + 3]) * shrink * (stick ? 1 + 0.25 * sm(fly - 0.05, fly + 0.1, b) : 1);
          blobs.set(S.blast + i, x, y, z, sz * 1.1, sz * 0.9, sz, r[o + 4] * 3, r[o + 5] * 3, 0);
        } else {
          const rs = (0.03 + 0.045 * r[o + 3]) * shrink;
          bubbles.set(S.blastBub + i - N.blast, x, y, z, rs);
        }
      }
    }
  }

  function drawBubbleFill(te: number, a: FxAnchors) {
    const c = activeCue(FX_CUES.bubbleFill, te);
    if (!c) return;
    const age = te - c.t;
    const lastPop = c.d - BEAT; // the run's last pop, on the beat
    const run = lastPop * 0.7; // spawn window: every bubble lives a while before it pops
    const [mx, my, mz] = a.bholuMouth;
    const r = R.fill;
    for (let i = 0; i < N.fill; i++) {
      const o = i * 7;
      const s0 = (i / N.fill) * run;
      const popAge = Math.min(lastPop, BEAT * Math.ceil((s0 + 0.9 + r[o] * 1.8) / BEAT)); // pops land on the beat
      const aa = age - s0;
      if (aa <= 0) continue;
      const ph = r[o + 1] * TAU;
      const el = 0.2 + 0.9 * r[o + 2];
      const D = (0.6 + 1.9 * r[o + 3]) * (1 - Math.exp(-1.1 * aa));
      const x = mx + Math.cos(ph) * Math.cos(el) * D + 0.04 * Math.sin(aa * 3 + r[o + 4] * 9);
      const y = my + Math.sin(el) * D * 0.6 + 0.22 * aa;
      const z = mz + Math.sin(ph) * Math.cos(el) * D + 0.04 * Math.cos(aa * 2.6 + r[o + 4] * 7);
      const rs = (0.035 + 0.1 * r[o + 5] * r[o + 5]) * sm(0, 0.25, aa);
      if (age < popAge) bubbles.set(S.fill + i, x, y, z, rs * (1 + 0.25 * sm(popAge - 0.08, popAge, age)));
      else if (age < popAge + 0.22) glints.set(S.fillGl + i, x, y, z, 0.1 + rs * 1.5, 1 - (age - popAge) / 0.22, r[o + 6] * TAU);
    }
  }

  function drawFountain(te: number, a: FxAnchors) {
    const c = activeCue(FX_CUES.fountain, te);
    if (!c) return;
    const age = te - c.t;
    const [fx, fy, fz] = a.spitFrom;
    const T = FOUNTAIN_T;
    const r = R.fountain;
    for (let i = 0; i < N.fountain; i++) {
      const o = i * 5;
      const tf = 0.72 + 0.12 * r[o];
      const u = (age - (i / N.fountain) * 0.55 - r[o + 1] * 0.02) / tf;
      if (u <= 0 || u >= 1) continue;
      const h = 1.1 + 0.3 * r[o + 2];
      const jx = (r[o + 3] - 0.5) * 0.35;
      const jz = (r[o + 4] - 0.5) * 0.35;
      const x = lerp(fx, T[0] + jx, u);
      const z = lerp(fz, T[2] + jz, u);
      const y = lerp(fy, T[1] + 0.02, u) + 4 * h * u * (1 - u);
      const s = 0.028 + 0.018 * r[o + 2];
      drops.set(S.fountain + i, x, y, z, s * 0.9, s * 1.25, s * 0.9);
    }
    const tLand = 0.72;
    for (let i = 0; i < N.splat; i++) {
      const o = (N.fountain + i) * 5;
      const s0 = tLand + r[o] * 0.6;
      drop(drops, S.splat + i, T[0], T[1] + 0.02, T[2], r[o + 1] * TAU, 0.3 + 0.5 * r[o + 2], 0.8 + 0.9 * r[o + 3], age - s0, 0.018 + 0.012 * r[o + 4], T[1]);
    }
    if (age > tLand) waterRings(S.fountainRings, 2, T[0], T[1] + 0.015, T[2], age - tLand, 0.45, c.d - tLand);
    const L0 = level('fountain', te);
    for (let i = 0; i < N.fountainGl; i++) {
      const o = (N.fountain + N.splat + i) * 5;
      const u = 0.3 + 0.4 * r[o];
      const x = lerp(fx, T[0], u);
      const z = lerp(fz, T[2], u);
      const y = lerp(fy, T[1], u) + 4 * 1.2 * u * (1 - u) + (r[o + 1] - 0.5) * 0.2;
      const tw = Math.max(0, Math.sin(te * (6 + 5 * r[o + 2]) + r[o + 3] * TAU));
      if (age > 0.2) glints.set(S.fountainGl + i, x, y, z, 0.12, L0 * tw, r[o + 4] * TAU);
    }
  }

  function drawRainbow(te: number) {
    const c = activeCue(FX_CUES.rainbow, te);
    if (!c) return;
    const age = te - c.t;
    const L0 = level('rainbow', te);
    const sweep = sm(0, 1.1, age);
    const segs = Math.max(1, Math.ceil(sweep * RAINBOW.seg));
    rainbow.geometry.setDrawRange(0, segs * RB_IDX_PER_SEG);
    rainbowMat.opacity = L0;
    rainbowMat.depthWrite = L0 >= 0.999; // no depth while it fades, so it never hides what is behind it
    rainbow.visible = L0 > 0;
    const r = R.rainbow;
    for (let i = 0; i < N.rainbowGl; i++) {
      const o = i * 3;
      const f = r[o]; // along the arc, 0 = the left foot
      if (f > sweep) continue;
      const th = Math.PI * (1 - f);
      const rr = RAINBOW.r + (r[o + 1] - 0.5) * RAINBOW.w;
      const tw = Math.max(0, Math.sin(te * 2.2 + r[o + 2] * TAU));
      glints.set(S.rainbowGl + i, rainbow.position.x + Math.cos(th) * rr, rainbow.position.y + Math.sin(th) * rr, rainbow.position.z + RAINBOW.depth, 0.45, L0 * tw * tw, r[o + 2] * 3);
    }
  }

  function drawTing(te: number, a: FxAnchors) {
    const c = activeCue(FX_CUES.ting, te);
    if (!c) return;
    const age = te - c.t;
    const [mx, my, mz] = a.bholuMouth;
    const flash = sm(0, 0.08, age) * (1 - sm(0.25, 0.9, age));
    glints.set(S.tingGl, mx, my + 0.02, mz, 0.55 * flash, 1, age * 1.5);
    const spread = 0.05 + 0.4 * sm(0, 0.6, age);
    for (let j = 1; j < N.tingGl; j++) {
      const ph = (j / (N.tingGl - 1)) * TAU;
      glints.set(S.tingGl + j, mx + Math.cos(ph) * spread, my + 0.02 + Math.sin(ph) * spread, mz, 0.09, 1 - sm(0.3, 1.0, age), ph);
    }
    const g = sm(0, 0.25, age);
    const pop = g * (1 + 0.6 * Math.sin(Math.PI * g)) * (1 - sm(0.9, 1.4, age)); // overshoot, then gone
    stars.set(S.tingStar, mx + 0.07, my + 0.06 + 0.12 * sm(0.2, 1.2, age), mz + 0.04, 0.05 * pop, 0.05 * pop, 0.05 * pop, 0, 0, age * 4);
  }

  function drawPaste(te: number, a: FxAnchors) {
    const c = activeCue(FX_CUES.pasteBounce, te);
    if (!c) return;
    const u = (te - c.t) / c.d;
    const [bx, by, bz] = a.brushHead;
    const rr = 0.012 + 0.04 * sm(0, 1, u);
    rings.set(S.pasteRing, bx, by + 0.004, bz, rr, (0.004 * (1 - u)) / RING_TUBE, rr);
    for (let j = 0; j < N.pasteGl; j++) {
      const ph = (j / N.pasteGl) * TAU + 0.6;
      const d = 0.02 + 0.05 * sm(0, 0.7, u);
      glints.set(S.pasteGl + j, bx + Math.cos(ph) * d, by + 0.02 + 0.03 * Math.sin(Math.PI * u), bz + Math.sin(ph) * d, 0.05, 1 - u, ph);
    }
  }

  function drawTools(te: number, a: FxAnchors) {
    const c = activeCue(FX_CUES.toolSparkles, te);
    if (!c) return;
    const age = te - c.t;
    const [bx, by, bz] = a.toolTip;
    const pulse = (x0: number) => sm(x0, x0 + 0.06, age) * (1 - sm(x0 + 0.1, x0 + 0.4, age));
    glints.set(S.toolGl, bx, by, bz, 0.3 * Math.max(pulse(0), pulse(0.45)), 1, age * 2);
    for (let j = 1; j < N.toolGl; j++) {
      const ph = (j / (N.toolGl - 1)) * TAU + 0.3;
      glints.set(S.toolGl + j, bx + Math.cos(ph) * 0.09, by + Math.sin(ph) * 0.09, bz, 0.06, Math.max(pulse(0.05), pulse(0.5)), ph);
    }
    const r = R.small;
    for (let j = 0; j < N.toolStars; j++) {
      const o = j * 4;
      const ph = (j / N.toolStars) * TAU + r[o] * 0.8;
      const d = 0.1 * sm(0, 0.5, age);
      const s = 0.024 * sm(0, 0.12, age) * (1 - sm(0.6, 1.1, age));
      stars.set(S.toolStars + j, bx + Math.cos(ph) * d, by + 0.03 + Math.sin(ph) * d, bz + (r[o + 1] - 0.5) * 0.05, s, s, s, 0, 0, age * 5 + j);
    }
  }

  function drawRewind(te: number) {
    const l = level('rewindFx', te);
    rewindMat.uniforms.uI.value = l;
    rewindMat.uniforms.uT.value = l > 0 ? te : 0;
    rewindMat.opacity = l;
    rewind.visible = l > 0;
  }

  const pools = [blobs, bubbles, drops, rings, stars];
  return {
    group,
    update(t, a, timeOf = SAME_TIME) {
      for (const p of pools) p.reset();
      haze.reset();
      glints.reset();
      column.visible = false;
      column.position.set(0, 0, 0);
      column.scale.set(1, 1, 1);
      column.rotation.set(0, 0, 0);
      (column.material as THREE.MeshPhysicalMaterial).opacity = 0;
      rainbow.visible = false;
      rainbowMat.opacity = 0;
      rainbowMat.depthWrite = false;
      rainbow.geometry.setDrawRange(0, 0);

      drawStink(timeOf('stinkCloud', t), a);
      drawShockwave(timeOf('shockwave', t), a);
      drawFaintStars(timeOf('faintStars', t), a);
      drawSnore(timeOf('snoreBubbles', t), a);
      drawSplash(timeOf('splash', t), a);
      drawGeyser(timeOf('geyser', t));
      drawFoam(timeOf('foam', t), a);
      drawBubbleFill(timeOf('bubbleFill', t), a);
      drawFountain(timeOf('fountain', t), a);
      drawRainbow(timeOf('rainbow', t));
      drawTing(timeOf('ting', t), a);
      drawPaste(timeOf('pasteBounce', t), a);
      drawTools(timeOf('toolSparkles', t), a);
      drawRewind(timeOf('rewindFx', t));

      column.updateMatrix();
      for (const p of pools) p.commit();
      haze.commit();
      glints.commit();
    },
  };
}
