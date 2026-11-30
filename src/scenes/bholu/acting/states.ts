// ACTION STATES (spec §5): reusable acting per character, each a pure pose function
// `(local, dur, params) → Pose` of the time since the state began. Nothing here keeps state or reads the clock;
// tracks.ts picks the state for a film time and crossfades between them.
//
// Every state is continuous in `local` (no jumps), so a crossfade into it never pops. Common params:
// - placement: x, y, z (root offset), ry (turn about Y)
// - travel: x1, y1, z1, ry1 (where the root ends up by `dur`; missing = no travel on that axis)
// Bholu's teeth are NOT a state param: they are a separate pure curve (tracks.ts teethAt) that poseAt
// overlays after blending, so a crossfade never brightens or dirties them.
//
// Every returned pose is fresh (no arrays shared with module constants), so a caller may mutate it.
import { clamp, fract, lerp, sm as smRaw } from '../../chaiwala/util';
import { SIT_POSE } from '../characters/bholu';
import { blendPose, type FaceControls, type Pose, type Vec3 } from '../characters/character';

export type Who = 'bholu' | 'munni' | 'mithu' | 'fly' | 'duck0' | 'duck1' | 'duck2' | 'frog';
export type StateFn = (local: number, dur: number, p: Record<string, number>) => Pose;
type Params = Record<string, number>;
type J = Record<string, Vec3>;

const TAU = Math.PI * 2;
/** smoothstep, safe on a zero-width range (a step at b instead of NaN). */
const sm = (a: number, b: number, x: number) => (b - a > 1e-9 ? smRaw(a, b, x) : x >= b ? 1 : 0);
/** One beat at the film's 96 BPM: rhythmic acting (brushing circles, chatter) locks to it. */
const BEAT = 60 / 96;

// ============================================================================================ helpers

/** Sum joint maps (missing = 0). */
function add(...js: J[]): J {
  const out: J = {};
  for (const j of js) {
    for (const [n, v] of Object.entries(j)) {
      const o = out[n] ?? [0, 0, 0];
      out[n] = [o[0] + v[0], o[1] + v[1], o[2] + v[2]];
    }
  }
  return out;
}
/** Scale a joint map. */
const scale = (j: J, k: number): J => Object.fromEntries(Object.entries(j).map(([n, v]) => [n, [v[0] * k, v[1] * k, v[2] * k] as Vec3]));

/** Rise over the first `a` of [t0, t1] and fall over the last `a` (a smooth on/off window). */
const env = (l: number, t0: number, t1: number, a = 0.25) => {
  const r = Math.max(1e-3, (t1 - t0) * a);
  return sm(t0, t0 + r, l) * (1 - sm(t1 - r, t1, l));
};

/** A periodic blink: 0 open … 1 shut, a quick one every `every` seconds. Continuous. */
const blink = (l: number, every = 3.7, seed = 0) => {
  const f = fract((l + seed) / every);
  return sm(0, 0.025, f) * (1 - sm(0.035, 0.07, f));
};

/** The root for this state: placement, plus travel toward x1/y1/z1/ry1 by k (0 … 1). */
function rootOf(p: Params, k: number, extra: Vec3 = [0, 0, 0], extraRot = 0): NonNullable<Pose['root']> {
  const x = p.x ?? 0;
  const y = p.y ?? 0;
  const z = p.z ?? 0;
  const ry = p.ry ?? 0;
  return {
    pos: [lerp(x, p.x1 ?? x, k) + extra[0], lerp(y, p.y1 ?? y, k) + extra[1], lerp(z, p.z1 ?? z, k) + extra[2]],
    rotY: lerp(ry, p.ry1 ?? ry, k) + extraRot,
  };
}

/** Build a pose with its root. */
function pose(p: Params, joints: J, face: Partial<FaceControls>, k = 0, extra: Vec3 = [0, 0, 0], extraRot = 0): Pose {
  return { root: rootOf(p, k, extra, extraRot), joints, face: { ...face } };
}

/** Travel progress over the state: linear (walking pace) or eased. */
const lin = (l: number, d: number) => clamp(l / Math.max(1e-3, d));
const ease = (l: number, d: number) => sm(0, Math.max(1e-3, d), l);

/** Blend two poses' joints and faces (the root comes from `root`). */
function mixPose(a: Pose, b: Pose, k: number): Pose {
  return blendPose(a, b, clamp(k));
}

// ============================================================================================ Bholu

const breathB = (l: number): J => ({ spine2: [0.015 * Math.sin(l * 2.1), 0, 0], head: [0.02 * Math.sin(l * 2.1 + 0.6), 0, 0] });
const blinkFace = (l: number, open = 1, seed = 0): Partial<FaceControls> => {
  const b = blink(l, 3.7, seed);
  return { eyeOpenL: open * (1 - b), eyeOpenR: open * (1 - b) };
};
const SIT_ROOT = SIT_POSE.root!.pos;

/**
 * Sitting, the right front hoof raised to the mouth. The leg angles were fitted numerically against the rig
 * (props.ts grip), so the brush head lands on the lips (front / left corner / right corner / on the tongue),
 * or, for 'sip', the cup sits at the lips. Leg angles: upper xyz, lower x, fetlock x, hoof x.
 */
type ArmFit = [number, number, number, number, number, number];
const ARM_FIT: Record<'front' | 'sideL' | 'sideR' | 'tongue' | 'sip', { arm: ArmFit; head: Vec3; neck: Vec3 }> = {
  front: { arm: [0.254, 0.3, 0.269, -1.74, 0.359, -0.321], head: [0.55, 0, 0], neck: [0.62, 0, 0] },
  sideL: { arm: [-0.579, 0.489, 0.765, -0.549, 0.127, -0.921], head: [0.55, 0.3, -0.06], neck: [0.62, 0.12, 0] },
  sideR: { arm: [0.563, -0.225, -0.598, -2.292, 0.79, -0.564], head: [0.55, -0.3, 0.06], neck: [0.62, -0.12, 0] },
  tongue: { arm: [-0.159, 0.452, -0.049, -1.241, -0.019, -0.23], head: [0.35, 0, 0], neck: [0.62, 0, 0] },
  sip: { arm: [-0.886, 0.317, 0.28, -0.265, -0.07, -0.591], head: [0.35, 0, 0], neck: [0.62, 0, 0] },
};
function hoofToMouth(mode: keyof typeof ARM_FIT): J {
  const { arm: a, head, neck } = ARM_FIT[mode];
  return { ...SIT_POSE.joints, legFR_upper: [a[0], a[1], a[2]], legFR_lower: [a[3], 0, 0], legFR_fetlock: [a[4], 0, 0], legFR_hoof: [a[5], 0, 0], head, neck };
}

/** Sitting, the brush up in the right hoof in front of his chest (as in the showcase). */
const SIT_HOLD_J: J = {
  ...SIT_POSE.joints,
  legFR_upper: [0.55, 0, 0.18],
  legFR_lower: [-1.6, 0, 0],
  legFR_fetlock: [-0.55, 0, 0],
  legFR_hoof: [-0.75, 0, 0],
  head: [0.6, -0.12, 0.06],
};
/**
 * (Task 13, scene 7 bars 34–35) Sitting, the brush held out low in the right hoof, its bristles at about 0.9 m
 * facing his front-right, so Munni (1.2 m tall) can reach them with the tube. Fitted numerically against the rig.
 */
const OFFER_J: J = {
  ...SIT_POSE.joints,
  legFR_upper: [0.5, 0.5, -0.5],
  legFR_lower: [-0.5, 0, 0],
  legFR_fetlock: [-0.367, 0, 0],
  legFR_hoof: [-0.766, 0, 0],
  head: [0.6, -0.12, 0.06],
};
/** Sitting, the right hoof hidden behind his back. */
const SIT_HIDE_J: J = {
  ...SIT_POSE.joints,
  legFR_upper: [1.25, -1, -1],
  legFR_lower: [0.75, 0, 0],
  legFR_fetlock: [-0.3, 0, 0],
  legFR_hoof: [-0.2, 0, 0],
  legFL_upper: [0.1, 0, -0.2],
  legFL_lower: [-0.8, 0, 0],
  head: [0.45, 0.15, -0.1],
};

