import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { buildFX, fxState, fountainTarget, FX_CUES, type FxAnchors, type FxName } from '../fx';
import { B, SCENES, SFX, REWIND } from '../score';
import { PLACES, inPond } from '../world';

const A: FxAnchors = {
  bholuMouth: [0.6, 0.9, -2.0],
  bholuNose: [0.6, 1.0, -2.2],
  flyPos: [1.2, 0.8, -3.5],
  brushHead: [0.5, 0.85, -1.8],
  spitFrom: [0.9, 0.95, -2.1],
};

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

  it('timeOf picks each effect its own clock', () => {
    const fx = buildFX();
    const replay = (n: FxName, t: number) => (n === 'stinkCloud' || n === 'faintStars' ? t - B(16) : t);
    fx.update(B(17) + 1, A, replay);
    const a = snapshot(fx.group);
    fx.update(B(1) + 1, A);
    const b = snapshot(fx.group);
    // the replayed frame also shows the scene-4 shockwave, so the two differ, but both show the cloud
    expect(a).not.toEqual(b);
    expect(fxState(B(1) + 1).stinkCloud).toBeGreaterThan(0.5);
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
