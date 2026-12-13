import { ellipsoidGeometry } from '../../../render/glyphGeometry.js';
import {
  shellGeometry, bandGeometry, boxGeometry, kiteGeometry, mergeGeometries, sub, foldLines,
  lerp, limb, gripFist, arcPlate, place, ring, wedge,
} from '../heroGeo.js';
import { hangSheet, panelSkirt } from './sheet.js';
import { buildFreeHand } from './hands.js';
import { buildHoodHair } from './hermit.js';

// OUTFIT OPTION "Queen" (gear/looks.js `queen`): a gothic witch in a Snape-inspired high-collared
// black frock-gown and billowing cloak, with a curvy feminine hourglass silhouette, long flowing
// hair under a sleek pointed witch hat, dramatic bell sleeves, and a tall thorn-crescent staff
// tipped with a glowing green Lumos crystal.
//   head    queen.crown    long flowing hair + sleek pointed gothic witch hat with emerald clasp
//   chest   queen.robe     curvy hourglass black dress bodice, tall Snape collar & front button row
//   arms    queen.sleeves  slender fitted arms flaring into dramatic black Snape bell cuffs
//   waist   queen.skirt    QUEEN_PANELS: full sweeping six-panel black gown over curved hips
//   back    queen.mantle   Snape's long billowing floor-length black cloak (hangSheet physics)
//   weapon  queen.staff    2.0 m tall twisted obsidian-silver crescent staff with green Lumos tip

const ell = (rx, ry, rz, w = 16, h = 10) => ellipsoidGeometry(rx, ry, rz, { widthSegs: w, heightSegs: h });

// ---------------------------------------------------------------- head: long hair & gothic witch hat
/** Lush long wavy feminine hair cascading past the shoulders and down the back (head space). */
const QUEEN_HAIR = {
  fringe: [
    [-0.05, 0.222, 0.072, -0.26, -1, 0.52, 0.125, 0.015, 0.28],
    [-0.018, 0.23, 0.084, -0.08, -1, 0.58, 0.115, 0.015, 0.26],
    [0.018, 0.23, 0.084, 0.1, -1, 0.58, 0.115, 0.015, 0.26],
    [0.05, 0.222, 0.072, 0.28, -1, 0.52, 0.125, 0.015, 0.28],
  ],
  sides: [
    [0.088, 0.198, 0.035, 0.14, -1, 0.04, 0.34, 0.022, 0.24],
    [0.086, 0.18, -0.025, 0.2, -1, -0.35, 0.43, 0.025, 0.22],
    [0.055, 0.19, -0.085, 0.1, -1, -0.62, 0.48, 0.027, 0.18],
    [0.018, 0.2, -0.112, 0.03, -1, -0.82, 0.46, 0.026, 0.16],
  ],
};

/** Long flowing hair topped with a sleek, dramatic pointed black witch hat & green brow jewel. */
function buildCrown({ head, M, mesh }) {
  buildHoodHair(head, M, mesh, QUEEN_HAIR);

  // Sweeping curved witch hat brim (wider on the sides, subtly dipped at the brow and back)
  const brim = foldLines(
    sub(shellGeometry([
      { y: 0.205, rx: 0.275, rz: 0.285, cz: -0.008 },
      { y: 0.222, rx: 0.205, rz: 0.215, cz: -0.008 },
      { y: 0.232, rx: 0.116, rz: 0.122, cz: -0.008 },
    ], { sub: 3, cols: 36 }), 1),
    (x, y, z) => 0.12 * Math.sin(Math.atan2(x, z) * 3),
  );
  mesh(head, brim, M.coat);

  // Tall, gracefully curved & slightly tilted gothic witch spire crown
  const spire = foldLines(
    shellGeometry([
      { y: 0.228, rx: 0.116, rz: 0.122, cz: -0.008 },
      { y: 0.31, rx: 0.095, rz: 0.102, cz: -0.014 },
      { y: 0.405, rx: 0.068, rz: 0.074, cz: -0.028 },
      { y: 0.495, rx: 0.038, rz: 0.042, cz: -0.058 },
      { y: 0.575, rx: 0.014, rz: 0.016, cz: -0.105 },
      { y: 0.615, rx: 0.003, rz: 0.003, cz: -0.135 },
    ], { sub: 4, cols: 30 }),
    (x, y) => 0.15 * Math.sin(y * 28 + x * 18),
  );
  mesh(head, spire, M.coat);

  // Fitted silver-piped hatband, gothic buckle, and glowing emerald gem at the brow
  mesh(head, sub(bandGeometry(0.119, 0.125, 0.026, 32).translate(0, 0.242, -0.008), 0), M.leather);
  mesh(head, mergeGeometries([
    bandGeometry(0.121, 0.127, 0.006, 32).translate(0, 0.255, -0.008),
    bandGeometry(0.121, 0.127, 0.006, 32).translate(0, 0.229, -0.008),
    place(ring(0.022, 0.022, 0.006, 16), 0, 0.242, 0.119, Math.PI / 2, 0, 0),
  ]), M.trim);
  mesh(head, ell(0.014, 0.018, 0.012, 12, 8), M.gem, 0, 0.242, 0.125);
}

