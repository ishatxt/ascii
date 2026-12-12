import { ellipsoidGeometry, limbGeometry } from '../../../render/glyphGeometry.js';
import { shellGeometry, bandGeometry, boxGeometry, mergeGeometries, sub, foldLines, limb, gripFist, clumpGeometry, orientTo } from '../heroGeo.js';
import { panelSkirt } from './sheet.js';
import { buildFreeHand } from './hands.js';

// THE ARCHMAGE (max-density classic wizard): tall crooked pointed wizard hat with wide sculpted
// brim, satin hatband, gold buckle & arcane gem; full cascading silver-white wizard beard, curled
// moustache & expressive brows; high-collared midnight-indigo robe with draped arcane mantle,
// embroidered front stole, sash belt & hip grimoire; dramatic wide bell sleeves with triple-layered
// gold cuffs; six-panel sweeping star-robe skirt; and two high-detail tools: an Arcane Rune Wand
// and a Grand Archmage Crystal Staff (weapon slot, swapped with X; spells on 1–5).

// ---------------------------------------------------------------- head: cascading wizard beard, brows & side-locks
/** High-density multi-tiered wizard beard, sweeping moustache, sharp arcane brows, and flowing
 *  silver locks emerging from beneath the hat brim (`cols: 12, rows: 8` for dense ASCII shading). */
function buildBeard(head, M, mesh) {
  const strand = (L, w, base, dir, bend, curl, cols = 12, rows = 8) =>
    sub(orientTo(clumpGeometry(L, w, w * 0.62, { curl, taper: 0.82, cols, rows }), base, dir, bend), 1);

  const hairParts = [
    // majestic long central wizard beard cascade (3 overlapping depth tiers)
    strand(0.31, 0.056, [0, 0.052, 0.076], [0, -1, 0.22], [0, 0, 1], 0.2),
    strand(0.27, 0.048, [0, 0.048, 0.062], [0, -1, 0.14], [0, 0, 1], 0.16),
    strand(0.255, 0.044, [0.036, 0.056, 0.072], [0.16, -1, 0.22], [0.14, 0, 1], 0.22),
    strand(0.255, 0.044, [-0.036, 0.056, 0.072], [-0.16, -1, 0.22], [-0.14, 0, 1], 0.22),
    // outer cheek-beard curtains framing the jaw
    strand(0.205, 0.036, [0.064, 0.068, 0.058], [0.34, -1, 0.18], [0.26, 0, 1], 0.2),
    strand(0.205, 0.036, [-0.064, 0.068, 0.058], [-0.34, -1, 0.18], [-0.26, 0, 1], 0.2),
    strand(0.16, 0.028, [0.082, 0.088, 0.038], [0.42, -1, 0.12], [0.32, 0, 1], 0.18),
    strand(0.16, 0.028, [-0.082, 0.088, 0.038], [-0.42, -1, 0.12], [-0.32, 0, 1], 0.18),

    // thick twin-layered sweeping wizard moustache
    strand(0.105, 0.022, [0.018, 0.102, 0.098], [0.58, -0.44, 0.44], [0.35, 0, 1], 0.36, 10, 7),
    strand(0.105, 0.022, [-0.018, 0.102, 0.098], [-0.58, -0.44, 0.44], [-0.35, 0, 1], 0.36, 10, 7),
    strand(0.078, 0.016, [0.014, 0.096, 0.094], [0.46, -0.62, 0.42], [0.28, 0, 1], 0.3, 10, 6),
    strand(0.078, 0.016, [-0.014, 0.096, 0.094], [-0.46, -0.62, 0.42], [-0.28, 0, 1], 0.3, 10, 6),

    // sharply defined overhanging arcane eyebrows
    strand(0.056, 0.014, [0.016, 0.168, 0.098], [0.86, -0.14, 0.3], [0, 0.22, 1], 0.16, 10, 6),
    strand(0.056, 0.014, [-0.016, 0.168, 0.098], [-0.86, -0.14, 0.3], [0, 0.22, 1], 0.16, 10, 6),

    // long silver hair locks flowing out from beneath the hat brim around ears and nape
    strand(0.21, 0.034, [0.096, 0.188, 0.01], [0.24, -1, 0.12], [0.22, 0, 1], 0.22),
    strand(0.21, 0.034, [-0.096, 0.188, 0.01], [-0.24, -1, 0.12], [-0.22, 0, 1], 0.22),
    strand(0.24, 0.054, [0, 0.195, -0.088], [0, -0.92, -0.38], [0, 0.2, -1], 0.24),
    strand(0.225, 0.044, [0.056, 0.192, -0.074], [0.28, -0.92, -0.32], [0.22, 0.15, -1], 0.22),
    strand(0.225, 0.044, [-0.056, 0.192, -0.074], [-0.28, -0.92, -0.32], [-0.22, 0.15, -1], 0.22),
    strand(0.2, 0.036, [0.09, 0.188, -0.038], [0.42, -0.94, -0.18], [0.32, 0.1, -1], 0.2),
    strand(0.2, 0.036, [-0.09, 0.188, -0.038], [-0.42, -0.94, -0.18], [-0.32, 0.1, -1], 0.2),
  ];

  mesh(head, mergeGeometries(hairParts), M.hem);
}

