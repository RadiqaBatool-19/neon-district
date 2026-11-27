// LOOK: one palette and one material kit for the whole film.
// A stop-motion set: painted plaster, carved wood, felt and cotton, brass, glazed clay, warm morning sun through dust.
import * as THREE from 'three';
import { canvasTex, rng } from './util';

export const PAL = {
  sand: '#d2a56c',
  sandD: '#b48552',
  camelPad: '#7d5a3c',
  skin: '#b97a55',
  skinD: '#8f5a3c',
  skinL: '#d7a07a',
  beard: '#f1ece2',
  kurta: '#eae3d2',
  vest: '#2d4a6b',
  turban: '#e9b44c',
  brass: '#d4a53f',
  copper: '#c2703d',
  clay: '#b3593a',
  chai: '#a8642c',
  milk: '#f4ead6',
  red: '#cf3a2b',
  pink: '#e46f8f',
  orange: '#ee8f2f',
  yellow: '#f2c232',
  green: '#2f9a63',
  teal: '#2a9d9a',
  blue: '#2f6db5',
  navy: '#1f2f55',
  purple: '#7a4a9c',
  cream: '#f3e6c8',
  wood: '#8a5a35',
  woodL: '#b98250',
  iron: '#3a3a40',
  asphalt: '#8f8578',
  brick: '#b36a4a',
};

/** Faded plaster colours of old Rawalpindi façades. */
export const WALLS = ['#e7c9a0', '#d9a7a0', '#a9c9c0', '#e8d9b8', '#c9b48a', '#b8c7d9', '#e0b07a', '#d8c3a5', '#9fb8a0', '#e6a98c', '#f0e2c4', '#c4a0b8'];
export const SHUTTER_COLS = ['#7f8f9a', '#4f7fa8', '#3f8f6f', '#a8553f', '#6f6a8f', '#8a8f7a'];

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);

export function makeMaterials() {
  const plaster = plasterTex();
  const M = {
    paint: std({ vertexColors: true, roughness: 0.92, map: plaster }),
    wood: std({ vertexColors: true, roughness: 0.75 }),
    metal: std({ vertexColors: true, roughness: 0.45, metalness: 0.55 }),
    dark: std({ vertexColors: true, roughness: 0.6 }),
    glass: std({ vertexColors: true, roughness: 0.15, metalness: 0.2 }),
    cloth: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.85, sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    wire: std({ color: '#26262a', roughness: 0.7 }),
  };
  return M;
}
export type Mats = ReturnType<typeof makeMaterials>;

/** A colour-only material for characters (felt / clay look). */
export const felt = (color: THREE.ColorRepresentation, rough = 0.85) => std({ color, roughness: rough });
export const shiny = (color: THREE.ColorRepresentation, rough = 0.35) => std({ color, roughness: rough });
export const brassMat = () => std({ color: PAL.brass, roughness: 0.32, metalness: 0.85 });
export const clothMat = (map: THREE.Texture | null, color: THREE.ColorRepresentation = '#ffffff') =>
  new THREE.MeshPhysicalMaterial({ map, color, roughness: 0.9, sheen: 0.7, sheenRoughness: 0.5, sheenColor: new THREE.Color('#fff2d8'), side: THREE.DoubleSide });