// ---------------------------------------------------------------- chest: curvy Snape black frock bodice
/** Sculpted hourglass feminine bodice with Snape's tall standing collar & center-front button row. */
function buildRobe({ spine, chest, M, BODY, REST, mesh }) {
  const ySp = (h) => h - REST.spine, yCh = (h) => h - REST.chest;
  const SHELL = BODY.shell;
  const base = (h) => {
    let k = 0;
    while (k < SHELL.length - 2 && SHELL[k + 1].y < h) k++;
    const A = SHELL[k], B = SHELL[k + 1], u = Math.min(1, Math.max(0, (h - A.y) / (B.y - A.y)));
    return [lerp(A.rx, B.rx, u), lerp(A.rz, B.rz, u), lerp(A.cz ?? 0, B.cz ?? 0, u)];
  };

  // Curvy hourglass profile: flared feminine hips -> cinched slender waist -> sculpted bust -> slender shoulders
  const profile = [
    { h: 1.03, sx: 1.24, sz: 1.2, dz: -0.004 }, // lower hip flare
    { h: 1.1, sx: 1.15, sz: 1.12, dz: -0.002 }, // upper hip curve
    { h: 1.18, sx: 0.84, sz: 0.86, dz: 0.0 },   // cinched hourglass waist
    { h: 1.25, sx: 0.87, sz: 0.94, dz: 0.01 },  // tapered ribcage
    { h: 1.335, sx: 0.98, sz: 1.14, dz: 0.026 }, // feminine bust contour
    { h: 1.4, sx: 0.95, sz: 1.04, dz: 0.014 },  // upper chest taper
    { h: 1.47, sx: 0.9, sz: 0.92, dz: 0.004 },  // slender feminine shoulders
    { h: 1.505, sx: 0.56, sz: 0.58, dz: 0.004 }, // neck base
  ];

  const bodiceRings = profile.map((P) => {
    const [rx, rz, cz] = base(P.h);
    return { y: ySp(P.h), rx: rx * P.sx, rz: rz * P.sz, cz: cz + P.dz, gap: 0 };
  });

  // Main tailored black frock bodice with subtle princess seams
  const bodice = foldLines(
    shellGeometry(bodiceRings, { sub: 4, cols: 36 }),
    (x, y) => 0.12 * Math.sin(x * 34) + 0.06 * Math.cos(y * 24),
  );
  mesh(spine, bodice, M.coat);

  // Softly sculpted feminine bust shaping blended cleanly into the black bodice
  const bustRef = base(1.335);
  const bustZ = bustRef[1] * 0.92 + bustRef[2] + 0.012;
  mesh(spine, mergeGeometries([
    sub(ell(0.068, 0.066, 0.056, 16, 12).translate(-0.064, ySp(1.338), bustZ), 0),
    sub(ell(0.068, 0.066, 0.056, 16, 12).translate(0.064, ySp(1.338), bustZ), 0),
  ]), M.coat);

  // Snape's signature center-front placket + 9 small neat pewter/silver buttons from collar to waist
  const buttons = [];
  const placketPts = [1.18, 1.215, 1.25, 1.285, 1.32, 1.355, 1.39, 1.425, 1.46];
  for (const h of placketPts) {
    // Interpolate exact front Z on the hourglass bodice
    let k = 0;
    while (k < profile.length - 2 && profile[k + 1].h < h) k++;
    const A = profile[k], B = profile[k + 1], u = Math.min(1, Math.max(0, (h - A.h) / (B.h - A.h)));
    const [rx, rz, cz] = base(h);
    const frontZ = rz * lerp(A.sz, B.sz, u) + cz + lerp(A.dz, B.dz, u) + 0.005;
    buttons.push(ell(0.0075, 0.0075, 0.005, 10, 6).translate(0, ySp(h), frontZ));
  }
  mesh(spine, mergeGeometries(buttons), M.trim);

  // Cinched gothic corset waist sash with subtle silver clasp
  const W = base(1.18);
  mesh(spine, sub(bandGeometry(W[0] * 0.86, W[1] * 0.88, 0.044, 34).translate(0, ySp(1.18), W[2]), 1), M.leather);
  mesh(spine, mergeGeometries([
    bandGeometry(W[0] * 0.87, W[1] * 0.89, 0.006, 34).translate(0, ySp(1.202), W[2]),
    bandGeometry(W[0] * 0.87, W[1] * 0.89, 0.006, 34).translate(0, ySp(1.158), W[2]),
    kiteGeometry(0.024, 0.036, 0.008, { yPos: 0.5 }).translate(0, ySp(1.18), W[1] * 0.89 + W[2] + 0.004),
  ]), M.trim);

  // Snape's iconic tall standing black frock collar framing the neck & jawline
  const collar = sub(shellGeometry([
    { y: yCh(1.462), rx: 0.106, rz: 0.098, cz: 0.006 },
    { y: yCh(1.505), rx: 0.094, rz: 0.088, cz: 0.006 },
    { y: yCh(1.552), rx: 0.098, rz: 0.092, cz: 0.004 },
  ], { sub: 3, cols: 28 }), 1);
  mesh(chest, collar, M.coat);
  mesh(chest, collar, M.lining);
  mesh(chest, bandGeometry(0.099, 0.093, 0.005, 28).translate(0, yCh(1.552), 0.004), M.piping);
}

