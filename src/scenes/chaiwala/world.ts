// WORLD: an old Rawalpindi bazaar street at dawn. Shops with rolling shutters that open on the beat, hand-painted signs,
// balconies and jharokhas, water tanks on every roof, a tangle of wires, bunting across the street, pigeons that take off
// when the camel comes, a mosque far behind the roofs and hazy hills beyond. All static pieces are merged per material.
import * as THREE from 'three';
import { CUE, SHUTTERS } from './score';
import { Batch, mat, rng, sm, V3 } from './util';
import { PAL, SHUTTER_COLS, WALLS, clothMat, felt, makeMaterials, pavingTex, shutterTex, signTex, stripeTex, type Mats } from './look';

export const STREET = { back: -5.2, front: 13, x0: -48, x1: 48 };

const SIGNS: [string, string, string, string][] = [
  ['کریانہ سٹور', 'KARYANA STORE', '#1f5f8f', '#f6e7b0'],
  ['مٹھائی گھر', 'MITHAI GHAR', '#c4362a', '#fff1c4'],
  ['کپڑا ہاؤس', 'CLOTH HOUSE', '#f2c232', '#7a1f1f'],
  ['جوتا مرکز', 'SHOE CENTRE', '#2f7a4f', '#ffffff'],
  ['برتن سٹور', 'BARTAN STORE', '#ffffff', '#1f3f7a'],
  ['ٹیلر ماسٹر', 'TAILOR MASTER', '#5a2f7a', '#ffe28a'],
  ['ریڈیو مرمت', 'RADIO REPAIR', '#e46f2f', '#ffffff'],
  ['دودھ دہی', 'DOODH DAHI', '#f4ead6', '#1f5f3f'],
  ['بک ڈپو', 'BOOK DEPOT', '#1f2f55', '#f2c232'],
  ['پان شاپ', 'PAAN SHOP', '#2f9a63', '#fff8e0'],
];

interface Shutter {
  mesh: THREE.Mesh;
  t0: number; // -1 = already open, Infinity = stays shut
  h: number;
  x: number;
  front: boolean;
}

export interface World {
  group: THREE.Group;
  sky: THREE.Mesh;
  skyU: { sunDir: { value: THREE.Vector3 }; zen: { value: THREE.Color }; hor: { value: THREE.Color }; sunCol: { value: THREE.Color } };
  /** x of the shops that roll their shutters up on the beat, in SHUTTERS order */
  cueX: number[];
  update(t: number): void;
}

