// FILM: the shot list. Cuts fall on bar lines (or on a beat), moves breathe with the phrase, the lens kicks on the big drum strokes.
import * as THREE from 'three';
import { BAR, BEAT, env } from './score';
import { camelAt } from './path';
import { lerp, noise1, smoother, V3 } from './util';

export interface Shot {
  name: string;
  t0: number;
  t1: number;
}
export const SHOTS: Shot[] = [
  { name: 'Dawn street', t0: 0, t1: BAR * 2 },
  { name: 'The camel', t0: BAR * 2, t1: BAR * 4 },
  { name: 'Into the chowk', t0: BAR * 4, t1: BAR * 6 },
  { name: 'The pour', t0: BAR * 6, t1: BAR * 7 },
  { name: 'From height', t0: BAR * 7, t1: BAR * 8 + BEAT },
  { name: 'Chai for everyone', t0: BAR * 8 + BEAT, t1: BAR * 10 },
  { name: 'On his way', t0: BAR * 10, t1: BAR * 12 + 3 },
];

export interface View {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  focus: THREE.Vector3; // what is sharp
  bokeh: number; // 0 = everything sharp
  shot: number;
}

const cs = { x: 0, z: 0, speed: 0, w: 0, phase: 0, stride: 0 };
const v: View = { pos: V3(), target: V3(), fov: 35, focus: V3(), bokeh: 0, shot: 0 };

/** Where the camera is at film time t. `anchors` are live points from the scene (the pour, the chaiwala's face). */
export function view(t: number, anchors: { cup: THREE.Vector3; face: THREE.Vector3 }): View {
  const i = Math.max(0, SHOTS.findIndex((s) => t >= s.t0 && t < s.t1));
  const s = SHOTS[i] ?? SHOTS[SHOTS.length - 1];
  const k = smoother(s.t0, s.t1, t); // eased progress through the shot
  const lin = (t - s.t0) / (s.t1 - s.t0);
  const cx = camelAt(t, cs).x;
  v.shot = i;
  switch (i) {
    case 0: {
      // low on the street, looking down it into the sunrise; the camel appears out of the glow
      v.pos.set(lerp(-5.2, -3.4, k), lerp(1.25, 1.5, k), lerp(4.3, 3.7, k));
      v.target.set(16, lerp(2.9, 2.5, k), lerp(-1.8, -1.2, k));
      v.fov = 38;
      v.focus.set(8, 1.5, -2);
      v.bokeh = 0.6;
      break;
    }
    case 1: {
      // tracking beside it; the melody trails behind in the air
      v.pos.set(cx + 1.6 - lin * 0.6, 2.15, 9.8 - lin * 0.4);
      v.target.set(cx + 1.0, 1.95, 0.3);
      v.fov = 34;
      v.focus.set(cx, 2.4, 0.3);
      v.bokeh = 1.2;
      break;
    }
    case 2: {
      // three-quarter front, low: it walks into the chowk, the pigeons go up
      v.pos.set(lerp(-5.4, -4.4, k), lerp(1.95, 2.1, k), lerp(5.8, 5.1, k));
      v.target.set(lerp(cx, 0, 0.5) + 0.6, 1.9, 0.5);
      v.fov = 36;
      v.focus.set(cx, 2.0, 0.3);
      v.bokeh = 1.0;
      break;
    }
    case 3: {
      // close on the pour
      v.pos.set(lerp(0.75, 0.55, k), lerp(2.85, 2.95, k), lerp(2.55, 2.75, k)); // in front, between the canopy poles
      v.target.copy(anchors.cup).add(V3(0, 0.3, 0));
      v.fov = 30;
      v.focus.copy(anchors.cup);
      v.bokeh = 3.0;
      break;
    }
    case 4: {
      // from below: the stream from height against the sky
      v.pos.set(lerp(1.05, 0.9, k), lerp(2.15, 2.1, k), lerp(2.9, 3.15, k));
      v.target.set(0.45, lerp(2.95, 3.05, k), 0.4);
      v.fov = 38;
      v.focus.copy(anchors.cup);
      v.bokeh = 2.0;
      break;
    }
    case 5: {
      // the crowd gets its chai
      v.pos.set(lerp(3.9, 2.5, k), lerp(1.75, 1.9, k), lerp(6.5, 6.9, k));
      v.target.set(lerp(0.4, 0.1, k), 1.75, 1.0);
      v.fov = 36;
      v.focus.set(0.2, 1.8, 1.1);
      v.bokeh = 1.2;
      break;
    }
    default: {
      // crane up and back as he rides on down the street
      const c = smoother(s.t0, s.t0 + 5.5, t);
      v.pos.set(lerp(1.6, 7.5, c), lerp(2.2, 8.8, c), lerp(7.5, 12.5, c));
      v.target.set(lerp(0.2, cx - 1.0, c), lerp(2.2, 2.6, c), 0.3);
      v.fov = 38;
      v.focus.set(cx, 2.4, 0.3);
      v.bokeh = lerp(1.0, 0.3, c);
    }
  }
  // the hand on the camera: a slow drift, and a kick on the big strokes
  const kick = env('tabla', t, 0.09, (e) => e.k === 'dha') * 0.012;
  v.pos.x += noise1(t * 0.35, 1) * 0.04 + noise1(t * 9, 4) * kick;
  v.pos.y += noise1(t * 0.3, 2) * 0.03 + noise1(t * 9, 5) * kick;
  v.target.y += noise1(t * 0.25, 3) * 0.02;
  return v;
}

export const shotAt = (t: number) => Math.max(0, SHOTS.findIndex((s) => t >= s.t0 && t < s.t1));