// ---------------------------------------------------------------- arms: slender fitted sleeves + Snape bell cuffs
function buildSleeves(ctx) {
  const { arms, sword, M, DIM, BODY, mesh } = ctx;
  const [ua0, ua1] = BODY.upperArm, [fa0, fa1] = BODY.foreArm, HK = BODY.hand * 0.9;

  // Slender bare hand gripping the tall staff
  {
    const F = gripFist(HK);
    mesh(sword, mergeGeometries([F.fingers, F.thumb, F.ridge]), M.skin);
  }

  for (const side of [-1, 1]) {
    const up = arms[side < 0 ? 'R' : 'L'].upper;
    const fore = arms[side < 0 ? 'R' : 'L'].fore;

    // Slender tailored black upper sleeve with softly puffed feminine Victorian shoulder cap
    mesh(up, mergeGeometries([
      sub(limb({ length: DIM.upperArm, r0: ua0 * 0.9, r1: ua1 * 0.88, bulge: 0.004, radial: 16, rings: 8 }), 1),
      sub(ell(BODY.deltoid[0] * 0.95, BODY.deltoid[1] * 1.05, BODY.deltoid[2] * 0.95, 14, 10).translate(side * 0.008, -0.012, 0), 0),
    ]), M.coat);

    // Fitted upper forearm flaring dramatically into Snape's long drooping witch bell cuff
    const bell = foldLines(
      sub(shellGeometry([
        { y: 0.005, rx: ua1 * 0.9, rz: ua1 * 0.9 },
        { y: -0.095, rx: fa0 * 0.94, rz: fa0 * 0.94 },
        { y: -0.175, rx: fa1 * 1.48, rz: fa1 * 1.55, cz: -0.012 },
        { y: -0.255, rx: fa1 * 2.15, rz: fa1 * 2.35, cz: -0.025 },
      ], { sub: 4, cols: 26 }), 1),
      (x, y, z) => 0.2 * Math.sin(Math.atan2(x, z) * 8),
    );
    mesh(fore, bell, M.coat);
    mesh(fore, bell, M.lining);
    mesh(fore, bandGeometry(fa1 * 2.16, fa1 * 2.36, 0.006, 26).translate(0, -0.253, -0.025), M.piping);

    // Slender inner wrist showing neatly inside the wide bell cuff
    if (side < 0) {
      mesh(fore, mergeGeometries([
        limb({ length: 0.055, r0: fa1 * 0.78, r1: fa1 * 0.72, radial: 10, rings: 3 }).translate(0, -DIM.foreArm + 0.072, 0),
        ell(0.03 * HK, 0.036 * HK, 0.038 * HK, 10, 6).translate(0, -DIM.foreArm + 0.022, 0.004),
      ]), M.skin);
    }
  }
  return buildFreeHand(ctx);
}

