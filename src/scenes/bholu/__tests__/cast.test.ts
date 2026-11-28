import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { buildMunni } from '../characters/munni';
import { buildMithu } from '../characters/mithu';
import { buildDuck, buildFly, buildFrog } from '../characters/critters';
import type { Character, Pose } from '../characters/character';
import munniSrc from '../characters/munni.ts?raw';
import mithuSrc from '../characters/mithu.ts?raw';
import crittersSrc from '../characters/critters.ts?raw';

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

const world = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
const isUnder = (o: THREE.Object3D, p: THREE.Object3D) => {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) if (n === p) return true;
  return false;
};

interface Case {
  name: string;
  build: () => Character;
  joints: string[];
  anchors: string[];
  /** A busy pose touching most joints and the face. */
  busy: Pose;
  other: Pose;
}

const CASES: Case[] = [
  {
    name: 'Munni',
    build: buildMunni,
    joints: ['hips', 'spine', 'neck', 'head', 'jaw', 'braidL', 'braidR', 'armL_upper', 'armL_lower', 'handL', 'armR_upper', 'armR_lower', 'handR', 'legL_upper', 'legL_lower', 'legR_upper', 'legR_lower'],
    anchors: ['handL', 'handR', 'mouth', 'headTop'],
    busy: {
      root: { pos: [0.4, 0, -1], rotY: 0.6 },
      joints: { hips: [0.1, 0.2, 0], spine: [-0.2, 0, 0.1], head: [0.3, -0.4, 0], jaw: [0.2, 0, 0], braidL: [0.4, 0, 0.3], armR_upper: [-2.2, 0, 0.3], armR_lower: [-0.8, 0, 0], legL_upper: [-0.6, 0, 0], legL_lower: [0.9, 0, 0] },
      face: { mouth: { grin: 1 }, mouthOpen: 0.6, browL: 1, browUp: 1, squash: 0.6, blush: 1, teethClean: 0.2 },
    },
    other: { joints: { neck: [0.1, 0.2, 0], handL: [0, 0, 0.5] }, face: { mouth: { o: 0.8 }, eyeOpenR: 0.1 } },
  },
  {
    name: 'Mithu',
    build: buildMithu,
    joints: ['body', 'neck', 'head', 'beak', 'headMirror', 'wingL', 'wingR', 'tail', 'legL', 'legR'],
    anchors: ['footL', 'footR', 'beak', 'headTop'],
    busy: {
      root: { pos: [0, 1, 0], rotY: -0.4 },
      joints: { body: [0.3, 0, 0], head: [0.2, 0.5, 0], beak: [0.2, 0, 0], headMirror: [1.2, 0, 0], wingL: [0, -1.2, 0.5], wingR: [0, 1.2, -0.5], tail: [0.4, 0, 0], legL: [0.5, 0, 0] },
      face: { mouth: { yawn: 1 }, mouthOpen: 1, browR: -1, squash: -0.7, lookX: 1 },
    },
    other: { joints: { neck: [0.2, 0, 0], legR: [-0.3, 0, 0] }, face: { mouth: { smile: 1 } } },
  },
  {
    name: 'fly',
    build: buildFly,
    joints: ['body', 'wingL', 'wingR'],
    anchors: ['body'],
    busy: { root: { pos: [0.2, 1.2, 0.3], rotY: 2 }, joints: { body: [0.5, 0.2, 1], wingL: [0, 0.6, 0.8] }, face: { xEyes: 1, squash: 0.5, mouth: { o: 1 } } },
    other: { joints: { wingR: [0, -0.5, 0] }, face: { eyeOpenL: 0.3 } },
  },
  {
    name: 'duck',
    build: () => buildDuck(1),
    joints: ['body', 'neck', 'head', 'tail'],
    anchors: [],
    busy: { root: { pos: [1, 0, 1], rotY: 1 }, joints: { body: [0.2, 0, 0.1], neck: [0.6, 0, 0], head: [-0.4, 0.3, 0], tail: [0.4, 0, 0] }, face: { mouthOpen: 1, squash: 1, browUp: 1 } },
    other: { joints: { head: [0, 0.4, 0] }, face: { eyeOpenL: 0 } },
  },
  {
    name: 'frog',
    build: buildFrog,
    joints: ['body', 'head', 'armL', 'armR', 'legL', 'legR'],
    anchors: ['handL'],
    busy: { root: { pos: [0, 0.1, 0], rotY: 0 }, joints: { body: [0.3, 0, 0], head: [-0.2, 0, 0], armL: [-1.8, 0, 0.6], legR: [0.9, 0, 0] }, face: { mouth: { ew: 1 }, mouthOpen: 0.5, squash: 0.4, eyeOpenL: 0.5 } },
    other: { joints: { armR: [0.3, 0, 0] }, face: { mouth: { smile: 1 } } },
  },
];

