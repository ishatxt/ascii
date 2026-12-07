import { ellipsoidGeometry, limbGeometry } from '../../../render/glyphGeometry.js';
import { shellGeometry, bandGeometry, boxGeometry, mergeGeometries, sub, foldLines, limb, gripFist, clumpGeometry, orientTo } from '../heroGeo.js';
import { panelSkirt } from './sheet.js';
import { buildFreeHand } from './hands.js';

// THE WIZARD (phases 1B / 1C of the wizard RPG): the hero as an old storm-wizard — a floor-length
// midnight-blue robe with a moon-pale hem, a rope belt, bell sleeves, a wide-brimmed pointed hat
// with a silver buckle, a pale beard, and two tools: an ash wand and an ironwood staff (weapon slot,
// swapped with X; spells on 1–5).
//
//   head   wizard.hat     the pointed hat (crown, swept brim, violet band, silver buckle), the beard,
//                         the moustache and the side locks (all in the pale `hem` cloth: at the game
//                         camera a white beard has to be the brightest thing under the brim)
//   chest  wizard.robe    the robe's body, a deep V collar with a pale under-collar, the rope belt
//   arms   wizard.sleeves both arms in a bell sleeve flaring to the wrist, a violet cuff, the hands
//   waist  wizard.skirt   WIZARD_PANELS (panelSkirt): six long panels, the hem band at the boots
//   weapon wizard.wand /  both on the sword joint (+Z from the grip): a short ash rod with a violet
//          wizard.staff  shard, and a tall ironwood stave with a moonstone in silver claws. Their
//                         visible length stays inside DIM.drawnTip (the animator's ground clamp)
//
// The geometry reuses the Moonlit Robe's proven builders (heroGeo.js shells, limbs and sheets) so
// the animator's coat / leg / ground rules already hold; only lengths and colours differ. Colours:
// WIZARD_TINT (looks.js `wizard`).

// ---------------------------------------------------------------- head: the hat and the beard
/** The beard and the locks: tapered clumps from the jaw and the temples (head space). Three strands
 *  make the beard (a wide middle one), two the moustache, one a lock at each temple. */
function buildBeard(head, M, mesh) {
  const strand = (L, w, base, dir, bend, curl) => sub(orientTo(clumpGeometry(L, w, w * 0.55, { curl, taper: 0.75, cols: 6, rows: 3 }), base, dir, bend), 1);
  const parts = [
    // the beard: chin → below the collar, the outer strands shorter and splayed
    strand(0.175, 0.045, [0, 0.055, 0.072], [0, -1, 0.26], [0, 0, 1], 0.22),
    strand(0.14, 0.034, [0.042, 0.06, 0.068], [0.28, -1, 0.24], [0.2, 0, 1], 0.2),
    strand(0.14, 0.034, [-0.042, 0.06, 0.068], [-0.28, -1, 0.24], [-0.2, 0, 1], 0.2),
    // the moustache, out and down over the mouth
    strand(0.075, 0.016, [0.022, 0.1, 0.092], [0.5, -0.55, 0.5], [0.3, 0, 1], 0.3),
    strand(0.075, 0.016, [-0.022, 0.1, 0.092], [-0.5, -0.55, 0.5], [-0.3, 0, 1], 0.3),
    // a lock in front of each ear, down to the jaw
    strand(0.13, 0.026, [0.093, 0.175, 0.012], [0.22, -1, 0.18], [0.2, 0, 1], 0.16),
    strand(0.13, 0.026, [-0.093, 0.175, 0.012], [-0.22, -1, 0.18], [-0.2, 0, 1], 0.16),
  ];
  mesh(head, mergeGeometries(parts), M.hem);
}

/** The hat: a tall crown leaning back, a brim swept up at the edge (so the face stays open from the
 *  game camera, which looks down at ~58°), a violet band and a silver buckle at the front. */
