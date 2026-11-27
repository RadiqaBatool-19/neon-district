// CROWD: the people of the bazaar, turned-and-painted dolls.
// Shopkeepers roll their shutters up on the beat and one sweeps his front; customers drift into the chowk while the camel comes,
// watch the pour, clap on the last one, then queue up one by one and take a glass on each clink; a kid runs beside the camel
// and gets the last glass; an old man on a charpai follows it all with his eyes. Every position is a pure function of t.
import * as THREE from 'three';
import { BEAT, CUE, POURS, SERVES, env } from './score';
import { camelAt } from './path';
import { PAL, felt } from './look';
import { clamp, mesh, noise1, rng, sm, V3 } from './util';

interface ArmPose {
  pitch: number; // negative raises forward
  roll: number; // positive lifts sideways (outward)
  elbow: number; // bend, positive folds the forearm forward/up
}
interface Pose {
  walk: number; // 0..1 how much the legs swing
  phase: number; // gait phase (cycles)
  sit: number; // 0 stand .. 1 sitting
  armR: ArmPose;
  armL: ArmPose;
  headYaw: number;
  headPitch: number;
  bob: number;
}
export interface Person {
  group: THREE.Group;
  cup: THREE.Object3D;
  pose(p: Pose): void;
}

const SKINS = ['#b97a55', '#a86a48', '#c98d64', '#8f5a3c', '#d7a07a', '#9a6444'];
const CLOTH = ['#e6dcc6', '#c9d9e4', '#7f9fb5', '#d98c5f', '#5f8f6f', '#b5a0c8', '#e8c27a', '#9a3f3f', '#4f6f9f', '#f0e8d8', '#c45a7a', '#3f7f7f'];
const DUPATTA = ['#e0457b', '#f2b233', '#2fa38f', '#7a4ac9', '#e8662f', '#3f8fd9'];