/** Soft blotchy plaster, used as a multiply map over vertex colours. */
function plasterTex() {
  const t = canvasTex(256, 256, (c) => {
    const r = rng(11);
    c.fillStyle = '#f4f4f4';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) {
      const g = 200 + r() * 55;
      c.fillStyle = `rgba(${g},${g * 0.98},${g * 0.94},${0.08 + r() * 0.12})`;
      c.beginPath();
      c.arc(r() * 256, r() * 256, 4 + r() * 26, 0, Math.PI * 2);
      c.fill();
    }
    // a few hairline cracks
    c.strokeStyle = 'rgba(120,100,80,0.12)';
    for (let i = 0; i < 10; i++) {
      c.beginPath();
      let x = r() * 256;
      let y = r() * 256;
      c.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (r() - 0.5) * 30;
        y += r() * 20;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Truck-art / ralli saddle cloth: bright borders, triangles, flowers, little mirrors. */
export function saddleTex() {
  return canvasTex(512, 256, (c) => {
    const cols = [PAL.red, PAL.orange, PAL.yellow, PAL.green, PAL.blue, PAL.pink, PAL.purple, PAL.teal];
    c.fillStyle = PAL.red;
    c.fillRect(0, 0, 512, 256);
    // stripes of colour
    const bands = [0, 26, 44, 64, 192, 212, 230, 256];
    for (let i = 0; i < bands.length - 1; i++) {
      c.fillStyle = cols[(i * 3) % cols.length];
      c.fillRect(0, bands[i], 512, bands[i + 1] - bands[i]);
    }
    // saw-tooth triangles
    for (let x = 0; x < 512; x += 16) {
      c.fillStyle = PAL.yellow;
      c.beginPath();
      c.moveTo(x, 44);
      c.lineTo(x + 8, 60);
      c.lineTo(x + 16, 44);
      c.fill();
      c.fillStyle = PAL.green;
      c.beginPath();
      c.moveTo(x, 192);
      c.lineTo(x + 8, 176);
      c.lineTo(x + 16, 192);
      c.fill();
    }
    // centre field: flowers and mirrors
    c.fillStyle = '#1f3f7a';
    c.fillRect(0, 64, 512, 112);
    for (let x = 32; x < 512; x += 64) {
      const y = 120;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        c.fillStyle = cols[(k + x / 64) % cols.length | 0];
        c.beginPath();
        c.ellipse(x + Math.cos(a) * 16, y + Math.sin(a) * 16, 11, 7, a, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#e8eef5';
      c.beginPath();
      c.arc(x, y, 8, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = PAL.yellow;
      c.lineWidth = 3;
      c.stroke();
      // little mirrors between flowers
      c.fillStyle = '#dfe9f2';
      c.beginPath();
      c.arc(x + 32, 92, 5, 0, Math.PI * 2);
      c.arc(x + 32, 148, 5, 0, Math.PI * 2);
      c.fill();
    }
    // dots on the bands
    for (let x = 6; x < 512; x += 12) {
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(x, 13, 3, 0, Math.PI * 2);
      c.arc(x + 6, 243, 3, 0, Math.PI * 2);
      c.fill();
    }
  });
}

/** Striped canopy cloth. */
export function stripeTex(a: string, b: string, n = 8) {
  return canvasTex(256, 64, (c) => {
    for (let i = 0; i < n; i++) {
      c.fillStyle = i % 2 ? b : a;
      c.fillRect((i * 256) / n, 0, 256 / n + 1, 64);
    }
  });
}

/** Rolling shutter: horizontal corrugations with a bit of rust. */
export function shutterTex() {
  const t = canvasTex(
    64,
    256,
    (c) => {
      const r = rng(5);
      for (let y = 0; y < 256; y += 8) {
        const g = c.createLinearGradient(0, y, 0, y + 8);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.5, '#c8c8c8');
        g.addColorStop(1, '#8a8a8a');
        c.fillStyle = g;
        c.fillRect(0, y, 64, 8);
      }
      for (let i = 0; i < 40; i++) {
        c.fillStyle = `rgba(140,80,40,${0.05 + r() * 0.12})`;
        c.fillRect(r() * 64, r() * 256, 2 + r() * 8, 2 + r() * 14);
      }
    },
    true,
  );
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Shop sign board: Urdu name on top, English underneath, painted by hand. */
export function signTex(urdu: string, eng: string, bg: string, fg: string) {
  return canvasTex(512, 128, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, 512, 128);
    c.strokeStyle = fg;
    c.lineWidth = 6;
    c.strokeRect(8, 8, 496, 112);
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.direction = 'rtl';
    c.font = 'bold 54px "Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", "Segoe UI", Tahoma, Arial, sans-serif';
    c.fillText(urdu, 256, 66);
    c.direction = 'ltr';
    c.font = 'bold 26px Georgia, "Times New Roman", serif';
    c.fillText(eng, 256, 106);
  });
}

/** Brick paving for the old street. */
export function pavingTex() {
  const t = canvasTex(512, 512, (c) => {
    const r = rng(77);
    c.fillStyle = '#7d6a58';
    c.fillRect(0, 0, 512, 512);
    const bw = 64;
    const bh = 32;
    for (let y = 0; y < 512; y += bh)
      for (let x = -bw; x < 512; x += bw) {
        const ox = (y / bh) % 2 ? bw / 2 : 0;
        const k = r();
        const base = [176 + k * 40, 120 + k * 30, 92 + k * 24];
        c.fillStyle = `rgb(${base[0] | 0},${base[1] | 0},${base[2] | 0})`;
        c.fillRect(x + ox + 2, y + 2, bw - 4, bh - 4);
        c.fillStyle = `rgba(255,240,220,${0.05 + r() * 0.08})`;
        c.fillRect(x + ox + 4, y + 4, bw - 12, 5);
      }
    // dust
    for (let i = 0; i < 2000; i++) {
      c.fillStyle = `rgba(${200 + r() * 40},${180 + r() * 30},${150 + r() * 20},${r() * 0.12})`;
      c.fillRect(r() * 512, r() * 512, 1 + r() * 3, 1 + r() * 3);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
