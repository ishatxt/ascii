import * as THREE from 'three';
import { ellipsoidGeometry, limbGeometry, planarGUV } from '../../../render/glyphGeometry.js';
import { DIM as HERO_DIM } from '../heroDims.js';
import {
  gridGeometry, shellGeometry, skirtSheet, tatterStrip, arcPlate, strapGeometry, boxGeometry, kiteGeometry, sheetEdge, starGeometry,
  mergeGeometries, sub, partGeometry, foldLines, ribbonCrease, spike, bandGeometry, place, sheetOffset, lerp, orient, ring, limb, wedge,
  gripFist, looseHand,
} from '../heroGeo.js';

<<<<<<< HEAD
// FULL-DRESSED KNIGHT (Ultra-Max ASCII & Physics Edition):
// - Sculpted knight cuirass, layered breastplate ribs, reinforced gorget, double belts, baldric & back crest
// - Multi-lame knight pauldrons & couters (heavy layered right pauldron + reinforced left spaulder)
// - Full knight vambraces, gauntlets, thigh cuisses, poleyn knee guards, kite greaves & sabatons
// - High-density pleated tassets/coat tails & spring-driven cape streamers with deep ASCII shading
// - Grand Knight's Longsword with detailed crossguard, pommel assembly & star gem anchor

/** Coat skirt / knight tassets & tails (anim.js spring contract preserved). */
export const COAT_PANELS = [
  { az: 0.95, w: [0.134, 0.179, 0.238], len: [0.281, 0.281], strips: [0.068, 0.136], fork: [0, 0], out: 0.004, flare: 0.13, edge: -1, skew: 1, slant: 0.06 },
  { az: -0.95, w: [0.134, 0.179, 0.238], len: [0.281, 0.281], strips: [0.136, 0.068], fork: [0, 0], out: 0.004, flare: 0.13, edge: 1, skew: -1, slant: 0.06 },
  { az: 1.7, w: [0.146, 0.19, 0.289], len: [0.298, 0.298], strips: [0.119], fork: [1], out: 0, flare: 0.55 },
  { az: -1.7, w: [0.146, 0.19, 0.289], len: [0.298, 0.298], strips: [0.119], fork: [1], out: 0, flare: 0.55 },
  { az: 2.5, w: [0.157, 0.23, 0.357], len: [0.306, 0.306], strips: [0.153, 0.111, 0.068], fork: [0, 1, 0], out: 0.008, flare: 0.3, edge: 1, skew: -1.35, slant: 0.068 },
  { az: -2.5, w: [0.157, 0.23, 0.357], len: [0.306, 0.306], strips: [0.068, 0.111, 0.153], fork: [0, 1, 0], out: 0.008, flare: 0.3, edge: -1, skew: 1.35, slant: 0.068 },
];

/** Knight cape sheets driven by the two-segment streamer springs in anim.js. */
export const CAPE_SHEETS = [
  { at: [-0.225, 0.17, -0.062], ry: Math.PI + 0.95, w: [0.18, 0.4], len: [0.44, 0.5], out: 0.8, cup: 0.05, seed: 11 },
  { at: [-0.135, 0.18, -0.102], ry: Math.PI + 0.45, w: [0.2, 0.42], len: [0.48, 0.52], out: 0.5, cup: 0.06, seed: 23 },
  { at: [-0.03, 0.185, -0.119], ry: Math.PI + 0.05, w: [0.2, 0.36], len: [0.46, 0.46], out: 0.24, cup: 0.06, seed: 37 },
  { at: [0.06, 0.185, -0.113], ry: Math.PI - 0.35, w: [0.16, 0.24], len: [0.36, 0.34], out: 0.2, cup: 0.05, seed: 41 },
];

// Dense geometry helpers for crisp multi-glyph ASCII shading
const ellHigh = (rx, ry, rz, wSegs = 20, hSegs = 12) =>
  ellipsoidGeometry(rx, ry, rz, { widthSegs: wSegs, heightSegs: hSegs });