function makePerson(seed: number, o: { kid?: boolean; woman?: boolean; cap?: 'topi' | 'hair' | 'pakol' | 'turban'; color?: string } = {}): Person {
  const R = rng(seed);
  const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
  const g = new THREE.Group();
  const s = (o.kid ? 0.62 : 0.9 + R() * 0.14) * (o.woman ? 0.95 : 1);
  const root = new THREE.Group();
  root.scale.setScalar(s);
  g.add(root);
  const skin = felt(pick(SKINS), 0.75);
  const clothC = o.color ?? pick(CLOTH);
  const cloth = felt(clothC, 0.9);
  const trousers = felt(o.woman ? pick(CLOTH) : clothC, 0.9);
  const shoe = felt(pick(['#3a2418', '#5a3220', '#1f1a18', '#7a4a2a']), 0.7);

  const hips = new THREE.Group();
  hips.position.y = 0.86;
  root.add(hips);
  const legs: { hip: THREE.Group; knee: THREE.Group }[] = [];
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(sx * 0.085, 0, 0);
    hips.add(hip);
    hip.add(mesh(new THREE.CapsuleGeometry(0.07, 0.36, 5, 10).translate(0, -0.2, 0), trousers));
    const knee = new THREE.Group();
    knee.position.y = -0.42;
    hip.add(knee);
    knee.add(mesh(new THREE.CapsuleGeometry(0.055, 0.34, 5, 10).translate(0, -0.19, 0), trousers));
    const foot = mesh(new THREE.SphereGeometry(0.05, 10, 8).scale(1, 0.6, 1.9), shoe);
    foot.position.set(0, -0.41, 0.04);
    knee.add(foot);
    legs.push({ hip, knee });
  }
  const torso = new THREE.Group();
  torso.position.y = 0.86;
  root.add(torso);
  // kameez: long shirt flaring to the knees
  const kam = mesh(
    new THREE.LatheGeometry(
      [[0.0, -0.4], [0.23, -0.42], [0.2, -0.1], [0.18, 0.15], [0.19, 0.36], [0.15, 0.46], [0.06, 0.5], [0, 0.5]].map(([r, y]) => new THREE.Vector2(r, y)),
      20,
    ).scale(1, 1, 0.8),
    cloth,
  );
  torso.add(kam);
  const head = new THREE.Group();
  head.position.y = 0.62;
  torso.add(head);
  head.add(mesh(new THREE.SphereGeometry(0.105, 18, 14).scale(1, 1.1, 1.05), skin));
  const nose = mesh(new THREE.SphereGeometry(0.022, 8, 6), skin);
  nose.position.set(0, -0.005, 0.105);
  head.add(nose);
  const eyeM = felt('#141010', 0.3);
  for (const sx of [-1, 1]) {
    const e = mesh(new THREE.SphereGeometry(0.013, 8, 6), eyeM, false);
    e.position.set(sx * 0.038, 0.025, 0.094);
    head.add(e);
  }
  const hairM = felt(o.kid ? '#1a1412' : pick(['#1a1412', '#2a2220', '#6a6a6a', '#d8d4cc']), 0.9);
  if (o.woman) {
    const dup = felt(pick(DUPATTA), 0.95);
    const hood = mesh(new THREE.SphereGeometry(0.122, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), dup);
    hood.position.y = 0.01;
    hood.rotation.x = -0.25;
    head.add(hood);
    const drape = mesh(new THREE.BoxGeometry(0.34, 0.55, 0.02), dup);
    drape.position.set(0, -0.25, -0.14);
    drape.rotation.x = 0.12;
    head.add(drape);
    const braidHair = mesh(new THREE.SphereGeometry(0.1, 12, 8), hairM);
    braidHair.position.set(0, 0.02, -0.03);
    head.add(braidHair);
  } else {
    const cap = o.cap ?? pick(['topi', 'hair', 'hair', 'pakol', 'turban'] as const);
    if (cap === 'hair' || o.kid) {
      const h = mesh(new THREE.SphereGeometry(0.112, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairM);
      h.rotation.x = -0.3;
      head.add(h);
    } else if (cap === 'topi') {
      const t = mesh(new THREE.CylinderGeometry(0.1, 0.105, 0.07, 18), felt('#f4f0e6', 0.95));
      t.position.y = 0.09;
      head.add(t);
    } else if (cap === 'pakol') {
      const t = mesh(new THREE.TorusGeometry(0.09, 0.035, 8, 18).rotateX(Math.PI / 2), felt('#a08a6a', 0.95));
      t.position.y = 0.1;
      const top = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 18), felt('#a08a6a', 0.95));
      top.position.y = 0.13;
      head.add(t, top);
    } else {
      const tc = pick(['#f2ebdb', '#d9a441', '#6a8fb0', '#b04a3a']);
      for (let i = 0; i < 3; i++) {
        const t = mesh(new THREE.TorusGeometry(0.1 - i * 0.01, 0.036, 8, 20).rotateX(Math.PI / 2), felt(tc, 0.95));
        t.position.y = 0.08 + i * 0.03;
        t.rotation.z = (i % 2 ? 1 : -1) * 0.1;
        head.add(t);
      }
    }
    if (!o.kid && R() < 0.45) {
      const beard = mesh(new THREE.SphereGeometry(0.075, 12, 10).scale(1, 0.9, 0.7), felt(R() < 0.4 ? '#e8e4da' : '#1f1a18', 0.95));
      beard.position.set(0, -0.07, 0.05);
      head.add(beard);
    }
  }
  const arms: { sh: THREE.Group; el: THREE.Group }[] = [];
  let cup: THREE.Object3D = new THREE.Object3D();
  for (const sx of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(sx * 0.19, 0.42, 0);
    torso.add(sh);
    sh.add(mesh(new THREE.CapsuleGeometry(0.05, 0.24, 5, 10).translate(0, -0.14, 0), cloth));
    const el = new THREE.Group();
    el.position.y = -0.29;
    sh.add(el);
    el.add(mesh(new THREE.CapsuleGeometry(0.042, 0.2, 5, 10).translate(0, -0.12, 0), sx < 0 ? cloth : cloth));
    const hand = mesh(new THREE.SphereGeometry(0.042, 10, 8), skin);
    hand.position.y = -0.27;
    el.add(hand);
    if (sx < 0) {
      // right hand can hold a glass of chai
      const c = new THREE.Group();
      c.position.set(0, -0.28, 0.05);
      c.rotation.x = Math.PI / 2;
      const gl = mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.1, 12), new THREE.MeshStandardMaterial({ color: '#f5e8c8', roughness: 0.1, transparent: true, opacity: 0.5 }), false);
      const tea = mesh(new THREE.CylinderGeometry(0.035, 0.027, 0.075, 12), felt(PAL.chai, 0.4), false);
      tea.position.y = -0.01;
      c.add(gl, tea);
      c.visible = false;
      el.add(c);
      cup = c;
    }
    arms.push({ sh, el });
  }

  function pose(p: Pose) {
    const sw = Math.sin(p.phase * Math.PI * 2);
    const sitHip = -Math.PI / 2 * p.sit;
    legs.forEach((l, i) => {
      const k = i ? 1 : -1;
      l.hip.rotation.x = sitHip + k * sw * 0.45 * p.walk;
      const lift = Math.max(0, Math.sin(p.phase * Math.PI * 2 + (i ? 0 : Math.PI) + 0.6));
      l.knee.rotation.x = Math.PI / 2 * p.sit + lift * 0.7 * p.walk;
    });
    const sitDrop = 0.42 * p.sit;
    hips.position.y = 0.86 - sitDrop + Math.abs(Math.cos(p.phase * Math.PI * 2)) * 0.03 * p.walk + p.bob;
    torso.position.y = hips.position.y;
    torso.rotation.x = 0.04 * p.walk;
    const ap = [p.armR, p.armL];
    arms.forEach((a, i) => {
      const k = i ? -1 : 1;
      a.sh.rotation.x = ap[i].pitch + k * sw * 0.35 * p.walk;
      a.sh.rotation.z = (i ? 1 : -1) * (0.08 + ap[i].roll);
      a.el.rotation.x = -ap[i].elbow - 0.15 - 0.2 * p.walk;
    });
    head.rotation.set(p.headPitch, p.headYaw, 0);
  }
  return { group: g, cup, pose };
}