/** The four-legged wobbly walk (diagonal pairs together; the body bobs twice a stride and rolls). */
function walkJoints(ph: number, amp = 1): J {
  const j: J = {};
  const legs: [string, number, boolean][] = [
    ['FL', 0, true],
    ['BR', 0.15, false],
    ['FR', Math.PI, true],
    ['BL', Math.PI + 0.15, false],
  ];
  for (const [l, off, front] of legs) {
    const a = ph + off;
    const lift = Math.pow(Math.max(0, Math.cos(a)), 1.5) * amp;
    j[`leg${l}_upper`] = [-0.34 * amp * Math.sin(a) + (front ? 0 : -0.1 * lift), 0, 0];
    j[`leg${l}_lower`] = [front ? 0.75 * lift : 0.45 * lift, 0, 0];
    j[`leg${l}_fetlock`] = [(front ? 0.45 : 0.4) * lift, 0, 0];
    j[`leg${l}_hoof`] = [0.25 * lift, 0, 0];
  }
  j.hips = [0.03 * amp * Math.cos(2 * ph), 0, 0.07 * amp * Math.sin(ph)];
  j.spine2 = [0, 0.04 * amp * Math.sin(ph), -0.06 * amp * Math.sin(ph)];
  j.neck = [0.05 * amp * Math.cos(2 * ph + 0.5), -0.05 * amp * Math.sin(ph), 0];
  j.head = [0.06 * amp * Math.cos(2 * ph + 1.0), 0, 0.09 * amp * Math.sin(ph + 0.6)];
  j.tail = [0.2, 0.35 * Math.sin(ph * 2), 0];
  return j;
}

/** Four-legged dog-paddle, the head held up out of the water. */
function swimJoints(ph: number): J {
  const j: J = {};
  for (const [l, off] of [
    ['FL', 0],
    ['FR', Math.PI],
    ['BL', Math.PI + 0.4],
    ['BR', 0.4],
  ] as [string, number][]) {
    const front = l[0] === 'F';
    const a = ph + off;
    j[`leg${l}_upper`] = [(front ? -0.55 : 0.35) + 0.45 * Math.sin(a), 0, 0];
    j[`leg${l}_lower`] = [(front ? 0.6 : 0.4) * (0.5 + 0.5 * Math.cos(a)), 0, 0];
    j[`leg${l}_fetlock`] = [0.3 * (0.5 + 0.5 * Math.cos(a)), 0, 0];
  }
  j.neck = [-0.25, 0, 0];
  j.head = [-0.2 + 0.03 * Math.sin(2 * ph), 0, 0.04 * Math.sin(ph)];
  j.tail = [-0.4, 0.4 * Math.sin(ph), 0];
  return j;
}

const sleepPose = (l: number, p: Params): Pose => {
  const period = p.period ?? 2.5; // one snore per bar
  const s = 0.5 - 0.5 * Math.cos((TAU * l) / period); // 0 out … 1 breathed in
  return pose(
    p,
    { neck: [0.15, 0, 0], head: [0.22 + 0.03 * s, 0, 0.12], spine2: [-0.03 * s, 0, 0], earL: [0, 0, -0.2], earR: [0, 0, 0.2], tail: [-0.3, 0, 0] },
    { eyeOpenL: 0, eyeOpenR: 0, browUp: -0.4, browL: 0.2, browR: 0.2, mouth: { o: 0.25 * s, smile: 0.2 }, mouthOpen: 0.06 * s, cheekPuff: 0.35 * (1 - s), squash: 0.06 * s },
  );
};

const idleB: StateFn = (l, _d, p) => pose(p, breathB(l), { ...blinkFace(l), mouth: { smile: 0.25 }, browUp: 0.1 });

const BHOLU_EXPR = {
  proud: { joints: { spine2: [-0.08, 0, 0], neck: [-0.08, 0, 0], head: [-0.16, 0, -0.06] } as J, face: { eyeOpenL: 0.7, eyeOpenR: 0.7, browL: -0.15, browR: -0.15, browUp: 0.55, mouth: { grin: 1 }, mouthOpen: 0.22, blush: 0.35, squash: -0.15 } as Partial<FaceControls> },
  disgust: { joints: { head: [-0.12, -0.14, -0.08], neck: [-0.1, 0, 0] } as J, face: { eyeOpenL: 0.2, eyeOpenR: 0.3, browL: -0.85, browR: -0.75, browUp: -0.4, mouth: { ew: 1 }, mouthOpen: 0.35, squash: 0.3 } as Partial<FaceControls> },
  sparkle: { joints: { head: [-0.08, 0, -0.08] } as J, face: { eyeOpenL: 1.15, eyeOpenR: 1.15, browL: 0.2, browR: 0.2, browUp: 0.6, mouth: { grin: 1 }, mouthOpen: 0.25, blush: 0.45, squash: -0.2 } as Partial<FaceControls> },
};

/** Brushing: sitting, the brush at his mouth, little circles on the beat. mode 0 front, 1 side L, 2 side R, 3 tongue. */
function brushing(mode: number): StateFn {
  return (l, _d, p) => {
    const w = (TAU * (p.rate ?? 1)) / BEAT; // one circle per beat
    const c = Math.cos(w * l);
    const s = Math.sin(w * l);
    const side = mode === 1 ? 1 : mode === 2 ? -1 : 0;
    const fit = mode === 1 ? 'sideL' : mode === 2 ? 'sideR' : mode === 3 ? 'tongue' : 'front';
    // little circles: a small orbit of the shoulder and a flick of the hoof (the head stays on the lips ±2 cm)
    const j = add(hoofToMouth(fit), {
      legFR_upper: [0.04 * s, 0.03 * c, 0.03 * c],
      legFR_hoof: [0.06 * c, 0, 0],
      spine2: [0.01 * s, 0, 0.02 * c],
      earL: [0, 0, 0.08 * s],
      earR: [0, 0, -0.08 * s],
    });
    const face: Partial<FaceControls> =
      mode === 3
        ? { mouth: { yawn: 0.6, ew: 0.4 }, mouthOpen: 0.7 + 0.05 * s, eyeOpenL: 0.3, eyeOpenR: 0.5, browL: 0.5, browR: -0.3, browUp: 0.3, lookX: 0.2, lookY: -0.5, squash: 0.08 * c }
        : { mouth: { grin: 0.85, o: 0.15 }, mouthOpen: 0.3 + 0.04 * c, eyeOpenL: 0.85, eyeOpenR: 0.85, browUp: 0.3, lookX: -0.35 * side, lookY: -0.15, cheekPuff: 0.15 + 0.1 * s };
    return pose(p, j, face, 0, [SIT_ROOT[0], SIT_ROOT[1], SIT_ROOT[2]]);
  };
}

const sitRoot: Vec3 = [SIT_ROOT[0], SIT_ROOT[1], SIT_ROOT[2]];