// ---------------------------------------------------------------- optional head: knight helm
function buildHelm(ctx) {
  const { head, M, mesh } = ctx;
  if (!head || !mesh) return;
  const matHelm = M.armor ?? M.coat;
  const matTrim = M.bevel ?? M.trim ?? M.piping;
  const matDark = M.lining ?? M.shirt;

  // Sculpted knight bascinet/sallet dome + rear neck guard + brow ridge + visor slits
  const dome = sub(ellHigh(0.116, 0.128, 0.128, 28, 18).translate(0, 0.145, 0.005), 1);
  const neckGuard = sub(
    shellGeometry([
      { y: 0.095, rx: 0.124, rz: 0.128, cz: -0.01 },
      { y: 0.055, rx: 0.144, rz: 0.146, cz: -0.022 },
      { y: 0.015, rx: 0.162, rz: 0.162, cz: -0.034 },
    ], { sub: 4, cols: 36 }),
    0,
  );
  const brow = boxGeometry(0.195, 0.018, 0.032, 0, 0.155, 0.115);
  const visorFrame = boxGeometry(0.165, 0.038, 0.024, 0, 0.124, 0.116);
  const cheekL = boxGeometry(0.034, 0.088, 0.068, 0.098, 0.072, 0.068, 0, -0.25, 0.14);
  const cheekR = boxGeometry(0.034, 0.088, 0.068, -0.098, 0.072, 0.068, 0, 0.25, -0.14);
  const crestRidge = gridGeometry(1, 12, (u, t, o) => {
    const z = lerp(-0.14, 0.125, t);
    const y = 0.165 + 0.095 * Math.cos(t * Math.PI * 0.85) + (u - 0.5) * 0.008;
    o[0] = (u - 0.5) * 0.018;
    o[1] = y;
    o[2] = z;
    o[3] = o[0];
    o[4] = y;
  }, false);

  mesh(head, mergeGeometries([dome, neckGuard, cheekL, cheekR]), matHelm);
  mesh(head, mergeGeometries([brow, visorFrame, crestRidge]), matTrim);
  mesh(head, boxGeometry(0.132, 0.011, 0.028, 0, 0.124, 0.122), matDark);
  if (M.spike) {
    mesh(head, spike(0.055, 0.014, [0, 0.255, -0.01], [0, 0.45, -0.9], [0, 1, 0], 0.15, 6, 0.4), M.spike);
  }
}