/** Iconic tall, crooked pointed Archmage hat with wide sculpted brim, dark under-brim shadow,
 *  crinkled felt folds, royal satin hatband, gold buckle, and a glowing front gem. */
function buildHat({ head, M, mesh }) {
  buildBeard(head, M, mesh);

  // wide undulating wizard brim (upper surface with subtle fabric wave folds)
  const BRIM = [
    { y: 0.208, rx: 0.104, rz: 0.108, cz: -0.004 },
    { y: 0.201, rx: 0.152, rz: 0.158, cz: -0.005 },
    { y: 0.192, rx: 0.208, rz: 0.216, cz: -0.006 },
    { y: 0.196, rx: 0.252, rz: 0.262, cz: -0.008 },
    { y: 0.203, rx: 0.262, rz: 0.272, cz: -0.008 },
  ];
  const brimGeo = foldLines(shellGeometry(BRIM, { sub: 4, cols: 48 }), (x, y, z) =>
    0.16 * Math.sin(Math.atan2(x, z) * 5) + 0.08 * Math.cos((x * x + z * z) * 24),
  );
  mesh(head, brimGeo, M.coat);

  // dark shadow under-brim + crisp gold outer brim piping for maximum silhouette definition
  const UNDER_BRIM = [
    { y: 0.201, rx: 0.105, rz: 0.109, cz: -0.004 },
    { y: 0.188, rx: 0.204, rz: 0.212, cz: -0.006 },
    { y: 0.194, rx: 0.254, rz: 0.264, cz: -0.008 },
  ];
  mesh(head, shellGeometry(UNDER_BRIM, { sub: 2, cols: 40 }), M.lining);
  mesh(head, sub(bandGeometry(0.262, 0.272, 0.011, 48).translate(0, 0.2, -0.008), 1), M.trim);
  mesh(head, sub(bandGeometry(0.236, 0.246, 0.007, 44).translate(0, 0.196, -0.007), 0), M.piping);

  // tall crooked pointed steeple with deep spiral crinkle folds
  const CONE = [
    { y: 0.206, rx: 0.108, rz: 0.112, cz: -0.004 },
    { y: 0.255, rx: 0.102, rz: 0.105, cz: -0.008 },
    { y: 0.315, rx: 0.086, rz: 0.089, cz: -0.016 },
    { y: 0.378, rx: 0.068, rz: 0.07, cz: -0.032 },
    { y: 0.44, rx: 0.05, rz: 0.052, cz: -0.056 },
    { y: 0.495, rx: 0.034, rz: 0.036, cz: -0.088 },
    { y: 0.538, rx: 0.02, rz: 0.022, cz: -0.124 },
    { y: 0.562, rx: 0.01, rz: 0.011, cz: -0.156 },
    { y: 0.552, rx: 0.003, rz: 0.003, cz: -0.178 },
  ];
  const coneGeo = foldLines(shellGeometry(CONE, { sub: 5, cols: 44 }), (x, y, z) =>
    0.34 * Math.sin(y * 34 + Math.atan2(x, z) * 2) + 0.14 * Math.cos(x * 26),
  );
  mesh(head, coneGeo, M.coat);

  // subtle gold star-stud finial at the drooping tip
  mesh(head, ellipsoidGeometry(0.01, 0.01, 0.01, { widthSegs: 12, heightSegs: 8 }), M.trim, 0, 0.552, -0.18);

  // royal satin hatband bordered by twin gleaming gold rings
  mesh(head, sub(bandGeometry(0.111, 0.115, 0.038, 44).translate(0, 0.226, -0.005), 0), M.facing);
  mesh(head, sub(bandGeometry(0.113, 0.117, 0.009, 44).translate(0, 0.244, -0.006), 1), M.trim);
  mesh(head, sub(bandGeometry(0.114, 0.118, 0.009, 44).translate(0, 0.209, -0.004), 1), M.trim);

  // sculpted front gold buckle frame + glowing arcane cabochon gem
  mesh(head, mergeGeometries([
    boxGeometry(0.044, 0.009, 0.012, 0, 0.244, 0.114, 0, 0, 0),
    boxGeometry(0.044, 0.009, 0.012, 0, 0.21, 0.114, 0, 0, 0),
    boxGeometry(0.009, 0.042, 0.012, 0.019, 0.227, 0.113, 0, 0, 0),
    boxGeometry(0.009, 0.042, 0.012, -0.019, 0.227, 0.113, 0, 0, 0),
  ]), M.trim);
  mesh(head, ellipsoidGeometry(0.011, 0.014, 0.009, { widthSegs: 12, heightSegs: 10 }), M.gem, 0, 0.227, 0.118);
}

