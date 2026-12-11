import { ellipsoidGeometry } from '../../../render/glyphGeometry.js';
import { bandGeometry, boxGeometry, mergeGeometries, sub } from '../heroGeo.js';
import { panelSkirt } from './sheet.js';
import { buildHoodHair } from './shroud.js';

// OUTFIT OPTION "Queen" (gear/looks.js `queen`): the female player look. A crowned sorceress-queen
// in a long violet gown with a pale-gold hem: long hair falling down the back and over the
// shoulders from under a five-pointed gold circlet, the hermit robe's draped chest and bell sleeves
// recoloured royal violet, a wide six-panel gown over the Wanderer's boots, and the rowan wand.
//   head   queen.crown   long hair, the gold circlet with five points and a gem at the brow
//   chest  wizard.robe   (reused, tinted) the draped cross-wrap robe
//   arms   wizard.sleeves(reused, tinted) bell sleeves and wraps
//   waist  queen.skirt   QUEEN_PANELS: a wider, longer gown (panelSkirt)
//   weapon wizard.wand   (reused, tinted) the rowan wand
// Built from the heroGeo.js helpers: no sculpted parts, `npm run hero-parts` is not needed.

/** Long hair for the queen (head space; each lock [x, y, z, dx, dy, dz, L, w, curl], `sides`
 *  mirrored): a soft fringe over the brow and long locks down the back and past the shoulders. */
const QUEEN_HAIR = {
  fringe: [
    [-0.045, 0.225, 0.075, -0.2, -1, 0.55, 0.1, 0.015, 0.24],
    [-0.015, 0.232, 0.085, -0.06, -1, 0.6, 0.11, 0.016, 0.24],
    [0.015, 0.232, 0.085, 0.08, -1, 0.6, 0.105, 0.016, 0.24],
    [0.045, 0.225, 0.075, 0.24, -1, 0.55, 0.095, 0.015, 0.24],
  ],
  sides: [
    [0.088, 0.2, 0.03, 0.14, -1, -0.1, 0.3, 0.021, 0.2],
    [0.08, 0.17, -0.035, 0.2, -1, -0.45, 0.38, 0.024, 0.18],
    [0.045, 0.19, -0.095, 0.08, -1, -0.7, 0.42, 0.026, 0.16],
    [0.012, 0.2, -0.115, 0.02, -1, -0.85, 0.4, 0.024, 0.14],
  ],
};

/** The crown: long hair, a gold circlet with five points and a small gem at the brow. */
function buildCrown({ head, M, mesh }) {
  buildHoodHair(head, M, mesh, QUEEN_HAIR);
  // the circlet band, its brighter top edge
  mesh(head, sub(bandGeometry(0.118, 0.124, 0.022, 24).translate(0, 0.196, 0), 0), M.trim);
  mesh(head, sub(bandGeometry(0.12, 0.126, 0.009, 24).translate(0, 0.206, 0), 1), M.piping);
  // five points round the front, the middle one a little taller
  const points = [];
  for (const [a, h] of [[-0.95, 0.042], [-0.48, 0.052], [0, 0.06], [0.48, 0.052], [0.95, 0.042]]) {
    const x = Math.sin(a) * 0.115, z = Math.cos(a) * 0.115;
    points.push(boxGeometry(0.013, h, 0.013, x, 0.212 + h / 2, z, 0, -a, 0));
  }
  mesh(head, mergeGeometries(points), M.trim);
  mesh(head, ellipsoidGeometry(0.015, 0.015, 0.013, { widthSegs: 8, heightSegs: 6 }), M.gem, 0, 0.207, 0.122);
}

/** A wider, longer gown than the hermit's panels, its last ~10 cm a pale-gold hem band
 *  (`hemFrom`). Same six-panel order as WIZARD_PANELS (BREEZE / IDLE_FLARE line up). */
export const QUEEN_PANELS = [
  { az: 0.5, w: [0.175, 0.235, 0.31], len: [0.35, 0.3], strips: [], fork: [], out: 0.006, flare: 0.2, edge: -1, skew: 1, slant: 0.035, hemFrom: 0.7 },
  { az: -0.5, w: [0.175, 0.235, 0.31], len: [0.35, 0.3], strips: [], fork: [], out: 0.006, flare: 0.2, edge: 1, skew: -1, slant: 0.035, hemFrom: 0.7 },
  { az: 1.55, w: [0.16, 0.225, 0.32], len: [0.36, 0.31], strips: [], fork: [], out: 0, flare: 0.34, hemFrom: 0.75 },
  { az: -1.55, w: [0.16, 0.225, 0.32], len: [0.36, 0.31], strips: [], fork: [], out: 0, flare: 0.34, hemFrom: 0.75 },
  { az: 2.55, w: [0.205, 0.29, 0.38], len: [0.38, 0.33], strips: [], fork: [], out: 0.01, flare: 0.28, edge: 1, skew: -1.3, slant: 0.055, hemFrom: 0.78 },
  { az: -2.55, w: [0.205, 0.29, 0.38], len: [0.38, 0.33], strips: [], fork: [], out: 0.01, flare: 0.28, edge: -1, skew: 1.3, slant: 0.055, hemFrom: 0.78 },
];
const buildSkirt = (ctx) => panelSkirt(ctx, QUEEN_PANELS, { seed: 909 });

export const QUEEN_ITEMS = [
  { id: 'queen.crown', slot: 'head', name: 'Crown of the Violet Court', hidesHair: true, build: buildCrown },
  { id: 'queen.skirt', slot: 'waist', name: 'Queen Gown', build: buildSkirt },
];

/** The queen's kit: her crown and gown over the (tinted) hermit robe, sleeves and wand. */
export const QUEEN_LOADOUT = Object.freeze({
  head: 'queen.crown', chest: 'wizard.robe', shoulders: null, arms: 'wizard.sleeves',
  legs: 'wanderer.legs', waist: 'queen.skirt', back: null, weapon: 'wizard.wand',
});

/** Royal violet cloth with a pale-gold hem, gold circlet and trim, and warm dark leather. */
export const QUEEN_TINT = {
  coat: { fill: [0.15, 0.09, 0.22] },    // deep royal violet
  lining: { fill: [0.08, 0.05, 0.12] },  // shadowed lining inside the cuffs
  hem: { fill: [0.78, 0.7, 0.5] },       // pale-gold silk hem and hair highlights
  facing: { fill: [0.36, 0.19, 0.46] },  // brighter violet cowl, cuffs and grips
  piping: { fill: [0.62, 0.56, 0.4] },   // gold border trim
  shirt: { fill: [0.5, 0.45, 0.4] },     // pale linen under-collar
  pants: { fill: [0.07, 0.06, 0.09] },   // dark travel trousers under the gown
  trim: { fill: [0.8, 0.66, 0.34] },     // gold crown and bands
  leather: { fill: [0.3, 0.22, 0.16] },  // warm bark-brown leather and wood
};
