// FX: the steam that sings, the chai that falls, the dust in the morning light.
// THE STEAM: a ribbon leaves the kettle on the stove; its height is the bansuri's pitch at the moment it left, its width the breath.
// It trails behind the walking camel and drifts on the morning air, so the melody hangs over the street like handwriting.
// Everything is closed form in film time.
import * as THREE from 'three';
import { DUR, POURS, flute } from './score';
import { camelAt } from './path';
import { rng, sm, V3 } from './util';

const NS = 120; // samples along the steam ribbon
const SPAN = 3.8; // seconds of history it shows

function ribbonGeo(n: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3));
  g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(n * 2 * 2), 2));
  g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(n * 2), 1));
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  g.setIndex(idx);
  const uv = g.attributes.aUv as THREE.BufferAttribute;
  for (let i = 0; i < n; i++) {
    uv.setXY(i * 2, i / (n - 1), 0);
    uv.setXY(i * 2 + 1, i / (n - 1), 1);
  }
  return g;
}

const RIBBON_VS = `attribute vec2 aUv; attribute float aA; varying vec2 vUv; varying float vA; varying vec3 vW;
  void main(){ vUv = aUv; vA = aA; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

export interface FX {
  group: THREE.Group;
  update(t: number, cam: THREE.Camera, spout: THREE.Vector3, pourFrom: THREE.Vector3, pourTo: THREE.Vector3, pour: number, pourRising: boolean): void;
}

export function buildFX(): FX {
  const group = new THREE.Group();
  group.name = 'fx';

  // ---- steam ribbon ----
  const sGeo = ribbonGeo(NS);
  const sMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color('#fff6ea') } },
    vertexShader: RIBBON_VS,
    fragmentShader: `uniform float uTime; uniform vec3 uCol; varying vec2 vUv; varying float vA; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        float edge = 1.0 - pow(abs(vUv.y * 2.0 - 1.0), 1.6);
        float wisp = n(vec2(vUv.x * 38.0 - uTime * 1.3, vUv.y * 3.0 + uTime * 0.4)) * 0.6 + n(vec2(vUv.x * 90.0, vUv.y * 6.0 - uTime)) * 0.4;
        float a = vA * edge * smoothstep(0.15, 0.75, wisp + edge * 0.35);
        a *= smoothstep(1.0, 3.2, distance(cameraPosition, vW)); // thin out right in front of the lens
        gl_FragColor = vec4(uCol * (1.05 + 0.25 * wisp), a * 0.78);
        #include <colorspace_fragment>
      }`,
  });
  const steam = new THREE.Mesh(sGeo, sMat);
  steam.frustumCulled = false;
  steam.renderOrder = 5;
  group.add(steam);

  // ---- pour stream ----
  const NP = 24;
  const pGeo = ribbonGeo(NP);
  const pMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: RIBBON_VS,
    fragmentShader: `uniform float uTime; varying vec2 vUv; varying float vA; varying vec3 vW;
      void main(){
        float x = vUv.y * 2.0 - 1.0;
        float body = 1.0 - x * x;
        vec3 chai = vec3(0.55, 0.30, 0.12);
        vec3 col = chai * (0.55 + 0.6 * body) + vec3(1.0, 0.9, 0.75) * pow(max(0.0, 1.0 - abs(x - 0.35) * 5.0), 3.0) * 0.9;
        float ripple = 0.85 + 0.15 * sin(vUv.x * 60.0 - uTime * 40.0);
        gl_FragColor = vec4(col * ripple, vA * smoothstep(1.0, 0.7, abs(x)));
        #include <colorspace_fragment>
      }`,
  });
  const stream = new THREE.Mesh(pGeo, pMat);
  stream.frustumCulled = false;
  stream.renderOrder = 6;
  group.add(stream);

  // ---- splash droplets ----
  const R = rng(31);
  const ND = 16;
  const drops = POURS.flatMap((tp, i) =>
    Array.from({ length: i === POURS.length - 1 ? ND * 2 : ND }, () => ({
      tp,
      v: V3((R() - 0.5) * 1.2, 0.6 + R() * 1.4, (R() - 0.5) * 1.2),
      r: 0.006 + R() * 0.01,
    })),
  );
  const dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: '#9a5a26', roughness: 0.15 }), drops.length);
  dropMesh.frustumCulled = false;
  group.add(dropMesh);
  const dummy = new THREE.Object3D();

  // ---- dust motes in the sun ----
  const NM = 900;
  const mPos = new Float32Array(NM * 3);
  const mSeed = new Float32Array(NM);
  for (let i = 0; i < NM; i++) {
    mPos[i * 3] = (R() - 0.5) * 30;
    mPos[i * 3 + 1] = R() * 7;
    mPos[i * 3 + 2] = (R() - 0.5) * 14 + 2;
    mSeed[i] = R();
  }
  const mGeo = new THREE.BufferGeometry();
  mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  mGeo.setAttribute('aSeed', new THREE.BufferAttribute(mSeed, 1));
  const mMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uCenter: { value: V3() }, uPx: { value: 1 } },
    vertexShader: `attribute float aSeed; uniform float uTime; uniform vec3 uCenter; uniform float uPx; varying float vA;
      void main(){
        vec3 p = position;
        p.x += sin(uTime * 0.2 + aSeed * 40.0) * 0.6 + uTime * 0.15;
        p.y += sin(uTime * 0.13 + aSeed * 17.0) * 0.4 + uTime * 0.03;
        p.x = uCenter.x + mod(p.x - uCenter.x + 15.0, 30.0) - 15.0;
        p.y = mod(p.y, 7.0);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uPx * (1.0 + aSeed * 2.0) * 9.0 / -mv.z;
        vA = 0.5 + 0.5 * sin(uTime * (1.0 + aSeed * 2.0) + aSeed * 60.0);
      }`,
    fragmentShader: `varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c,c); if (d > 0.25) discard;
      gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * (0.35 * vA) * (1.0 - d * 4.0), 1.0); }`,
  });
  const motes = new THREE.Points(mGeo, mMat);
  motes.frustumCulled = false;
  group.add(motes);

  const sPos = sGeo.attributes.position as THREE.BufferAttribute;
  const sA = sGeo.attributes.aA as THREE.BufferAttribute;
  const pPos = pGeo.attributes.position as THREE.BufferAttribute;
  const pA = pGeo.attributes.aA as THREE.BufferAttribute;
  const pts: THREE.Vector3[] = Array.from({ length: NS }, () => V3());
  const wid: number[] = new Array(NS).fill(0);
  const tan = V3();
  const toCam = V3();
  const side = V3();
  const cs = { x: 0, z: 0, speed: 0, w: 0, phase: 0, stride: 0 };

  function writeRibbon(pos: THREE.BufferAttribute, aA: THREE.BufferAttribute, P: THREE.Vector3[], W: number[], A: (i: number) => number, cam: THREE.Camera) {
    const n = P.length;
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 1)];
      const b = P[Math.min(n - 1, i + 1)];
      tan.subVectors(b, a);
      if (tan.lengthSq() < 1e-10) tan.set(1, 0, 0);
      toCam.subVectors(cam.position, P[i]);
      side.crossVectors(tan, toCam).normalize().multiplyScalar(W[i]);
      pos.setXYZ(i * 2, P[i].x - side.x, P[i].y - side.y, P[i].z - side.z);
      pos.setXYZ(i * 2 + 1, P[i].x + side.x, P[i].y + side.y, P[i].z + side.z);
      const al = A(i);
      aA.setX(i * 2, al);
      aA.setX(i * 2 + 1, al);
    }
    pos.needsUpdate = true;
    aA.needsUpdate = true;
  }

  const alphas: number[] = new Array(NS).fill(0);
  function update(t: number, cam: THREE.Camera, spout: THREE.Vector3, pourFrom: THREE.Vector3, pourTo: THREE.Vector3, pour: number, pourRising: boolean) {
    sMat.uniforms.uTime.value = t;
    pMat.uniforms.uTime.value = t;
    mMat.uniforms.uTime.value = t;
    mMat.uniforms.uCenter.value.copy(cam.position);
    // ---- steam ----
    const xNow = camelAt(t, cs).x;
    for (let i = 0; i < NS; i++) {
      const age = (i / (NS - 1)) * SPAN;
      const te = t - age;
      const f = te > 0 && te < DUR + 0.5 ? flute(te) : { m: 66, breath: 0 };
      const dx = camelAt(te, cs).x - xNow;
      const pitchH = (f.m - 66) * 0.05 * sm(0, 0.45, age);
      const wob = Math.sin(te * 3.1 + age * 2.0) * 0.04 * age + Math.sin(te * 7.3) * 0.015 * age;
      pts[i].set(spout.x + dx + age * 0.38, spout.y + 0.06 + age * 0.09 + pitchH + wob, spout.z + Math.sin(te * 1.7) * 0.05 * age);
      wid[i] = (0.012 + 0.075 * f.breath) * (1 + age * 0.45);
      alphas[i] = Math.min(1, f.breath * 1.3) * Math.pow(1 - age / SPAN, 1.4) * sm(0, 0.08, age);
    }
    writeRibbon(sPos, sA, pts, wid, (i) => alphas[i], cam);

    // ---- pour stream ----
    stream.visible = pour > 0.01;
    if (stream.visible) {
      const P: THREE.Vector3[] = [];
      const W: number[] = [];
      const u0 = pourRising ? 0 : 1 - pour;
      const u1 = pourRising ? pour : 1;
      for (let i = 0; i < NP; i++) {
        const u = u0 + (u1 - u0) * (i / (NP - 1));
        // a falling stream: leaves the spout with a little forward speed, then gravity takes it
        const p = V3().lerpVectors(pourFrom, pourTo, u);
        p.x += Math.sin(u * Math.PI) * 0.02;
        p.y += Math.sin(u * Math.PI) * 0.015;
        P.push(p);
        W.push(0.014 * (1 - u * 0.4));
      }
      writeRibbon(pPos, pA, P, W, () => 0.95, cam);
    }

    // ---- splashes ----
    drops.forEach((d, i) => {
      const age = t - d.tp;
      if (age < 0 || age > 0.55) {
        dummy.scale.setScalar(0);
      } else {
        dummy.position.set(pourTo.x + d.v.x * age * 0.35, pourTo.y + d.v.y * age * 0.5 - 4.9 * age * age, pourTo.z + d.v.z * age * 0.35);
        dummy.scale.setScalar(d.r * (1 - age / 0.55));
      }
      dummy.updateMatrix();
      dropMesh.setMatrixAt(i, dummy.matrix);
    });
    dropMesh.instanceMatrix.needsUpdate = true;
  }

  return {
    group,
    update,
  };
}

export function setMotePixelRatio(fx: FX, px: number) {
  const m = fx.group.children.find((c) => c instanceof THREE.Points) as THREE.Points | undefined;
  if (m) (m.material as THREE.ShaderMaterial).uniforms.uPx.value = px;
}