// ---------------------------------------------------------------- chest: high-collared robe, arcane mantle, stole & grimoire belt
function buildRobe({ spine, chest, M, BODY, REST, mesh }) {
  const ySp = (h) => h - REST.spine, yCh = (h) => h - REST.chest;
  const SHELL = BODY.shell, top = SHELL[SHELL.length - 1];
  const rings = [...SHELL, { y: top.y + 0.026, rx: 0.064, rz: 0.062 }].map((r) => ({
    ...r, rx: r.rx + 0.013, rz: r.rz + 0.013, gap: 0, y: ySp(r.y),
  }));

  // dense pleated wizard surcoat with sharp diagonal wrap + vertical fold ribs
  const robeGeo = foldLines(shellGeometry(rings, { sub: 6, cols: 48 }), (x, y, z) =>
    (z > 0
      ? 0.58 + 9.5 * (x - (ySp(1.46) - y) * 0.65) + 0.18 * Math.sin(x * 36)
      : 0.22 * Math.sin(x * 34)),
  );
  mesh(spine, robeGeo, M.coat);

  // crisp inner parchment tunic collar + high standing Archmage collar
  mesh(chest, sub(bandGeometry(0.098, 0.092, 0.052, 36).translate(0, yCh(1.5), 0.006), 0), M.shirt);
  const COLLAR = [
    { y: yCh(1.495), rx: 0.112, rz: 0.104, cz: -0.002 },
    { y: yCh(1.535), rx: 0.124, rz: 0.114, cz: -0.008 },
    { y: yCh(1.572), rx: 0.138, rz: 0.124, cz: -0.016 },
  ];
  mesh(chest, foldLines(shellGeometry(COLLAR, { sub: 4, cols: 40 }), (x) => 0.16 * Math.sin(x * 28)), M.facing);
  mesh(chest, sub(bandGeometry(0.139, 0.125, 0.01, 40).translate(0, yCh(1.572), -0.016), 1), M.trim);
  mesh(chest, bandGeometry(0.122, 0.112, 0.056, 32).translate(0, yCh(1.532), -0.008), M.lining);

  // broad layered arcane shoulder mantle with radial pleats & double gold border
  const MANTLE = [
    { y: yCh(1.515), rx: 0.118, rz: 0.108, cz: 0.004 },
    { y: yCh(1.475), rx: 0.158, rz: 0.138, cz: -0.005 },
    { y: yCh(1.425), rx: 0.192, rz: 0.162, cz: -0.014 },
    { y: yCh(1.372), rx: 0.208, rz: 0.172, cz: -0.02 },
  ];
  const mantleGeo = foldLines(shellGeometry(MANTLE, { sub: 5, cols: 44 }), (x, y, z) =>
    (z > 0.03 ? 0.52 + 8.5 * Math.abs(x) : 0.24 * Math.cos(Math.atan2(x, z) * 10)),
  );
  mesh(chest, mantleGeo, M.facing);
  mesh(chest, sub(bandGeometry(0.208, 0.172, 0.014, 44).translate(0, yCh(1.376), -0.02), 1), M.trim);
  mesh(chest, sub(bandGeometry(0.202, 0.168, 0.008, 44).translate(0, yCh(1.394), -0.018), 0), M.piping);

  // twin embroidered arcane front stole bands + jeweled throat brooch
  mesh(spine, mergeGeometries([
    sub(boxGeometry(0.034, 0.28, 0.012, 0.044, ySp(1.32), 0.118, 0.06, 0.18, 0), 0),
    sub(boxGeometry(0.034, 0.28, 0.012, -0.044, ySp(1.32), 0.118, 0.06, -0.18, 0), 0),
  ]), M.facing);
  mesh(spine, mergeGeometries([
    sub(boxGeometry(0.008, 0.282, 0.014, 0.062, ySp(1.32), 0.116, 0.06, 0.18, 0), 1),
    sub(boxGeometry(0.008, 0.282, 0.014, -0.062, ySp(1.32), 0.116, 0.06, -0.18, 0), 1),
  ]), M.trim);
  mesh(chest, ellipsoidGeometry(0.022, 0.022, 0.012, { widthSegs: 14, heightSegs: 10 }), M.trim, 0, yCh(1.468), 0.118);
  mesh(chest, ellipsoidGeometry(0.012, 0.012, 0.014, { widthSegs: 12, heightSegs: 10 }), M.gem, 0, yCh(1.468), 0.123);

  // wide royal sash belt, gold-rimmed piping, arcane buckle & hanging embroidered sash tails
  const W = SHELL[1], ry = ySp(1.19), cz = W.cz ?? 0;
  mesh(spine, sub(bandGeometry(W.rx + 0.028, W.rz + 0.028, 0.048, 48).translate(0, ry, cz), 0), M.facing);
  mesh(spine, sub(bandGeometry(W.rx + 0.031, W.rz + 0.031, 0.01, 48).translate(0, ry + 0.022, cz), 1), M.trim);
  mesh(spine, sub(bandGeometry(W.rx + 0.031, W.rz + 0.031, 0.01, 48).translate(0, ry - 0.022, cz), 1), M.trim);
  mesh(spine, sub(bandGeometry(W.rx + 0.032, W.rz + 0.032, 0.012, 48).translate(0, ry, cz), 0), M.piping);

  // front ornate belt buckle with arcane gem
  mesh(spine, boxGeometry(0.056, 0.054, 0.018, 0, ry, W.rz + cz + 0.026, 0, 0, 0), M.trim);
  mesh(spine, ellipsoidGeometry(0.014, 0.016, 0.012, { widthSegs: 12, heightSegs: 10 }), M.gem, 0, ry, W.rz + cz + 0.034);

  // hanging embroidered sash tails with gold fringe caps
  mesh(spine, mergeGeometries([
    sub(boxGeometry(0.034, 0.165, 0.016, 0.048, ry - 0.098, W.rz + cz + 0.022, 0.08, -0.22, 0.1), 0),
    sub(boxGeometry(0.03, 0.135, 0.016, -0.042, ry - 0.082, W.rz + cz + 0.022, 0.08, 0.22, -0.12), 0),
  ]), M.facing);
  mesh(spine, mergeGeometries([
    sub(boxGeometry(0.038, 0.02, 0.018, 0.056, ry - 0.184, W.rz + cz + 0.028, 0.08, -0.22, 0.1), 1),
    sub(boxGeometry(0.034, 0.02, 0.018, -0.05, ry - 0.152, W.rz + cz + 0.028, 0.08, 0.22, -0.12), 1),
  ]), M.trim);

  // bound leather spellbook (grimoire) with parchment pages & brass clasp on the hip
  mesh(spine, boxGeometry(0.034, 0.115, 0.084, -(W.rx + 0.042), ry - 0.068, cz + 0.028, 0.06, 0.15, -0.12), M.leather);
  mesh(spine, boxGeometry(0.026, 0.104, 0.074, -(W.rx + 0.042), ry - 0.068, cz + 0.032, 0.06, 0.15, -0.12), M.shirt);
  mesh(spine, boxGeometry(0.038, 0.022, 0.02, -(W.rx + 0.044), ry - 0.068, cz + 0.068, 0.06, 0.15, -0.12), M.trim);
}

