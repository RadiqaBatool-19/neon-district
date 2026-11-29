import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { buildFX, fxState, fountainTarget, FX_CUES, type FxAnchors } from '../fx';
import { B, SCENES, SFX, REWIND } from '../score';
import { PLACES, inPond } from '../world';

const A: FxAnchors = {
  bholuMouth: [0.6, 0.9, -2.0],
  bholuNose: [0.6, 1.0, -2.2],
  flyPos: [1.2, 0.8, -3.5],
  brushHead: [0.5, 0.85, -1.8],
  spitFrom: [0.9, 0.95, -2.1],
  munniPos: [-0.6, 0.95, -1.6],
  toolTip: [0.3, 1.45, -2.3],
};

/** Positions of the visible instances of one instanced mesh. */
function instancePositions(g: THREE.Group, name: string): THREE.Vector3[] {
  const m = g.getObjectByName(name) as THREE.InstancedMesh;
  const out: THREE.Vector3[] = [];
  const mm = new THREE.Matrix4();
  for (let i = 0; i < m.count; i++) {
    m.getMatrixAt(i, mm);
    if (mm.elements[0] === 0 && mm.elements[5] === 0 && mm.elements[10] === 0) continue;
    out.push(new THREE.Vector3().setFromMatrixPosition(mm));
  }
  return out;
}
/** Positions of the lit points of a point cloud. */
function pointPositions(g: THREE.Group, name: string): THREE.Vector3[] {
  const geo = (g.getObjectByName(name) as THREE.Points).geometry;
  const p = geo.attributes.position;
  const al = geo.attributes.aAlpha;
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < al.count; i++) if (al.getX(i) > 0) out.push(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)));
  return out;
}
const centroid = (v: THREE.Vector3[]) => v.reduce((s, x) => s.add(x), new THREE.Vector3()).divideScalar(Math.max(1, v.length));
const v3 = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);

/** Everything update() writes: instance matrices and colours, point attributes, opacities, visibility, draw ranges. */
function snapshot(g: THREE.Group): unknown[] {
  const out: unknown[] = [];
  g.traverse((o) => {
    out.push(o.name, o.visible);
    if (o instanceof THREE.InstancedMesh) {
      out.push(Array.from(o.instanceMatrix.array), o.count);
      if (o.instanceColor) out.push(Array.from(o.instanceColor.array));
    }
    if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        out.push(m.opacity, m.visible);
        if (m instanceof THREE.ShaderMaterial) for (const k of Object.keys(m.uniforms)) out.push(k, JSON.stringify(m.uniforms[k].value));
      }
      const geo = o.geometry as THREE.BufferGeometry;
      out.push(geo.drawRange.start, geo.drawRange.count);
      if (o instanceof THREE.Points) for (const k of Object.keys(geo.attributes)) out.push(k, Array.from(geo.attributes[k].array));
      if (!(o instanceof THREE.InstancedMesh)) out.push(o.matrix.toArray(), o.position.toArray(), o.scale.toArray());
    }
  });
  return out;
}

