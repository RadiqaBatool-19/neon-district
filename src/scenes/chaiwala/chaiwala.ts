// THE CHAIWALA: an old man with a white beard and a white turban, sitting cross-legged on his stall on the camel's back.
// Character space: +Z is where he faces (the lens side of the street), +Y up, +X his left.
// Arms are two-bone IK chains; every gesture is timed off the score: the pours land on the tabla accents,
// cups are handed down on the clinks, he greets the shopkeepers in bar 3 and waves goodbye as the camel walks on.
import * as THREE from 'three';
import { CUE, POURS, SERVES, env } from './score';
import { PAL, brassMat, felt, shiny } from './look';
import { clamp, lathe, mesh, noise1, sm, V3 } from './util';

export interface Chaiwala {
  group: THREE.Group;
  pourSpout: THREE.Object3D; // tip of the pouring kettle's spout
  cupMouth: THREE.Object3D; // rim of the glass in his left hand
  pourAmount(t: number): number; // 0..1: how much chai is falling right now
  update(t: number): void;
}

const UL = 0.28;
const LL = 0.27;

const KURTA = '#c9d9e4';
const VEST = '#6b2430';
const TURBAN = '#f2ebdb';

/** When he pours: kettle height (0 rest .. 1 high) and stream (0..1). */
function pourState(t: number) {
  let lift = 0;
  let stream = 0;
  POURS.forEach((tp, i) => {
    const big = i === POURS.length - 1;
    const up = big ? 0.6 : 0.42;
    const hold = big ? 0.55 : 0.22;
    lift = Math.max(lift, sm(tp - up, tp - 0.12, t) * (1 - sm(tp + hold, tp + hold + 0.35, t)) * (big ? 1.15 : 1));
    stream = Math.max(stream, sm(tp - 0.3, tp - 0.22, t) * (1 - sm(tp + hold - 0.05, tp + hold + 0.08, t)));
  });
  return { lift, stream };
}

