import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { buildBholu, BHOLU_JOINTS, SIT_POSE } from '../characters/bholu';
import type { Character, Pose } from '../characters/character';
import { PAL } from '../look';

const ANCHORS = ['mouth', 'noseTip', 'headTop', 'hoofGripL', 'hoofGripR'];

/** World matrices, visibility, mesh vertices and material values of every node, in traversal order. */
function snapshot(o: THREE.Object3D): number[][] {
  o.updateMatrixWorld(true);
  const out: number[][] = [];
  o.traverse((n) => {
    out.push([...n.matrixWorld.elements, n.visible ? 1 : 0]);
    const m = (n as THREE.Mesh).isMesh ? (n as THREE.Mesh) : null;
    if (m) {
      out.push(Array.from(m.geometry.attributes.position.array as ArrayLike<number>));
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        const pm = mat as THREE.MeshPhysicalMaterial;
        out.push([pm.color.r, pm.color.g, pm.color.b, pm.opacity, pm.visible ? 1 : 0]);
      }
    }
  });
  return out;
}

const toothColor = (c: Character, group: 'teethFront' | 'teethBack') => {
  const g = c.root.getObjectByName(group);
  expect(g).toBeDefined();
  return ((g!.children[0] as THREE.Mesh).material as THREE.MeshPhysicalMaterial).color.clone();
};

const world = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());