const BHOLU: Record<string, StateFn> = {
  idle: idleB,
  sleeping: (l, _d, p) => sleepPose(l, p),
  waking: (l, d, p) => {
    // one eye, then the other, then a confused blink, lifting the head out of sleep
    const base = mixPose(sleepPose(l, p), idleB(l, d, p), sm(0.1 * d, 0.7 * d, l));
    const r = sm(0.12 * d, 0.25 * d, l);
    const lft = sm(0.4 * d, 0.52 * d, l);
    const bl = sm(0.74 * d, 0.78 * d, l) * (1 - sm(0.8 * d, 0.86 * d, l));
    const confused = sm(0.6 * d, 0.8 * d, l);
    return {
      ...base,
      root: rootOf(p, 0),
      face: {
        ...base.face,
        eyeOpenR: 0.9 * r * (1 - bl),
        eyeOpenL: 0.9 * lft * (1 - bl),
        browL: 0.5 * confused,
        browR: -0.3 * confused,
        browUp: -0.4 + 0.6 * confused,
        lookX: 0.4 * Math.sin(l * 1.3) * confused,
      },
    };
  },
  stretching: (l, d, p) => {
    // front legs (a play bow), then back legs, then the tail
    const f = env(l, 0, 0.4 * d, 0.35);
    const b = env(l, 0.33 * d, 0.75 * d, 0.35);
    const t = env(l, 0.65 * d, d, 0.3);
    const j = add(
      scale({ legFL_upper: [-0.9, 0, 0], legFR_upper: [-0.9, 0, 0], legFL_lower: [-0.2, 0, 0], legFR_lower: [-0.2, 0, 0], spine2: [0.25, 0, 0], hips: [0.2, 0, 0], neck: [-0.3, 0, 0], head: [-0.25, 0, 0] }, f),
      scale({ legBL_upper: [0.7, 0, 0], legBR_upper: [0.45, 0, 0], legBL_lower: [-0.4, 0, 0], hips: [-0.12, 0, 0], neck: [0.15, 0, 0] }, b),
      scale({ tail: [-1.3, 0.3 * Math.sin(l * 6), 0], hips: [0, 0, 0.05] }, t),
    );
    const k = Math.max(f, b, t);
    return pose(p, j, { eyeOpenL: 1 - 0.85 * k, eyeOpenR: 1 - 0.85 * k, browUp: 0.4 * k, mouth: { o: 0.5 * k, smile: 0.3 }, mouthOpen: 0.15 * k, squash: -0.25 * k }, 0, [0, -0.08 * f, 0]);
  },
  yawning: (l, d, p) => {
    const k = sm(0, 0.45 * d, l); // opens wide, slowly
    const open = p.open ?? 1;
    return pose(
      p,
      add(breathB(l), { neck: [-0.15 * k, 0, 0], head: [-0.28 * k, 0, 0.05 * k], earL: [0, 0, 0.15 * k], earR: [0, 0, -0.15 * k], spine2: [-0.06 * k, 0, 0] }),
      { mouth: { yawn: k }, mouthOpen: open * k, eyeOpenL: 0.6 - 0.45 * k, eyeOpenR: 0.6 - 0.45 * k, browUp: -0.2 + 0.6 * k, squash: -0.15 * k },
    );
  },
  proud_grin: (l, _d, p) => pose(p, add(breathB(l), BHOLU_EXPR.proud.joints), { ...BHOLU_EXPR.proud.face, ...blinkFace(l, 0.7) }),
  sniff_confused: (l, d, p) => {
    // sniffs his own breath (cross-eyed down at his nose), then looks round, confused
    const sniff = 1 - sm(0.45 * d, 0.6 * d, l);
    const look = sm(0.45 * d, 0.6 * d, l);
    const bob = 0.04 * Math.sin(l * 17) * sniff;
    return pose(
      p,
      add(breathB(l), { head: [0.18 * sniff + bob, 0.35 * Math.sin(l * 1.8) * look, 0.2 * look], neck: [0.06, 0, 0], earR: [0, 0, 0.25 * look] }),
      {
        eyeOpenL: 0.95,
        eyeOpenR: 0.65 + 0.3 * sniff,
        browL: 0.85 * look,
        browR: -0.55 * look,
        browUp: 0.2,
        lookX: -0.6 * Math.sin(l * 1.8) * look,
        lookY: -0.85 * sniff,
        mouth: { o: 0.45, ew: 0.25 },
        mouthOpen: 0.05,
        cheekPuff: 0.35 * sniff,
      },
    );
  },
  hide_behind_back: (l, d, p) => {
    const k = sm(0, Math.min(0.6, d), l);
    const j = add(mixPose({ joints: SIT_HOLD_J, face: {} }, { joints: SIT_HIDE_J, face: {} }, k).joints, breathB(l));
    return pose(p, j, { mouth: { smile: 0.5 * (1 - k), whistle: k }, eyeOpenL: 0.75, eyeOpenR: 0.75, lookX: 0.6 * k, lookY: 0.5 * k, browUp: 0.5 * k }, 0, sitRoot);
  },
  whistle_innocent: (l, _d, p) => {
    const sway = Math.sin(l * 2.2);
    const j = add(SIT_HIDE_J, breathB(l), { head: [-0.05, 0.12 * sway, -0.08 * sway], earL: [0, 0, 0.1 * sway], earR: [0, 0, 0.1 * sway], tail: [0, 0.4 * sway, 0] });
    return pose(p, j, { mouth: { whistle: 1 }, cheekPuff: 0.25 + 0.1 * Math.sin(l * 8), ...blinkFace(l, 0.7), lookX: 0.5 * sway, lookY: 0.6, browL: 0.35, browR: 0.35, browUp: 0.55 }, 0, sitRoot);
  },
  dive: (l, d, p) => {
    // a backflop: crouch, spring up, tip over backward and land flat in the water
    const crouch = env(l, 0, 0.3 * d, 0.5);
    const k = sm(0.2 * d, 0.85 * d, l);
    const arc = Math.sin(Math.PI * k);
    const j: J = {
      hips: [-1.3 * arc, 0, 0],
      spine2: [-0.2 * arc, 0, 0],
      neck: [-0.3 * arc, 0, 0],
      head: [-0.3 * arc, 0, 0],
      legFL_upper: [-0.7 * arc + 0.2 * crouch, 0, -0.3 * arc],
      legFR_upper: [-0.7 * arc + 0.2 * crouch, 0, 0.3 * arc],
      legBL_upper: [-0.5 * arc, 0, 0.3 * arc],
      legBR_upper: [-0.5 * arc, 0, -0.3 * arc],
      legFL_lower: [0.6 * crouch, 0, 0],
      legFR_lower: [0.6 * crouch, 0, 0],
      tail: [-1.0 * arc, 0, 0],
    };
    const y = -0.12 * crouch + 0.55 * arc - (p.depth ?? 0.6) * sm(0.55, 1, k);
    return pose(p, j, { mouth: { o: arc, grin: 0.3 * crouch }, mouthOpen: 0.4 * arc, eyeOpenL: 1.2 - 1.1 * sm(0.5, 0.9, k), eyeOpenR: 1.2 - 1.1 * sm(0.5, 0.9, k), browUp: arc, squash: 0.3 * crouch - 0.3 * arc }, k, [0, y, 0]);
  },
  hiding_nose_only: (l, _d, p) => {
    // under water to the nostrils, eyes darting left and right
    const dart = clamp(1.8 * Math.sin(l * 2.4));
    return pose(p, add(swimJoints(l * 2), { neck: [-0.15, 0, 0], head: [-0.25, 0, 0] }), { lookX: dart, lookY: 0.1, eyeOpenL: 0.9, eyeOpenR: 0.9, browL: 0.3, browR: 0.3, browUp: 0.2, mouth: {} }, 0, [0, -(p.depth ?? 0.78), 0]);
  },
  sneeze_launch: (l, d, p) => {
    // ah… ah… ACHOO! launched up out of the water in a geyser, landing sitting on the bank
    const build = sm(0, 0.33 * d, l) * (1 - sm(0.36 * d, 0.4 * d, l));
    const achoo = env(l, 0.36 * d, 0.55 * d, 0.2);
    const k = sm(0.38 * d, 0.85 * d, l); // the flight
    const land = sm(0.78 * d, d, l);
    const arc = Math.sin(Math.PI * k);
    const air: Pose = {
      joints: add(swimJoints(l * 2), scale({ legFL_upper: [-0.8, 0, -0.4], legFR_upper: [-0.8, 0, 0.4], legBL_upper: [0.6, 0, 0.4], legBR_upper: [0.6, 0, -0.4], head: [-0.4, 0, 0] }, arc)),
      face: {},
    };
    const j = add(mixPose(air, { joints: SIT_POSE.joints, face: {} }, land).joints, { head: [-0.35 * build + 0.5 * achoo, 0, 0], neck: [-0.15 * build + 0.2 * achoo, 0, 0] });
    const face: Partial<FaceControls> = {
      eyeOpenL: 1 - 0.85 * Math.max(build, achoo) + 0.25 * arc,
      eyeOpenR: 1 - 0.85 * Math.max(build, achoo) + 0.25 * arc,
      browUp: 0.6 * build + arc - 0.6 * land,
      browL: 0.4 * land,
      browR: 0.4 * land,
      mouth: { o: build + arc, grin: 0.5 * land, smile: 0.2 * land },
      mouthOpen: 0.3 * build + 0.8 * achoo,
      cheekPuff: 0.5 * build,
      squash: -0.4 * build + 0.6 * achoo - 0.3 * arc + 0.25 * env(l, 0.85 * d, d, 0.4),
      blush: 0.4 * land,
    };
    const y = (p.lift ?? 1.4) * arc + lerp(-(p.depth ?? 0.78), SIT_ROOT[1], land);
    return pose(p, j, face, k, [SIT_ROOT[0] * land, y, SIT_ROOT[2] * land]);
  },
  // p.mode 0 front, 1 side L, 2 side R, 3 tongue; or (Task 13) p.side 0 front, 1 side L, 2 side R, and p.tongue 1
  brushing: (l, d, p) => brushing(p.tongue ? 3 : p.side !== undefined ? p.side : (p.mode ?? 0))(l, d, p),
  brushing_front: brushing(0),
  brushing_side_L: brushing(1),
  brushing_side_R: brushing(2),
  brushing_tongue: brushing(3),
  disgust: (l, d, p) => {
    // tongue out, eyes squeezed, the whole body shudders
    const shud = env(l, 0, Math.min(d, 1.2), 0.2);
    const j = add(p.sit ? SIT_POSE.joints : {}, BHOLU_EXPR.disgust.joints, { spine1: [0, 0, 0.06 * Math.sin(l * 42) * shud], spine2: [0, 0.04 * Math.sin(l * 37) * shud, 0], head: [0, 0.08 * Math.sin(l * 45) * shud, 0], tail: [-0.6, 0, 0], earL: [0, 0, 0.2 * shud], earR: [0, 0, -0.2 * shud] });
    return pose(p, j, { ...BHOLU_EXPR.disgust.face, mouth: { ew: 1, yawn: 0.25 }, eyeOpenL: 0.08, eyeOpenR: 0.12 }, 0, p.sit ? sitRoot : [0, 0, 0], 0);
  },
  laughing: (l, _d, p) => {
    const ha = Math.sin(l * TAU * 3.2); // ha-ha-ha
    return pose(
      p,
      add(p.sit ? SIT_POSE.joints : {}, { head: [-0.25 + 0.07 * ha, 0, 0.12], neck: [-0.12, 0, 0], spine2: [0.04 * ha, 0, 0], earL: [0, 0, 0.2], earR: [0, 0, -0.2], tail: [0, 0.4 * ha, 0] }),
      { eyeOpenL: 0.08, eyeOpenR: 0.08, browL: 0.4, browR: 0.4, browUp: 0.75, mouth: { grin: 0.6, yawn: 0.4 }, mouthOpen: 0.65 + 0.12 * ha, blush: 0.75, squash: -0.2 + 0.08 * ha },
      0,
      p.sit ? [SIT_ROOT[0], SIT_ROOT[1] + 0.015 * (0.5 + 0.5 * ha), SIT_ROOT[2]] : [0, 0.015 * (0.5 + 0.5 * ha), 0],
    );
  },
  gargling: (l, _d, p) => {
    const g = Math.sin(l * 22);
    return pose(
      p,
      { ...SIT_POSE.joints, head: [0.1, 0, 0.04 * g], neck: [0.3, 0, 0], spine2: [-0.15, 0, 0] },
      { mouth: { gargle: 1 }, mouthOpen: 0.15 + 0.06 * g, cheekPuff: 0.8 + 0.2 * Math.sin(l * 13), lookX: Math.cos(l * 4), lookY: 0.5 + 0.5 * Math.sin(l * 4), eyeOpenL: 0.85, eyeOpenR: 0.85, browUp: 0.4, squash: 0.06 * g },
      0,
      sitRoot,
    );
  },
  spit_fountain: (l, d, p) => {
    // turns aside (to his left by default) and spits a tall fountain, away from the pond
    const side = p.side ?? 1;
    const turn = sm(0, 0.3 * d, l);
    const spit = sm(0.3 * d, 0.4 * d, l);
    return pose(
      p,
      { ...SIT_POSE.joints, neck: [0.45, 0.35 * side * turn, 0], head: [0.25 - 0.25 * spit, 0.5 * side * turn, 0] },
      { mouth: { o: 1 }, mouthOpen: 0.1 + 0.25 * spit * (1 - sm(0.8 * d, d, l)), cheekPuff: 1 - spit, eyeOpenL: 0.4, eyeOpenR: 0.4, browUp: 0.5 * spit, squash: -0.3 * spit * (1 - sm(0.6 * d, d, l)) },
      0,
      sitRoot,
    );
  },
  sparkle_grin: (l, _d, p) => pose(p, add(breathB(l), BHOLU_EXPR.sparkle.joints, { head: [0.02 * Math.sin(l * 5), 0, 0] }), { ...BHOLU_EXPR.sparkle.face, ...blinkFace(l, 1.15, 1.1) }, 0, [0, 0.01 * Math.max(0, Math.sin(l * 5)), 0]),
  lean_to_camera: (l, _d, p) => {
    const k = sm(0, 0.8, l);
    return pose(
      p,
      add(breathB(l), scale({ spine2: [0.12, 0, 0], neck: [0.15, 0, 0], head: [-0.35, 0, 0.05], legFL_upper: [-0.2, 0, 0], legFR_upper: [-0.2, 0, 0] }, k)),
      { mouth: { grin: 1 }, mouthOpen: 0.25 * k, ...blinkFace(l, 1.1, 0.5), browUp: 0.6 * k, blush: 0.4 * k, squash: -0.1 * k },
      0,
      [0, 0, (p.lean ?? 0.25) * k],
    );
  },
  walk: (l, d, p) => {
    const ph = (l / (p.stride ?? 1.1)) * TAU;
    return pose(p, walkJoints(ph), { mouth: { smile: 0.55 }, ...blinkFace(l, 0.85), browUp: 0.25, lookY: 0.05, squash: 0.08 * Math.cos(2 * ph) }, lin(l, d), [0, 0.018 * Math.cos(2 * ph), 0], 0.05 * Math.sin(ph));
  },
  swim: (l, d, p) => {
    const ph = (l / (p.stride ?? 1.4)) * TAU;
    return pose(p, swimJoints(ph), { mouth: { smile: 0.4 }, ...blinkFace(l, 0.9), browUp: 0.2 }, lin(l, d), [0, -(p.depth ?? 0.6) + 0.015 * Math.sin(2 * ph), 0], 0.04 * Math.sin(ph));
  },
  watch_nose: (l, _d, p) => {
    // (Task 14, scene 12b) standing, cross-eyed at the fly on his nose, chin tucked a little, holding still
    const k = sm(0, 0.4, l);
    return pose(
      p,
      add(scale({ head: [0.16, 0, 0], neck: [0.05, 0, 0], earL: [0, 0, 0.2], earR: [0, 0, -0.2] }, k), { spine2: [0.006 * Math.sin(l * 2.1), 0, 0] }),
      { cross: k, lookY: -0.55 * k, eyeOpenL: 1.1, eyeOpenR: 1.1, browL: 0.45 * k, browR: 0.45 * k, browUp: 0.5 * k, mouth: { o: 0.5 * k, smile: 0.3 }, mouthOpen: 0.06 * k, blush: 0.2 },
    );
  },
  sit: (l, _d, p) => pose(p, add(SIT_POSE.joints, breathB(l)), { mouth: { smile: 0.4 }, ...blinkFace(l), browUp: 0.15 }, 0, sitRoot),
  pick_up: (l, d, p) => {
    // sitting: reach down for the brush, then bring it up in front of his chest
    // p.low 1 (Task 13): reach out and take it from Munni's hand instead (the hoof arrives at p.at seconds, by
    // default half its length) and hold it out low (OFFER_J), for her to put the toothpaste on
    if (p.low) {
      const k = sm(0, p.at ?? 0.5 * d, l);
      const j = mixPose({ joints: SIT_POSE.joints, face: {} }, { joints: OFFER_J, face: {} }, k).joints;
      return pose(p, add(j, breathB(l)), { mouth: { ew: 0.35, smile: 0.15 }, mouthOpen: 0.03, eyeOpenL: 0.7, eyeOpenR: 0.75, lookY: -0.45 * k, lookX: -0.5 * k, browL: 0.35, browR: -0.1, browUp: -0.15 }, 0, sitRoot);
    }
    const reach = env(l, 0, 0.55 * d, 0.4);
    const up = (p.up ?? 1) * sm(0.45 * d, 0.9 * d, l);
    const down: J = { ...SIT_POSE.joints, legFR_upper: [0.05, 0, 0.1], legFR_lower: [-0.1, 0, 0], legFR_fetlock: [-0.4, 0, 0], legFR_hoof: [-0.6, 0, 0], head: [0.85, -0.1, 0], neck: [0.75, 0, 0] };
    const sit: Pose = { joints: SIT_POSE.joints, face: {} };
    const j = mixPose(mixPose(sit, { joints: down, face: {} }, reach), { joints: SIT_HOLD_J, face: {} }, up).joints;
    return pose(p, add(j, breathB(l)), { mouth: { ew: 0.3 * (1 - up), smile: 0.3 * up }, eyeOpenL: 0.75, eyeOpenR: 0.75, lookY: -0.6 * reach - 0.2 * up, lookX: -0.4 * up, browL: 0.3, browR: 0.3, browUp: -0.1 }, 0, sitRoot);
  },
  say_aah: (l, d, p) => {
    // (Task 13, scene 8a) sitting, the mouth opened wide for Mithu's mirror, eyes rolled down at it
    const k = sm(0, Math.min(0.5, 0.3 * d), l);
    return pose(
      p,
      add(SIT_POSE.joints, breathB(l), scale({ neck: [-0.12, 0, 0], head: [-0.3, 0, 0], earL: [0, 0, 0.12], earR: [0, 0, -0.12] }, k)),
      { mouth: { yawn: 0.85 * k, o: 0.3 * k }, mouthOpen: 0.95 * k, eyeOpenL: 0.85, eyeOpenR: 0.85, lookY: -0.7 * k, browUp: 0.45 * k, squash: -0.1 * k },
      0,
      sitRoot,
    );
  },
  sip: (l, d, p) => {
    // sitting, the cup raised to his lips; a sip and a swallow
    const k = sm(0, 0.35 * d, l);
    const j = mixPose({ joints: SIT_HOLD_J, face: {} }, { joints: hoofToMouth('sip'), face: {} }, k).joints;
    return pose(p, j, { mouth: { o: 0.7 * k }, mouthOpen: 0.08 * k, cheekPuff: 0.5 * sm(0.5 * d, 0.8 * d, l), eyeOpenL: 1 - 0.7 * k, eyeOpenR: 1 - 0.7 * k, browUp: 0.3 }, 0, sitRoot);
  },
};