// ---------------------------------------------------------------- arms: dramatic bell sleeves, shoulder caps & gold cuffs
function buildSleeves(ctx) {
  const { arms, sword, M, DIM, BODY, mesh } = ctx;
  const [ua0, ua1] = BODY.upperArm, [fa0, fa1] = BODY.foreArm, HK = BODY.hand;
  {
    const F = gripFist(HK);
    mesh(sword, mergeGeometries([F.fingers, F.thumb, F.ridge]), M.skin);
  }
  const deltoid = (side) =>
    sub(ellipsoidGeometry(...BODY.deltoid, { widthSegs: 20, heightSegs: 14 }).translate(side * 0.008, -0.02, 0), 1);

  for (const side of ['R', 'L']) {
    const s = side === 'R' ? -1 : 1, { upper, fore } = arms[side];

    // high-density upper sleeve + sculpted shoulder mantle cap with gold rim
    mesh(upper, mergeGeometries([
      sub(limb({ length: DIM.upperArm, r0: ua0 + 0.012, r1: ua1 + 0.026, bulge: 0.008, radial: 22 }), 1),
      deltoid(s),
    ]), M.coat);
    mesh(upper, sub(ellipsoidGeometry(BODY.deltoid[0] + 0.014, BODY.deltoid[1] * 0.72, BODY.deltoid[2] + 0.014, { widthSegs: 20, heightSegs: 12 }).translate(s * 0.012, -0.006, 0), 0), M.facing);
    mesh(upper, sub(bandGeometry(ua1 + 0.028, ua1 + 0.028, 0.012, 24).translate(0, -(DIM.upperArm - 0.014), 0), 1), M.trim);

    // dramatic flared wizard bell sleeve with triple-layered gold & royal cuffs
    const sleeveLen = DIM.foreArm - 0.018;
    mesh(fore, sub(limb({ length: sleeveLen, r0: fa0 + 0.018, r1: fa1 + 0.072, bulge: 0.008, radial: 24 }), 1), M.coat);
    mesh(fore, sub(bandGeometry(fa1 + 0.074, fa1 + 0.074, 0.04, 32).translate(0, -sleeveLen + 0.004, 0), 0), M.facing);
    mesh(fore, sub(bandGeometry(fa1 + 0.077, fa1 + 0.077, 0.01, 32).translate(0, -sleeveLen + 0.024, 0), 1), M.trim);
    mesh(fore, sub(bandGeometry(fa1 + 0.077, fa1 + 0.077, 0.01, 32).translate(0, -sleeveLen - 0.014, 0), 1), M.trim);
    mesh(fore, sub(bandGeometry(fa1 + 0.075, fa1 + 0.075, 0.007, 32).translate(0, -sleeveLen + 0.004, 0), 0), M.piping);

    // deep shadow sleeve interior + fitted inner linen cuff & gold wrist bracer
    mesh(fore, bandGeometry(fa1 + 0.044, fa1 + 0.044, 0.056, 26).translate(0, -sleeveLen, 0), M.lining);
    mesh(fore, sub(bandGeometry(fa1 + 0.01, fa1 + 0.01, 0.04, 22).translate(0, -(DIM.foreArm - 0.014), 0), 0), M.shirt);
    mesh(fore, sub(bandGeometry(fa1 + 0.013, fa1 + 0.013, 0.012, 22).translate(0, -(DIM.foreArm - 0.008), 0), 1), M.trim);
  }
  const H = buildFreeHand(ctx);
  return { offHand: H.offHand, keep: H.keep };
}