// ---------------------------------------------------------------- chest: full knight cuirass & harness
function buildCoat({ spine, chest, M, BODY, REST, mesh }) {
  const ySp = (h) => h - REST.spine;
  const yCh = (h) => h - REST.chest;

  const SHELL = BODY.shell;
  const shellAt = (h) => {
    let k = 0;
    while (k < SHELL.length - 2 && SHELL[k + 1].y < h) k++;
    const A = SHELL[k], B = SHELL[k + 1], u = Math.min(1, Math.max(0, (h - A.y) / (B.y - A.y)));
    return {
      rx: lerp(A.rx, B.rx, u),
      rz: lerp(A.rz, B.rz, u),
      cz: lerp(A.cz ?? 0, B.cz ?? 0, u),
      gap: lerp(A.gap, B.gap, u),
    };
  };
  const shellZ = (h, x, s = 1) => {
    const R = shellAt(h);
    return s * Math.sqrt(Math.max(0, 1 - (x / R.rx) ** 2)) * R.rz + R.cz;
  };

  // High-density knight cuirass shell + sculpted pectoral plastron plates
  const coatShell = foldLines(
    shellGeometry(SHELL.map((r) => ({ ...r, y: ySp(r.y) })), { sub: 5, cols: 44 }),
    (x, y, z) => 0.35 * Math.sin(x * 26 + y * 10),
  );
  mesh(spine, coatShell, M.coat);

  // Armored chest plastron layers & waist fauld lames for dense ASCII armor definition
  const armorPlates = [];
  for (const s of [-1, 1]) {
    armorPlates.push(
      sub(ellHigh(0.088, 0.072, 0.048, 20, 14).translate(s * 0.072, ySp(1.385), shellZ(1.385, s * 0.072, 1) + 0.008), 1),
    );
  }
  for (const [h, rxOff, rzOff, thick] of [
    [1.26, 0.012, 0.012, 0.022],
    [1.225, 0.015, 0.015, 0.02],
  ]) {
    const R = shellAt(h);
    armorPlates.push(
      sub(bandGeometry(R.rx + rxOff, R.rz + rzOff, thick, 40).translate(0, ySp(h), R.cz), 1),
    );
  }
  mesh(spine, mergeGeometries(armorPlates), M.armor ?? M.coat);

  // Inner mail / gambeson shirt under the open front
  const SHIRT = [1.17, 1.24, 1.31, 1.38, 1.44, 1.5].map((h) => {
    const R = shellAt(h);
    return { h, rx: R.rx * 0.93, rz: R.rz - 0.008, cz: R.cz };
  });
  mesh(spine, shellGeometry(SHIRT.map((r) => ({ y: ySp(r.h), rx: r.rx, rz: r.rz, cz: r.cz })), { span: 1.0, cols: 16, sub: 4 }), M.shirt);

  const W1 = [shellAt(1.21).rx + 0.012, shellAt(1.21).rz + 0.012];
  const W2 = [shellAt(1.15).rx + 0.016, shellAt(1.15).rz + 0.015];
  const BALD = { h: 1.335, slope: -1.0, w: 0.034, proud: 0.008 };
  const baldAt = (a) => {
    const sa = Math.sin(a);
    let lo = 1.1, hi = 1.505;
    for (let it = 0; it < 28; it++) {
      const m = (lo + hi) * 0.5;
      if (m - (BALD.h + BALD.slope * sa * shellAt(m).rx) > 0) hi = m;
      else lo = m;
    }
    return (lo + hi) * 0.5;
  };

  // Studs, buckles, and knightly hardware
=======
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
>>>>>>> 01fa04d (files renamed)
  {
    const bt = [];
    for (let i = 0; i < 4; i++) {
      const h = 1.25 + i * 0.058;
      let k = 0;
      while (k < SHIRT.length - 2 && SHIRT[k + 1].h < h) k++;
      const A = SHIRT[k], B = SHIRT[k + 1], u = Math.min(1, Math.max(0, (h - A.h) / (B.h - A.h)));
      bt.push(ellHigh(0.007, 0.007, 0.005, 10, 8).translate(0, ySp(h), lerp(A.rz + A.cz, B.rz + B.cz, u) + 0.006));
    }
    bt.push(boxGeometry(0.048, 0.04, 0.016, 0.02, ySp(1.21), W1[1] + 0.004));
    bt.push(boxGeometry(0.044, 0.036, 0.016, -0.036, ySp(1.152), W2[1] + 0.003, 0, 0, 0.14));
    for (const [x, h] of [[0.075, 1.21], [-0.068, 1.21], [0.1, 1.21], [-0.096, 1.21], [0.124, 1.21], [-0.122, 1.21]]) {
      bt.push(ellHigh(0.0075, 0.0075, 0.0065, 10, 8).translate(x, ySp(h), Math.sqrt(Math.max(0, 1 - (x / W1[0]) ** 2)) * W1[1] + 0.003));
    }
    for (const a of [-0.3, Math.PI + 0.42]) {
      const h = baldAt(a), R = shellAt(h), x = Math.sin(a) * (R.rx + BALD.proud + 0.004), z = Math.cos(a) * (R.rz + BALD.proud + 0.004) + R.cz;
      bt.push(boxGeometry(0.034, 0.034, 0.012, x, ySp(h), z, 0, a, Math.cos(a) > 0 ? -0.78 : 0.78));
    }
    mesh(spine, mergeGeometries(bt), M.trim);
  }
<<<<<<< HEAD

  // Twin leather waist belts & high-resolution baldric
  mesh(spine, bandGeometry(W1[0], W1[1], 0.046, 48), M.leather, 0, ySp(1.21), 0.0);
  mesh(spine, bandGeometry(W2[0], W2[1], 0.038, 48), M.leather, 0, ySp(1.15), 0.0).rotation.z = 0.14;
  mesh(spine, gridGeometry(64, 2, (s, t, o) => {
    const a = s * Math.PI * 2;
    const h = baldAt(a) + (t - 0.5) * BALD.w;
    const R = shellAt(h);
    o[0] = Math.sin(a) * (R.rx + BALD.proud);
    o[1] = ySp(h);
    o[2] = Math.cos(a) * (R.rz + BALD.proud) + R.cz;
    o[3] = (a - Math.PI) * 0.12;
    o[4] = o[1];
  }, true), M.leather);

  // Lapels, front piping, back yoke, seam piping & four-point star emblem
  {
    const lp = [partGeometry('lapel')], pp = [partGeometry('lapel.edge')];
    for (const s of [1, -1]) {
      pp.push(gridGeometry(2, 12, (u, t, o) => {
        const h = lerp(1.24, 1.13, t);
        const R = shellAt(h);
        const x = s * (R.gap + 0.004 + u * 0.008);
        o[0] = x;
        o[1] = ySp(h);
        o[2] = Math.sqrt(Math.max(0, 1 - (x / R.rx) ** 2)) * R.rz + R.cz + 0.0045;
        o[3] = x;
        o[4] = o[1];
      }, s < 0));
    }
    const YK = { x: 0.15, low: 1.36, high: 1.452, top: 1.474 };
    const yokeLow = (x) => YK.low + (YK.high - YK.low) * Math.pow(Math.min(1, Math.abs(x) / YK.x), 0.8);
    const backPt = (x, h, off, o) => {
      const R = shellAt(h);
      const xx = Math.max(-R.rx * 0.985, Math.min(R.rx * 0.985, x));
      o[0] = xx;
      o[1] = ySp(h);
      o[2] = -Math.sqrt(Math.max(0, 1 - (xx / R.rx) ** 2)) * R.rz + R.cz - off;
      o[3] = xx;
      o[4] = o[1];
    };
    const yoke = sub(gridGeometry(24, 6, (s, t, o) => {
      const x = (s - 0.5) * 2 * YK.x;
      backPt(x, lerp(yokeLow(x), YK.top, t), 0.003, o);
    }, true), 1);
    mesh(spine, yoke, M.coat);
    pp.push(gridGeometry(36, 2, (s, t, o) => {
      const x = (s - 0.5) * 2 * YK.x;
      backPt(x, yokeLow(x) + (t - 0.5) * 0.007, 0.005, o);
    }, true));
    pp.push(gridGeometry(2, 8, (s, t, o) => backPt((s - 0.5) * 0.007, lerp(YK.low - 0.03, 1.236, t), 0.0045, o), false));

    {
      const hS = YK.low + 0.006, zS = shellZ(hS, 0, -1) - 0.0055;
      const tips = [[0, 0.048], [0.032, 0], [0, -0.054], [-0.032, 0]];
      const pos = [];
      for (let k = 0; k < 4; k++) {
        const A = tips[k], B = tips[(k + 1) % 4];
        const mx = (A[0] + B[0]) * 0.17, my = (A[1] + B[1]) * 0.17;
        pos.push(0, 0, 0, mx, my, 0, A[0], A[1], 0);
        pos.push(0, 0, 0, B[0], B[1], 0, mx, my, 0);
      }
      const star = new THREE.BufferGeometry();
      star.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
      star.rotateY(Math.PI).translate(0, ySp(hS), zS);
      star.computeVertexNormals();
      planarGUV(star, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
      lp.push(star);
    }
    mesh(spine, mergeGeometries(lp), M.facing);
    mesh(spine, mergeGeometries(pp), M.piping);
  }

  // Tall knight gorget / standing collar with piped rim and inner mail/shirt collar
  {
    const cg = partGeometry('collar');
    mesh(chest, cg, M.collar);
    mesh(chest, cg, M.collarIn);
    mesh(chest, partGeometry('collar.rim'), M.piping);
    mesh(chest, bandGeometry(0.054, 0.052, 0.032, 24), M.shirt, 0, yCh(1.515), 0.008);
  }
}

// ---------------------------------------------------------------- shoulders: layered knight pauldrons
function buildPauldron({ pauldron, arms, M, BODY, mesh }) {
  // Primary sculpted knight pauldron (cap, silver bevel, top spikes)
  mesh(pauldron, partGeometry('pauldron.plate'), M.armor);
  mesh(pauldron, partGeometry('pauldron.bevel'), M.bevel);
  mesh(pauldron, partGeometry('pauldron.spike'), M.spike);

  // Right arm lower lames + beveled rims + rear-downward blade wedges
  const upperR = arms.R.upper, [ua0] = BODY.upperArm;
  const o = ua0 - 0.062;
  mesh(upperR, mergeGeometries([
    sub(arcPlate(-0.045, -0.125, 0.1 + o, 0.096 + o, -Math.PI / 2, 2.1, 12), 0),
    sub(arcPlate(-0.11, -0.185, 0.094 + o, 0.088 + o, -Math.PI / 2, 2.0, 12), 1),
    sub(arcPlate(-0.172, -0.228, 0.086 + o, 0.081 + o, -Math.PI / 2, 1.85, 12), 0),
  ]), M.armor);
  mesh(upperR, mergeGeometries([
    arcPlate(-0.113, -0.126, 0.0975 + o, 0.0975 + o, -Math.PI / 2, 2.1, 14),
    arcPlate(-0.173, -0.186, 0.0895 + o, 0.0895 + o, -Math.PI / 2, 2.0, 14),
    arcPlate(-0.218, -0.229, 0.082 + o, 0.082 + o, -Math.PI / 2, 1.85, 14),
  ]), M.bevel);
  mesh(upperR, mergeGeometries([
    wedge(0.09, 0.022, [-0.095 - o, -0.11, -0.03], [-0.6, -0.6, -0.5], [0, -1, 0], 0.15),
    wedge(0.075, 0.018, [-0.088 - o, -0.17, -0.03], [-0.6, -0.65, -0.45], [0, -1, 0], 0.15),
  ]), M.spike);

  // Left arm matching knight spaulder lame for full-dressed silhouette balance
  if (arms?.L?.upper) {
    const upperL = arms.L.upper;
    mesh(upperL, sub(arcPlate(-0.025, -0.095, ua0 + 0.026, ua0 + 0.022, Math.PI / 2, 1.75, 12), 1), M.armor);
    mesh(upperL, arcPlate(-0.086, -0.096, ua0 + 0.023, ua0 + 0.023, Math.PI / 2, 1.75, 14), M.bevel);
  }
}

// ---------------------------------------------------------------- arms: armored gauntlets & bracers
function buildArms({ arms, sword, M, DIM, BODY, mesh }) {
  const [ua0, ua1] = BODY.upperArm, [fa0, fa1] = BODY.foreArm, HK = BODY.hand;

  // Articulated closed sword-hand gauntlet on the sword joint
  {
    const F = gripFist(HK * 1.08);
    mesh(sword, mergeGeometries([F.fingers, F.thumb]), M.armor);
    mesh(sword, F.ridge, M.bevel);
  }

  for (const side of [-1, 1]) {
    const R = side < 0;
    const out = side;
    const { upper, fore } = arms[R ? 'R' : 'L'];

    mesh(upper, mergeGeometries([
      sub(limb({ length: DIM.upperArm, r0: ua0, r1: ua1, bulge: 0.004, radial: 16, rings: 8 }), 1),
      sub(ellHigh(BODY.deltoid[0], BODY.deltoid[1], BODY.deltoid[2], 18, 12).translate(out * 0.008, -0.02, 0), 1),
    ]), M.coat);
    mesh(fore, sub(limb({ length: 0.09, r0: ua1, r1: ua1 - 0.003, radial: 16, rings: 5 }), 1), M.coat);

    if (R) {
      const v = fa0 - 0.06;
      mesh(fore, mergeGeometries([
        limb({ length: 0.085, r0: 0.06 + v, r1: 0.056 + v, radial: 16, rings: 4, capSegs: 2 }).translate(0, -0.035, 0),
        sub(limb({ length: 0.08, r0: 0.057 + v, r1: 0.053 + v, radial: 16, rings: 4, capSegs: 2 }).translate(0, -0.105, 0), 1),
        limb({ length: 0.075, r0: 0.054 + v, r1: 0.05 + v, radial: 16, rings: 4, capSegs: 2 }).translate(0, -0.17, 0),
        sub(ellHigh(0.046 * HK, 0.05 * HK, 0.05 * HK, 16, 10).translate(0, -DIM.foreArm + 0.022, 0.004), 1),
      ]), M.armor);
      mesh(fore, mergeGeometries([
        bandGeometry(0.0605 + v, 0.0605 + v, 0.01, 22).translate(0, -0.113, 0),
        bandGeometry(0.0575 + v, 0.0575 + v, 0.01, 22).translate(0, -0.178, 0),
      ]), M.bevel);
      mesh(fore, mergeGeometries([
        bandGeometry(0.054 + v, 0.054 + v, 0.016, 22).translate(0, -0.247, 0),
        ellHigh(0.031, 0.012, 0.04, 14, 6).translate(0, -DIM.foreArm + 0.02, 0.036),
      ]), M.trim);
      mesh(fore, mergeGeometries([
        wedge(0.07, 0.022, [out * (0.045 + v), -0.04, -0.025], [out * 0.35, 1, -0.55], [0, 0, -1], 0.12),
        wedge(0.05, 0.015, [out * (0.05 + v), -0.21, 0], [out, 0.25, 0], [0, 1, 0], 0.1),
      ]), M.spike);
    } else {
      // Left knight bracer + armored cuff + articulated fingerless glove with skin tips
      mesh(fore, limb({ length: 0.18, r0: fa0, r1: fa1, radial: 16, rings: 6 }), M.pants, 0, -0.05, 0);
      mesh(fore, mergeGeometries([
        bandGeometry(fa1 + 0.002, fa1 + 0.002, 0.025, 22).translate(0, -0.236, 0),
        bandGeometry(fa0 + 0.001, fa0 + 0.001, 0.012, 20).translate(0, -0.125, 0),
      ]), M.trim);
      mesh(fore, wedge(0.05, 0.018, [out * (fa0 - 0.015), -0.05, -0.02], [out * 0.3, 1, -0.5], [0, 0, -1], 0.12), M.spike);
      const H = looseHand(DIM.foreArm - 0.03, side, HK);
      mesh(fore, mergeGeometries([H.palm, H.fingers, H.thumb]), M.pants);
      mesh(fore, H.tips, M.skin);
    }
=======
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
>>>>>>> 01fa04d (files renamed)
  }
}

<<<<<<< HEAD
// ---------------------------------------------------------------- legs: full knight greaves & sabatons
function buildLegs({ pelvis, legs, M, DIM, BODY, REST, mesh }) {
  const yPe = (h) => h - REST.pelvis;

  {
    const [hx, hy, hz] = BODY.hips.r;
    mesh(pelvis, orient.up(ellHigh(hx, hz, hy, 24, 14)), M.pants, ...BODY.hips.c);
  }
  {
    const h1 = mesh(pelvis, bandGeometry(BODY.hips.r[0] * 1.14, BODY.hips.r[2] * 1.18, 0.03, 40), M.leather, 0.01, yPe(1.04), 0.004);
    h1.rotation.z = 0.55;
    mesh(pelvis, strapGeometry([0, yPe(1.13), 0.11], [0, yPe(0.93), 0.104], 0.026, 0.008, [1, 0, 0]), M.leather);
    mesh(pelvis, mergeGeometries([
      boxGeometry(0.032, 0.026, 0.014, 0, yPe(1.07), 0.117),
      kiteGeometry(0.015, 0.022, 0.007, { yPos: 0.4 }).translate(0, yPe(0.915), 0.106),
      boxGeometry(0.046, 0.038, 0.016, -0.086, yPe(1.0), 0.094, 0, -0.5, -0.5),
    ]), M.trim);
  }

  const [th0, th1, thB] = BODY.thigh, [sh0, sh1, shB] = BODY.shin;
  const rAt = (r0, r1, bulge, t) => lerp(r0, r1, t) + bulge * Math.sin(Math.PI * t);

  for (const side of [-1, 1]) {
    const { thigh, shin, foot } = legs[side < 0 ? 'R' : 'L'];
    mesh(thigh, limb({ length: DIM.thigh, r0: th0, r1: th1, bulge: thB, radial: 16, rings: 8 }), M.pants);
    const ks = (y) => rAt(th0, th1, thB, (-y) / DIM.thigh) + 0.004;
    mesh(thigh, mergeGeometries([
      bandGeometry(ks(-DIM.thigh + 0.085), ks(-DIM.thigh + 0.085), 0.015, 20).translate(0, -DIM.thigh + 0.085, 0),
      bandGeometry(ks(-DIM.thigh + 0.035), ks(-DIM.thigh + 0.035), 0.015, 20).translate(0, -DIM.thigh + 0.035, 0),
    ]), M.leather);

    if (side < 0) {
      mesh(thigh, strapGeometry([-(th0 - 0.006), 0.04, 0.04], [-(th0 - 0.002), -0.06, 0.03], 0.022, 0.008, [0, 0, 1]), M.leather);
      mesh(thigh, ring(0.016, 0.016, 0.005, 16).rotateX(Math.PI / 2).translate(-(th0 - 0.002), -0.065, 0.025), M.trim);
    }

    // Knight greave shell + calf lames + beveled ridges
    mesh(shin, limb({ length: DIM.shin - 0.02, r0: sh0, r1: sh1, bulge: shB, radial: 18, rings: 10 }), M.armor, 0, -0.02, 0);
    const b = sh0 - 0.058;
    mesh(shin, mergeGeometries([
      sub(arcPlate(-0.045, -0.09, 0.067 + b, 0.065 + b, 0, 1.4, 12), 1),
      sub(arcPlate(-0.33, -0.375, 0.054 + b * 0.9, 0.052 + b * 0.9, 0, 1.5, 12), 1),
      sub(arcPlate(-0.13, -0.19, sh0 + 0.016, sh0 + 0.012, Math.PI, 1.35, 14), 1),
      arcPlate(-0.2, -0.26, sh0 + 0.011, sh1 + 0.012, Math.PI, 1.3, 14),
    ]), M.armor);
    mesh(shin, mergeGeometries([
      arcPlate(-0.183, -0.192, sh0 + 0.0165, sh0 + 0.0165, Math.PI, 1.35, 16),
      arcPlate(-0.252, -0.261, sh1 + 0.0125, sh1 + 0.0125, Math.PI, 1.3, 16),
    ]), M.bevel);

    // Faceted kite greave with central ridge and bevels
    {
      const T = [0, -0.06, 0.069 + b], Rt = [0.058 + b, -0.16, 0.058 + b], B = [0, -0.355, 0.051 + b * 0.9], Lf = [-0.058 - b, -0.16, 0.058 + b], C = [0, -0.16, 0.08 + b * 1.3];
      const kg = new THREE.BufferGeometry();
      kg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...T, ...C, ...Rt, ...T, ...Lf, ...C, ...C, ...Lf, ...B, ...C, ...B, ...Rt]), 3));
      kg.computeVertexNormals();
      planarGUV(kg, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
      mesh(shin, kg, M.armor);
      mesh(shin, mergeGeometries([
        arcPlate(-0.083, -0.092, 0.0675 + b, 0.0675 + b, 0, 1.4, 12),
        arcPlate(-0.366, -0.375, 0.0535 + b * 0.9, 0.0535 + b * 0.9, 0, 1.5, 12),
      ]), M.bevel);
    }

    // Kite poleyn knee guard + side wings + spike
    {
      const lean = -side * 0.26;
      const T = [0, 0.085, 0.082 + b], Rt = [0.05, 0.004, 0.072 + b], B = [0, -0.05, 0.08 + b], Lf = [-0.05, 0.004, 0.072 + b], C = [0, 0.012, 0.094 + b];
      const kp = new THREE.BufferGeometry();
      kp.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...T, ...C, ...Rt, ...T, ...Lf, ...C, ...C, ...Lf, ...B, ...C, ...B, ...Rt]), 3));
      kp.computeVertexNormals();
      planarGUV(kp, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
      const wings = [];
      for (const s of [-1, 1]) wings.push(place(kiteGeometry(0.012, 0.03, 0.03), s * (0.05 + b), -0.006, 0.03 + b * 0.5, 0, s * 0.6, 0));
      mesh(shin, mergeGeometries([kp, ...wings]).rotateZ(lean), M.armor);
      mesh(shin, wedge(0.038, 0.013, [0, 0.075, 0.083 + b], [0, 1, 0.12], [0, 0, 1], 0.05).rotateZ(lean), M.spike);
    }

    // Armored knight sabaton foot, instep lames, heel & sole welt
    const F = BODY.foot;
    mesh(foot, mergeGeometries([
      ellHigh(F.r[0], F.r[1], F.r[2], 18, 12).translate(...F.c),
      sub(place(ellHigh(0.046, 0.024, 0.041, 14, 8), 0, F.c[1] + F.r[1] - 0.015, 0.064, -0.35), 1),
      place(ellHigh(0.042, 0.021, 0.037, 14, 8), 0, F.c[1] + F.r[1] - 0.03, 0.11, -0.25),
      sub(boxGeometry(0.064, 0.034, 0.054, 0, -0.053, -0.062), 1),
    ]), M.armor);
    mesh(foot, ellHigh(F.r[0] + 0.006, 0.007, F.r[2] + 0.007, 22, 6), M.welt, 0, -0.062, F.c[2]);
  }
}