const rest = (): ArmPose => ({ pitch: 0, roll: 0, elbow: 0 });
const P0 = (): Pose => ({ walk: 0, phase: 0, sit: 0, armR: rest(), armL: rest(), headYaw: 0, headPitch: 0, bob: 0 });

export interface Crowd {
  group: THREE.Group;
  update(t: number): void;
}

export function buildCrowd(shopX: number[], shutterT: number[]): Crowd {
  const group = new THREE.Group();
  group.name = 'crowd';
  const cs = { x: 0, z: 0, speed: 0, w: 0, phase: 0, stride: 0 };
  const HAND = V3(0.15, 0, 1.05); // where the glasses are handed down
  const actors: { p: Person; f: (t: number, P: Pose, o: THREE.Object3D) => void }[] = [];
  const add = (p: Person, f: (t: number, P: Pose, o: THREE.Object3D) => void) => {
    group.add(p.group);
    actors.push({ p, f });
  };
  /** yaw so the person faces from (x,z) toward (tx,tz) */
  const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
  /** walk from a to b between t0 and t1 (smoothly), returns walk weight */
  const walkSeg = (o: THREE.Object3D, P: Pose, t: number, t0: number, t1: number, a: THREE.Vector3, b: THREE.Vector3) => {
    const k = sm(t0, t1, t);
    o.position.lerpVectors(a, b, k);
    const moving = t > t0 && t < t1 ? Math.min(1, Math.sin(Math.PI * clamp((t - t0) / (t1 - t0))) * 2) : 0;
    P.walk = Math.max(P.walk, moving);
    P.phase = t / (2 * BEAT) * 2;
    if (moving > 0.05) o.rotation.y = face(a.x, a.z, b.x, b.z);
    return moving;
  };

  // ---- shopkeepers at the shops that open on the beat ----
  shopX.forEach((x, i) => {
    const p = makePerson(100 + i, { cap: i % 2 ? 'topi' : 'hair' });
    const home = V3(x + (i % 2 ? 0.9 : -0.9), 0.16, -4.3);
    add(p, (t, P, o) => {
      o.position.copy(home);
      o.rotation.y = 0;
      const t0 = shutterT[i];
      // reach up and push the shutter, then stand watching the street
      const up = sm(t0 - 0.35, t0, t) * (1 - sm(t0 + 0.55, t0 + 0.9, t));
      P.armR = { pitch: -2.6 * up, roll: 0.2 * up, elbow: 0.3 * up };
      P.armL = { pitch: -2.5 * up, roll: 0.2 * up, elbow: 0.3 * up };
      const cx = camelAt(t, cs).x;
      P.headYaw = clamp(face(home.x, home.z, cx, 0.3) * 0.6, -0.9, 0.9) * sm(t0 + 1, t0 + 2, t);
      if (i === 0 && t > t0 + 1) {
        // sweeping the shop front, broom strokes on the beat
        const st = Math.sin((t / BEAT) * Math.PI);
        P.armR = { pitch: -0.6, roll: 0.1 + st * 0.25, elbow: 0.4 };
        P.armL = { pitch: -0.5, roll: -0.1 + st * 0.25, elbow: 0.5 };
        o.rotation.y = 0.6;
        P.headPitch = 0.25;
      }
      // a little greeting when the chaiwala waves (bar 3)
      if (i === 2) {
        const g = sm(7.4, 7.8, t) * (1 - sm(9, 9.5, t));
        if (g > 0) P.armR = { pitch: -2.4 * g, roll: 0.4 * g, elbow: 0.4 + 0.3 * Math.sin(t * 10) * g };
      }
    });
    if (i === 0) {
      const broom = new THREE.Group();
      const stick = mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.0, 6), felt('#b98a50'));
      stick.position.y = 0.5;
      const bristle = mesh(new THREE.ConeGeometry(0.1, 0.35, 10), felt('#d8c08a'));
      bristle.position.y = 0.05;
      broom.add(stick, bristle);
      group.add(broom);
      actors.push({
        p: { group: broom, cup: new THREE.Object3D(), pose: () => undefined },
        f: (t, _P, o) => {
          const t0 = shutterT[0];
          o.visible = t > t0 + 1;
          const st = Math.sin((t / BEAT) * Math.PI);
          o.position.set(home.x + 0.35 + st * 0.25, 0.16, home.z + 0.45);
          o.rotation.set(0.35, 0, -0.5 + st * 0.3);
        },
      });
    }
  });

  // ---- customers: gather, watch, clap, queue, take a glass, sip ----
  // they come out of the chowk on the far side of the camera's line, so nobody walks across the lens
  const spots = [V3(-0.9, 0, 1.9), V3(1.6, 0, 2.0), V3(-0.2, 0, 2.6), V3(0.9, 0, 2.7), V3(2.4, 0, 1.6), V3(2.0, 0, 2.8)];
  const from = [V3(1, 0, 12.5), V3(8, 0, 11), V3(3, 0, 12.5), V3(10, 0, 8), V3(13, 0, 4), V3(5, 0, 12.5)];
  const arrive = [9.5, 10.5, 11.5, 12.5, 13.5, 14.2];
  const kinds: { woman?: boolean; cap?: 'topi' | 'hair' | 'pakol' | 'turban'; color?: string }[] = [
    { cap: 'pakol', color: '#7f9fb5' },
    { woman: true },
    { cap: 'turban', color: '#e6dcc6' },
    { cap: 'hair', color: '#d98c5f' },
    { woman: true },
    { cap: 'topi', color: '#5f8f6f' },
  ];
  // who gets which glass: customers 0, 1, 2, and the kid (handled below) gets the last one
  const served = [0, 1, 2];
  spots.forEach((spot, i) => {
    const p = makePerson(200 + i, kinds[i]);
    add(p, (t, P, o) => {
      const dur = from[i].distanceTo(spot) / 1.3;
      o.visible = t > arrive[i] - dur;
      walkSeg(o, P, t, arrive[i] - dur, arrive[i], from[i], spot);
      if (t >= arrive[i]) o.rotation.y = face(spot.x, spot.z, HAND.x, 0.2);
      // clap on the eighths around the last pour
      const tp = POURS[POURS.length - 1];
      const clap = sm(tp - 0.05, tp + 0.1, t) * (1 - sm(tp + 1.6, tp + 1.9, t));
      if (clap > 0) {
        const c = Math.abs(Math.sin(((t - tp) / (BEAT / 2)) * Math.PI));
        P.armR = { pitch: -1.2 * clap, roll: -0.35 * c * clap, elbow: 1.2 * clap };
        P.armL = { pitch: -1.2 * clap, roll: -0.35 * c * clap, elbow: 1.2 * clap };
      }
      // lean in on every pour, a nod on the drums
      P.headPitch = -0.25 * env('pour', t, 0.4) + 0.05 * env('tabla', t, 0.12);
      const k = served.indexOf(i);
      if (k >= 0) {
        const ts = SERVES[k];
        const h = V3(HAND.x + (k % 2 ? 0.17 : -0.15), 0, HAND.z);
        // step up, reach, take, step back
        const inW = walkSeg(o, P, t, ts - 1.1, ts - 0.35, spot, h);
        const back = t > ts + 0.25 ? walkSeg(o, P, t, ts + 0.25, ts + 1.1, h, spot) : 0;
        if (t > ts - 1.1 && t < ts + 1.1 && inW < 0.05 && back < 0.05) o.rotation.y = face(o.position.x, o.position.z, HAND.x, 0.2);
        const reach = sm(ts - 0.45, ts - 0.1, t) * (1 - sm(ts + 0.15, ts + 0.45, t));
        P.armR = { pitch: -2.5 * reach, roll: 0, elbow: 0.15 * reach };
        P.headPitch -= 0.45 * reach;
        p.cup.visible = t > ts;
        if (t > ts + 1.1) {
          // hold the glass, blow on it, sip
          const sip = Math.max(0, Math.sin((t - ts) * 1.3)) ** 6;
          P.armR = { pitch: -0.9 - 0.6 * sip, roll: 0, elbow: 1.3 + 0.6 * sip };
          P.headPitch = 0.1 + 0.15 * sip;
          o.rotation.y = face(spot.x, spot.z, HAND.x, 0.2) + 0.4 * (i % 2 ? 1 : -1);
        }
      }
      if (t > CUE.leave) {
        // watch it go
        const cx = camelAt(t, cs).x;
        P.headYaw = clamp((face(o.position.x, o.position.z, cx, 0.3) - o.rotation.y) * 0.7, -1, 1);
      }
    });
  });

  // ---- the kid: runs beside the camel, bounces on the pours, gets the last glass ----
  {
    const p = makePerson(301, { kid: true, color: '#e8c27a' });
    const kidSpot = V3(0.9, 0, 1.6);
    add(p, (t, P, o) => {
      const tRun0 = 5.5;
      const cx = camelAt(t, cs).x;
      if (t < CUE.arrive - 0.6) {
        const runX = cx - 1.6 + Math.sin(t * 1.3) * 0.4;
        o.position.set(Math.max(runX, kidSpot.x), 0, kidSpot.z + 0.4 * Math.sin(t * 0.9));
        o.rotation.y = -Math.PI / 2;
        const moving = sm(tRun0 - 0.5, tRun0, t) * (cx - 1.6 > kidSpot.x ? 1 : 0);
        P.walk = moving;
        P.phase = (t / BEAT) * 1.0;
        P.bob = moving * Math.abs(Math.sin((t / BEAT) * Math.PI)) * 0.06;
        P.armR = { pitch: 0.4 * Math.sin((t / BEAT) * Math.PI) * moving, roll: 0, elbow: 0.8 * moving };
        P.armL = { pitch: -0.4 * Math.sin((t / BEAT) * Math.PI) * moving, roll: 0, elbow: 0.8 * moving };
        o.visible = t > 4.5;
      } else {
        o.visible = true;
        o.position.copy(kidSpot);
        o.rotation.y = face(kidSpot.x, kidSpot.z, HAND.x, 0);
        // hop on every pour
        P.bob = env('pour', t, 0.18) * 0.12;
        P.armR = { pitch: -2.4 * env('pour', t, 0.3), roll: 0.3, elbow: 0.2 };
        P.headPitch = -0.35;
        const ts = SERVES[3];
        const h = V3(HAND.x + 0.17, 0, HAND.z + 0.1);
        walkSeg(o, P, t, ts - 0.6, ts - 0.25, kidSpot, h);
        if (t > ts + 0.3) walkSeg(o, P, t, ts + 0.3, ts + 1.0, h, kidSpot);
        const reach = sm(ts - 0.4, ts - 0.1, t) * (1 - sm(ts + 0.2, ts + 0.5, t));
        if (t > ts - 0.6) P.armR = { pitch: -2.9 * reach, roll: 0, elbow: 0.1 };
        p.cup.visible = t > ts;
        if (t > ts + 1.0) {
          P.armR = { pitch: -1.0, roll: 0, elbow: 1.4 };
          if (t > CUE.leave) {
            // wave goodbye with the free hand, jumping
            P.armL = { pitch: -2.7, roll: 0.3 + 0.3 * Math.sin(t * 12), elbow: 0.2 };
            P.bob = Math.abs(Math.sin((t / BEAT) * Math.PI)) * 0.08;
            o.rotation.y = -Math.PI / 2 + 0.6;
          }
        }
      }
    });
  }

  // ---- old man on the charpai ----
  {
    const p = makePerson(401, { cap: 'turban', color: '#f0e8d8' });
    add(p, (t, P, o) => {
      o.position.set(-6.5, 0.05, 9.0);
      o.rotation.y = Math.PI + 0.25;
      P.sit = 1;
      P.armR = { pitch: -0.9, roll: 0, elbow: 0.9 };
      P.armL = { pitch: -0.9, roll: 0, elbow: 0.9 };
      const cx = camelAt(t, cs).x;
      P.headYaw = clamp(-face(-6.5, 9, cx, 0.3) + Math.PI + 0.25, -1.1, 1.1) * 0.8;
      P.headPitch = 0.05 + 0.03 * noise1(t, 1);
    });
    // his newspaper
    const paper = mesh(new THREE.PlaneGeometry(0.42, 0.3), felt('#efe8d6', 0.95), true);
    (paper.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    paper.position.set(-6.45, 0.95, 8.6);
    paper.rotation.set(-0.5, 0.25, 0);
    group.add(paper);
  }

  // ---- passers-by far down the street ----
  for (let i = 0; i < 7; i++) {
    const R = rng(500 + i);
    const p = makePerson(500 + i, { woman: R() < 0.4 });
    const z = 6 + R() * 5;
    const speed = (0.9 + R() * 0.5) * (i % 2 ? 1 : -1);
    const x0 = -40 + R() * 80;
    add(p, (t, P, o) => {
      const x = ((((x0 + speed * t + 45) % 90) + 90) % 90) - 45;
      const nearCamera = Math.abs(x) < 6;
      o.visible = !nearCamera;
      o.position.set(x, 0, z);
      o.rotation.y = speed > 0 ? Math.PI / 2 : -Math.PI / 2;
      P.walk = 1;
      P.phase = t * Math.abs(speed) * 0.85 + i;
      if (i === 3) P.armR = { pitch: -1.2, roll: 0, elbow: 1.6 }; // carrying something on his shoulder
    });
  }

  const pose = P0();
  function update(t: number) {
    for (const a of actors) {
      Object.assign(pose, P0());
      a.f(t, pose, a.p.group);
      a.p.pose(pose);
    }
  }
  return { group, update };
}