// ---------------------------------------------------------------- waist: sweeping full black witch gown
/** Full, curvy floor-sweeping six-panel black dress flaring gracefully from the cinched waist. */
export const QUEEN_PANELS = [
  { az: 0.5, w: [0.185, 0.26, 0.35], len: [0.38, 0.34], strips: [], fork: [], out: 0.012, flare: 0.24, edge: -1, skew: 1.05, slant: 0.04, hemFrom: 0.82 },
  { az: -0.5, w: [0.185, 0.26, 0.35], len: [0.38, 0.34], strips: [], fork: [], out: 0.012, flare: 0.24, edge: 1, skew: -1.05, slant: 0.04, hemFrom: 0.82 },
  { az: 1.55, w: [0.17, 0.245, 0.36], len: [0.39, 0.35], strips: [], fork: [], out: 0.01, flare: 0.38, hemFrom: 0.84 },
  { az: -1.55, w: [0.17, 0.245, 0.36], len: [0.39, 0.35], strips: [], fork: [], out: 0.01, flare: 0.38, hemFrom: 0.84 },
  { az: 2.55, w: [0.22, 0.315, 0.42], len: [0.42, 0.37], strips: [], fork: [], out: 0.016, flare: 0.32, edge: 1, skew: -1.35, slant: 0.06, hemFrom: 0.85 },
  { az: -2.55, w: [0.22, 0.315, 0.42], len: [0.42, 0.37], strips: [], fork: [], out: 0.016, flare: 0.32, edge: -1, skew: 1.35, slant: 0.06, hemFrom: 0.85 },
];
const buildSkirt = (ctx) => panelSkirt(ctx, QUEEN_PANELS, { seed: 909 });

// ---------------------------------------------------------------- back: Snape's billowing floor-length cloak
/** Spring-driven long black cloak streaming dramatically behind her as she moves. */
export const QUEEN_CLOAK = {
  at: [0, 0.17, -0.145], ry: Math.PI,
  w: [0.28, 0.4, 0.52], len: [0.56, 0.6], out: 0.16, wrap: 0.26,
  lag: 0.55, max: 1.65, inMax: [0.14, 0.24], hemFrom: 0.88, seed: 91,
};

function buildMantle(ctx) {
  const { chest, M, REST, mesh } = ctx;
  const yCh = (h) => h - REST.chest;

  // Draped black shoulder mantle (open in front so Snape's collar and buttoned bodice stay visible)
  const yoke = foldLines(
    sub(shellGeometry([
      { y: yCh(1.37), rx: 0.275, rz: 0.195, cz: -0.025 },
      { y: yCh(1.435), rx: 0.235, rz: 0.165, cz: -0.015 },
      { y: yCh(1.495), rx: 0.135, rz: 0.108, cz: 0.0 },
    ], { sub: 3, cols: 30, arc: [Math.PI - 1.55, Math.PI + 1.55] }), 1),
    (x, y, z) => 0.22 * Math.sin(Math.atan2(x, z) * 12),
  );
  mesh(chest, yoke, M.coat);
  mesh(chest, yoke, M.lining);

  // Twin silver cloak clasps at the collarbones
  mesh(chest, mergeGeometries([-1, 1].map((s) =>
    place(ring(0.014, 0.014, 0.005, 14), s * 0.082, yCh(1.472), 0.108, Math.PI / 2, 0, 0),
  )), M.trim);

  return { streamers: [hangSheet(ctx, chest, QUEEN_CLOAK, { face: M.coat, back: M.lining, hem: M.hem })] };
}

