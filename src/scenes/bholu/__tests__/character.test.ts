import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { blendPose, makeCharacter, resolveFace, NEUTRAL_FACE, type Pose, type FaceControls } from '../characters/character';
import { buildFace, type FaceOpts } from '../characters/face';
import { PAL, clay, canvasTex } from '../look';

const OPTS: FaceOpts[] = [
  { eyeSpacing: 0.5, eyeSize: 0.12, browColor: '#222', mouthWidth: 0.5, hasTeeth: true, muzzle: 'buffalo' },
  { eyeSpacing: 0.3, eyeSize: 0.08, browColor: '#3a2418', mouthWidth: 0.16, hasTeeth: true, muzzle: 'girl' },
  { eyeSpacing: 0.2, eyeSize: 0.05, browColor: '#1d5a22', mouthWidth: 0.1, hasTeeth: false, muzzle: 'beak' },
];

const BUSY: FaceControls = {
  eyeOpenL: 0.2, eyeOpenR: 0.9, lookX: 0.6, lookY: -0.4, browL: 0.7, browR: -0.5, browUp: 0.4,
  mouth: { grin: 0.6, yawn: 0.3 }, mouthOpen: 0.5, cheekPuff: 0.8, blush: 0.7, squash: 0.3,
  teethClean: 0.2, backTeethClean: 0.9, xEyes: 0.5,
};

/** World matrices of every node in the tree, in traversal order. */
function snapshot(o: THREE.Object3D): number[][] {
  o.updateMatrixWorld(true);
  const out: number[][] = [];
  o.traverse((n) => {
    out.push([...n.matrixWorld.elements, n.visible ? 1 : 0]);
    const m = (n as THREE.Mesh).isMesh ? (n as THREE.Mesh) : null;
    if (m) {
      const pos = m.geometry.attributes.position.array as ArrayLike<number>;
      out.push(Array.from(pos));
      const mat = m.material as THREE.MeshPhysicalMaterial;
      if (mat.color) out.push([mat.color.r, mat.color.g, mat.color.b, mat.opacity]);
    }
  });
  return out;
}

describe('blendPose', () => {
  it('blendPose midpoint', () => {
    const a: Pose = { joints: { head: [0, 0, 0] }, face: { mouth: { grin: 1 } } };
    const b: Pose = { joints: { head: [1, 2, 0] }, face: { mouth: { o: 1 } } };
    const m = blendPose(a, b, 0.5);
    expect(m.joints.head).toEqual([0.5, 1, 0]);
    expect(m.face.mouth).toEqual({ grin: 0.5, o: 0.5 });
  });

  it('blendPose endpoints', () => {
    const a: Pose = {
      root: { pos: [0.1, 0.2, 0.3], rotY: 0.7 },
      joints: { head: [0.1, 0.3, 0.7], tail: [0.2, -0.4, 0.9] },
      face: { eyeOpenL: 0.1, lookX: 0.3, mouth: { smile: 0.3, o: 0.7 }, teethClean: 0.1, xEyes: 0.3 },
    };
    const b: Pose = {
      root: { pos: [1.7, -0.3, 0.9], rotY: -1.1 },
      joints: { head: [0.7, -0.2, 0.3], tail: [-0.6, 0.1, 0.3] },
      face: { eyeOpenL: 0.9, lookX: -0.7, mouth: { smile: 0.9, o: 0.1 }, teethClean: 0.3, xEyes: 0.9 },
    };
    expect(blendPose(a, b, 0)).toEqual(a);
    expect(blendPose(a, b, 1)).toEqual(b);
  });

  it('blendPose teeth independent', () => {
    const a: Pose = { joints: {}, face: { teethClean: 1, backTeethClean: 0 } };
    const b: Pose = { joints: {}, face: { teethClean: 1, backTeethClean: 1 } };
    const m = blendPose(a, b, 0.5);
    expect(m.face.teethClean).toBe(1);
    expect(m.face.backTeethClean).toBe(0.5);
  });

  it('missing joints count as 0, missing face keys come from NEUTRAL_FACE', () => {
    const a: Pose = { joints: { head: [1, 1, 1] }, face: { blush: 1 } };
    const b: Pose = { joints: { jaw: [0.4, 0, 0] }, face: {} };
    const m = blendPose(a, b, 0.5);
    expect(m.joints.head).toEqual([0.5, 0.5, 0.5]);
    expect(m.joints.jaw).toEqual([0.2, 0, 0]);
    expect(m.face.blush).toBe((1 + NEUTRAL_FACE.blush) / 2);
    expect(m.root).toBeUndefined();
  });
});