// ---------------------------------------------------------------- waist: sweeping six-panel Archmage skirt
/** Six full, heavy-draping wizard robe panels with wide flare and bold contrast hems (`hemFrom`). */
export const WIZARD_PANELS = [
  { az: 0.48, w: [0.155, 0.215, 0.28], len: [0.36, 0.31], strips: [], fork: [], out: 0.006, flare: 0.22, edge: -1, skew: 1, slant: 0.04, hemFrom: 0.74 },
  { az: -0.48, w: [0.155, 0.215, 0.28], len: [0.36, 0.31], strips: [], fork: [], out: 0.006, flare: 0.22, edge: 1, skew: -1, slant: 0.04, hemFrom: 0.74 },
  { az: 1.55, w: [0.145, 0.205, 0.29], len: [0.38, 0.33], strips: [], fork: [], out: 0.002, flare: 0.36, hemFrom: 0.76 },
  { az: -1.55, w: [0.145, 0.205, 0.29], len: [0.38, 0.33], strips: [], fork: [], out: 0.002, flare: 0.36, hemFrom: 0.76 },
  { az: 2.58, w: [0.185, 0.275, 0.36], len: [0.4, 0.35], strips: [], fork: [], out: 0.01, flare: 0.3, edge: 1, skew: -1.25, slant: 0.06, hemFrom: 0.78 },
  { az: -2.58, w: [0.185, 0.275, 0.36], len: [0.4, 0.35], strips: [], fork: [], out: 0.01, flare: 0.3, edge: -1, skew: 1.25, slant: 0.06, hemFrom: 0.78 },
];
const buildSkirt = (ctx) => panelSkirt(ctx, WIZARD_PANELS, { seed: 151 });

