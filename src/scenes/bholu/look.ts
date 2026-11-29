// LOOK: one palette and one material kit for the whole film (spec §6).
// A handmade clay-toy stop-motion set: soft matte clay with a light sheen, warm sun, saturated but warm colours.
// Consistency rule: every character colour lives here, so there are no per-scene variants.
import * as THREE from 'three';

export const PAL = {
  // Bholu, the water buffalo
  bholu: '#1f2a42', // deep blue-black slate body (a water buffalo, not a grey cow); cool enough to stay slate under the warm key
  bholuD: '#222226', // shaded underside: a warm near-black, not navy
  bholuMuzzle: '#4a4445', // the broad, flat nose pad: a warmer, lighter charcoal than the head, so it reads
  bholuNostril: '#09080a', // nostrils clearly darker than the pad
  bholuLip: '#4a464b', // a touch paler than the pad, so the mouth line reads
  bholuChin: '#8d8a85', // the pale chin and lower-lip patch water buffalo have
  bholuEarIn: '#6d6266', // inside of the ear, a dusky pinkish grey
  bholuTuft: '#1c1b1f', // the little forelock between the horns
  bholuBrow: '#0d0c0f', // brows: darker than the dark skin so they still read
  horn: '#5b5047', // dark grey-brown crescent horns
  hornBase: '#3d3631', // horn root, darker where it grows from the skull
  hornTip: '#2c2825', // the worn, darker tips
  hoof: '#1b1a1d',
  bholuSock: '#77767a', // the paler "stockings" water buffalo have on their lower legs
  bholuIris: '#4a2e20', // big dark-brown buffalo eyes
  // Munni, the girl
  munniSkin: '#c98b62',
  munniSkinD: '#a86d4a',
  hair: '#231815', // dark braids
  ribbon: '#d8262e', // red ribbons
  kameez: '#f2a422', // marigold
  shalwar: '#e8679a', // pink
  chappal: '#8a5232',
  irisBrown: '#6b3a1e', // big brown eyes
  printDot: '#9a3d12', // the small dark-ochre dots of the kameez block print
  // Mithu, the rose-ringed parakeet
  mithu: '#43b649', // bright green
  mithuD: '#2c8a3a',
  beak: '#d8322a', // red hooked beak
  ringBlack: '#16161a',
  ringPink: '#f07aa6',
  band: '#f6f4ee', // dentist's head-mirror band
  mirror: '#d9dee3',
  mirrorRim: '#8b9198',
  mirrorHole: '#2a2e33', // the sight hole in the middle of a dentist's head mirror
  mithuBelly: '#86d46a', // paler yellow-green front
  mithuTail: '#2f9e8a', // the long tail turns blue-green toward the tip
  mithuLeg: '#a1909a', // grey-pink legs and toes
  mithuIris: '#f2e6c4', // pale parakeet eyes
  // supporting cast
  fly: '#2b2f36',
  flyEye: '#a3262a',
  flyWing: '#d6e6f0',
  flyStripe: '#474d58',
  flyLeg: '#16181c',
  flyLip: '#4a2a30',
  duck: '#f8f6f0',
  duckBill: '#f2a03a',
  duckBillD: '#e0782a', // a deeper bill, for variety between the three ducks
  duckCream: '#f3e9cf', // a creamier white, for variety
  duckD: '#cfccc4', // shaded feathers, brows
  frog: '#5daa3c',
  frogBelly: '#d4e39a',
  frogD: '#3c7a28', // back spots, lips
  frogIris: '#e3b52a', // gold
  // faces (shared rig)
  eyeWhite: '#fbf9f4',
  pupil: '#121014',
  irisDark: '#3a2a20',
  mouthIn: '#5a1f22',
  tongue: '#e0707a',
  lip: '#a8606a',
  blush: '#ff7f8a',
  teethClean: '#fbfaf2', // bright white
  teethDirty: '#dccb7c', // a stale yellow
  teethPlaque: '#8a9a2c', // soft green-yellow plaque at the gumline and between the teeth
  // props and world accents
  brushPink: '#ff6fa8',
  brushBlue: '#3fa0e8',
  paste: '#ffffff',
  pasteStripe: '#3ec0c8',
  tube: '#f7f4ee', // the toothpaste tube: white, with a teal band (pasteStripe)
  tubeCap: '#3ec0c8', // its flip-top cap
  tubeCrimp: '#d9d4ca', // the crimped metal-ish end
  neem: '#7a5a34',
  neemFray: '#d8c49a', // the chewed, frayed end of the datun
  lota: '#c4cad0', // Munni's steel lota (spec: clean water from a steel lota)
  steel: '#c9ced4', // the small steel cup
  steelD: '#7f8891', // inside the cup and the lota's neck
  feather: '#f6f1e6', // Mithu's tickling feather
  featherTip: '#e2683c',
  pond: '#5aa8a0',
  lily: '#4f9e48',
  lotus: '#f4a7c3',
  mud: '#8a6448',
  mudWet: '#6a4b38', // the dark wet mud right at the water's edge, where Bholu wallows
  bank: '#a88560', // the dry, sun-baked pond bank
  grass: '#7fa646', // short village grass
  grassD: '#5d8a38',
  pebble: '#b9ab98',
  mustard: '#f0c929',
  brick: '#c08a5e',
  keekar: '#5c7a3a',
  sky: '#9fd4f0',
  // the rooster on the roof, the film's morning cue
  rooster: '#b5532c', // chestnut body
  roosterHackle: '#e58d2e', // golden-orange neck hackles
  roosterWing: '#8f3a22', // darker red-brown wing coverts
  roosterTail: '#1f3d37', // glossy green-black sickle feathers
  comb: '#e0262b', // red comb and wattle
  roosterBeak: '#ebb53a', // yellow beak and legs
  sunrise: '#ffcf9a',
};

/**
 * The film's clay: matte with a light sheen (roughness ~0.6–0.75 per the art direction).
 * Every character surface uses this, so the whole cast reads as one handmade set.
 */
export function clay(color: THREE.ColorRepresentation, rough = 0.68): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: rough,
    metalness: 0,
    sheen: 0.3,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color('#fff4ea'),
  });
}

/**
 * A texture painted by a 2D canvas callback. Without a DOM (tests in Node) it returns a 1×1 white
 * DataTexture and never calls `draw`, so modules that build textures at construction still load.
 */
export function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, srgb = true): THREE.Texture {
  if (typeof document === 'undefined') {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  if (ctx) draw(ctx);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