// ============================================================================================ Munni

const breathM = (l: number): J => ({ spine: [0.012 * Math.sin(l * 2.3), 0, 0], head: [0.015 * Math.sin(l * 2.3 + 0.7), 0, 0] });
const ARMS_DOWN: J = { armL_upper: [0, 0, 0.1], armR_upper: [0, 0, -0.1] };
const MUNNI_FACE = { happy: { mouth: { smile: 1 }, browUp: 0.3, blush: 0.3 } as Partial<FaceControls> };

/** shocked{cheeks}: arm angles putting her hands on her cheeks (fitted against the rig; the right arm mirrors). */
const CHEEK_UPPER: Vec3 = [-1.599, -0.886, 0.492];
const CHEEK_LOWER: Vec3 = [-1.38, 0.366, 0];
/** set_down at its lowest: a deep crouch, the right hand by the right foot (fitted so a held lota's base meets the ground). */
const SET_DOWN_J: J = { spine: [0.95, 0, 0], head: [-0.35, 0, 0], legL_upper: [-1.5, 0, 0], legR_upper: [-1.5, 0, 0], legL_lower: [2.4, 0, 0], legR_lower: [2.4, 0, 0], armR_upper: [-0.45, 0, -0.3], armR_lower: [-0.15, 0, 0], armL_upper: [-0.3, 0, 0.35], armL_lower: [-0.8, 0, 0] };
const SET_DOWN_DROP = 0.229;
/** Where the lota held in her right hand stands at the bottom of set_down, in her root frame (x, y, z; its yaw). */
export const MUNNI_SET_DOWN_LOTA = Object.freeze({ pos: Object.freeze([-0.308, 0.022, -0.005] as Vec3), rotY: 0.044 });