describe('Bholu', () => {
  // the first build sculpts the clay (once per module); give it room so the tests below time only themselves
  beforeAll(() => buildBholu().dispose(), 30000);

  it('has every joint and anchor', () => {
    const c = buildBholu();
    expect(BHOLU_JOINTS).toHaveLength(9 + 4 * 4);
    for (const leg of ['FL', 'FR', 'BL', 'BR']) {
      for (const part of ['upper', 'lower', 'fetlock', 'hoof']) expect(BHOLU_JOINTS).toContain(`leg${leg}_${part}`);
    }
    const inTree = new Set<THREE.Object3D>();
    c.root.traverse((n) => inTree.add(n));
    for (const j of BHOLU_JOINTS) {
      expect(c.joints[j], j).toBeInstanceOf(THREE.Object3D);
      expect(inTree.has(c.joints[j]), `${j} is in the rig`).toBe(true);
    }
    for (const a of ANCHORS) {
      expect(c.anchors[a], a).toBeInstanceOf(THREE.Object3D);
      expect(inTree.has(c.anchors[a]), `${a} is in the rig`).toBe(true);
    }
    // the grips ride the front hooves, on the character's own side (+X is his left)
    const isUnder = (o: THREE.Object3D, p: THREE.Object3D) => {
      for (let n: THREE.Object3D | null = o; n; n = n.parent) if (n === p) return true;
      return false;
    };
    expect(isUnder(c.anchors.hoofGripL, c.joints.legFL_hoof)).toBe(true);
    expect(isUnder(c.anchors.hoofGripR, c.joints.legFR_hoof)).toBe(true);
    c.root.updateMatrixWorld(true);
    expect(world(c.anchors.hoofGripL).x).toBeGreaterThan(0);
    expect(world(c.anchors.hoofGripR).x).toBeLessThan(0);
    c.dispose();
  });

  it('apply is stateless', () => {
    const A: Pose = {
      root: { pos: [1.5, 0.2, -2], rotY: 0.9 },
      joints: { hips: [-0.6, 0.1, 0], head: [0.3, -0.4, 0.2], jaw: [0.2, 0, 0], legFR_upper: [-1.2, 0, 0.3], earL: [0, 0, 0.5], tail: [0.4, 0.3, 0] },
      face: { teethClean: 1, backTeethClean: 0.1, mouth: { yawn: 1 }, mouthOpen: 1, eyeOpenL: 0.2, squash: 0.5, blush: 1 },
    };
    const B: Pose = { joints: { neck: [0.2, 0.1, 0], legBL_lower: [0.5, 0, 0] }, face: { mouth: { grin: 0.7 }, browL: 0.5 } };
    const c1 = buildBholu();
    c1.apply(A);
    c1.apply(B);
    const c2 = buildBholu();
    c2.apply(B);
    expect(snapshot(c1.root)).toEqual(snapshot(c2.root));
    c1.dispose();
    c2.dispose();
  });

  it('teethClean drives colour', () => {
    const c = buildBholu();
    c.apply({ joints: {}, face: { teethClean: 0 } });
    const dirty = toothColor(c, 'teethFront');
    c.apply({ joints: {}, face: { teethClean: 1 } });
    const clean = toothColor(c, 'teethFront');
    expect(dirty.equals(clean)).toBe(false);
    const want = new THREE.Color(PAL.teethClean);
    expect(Math.abs(clean.r - want.r)).toBeLessThan(0.05);
    expect(Math.abs(clean.g - want.g)).toBeLessThan(0.05);
    expect(Math.abs(clean.b - want.b)).toBeLessThan(0.05);
    c.dispose();
  });

  it('back teeth independent', () => {
    const c = buildBholu();
    c.apply({ joints: {}, face: { teethClean: 1, backTeethClean: 0 } });
    const back = toothColor(c, 'teethBack');
    const front = toothColor(c, 'teethFront');
    const stained = new THREE.Color(PAL.teethDirty);
    expect(back.equals(front)).toBe(false);
    expect(Math.abs(back.r - stained.r) + Math.abs(back.g - stained.g) + Math.abs(back.b - stained.b)).toBeLessThan(0.05);
    c.dispose();
  });

  it('sitting pose keeps hooves free', () => {
    const c = buildBholu();
    c.apply(SIT_POSE);
    c.root.updateMatrixWorld(true);
    const hips = world(c.joints.hips);
    expect(world(c.anchors.hoofGripR).y).toBeGreaterThan(hips.y);
    expect(world(c.anchors.hoofGripL).y).toBeGreaterThan(hips.y);
    // sitting on his haunches: the hind hooves stay on the ground, the rump comes down near it
    expect(Math.abs(world(c.joints.legBR_hoof).y)).toBeLessThan(0.12);
    expect(hips.y).toBeLessThan(0.5);
    c.dispose();
  });

  it('ignores unknown joints', () => {
    const c = buildBholu();
    expect(() => c.apply({ joints: { wingL: [1, 0, 0], legXX_upper: [0, 1, 0] }, face: {} })).not.toThrow();
    const ref = buildBholu();
    ref.apply({ joints: {}, face: {} });
    expect(snapshot(c.root)).toEqual(snapshot(ref.root));
    c.dispose();
    ref.dispose();
  });

  it('chibi proportions: the head is about 40% of his height', () => {
    const c = buildBholu();
    c.apply({ joints: {}, face: {} });
    c.root.updateMatrixWorld(true);
    const all = new THREE.Box3().setFromObject(c.root);
    // the skull and chin (horns and ears stick out from it, so they count toward his height only)
    const head = new THREE.Box3();
    for (const n of ['skull', 'chin']) head.expandByObject(c.root.getObjectByName(n)!);
    const k = (head.max.y - head.min.y) / (all.max.y - all.min.y);
    expect(k).toBeGreaterThan(0.33);
    expect(k).toBeLessThan(0.5);
    expect(all.min.y).toBeGreaterThan(-0.02); // stands on the ground at the root
    expect(all.min.y).toBeLessThan(0.02);
    c.dispose();
  });

  it('opening the mouth drops the jaw (derived, stateless)', () => {
    const c = buildBholu();
    c.apply({ joints: {}, face: {} });
    c.root.updateMatrixWorld(true);
    const y0 = world(c.joints.jaw).y;
    c.apply({ joints: {}, face: { mouth: { yawn: 1 }, mouthOpen: 1 } });
    c.root.updateMatrixWorld(true);
    expect(world(c.joints.jaw).y).toBeLessThan(y0 - 0.05);
    c.dispose();
  });
  it('squash is applied once: on the head joint, not again inside the face rig', () => {
    const c = buildBholu();
    c.apply({ joints: {}, face: { squash: 1 } });
    expect(c.joints.head.scale.y).toBeLessThan(0.95);
    const inner = c.root.getObjectByName('face')!.children[0];
    expect(inner.scale.toArray()).toEqual([1, 1, 1]);
    c.apply({ joints: {}, face: {} });
    expect(c.joints.head.scale.toArray()).toEqual([1, 1, 1]);
    c.dispose();
  });
});