describe('fx: procedural effects', () => {
  it('fx is order-independent', () => {
    fxState(120);
    const a = fxState(20);
    expect(a).toEqual(fxState(20));
  });

  it('cues', () => {
    expect(fxState(B(35) + 0.05).foam).toBe(0);
    expect(fxState(B(35) + 0.05).pasteBounce).toBeGreaterThan(0);
    for (let t = B(55); t < B(56); t += 0.05) expect(fxState(t).rainbow).toBe(0);
    expect(fxState(B(56) + 1).rainbow).toBeGreaterThan(0.5);
    for (let t = SCENES[0].t0; t < SCENES[0].t1; t += 0.05) expect(fxState(t).shockwave).toBe(0);
  });

  it('bubbles fill', () => {
    expect(fxState(B(41.9)).bubbleFill).toBeGreaterThan(fxState(B(41)).bubbleFill);
  });

  it('every intensity is in 0..1 and every key is reported', () => {
    const keys = Object.keys(FX_CUES).sort();
    for (let t = 0; t < 165; t += 0.37) {
      const s = fxState(t);
      expect(Object.keys(s).sort()).toEqual(keys);
      for (const k of keys) {
        expect(s[k]).toBeGreaterThanOrEqual(0);
        expect(s[k]).toBeLessThanOrEqual(1);
      }
    }
  });

  it('cue times come from the SFX', () => {
    expect(FX_CUES.stinkCloud.map((c) => c.t)).toEqual(SFX.stink.map((e) => e.t));
    expect(FX_CUES.shockwave.map((c) => c.t)).toEqual([SFX.stink[1].t]);
    expect(FX_CUES.faintStars.map((c) => c.t)).toEqual(SFX.faint.map((e) => e.t));
    expect(FX_CUES.snoreBubbles.map((c) => c.t)).toEqual(SFX.snore.map((e) => e.t));
    expect(FX_CUES.splash.length + FX_CUES.geyser.length).toBe(SFX.splash.length);
    expect(FX_CUES.geyser[0].t).toBeGreaterThan(SFX.achoo[0].t);
    expect(FX_CUES.pasteBounce[0].t).toBe(SFX.plip[0].t);
    expect(FX_CUES.fountain[0].t).toBe(SFX.spit[0].t);
    expect(FX_CUES.ting[0].t).toBe(SFX.ting[0].t);
    expect(FX_CUES.rewindFx[0]).toMatchObject({ t: REWIND.t0, d: REWIND.t1 - REWIND.t0 });
    expect(FX_CUES.bubbleFill[0].t).toBe(B(41));
    for (const c of FX_CUES.toolSparkles) expect(c.t >= SCENES[4].t0 && c.t < SCENES[4].t1).toBe(true);
    for (const c of FX_CUES.foam) expect(c.t >= SCENES[6].t0 && c.t + c.d <= SCENES[8].t1 + 1e-9).toBe(true);
  });

  it('the spit fountain lands on the bank, never in the pond', () => {
    const p = fountainTarget();
    expect(p).toEqual([PLACES.spitSpot.x, PLACES.spitSpot.y, PLACES.spitSpot.z]);
    expect(inPond(p[0], p[2])).toBe(false);
    p[0] = 99; // a copy: the shared spot is untouched
    expect(fountainTarget()[0]).toBe(PLACES.spitSpot.x);
  });

  it('the rendered group is order-independent', () => {
    const fx = buildFX();
    const times = [3.5, 4.6, 8.2, 13.1, 17.6, 43.2, 60.3, 73.6, 82.9, 88, 102.5, 110.1, 131, 140.3, 142.8];
    for (const t of times) {
      fx.update(120, A);
      fx.update(t, A);
      const a = snapshot(fx.group);
      const fresh = buildFX();
      fresh.update(t, A);
      expect(a).toEqual(snapshot(fresh.group));
      let shown = 0; // each probe time has something playing
      fresh.group.traverse((o) => {
        if ((o instanceof THREE.Mesh || o instanceof THREE.Points) && o.visible) shown++;
      });
      expect(shown, `t=${t}`).toBeGreaterThan(0);
    }
  });

  it('timeOf gives every effect its clock: all names to one time equals that time', () => {
    const T0 = B(17) + 1; // the scene-4 yawn: stink, shockwave and faint stars all play
    const fx = buildFX();
    fx.update(30, A, () => T0); // real time 30 plays nothing on its own
    const fresh = buildFX();
    fresh.update(T0, A);
    expect(snapshot(fx.group)).toEqual(snapshot(fresh.group));
  });

  it('timeOf drives each effect alone: only the stink cloud replays', () => {
    const fx = buildFX();
    fx.update(30, A, (n, t) => (n === 'stinkCloud' ? B(1) + 1 : t));
    const shown: string[] = [];
    fx.group.traverse((o) => {
      if ((o instanceof THREE.Mesh || o instanceof THREE.Points) && o.visible) shown.push(o.name);
    });
    // the cloud's clay puffs and its soft haze, nothing else
    expect(shown.sort()).toEqual(['fx.blobs', 'fx.haze']);
    expect(instancePositions(fx.group, 'fx.blobs').length).toBeGreaterThan(10);
  });

  it('the 8c foam blast lands on Munni', () => {
    const blastT = FX_CUES.foam[1].t;
    const fx = buildFX();
    const mouth = v3(A.bholuMouth);
    const munni = v3(A.munniPos);
    // the mouth foam (scene 7-9) is also blobs; compare against a frame with the blast's pieces still at the mouth
    fx.update(blastT + 0.02, A);
    const early = centroid(instancePositions(fx.group, 'fx.blobs'));
    fx.update(blastT + 1.0, A);
    const late = centroid(instancePositions(fx.group, 'fx.blobs'));
    expect(late.distanceTo(munni)).toBeLessThan(early.distanceTo(munni) - 0.3);
    expect(late.distanceTo(munni)).toBeLessThan(late.distanceTo(mouth));
    // move Munni: the blast follows her
    const moved = { ...A, munniPos: [A.munniPos[0] + 1, A.munniPos[1], A.munniPos[2]] as typeof A.munniPos };
    fx.update(blastT + 1.0, moved);
    expect(centroid(instancePositions(fx.group, 'fx.blobs')).x).toBeGreaterThan(late.x + 0.4);
  });

  it('scene-5 tool sparkles glint at the tool tip, not the brush head', () => {
    const t = FX_CUES.toolSparkles[0].t + 0.3;
    const fx = buildFX();
    fx.update(t, A);
    const g = pointPositions(fx.group, 'fx.glints');
    expect(g.length).toBeGreaterThan(0);
    for (const p of g) expect(p.distanceTo(v3(A.toolTip))).toBeLessThan(0.2);
    const s = instancePositions(fx.group, 'fx.stars');
    expect(s.length).toBeGreaterThan(0);
    for (const p of s) expect(p.distanceTo(v3(A.toolTip))).toBeLessThan(0.2);
  });

  it('bubble fill ends with its last pop, before the next scene', () => {
    for (const c of FX_CUES.bubbleFill) {
      const run = SFX.pop.filter((e) => e.t >= c.t - 1e-9 && e.t <= c.t + c.d);
      expect(c.t + c.d).toBeCloseTo(run[run.length - 1].t + 0.625, 6);
      expect(fxState(c.t + c.d + 0.01).bubbleFill).toBe(0);
    }
    expect(FX_CUES.bubbleFill[0].t + FX_CUES.bubbleFill[0].d).toBeLessThanOrEqual(SCENES[7].t0 + 1e-9);
  });

  it('few draw calls, nothing drawn when nothing plays', () => {
    const fx = buildFX();
    let draws = 0;
    fx.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) draws++;
    });
    expect(draws).toBeLessThanOrEqual(25);
    fx.update(30, A); // scene 3, between the splashes: nothing plays
    let shown = 0;
    fx.group.traverse((o) => {
      if ((o instanceof THREE.Mesh || o instanceof THREE.Points) && o.visible) shown++;
    });
    expect(shown).toBe(0);
  });
});