const MUNNI: Record<string, StateFn> = {
  idle: (l, _d, p) => {
    // optional moods (Task 12): p.alarm 0 … 1 eyes go wide (3c "oh no, oh no!"), p.wince 0 … 1 a polite wince (3b)
    const al = (p.alarm ?? 0) * sm(0, 0.5, l);
    const wi = (p.wince ?? 0) * sm(0, 0.35, l);
    const happy = { ...MUNNI_FACE.happy, ...blinkFace(l, 1, 0.4) };
    const j = add(ARMS_DOWN, breathM(l), { head: [-0.1 * al + 0.06 * wi, 0.12 * wi, 0.05 * Math.sin(l * 0.9) * (1 - al) - 0.14 * wi], spine: [-0.06 * al - 0.05 * wi, 0, 0] });
    if (al <= 0 && wi <= 0) return pose(p, j, happy);
    const alarmed: Partial<FaceControls> = { mouth: { o: 0.8 }, mouthOpen: 0.3, eyeOpenL: 1.3, eyeOpenR: 1.3, browL: 0.5, browR: 0.5, browUp: 1, blush: 0.2 };
    const winced: Partial<FaceControls> = { mouth: { smile: 0.45, ew: 0.65 }, mouthOpen: 0.04, eyeOpenL: 0.4, eyeOpenR: 0.55, browL: 0.45, browR: -0.25, browUp: 0.15, blush: 0.45, squash: 0.12 };
    const face = blendPose(blendPose({ joints: {}, face: happy }, { joints: {}, face: winced }, clamp(wi)), { joints: {}, face: alarmed }, clamp(al)).face;
    return pose(p, j, face);
  },
  walk: (l, d, p) => {
    // a skipping walk (skip 0 … 1 adds the hop)
    const skip = p.skip ?? 0.5;
    const ph = (l / (p.stride ?? 0.62)) * TAU;
    const s = Math.sin(ph);
    const lift = (a: number) => Math.max(0, Math.sin(a));
    return pose(
      p,
      add(breathM(l), {
        legL_upper: [-0.45 * s, 0, 0],
        legR_upper: [0.45 * s, 0, 0],
        legL_lower: [0.7 * lift(ph), 0, 0],
        legR_lower: [0.7 * lift(ph + Math.PI), 0, 0],
        armL_upper: [0.4 * s, 0, 0.12],
        armR_upper: [-0.4 * s, 0, -0.12],
        armL_lower: [-0.3, 0, 0],
        armR_lower: [-0.3, 0, 0],
        hips: [0, 0.08 * s, 0],
        spine: [0.05, -0.06 * s, 0],
        head: [-0.03, 0.04 * s, 0],
        braidL: [0.2 * Math.abs(s), 0, 0],
        braidR: [0.2 * Math.abs(s), 0, 0],
      }),
      { ...MUNNI_FACE.happy, ...blinkFace(l, 1, 0.4), mouth: { smile: 1, grin: 0.3 } },
      lin(l, d),
      [0, (0.02 + 0.05 * skip) * Math.abs(Math.sin(ph)), 0],
    );
  },
  splash: (l, d, p) => {
    // swings the lota back, then forward and up: the water flies on the hit (p.hit, a fraction of dur)
    const hit = (p.hit ?? 0.5) * d;
    const back = sm(0, hit * 0.7, l) * (1 - sm(hit * 0.7, hit, l));
    const fwd = sm(hit * 0.7, hit, l) * (1 - sm(hit + 0.3, d, l) * 0.6);
    return pose(
      p,
      add(breathM(l), {
        armR_upper: [0.7 * back - 1.4 * fwd, 0, -0.15],
        armL_upper: [0.5 * back - 1.1 * fwd, 0, 0.15],
        armR_lower: [-0.4, 0, 0],
        armL_lower: [-0.4, 0, 0],
        spine: [0.12 * fwd - 0.06 * back, 0.15 * back - 0.1 * fwd, 0],
        head: [-0.1 * fwd, 0, 0],
        legL_upper: [-0.2 * fwd, 0, 0],
      }),
      { mouth: { grin: 1 }, mouthOpen: 0.3 * fwd, eyeOpenL: 1 - 0.4 * fwd, eyeOpenR: 1 - 0.4 * fwd, browUp: 0.6, blush: 0.4 },
    );
  },
  shocked: (l, d, p) => {
    // a big dramatic double-take: a glance, a glance back, then hands to her cheeks
    // p.cheeks 0 … 1 (optional, Task 12 fix): the hands land flat on her cheeks (angles fitted against the rig)
    const glance = env(l, 0, Math.min(0.5, d * 0.3), 0.4);
    const k = sm(0.15, 0.4, l);
    const jolt = env(l, 0.15, 0.7, 0.3);
    const c = clamp(p.cheeks ?? 0) * k;
    const m3 = (a: Vec3, b: Vec3): Vec3 => [lerp(a[0], b[0], c), lerp(a[1], b[1], c), lerp(a[2], b[2], c)];
    return pose(
      p,
      add(breathM(l), {
        head: [-0.12 * k, 0.4 * glance, 0],
        spine: [-0.08 * k, 0, 0],
        armL_upper: m3([-0.4 * k, 0, 0.1 + 0.4 * k], CHEEK_UPPER),
        armR_upper: m3([-0.4 * k, 0, -0.1 - 0.4 * k], [CHEEK_UPPER[0], -CHEEK_UPPER[1], -CHEEK_UPPER[2]]),
        armL_lower: m3([-1.9 * k, 0, 0], CHEEK_LOWER),
        armR_lower: m3([-1.9 * k, 0, 0], [CHEEK_LOWER[0], -CHEEK_LOWER[1], -CHEEK_LOWER[2]]),
      }),
      { mouth: { o: k }, mouthOpen: 0.55 * k, eyeOpenL: 1 + 0.25 * k, eyeOpenR: 1 + 0.25 * k, browL: 0.6 * k, browR: 0.6 * k, browUp: k, squash: -0.35 * jolt },
      0,
      [0, 0.04 * jolt, 0],
    );
  },
  point: (l, _d, p) => {
    const k = sm(0, 0.3, l);
    return pose(
      p,
      add(breathM(l), ARMS_DOWN, { armR_upper: [-1.45 * k, -0.2 * k, -0.1 * k], armR_lower: [-0.1 * k, 0, 0], head: [0, -0.15 * k, 0], armL_upper: [0, 0, 0.15] }),
      { mouth: { grin: 0.5 }, mouthOpen: 0.15, browL: -0.2, browR: 0.4, browUp: 0.3, ...blinkFace(l, 1, 0.4), lookX: -0.4 * k },
    );
  },
  giggle: (l, _d, p) => {
    const shake = 0.04 * Math.sin(l * 26);
    return pose(
      p,
      add(breathM(l), { head: [0.12, 0.15, 0.2], spine: [0.1, 0, 0.06 + shake], armR_upper: [-0.9, 0, -0.25], armR_lower: [-1.9, 0, 0], armL_upper: [0, 0, 0.1] }),
      { mouth: { grin: 0.85 }, mouthOpen: 0.2 + 0.08 * Math.sin(l * 26), eyeOpenL: 0.12, eyeOpenR: 0.12, browL: 0.35, browR: 0.35, browUp: 0.5, blush: 0.9, squash: 0.2 },
    );
  },
  brush_own_teeth: (l, _d, p) => {
    const w = (TAU * (p.rate ?? 1)) / BEAT;
    const c = Math.cos(w * l);
    const s = Math.sin(w * l);
    return pose(
      p,
      add(breathM(l), { armR_upper: [-0.95 + 0.06 * s, 0, -0.3 + 0.06 * c], armR_lower: [-1.95, 0, 0], handR: [0.1 * c, 0, 0], armL_upper: [0, 0, 0.15], head: [0, 0, 0.03 * s] }),
      { mouth: { grin: 0.9 }, mouthOpen: 0.25 + 0.03 * c, eyeOpenL: 0.9, eyeOpenR: 0.9, browUp: 0.4, blush: 0.3 },
    );
  },
  cheer: (l, _d, p) => {
    const hop = Math.abs(Math.sin((l * Math.PI) / (BEAT * 2)));
    return pose(
      p,
      { head: [-0.15, 0, 0], spine: [-0.1, 0, 0], armL_upper: [0, 0, 2.6 + 0.15 * hop], armR_upper: [0, 0, -2.6 - 0.15 * hop], armL_lower: [0, 0, 0.3], armR_lower: [0, 0, -0.3], braidL: [-0.3 * hop, 0, 0], braidR: [-0.3 * hop, 0, 0] },
      { mouth: { grin: 1 }, mouthOpen: 0.6, eyeOpenL: 1.1, eyeOpenR: 1.1, browUp: 0.8, blush: 0.5, squash: -0.3 * hop },
      0,
      [0, 0.08 * hop, 0],
    );
  },
  lean_to_camera: (l, _d, p) => {
    const k = sm(0, 0.8, l);
    return pose(
      p,
      add(breathM(l), scale({ spine: [0.25, 0, 0], head: [-0.25, 0, 0.08], armL_upper: [-0.3, 0, 0.3], armR_upper: [-0.3, 0, -0.3], armL_lower: [-0.6, 0, 0], armR_lower: [-0.6, 0, 0] }, k)),
      { mouth: { grin: 1 }, mouthOpen: 0.35 * k, ...blinkFace(l, 1.1, 0.4), browUp: 0.7 * k, blush: 0.5 * k },
      0,
      [0, 0, (p.lean ?? 0.18) * k],
    );
  },
  // beyond the spec list: the prop moments
  give: (l, _d, p) => {
    // holds the right hand out (handing Bholu the brush, the cup); p.left 1 (Task 14): the left hand instead
    const k = sm(0, 0.5, l);
    const reach: J = p.left ? { armL_upper: [-1.2, 0.2, -0.05], armL_lower: [-0.25, 0, 0] } : { armR_upper: [-1.2, -0.2, 0.05], armR_lower: [-0.25, 0, 0] };
    return pose(p, add(breathM(l), ARMS_DOWN, scale({ ...reach, spine: [0.08, 0, 0], head: [0.05, 0, 0] }, k)), { mouth: { smile: 1 }, browUp: 0.4, ...blinkFace(l, 1, 0.4) });
  },
  squeeze: (l, d, p) => {
    // both hands in front of her: the tube in the left, squeezed on p.at (a fraction of dur)
    // p.lift (Task 13): raises both arms further, to reach a brush held up high
    const sq = env(l, (p.at ?? 0.5) * d - 0.15, (p.at ?? 0.5) * d + 0.25, 0.4);
    const lift = p.lift ?? 0;
    return pose(
      p,
      add(breathM(l), { armL_upper: [-0.9 - lift, 0, 0.3], armR_upper: [-0.9 - lift, 0, -0.3], armL_lower: [-1.1, 0, 0], armR_lower: [-1.1, 0, 0], handL: [0.2 * sq, 0, 0], head: [0.25, 0, 0] }),
      { mouth: { o: 0.4 * sq, smile: 0.6 }, eyeOpenL: 0.9, eyeOpenR: 0.9, lookY: -0.6, browUp: 0.3 + 0.3 * sq, cheekPuff: 0.3 * sq },
    );
  },
  pour: (l, d, p) => {
    // pours from the lota in her right hand into the cup in her left
    const k = sm(0, 0.3 * d, l) * (1 - sm(0.8 * d, d, l));
    return pose(
      p,
      add(breathM(l), { armR_upper: [-0.9, 0, -0.35], armR_lower: [-0.9, 0, 0], handR: [0, 0, 0.9 * k], armL_upper: [-0.7, 0, 0.25], armL_lower: [-1.1, 0, 0], head: [0.25, 0, 0] }),
      { mouth: { smile: 0.8 }, eyeOpenL: 0.85, eyeOpenR: 0.85, lookY: -0.6, browUp: 0.3 },
    );
  },
  set_down: (l, d, p) => {
    // crouches and sets something down by her right foot: lowest (the hand at the ground) at half its length
    const k = sm(0, 0.4 * d, l) * (1 - sm(0.6 * d, d, l));
    return pose(p, add(breathM(l), scale(SET_DOWN_J, k)), { mouth: { smile: 0.7 }, eyeOpenL: 0.85, eyeOpenR: 0.85, lookY: -0.7 * k, browUp: 0.3 }, 0, [0, -SET_DOWN_DROP * k, 0]);
  },
  // (Task 13) picks something up from by her right foot: the same crouch as set_down (the hand at the ground at
  // half its length)
  pick_up: (l, d, p) => MUNNI.set_down(l, d, p),
  hold_nose: (l, _d, p) => {
    // pinches her nose; p.nod 0 … 1 nods hard
    const nod = (p.nod ?? 0) * 0.22 * Math.sin((l * TAU) / (BEAT * 0.75));
    return pose(
      p,
      add(breathM(l), { armR_upper: [-1.0, 0, -0.2], armR_lower: [-2.0, 0, 0], armL_upper: [0, 0, 0.15], head: [nod, 0, 0] }),
      { mouth: { ew: 1 }, mouthOpen: 0.05, eyeOpenL: 0.4, eyeOpenR: 0.45, browL: -0.6, browR: -0.6, browUp: -0.2, squash: 0.15 },
    );
  },
};