function buildHat({ head, M, mesh }) {
  buildBeard(head, M, mesh);
  const CROWN = [
    { y: 0.2, rx: 0.118, rz: 0.118 },
    { y: 0.27, rx: 0.104, rz: 0.104, cz: -0.004 },
    { y: 0.34, rx: 0.084, rz: 0.084, cz: -0.015 },
    { y: 0.41, rx: 0.058, rz: 0.058, cz: -0.033 },
    { y: 0.47, rx: 0.031, rz: 0.031, cz: -0.056 },
    { y: 0.505, rx: 0.006, rz: 0.006, cz: -0.076 },
  ];
  mesh(head, sub(shellGeometry(CROWN, { sub: 3, cols: 18 }), 1), M.coat);
  // the brim: inner edge at the crown's base, outer edge higher (a shallow upturned cone)
  const BRIM = [
    { y: 0.206, rx: 0.116, rz: 0.116 },
    { y: 0.219, rx: 0.15, rz: 0.15 },
    { y: 0.243, rx: 0.178, rz: 0.178 },
  ];
  mesh(head, shellGeometry(BRIM, { sub: 2, cols: 22 }), M.coat);
  // the band round the crown and its buckle
  mesh(head, sub(bandGeometry(0.121, 0.121, 0.05, 20).translate(0, 0.238, 0), 1), M.facing);
  mesh(head, boxGeometry(0.052, 0.046, 0.012, 0, 0.238, 0.121), M.trim);
  mesh(head, sub(boxGeometry(0.022, 0.018, 0.014, 0, 0.238, 0.124), 0), M.shirt);
}

// ---------------------------------------------------------------- chest: the robe and the rope
function buildRobe({ spine, chest, M, BODY, REST, mesh }) {
  const ySp = (h) => h - REST.spine, yCh = (h) => h - REST.chest;
  const SHELL = BODY.shell, top = SHELL[SHELL.length - 1];
  const rings = [...SHELL, { y: top.y + 0.02, rx: 0.06, rz: 0.058 }].map((r) => ({ ...r, rx: r.rx + 0.008, rz: r.rz + 0.008, gap: 0, y: ySp(r.y) }));
  // a deep V opening: one fold line down the centre front, the lapels crossing above the belt
  const g = foldLines(shellGeometry(rings, { sub: 3, cols: 28 }), (x, y, z) => (z > 0 ? 0.5 + 9 * (x - (ySp(1.44) - y) * 0.7) : 0));
  mesh(spine, g, M.coat);
  // the pale under-collar and the violet collar band round it
  mesh(chest, sub(bandGeometry(0.1, 0.092, 0.055, 20).translate(0, yCh(1.5), 0.006), 0), M.hem);
  mesh(chest, sub(bandGeometry(0.114, 0.105, 0.03, 20).translate(0, yCh(1.472), 0.008), 1), M.facing);
  // the rope belt: two thin bands crossing (a cord's twist) and the knot at the left hip
  const W = SHELL[1], ry = ySp(1.19);
  mesh(spine, sub(bandGeometry(W.rx + 0.024, W.rz + 0.024, 0.026, 32).translate(0, ry + 0.008, W.cz ?? 0), 0), M.leather);
  mesh(spine, sub(bandGeometry(W.rx + 0.026, W.rz + 0.026, 0.022, 32).translate(0, ry - 0.01, W.cz ?? 0), 1), M.leather);
  mesh(spine, mergeGeometries([
    boxGeometry(0.06, 0.05, 0.03, 0.1, ry - 0.005, 0.11, 0, -0.5, 0.2),
    sub(boxGeometry(0.03, 0.09, 0.02, 0.11, ry - 0.06, 0.12, 0, -0.5, 0.15), 1),
  ]), M.leather);
}

// ---------------------------------------------------------------- arms: bell sleeves
function buildSleeves(ctx) {
  const { arms, sword, M, DIM, BODY, mesh } = ctx;
  const [ua0, ua1] = BODY.upperArm, [fa0, fa1] = BODY.foreArm, HK = BODY.hand;
  // the sword hand's fist on the grip (the slot owns it, as every `arms` item does)
  {
    const F = gripFist(HK);
    mesh(sword, mergeGeometries([F.fingers, F.thumb, F.ridge]), M.skin);
  }
  const deltoid = (side) => sub(ellipsoidGeometry(...BODY.deltoid, { widthSegs: 12, heightSegs: 8 }).translate(side * 0.008, -0.02, 0), 1);
  for (const side of ['R', 'L']) {
    const s = side === 'R' ? -1 : 1, { upper, fore } = arms[side];
    mesh(upper, mergeGeometries([
      sub(limb({ length: DIM.upperArm, r0: ua0 + 0.008, r1: ua1 + 0.022, bulge: 0.005 }), 1),
      deltoid(s),
    ]), M.coat);
    // the bell: from the elbow to the wrist, widening all the way, its mouth just past the wrist
    mesh(fore, sub(limb({ length: DIM.foreArm - 0.005, r0: fa0 + 0.012, r1: fa1 + 0.062, bulge: 0.004, radial: 12 }), 1), M.coat);
    // the violet cuff round the mouth, and the pale lining inside it
    mesh(fore, sub(bandGeometry(fa1 + 0.064, fa1 + 0.064, 0.035, 18).translate(0, -(DIM.foreArm - 0.005), 0), 0), M.facing);
    mesh(fore, bandGeometry(fa1 + 0.03, fa1 + 0.03, 0.05, 16).translate(0, -(DIM.foreArm - 0.005), 0), M.lining);
  }
  const H = buildFreeHand(ctx);
  return { offHand: H.offHand, keep: H.keep };
}

