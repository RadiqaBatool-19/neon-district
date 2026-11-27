// THE RIDE: where the camel is at film time t. A pure function of t, so any seek lands on the exact same frame.
// World: the street runs along x, the camel walks toward -x (screen left), y up, z toward the lens side of the street.
import { BEAT, CUE, DUR, TAIL, walkFactor } from './score';

export const START_X = 18; // where the camel enters
export const LANE_Z = 0.3; // walking line across the street
const DT = 1 / 240;
const N = Math.ceil((DUR + TAIL + 2) / DT) + 2;
const dist = new Float32Array(N);
for (let i = 1; i < N; i++) dist[i] = dist[i - 1] + walkFactor((i - 0.5) * DT) * DT;
const ARRIVE = dist[Math.round(CUE.arrive / DT)];
/** top walking speed (m/s), chosen so the first walk ends exactly at x = 0 */
export const VMAX = START_X / ARRIVE;

const distAt = (t: number) => {
  const f = Math.min(N - 1.001, Math.max(0, t / DT));
  const i = Math.floor(f);
  return dist[i] + (dist[i + 1] - dist[i]) * (f - i);
};

export interface CamelState {
  x: number;
  z: number;
  speed: number; // m/s
  w: number; // walk factor 0..1
  phase: number; // gait cycle phase in cycles (one cycle = two beats; left pair lands at whole numbers)
  stride: number; // metres travelled per cycle at this moment
}

export function camelAt(t: number, out: CamelState = { x: 0, z: 0, speed: 0, w: 0, phase: 0, stride: 0 }) {
  const w = walkFactor(t);
  out.w = w;
  out.x = START_X - VMAX * distAt(t);
  out.z = LANE_Z;
  out.speed = VMAX * w;
  out.phase = t / (2 * BEAT);
  out.stride = out.speed * 2 * BEAT;
  return out;
}