// ============================================================================================ Mithu

const WING_SPREAD = 1.35;
const wings = (spread: number, flap: number): J => ({ wingL: [0, -WING_SPREAD * spread, flap], wingR: [0, WING_SPREAD * spread, -flap] });
const breathP = (l: number): J => ({ body: [0.02 * Math.sin(l * 3.1), 0, 0], head: [0, 0.15 * Math.sin(l * 0.8), 0] });
const MIRROR_DOWN = 2.5;

const MITHU: Record<string, StateFn> = {
  idle: (l, _d, p) => pose(p, add(breathP(l), { tail: [0.05 * Math.sin(l * 2), 0, 0] }), { mouth: { smile: 0.3 }, browUp: 0.2, ...blinkFace(l, 1, 0.9) }),
  fly: (l, d, p) => {
    const f = Math.sin((l * TAU) / 0.16);
    return pose(p, add(wings(1, 0.75 * f), { body: [0.3, 0, 0], head: [-0.25, 0, 0], legL: [0.9, 0, 0], legR: [0.9, 0, 0], tail: [-0.1, 0, 0] }), { mouth: { smile: 0.5 }, browUp: 0.3, ...blinkFace(l, 1, 0.9) }, lin(l, d), [0, 0.02 * f, 0]);
  },
  swoop: (l, d, p) => {
    // a dive and pull-up along an arc from (x, y, z) to (x1, y1, z1), gliding with a few beats
    const k = ease(l, d);
    const dip = (p.dip ?? 0.6) * Math.sin(Math.PI * k);
    const beat = Math.sin((l * TAU) / 0.2) * (1 - env(l, 0.1 * d, 0.8 * d, 0.2));
    return pose(
      p,
      add(wings(1, 0.2 + 0.6 * beat), { body: [0.5 * Math.cos(Math.PI * k), 0, 0.25 * Math.sin(Math.PI * k)], head: [-0.35 * Math.cos(Math.PI * k), 0, 0], legL: [0.9, 0, 0], legR: [0.9, 0, 0], tail: [0.15, 0, 0] }),
      { mouth: { grin: 0.8 }, mouthOpen: 0.3, browUp: 0.5, eyeOpenL: 1.1, eyeOpenR: 1.1 },
      k,
      [0, -dip, 0],
    );
  },
  land: (l, d, p) => {
    // flares the wings, drops in from above and settles (p.y is where he lands)
    const k = ease(l, d);
    const flap = Math.sin((l * TAU) / 0.22) * (1 - k);
    return pose(
      p,
      add(wings(1 - k, 0.6 * flap), { body: [-0.35 * (1 - k), 0, 0], head: [0.15 * (1 - k), 0, 0], legL: [-0.3 * (1 - k), 0, 0], legR: [-0.3 * (1 - k), 0, 0], tail: [0.3 * (1 - k), 0, 0] }),
      { mouth: { smile: 0.5 }, browUp: 0.3, squash: 0.3 * env(l, 0.8 * d, d, 0.4) },
      0,
      [0, (p.from ?? 0.35) * (1 - k), 0],
    );
  },
  talk: (l, _d, p) => {
    const chat = 0.5 + 0.5 * Math.sin(l * 14);
    const gest = Math.sin(l * 1.7);
    return pose(
      p,
      add(breathP(l), { head: [0.06 * Math.sin(l * 7), 0.2 * gest, 0.08 * gest], wingL: [0, -0.5 - 0.3 * gest, 0.4], body: [-0.05, 0, 0] }),
      { mouth: { smile: 0.5 }, mouthOpen: 0.55 * chat, browL: -0.3, browR: 0.3, browUp: 0.3, ...blinkFace(l, 1, 0.9) },
    );
  },
  point: (l, _d, p) => {
    // p.foot 1 (Task 13): points with the tool in his right foot (the datun) instead of the wing
    const k = sm(0, 0.3, l);
    const foot = p.foot ?? 0;
    const jab = foot * 0.12 * Math.max(0, Math.sin((l * TAU) / (BEAT * 2)));
    return pose(p, add(breathP(l), { wingR: [0, 1.1 * k * (1 - foot), -0.25 * k], legR: [(-1.35 - jab) * k * foot, 0, 0.15 * k * foot], wingL: [0, -0.4 * k * foot, 0.4 * k * foot], head: [0.1 * k, -0.2 * k * (1 - foot), 0], body: [(0.1 - 0.25 * foot) * k, 0, 0] }), { mouth: { smile: 0.4 }, mouthOpen: 0.3, browL: -0.4, browR: -0.4, browUp: 0.2, ...blinkFace(l, 1, 0.9) });
  },
  hold_mirror: (l, _d, p) => {
    // the head mirror flipped down over one eye, the little hand mirror held up in his right foot
    // p.hover 1 (Task 13): hovering on beating wings (no perch), bobbing a little
    const k = sm(0, 0.5, l);
    const hv = p.hover ?? 0;
    const f = Math.sin((l * TAU) / 0.16);
    const perched: J = { wingL: [0, -0.4 * k, 0.4 * k] };
    const hovering: J = add(wings(1, 0.75 * f), { legL: [0.9, 0, 0] });
    return pose(
      p,
      add(breathP(l), hv ? hovering : perched, { headMirror: [MIRROR_DOWN * k, 0, 0], head: [0.1 * k, 0, 0.1 * k], legR: [-1.1 * k, 0, 0.2 * k], body: [-0.2 * k, 0, 0.1 * k] }),
      { mouth: { smile: 0.4 }, mouthOpen: 0.15, browL: -0.4 * k, browR: 0.3 * k, browUp: 0.3, eyeOpenL: 1 - 0.3 * k, eyeOpenR: 1.1 },
      0,
      [0, hv * 0.012 * f, 0],
    );
  },
  brush_with_datun: (l, _d, p) => {
    // the datun in his right foot, scrubbing along his beak on the beat
    const s = Math.sin((l * TAU * (p.rate ?? 1)) / BEAT);
    return pose(p, add(breathP(l), { legR: [-1.5, 0, 0.3 + 0.1 * s], head: [0.15, 0.25 * s, 0], body: [-0.25, 0, 0.05], wingL: [0, -0.3, 0.3] }), { mouth: { grin: 0.8 }, mouthOpen: 0.2, eyeOpenL: 0.8, eyeOpenR: 0.8, browUp: 0.4 });
  },
  laugh: (l, _d, p) => {
    const ha = Math.sin(l * TAU * 3.5);
    return pose(p, add(wings(0.25, 0.2 * ha), { head: [-0.3 + 0.08 * ha, 0, 0.1], body: [-0.15 + 0.05 * ha, 0, 0], tail: [0.2 * ha, 0, 0] }), { mouth: { grin: 1 }, mouthOpen: 0.5 + 0.2 * ha, eyeOpenL: 0.1, eyeOpenR: 0.1, browUp: 0.7, blush: 0.5 });
  },
  flap_cheer: (l, _d, p) => {
    const f = Math.sin((l * TAU) / 0.25);
    const hop = Math.abs(Math.sin((l * Math.PI) / (BEAT * 2)));
    return pose(p, add(wings(1, 0.8 * f), { head: [-0.25, 0, 0], body: [-0.15, 0, 0] }), { mouth: { grin: 1 }, mouthOpen: 0.5, eyeOpenL: 1.1, eyeOpenR: 1.1, browUp: 0.8, squash: -0.2 * hop }, 0, [0, 0.06 * hop, 0]);
  },
  // beyond the spec list
  tickle: (l, _d, p) => {
    // leans in with the feather in his beak, wiggling it under Bholu's nose (p.lean 1 … 2: how far he leans down)
    const k = sm(0, 0.5, l);
    const w = Math.sin(l * 18);
    const ln = p.lean ?? 1;
    return pose(p, add(breathP(l), { body: [0.35 * ln * k, 0, 0], neck: [0.2 * ln * k, 0, 0], head: [(0.1 + 0.1 * (ln - 1)) * k, 0.25 * w * k, 0.1 * w * k] }), { mouth: { grin: 0.7 }, eyeOpenL: 0.7, eyeOpenR: 1.0, browL: -0.5, browR: 0.4, browUp: 0.2 });
  },
  tiptoe: (l, d, p) => {
    // (Task 13, scene 6c) sneaking along on the tips of his toes, wings up like a burglar, travelling to x1/y1/z1
    const st = (l * TAU) / (BEAT * 2); // one step per half note: slow and sneaky
    const s = Math.sin(st);
    const up = Math.max(0, Math.sin(st)) * 0.03 + Math.max(0, -Math.sin(st)) * 0.03;
    return pose(
      p,
      add(breathP(l), wings(0.45, 0.5), { legL: [-0.5 * Math.max(0, s), 0, 0], legR: [-0.5 * Math.max(0, -s), 0, 0], body: [0.25, 0, 0.06 * s], head: [-0.1, 0.35 * Math.sin(l * 1.3), 0], tail: [0.2, 0, 0] }),
      { mouth: { smile: 0.6 }, mouthOpen: 0.05, eyeOpenL: 0.75, eyeOpenR: 0.75, browL: -0.45, browR: -0.45, browUp: 0.1, lookX: 0.6 * Math.sin(l * 1.3) },
      lin(l, d),
      [0, up, 0],
    );
  },
  flinch: (l, _d, p) => {
    // (Task 14, scene 12a) wings up over his face against the stink that never comes, peeking
    const k = sm(0, 0.25, l);
    const peek = sm(0.8, 1.4, l);
    return pose(p, add(breathP(l), wings(0.6 * k, 0.9 * k * (1 - 0.5 * peek)), { body: [-0.3 * k, 0, 0], head: [0.2 * k, 0, -0.1 * k] }), { eyeOpenL: 0.1 + 0.6 * peek, eyeOpenR: 0.1, browL: 0.6, browR: 0.6, browUp: -0.2, mouth: { ew: 0.8 }, squash: 0.2 * k });
  },
  tap_foot: (l, _d, p) => {
    // impatient: wings on his hips, one foot tapping on the beat
    const tap = Math.abs(Math.sin((l * Math.PI) / BEAT));
    return pose(p, add(breathP(l), wings(0.35, -0.3), { legL: [-0.35 * tap, 0, 0], head: [0, 0, 0.12] }), { mouth: { ew: 0.4 }, browL: -0.7, browR: -0.7, browUp: -0.2, eyeOpenL: 0.75, eyeOpenR: 0.75 });
  },
};

