// THE CAMEL: a decorated dromedary puppet with a real rig, carrying the chai stall on its hump.
// Local space: origin on the ground under the body's middle, +X forward, +Y up, +Z its right side.
// The gait is a pace (both legs on one side move together); the left pair lands on even beats, the right pair on odd beats,
// exactly where the score writes the footfalls. Bells swing with the bass, the tail flicks with it, tassels sway with the walk.
import * as THREE from 'three';
import { BEAT, CUE, env, last } from './score';
import type { CamelState } from './path';
import { PAL, brassMat, clothMat, felt, saddleTex, shiny, stripeTex } from './look';
import { canvasTex, clamp, lathe, mesh, noise1, sm } from './util';

export interface Camel {
  group: THREE.Group;
  body: THREE.Group; // bobs with the gait; the stall rides on it
  seat: THREE.Object3D; // where the chaiwala sits (faces -Z)
  spout: THREE.Object3D; // tip of the big kettle's spout on the stove (steam comes from here)
  tray: THREE.Object3D; // where the glass cups stand
  update(t: number, s: CamelState): void;
}

const capX = (r: number, len: number, mat: THREE.Material) => {
  // capsule lying along +X starting at the origin
  const g = new THREE.CapsuleGeometry(r, len, 6, 14).rotateZ(-Math.PI / 2).translate(len / 2, 0, 0);
  return mesh(g, mat);
};
const ell = (rx: number, ry: number, rz: number, mat: THREE.Material, seg = 24) => mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)).scale(rx, ry, rz), mat);

function bellMesh(r: number, m: THREE.Material) {
  const g = lathe([[0, r * 1.25], [r * 0.25, r * 1.22], [r * 0.45, r * 1.05], [r * 0.6, r * 0.6], [r * 0.8, r * 0.15], [r * 1.0, 0], [r * 0.9, -0.01]], 18).translate(0, -r * 1.25, 0);
  const b = mesh(g, m);
  const clap = mesh(new THREE.SphereGeometry(r * 0.25, 8, 6), m);
  clap.position.y = -r * 1.15;
  b.add(clap);
  return b;
}