// ---------------------------------------------------------------- waist: the long robe
/** Six panels (the animator's BREEZE / IDLE_FLARE order): two at the front, two at the sides, two
 *  long back panels split by a vent. The last quarter of each lower sheet is the moon-pale hem band
 *  (`hemFrom`); the hems stand at the boots (~0.35 m at rest: long enough to read as a robe, short
 *  enough that the walk's leg push never has to fight them). */
export const WIZARD_PANELS = [
  { az: 0.5, w: [0.14, 0.19, 0.24], len: [0.34, 0.29], strips: [], fork: [], out: 0.004, flare: 0.14, edge: -1, skew: 1, slant: 0.03, hemFrom: 0.74 },
  { az: -0.5, w: [0.14, 0.19, 0.24], len: [0.34, 0.29], strips: [], fork: [], out: 0.004, flare: 0.14, edge: 1, skew: -1, slant: 0.03, hemFrom: 0.74 },
  { az: 1.55, w: [0.13, 0.18, 0.25], len: [0.36, 0.31], strips: [], fork: [], out: 0, flare: 0.3, hemFrom: 0.78 },
  { az: -1.55, w: [0.13, 0.18, 0.25], len: [0.36, 0.31], strips: [], fork: [], out: 0, flare: 0.3, hemFrom: 0.78 },
  { az: 2.55, w: [0.17, 0.25, 0.33], len: [0.38, 0.33], strips: [], fork: [], out: 0.008, flare: 0.24, edge: 1, skew: -1.3, slant: 0.05, hemFrom: 0.8 },
  { az: -2.55, w: [0.17, 0.25, 0.33], len: [0.38, 0.33], strips: [], fork: [], out: 0.008, flare: 0.24, edge: -1, skew: 1.3, slant: 0.05, hemFrom: 0.8 },
];
const buildSkirt = (ctx) => panelSkirt(ctx, WIZARD_PANELS, { seed: 151 });

// ---------------------------------------------------------------- weapon: the wand and the staff
/** The wand (phase 1C): a short pale-ash rod, a leather grip, a silver ferrule and a violet shard
 *  at the point. Drawn 0.44 m from the grip (the animator's ground clamp poses 0.93 m of steel, so
 *  the wand never reaches it). The crystal's marker joint feeds the same gem glint the sword's does
 *  and the spell system's light / bolt origin. */
export const WAND_DIMS = { drawnTip: 0.44, bladeBase: 0.08, bladeTip: 0.5 };

function buildWand({ sword, M, mesh, joint }) {
  // the rod, from a knobbed pommel to the silver cup
  mesh(sword, sub(limbGeometry({ length: 0.41, r0: 0.012, r1: 0.008, radial: 8, rings: 4, bulge: 0.001 }), 1), M.hem, 0, 0, -0.06);
  // the fist's leather wrap
  mesh(sword, sub(limbGeometry({ length: 0.12, r0: 0.016, r1: 0.015, radial: 10, rings: 3 }), 0), M.leather, 0, 0, -0.055);
  mesh(sword, ellipsoidGeometry(0.018, 0.018, 0.016, { widthSegs: 8, heightSegs: 5 }), M.trim, 0, 0, -0.068);
  // a silver ferrule under the shard, and the shard itself
  mesh(sword, bandGeometry(0.017, 0.017, 0.014, 12).rotateX(Math.PI / 2).translate(0, 0, 0.09), M.trim);
  mesh(sword, bandGeometry(0.024, 0.024, 0.022, 12).rotateX(Math.PI / 2).translate(0, 0, 0.355), M.trim);
  mesh(sword, ellipsoidGeometry(0.019, 0.019, 0.044, { widthSegs: 6, heightSegs: 4 }), M.gem, 0, 0, 0.39);
  return { gem: joint(sword, 0, 0, 0.41) };
}