// ============================================================================================ the fly

const flyWings = (l: number, amp = 0.7): J => {
  const f = Math.sin((l * TAU) / 0.07);
  return { wingL: [0, 0, amp * f], wingR: [0, 0, -amp * f] };
};

const FLY: Record<string, StateFn> = {
  buzz: (l, d, p) => {
    const wob: Vec3 = [0.04 * Math.sin(l * 5.3), 0.03 * Math.sin(l * 7.1), 0.04 * Math.cos(l * 4.4)];
    return pose(p, add(flyWings(l), { body: [0.1 * Math.sin(l * 6), 0, 0.15 * Math.sin(l * 4)] }), { mouth: { smile: 0.4 } }, lin(l, d), wob);
  },
  dizzy_spin: (l, d, p) => {
    // circles round (x, y, z), spinning, going cross-eyed
    const r = p.r ?? 0.12;
    const a = (l * TAU) / 0.6;
    const k = sm(0, 0.5 * d, l);
    return pose(p, add(flyWings(l, 0.5), { body: [0.3 * Math.sin(a), 0, 0.5 * Math.cos(a)] }), { xEyes: 0.6 * k, mouth: { o: 0.5 }, mouthOpen: 0.3, squash: 0.15 * Math.sin(a * 2) }, 0, [r * Math.sin(a), 0.03 * Math.sin(a * 2), r * Math.cos(a) - r], a * 0.5);
  },
  faint_drop: (l, d, p) => {
    // drops like a stone onto the lily pad (y1), flipping belly up, X-eyes; a little bounce on landing
    const k = Math.pow(clamp(l / Math.max(1e-3, d * 0.6)), 2);
    const bounce = 0.03 * Math.sin(Math.PI * clamp((l - 0.6 * d) / (0.2 * d))) * (l > 0.6 * d ? 1 : 0);
    return pose(p, { body: [0, 0, Math.PI * sm(0, 0.5 * d, l)], wingL: [0, 0, 0.4], wingR: [0, 0, -0.4] }, { xEyes: 1, mouth: { o: 0.6 }, mouthOpen: 0.4, squash: 0.4 * sm(0.55 * d, 0.65 * d, l) * (1 - sm(0.7 * d, 0.9 * d, l)) }, k, [0, bounce, 0]);
  },
  wobble_recover: (l, d, p) => {
    // flips back over, shakes it off, lifts off
    const flip = 1 - sm(0, 0.35 * d, l);
    const shake = env(l, 0.3 * d, 0.6 * d, 0.3) * Math.sin(l * 40);
    const lift = sm(0.55 * d, d, l);
    return pose(p, add(flyWings(l, 0.7 * lift), { body: [0.2 * shake, 0.3 * shake, Math.PI * flip] }), { xEyes: flip, mouth: { smile: lift }, eyeOpenL: 0.6 + 0.4 * lift, eyeOpenR: 0.6 + 0.4 * lift }, lift, [0, 0.01 * shake, 0]);
  },
  fly_through: (l, d, p) => pose(p, add(flyWings(l), { body: [0.15, 0, 0.1 * Math.sin(l * 3)] }), { mouth: { smile: 0.8 }, browUp: 0.3 }, lin(l, d), [0, 0.02 * Math.sin(l * 6), 0]),
  land_wiggle: (l, d, p) => {
    // lands (travel to x1/y1/z1 over the first third), wiggles happily
    const k = ease(l, d * 0.33);
    const wig = env(l, 0.3 * d, 0.85 * d, 0.2) * Math.sin(l * 22);
    const off = sm(0.85 * d, d, l);
    return pose(p, add(flyWings(l, 0.6 * (1 - k) + 0.6 * off), { body: [0, 0.4 * wig, 0.15 * wig] }), { mouth: { smile: 1 }, eyeOpenL: 1 - 0.8 * env(l, 0.3 * d, 0.85 * d, 0.2), eyeOpenR: 1 - 0.8 * env(l, 0.3 * d, 0.85 * d, 0.2), blush: 0.6 }, k, [0, 0.05 * off, 0]);
  },
};