// ---------------------------------------------------------------- waist: spring-driven coat / tasset skirt
function buildSkirt({ pelvis, M, DIM, mesh, joint }) {
  const coat = [];
  COAT_PANELS.forEach((P, i) => {
    const sa = Math.sin(P.az), ca = Math.cos(P.az);
    const R0 = 1 / Math.hypot(sa / DIM.coatR, ca / (DIM.coatR * 0.69)) + P.out * 0.5;
    const anchor = joint(pelvis, sa * R0, DIM.coatY, ca * R0);
    anchor.rotation.y = P.az;
    const s0 = joint(anchor);
    const sk = P.skew ?? 0, w0 = P.w[0];
    const nF = Math.max(1, Math.round(P.w[2] / 0.09)) + 0.5, fph = i * 2.1 + 0.7;
    const L0 = P.len[0], L1 = P.len[1];
    const wAt = (d) => (d < L0 ? lerp(P.w[0], P.w[1], d / L0) : lerp(P.w[1], P.w[2], Math.min(1, (d - L0) / L1)));
    const pleat = (d0) => (x, y, z, u, gy) => {
      const d = d0 - gy, w = wAt(d);
      const s = (u - sheetOffset(w, w0, sk)) / w + 0.5;
      const ph = Math.PI * 2 * nF * (s + 0.05 * Math.sin(d * 9 + i * 1.9)) + fph + Math.PI;
      return 0.5 + 0.68 * (Math.sin(ph) + 0.35 * Math.sin(ph * 2.3 + 1.7)) - 0.9 * Math.max(0, 1 - d / 0.16);
    };
    const g0 = foldLines(skirtSheet(P.len[0], P.w[0], P.w[1], R0, 0.25, 0, 11 + i, [0.003, 0.015, nF, fph], 0, 1, sk, w0), pleat(0));
    mesh(s0, g0, M.coat);
    mesh(s0, g0, M.lining);
    const s1 = joint(s0, 0, -P.len[0], 0);
    const R1 = R0 + 0.25 * P.len[0];
    const fold = [0.015, 0.032, nF, fph];
    const sl = P.slant ?? 0;
    const g1 = foldLines(skirtSheet(P.len[1], P.w[1], P.w[2], R1, 0.25, 0.022, 31 + i, fold, 0, 0.45, sk, w0, sl), pleat(L0));
    mesh(s1, g1, M.coat);
    mesh(s1, g1, M.lining);
    const g2 = foldLines(skirtSheet(P.len[1], P.w[1], P.w[2], R1, 0.25, 0.022, 31 + i, fold, 0.45, 1, sk, w0, sl), pleat(L0));
    mesh(s1, g2, M.hem);
    mesh(s1, g2, M.lining);
    if (P.edge) {
      mesh(s0, sheetEdge(P.len[0], P.w[0], P.w[1], R0, P.edge, 1, 0.25, sk, w0), M.piping);
      mesh(s1, sheetEdge(P.len[1], P.w[1], P.w[2], R1, P.edge, 0.5, 0.25, sk, w0), M.piping);
    }
    const strips = [];
    const n = P.strips.length;
    const R2 = R1 + 0.25 * P.len[1];
    const wr = P.w[2] / Math.max(1, n);
    for (let k = 0; k < n; k++) {
      const sk01 = (k + 0.5) / n;
      const u = (sk01 - 0.5) * P.w[2] + sheetOffset(P.w[2], w0, sk);
      const a = u / R2;
      const sj = joint(s1, Math.sin(a) * R2, -P.len[1] - sl * (sk < 0 ? 1 - sk01 : sk01), (Math.cos(a) - 1) * R2);
      sj.rotation.y = a;
      const sw = Math.max(0.05, wr * 1.25);
      mesh(sj, foldLines(tatterStrip(P.strips[k], sw, { fork: !!P.fork[k], curl: 0.25, seed: 1000 + i * 31 + k * 7 }), ribbonCrease(sw, i * 3.1 + k * 1.7)), M.hem);
      strips.push({ joint: sj, len: P.strips[k], rest: a, phase: (i * 1.7 + k * 2.3) % (Math.PI * 2) });
    }
    coat.push({ anchor, segs: [s0, s1], def: P, strips, len: [P.len[0], P.len[1] + sl + (n ? Math.max(...P.strips) * 0.8 : 0)], r0: R0 });
  });
  return { coat };
}