export function buildChaiwala(): Chaiwala {
  const root = new THREE.Group();
  root.name = 'chaiwala';
  const skin = felt(PAL.skin, 0.75);
  const skinD = felt(PAL.skinD, 0.8);
  const kurta = felt(KURTA, 0.9);
  const vest = felt(VEST, 0.85);
  const white = felt('#f4efe4', 0.95);
  const turbanM = felt(TURBAN, 0.95);
  const dark = shiny('#16100c', 0.25);
  const brass = brassMat();
  const steel = shiny('#cfd3d8', 0.25);

  // ---- crossed legs in a loose shalwar ----
  const shalwar = felt(KURTA, 0.95);
  const legA = mesh(new THREE.CapsuleGeometry(0.075, 0.36, 6, 12), shalwar);
  legA.position.set(0.0, 0.08, 0.12);
  legA.rotation.set(Math.PI / 2, 0, 0);
  legA.rotation.order = 'YXZ';
  legA.rotation.y = 0.75;
  const legB = legA.clone();
  legB.rotation.y = -0.75;
  legB.position.y = 0.1;
  const feetM = felt('#5a3220', 0.8);
  const footA = mesh(new THREE.SphereGeometry(0.05, 10, 8).scale(1.6, 0.7, 1), feetM);
  footA.position.set(0.2, 0.06, 0.28);
  const footB = footA.clone();
  footB.position.set(-0.2, 0.08, 0.28);
  root.add(legA, legB, footA, footB);

  // ---- torso (pivots at the hips so he can lean) ----
  const torso = new THREE.Group();
  torso.position.set(0, 0.12, 0);
  root.add(torso);
  const body = mesh(lathe([[0.0, -0.02], [0.2, 0], [0.215, 0.14], [0.2, 0.32], [0.18, 0.44], [0.13, 0.53], [0.06, 0.56], [0, 0.56]], 24).scale(1, 1, 0.78), kurta);
  torso.add(body);
  const vestM = mesh(new THREE.LatheGeometry([[0.214, 0.12], [0.222, 0.2], [0.208, 0.32], [0.188, 0.44], [0.14, 0.52]].map(([r, y]) => new THREE.Vector2(r, y)), 24, 0.32, Math.PI * 2 - 0.64).scale(1, 1, 0.8), vest);
  vestM.material.side = THREE.DoubleSide;
  torso.add(vestM);
  for (let i = 0; i < 3; i++) {
    const b = mesh(new THREE.SphereGeometry(0.012, 8, 6), brass);
    b.position.set(0.06, 0.4 - i * 0.09, 0.17);
    torso.add(b);
  }
  const neck = mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 12), skin);
  neck.position.set(0, 0.58, 0);
  torso.add(neck);

  // ---- head ----
  const head = new THREE.Group();
  head.position.set(0, 0.66, 0.0);
  torso.add(head);
  const skull = mesh(new THREE.SphereGeometry(0.125, 24, 18).scale(1, 1.1, 1.05), skin);
  skull.position.set(0, 0.05, 0);
  head.add(skull);
  const nose = mesh(new THREE.SphereGeometry(0.03, 12, 8).scale(0.9, 1.1, 1.3), skinD);
  nose.position.set(0, 0.04, 0.13);
  head.add(nose);
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.SphereGeometry(0.03, 10, 8).scale(0.5, 1.1, 0.9), skinD);
    ear.position.set(s * 0.125, 0.04, -0.005);
    const eye = mesh(new THREE.SphereGeometry(0.016, 10, 8), dark);
    eye.position.set(s * 0.045, 0.075, 0.112);
    const lid = mesh(new THREE.SphereGeometry(0.022, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), skin);
    lid.position.set(s * 0.045, 0.078, 0.108);
    lid.rotation.x = 0.35;
    const brow = mesh(new THREE.CapsuleGeometry(0.012, 0.045, 4, 8).rotateZ(Math.PI / 2), white);
    brow.position.set(s * 0.05, 0.11, 0.115);
    brow.rotation.z = s * -0.25;
    const cheek = mesh(new THREE.SphereGeometry(0.035, 10, 8), felt('#c98a66', 0.8));
    cheek.position.set(s * 0.065, 0.02, 0.09);
    head.add(ear, eye, lid, brow, cheek);
    const mous = mesh(new THREE.CapsuleGeometry(0.018, 0.06, 4, 8).rotateZ(Math.PI / 2), white);
    mous.position.set(s * 0.035, -0.005, 0.122);
    mous.rotation.z = s * 0.45;
    head.add(mous);
  }
  // the beard: a soft white mass with a few fluffy lobes
  const beard = new THREE.Group();
  beard.position.set(0, -0.04, 0.04);
  head.add(beard);
  const bm = mesh(new THREE.SphereGeometry(0.11, 18, 14).scale(1.05, 1.05, 0.85), white);
  bm.position.set(0, -0.04, 0.03);
  beard.add(bm);
  for (const [x, y, z, r] of [[0, -0.13, 0.05, 0.06], [-0.06, -0.09, 0.05, 0.055], [0.06, -0.09, 0.05, 0.055], [-0.09, -0.01, 0.02, 0.05], [0.09, -0.01, 0.02, 0.05]]) {
    const l = mesh(new THREE.SphereGeometry(r, 12, 10), white);
    l.position.set(x, y, z);
    beard.add(l);
  }
  // turban: wrapped turns, each a little tilted, and a crown
  for (let i = 0; i < 4; i++) {
    const turn = mesh(new THREE.TorusGeometry(0.122 - i * 0.012, 0.042, 10, 28).rotateX(Math.PI / 2), turbanM);
    turn.position.set(0, 0.11 + i * 0.035, -0.008);
    turn.rotation.set((i % 2 ? 1 : -1) * 0.12, 0, (i % 2 ? -1 : 1) * 0.08);
    head.add(turn);
  }
  const crown = mesh(new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), turbanM);
  crown.position.set(0, 0.2, -0.01);
  crown.scale.set(1, 0.75, 1);
  head.add(crown);
  const tail = mesh(new THREE.BoxGeometry(0.06, 0.2, 0.012), turbanM);
  tail.position.set(0.05, 0.03, -0.13);
  tail.rotation.set(0.15, 0, 0.1);
  head.add(tail);

  // ---- arms ----
  interface Arm {
    sh: THREE.Group;
    el: THREE.Group;
    base: THREE.Vector3;
    pole: THREE.Vector3;
  }
  const mkArm = (side: number): Arm => {
    const sh = new THREE.Group();
    const base = V3(side * 0.205, 0.48, 0);
    sh.position.copy(base);
    torso.add(sh);
    const ua = mesh(new THREE.CapsuleGeometry(0.058, UL, 6, 12).translate(0, -UL / 2, 0), kurta);
    sh.add(ua);
    const el = new THREE.Group();
    el.position.set(0, -UL, 0);
    sh.add(el);
    const fa = mesh(new THREE.CapsuleGeometry(0.048, LL - 0.04, 6, 12).translate(0, -(LL - 0.04) / 2, 0), kurta);
    el.add(fa);
    const hand = mesh(new THREE.SphereGeometry(0.045, 12, 10).scale(0.9, 1.15, 0.7), skin);
    hand.position.set(0, -LL - 0.01, 0);
    el.add(hand);
    return { sh, el, base, pole: V3(side * 1, -0.5, -0.6).normalize() };
  };
  const armR = mkArm(-1);
  const armL = mkArm(1);
  const _d = V3();
  const _u1 = V3();
  const _u2 = V3();
  const _n = V3();
  const _X = V3();
  const _Y = V3();
  const _Z = V3();
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  /** Place the hand of an arm at target (torso space). */
  function ik(a: Arm, target: THREE.Vector3) {
    _d.copy(target).sub(a.base);
    const dist = clamp(_d.length(), 0.08, UL + LL - 0.002);
    _d.normalize();
    _n.crossVectors(_d, a.pole);
    if (_n.lengthSq() < 1e-6) _n.set(1, 0, 0);
    _n.normalize();
    const A = Math.acos(clamp((UL * UL + dist * dist - LL * LL) / (2 * UL * dist), -1, 1));
    _u1.copy(_d).applyAxisAngle(_n, A);
    _u2.copy(_d).applyAxisAngle(_n, -A);
    const u = _u1.dot(a.pole) > _u2.dot(a.pole) ? _u1 : _u2;
    _Y.copy(u).negate();
    _X.copy(_n);
    _Z.crossVectors(_X, _Y).normalize();
    _X.crossVectors(_Y, _Z).normalize();
    _m.makeBasis(_X, _Y, _Z);
    a.sh.quaternion.setFromRotationMatrix(_m);
    // elbow: bend toward the target inside the arm's plane
    const bend = Math.PI - Math.acos(clamp((UL * UL + LL * LL - dist * dist) / (2 * UL * LL), -1, 1));
    _q.copy(a.sh.quaternion).invert();
    const tl = _d.clone().multiplyScalar(dist).applyQuaternion(_q);
    a.el.rotation.set(-Math.sign(tl.z || 1) * bend, 0, 0);
  }

  // ---- what he holds: a pouring kettle (right) and a glass (left) ----
  const pk = new THREE.Group();
  torso.add(pk);
  const pkBody = mesh(lathe([[0, -0.09], [0.07, -0.09], [0.09, -0.05], [0.085, 0.02], [0.06, 0.05], [0.04, 0.06], [0, 0.065]], 18), steel);
  pk.add(pkBody);
  const pkHandle = mesh(new THREE.TorusGeometry(0.05, 0.01, 6, 14, Math.PI * 1.2), steel);
  pkHandle.position.set(-0.08, -0.01, 0);
  pkHandle.rotation.z = Math.PI / 2;
  pk.add(pkHandle);
  const pkSpout = mesh(new THREE.CylinderGeometry(0.008, 0.016, 0.17, 8).translate(0, 0.085, 0), steel);
  pkSpout.position.set(0.07, -0.04, 0);
  pkSpout.rotation.z = -0.7;
  pk.add(pkSpout);
  const pourSpout = new THREE.Object3D();
  pourSpout.position.set(0, 0.17, 0);
  pkSpout.add(pourSpout);
  const glass = new THREE.Group();
  torso.add(glass);
  const glassM = new THREE.MeshStandardMaterial({ color: '#f5e8c8', roughness: 0.08, transparent: true, opacity: 0.45 });
  const g1 = mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.11, 14, 1, true), glassM);
  const chai = mesh(new THREE.CylinderGeometry(0.038, 0.03, 0.08, 14), felt(PAL.chai, 0.4));
  chai.position.y = -0.012;
  const foam = mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.008, 14), felt('#e9d7b4', 0.9));
  foam.position.y = 0.03;
  glass.add(g1, chai, foam);
  const cupMouth = new THREE.Object3D();
  cupMouth.position.set(0, 0.055, 0);
  glass.add(cupMouth);
  // a glass that he hands down during the serve
  const give = glass.clone();
  give.visible = false;
  torso.add(give);

  const tR = V3();
  const tL = V3();
  const pourAmount = (t: number) => (t > CUE.pour0 - 1 && t < CUE.pourEnd + 1.5 ? pourState(t).stream : 0);

  function update(t: number) {
    const restR = V3(-0.17, -0.02, 0.24);
    const restL = V3(0.17, -0.02, 0.24);
    tR.copy(restR);
    tL.copy(restL);
    let lean = 0;
    let headPitch = 0.05;
    let headYaw = 0;
    let kettleTilt = 0;
    let kettleVisible = true;
    // greet the shopkeepers (bar 3): left hand up, a little wave
    const greet = sm(7.3, 7.7, t) * (1 - sm(9.2, 9.7, t));
    if (greet > 0) {
      tL.lerp(V3(0.32, 0.7, 0.12 + 0.06 * Math.sin(t * 9)), greet);
      headYaw += 0.5 * greet;
    }
    // the pour: glass low and forward in the left hand, kettle up high in the right
    const inPour = sm(CUE.pour0 - 0.9, CUE.pour0 - 0.3, t) * (1 - sm(CUE.pourEnd + 0.5, CUE.pourEnd + 1.1, t));
    if (inPour > 0) {
      const { lift } = pourState(t);
      // glass out to his left, clear of the stove; the kettle comes over from the right, high above it
      tL.lerp(V3(0.24, 0.02, 0.3), inPour);
      tR.lerp(V3(0.12, 0.28 + lift * 0.55, 0.26), inPour);
      kettleTilt = inPour * (0.2 + lift * 0.95);
      headPitch = lerpN(headPitch, 0.35 - lift * 0.35, inPour);
      lean = 0.06 * inPour;
    }
    // the serve: lean down to the crowd, hand a glass, sit back
    let giving = false;
    SERVES.forEach((ts, i) => {
      const k = sm(ts - 0.5, ts - 0.1, t) * (1 - sm(ts + 0.15, ts + 0.5, t));
      if (k > 0.001) {
        // the glasses go down to x = 0.0 / 0.32 in the street; he sits at x ~ 0.22, so reach right, then straight down
        const side = [-0.22, 0.1, -0.22, 0.1][i];
        tR.lerp(V3(side, 0.02, 0.5), k);
        lean = Math.max(lean, 0.42 * k);
        headPitch = Math.max(headPitch, 0.35 * k);
        headYaw += side * 1.5 * k;
        if (t < ts) giving = true;
      }
    });
    if (t > CUE.serve0 - 0.6 && t < CUE.leave) kettleVisible = false;
    // goodbye wave as the camel walks on
    const bye = sm(CUE.leave + 0.6, CUE.leave + 1.0, t);
    if (bye > 0) {
      tR.lerp(V3(-0.33, 0.72, 0.1 + 0.07 * Math.sin(t * 10)), bye);
      headYaw -= 0.3 * bye;
    }
    // breathing, and a nod on every big drum stroke
    const nod = env('tabla', t, 0.12, (e) => e.k === 'dha' || e.k === 'dhin');
    torso.rotation.x = lean + Math.sin(t * 1.4) * 0.01;
    head.rotation.set(headPitch + nod * 0.06 + 0.02 * noise1(t * 0.7, 2), headYaw + 0.12 * noise1(t * 0.25, 4), 0.03 * noise1(t * 0.5, 9));
    ik(armR, tR);
    ik(armL, tL);
    // kettle: handle in the hand, spout toward the glass when pouring
    pk.visible = kettleVisible;
    pk.position.copy(tR).add(V3(0.0, 0.02, 0.06));
    pk.rotation.set(0, -0.25, 0); // spout toward the glass (his left), turned a little to the lens
    pk.rotateZ(-kettleTilt);
    glass.position.copy(tL).add(V3(0, 0.05, 0.04));
    glass.visible = !(t > CUE.serve0 - 0.2 && t < CUE.leave + 0.5);
    give.visible = giving;
    give.position.copy(tR).add(V3(0, 0.05, 0.04));
    // chai foams up in the glass while it is being pulled
    const pulled = POURS.filter((p) => p <= t).length / POURS.length;
    foam.scale.y = 1 + 2.5 * pulled;
  }

  return { group: root, pourSpout, cupMouth, pourAmount, update };
}

const lerpN = (a: number, b: number, k: number) => a + (b - a) * k;