// ============================================================================================ ducks and frog

function duckStates(seed: number): Record<string, StateFn> {
  const ph = seed * 1.7;
  const paddle: StateFn = (l, d, p) => {
    const b = Math.sin(l * 2.2 + ph);
    return pose(p, { body: [0.03 * b, 0, 0.03 * Math.sin(l * 1.1 + ph)], neck: [0.06 * Math.sin(l * 1.6 + ph), 0, 0], head: [0.05 * Math.sin(l * 2.4 + ph), 0.2 * Math.sin(l * 0.7 + ph), 0], tail: [0, 0.3 * Math.sin(l * 3 + ph), 0] }, { mouth: { smile: 0.3 }, ...blinkFace(l, 1, ph) }, lin(l, d), [0, 0.005 * b, 0]);
  };
  return {
    paddle,
    flee: (l, d, p) => {
      // flaps off across the water in a panic, quacking
      const k = ease(l, d);
      const q = 0.5 + 0.5 * Math.sin(l * 20 + ph);
      return pose(p, { body: [-0.25, 0, 0.1 * Math.sin(l * 12 + ph)], neck: [0.35, 0, 0], head: [-0.3, 0, 0], tail: [-0.3, 0.5 * Math.sin(l * 15), 0] }, { mouthOpen: 0.7 * q, eyeOpenL: 1.25, eyeOpenR: 1.25, browL: 0.7, browR: 0.7, browUp: 0.8 }, k, [0, 0.03 * Math.abs(Math.sin(l * 9 + ph)), 0]);
    },
    return: (l, d, p) => {
      const r = paddle(l, d, p);
      return { ...r, root: rootOf(p, ease(l, d), [0, 0.005 * Math.sin(l * 2.2 + ph), 0]), face: { ...r.face, mouth: { smile: 0.8 }, browUp: 0.3 } };
    },
  };
}

const FROG: Record<string, StateFn> = {
  idle: (l, _d, p) => pose(p, { body: [0.02 * Math.sin(l * 2.6), 0, 0] }, { squash: 0.08 * Math.sin(l * 2.6), mouth: { smile: 0.5 }, ...blinkFace(l, 1, 2.1) }),
  paddle: (l, d, p) => {
    const kick = Math.sin(l * 4);
    return pose(p, { legL: [0.6 * kick, 0, 0], legR: [-0.6 * kick, 0, 0], armL: [0.3 * kick, 0, 0], armR: [-0.3 * kick, 0, 0], body: [0.15, 0, 0] }, { mouth: { smile: 0.4 } }, lin(l, d), [0, -0.02, 0]);
  },
  hold_nose_dive: (l, d, p) => {
    // pinches its nose, cheeks puffed, hops up and dives in (p.depth below its pad)
    const pinch = sm(0, 0.25 * d, l);
    const k = sm(0.4 * d, 0.9 * d, l);
    const arc = Math.sin(Math.PI * k);
    return pose(
      p,
      { armR: [-1.8 * pinch, 0, -0.6 * pinch], body: [1.2 * k, 0, 0], legL: [0.8 * arc, 0, 0], legR: [0.8 * arc, 0, 0], head: [-0.2 * pinch, 0, 0] },
      { mouth: { ew: pinch }, cheekPuff: pinch, eyeOpenL: 1 - 0.85 * pinch, eyeOpenR: 1 - 0.85 * pinch, browL: -0.5, browR: -0.5, squash: 0.3 * pinch * (1 - k) },
      k,
      [0, 0.12 * arc - (p.depth ?? 0.15) * sm(0.6, 1, k), 0.06 * k],
    );
  },
  return: (l, d, p) => {
    // pops back up onto its lily pad, happy
    const k = ease(l, d * 0.5);
    const pop = env(l, 0.3 * d, 0.7 * d, 0.3);
    return pose(p, { body: [0.3 * (1 - k), 0, 0] }, { mouth: { smile: 1 }, squash: -0.3 * pop, eyeOpenL: 1.1, eyeOpenR: 1.1, browUp: 0.5 }, 0, [0, -(p.depth ?? 0.15) * (1 - k) + 0.05 * pop, 0]);
  },
};

// ============================================================================================ the table

/** A deep copy of a pose: no arrays or objects shared with module constants (SIT_POSE, the expressions…). */
export function clonePose(p: Pose): Pose {
  const joints: J = {};
  for (const [n, v] of Object.entries(p.joints)) joints[n] = [v[0], v[1], v[2]];
  const out: Pose = { joints, face: { ...p.face, ...(p.face.mouth ? { mouth: { ...p.face.mouth } } : {}) } };
  if (p.root) out.root = { pos: [p.root.pos[0], p.root.pos[1], p.root.pos[2]], rotY: p.root.rotY };
  return out;
}

/** Every state, wrapped so each call returns a fresh pose. */
const fresh = (table: Record<string, StateFn>): Record<string, StateFn> =>
  Object.freeze(Object.fromEntries(Object.entries(table).map(([n, fn]) => [n, (l: number, d: number, p: Params) => clonePose(fn(l, d, p))])));

export const STATES: Record<Who, Record<string, StateFn>> = Object.freeze({
  bholu: fresh(BHOLU),
  munni: fresh(MUNNI),
  mithu: fresh(MITHU),
  fly: fresh(FLY),
  duck0: fresh(duckStates(0)),
  duck1: fresh(duckStates(1)),
  duck2: fresh(duckStates(2)),
  frog: fresh(FROG),
});