// ---------------------------------------------------------------- weapon: Arcane Rune Wand & Grand Archmage Staff
export const WAND_DIMS = { drawnTip: 0.44, bladeBase: 0.08, bladeTip: 0.5 };

function buildWand({ sword, M, mesh, joint }) {
  // turned dark-ebony tapered wand shaft (high radial & ring resolution)
  mesh(sword, sub(limbGeometry({ length: 0.41, r0: 0.014, r1: 0.007, radial: 18, rings: 12, bulge: 0.0022 }), 1), M.leather, 0, 0, -0.06);
  // velvet-wrapped grip + sculpted gold pommel orb
  mesh(sword, sub(limbGeometry({ length: 0.13, r0: 0.018, r1: 0.0165, radial: 20, rings: 8 }), 0), M.facing, 0, 0, -0.056);
  mesh(sword, ellipsoidGeometry(0.022, 0.022, 0.02, { widthSegs: 16, heightSegs: 12 }), M.trim, 0, 0, -0.07);
  // ornate gold handguard rings & rune bands along the shaft
  mesh(sword, bandGeometry(0.024, 0.024, 0.014, 24).rotateX(Math.PI / 2).translate(0, 0, 0.075), M.trim);
  mesh(sword, bandGeometry(0.017, 0.017, 0.01, 20).rotateX(Math.PI / 2).translate(0, 0, 0.185), M.trim);
  mesh(sword, bandGeometry(0.014, 0.014, 0.01, 20).rotateX(Math.PI / 2).translate(0, 0, 0.275), M.piping);
  // flared gold emitter crown cradling a sharp faceted arcane crystal
  mesh(sword, bandGeometry(0.024, 0.024, 0.022, 24).rotateX(Math.PI / 2).translate(0, 0, 0.348), M.trim);
  for (const a of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    mesh(sword, ellipsoidGeometry(0.0055, 0.0055, 0.028, { widthSegs: 10, heightSegs: 8 }), M.trim, Math.sin(a) * 0.017, Math.cos(a) * 0.017, 0.376);
  }
  mesh(sword, ellipsoidGeometry(0.019, 0.019, 0.048, { widthSegs: 16, heightSegs: 12 }), M.gem, 0, 0, 0.395);
  return { gem: joint(sword, 0, 0, 0.41) };
}

export const STAFF_DIMS = { drawnTip: 0.89, bladeBase: 0.16, bladeTip: 1.0 };