// ---------------------------------------------------------------- back: spring-driven knight cape
function buildCape({ chest, M, mesh, joint }) {
  const streamers = [];
  CAPE_SHEETS.forEach((d, i) => {
    const base = joint(chest, ...d.at);
    base.rotation.y = d.ry;
    const s0 = joint(base);
    const g0 = partGeometry(`cape.${i}.a`);
    mesh(s0, g0, M.coat);
    mesh(s0, g0, M.lining);
    const s1 = joint(s0, 0, -d.len[0], 0);
    const g1 = partGeometry(`cape.${i}.b`);
    mesh(s1, g1, M.coat);
    mesh(s1, g1, M.lining);
    mesh(s1, partGeometry(`cape.${i}.c`), M.hem);
    streamers.push({ segs: [s0, s1], len: d.len, out: d.out });
  });
  return { streamers };
}

// ---------------------------------------------------------------- weapon: knight's longsword
export const SWORD_DIMS = {
  gripBack: HERO_DIM.gripBack, guard: HERO_DIM.guard, gem: HERO_DIM.gem, forte: HERO_DIM.forte,
  steelTip: HERO_DIM.steelTip, drawnTip: HERO_DIM.drawnTip, bladeBase: HERO_DIM.bladeBase, bladeTip: HERO_DIM.bladeTip,
};