describe('the cast', () => {
  // the first build of each sculpts its clay (once per module); keep that out of the per-test timings
  beforeAll(() => {
    for (const c of CASES) c.build().dispose();
  }, 60000);

  for (const k of CASES) {
    describe(k.name, () => {
      it('has every joint and anchor', () => {
        const c = k.build();
        const inTree = new Set<THREE.Object3D>();
        c.root.traverse((n) => inTree.add(n));
        for (const j of k.joints) {
          expect(c.joints[j], j).toBeInstanceOf(THREE.Object3D);
          expect(inTree.has(c.joints[j]), `${j} is in the rig`).toBe(true);
        }
        for (const a of k.anchors) {
          expect(c.anchors[a], a).toBeInstanceOf(THREE.Object3D);
          expect(inTree.has(c.anchors[a]), `${a} is in the rig`).toBe(true);
        }
        c.dispose();
      });

      it('apply is stateless', () => {
        const c1 = k.build();
        c1.apply(k.busy);
        c1.apply(k.other);
        const c2 = k.build();
        c2.apply(k.other);
        expect(snapshot(c1.root)).toEqual(snapshot(c2.root));
        c1.dispose();
        c2.dispose();
      });

      it('ignores unknown joints', () => {
        const c = k.build();
        expect(() => c.apply({ joints: { notAJoint: [1, 0, 0], legXX_upper: [0, 1, 0] }, face: {} })).not.toThrow();
        const ref = k.build();
        ref.apply({ joints: {}, face: {} });
        expect(snapshot(c.root)).toEqual(snapshot(ref.root));
        c.dispose();
        ref.dispose();
      });

      it('stands on its own root and owns its materials', () => {
        const a = k.build();
        const b = k.build();
        const mats = (c: Character) => {
          const s = new Set<THREE.Material>();
          c.root.traverse((n) => {
            const m = n as THREE.Mesh;
            if (m.isMesh) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) s.add(mat);
          });
          return s;
        };
        const ma = mats(a);
        for (const m of mats(b)) expect(ma.has(m)).toBe(false);
        a.dispose();
        b.dispose();
      });
    });
  }

  it('three ducks differ', () => {
    const sig = (c: Character) => {
      const out: number[] = [];
      c.root.traverse((n) => {
        out.push(n.scale.x, n.scale.y, n.scale.z);
        const m = n as THREE.Mesh;
        if (m.isMesh) {
          const mat = m.material as THREE.MeshPhysicalMaterial;
          out.push(mat.color.r, mat.color.g, mat.color.b);
        }
      });
      return out;
    };
    const [d1, d2, d3, d1b] = [buildDuck(1), buildDuck(2), buildDuck(3), buildDuck(1)];
    expect(sig(d1)).not.toEqual(sig(d2));
    expect(sig(d2)).not.toEqual(sig(d3));
    expect(sig(d1)).not.toEqual(sig(d3));
    expect(snapshot(d1.root)).toEqual(snapshot(d1b.root)); // seeded, so the same duck every time
    for (const d of [d1, d2, d3, d1b]) d.dispose();
  });

  it("Munni: the head is about a third of her height, she stands on the ground", () => {
    const c = buildMunni();
    c.root.updateMatrixWorld(true);
    const all = new THREE.Box3().setFromObject(c.root);
    const head = new THREE.Box3().setFromObject(c.root.getObjectByName('munniHead')!);
    const k = (head.max.y - head.min.y) / (all.max.y - all.min.y);
    expect(k).toBeGreaterThan(0.28);
    expect(k).toBeLessThan(0.4);
    expect(Math.abs(all.min.y)).toBeLessThan(0.02);
    // the braids hang behind her head, on her own sides (+X is her left), each with a red ribbon
    expect(world(c.joints.braidL).x).toBeGreaterThan(0);
    expect(world(c.joints.braidR).x).toBeLessThan(0);
    expect(c.root.getObjectByName('ribbonL')).toBeDefined();
    expect(c.root.getObjectByName('ribbonR')).toBeDefined();
    // the hands carry the grips
    expect(isUnder(c.anchors.handL, c.joints.handL)).toBe(true);
    expect(isUnder(c.anchors.handR, c.joints.handR)).toBe(true);
    c.dispose();
  });

  it('Munni: the kameez is block-printed with its own texture per Munni', () => {
    const a = buildMunni();
    const b = buildMunni();
    const map = (c: Character) => ((c.root.getObjectByName('kameez') as THREE.Mesh).material as THREE.MeshPhysicalMaterial).map;
    expect(map(a)).toBeInstanceOf(THREE.Texture);
    expect(map(a)).not.toBe(map(b));
    expect((a.root.getObjectByName('kameez') as THREE.Mesh).geometry.attributes.uv).toBeDefined();
    a.dispose();
    b.dispose();
  });

  it('Munni: opening the mouth drops the jaw (derived, stateless)', () => {
    const c = buildMunni();
    c.root.updateMatrixWorld(true);
    const q0 = c.joints.jaw.quaternion.clone();
    c.apply({ joints: {}, face: { mouth: { yawn: 1 }, mouthOpen: 1 } });
    expect(c.joints.jaw.quaternion.angleTo(q0)).toBeGreaterThan(0.05);
    c.dispose();
  });

  it('Mithu: the head mirror flips down over his eye', () => {
    const c = buildMithu();
    const mirror = c.root.getObjectByName('mirrorDisc')!;
    expect(isUnder(mirror, c.joints.headMirror)).toBe(true);
    expect(isUnder(c.joints.headMirror, c.joints.head)).toBe(true);
    expect(c.root.getObjectByName('mirrorBand')).toBeDefined();
    expect(c.root.getObjectByName('neckRing')).toBeDefined();
    c.root.updateMatrixWorld(true);
    const up = world(mirror).y;
    c.apply({ joints: { headMirror: [1.3, 0, 0] }, face: {} });
    c.root.updateMatrixWorld(true);
    expect(world(mirror).y).toBeLessThan(up - 0.01);
    c.dispose();
  });

  it('Mithu: wings fold at rest, spread (−y on L, +y on R) and flap up (+z on L, −z on R)', () => {
    const c = buildMithu();
    c.root.updateMatrixWorld(true);
    const tip = (side: 'L' | 'R') => world(c.root.getObjectByName(`wingTip${side}`)!);
    const restL = tip('L');
    const restR = tip('R');
    expect(restL.z).toBeLessThan(world(c.joints.wingL).z); // folded back along the body
    c.apply({ joints: { wingL: [0, -1.35, 0], wingR: [0, 1.35, 0] }, face: {} });
    c.root.updateMatrixWorld(true);
    const spreadL = tip('L');
    expect(spreadL.x).toBeGreaterThan(restL.x + 0.05);
    expect(tip('R').x).toBeLessThan(restR.x - 0.05);
    c.apply({ joints: { wingL: [0, -1.35, 0.8], wingR: [0, 1.35, -0.8] }, face: {} });
    c.root.updateMatrixWorld(true);
    expect(tip('L').y).toBeGreaterThan(spreadL.y + 0.03);
    c.dispose();
  });

  it('fly: X-eyes when fainted', () => {
    const c = buildFly();
    const iris = () => c.root.getObjectByName('iris')!;
    expect(iris().visible).toBe(true);
    c.apply({ joints: {}, face: { xEyes: 1 } });
    expect(iris().visible).toBe(false);
    c.apply({ joints: {}, face: {} });
    expect(iris().visible).toBe(true);
    // tiny next to the others
    const box = new THREE.Box3().setFromObject(c.root);
    expect(box.max.x - box.min.x).toBeLessThan(0.2);
    c.dispose();
  });

  it('frog: handL can reach its nose', () => {
    const c = buildFrog();
    expect(isUnder(c.anchors.handL, c.joints.armL)).toBe(true);
    c.root.updateMatrixWorld(true);
    const nose = world(c.anchors.noseTip);
    const d0 = world(c.anchors.handL).distanceTo(nose);
    c.apply({ joints: { armL: [-1.7, 0, -0.9] }, face: {} });
    c.root.updateMatrixWorld(true);
    expect(world(c.anchors.handL).distanceTo(nose)).toBeLessThan(d0);
    c.dispose();
  });

  it('every colour comes from PAL (no hex literals in the character files)', () => {
    for (const [f, src] of Object.entries({ munni: munniSrc, mithu: mithuSrc, critters: crittersSrc })) {
      expect(src.length, f).toBeGreaterThan(1000);
      expect(src, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, f).not.toMatch(/0x[0-9a-fA-F]{6}\b/);
      expect(src, f).not.toMatch(/Math\.random/);
    }
  });
});