describe('buildFace', () => {
  for (const o of OPTS) {
    it(`buildFace set is idempotent (${o.muzzle})`, () => {
      const face = buildFace(o);
      face.set(BUSY);
      const s1 = snapshot(face.group);
      face.set(BUSY);
      expect(snapshot(face.group)).toEqual(s1);
    });

    it(`set does not carry state between calls (${o.muzzle})`, () => {
      const face = buildFace(o);
      face.set(NEUTRAL_FACE);
      const neutral = snapshot(face.group);
      face.set(BUSY);
      expect(snapshot(face.group)).not.toEqual(neutral);
      face.set(NEUTRAL_FACE);
      expect(snapshot(face.group)).toEqual(neutral);
    });
  }

  it('front and back teeth colours follow teethClean and backTeethClean independently', () => {
    const face = buildFace(OPTS[0]);
    const colors = () => {
      const front = face.group.getObjectByName('teethFront')!.children[0] as THREE.Mesh;
      const back = face.group.getObjectByName('teethBack')!.children[0] as THREE.Mesh;
      return [(front.material as THREE.MeshPhysicalMaterial).color.getHex(), (back.material as THREE.MeshPhysicalMaterial).color.getHex()];
    };
    face.set({ ...NEUTRAL_FACE, teethClean: 1, backTeethClean: 0 });
    const [f1, b1] = colors();
    face.set({ ...NEUTRAL_FACE, teethClean: 1, backTeethClean: 1 });
    const [f2, b2] = colors();
    expect(f1).toBe(f2);
    expect(b1).not.toBe(b2);
    expect(b2).toBe(f2);
  });

  it('teeth are continuous bands, not beads: front and back are separate meshes and materials', () => {
    for (const o of OPTS.slice(0, 2)) {
      const face = buildFace(o);
      const front = face.group.getObjectByName('teethFront')!;
      const back = face.group.getObjectByName('teethBack')!;
      // one upper band and one lower band in front; four short corner bands at the back
      expect(front.children).toHaveLength(2);
      expect(back.children).toHaveLength(4);
      for (const c of [...front.children, ...back.children]) expect(c.name).toBe('teethBand');
      const fm = (front.children[0] as THREE.Mesh).material;
      const bm = (back.children[0] as THREE.Mesh).material;
      expect(fm).not.toBe(bm);
      expect((front.children[1] as THREE.Mesh).material).toBe(fm);
    }
  });

  it('clean teeth carry no plaque; dirty teeth show green-yellow plaque patches', () => {
    const face = buildFace(OPTS[0]);
    const band = face.group.getObjectByName('teethFront')!.children[0] as THREE.Mesh;
    const cols = () => Array.from(band.geometry.attributes.color.array as ArrayLike<number>);
    face.set({ ...NEUTRAL_FACE, mouth: { grin: 1 }, mouthOpen: 0.4, teethClean: 1 });
    expect(band.visible).toBe(true);
    expect(Math.min(...cols())).toBe(1); // clean = the material colour, untouched
    face.set({ ...NEUTRAL_FACE, mouth: { grin: 1 }, mouthOpen: 0.4, teethClean: 0 });
    const c = cols();
    const n = c.length / 3;
    let plaque = 0;
    let free = 0;
    for (let i = 0; i < n; i++) {
      const [r, g, b] = [c[i * 3], c[i * 3 + 1], c[i * 3 + 2]];
      if (b < 0.85 && g > b + 0.05) plaque++; // a green-yellow multiplier
      if (r > 0.97 && g > 0.97 && b > 0.97) free++;
    }
    // patchy: plenty of plaque, and plenty of plain (just yellowed) tooth between the patches
    expect(plaque).toBeGreaterThan(n * 0.15);
    expect(free).toBeGreaterThan(n * 0.1);
  });

  it('the tooth bands hide behind closed lips and show when the mouth opens', () => {
    const face = buildFace(OPTS[1]);
    const front = face.group.getObjectByName('teethFront')!;
    face.set(NEUTRAL_FACE);
    expect(front.children.some((c) => c.visible)).toBe(false);
    face.set({ ...NEUTRAL_FACE, mouth: { grin: 1 }, mouthOpen: 0.3 });
    expect(front.children[0].visible).toBe(true);
    face.set({ ...NEUTRAL_FACE, mouth: { yawn: 1 }, mouthOpen: 1 });
    expect(front.children[1].visible).toBe(true); // the lower band only once it is wide open
  });

  it('beak faces have no teeth', () => {
    const face = buildFace(OPTS[2]);
    expect(face.group.getObjectByName('teethFront')).toBeUndefined();
    expect(face.group.getObjectByName('beakUpper')).toBeDefined();
  });
});