function buildSword({ sword, M, mesh, joint }) {
  const D = SWORD_DIMS;
  mesh(sword, partGeometry('blade.forte'), M.armor);
  mesh(sword, partGeometry('blade.core'), M.blade);
  mesh(sword, partGeometry('blade.edge'), M.bladeTip);
  mesh(sword, limbGeometry({ length: 0.16, r0: 0.017, r1: 0.018, radial: 14, rings: 8 }), M.leather, 0, 0, -D.gripBack);
  {
    const H = swordHilt(D, { rim: true, ring: true });
    mesh(sword, mergeGeometries(H.armor), M.armor);
    mesh(sword, mergeGeometries(H.trim), M.trim);
  }
  mesh(sword, starGeometry(0.024, 0.035, 0.009, 0.032, 0.006), M.gem, 0, 0, D.gem);
  const gem = joint(sword, 0, 0, D.gem);
  return { gem };
}

export function swordHilt(D, { swept = true, gem = D.gem, rim = false, ring: pommelRing = false } = {}) {
  const armor = [
    ellHigh(0.036, 0.022, 0.024, 18, 12).translate(0, 0, D.guard + 0.004),
    kiteGeometry(0.022, 0.014, 0.05, { zNeg: 1.5 }).translate(0, 0, -0.135),
    spike(0.042, 0.013, [0, 0, D.guard - 0.008], [0, 0, -1], [1, 0, 0], 0, 6, 0.6),
  ];
  for (const s of [-1, 1]) {
    if (swept) {
      armor.push(spike(0.125, 0.019, [s * 0.026, 0, D.guard], [s, 0, 0.32], [0, 0, 1], 0.55, 8, 0.6));
      armor.push(spike(0.034, 0.008, [s * 0.11, 0, D.guard + 0.048], [-s * 0.4, 0, 0.9], [0, 0, 1], 0.1, 6));
    }
    armor.push(spike(0.042, 0.011, [s * 0.04, 0, D.guard - 0.006], [s * 0.7, 0, -0.7], [0, 0, -1], 0.2, 6, 0.6));
  }
  const trim = [
    ring(0.021, 0.021, 0.009, 16).rotateX(Math.PI / 2).translate(0, 0, D.guard - 0.014),
    ring(0.021, 0.021, 0.009, 16).rotateX(Math.PI / 2).translate(0, 0, -D.gripBack),
    ring(0.02, 0.02, 0.008, 16).rotateX(Math.PI / 2).translate(0, 0, -0.095),
    starGeometry(0.039, 0.055, 0.014, 0.028).translate(0, 0, gem),
  ];
  if (rim) trim.push(kiteGeometry(0.025, 0.009, 0.053, { zNeg: 1.5 }).translate(0, 0, -0.135));
  if (pommelRing) trim.push(ring(0.013, 0.013, 0.005, 16).rotateY(Math.PI / 2).translate(0, 0, -0.2));
  return { armor, trim };
}

export const WANDERER_ITEMS = [
  { id: 'wanderer.helm', slot: 'head', name: 'Knight Bascinet Helm', hidesHair: true, build: buildHelm },
  { id: 'wanderer.coat', slot: 'chest', name: 'Knight Cuirass Greatcoat', build: buildCoat },
  { id: 'wanderer.pauldron', slot: 'shoulders', name: 'Layered Knight Pauldrons', build: buildPauldron },
  { id: 'wanderer.arms', slot: 'arms', name: 'Knight Vambraces & Gauntlets', build: buildArms },
  { id: 'wanderer.legs', slot: 'legs', name: 'Armoured Greaves & Sabatons', build: buildLegs },
  { id: 'wanderer.skirt', slot: 'waist', name: 'Tassets & Coat Tails', build: buildSkirt },
  { id: 'wanderer.cape', slot: 'back', name: 'Knight Mantle Cape', build: buildCape },
  { id: 'wanderer.sword', slot: 'weapon', name: 'Moonlit Longsword', dims: SWORD_DIMS, build: buildSword },
];
=======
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
>>>>>>> 01fa04d (files renamed)