export function buildCamel(): Camel {
  const group = new THREE.Group();
  group.name = 'camel';
  const body = new THREE.Group();
  group.add(body);
  const hide = felt(PAL.sand, 0.9);
  const hideD = felt(PAL.sandD, 0.9);
  const pad = felt(PAL.camelPad, 0.95);
  const brass = brassMat();
  const dark = shiny('#1a1210', 0.3);
  const white = shiny('#f6f1e6', 0.4);

  // ---- body ----
  const torso = ell(1.0, 0.46, 0.43, hide);
  torso.position.set(0, 1.62, 0);
  body.add(torso);
  const chest = ell(0.42, 0.42, 0.38, hide);
  chest.position.set(0.7, 1.55, 0);
  body.add(chest);
  const rump = ell(0.42, 0.42, 0.38, hide);
  rump.position.set(-0.72, 1.64, 0);
  body.add(rump);
  const hump = ell(0.5, 0.42, 0.34, hideD);
  hump.position.set(-0.02, 1.98, 0);
  body.add(hump);
  const belly = ell(0.6, 0.2, 0.3, hideD);
  belly.position.set(0.05, 1.25, 0);
  body.add(belly);

  // ---- saddle cloth (truck-art) draped over the back, tassel fringe both sides ----
  const sTex = saddleTex();
  const cloth = mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.55, 40, 1, true, -Math.PI * 0.62, Math.PI * 1.24).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), clothMat(sTex));
  cloth.scale.set(1, 1.04, 1.0);
  cloth.position.set(-0.02, 1.68, 0);
  body.add(cloth);
  const fringe: THREE.Group[] = [];
  const tasselCols = [PAL.red, PAL.yellow, PAL.green, PAL.blue, PAL.pink, PAL.orange, PAL.purple];
  const tasselGeo = new THREE.ConeGeometry(0.035, 0.16, 6).rotateX(Math.PI).translate(0, -0.08, 0);
  const pomGeo = new THREE.SphereGeometry(0.035, 8, 6);
  const tasselMats = tasselCols.map((c) => felt(c, 0.95));
  for (const side of [-1, 1]) {
    const f = new THREE.Group();
    // edge of the cloth: angle 0.62*PI from the top
    const a = Math.PI * 0.62;
    f.position.set(-0.02, 1.68 + Math.cos(a) * 0.52, side * Math.sin(a) * 0.5);
    for (let i = 0; i < 18; i++) {
      const x = -0.75 + (i / 17) * 1.5;
      const m = tasselMats[i % tasselMats.length];
      const tas = mesh(tasselGeo, m);
      tas.position.set(x, 0, 0);
      const pom = mesh(pomGeo, m);
      pom.position.set(x, -0.17, 0);
      f.add(tas, pom);
    }
    body.add(f);
    fringe.push(f);
  }

  // ---- neck chain + head ----
  const neckBase = new THREE.Group();
  neckBase.position.set(0.95, 1.75, 0);
  body.add(neckBase);
  const segs: THREE.Group[] = [];
  const lens = [0.5, 0.5, 0.45];
  const radii = [0.19, 0.16, 0.14];
  const rest = [-0.55, 1.1, 0.65];
  let parent: THREE.Object3D = neckBase;
  for (let i = 0; i < 3; i++) {
    const j = new THREE.Group();
    if (i > 0) j.position.set(lens[i - 1], 0, 0);
    j.rotation.z = rest[i];
    parent.add(j);
    j.add(capX(radii[i], lens[i], hide));
    segs.push(j);
    parent = j;
  }
  const headJ = new THREE.Group();
  headJ.position.set(lens[2], 0, 0);
  headJ.rotation.z = -1.05;
  segs[2].add(headJ);
  const skull = ell(0.2, 0.15, 0.13, hide);
  skull.position.set(0.1, 0.03, 0);
  const muzzle = ell(0.17, 0.11, 0.1, hide);
  muzzle.position.set(0.34, -0.03, 0);
  const jaw = new THREE.Group();
  jaw.position.set(0.22, -0.08, 0);
  const lip = ell(0.15, 0.05, 0.08, hideD);
  lip.position.set(0.16, -0.04, 0);
  jaw.add(lip);
  headJ.add(skull, muzzle, jaw);
  for (const s of [-1, 1]) {
    const eye = ell(0.045, 0.045, 0.03, white, 12);
    eye.position.set(0.12, 0.09, s * 0.11);
    const pupil = ell(0.028, 0.03, 0.012, dark, 10);
    pupil.position.set(0.135, 0.09, s * 0.135);
    const lid = mesh(new THREE.SphereGeometry(0.05, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), hideD);
    lid.position.set(0.12, 0.09, s * 0.11);
    lid.rotation.set(0, 0, -0.5);
    const ear = mesh(new THREE.ConeGeometry(0.04, 0.1, 8), hide);
    ear.position.set(-0.05, 0.15, s * 0.09);
    ear.rotation.set(s * 0.5, 0, 0.4);
    const nost = ell(0.025, 0.012, 0.02, dark, 8);
    nost.position.set(0.48, 0.0, s * 0.05);
    headJ.add(eye, pupil, lid, ear, nost);
  }
  // bridle: straps and pom-poms
  const strapM = felt(PAL.red, 0.8);
  const strap1 = mesh(new THREE.TorusGeometry(0.125, 0.018, 6, 20).rotateY(Math.PI / 2), strapM);
  strap1.position.set(0.3, -0.02, 0);
  strap1.scale.set(1, 0.95, 0.9);
  const strap2 = mesh(new THREE.TorusGeometry(0.17, 0.018, 6, 20).rotateY(Math.PI / 2), strapM);
  strap2.position.set(0.02, 0.03, 0);
  headJ.add(strap1, strap2);
  for (let i = 0; i < 5; i++) {
    const p = mesh(new THREE.SphereGeometry(0.045, 10, 8), tasselMats[(i * 2) % tasselMats.length]);
    const a = -0.9 + i * 0.45;
    p.position.set(0.02, 0.03 + Math.cos(a) * 0.18, Math.sin(a) * 0.18);
    headJ.add(p);
  }
  // collar with bells on the first neck segment
  const collar = mesh(new THREE.TorusGeometry(0.21, 0.035, 8, 24).rotateY(Math.PI / 2), felt(PAL.yellow, 0.8));
  collar.position.set(0.18, 0, 0);
  segs[0].add(collar);
  const bells: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const piv = new THREE.Group();
    const a = Math.PI + (i - 1) * 0.55;
    piv.position.set(0.18, Math.cos(a) * 0.22, Math.sin(a) * 0.22);
    piv.add(bellMesh(0.06, brass));
    segs[0].add(piv);
    bells.push(piv);
  }
  const bigBell = new THREE.Group();
  bigBell.position.set(0.05, -0.2, 0);
  bigBell.add(bellMesh(0.09, brass));
  segs[1].add(bigBell);
  bells.push(bigBell);

  // ---- legs ----
  interface Leg {
    hip: THREE.Group;
    knee: THREE.Group;
    off: number;
    front: boolean;
  }
  const legs: Leg[] = [];
  const UL = 0.72;
  const LL = 0.7;
  for (const [x, z, off, front] of [
    [0.72, 0.26, 0, true],
    [-0.78, 0.26, 0, false],
    [0.72, -0.26, 0.5, true],
    [-0.78, -0.26, 0.5, false],
  ] as [number, number, number, boolean][]) {
    const hip = new THREE.Group();
    hip.position.set(x, 1.45, z);
    body.add(hip);
    const thigh = mesh(new THREE.CapsuleGeometry(front ? 0.11 : 0.14, UL, 6, 12).translate(0, -UL / 2, 0), hide);
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.set(0, -UL, 0);
    hip.add(knee);
    const kneePad = ell(0.09, 0.08, 0.085, pad, 12);
    knee.add(kneePad);
    const shin = mesh(new THREE.CapsuleGeometry(0.065, LL, 6, 12).translate(0, -LL / 2, 0), hide);
    knee.add(shin);
    const foot = ell(0.16, 0.05, 0.13, pad, 14);
    foot.position.set(0.04, -LL - 0.01, 0);
    knee.add(foot);
    // anklet with tiny bells
    const anklet = mesh(new THREE.TorusGeometry(0.075, 0.018, 6, 16).rotateX(Math.PI / 2), felt(PAL.red, 0.8));
    anklet.position.set(0, -LL * 0.72, 0);
    knee.add(anklet);
    for (let k = 0; k < 4; k++) {
      const b = mesh(new THREE.SphereGeometry(0.022, 8, 6), brass);
      const a = (k / 4) * Math.PI * 2;
      b.position.set(Math.cos(a) * 0.085, -LL * 0.72 - 0.03, Math.sin(a) * 0.085);
      knee.add(b);
    }
    legs.push({ hip, knee, off, front });
  }

  // ---- tail ----
  const tailJ = new THREE.Group();
  tailJ.position.set(-1.0, 1.78, 0);
  tailJ.rotation.z = -1.95;
  body.add(tailJ);
  tailJ.add(capX(0.035, 0.55, hide));
  const tuft = ell(0.09, 0.05, 0.05, pad, 10);
  tuft.position.set(0.62, 0, 0);
  tailJ.add(tuft);

  // ---- THE CHAI STALL on the hump ----
  const stall = new THREE.Group();
  stall.position.set(-0.02, 2.3, 0);
  body.add(stall);
  const wood = felt(PAL.wood, 0.7);
  const woodL = felt(PAL.woodL, 0.7);
  const deck = mesh(new THREE.BoxGeometry(1.5, 0.08, 1.05), woodL);
  stall.add(deck);
  for (const [x, z] of [[-0.7, -0.48], [0.7, -0.48], [-0.7, 0.48], [0.7, 0.48]]) {
    const post = mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.25, 8), wood);
    post.position.set(x, 0.62, z);
    stall.add(post);
    const strut = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), wood);
    strut.position.set(x * 0.85, -0.25, z * 0.9);
    strut.rotation.set(-z * 0.5, 0, x * 0.25);
    stall.add(strut);
  }
  // rail on the back side and the ends
  const railB = mesh(new THREE.BoxGeometry(1.45, 0.04, 0.04), wood);
  railB.position.set(0, 0.3, 0.5);
  stall.add(railB);
  // a red rug where he sits
  const rug = mesh(new THREE.BoxGeometry(0.8, 0.03, 0.75), clothMat(stripeTex('#a8242a', '#d9a03a', 12)));
  rug.position.set(-0.2, 0.055, 0.1);
  stall.add(rug);
  const seat = new THREE.Object3D();
  seat.position.set(-0.2, 0.07, 0.16);
  stall.add(seat);
  // canopy: striped cloth, scalloped fringe, a string of little bulbs
  const canTex = stripeTex('#2f9a63', '#f6efe0', 10);
  const canGeo = new THREE.PlaneGeometry(1.75, 1.3, 12, 8).rotateX(-Math.PI / 2);
  {
    const p = canGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, 0.12 * Math.cos((p.getX(i) / 1.75) * Math.PI) - 0.05 * (p.getZ(i) / 0.65) ** 2);
    canGeo.computeVertexNormals();
  }
  const canopy = mesh(canGeo, clothMat(canTex));
  canopy.position.set(0, 1.27, 0);
  stall.add(canopy);
  const scallopM = felt(PAL.red, 0.9);
  for (let i = 0; i < 14; i++) {
    for (const z of [-0.66, 0.66]) {
      const sc = mesh(new THREE.ConeGeometry(0.06, 0.12, 3).rotateX(Math.PI), i % 2 ? scallopM : tasselMats[1]);
      sc.position.set(-0.81 + i * 0.125, 1.18, z);
      stall.add(sc);
    }
  }
  const bulbM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd27a').multiplyScalar(2.2), toneMapped: false });
  for (let i = 0; i < 9; i++) {
    const b = mesh(new THREE.SphereGeometry(0.025, 8, 6), bulbM, false, false);
    b.position.set(-0.78 + i * 0.195, 1.12 - 0.04 * Math.sin((i / 8) * Math.PI), -0.67);
    stall.add(b);
  }
  // sign board on the front edge of the canopy: "chai"
  const signT = canvasTex(512, 128, (c) => {
    c.fillStyle = '#c4362a';
    c.fillRect(0, 0, 512, 128);
    c.strokeStyle = '#f2c232';
    c.lineWidth = 8;
    c.strokeRect(6, 6, 500, 116);
    c.fillStyle = '#fff3c4';
    c.textAlign = 'center';
    c.direction = 'rtl';
    c.font = 'bold 64px "Noto Nastaliq Urdu", "Segoe UI", Tahoma, Arial, sans-serif';
    c.fillText('چائے', 150, 84);
    c.direction = 'ltr';
    c.font = 'bold 56px Georgia, serif';
    c.fillText('CHAI', 360, 84);
  });
  const sign = mesh(new THREE.PlaneGeometry(0.9, 0.22), new THREE.MeshStandardMaterial({ map: signT, roughness: 0.6 }), false);
  sign.position.set(0.2, 1.36, -0.67);
  sign.rotation.y = Math.PI;
  stall.add(sign);
  // the clay stove (angithi) with glowing coals, and the big brass kettle on it
  const clay = felt(PAL.clay, 0.95);
  const stove = mesh(lathe([[0, 0], [0.15, 0], [0.17, 0.05], [0.16, 0.2], [0.13, 0.24], [0.11, 0.24], [0.11, 0.2]], 18), clay);
  stove.position.set(-0.15, 0.04, -0.3);
  stall.add(stove);
  const coals = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff6a1a').multiplyScalar(3), toneMapped: false }), false);
  coals.position.set(-0.15, 0.27, -0.3);
  stall.add(coals);
  const kettle = new THREE.Group();
  kettle.position.set(-0.15, 0.29, -0.3);
  stall.add(kettle);
  const kBody = mesh(lathe([[0, 0], [0.1, 0], [0.14, 0.04], [0.145, 0.1], [0.12, 0.17], [0.07, 0.2], [0.06, 0.23], [0, 0.24]], 22), brass);
  kettle.add(kBody);
  const spoutG = new THREE.CylinderGeometry(0.012, 0.025, 0.22, 8).translate(0, 0.11, 0);
  const spoutM = mesh(spoutG, brass);
  spoutM.position.set(0.11, 0.08, 0);
  spoutM.rotation.z = -0.85;
  kettle.add(spoutM);
  const spout = new THREE.Object3D();
  spout.position.set(0, 0.22, 0);
  spoutM.add(spout);
  const handle = mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 16, Math.PI), brass);
  handle.position.set(0, 0.2, 0);
  kettle.add(handle);
  // tray of glass cups, milk can, sugar tin, a hanging ladle
  const tray = new THREE.Object3D();
  tray.position.set(0.42, 0.05, -0.25);
  stall.add(tray);
  const trayM = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 20), brass);
  tray.add(trayM);
  const glassM = new THREE.MeshStandardMaterial({ color: '#f2e2c0', roughness: 0.1, metalness: 0, transparent: true, opacity: 0.5 });
  const chaiM = felt(PAL.chai, 0.5);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const cup = mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.09, 12), glassM);
    cup.position.set(Math.cos(a) * 0.12, 0.055, Math.sin(a) * 0.12);
    const tea = mesh(new THREE.CylinderGeometry(0.031, 0.027, 0.07, 12), chaiM);
    tea.position.copy(cup.position).y -= 0.008;
    tray.add(cup, tea);
  }
  const can = mesh(lathe([[0, 0], [0.09, 0], [0.09, 0.22], [0.06, 0.27], [0.06, 0.3], [0, 0.3]], 16), shiny('#c9cdd2', 0.3));
  can.position.set(0.55, 0.04, 0.25);
  stall.add(can);
  const tin = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 14), felt(PAL.blue, 0.5));
  tin.position.set(0.35, 0.12, 0.3);
  stall.add(tin);
  const pots: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const piv = new THREE.Group();
    piv.position.set(0.2 + i * 0.18, 1.15, 0.66);
    const str = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.25, 4).translate(0, -0.125, 0), wood, false);
    const pot = mesh(lathe([[0, 0], [0.05, 0.01], [0.06, 0.05], [0.045, 0.09]], 12), i === 1 ? brass : shiny(PAL.copper, 0.35));
    pot.position.y = -0.33;
    piv.add(str, pot);
    stall.add(piv);
    pots.push(piv);
  }

  // ---- animate ----
  function update(t: number, s: CamelState) {
    group.position.set(s.x, 0, s.z);
    group.rotation.y = Math.PI; // facing -x (screen left)
    const w = s.w;
    const phi = s.phase;
    const a = Math.asin(clamp((s.speed * BEAT) / 2 / (UL + LL), 0, 0.6));
    for (const L of legs) {
      const u = (((phi + L.off) % 1) + 1) % 1;
      let th: number;
      let k: number;
      if (u < 0.5) {
        th = a * (1 - 4 * u);
        k = 0;
      } else {
        const v = (u - 0.5) * 2;
        th = -a + 2 * a * (v * v * (3 - 2 * v));
        k = Math.sin(Math.PI * v) * 0.95 * clamp(w * 1.4);
      }
      L.hip.rotation.z = th;
      L.knee.rotation.z = -k * (L.front ? 1 : 0.8) + (L.front ? 0 : 0.06);
    }
    // body: two dips per cycle, a side-to-side roll (pacing), a little pitch
    const idle = 1 - w;
    const breathe = Math.sin(t * 1.6) * 0.008 * idle;
    body.position.y = -0.035 * Math.cos(4 * Math.PI * phi) * w + breathe - 0.02 * w;
    body.rotation.x = 0.045 * Math.sin(2 * Math.PI * phi) * w;
    body.rotation.z = 0.012 * Math.sin(4 * Math.PI * phi + 0.6) * w;
    // neck: bob on the steps when walking; when standing, look round at the customers and chew
    const turn = sm(CUE.arrive - 0.5, CUE.arrive + 1.2, t) * (1 - sm(CUE.leave - 0.6, CUE.leave + 0.4, t));
    neckBase.rotation.z = 0.07 * Math.sin(4 * Math.PI * phi + 1.2) * w + 0.04 * noise1(t * 0.4, 3) * idle;
    neckBase.rotation.y = 0.55 * turn + 0.06 * noise1(t * 0.3, 7); // toward the lens side, where the customers are
    segs[1].rotation.z = rest[1] - 0.06 * Math.sin(4 * Math.PI * phi + 2.0) * w;
    headJ.rotation.z = -1.05 + 0.08 * Math.sin(4 * Math.PI * phi + 2.6) * w + 0.1 * turn;
    headJ.rotation.y = 0.25 * turn;
    jaw.rotation.y = Math.sin(t * 5.5) * 0.12 * turn;
    jaw.rotation.z = -0.04 - Math.abs(Math.sin(t * 5.5)) * 0.06 * turn;
    // bells ring with the bass: a struck pendulum, plus the swing of the walk
    const bl = last('bass', t);
    const bage = bl ? t - bl.t : 9;
    const ring = (bl ? bl.v : 0) * Math.exp(-bage / 0.45);
    bells.forEach((b, i) => {
      const sw = ring * 0.5 * Math.sin(2 * Math.PI * (3.1 + i * 0.4) * bage) + 0.12 * Math.sin(2 * Math.PI * phi + i) * w;
      b.rotation.z = sw;
      b.rotation.x = 0.4 * ring * Math.sin(2 * Math.PI * 2.3 * bage + i);
    });
    // tail flicks on the bass
    const bass = env('bass', t, 0.3);
    tailJ.rotation.z = -1.95 + 0.12 * Math.sin(t * 2.2) + 0.15 * bass;
    tailJ.rotation.x = 0.25 * Math.sin(2 * Math.PI * phi) * w + 0.3 * bass * Math.sin(t * 9);
    // tassels and hanging pots sway
    fringe.forEach((f, i) => (f.rotation.x = (i ? 1 : -1) * (0.12 + 0.1 * Math.sin(2 * Math.PI * phi + i * Math.PI) * w)));
    pots.forEach((p, i) => {
      p.rotation.x = 0.25 * Math.sin(2 * Math.PI * phi + i * 0.7) * w + 0.05 * Math.sin(t * 1.3 + i);
      p.rotation.z = 0.15 * Math.sin(4 * Math.PI * phi + i) * w;
    });
  }
  return { group, body, seat, spout, tray, update };
}