describe('Character.apply', () => {
  function toy() {
    const root = new THREE.Group();
    const hips = new THREE.Group();
    hips.position.set(0, 1, 0);
    hips.rotation.set(0.1, 0, 0);
    const head = new THREE.Group();
    head.position.set(0, 0.5, 0.2);
    root.add(hips);
    hips.add(head);
    const face = buildFace(OPTS[1]);
    head.add(face.group);
    const mouth = new THREE.Object3D();
    head.add(mouth);
    return makeCharacter({ name: 'toy', root, joints: { hips, head }, anchors: { mouth }, face });
  }

  it('applying A then B equals applying B alone', () => {
    const A: Pose = { root: { pos: [3, 0, -2], rotY: 1.2 }, joints: { hips: [0.4, 0.2, 0.1], head: [0.3, -0.6, 0.2] }, face: BUSY };
    const B: Pose = { joints: { head: [-0.2, 0.1, 0] }, face: { mouth: { o: 1 }, eyeOpenR: 0.3 } };
    const c1 = toy();
    c1.apply(A);
    c1.apply(B);
    const c2 = toy();
    c2.apply(B);
    expect(snapshot(c1.root)).toEqual(snapshot(c2.root));
  });

  it('joint values are offsets from the rest rotation', () => {
    const c = toy();
    c.apply({ joints: { hips: [0.2, 0, 0] }, face: {} });
    expect(c.joints.hips.rotation.x).toBeCloseTo(0.3, 10);
    c.apply({ joints: {}, face: {} });
    expect(c.joints.hips.rotation.x).toBeCloseTo(0.1, 10);
    expect(c.root.position.toArray()).toEqual([0, 0, 0]);
  });

  it('resolveFace merges onto NEUTRAL_FACE', () => {
    const f = resolveFace({ blush: 0.5, mouth: { grin: 1 } });
    expect(f).toEqual({ ...NEUTRAL_FACE, blush: 0.5, mouth: { grin: 1 } });
  });

  it('dispose frees without throwing', () => {
    const c = toy();
    expect(() => c.dispose()).not.toThrow();
  });
});

describe('look', () => {
  it('PAL carries the spec colours', () => {
    expect(PAL.bholu).toBe('#1f2a42'); // deep blue-black slate: a water buffalo, not a grey cow
  });
  it('clay is a matte physical material with sheen 0.3', () => {
    const m = clay('#ff0000');
    expect(m).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(m.roughness).toBe(0.68);
    expect(m.sheen).toBe(0.3);
    expect(clay('#fff', 0.6).roughness).toBe(0.6);
  });
  it('canvasTex returns a 1x1 DataTexture without a DOM', () => {
    let called = false;
    const t = canvasTex(64, 64, () => {
      called = true;
    });
    expect(t).toBeInstanceOf(THREE.DataTexture);
    expect(t.image.width).toBe(1);
    expect(called).toBe(false);
  });
});