export function buildWorld(): World {
  const group = new THREE.Group();
  group.name = 'world';
  const M: Mats = makeMaterials();
  const B = new Batch();
  const R = rng(1947);
  const rr = (a: number, b: number) => a + (b - a) * R();
  const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
  const shutters: Shutter[] = [];
  const boxG = new THREE.BoxGeometry(1, 1, 1);
  const cylG = new THREE.CylinderGeometry(1, 1, 1, 16);
  const sphG = new THREE.SphereGeometry(1, 16, 10);

  /** add a box in a frame (row matrix) */
  const box = (F: THREE.Matrix4, key: string, w: number, h: number, d: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, ry = 0, rx = 0, rz = 0) =>
    B.add(key, boxG, F.clone().multiply(mat(x, y, z, rx, ry, rz, w, h, d)), color);
  const cyl = (F: THREE.Matrix4, key: string, r: number, h: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, rx = 0, rz = 0) =>
    B.add(key, cylG, F.clone().multiply(mat(x, y, z, rx, 0, rz, r, h, r)), color);

  const darker = (c: string, k: number) => new THREE.Color(c).multiplyScalar(k);

  // ---- ground: brick street, kerbs, sidewalks, open chowk on the lens side --------------------------------
  const pave = pavingTex();
  pave.repeat.set(160, 42);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 140).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: pave, roughness: 0.95 }));
  ground.position.set(80, 0, 3);
  ground.receiveShadow = true;
  group.add(ground);
  const I = new THREE.Matrix4();
  box(I, 'paint', 110, 0.16, 1.6, 0, 0.08, STREET.back + 0.8, '#cbbfa8');
  box(I, 'paint', 110, 0.18, 0.18, 0, 0.09, STREET.back + 1.6, '#a89c88');
  // open drain line along the far kerb
  box(I, 'dark', 110, 0.02, 0.3, 0, 0.005, STREET.back + 1.85, '#3d352d');

  // ---- buildings ---------------------------------------------------------------------------------------
  let shopIx = 0;
  const shutterMat = new THREE.MeshStandardMaterial({ map: shutterTex(), roughness: 0.55, metalness: 0.45, color: '#ffffff' });
  const signMats = SIGNS.map(([u, e, bg, fg]) => new THREE.MeshStandardMaterial({ map: signTex(u, e, bg, fg), roughness: 0.6 }));
  const awnTex = [stripeTex('#cf3a2b', '#f3e6c8'), stripeTex('#2a9d9a', '#f3e6c8'), stripeTex('#f2c232', '#2f6db5'), stripeTex('#2f9a63', '#f6f0e0')];
  const awnMats = awnTex.map((t) => clothMat(t));

  const building = (F: THREE.Matrix4, w: number, floors: number, front: boolean) => {
    const wall = pick(WALLS);
    const H0 = 3.4;
    const FH = 3.0;
    const H = H0 + floors * FH;
    const trim = darker(wall, 0.82);
    // pillars + lintel
    box(F, 'paint', 0.45, H0, 0.5, -w / 2 + 0.225, H0 / 2, -0.25, wall);
    box(F, 'paint', 0.45, H0, 0.5, w / 2 - 0.225, H0 / 2, -0.25, wall);
    const ow = w - 0.9;
    const oh = 2.7;
    box(F, 'paint', w, H0 - oh, 0.5, 0, oh + (H0 - oh) / 2, -0.25, wall);
    // shop interior
    const inner = darker(wall, 0.55);
    box(F, 'paint', ow, oh, 0.1, 0, oh / 2, -3.0, inner);
    box(F, 'paint', 0.1, oh, 3, -ow / 2, oh / 2, -1.5, inner);
    box(F, 'paint', 0.1, oh, 3, ow / 2, oh / 2, -1.5, inner);
    box(F, 'paint', ow, 0.1, 3, 0, oh, -1.5, darker(wall, 0.4));
    box(F, 'paint', ow, 0.22, 3.1, 0, 0.11, -1.5, '#9a8a74');
    for (let s = 0; s < 3; s++) {
      const y = 0.8 + s * 0.6;
      box(F, 'wood', ow - 0.3, 0.05, 0.45, 0, y, -2.75, PAL.wood);
      for (let g = -ow / 2 + 0.35; g < ow / 2 - 0.3; g += rr(0.18, 0.34)) {
        const gh = rr(0.15, 0.4);
        box(F, 'wood', rr(0.1, 0.22), gh, rr(0.15, 0.3), g, y + 0.025 + gh / 2, -2.75, pick([PAL.red, PAL.yellow, PAL.green, PAL.blue, PAL.orange, PAL.cream, PAL.pink, '#ffffff']));
      }
    }
    box(F, 'wood', ow * 0.8, 0.9, 0.5, rr(-0.2, 0.2), 0.45 + 0.22, -0.75, pick(['#8a5a35', '#6f8f9a', '#a8553f', '#2f6f5a']));
    B.add('glow', sphG, F.clone().multiply(mat(0, oh - 0.25, -1.2, 0, 0, 0, 0.07)), '#ffd9a0');
    // shutter (separate mesh, animated) + its roll box
    const shop = shopIx++;
    const shutFrame = new THREE.Group();
    shutFrame.matrixAutoUpdate = false;
    shutFrame.matrix.copy(F);
    const sm_ = new THREE.Mesh(boxG, shutterMat.clone());
    (sm_.material as THREE.MeshStandardMaterial).color.set(pick(SHUTTER_COLS));
    (sm_.material as THREE.MeshStandardMaterial).map = shutterMat.map!.clone();
    (sm_.material as THREE.MeshStandardMaterial).map!.repeat.set(1, 3);
    sm_.scale.set(ow, oh, 0.05);
    sm_.position.set(0, oh / 2, -0.06);
    sm_.castShadow = sm_.receiveShadow = true;
    shutFrame.add(sm_);
    group.add(shutFrame);
    shutters.push({ mesh: sm_, t0: R() < 0.12 ? Infinity : -1, h: oh, x: F.elements[12], front });
    cyl(F, 'metal', 0.14, ow, 0, oh + 0.12, -0.12, '#8a8a8a', 0, Math.PI / 2);
    // sign board
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(ow, 3.6), 0.62), signMats[shop % signMats.length]);
    sign.matrixAutoUpdate = false;
    sign.matrix.copy(F.clone().multiply(mat(0, oh + 0.36, 0.03)));
    group.add(sign);
    // awning on some shops
    if (R() < 0.55) {
      const aw = new THREE.Mesh(new THREE.PlaneGeometry(ow + 0.3, 1.3, 8, 1), awnMats[shop % awnMats.length]);
      aw.matrixAutoUpdate = false;
      aw.matrix.copy(F.clone().multiply(mat(0, oh - 0.05, 0.6, -1.05, 0, 0)));
      aw.castShadow = true;
      aw.receiveShadow = true;
      group.add(aw);
    }
    // upper floors
    box(F, 'paint', w, floors * FH, 8, 0, H0 + (floors * FH) / 2, -4, wall);
    for (let f = 0; f < floors; f++) {
      const y0 = H0 + f * FH;
      box(F, 'paint', w + 0.04, 0.14, 0.12, 0, y0 + 0.07, 0.04, trim);
      const n = Math.max(1, Math.floor((w - 0.6) / 1.55));
      const jhar = f === 0 && R() < 0.3;
      const balcony = !jhar && f < floors - 0 && R() < 0.4;
      for (let k = 0; k < n; k++) {
        const x = -w / 2 + (w / n) * (k + 0.5);
        const wy = y0 + 1.55;
        box(F, 'glass', 0.8, 1.3, 0.04, x, wy, 0.0, '#2a3440');
        const fc = pick(['#f3efe6', '#5a3a28', '#2f6f8f', '#3f7f5f']);
        box(F, 'wood', 0.92, 0.07, 0.08, x, wy + 0.68, 0.03, fc);
        box(F, 'wood', 0.92, 0.07, 0.12, x, wy - 0.68, 0.05, fc);
        box(F, 'wood', 0.07, 1.36, 0.08, x - 0.43, wy, 0.03, fc);
        box(F, 'wood', 0.07, 1.36, 0.08, x + 0.43, wy, 0.03, fc);
        // shutters open at odd angles
        const sc = pick(['#2f7f9f', '#3f8f5f', '#8f3f2f', '#c9a35a', '#5f6f9f']);
        const a1 = rr(0.4, 1.6);
        const a2 = rr(0.4, 1.6);
        box(F, 'wood', 0.42, 1.3, 0.04, x - 0.43 - Math.cos(a1) * 0.21, wy, Math.sin(a1) * 0.21, sc, a1);
        box(F, 'wood', 0.42, 1.3, 0.04, x + 0.43 + Math.cos(a2) * 0.21, wy, Math.sin(a2) * 0.21, sc, -a2);
        if (R() < 0.18) box(F, 'metal', 0.75, 0.42, 0.5, x, wy - 1.0, 0.25, '#e8e8e2'); // AC unit
        if (R() < 0.25 && !jhar) {
          // a pot of geraniums on the sill
          cyl(F, 'paint', 0.12, 0.18, x + rr(-0.2, 0.2), wy - 0.6, 0.12, PAL.clay);
          B.add('cloth', sphG, F.clone().multiply(mat(x, wy - 0.42, 0.12, 0, 0, 0, 0.16, 0.12, 0.16)), pick(['#3f8f3f', '#4f9f45']));
        }
      }
      if (jhar) {
        // wooden jharokha balcony, carved and painted
        const jw = Math.min(w - 0.6, 2.6);
        const jc = pick(['#6a4028', '#7a4a2c', '#2f5f6f', '#5a3a6a']);
        box(F, 'wood', jw, 1.9, 0.7, 0, y0 + 1.5, 0.38, jc);
        box(F, 'wood', jw + 0.2, 0.12, 0.85, 0, y0 + 0.5, 0.42, darker(jc, 0.8).getStyle());
        box(F, 'wood', jw + 0.2, 0.15, 0.85, 0, y0 + 2.5, 0.42, darker(jc, 0.8).getStyle());
        for (let k = 0; k < 3; k++) {
          const x = -jw / 2 + (jw / 3) * (k + 0.5);
          box(F, 'glass', jw / 3 - 0.25, 1.0, 0.04, x, y0 + 1.55, 0.74, '#262c34');
          cyl(F, 'glass', (jw / 3 - 0.25) / 2, 0.04, x, y0 + 2.05, 0.74, '#262c34', Math.PI / 2);
        }
        for (const s of [-1, 1]) B.add('wood', boxG, F.clone().multiply(mat((s * jw) / 2.4, y0 + 0.25, 0.3, 0.6, 0, 0, 0.16, 0.6, 0.16)), jc);
      } else if (balcony) {
        const bw = w * rr(0.5, 0.85);
        box(F, 'paint', bw, 0.12, 0.9, 0, y0 + 0.06, 0.45, trim);
        const bars = Math.floor(bw / 0.14);
        for (let k = 0; k <= bars; k++) box(F, 'metal', 0.025, 0.9, 0.025, -bw / 2 + (bw / bars) * k, y0 + 0.57, 0.88, '#2c3a3a');
        box(F, 'metal', bw, 0.05, 0.05, 0, y0 + 1.04, 0.88, '#2c3a3a');
        box(F, 'metal', bw, 0.03, 0.03, 0, y0 + 0.5, 0.88, '#2c3a3a');
        // washing on the rail
        for (let k = 0; k < 4; k++) if (R() < 0.6) box(F, 'cloth', rr(0.35, 0.6), rr(0.4, 0.8), 0.02, -bw / 2 + (bw / 4) * (k + 0.5), y0 + 0.75, 0.92, pick([PAL.pink, PAL.blue, '#ffffff', PAL.yellow, PAL.green, PAL.purple]));
      }
    }
    // roof: parapet, water tank, sometimes a pigeon coop or a dish
    box(F, 'paint', w, 0.7, 0.18, 0, H + 0.35, -0.09, trim);
    box(F, 'paint', 0.18, 0.7, 8, -w / 2 + 0.09, H + 0.35, -4, trim);
    const tx = rr(-w / 2 + 0.8, w / 2 - 0.8);
    cyl(F, 'dark', rr(0.45, 0.6), 1.05, tx, H + 0.55, -rr(1.5, 4), pick(['#1c1c22', '#1f2f45', '#2a2a2a']));
    if (R() < 0.3) box(F, 'wood', 1.2, 0.9, 0.9, -tx * 0.5, H + 0.45, -3, '#5a4a3a');
    if (R() < 0.35) {
      const dish = new THREE.SphereGeometry(0.4, 12, 6, 0, Math.PI * 2, 0, 0.9);
      B.add('metal', dish, F.clone().multiply(mat(tx * -0.7, H + 0.9, -1.2, -1.1, 0, 0)), '#dcdcdc');
    }
    return H;
  };

  // back row along the far kerb
  const rowTops: { x: number; H: number; F: THREE.Matrix4 }[] = [];
  for (let x = STREET.x0; x < STREET.x1; ) {
    const w = rr(3.6, 5.4);
    const floors = 1 + Math.floor(rr(1, 3.99));
    const F = new THREE.Matrix4().makeTranslation(x + w / 2, 0, STREET.back - rr(0, 0.25));
    const H = building(F, w, floors, false);
    rowTops.push({ x: x + w / 2, H, F });
    x += w + 0.04;
  }
  // the shops in view of the opening shot roll their shutters up on the beat, nearest first
  const cue = shutters
    .filter((s) => !s.front && s.x > -1 && s.x < 20)
    .sort((a, b) => a.x - b.x)
    .slice(0, SHUTTERS.length);
  cue.forEach((s, k) => (s.t0 = SHUTTERS[k]));
  const cueX = cue.map((s) => s.x);
  // front row across the chowk, facing the street
  for (let x = STREET.x0; x < STREET.x1; ) {
    const w = rr(4, 6);
    const floors = 1 + Math.floor(rr(1, 3.5));
    const F = new THREE.Matrix4().makeTranslation(x + w / 2, 0, STREET.front + rr(0, 0.5)).multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    building(F, w, floors, true);
    x += w + 0.04;
  }
  // the street closes on a big old haveli at the west end; the east end stays open to the sunrise
  for (const s of [-1]) {
    const F = new THREE.Matrix4().makeTranslation(s * 52, 0, 4).multiply(new THREE.Matrix4().makeRotationY((-s * Math.PI) / 2));
    building(F, 20, 4, true);
  }

  // ---- electric poles and the wire tangle -------------------------------------------------------------
  const wireG: THREE.BufferGeometry[] = [];
  const wire = (a: THREE.Vector3, b: THREE.Vector3, sag: number, r = 0.012) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      pts.push(a.clone().lerp(b, u).add(V3(0, -sag * 4 * u * (1 - u), 0)));
    }
    wireG.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, r, 4, false));
  };
  const poles: THREE.Vector3[] = [];
  for (let x = -44; x <= 44; x += rr(8, 10.5)) {
    const p = V3(x, 0, STREET.back + 1.1);
    poles.push(p);
    const F = new THREE.Matrix4();
    cyl(F, 'metal', 0.11, 8, p.x, 4, p.z, '#6f6a62');
    box(F, 'metal', 1.4, 0.1, 0.1, p.x, 7.4, p.z, '#4a4640');
    box(F, 'metal', 1.0, 0.08, 0.08, p.x, 6.6, p.z, '#4a4640');
    box(F, 'metal', 0.35, 0.5, 0.25, p.x, 5.2, p.z + 0.15, '#7a7a72'); // transformer box
  }
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i];
    const b = poles[i + 1];
    for (const [dx, y] of [[-0.6, 7.45], [0.6, 7.45], [-0.4, 6.65], [0.4, 6.65], [0, 7.45]] as [number, number][]) wire(V3(a.x + dx, y, a.z), V3(b.x + dx, y, b.z), rr(0.25, 0.6));
    // drops to the houses
    for (let k = 0; k < 3; k++) {
      const x = a.x + rr(0, b.x - a.x);
      wire(V3(a.x + rr(-0.6, 0.6), rr(6.5, 7.4), a.z), V3(x, rr(3.6, 6), STREET.back - 0.05), rr(0.1, 0.4), 0.008);
    }
    // and across the street
    if (R() < 0.7) wire(V3(a.x, 7.3, a.z), V3(a.x + rr(-4, 4), rr(5.5, 7.5), STREET.front), rr(0.6, 1.4), 0.01);
  }
  // bunting across the street
  const flagG = new THREE.BufferGeometry();
  flagG.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.13, 0, 0, 0.13, 0, 0, 0, -0.32, 0]), 3));
  flagG.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  flagG.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 0.5, 0]), 2));
  for (const bx of [-14, -4.5, 6, 17, 29]) {
    const a = V3(bx, 5.6, STREET.back);
    const b = V3(bx + rr(-3, 3), 5.9, STREET.front);
    wire(a, b, 1.0, 0.008);
    const n = 46;
    for (let i = 1; i < n; i++) {
      const u = i / n;
      const p = a.clone().lerp(b, u).add(V3(0, -1.0 * 4 * u * (1 - u), 0));
      const yaw = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2;
      B.add('cloth', flagG, mat(p.x, p.y, p.z, rr(-0.15, 0.15), yaw, 0), pick([PAL.red, PAL.yellow, PAL.green, PAL.blue, PAL.pink, PAL.orange, '#ffffff']));
    }
  }
  const wireMesh = new THREE.Mesh(mergeTubes(wireG), M.wire);
  wireMesh.castShadow = true;
  group.add(wireMesh);

  // ---- street furniture: fruit carts, crates, a charpai, pots ------------------------------------------
  const cart = (x: number, z: number, ry: number, fruit: string) => {
    const F = new THREE.Matrix4().makeTranslation(x, 0, z).multiply(new THREE.Matrix4().makeRotationY(ry));
    box(F, 'wood', 1.8, 0.12, 1.0, 0, 0.85, 0, PAL.woodL);
    box(F, 'wood', 1.8, 0.18, 0.05, 0, 0.98, 0.5, PAL.blue);
    box(F, 'wood', 1.8, 0.18, 0.05, 0, 0.98, -0.5, PAL.blue);
    for (const s of [-1, 1]) {
      B.add('wood', new THREE.TorusGeometry(0.32, 0.04, 6, 16), F.clone().multiply(mat(-0.3, 0.36, s * 0.55)), '#3a2a20');
      box(F, 'wood', 0.05, 0.85, 0.05, 0.85, 0.42, s * 0.42, PAL.wood);
    }
    box(F, 'wood', 1.2, 0.05, 0.05, -1.3, 0.95, 0.3, PAL.wood, 0, 0, 0.1);
    box(F, 'wood', 1.2, 0.05, 0.05, -1.3, 0.95, -0.3, PAL.wood, 0, 0, 0.1);
    for (let i = 0; i < 40; i++) {
      const fx = rr(-0.8, 0.8);
      const fz = rr(-0.42, 0.42);
      const fy = 0.95 + 0.12 * Math.cos(fx * 1.8) * Math.cos(fz * 3) + rr(0, 0.05);
      B.add('paint', sphG, F.clone().multiply(mat(fx, fy, fz, 0, 0, 0, 0.075)), fruit);
    }
  };
  cart(-9.5, STREET.back + 2.6, 0.15, PAL.orange);
  cart(9.0, STREET.back + 2.4, -0.1, '#e8d04a');
  cart(-22, 8.5, 0.6, '#c43a3a');
  // charpai (rope bed) in the chowk
  {
    const F = new THREE.Matrix4().makeTranslation(-6.5, 0, 9.2).multiply(new THREE.Matrix4().makeRotationY(0.25));
    for (const [x, z] of [[-0.9, -0.45], [0.9, -0.45], [-0.9, 0.45], [0.9, 0.45]]) cyl(F, 'wood', 0.05, 0.5, x, 0.25, z, PAL.wood);
    box(F, 'wood', 1.9, 0.07, 0.07, 0, 0.47, -0.45, PAL.woodL);
    box(F, 'wood', 1.9, 0.07, 0.07, 0, 0.47, 0.45, PAL.woodL);
    box(F, 'wood', 0.07, 0.07, 0.9, -0.9, 0.47, 0, PAL.woodL);
    box(F, 'wood', 0.07, 0.07, 0.9, 0.9, 0.47, 0, PAL.woodL);
    box(F, 'cloth', 1.8, 0.02, 0.86, 0, 0.47, 0, '#d9c89a');
    for (let i = -8; i <= 8; i++) box(F, 'cloth', 0.02, 0.025, 0.86, i * 0.1, 0.48, 0, '#a8905e');
  }
  for (let i = 0; i < 10; i++) {
    const F = new THREE.Matrix4().makeTranslation(rr(-40, 40), 0, STREET.back + 0.9 + rr(-0.2, 0.3));
    box(F, 'wood', 0.55, 0.38, 0.4, 0, 0.35, 0, pick(['#c99a5a', '#b4824a', '#2f6db5', '#cf3a2b']));
    if (R() < 0.5) box(F, 'wood', 0.55, 0.38, 0.4, rr(-0.05, 0.05), 0.73, 0, pick(['#c99a5a', '#b4824a']), rr(-0.2, 0.2));
  }

  // ---- far away: the mosque behind the roofs, the town, the hills ----------------------------------
  {
    const F = new THREE.Matrix4().makeTranslation(-12, 0, -34);
    box(F, 'paint', 16, 10, 10, 0, 5, 0, '#efe4d2');
    const dome = new THREE.SphereGeometry(4.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    B.add('paint', dome, F.clone().multiply(mat(0, 10, 0, 0, 0, 0, 1, 1.15, 1)), '#f4efe6');
    cyl(F, 'paint', 0.15, 2.2, 0, 15.8, 0, '#d4a53f');
    for (const s of [-1, 1]) {
      cyl(F, 'paint', 0.75, 22, s * 9.5, 11, 0, '#efe4d2');
      cyl(F, 'paint', 1.05, 0.3, s * 9.5, 14, 0, '#dccbb0');
      cyl(F, 'paint', 1.05, 0.3, s * 9.5, 19, 0, '#dccbb0');
      B.add('paint', new THREE.ConeGeometry(0.8, 2.4, 16), F.clone().multiply(mat(s * 9.5, 23.2, 0)), '#3f8f6f');
    }
  }
  for (let i = 0; i < 70; i++) {
    const x = rr(-130, 130);
    const z = rr(-90, -30);
    if (Math.abs(x + 12) < 14 && z > -42) continue;
    const h = rr(5, 16);
    const F = new THREE.Matrix4().makeTranslation(x, 0, z);
    box(F, 'paint', rr(5, 12), h, rr(5, 10), 0, h / 2, 0, pick(WALLS));
    if (R() < 0.5) cyl(F, 'dark', 0.5, 1, rr(-2, 2), h + 0.5, 0, '#1c1c22');
  }
  // the town carries on past the east end, low and hazy, leaving the middle open
  for (let i = 0; i < 26; i++) {
    const x = rr(56, 160);
    const z = R() < 0.5 ? rr(-40, -7) : rr(15, 45);
    const h = rr(4, 11);
    const F = new THREE.Matrix4().makeTranslation(x, 0, z);
    box(F, 'paint', rr(5, 10), h, rr(5, 9), 0, h / 2, 0, pick(WALLS));
    if (R() < 0.5) cyl(F, 'dark', 0.5, 1, rr(-2, 2), h + 0.5, 0, '#1c1c22');
  }
  // low hills beyond the open east end of the street, where the sun comes up
  for (let i = 0; i < 6; i++) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(rr(70, 120), rr(30, 55), 7, 1), felt(i % 2 ? '#8a9a8a' : '#7f8f86', 1));
    hill.position.set(330 + rr(-30, 60), 5, -150 + i * 60 + rr(-20, 20));
    group.add(hill);
  }
  for (let i = 0; i < 9; i++) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(rr(90, 160), rr(55, 95), 7, 1), felt(i % 2 ? '#6f8a6a' : '#5f7a68', 1));
    hill.position.set(-300 + i * 75 + rr(-20, 20), 10, -330 + rr(-40, 30));
    hill.rotation.y = rr(0, 3);
    group.add(hill);
  }

  // ---- merge everything static ----
  const merged = B.build(M as unknown as Record<string, THREE.Material>);
  group.add(merged);

  // ---- sky dome ---------------------------------------------------------------------------------
  const skyU = {
    sunDir: { value: V3(0.5, 0.2, -0.8).normalize() },
    zen: { value: new THREE.Color('#5d86c0') },
    hor: { value: new THREE.Color('#f2c69a') },
    sunCol: { value: new THREE.Color('#ffd7a0') },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: skyU,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
      fragmentShader: `uniform vec3 sunDir, zen, hor, sunCol; varying vec3 vDir;
        void main(){ vec3 d = normalize(vDir); float h = max(d.y, 0.0);
          vec3 c = mix(hor, zen, pow(h, 0.45));
          float s = max(dot(d, sunDir), 0.0);
          c += sunCol * (pow(s, 900.0) * 30.0 + pow(s, 12.0) * 0.35 + pow(s, 3.0) * 0.12);
          c = mix(c, hor * 0.85, smoothstep(0.0, -0.2, d.y));
          gl_FragColor = vec4(c, 1.0); }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  group.add(sky);

  // ---- pigeons: pecking in the street until the camel comes, then the whole flock goes up -------------
  const NP = 26;
  const pBody = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 10, 8).scale(1.5, 1, 1), felt('#8a8f9a', 0.8), NP);
  const wingGeo = new THREE.PlaneGeometry(0.26, 0.12).translate(0, 0, 0.0).rotateX(-Math.PI / 2).translate(0, 0, 0.13);
  const pWing = new THREE.InstancedMesh(wingGeo, new THREE.MeshStandardMaterial({ color: '#7a7f8c', roughness: 0.85, side: THREE.DoubleSide }), NP * 2);
  const pHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 8, 6), felt('#5a6f7a', 0.6), NP);
  [pBody, pWing, pHead].forEach((m) => {
    m.castShadow = true;
    m.frustumCulled = false;
    group.add(m);
  });
  const pig = Array.from({ length: NP }, (_, i) => ({
    x: rr(-3.5, 2.5),
    z: rr(0.8, 3.2),
    yaw: rr(0, 6.28),
    delay: rr(0, 0.5) + (i % 3) * 0.08,
    dir: V3(rr(-0.6, 0.6), rr(0.55, 0.9), rr(-0.9, -0.2)).normalize(),
    speed: rr(5, 8),
    ph: rr(0, 6.28),
  }));
  const dummy = new THREE.Object3D();
  const wingQ = new THREE.Object3D();

  function update(t: number) {
    for (const s of shutters) {
      const open = s.t0 === Infinity ? 0 : s.t0 < 0 ? 1 : sm(s.t0, s.t0 + 0.72, t);
      // a rolling shutter: slides up into its box, a little judder as it goes
      const judder = open > 0 && open < 1 ? Math.sin(t * 60) * 0.01 : 0;
      s.mesh.scale.y = s.h * (1 - open) + 0.05;
      s.mesh.position.y = s.h - (s.h * (1 - open) + 0.05) / 2 + judder;
    }
    pig.forEach((p, i) => {
      const ft = t - CUE.scatter - p.delay;
      let x = p.x;
      let y = 0.11;
      let z = p.z;
      let yaw = p.yaw + Math.sin(t * 0.7 + p.ph) * 0.6;
      let flap = 0;
      let pitch = 0;
      if (ft > 0) {
        const d = p.speed * ft + 0.5 * 2 * ft * ft;
        x += p.dir.x * d;
        y += p.dir.y * d;
        z += p.dir.z * d;
        yaw = Math.atan2(-p.dir.z, p.dir.x);
        flap = Math.sin(t * 38 + p.ph) * 1.1;
        pitch = 0.5;
      } else {
        // peck, hop
        const peck = Math.max(0, Math.sin(t * 5 + p.ph * 3)) ** 8;
        pitch = -peck * 0.7;
        const hop = Math.max(0, Math.sin(t * 1.3 + p.ph)) ** 20;
        x += Math.cos(yaw) * hop * 0.1;
        z -= Math.sin(yaw) * hop * 0.1;
        y += hop * 0.04;
      }
      const hide = y > 60 ? 0 : 1;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, yaw, pitch);
      dummy.scale.setScalar(hide);
      dummy.updateMatrix();
      pBody.setMatrixAt(i, dummy.matrix);
      wingQ.position.set(0.12, 0.08, 0);
      wingQ.updateMatrix();
      const head = dummy.matrix.clone().multiply(wingQ.matrix);
      pHead.setMatrixAt(i, head);
      for (let s = 0; s < 2; s++) {
        const sgn = s ? 1 : -1;
        wingQ.position.set(0, 0.04, 0);
        wingQ.rotation.set(sgn * (ft > 0 ? flap + 0.2 : 1.35), s ? 0 : Math.PI, 0);
        wingQ.scale.set(1, 1, 1);
        wingQ.updateMatrix();
        pWing.setMatrixAt(i * 2 + s, dummy.matrix.clone().multiply(wingQ.matrix));
      }
    });
    pBody.instanceMatrix.needsUpdate = true;
    pWing.instanceMatrix.needsUpdate = true;
    pHead.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return { group, sky, skyU, cueX, update };
}

function mergeTubes(list: THREE.BufferGeometry[]) {
  let total = 0;
  for (const g of list) total += g.index ? g.index.count : g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  let o = 0;
  for (const g of list) {
    const ng = g.index ? g.toNonIndexed() : g;
    pos.set(ng.attributes.position.array as Float32Array, o * 3);
    nor.set(ng.attributes.normal.array as Float32Array, o * 3);
    o += ng.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.computeBoundingSphere();
  return out;
}