// ---------------------------------------------------------------- weapon: tall unique Gothic Witch Staff (Green Lumos)
/** A ~2.02 m tall gothic witch staff (taller than a wizard's): fluted obsidian-ebony shaft,
 *  sculpted thorn-crescent lantern cradle, floating emerald crystal & glowing green Lumos halo. */
function buildStaff({ sword, M, mesh }) {
  // Lower shaft extending downward toward the ground (y = 0 -> -1.12) + tapered silver ferrule
  const lowerShaft = foldLines(
    limb({ length: 1.12, r0: 0.018, r1: 0.013, radial: 16, rings: 14 }),
    (x, y, z) => 0.24 * Math.sin(y * 36 + Math.atan2(x, z) * 3),
  );
  // Upper shaft rising tall above her hand (y = 0 -> +0.62)
  const upperShaft = foldLines(
    limb({ length: 0.62, r0: 0.018, r1: 0.023, radial: 16, rings: 12 }).rotateX(Math.PI),
    (x, y, z) => 0.26 * Math.sin(y * 38 + Math.atan2(x, z) * 3),
  );
  mesh(sword, mergeGeometries([lowerShaft, upperShaft]), M.leather);

  // Ornate pewter-silver metalwork: ferrule spike, grip collars, fluted chalice & gothic crescent-thorn cradle
  const metal = [
    // Pointed bottom ferrule
    limb({ length: 0.14, r0: 0.015, r1: 0.004, radial: 12, rings: 4 }).translate(0, -1.04, 0),
    // Twin grip collars framing her hand
    bandGeometry(0.023, 0.023, 0.018, 16).translate(0, 0.095, 0),
    bandGeometry(0.023, 0.023, 0.018, 16).translate(0, -0.095, 0),
    // Decorative mid-shaft rings
    bandGeometry(0.024, 0.024, 0.014, 16).translate(0, 0.34, 0),
    bandGeometry(0.022, 0.022, 0.012, 16).translate(0, -0.45, 0),
    // Sculpted chalice crown at top of shaft (y = 0.56 -> 0.65)
    shellGeometry([
      { y: 0.56, rx: 0.022, rz: 0.022 },
      { y: 0.605, rx: 0.044, rz: 0.044 },
      { y: 0.645, rx: 0.032, rz: 0.032 },
    ], { sub: 2, cols: 20 }),
    // Unique asymmetric Gothic Crescent-Thorn Cradle arcing around the Lumos crystal (y = 0.63 -> 0.93)
    place(arcPlate(-0.135, 0.135, 0.112, 0.104, 0, 2.05, 20), 0, 0.785, 0, Math.PI / 2, 0, 0),
    // Swept upper briar-horn spire crowning the crescent
    wedge(0.14, 0.022, [0, 0.895, 0.02], [0.22, 0.94, 0.25], [0, 0, 1], 0.16),
    // Counter-curved inner thorn prong cradling the bottom-side of the crystal
    wedge(0.115, 0.018, [0, 0.655, -0.018], [-0.48, 0.84, -0.25], [0, 0, 1], 0.14),
    // Side finial spikes flaring from the chalice
    wedge(0.085, 0.014, [0.035, 0.615, 0], [0.75, 0.66, 0], [0, 0, 1], 0.14),
    wedge(0.085, 0.014, [-0.035, 0.615, 0], [-0.75, 0.66, 0], [0, 0, 1], 0.14),
  ];
  mesh(sword, mergeGeometries(metal), M.trim);

  // Floating glowing Green Lumos Crystal Core suspended inside the crescent cradle (y = 0.785)
  const gemGeo = mergeGeometries([
    kiteGeometry(0.044, 0.115, 0.044, { yPos: 0.45 }),
    kiteGeometry(0.044, 0.115, 0.044, { yPos: 0.45 }).rotateY(Math.PI / 2),
    ell(0.03, 0.046, 0.03, 14, 10),
  ]);
  const gem = mesh(sword, gemGeo, M.gem, 0, 0.785, 0);

  // Luminous Green Lumos outer aura halo & orbiting emerald rune motes around the tip
  const aura = mergeGeometries([
    place(ring(0.072, 0.072, 0.005, 24), 0, 0.785, 0, 0.45, 0, 0.35),
    place(ring(0.056, 0.056, 0.004, 20), 0, 0.785, 0, -0.55, 0.25, -0.4),
    ell(0.011, 0.011, 0.011, 10, 6).translate(0.068, 0.825, 0.025),
    ell(0.009, 0.009, 0.009, 10, 6).translate(-0.064, 0.755, -0.02),
    ell(0.008, 0.008, 0.008, 10, 6).translate(0.015, 0.875, -0.035),
  ]);
  mesh(sword, aura, M.facing);

  // Return crystal reference so model.js / spells.js can track the glowing green Lumos tip
  return { gem, tip: gem, wandTip: gem };
}