/** The staff (phase 1C): a long ironwood stave with a violet grip, silver bands and a moonstone
 *  held in a knot of wood. Drawn 0.89 m from the grip, inside the animator's 0.93 m floor clamp. */
export const STAFF_DIMS = { drawnTip: 0.89, bladeBase: 0.16, bladeTip: 1.0 };

function buildStaff({ sword, M, mesh, joint }) {
  // the stave
  mesh(sword, sub(limbGeometry({ length: 0.82, r0: 0.02, r1: 0.014, radial: 9, rings: 5, bulge: 0.003 }), 1), M.leather, 0, 0, -0.08);
  // the grip, the bands
  mesh(sword, sub(limbGeometry({ length: 0.17, r0: 0.023, r1: 0.022, radial: 10, rings: 3 }), 0), M.facing, 0, 0, -0.075);
  mesh(sword, bandGeometry(0.024, 0.024, 0.018, 12).rotateX(Math.PI / 2).translate(0, 0, 0.105), M.trim);
  mesh(sword, bandGeometry(0.021, 0.021, 0.014, 12).rotateX(Math.PI / 2).translate(0, 0, 0.62), M.trim);
  mesh(sword, ellipsoidGeometry(0.02, 0.02, 0.018, { widthSegs: 8, heightSegs: 5 }), M.trim, 0, 0, -0.085);
  // the head: a knot of dark wood in a silver collar, three claws round the moonstone
  mesh(sword, ellipsoidGeometry(0.056, 0.056, 0.062, { widthSegs: 10, heightSegs: 7 }), M.leather, 0, 0, 0.775);
  mesh(sword, bandGeometry(0.058, 0.058, 0.02, 14).rotateX(Math.PI / 2).translate(0, 0, 0.735), M.trim);
  mesh(sword, bandGeometry(0.05, 0.05, 0.016, 14).rotateX(Math.PI / 2).translate(0, 0, 0.815), M.trim);
  for (const a of [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3]) {
    mesh(sword, boxGeometry(0.012, 0.05, 0.012, Math.sin(a) * 0.04, Math.cos(a) * 0.04, 0.855, 0, 0, 0), M.trim);
  }
  mesh(sword, ellipsoidGeometry(0.03, 0.03, 0.04, { widthSegs: 8, heightSegs: 5 }), M.gem, 0, 0, 0.855);
  return { gem: joint(sword, 0, 0, 0.89) };
}

export const WIZARD_ITEMS = [
  { id: 'wizard.hat', slot: 'head', name: 'Wide-Brimmed Hat', hidesHair: true, build: buildHat },
  { id: 'wizard.robe', slot: 'chest', name: 'Midnight Robe', build: buildRobe },
  { id: 'wizard.sleeves', slot: 'arms', name: 'Bell Sleeves', build: buildSleeves },
  { id: 'wizard.skirt', slot: 'waist', name: 'Long Robe', build: buildSkirt },
  { id: 'wizard.wand', slot: 'weapon', name: 'Ash Wand', dims: WAND_DIMS, build: buildWand },
  { id: 'wizard.staff', slot: 'weapon', name: 'Ironwood Staff', dims: STAFF_DIMS, build: buildStaff },
];

/** The two tools the wizard carries (player.switchWeapon cycles them). */
export const WIZARD_TOOLS = Object.freeze(['wizard.wand', 'wizard.staff']);

/** The wizard's kit: the wand in hand (the staff is one swap away), the Wanderer's boots under the
 *  robe. */
export const WIZARD_LOADOUT = Object.freeze({
  head: 'wizard.hat', chest: 'wizard.robe', shoulders: null, arms: 'wizard.sleeves',
  legs: 'wanderer.legs', waist: 'wizard.skirt', back: null, weapon: 'wizard.wand',
});

/** Its colours (model.js tintHero, this rig only): midnight-blue cloth, a moon-pale hem and beard
 *  (the brightest thing on the figure), a violet band / cuffs, silver trim and a dark shirt. */
export const WIZARD_TINT = {
  coat: { fill: [0.1, 0.13, 0.28] },
  lining: { fill: [0.14, 0.17, 0.36] },
  hem: { fill: [0.62, 0.64, 0.74] },
  facing: { fill: [0.28, 0.12, 0.5] },
  piping: { fill: [0.36, 0.38, 0.56] },
  shirt: { fill: [0.03, 0.03, 0.05] },
  pants: { fill: [0.06, 0.06, 0.09] },
  trim: { fill: [0.56, 0.6, 0.72] },
  leather: { fill: [0.3, 0.24, 0.16] },
};