function buildStaff({ sword, M, mesh, joint }) {
  // high-resolution turned hardwood Archmage shaft
  mesh(sword, sub(limbGeometry({ length: 0.82, r0: 0.022, r1: 0.016, radial: 20, rings: 14, bulge: 0.004 }), 1), M.leather, 0, 0, -0.08);
  // velvet grip wrap, heavy gold foot ferrule & decorative arcane shaft bands
  mesh(sword, sub(limbGeometry({ length: 0.19, r0: 0.0255, r1: 0.0245, radial: 20, rings: 8 }), 0), M.facing, 0, 0, -0.076);
  mesh(sword, ellipsoidGeometry(0.025, 0.025, 0.026, { widthSegs: 16, heightSegs: 12 }), M.trim, 0, 0, -0.088);
  mesh(sword, bandGeometry(0.028, 0.028, 0.018, 24).rotateX(Math.PI / 2).translate(0, 0, 0.116), M.trim);
  mesh(sword, bandGeometry(0.024, 0.024, 0.014, 24).rotateX(Math.PI / 2).translate(0, 0, 0.38), M.piping);
  mesh(sword, bandGeometry(0.024, 0.024, 0.018, 24).rotateX(Math.PI / 2).translate(0, 0, 0.62), M.trim);

  // grand fluted gold & mahogany lantern crown
  mesh(sword, ellipsoidGeometry(0.056, 0.056, 0.058, { widthSegs: 20, heightSegs: 14 }), M.leather, 0, 0, 0.758);
  mesh(sword, bandGeometry(0.062, 0.062, 0.022, 28).rotateX(Math.PI / 2).translate(0, 0, 0.728), M.trim);
  mesh(sword, bandGeometry(0.054, 0.054, 0.014, 28).rotateX(Math.PI / 2).translate(0, 0, 0.782), M.piping);

  // four ornate gold-tipped cage prongs arching around the crystal
  for (const a of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    const sx = Math.sin(a), sy = Math.cos(a);
    mesh(sword, ellipsoidGeometry(0.012, 0.012, 0.048, { widthSegs: 12, heightSegs: 10 }), M.leather, sx * 0.046, sy * 0.046, 0.835);
    mesh(sword, ellipsoidGeometry(0.0085, 0.0085, 0.032, { widthSegs: 12, heightSegs: 10 }), M.trim, sx * 0.036, sy * 0.036, 0.878);
    mesh(sword, ellipsoidGeometry(0.006, 0.006, 0.012, { widthSegs: 10, heightSegs: 8 }), M.trim, sx * 0.022, sy * 0.022, 0.905);
  }

  // orbiting arcane astrolabe halo ring around the floating crystal
  mesh(sword, bandGeometry(0.066, 0.066, 0.009, 32).rotateX(Math.PI / 2 + 0.35).rotateY(0.3).translate(0, 0, 0.855), M.trim);

  // radiant faceted Archmage crystal core
  mesh(sword, ellipsoidGeometry(0.034, 0.034, 0.05, { widthSegs: 18, heightSegs: 14 }), M.gem, 0, 0, 0.855);
  return { gem: joint(sword, 0, 0, 0.89) };
}

export const WIZARD_ITEMS = [
  { id: 'wizard.hat', slot: 'head', name: 'Archmage Pointed Hat', hidesHair: true, build: buildHat },
  { id: 'wizard.robe', slot: 'chest', name: 'Astral Mantle Robe', build: buildRobe },
  { id: 'wizard.sleeves', slot: 'arms', name: 'Gilded Bell Sleeves', build: buildSleeves },
  { id: 'wizard.skirt', slot: 'waist', name: 'Sweeping Star Robe', build: buildSkirt },
  { id: 'wizard.wand', slot: 'weapon', name: 'Arcane Rune Wand', dims: WAND_DIMS, build: buildWand },
  { id: 'wizard.staff', slot: 'weapon', name: 'Archmage Crystal Staff', dims: STAFF_DIMS, build: buildStaff },
];

/** The two tools the wizard carries (player.switchWeapon cycles them). */
export const WIZARD_TOOLS = Object.freeze(['wizard.wand', 'wizard.staff']);

/** The wizard's kit: Arcane Rune Wand in hand (Archmage Crystal Staff one swap away). */
export const WIZARD_LOADOUT = Object.freeze({
  head: 'wizard.hat', chest: 'wizard.robe', shoulders: null, arms: 'wizard.sleeves',
  legs: 'wanderer.legs', waist: 'wizard.skirt', back: null, weapon: 'wizard.wand',
});

/** High-contrast Archmage palette tuned for crisp ASCII glyph definition: deep midnight-indigo
 *  robe, abyssal shadow lining, luminous silver-white beard & hems, royal violet mantle/cuffs,
 *  astral silver piping, gleaming arcane gold trim, and dark mahogany wood/leather. */
export const WIZARD_TINT = {
  coat: { fill: [0.1, 0.13, 0.28] },      // deep midnight-indigo wizard wool
  lining: { fill: [0.04, 0.05, 0.12] },   // abyssal shadow under-brim & cuff depth
  hem: { fill: [0.86, 0.88, 0.92] },      // bright silver-white beard, brows & skirt hem
  facing: { fill: [0.24, 0.18, 0.44] },   // royal arcane violet mantle, hatband & cuffs
  piping: { fill: [0.58, 0.68, 0.84] },   // crisp astral-silver edge highlights
  shirt: { fill: [0.72, 0.68, 0.6] },     // warm ivory parchment inner collar & pages
  pants: { fill: [0.06, 0.06, 0.09] },    // dark obsidian travel trousers
  trim: { fill: [0.86, 0.69, 0.24] },     // gleaming arcane gold buckles, rings & cage
  leather: { fill: [0.26, 0.16, 0.1] },   // dark polished mahogany shaft & grimoire
};