export const QUEEN_ITEMS = [
  { id: 'queen.crown', slot: 'head', name: 'Gothic Witch Hat', hidesHair: true, build: buildCrown },
  { id: 'queen.robe', slot: 'chest', name: 'Black Frock Bodice', build: buildRobe },
  { id: 'queen.sleeves', slot: 'arms', name: 'Bell Witch Sleeves', build: buildSleeves },
  { id: 'queen.skirt', slot: 'waist', name: 'Sweeping Black Gown', build: buildSkirt },
  { id: 'queen.mantle', slot: 'back', name: 'Billowing Black Cloak', build: buildMantle },
  { id: 'queen.staff', slot: 'weapon', name: 'Emerald Lumos Staff', build: buildStaff },
];

/** The queen's full black witch kit (all names preserved as `queen`). */
export const QUEEN_LOADOUT = Object.freeze({
  head: 'queen.crown', chest: 'queen.robe', shoulders: null, arms: 'queen.sleeves',
  legs: 'wanderer.legs', waist: 'queen.skirt', back: 'queen.mantle', weapon: 'queen.staff',
});

/** Snape-inspired matte obsidian-black cloth, subtle pewter-silver buttons & staff metalwork,
 *  and radiant self-lit Emerald Green Lumos crystal & aura (`gem` and `facing`). */
export const QUEEN_TINT = {
  coat: { fill: [0.032, 0.034, 0.042] },       // deep Snape matte black dress & cloak
  lining: { fill: [0.024, 0.052, 0.042] },     // dark emerald-shadowed cuff & cloak lining
  hem: { fill: [0.13, 0.16, 0.15] },           // subtle charcoal-emerald satin gown hem
  facing: { fill: [0.14, 0.68, 0.34], ink: [0.38, 1.35, 0.62], inkGlow: 0.72, glowK: 0.9 }, // Green Lumos aura
  gem: { fill: [0.24, 0.98, 0.46], ink: [0.58, 1.65, 0.82], inkGlow: 1.0, glowK: 1.0 },     // Bright Green Lumos tip
  piping: { fill: [0.28, 0.33, 0.35] },        // fine pewter collar & cuff trim
  shirt: { fill: [0.045, 0.048, 0.055] },      // dark under-tunic
  pants: { fill: [0.026, 0.028, 0.034] },      // black boots/trousers under the gown
  trim: { fill: [0.54, 0.58, 0.62] },          // antique silver buttons, clasps & staff cradle
  leather: { fill: [0.075, 0.072, 0.082] },    // dark obsidian-ebony staff wood & waist sash
};
