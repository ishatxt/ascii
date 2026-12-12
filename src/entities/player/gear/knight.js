import { ellipsoidGeometry } from '../../../render/glyphGeometry.js';
import {
  shellGeometry, bandGeometry, boxGeometry, kiteGeometry, mergeGeometries, sub, foldLines, lerp,
  limb, gripFist, arcPlate, strapGeometry, place, ring, orient, wedge,
} from '../heroGeo.js';
import { hangSheet, panelSkirt } from './sheet.js';
import { buildFreeHand } from './hands.js';
import { buildHoodHair } from './hermit.js';

// OUTFIT OPTION "Knight" (Sovereign Lunar Warden — Max-Density ASCII Edition):
// - Winged lunar war-circlet with layered lamellar brow plates, armored cheek-guards, swept
//   silver temple wings, glowing astral brow crescent, and flowing moon-silver knot ribbon
// - 6-row high-density curved lamellar cuirass & fauld with deep tanh scale shading, silver
//   lacing, sternum crescent shield, spine chevrons, high 3-tier gorget & studded war-belts
// - 4-row × 8-plate winged lamellar left pauldron with glowing crescent boss & swept wing blades,
//   plus a sleek lower rerebrace on the right arm clear of the capelet
// - Articulated steel sword gauntlet, winged elbow couters, fluted right vambrace & 7-splint
//   left vambrace with beveled rims and studded arming straps
// - Armored thigh cuisses, winged kite poleyn knee guards, 5-splint fluted greaves & 3-lame
//   articulated steel sabatons
// - Deeply pleated six-panel split tasset skirt & folded indigo/astral-cyan lunar capelet

// High-density geometry helper for smooth ASCII normal gradients
const ell = (rx, ry, rz, w = 18, h = 12) => ellipsoidGeometry(rx, ry, rz, { widthSegs: w, heightSegs: h });

/** High-resolution crescent emblem (glowing cyan disc eclipsed by a dark shadow disc) + silver halo. */
function crescent(r, back = false) {
  const dir = back ? -1 : 1;
  return {
    glow: ring(r, r, 0.0022, 24).rotateX(Math.PI / 2),
    dark: ring(0.8 * r, 0.8 * r, 0.0028, 24).rotateX(Math.PI / 2).translate(dir * 0.44 * r, 0.28 * r, dir * 0.002),
  };
}
const putCrescent = (mesh, parent, M, r, x, y, z, back = false) => {
  const c = crescent(r, back);
  mesh(parent, c.glow, M.facing, x, y, z);
  mesh(parent, c.dark, M.shirt, x, y, z);
};

// ---------------------------------------------------------------- head: winged lunar war-circlet & ribbon
/** Fuller swept gold locks framing the temples beneath the armored circlet (head space). */
const KNIGHT_LOCKS = {
  fringe: [
    [-0.034, 0.19, 0.098, -0.32, -1, 0.48, 0.052, 0.012, 0.26],
    [0.036, 0.19, 0.096, 0.36, -1, 0.44, 0.048, 0.012, 0.26],
    [0.0, 0.194, 0.102, 0.08, -1, 0.55, 0.038, 0.01, 0.22],
  ],
  sides: [
    [0.084, 0.192, 0.042, 0.3, -0.5, -0.82, 0.125, 0.016, 0.22],
    [0.09, 0.162, 0.002, 0.32, -0.7, -0.62, 0.105, 0.015, 0.22],
    [0.078, 0.175, -0.045, 0.22, -0.85, -0.5, 0.115, 0.016, 0.24],
  ],
};

/** Forked moon-silver ribbon streaming from the rear armored knot (hangSheet; head space). */
export const KNIGHT_RIBBON = {
  at: [0, 0.198, -0.132], ry: Math.PI, ribbon: true, fork: true,
  w: [0.13, 0.13, 0.11], len: [0.25, 0.28], out: 0.44, lag: 1.0, max: 2.4, inMax: [-0.1, 0.15], floor: true, seed: 7,
};

function buildBand(ctx) {
  const { head, M, mesh } = ctx;
  buildHoodHair(head, M, mesh, KNIGHT_LOCKS);

  // Sculpted armored war-circlet: dark quilted base band + lamellar steel brow crown + platinum bevel rims
  mesh(head, sub(shellGeometry([
    { y: 0.172, rx: 0.113, rz: 0.12, cz: -0.008 },
    { y: 0.202, rx: 0.105, rz: 0.112, cz: -0.008 },
    { y: 0.232, rx: 0.094, rz: 0.1, cz: -0.008 },
  ], { sub: 3, cols: 44 }), 1), M.shirt);

  // Fluted steel circlet plate overlay with crisp vertical scale relief
  const crownGeo = foldLines(
    shellGeometry([
      { y: 0.178, rx: 0.116, rz: 0.123, cz: -0.008 },
      { y: 0.224, rx: 0.099, rz: 0.105, cz: -0.008 },
    ], { sub: 3, cols: 48 }),
    (x, y, z, u) => 0.5 + 0.42 * Math.tanh(3.5 * Math.sin(u * 88)),
  );
  mesh(head, crownGeo, M.spike);

  // Upper & lower gleaming platinum circlet rims + glowing cyan brow inlay
  mesh(head, mergeGeometries([
    sub(bandGeometry(0.117, 0.124, 0.007, 44).translate(0, 0.178, -0.008), 1),
    sub(bandGeometry(0.1, 0.106, 0.007, 44).translate(0, 0.224, -0.008), 0),
  ]), M.bevel);
  mesh(head, bandGeometry(0.109, 0.116, 0.005, 40).translate(0, 0.201, -0.008), M.facing);

  // Armored knight cheek-guards & swept Lunar Wing Crests at both temples (frames the face cleanly)
  const cheekSteel = [], cheekTrim = [], wingGlow = [];
  for (const s of [-1, 1]) {
    // Contoured steel cheek-plate & beveled jaw flange
    cheekSteel.push(sub(boxGeometry(0.014, 0.078, 0.056, s * 0.105, 0.132, 0.034, 0.06, s * 0.26, -s * 0.12), s > 0 ? 1 : 0));
    cheekTrim.push(boxGeometry(0.017, 0.01, 0.06, s * 0.105, 0.094, 0.036, 0.06, s * 0.26, -s * 0.12));
    // Twin swept silver temple wing blades (upper majestic wing + lower feathered wing)
    cheekTrim.push(wedge(0.135, 0.025, [s * 0.106, 0.204, 0.016], [s * 0.3, 0.54, -0.8], [0, 1, 0], 0.2));
    cheekSteel.push(wedge(0.105, 0.02, [s * 0.109, 0.186, -0.002], [s * 0.24, 0.26, -0.92], [0, 1, 0], 0.16));
    wingGlow.push(wedge(0.092, 0.01, [s * 0.111, 0.202, 0.012], [s * 0.28, 0.52, -0.82], [0, 1, 0], 0.18));
  }
  mesh(head, mergeGeometries(cheekSteel), M.spike);
  mesh(head, mergeGeometries(cheekTrim), M.bevel);
  mesh(head, mergeGeometries(wingGlow), M.facing);

  // Rear ribbon knot with armored silver clasp ring
  mesh(head, sub(ell(0.034, 0.028, 0.022, 16, 10), 0), M.shirt, 0, 0.2, -0.125);
  mesh(head, place(ring(0.024, 0.024, 0.006, 20), 0, 0.2, -0.13, Math.PI / 2, 0, 0), M.bevel);

  // Ornate brow diadem peak, silver medallion & glowing lunar crescent
  mesh(head, mergeGeometries([
    place(ring(0.026, 0.026, 0.005, 24), 0, 0.201, 0.112, Math.PI / 2, 0, 0),
    kiteGeometry(0.022, 0.044, 0.01, { yPos: 0.35 }).translate(0, 0.214, 0.11),
  ]), M.trim);
  putCrescent(mesh, head, M, 0.0165, 0, 0.201, 0.117);

  return { streamers: [hangSheet(ctx, head, KNIGHT_RIBBON, { face: M.hem, back: null, hem: M.hem })] };
}

// ---------------------------------------------------------------- chest: 6-row lamellar cuirass, gorget & harness
/** Six densely overlapping lamellar rows (fauld + waist + mid + chest + upper breast). */
export const KNIGHT_LAMELLAR = [
  { lo: 1.152, hi: 1.204, off: 0.023, flare: 0.008 },
  { lo: 1.2, hi: 1.258, off: 0.021, flare: 0.007 },
  { lo: 1.252, hi: 1.314, off: 0.0195, flare: 0.0065 },
  { lo: 1.342, hi: 1.396, off: 0.018, flare: 0.006 },
  { lo: 1.39, hi: 1.442, off: 0.0165, flare: 0.0055 },
  { lo: 1.436, hi: 1.48, off: 0.015, flare: 0.005 },
];

/** Front and back arcs keeping the sides open for the arms (free arm guard clearance preserved). */
export const KNIGHT_ARCS = [[-0.8, 0.55], [Math.PI - 0.85, Math.PI + 0.85]];

function buildCuirass({ spine, chest, M, BODY, REST, mesh }) {
  const ySp = (h) => h - REST.spine, yCh = (h) => h - REST.chest;
  const SHELL = BODY.shell, top = SHELL[SHELL.length - 1];
  const at = (h) => {
    let k = 0;
    while (k < SHELL.length - 2 && SHELL[k + 1].y < h) k++;
    const A = SHELL[k], B = SHELL[k + 1], u = Math.min(1, Math.max(0, (h - A.y) / (B.y - A.y)));
    return [lerp(A.rx, B.rx, u), lerp(A.rz, B.rz, u), lerp(A.cz ?? 0, B.cz ?? 0, u)];
  };

  // High-density quilted indigo gambeson under-robe with vertical fold relief
  const rings = [...SHELL, { y: top.y + 0.022, rx: 0.06, rz: 0.058 }].map((r) => ({ ...r, gap: 0, y: ySp(r.y) }));
  const underRobe = foldLines(
    shellGeometry(rings, { sub: 5, cols: 44 }),
    (x, y) => 0.16 * Math.sin(x * 42) + 0.1 * Math.cos(y * 28),
  );
  mesh(spine, underRobe, M.shirt);

  // Ultra-dense curved lamellar rows: sharper tanh lamella edges + alternating sub shading + bevel hems
  const plates = (lo, hi, off, flare, A, subDiv = 3, density = 168) => {
    const a = at(lo), b = at(hi);
    return shellGeometry([
      { y: ySp(lo), rx: a[0] + off + flare, rz: a[1] + off + flare, cz: a[2] },
      { y: ySp(hi), rx: b[0] + off, rz: b[1] + off, cz: b[2] },
    ], { sub: subDiv, cols: Math.max(8, Math.round((density * (A[1] - A[0])) / (Math.PI * 2))), arc: A });
  };

  const bevelBands = [];
  KNIGHT_LAMELLAR.forEach((R, k) => {
    for (const A of KNIGHT_ARCS) {
      mesh(
        spine,
        foldLines(
          sub(plates(R.lo, R.hi, R.off, R.flare, A), k & 1),
          (x, y, z, u) => 0.5 + 0.46 * Math.tanh(4.2 * Math.sin(u * 108 + k * 1.45)),
        ),
        M.spike,
      );
      // Crisp lower platinum bevel lip on the fauld, waist, and upper chest tiers
      if (k === 0 || k === 2 || k === 5) {
        bevelBands.push(plates(R.lo, R.lo + 0.008, R.off + R.flare + 0.0025, 0, A, 1, 140));
      }
    }
  });

  // Double silver lacing ribbons & central glowing astral seam between lower and upper torso tiers
  for (const A of KNIGHT_ARCS) {
    const trimArc = [A[0] * 0.94 + A[1] * 0.06, A[1] * 0.94 + A[0] * 0.06];
    bevelBands.push(plates(1.313, 1.326, 0.025, 0, trimArc, 1, 128));
    bevelBands.push(plates(1.331, 1.344, 0.025, 0, trimArc, 1, 128));
    mesh(spine, plates(1.325, 1.332, 0.024, 0, trimArc, 1, 112), M.facing);
  }
  mesh(spine, mergeGeometries(bevelBands), M.bevel);

  // Sculpted sternum shield plaque with glowing astral crescent + armored back spine chevrons
  const chestPos = at(1.385);
  const frontZ = chestPos[1] + chestPos[2] + 0.024;
  mesh(spine, mergeGeometries([
    kiteGeometry(0.056, 0.072, 0.015, { yPos: 0.42 }).translate(0, ySp(1.385), frontZ),
    place(ring(0.03, 0.03, 0.006, 24), 0, ySp(1.385), frontZ + 0.008, Math.PI / 2, 0, 0),
  ]), M.bevel);
  putCrescent(mesh, spine, M, 0.019, 0, ySp(1.385), frontZ + 0.013);

  const spinePlates = [];
  for (const h of [1.24, 1.3, 1.36, 1.42]) {
    const B = at(h);
    spinePlates.push(
      sub(kiteGeometry(0.032, 0.04, 0.014, { yPos: 0.45 }).translate(0, ySp(h), -B[1] + B[2] - 0.024), h > 1.33 ? 1 : 0),
    );
  }
  mesh(spine, mergeGeometries(spinePlates), M.bevel);
  const backC = at(1.375);
  putCrescent(mesh, spine, M, 0.02, 0, ySp(1.375), -backC[1] + backC[2] - 0.034, true);

  // Heavy studded knight war-belt + platinum trim rims + ornate crescent buckle + tilted sword belt
  const W = at(1.19);
  const bx = W[0] + 0.027, bz = W[1] + 0.027;
  mesh(spine, bandGeometry(bx, bz, 0.054, 48), M.leather, 0, ySp(1.19), W[2]);
  mesh(spine, bandGeometry(bx + 0.003, bz + 0.003, 0.03, 44).translate(0, ySp(1.155), W[2]), M.leather).rotation.z = 0.11;

  const beltTrim = [
    sub(bandGeometry(bx + 0.002, bz + 0.002, 0.008, 48).translate(0, ySp(1.215), W[2]), 1),
    sub(bandGeometry(bx + 0.002, bz + 0.002, 0.008, 48).translate(0, ySp(1.165), W[2]), 0),
    place(ring(0.032, 0.032, 0.008, 24), 0, ySp(1.19), bz + W[2] + 0.006, Math.PI / 2, 0, 0),
    boxGeometry(0.068, 0.052, 0.014, 0, ySp(1.19), bz + W[2] + 0.002),
  ];
  // Studded silver rivets encircling the war-belt
  for (let i = 1; i <= 11; i++) {
    const a = (i / 12) * Math.PI * 2;
    beltTrim.push(ell(0.008, 0.008, 0.007, 10, 6).translate(Math.sin(a) * (bx + 0.003), ySp(1.19), Math.cos(a) * (bz + 0.003) + W[2]));
  }
  mesh(spine, mergeGeometries(beltTrim), M.trim);
  putCrescent(mesh, spine, M, 0.019, 0, ySp(1.19), bz + W[2] + 0.012);

  // Heavy leather shoulder harness straps + armored brass/silver strap buckles
  mesh(chest, mergeGeometries([-1, 1].flatMap((s) => [
    strapGeometry([s * 0.086, yCh(1.456), 0.125], [s * 0.114, yCh(1.518), 0], 0.038, 0.01, [1, 0, 0]),
    strapGeometry([s * 0.114, yCh(1.518), 0], [s * 0.086, yCh(1.456), -0.116], 0.038, 0.01, [1, 0, 0]),
  ])), M.leather);
  mesh(chest, mergeGeometries([-1, 1].map((s) =>
    boxGeometry(0.042, 0.022, 0.016, s * 0.095, yCh(1.474), 0.105, -0.42, s * 0.2, 0),
  )), M.bevel);

  // Sculpted 3-tier armored knight gorget with glowing astral rim
  mesh(chest, mergeGeometries([
    sub(bandGeometry(0.103, 0.095, 0.054, 40).translate(0, yCh(1.504), 0.006), 0),
    sub(bandGeometry(0.118, 0.108, 0.034, 40).translate(0, yCh(1.472), 0.008), 1),
  ]), M.coat);
  mesh(chest, mergeGeometries([
    sub(bandGeometry(0.124, 0.114, 0.024, 40).translate(0, yCh(1.464), 0.009), 1),
    sub(bandGeometry(0.108, 0.1, 0.01, 40).translate(0, yCh(1.524), 0.006), 0),
  ]), M.spike);
  mesh(chest, mergeGeometries([
    bandGeometry(0.126, 0.116, 0.007, 40).translate(0, yCh(1.454), 0.009),
    bandGeometry(0.104, 0.096, 0.008, 40).translate(0, yCh(1.531), 0.006),
  ]), M.facing);
}

// ---------------------------------------------------------------- shoulders: 4-row winged left pauldron + right rerebrace
/** Four overlapping rows of eight curved lamellae round the LEFT upper arm (`arms.L.upper`),
 *  crowned by a steel cop, glowing crescent boss, and swept silver wing blades. */
export const PAULDRON_L = {
  ac: Math.PI / 2,
  n: 8,
  rows: [
    { y0: 0.038, y1: -0.042, r0: 0.088, r1: 0.106, half: 1.44 },
    { y0: -0.028, y1: -0.102, r0: 0.097, r1: 0.104, half: 1.38 },
    { y0: -0.088, y1: -0.156, r0: 0.093, r1: 0.097, half: 1.3 },
    { y0: -0.142, y1: -0.204, r0: 0.087, r1: 0.09, half: 1.2 },
  ],
};

function buildPauldron({ arms, M, BODY, mesh }) {
  const up = arms.L.upper, P = PAULDRON_L, lam = [], bev = [];
  for (const R of P.rows) {
    for (let j = 0; j < P.n; j++) {
      const o = 0.002 * (j & 1);
      lam.push(sub(
        arcPlate(R.y0, R.y1, R.r0 + o, R.r1 + o, P.ac + (j - (P.n - 1) / 2) * ((2 * R.half) / P.n), (1.16 * R.half) / P.n, 6),
        j & 1,
      ));
    }
    bev.push(arcPlate(R.y1 + 0.01, R.y1, R.r1 + 0.004, R.r1 + 0.004, P.ac, R.half, 22));
  }
  // Sculpted upper pauldron cap + swept wing fins projecting from the shoulder peak
  lam.push(sub(ell(0.088, 0.068, 0.094, 20, 14).translate(0.026, 0.015, 0), 1));
  bev.push(
    wedge(0.115, 0.024, [0.092, 0.028, -0.02], [0.55, 0.52, -0.66], [0, 1, 0], 0.18),
    wedge(0.086, 0.018, [0.102, -0.032, -0.036], [0.52, -0.22, -0.82], [0, 1, 0], 0.15),
    place(ring(0.026, 0.026, 0.006, 20), 0.106, -0.005, 0.008, 0, Math.PI / 2, 0),
  );
  mesh(up, mergeGeometries(lam), M.spike);
  mesh(up, mergeGeometries(bev), M.bevel);

  // Glowing astral shoulder rune boss + cord knot + arming leather strap
  const T = P.rows[0];
  mesh(up, mergeGeometries([
    ell(0.016, 0.018, 0.01, 14, 10).translate(0.11, -0.005, 0.008),
    wedge(0.072, 0.01, [0.096, 0.024, -0.022], [0.55, 0.5, -0.68], [0, 1, 0], 0.16),
    ell(0.009, 0.007, 0.007, 10, 6).translate(T.r0 + 0.006, T.y0 - 0.01, 0),
  ]), M.facing);
  mesh(up, bandGeometry(0.076, 0.076, 0.016, 24), M.leather, 0, -0.212, 0);

  // Sleek right-arm lower rerebrace plates cleanly below the rigid capelet line (zero clipping)
  if (arms?.R?.upper) {
    const upR = arms.R.upper, ua0 = BODY?.upperArm?.[0] ?? 0.064;
    mesh(upR, mergeGeometries([
      sub(arcPlate(-0.118, -0.178, ua0 + 0.018, ua0 + 0.015, -Math.PI / 2, 1.55, 14), 0),
      sub(arcPlate(-0.168, -0.222, ua0 + 0.016, ua0 + 0.013, -Math.PI / 2, 1.45, 14), 1),
    ]), M.spike);
    mesh(upR, mergeGeometries([
      arcPlate(-0.17, -0.179, ua0 + 0.017, ua0 + 0.017, -Math.PI / 2, 1.55, 16),
      arcPlate(-0.214, -0.223, ua0 + 0.0145, ua0 + 0.0145, -Math.PI / 2, 1.45, 16),
    ]), M.bevel);
  }
}

// ---------------------------------------------------------------- arms: steel sword gauntlet, winged couters & splinted vambraces
function buildArms(ctx) {
  const { arms, sword, M, DIM, BODY, mesh } = ctx;
  const [ua0, ua1] = BODY.upperArm, [fa0, fa1] = BODY.foreArm, HK = BODY.hand;

  // Articulated steel knight gauntlet gripping the sword hilt
  {
    const F = gripFist(HK * 1.08);
    mesh(sword, mergeGeometries([F.fingers, F.thumb]), M.spike);
    mesh(sword, F.ridge, M.bevel);
  }

  for (const side of [-1, 1]) {
    const up = arms[side < 0 ? 'R' : 'L'].upper;
    mesh(up, mergeGeometries([
      sub(limb({ length: DIM.upperArm, r0: ua0 + 0.002, r1: ua1 + 0.004, bulge: 0.009, radial: 18, rings: 8 }), 1),
      sub(ell(BODY.deltoid[0], BODY.deltoid[1], BODY.deltoid[2], 18, 12).translate(side * 0.008, -0.02, 0), 1),
      sub(ell(ua1 + 0.008, ua1 + 0.006, ua1 + 0.01, 16, 10).translate(0, -DIM.upperArm, -0.004), 1),
    ]), M.coat);

    // Winged armored elbow couter on both arms
    mesh(up, mergeGeometries([
      sub(ell(ua1 + 0.015, ua1 + 0.014, ua1 + 0.018, 16, 10).translate(side * 0.006, -DIM.upperArm + 0.004, -0.008), 0),
      sub(arcPlate(-DIM.upperArm + 0.032, -DIM.upperArm - 0.026, ua1 + 0.018, ua1 + 0.016, side * (Math.PI / 2), 1.35, 12), 1),
    ]), M.spike);
    mesh(up, mergeGeometries([
      wedge(0.058, 0.018, [side * (ua1 + 0.012), -DIM.upperArm, -0.014], [side * 0.45, 0.55, -0.7], [0, 0, -1], 0.14),
      arcPlate(-DIM.upperArm - 0.018, -DIM.upperArm - 0.027, ua1 + 0.0175, ua1 + 0.0175, side * (Math.PI / 2), 1.35, 14),
    ]), M.bevel);
  }

  const rF = (y) => lerp(fa0, fa1, -y / DIM.foreArm);

  // Right (sword) arm: fluted 3-lame plate vambrace, beveled cuff, twin straps & armored gauntlet metacarpal plate
  {
    const fore = arms.R.fore;
    mesh(fore, sub(limb({ length: 0.085, r0: ua1 + 0.004, r1: fa0 + 0.006, radial: 16, rings: 5 }), 1), M.coat);
    mesh(fore, limb({ length: 0.18, r0: fa0 + 0.002, r1: fa1 + 0.002, radial: 16, rings: 6 }).translate(0, -0.065, 0), M.shirt);

    mesh(fore, mergeGeometries([
      sub(limb({ length: 0.075, r0: fa0 + 0.013, r1: lerp(fa0, fa1, 0.35) + 0.011, radial: 18, rings: 5, capSegs: 1 }).translate(0, -0.048, 0), 0),
      sub(limb({ length: 0.075, r0: lerp(fa0, fa1, 0.32) + 0.012, r1: lerp(fa0, fa1, 0.68) + 0.01, radial: 18, rings: 5, capSegs: 1 }).translate(0, -0.112, 0), 1),
      sub(limb({ length: 0.072, r0: lerp(fa0, fa1, 0.64) + 0.011, r1: fa1 + 0.009, radial: 18, rings: 5, capSegs: 1 }).translate(0, -0.174, 0), 0),
      // Armored gauntlet back-of-hand & wrist cuff plate
      sub(ell(0.042 * HK, 0.046 * HK, 0.048 * HK, 16, 10).translate(0, -DIM.foreArm + 0.022, 0.006), 1),
    ]), M.spike);

    mesh(fore, mergeGeometries([
      bandGeometry(lerp(fa0, fa1, 0.34) + 0.014, lerp(fa0, fa1, 0.34) + 0.014, 0.009, 24).translate(0, -0.118, 0),
      bandGeometry(lerp(fa0, fa1, 0.66) + 0.013, lerp(fa0, fa1, 0.66) + 0.013, 0.009, 24).translate(0, -0.182, 0),
      bandGeometry(fa1 + 0.013, fa1 + 0.013, 0.015, 24).translate(0, -0.242, 0),
      wedge(0.046, 0.013, [-(fa1 + 0.012), -0.205, 0], [-1, 0.3, 0], [0, 1, 0], 0.1),
    ]), M.bevel);

    mesh(fore, mergeGeometries([-0.092, -0.165].map((y, i) =>
      sub(bandGeometry(rF(y) + 0.015, rF(y) + 0.015, 0.014, 24).translate(0, y, 0), i),
    )), M.leather);
    mesh(fore, ell(0.01, 0.008, 0.008, 10, 6), M.facing, -(fa0 + 0.018), -0.092, 0);
  }

  // Left (free) arm: dense 7-splint armored vambrace, double platinum rims, studded straps & wrist sigil
  {
    const fore = arms.L.fore;
    mesh(fore, sub(limb({ length: 0.072, r0: ua1 + 0.004, r1: fa0 + 0.007, radial: 16, rings: 5 }), 1), M.coat);
    mesh(fore, mergeGeometries([
      limb({ length: 0.195, r0: fa0, r1: fa1 - 0.001, radial: 16, rings: 6 }).translate(0, -0.06, 0),
      sub(limb({ length: 0.048, r0: fa1 - 0.001, r1: fa1 - 0.003, radial: 16, rings: 4 }).translate(0, -0.205, 0), 1),
    ]), M.shirt);

    const spl = [];
    for (let i = 0; i < 7; i++) {
      spl.push(sub(arcPlate(-0.058, -0.212, fa0 + 0.015, fa1 + 0.013, Math.PI / 2 + (i - 3) * 0.31, 0.18, 6), i & 1));
    }
    mesh(fore, mergeGeometries(spl), M.spike);
    mesh(fore, mergeGeometries([
      arcPlate(-0.058, -0.068, fa0 + 0.017, fa0 + 0.017, Math.PI / 2, 1.15, 20),
      arcPlate(-0.203, -0.213, fa1 + 0.015, fa1 + 0.015, Math.PI / 2, 1.15, 20),
      bandGeometry(fa1 + 0.011, fa1 + 0.011, 0.014, 24).translate(0, -0.238, 0),
      wedge(0.048, 0.013, [fa1 + 0.014, -0.202, 0], [1, 0.3, 0], [0, 1, 0], 0.1),
    ]), M.bevel);

    mesh(fore, mergeGeometries([
      bandGeometry(lerp(fa0, fa1, 0.34) + 0.018, lerp(fa0, fa1, 0.34) + 0.018, 0.015, 24).translate(0, -0.095, 0),
      sub(bandGeometry(lerp(fa0, fa1, 0.7) + 0.016, lerp(fa0, fa1, 0.7) + 0.016, 0.015, 24).translate(0, -0.185, 0), 1),
    ]), M.leather);
    mesh(fore, mergeGeometries([
      ell(0.01, 0.008, 0.008, 12, 8).translate(fa0 + 0.023, -0.095, 0),
      ell(0.009, 0.007, 0.007, 12, 8).translate(fa1 + 0.02, -0.185, 0),
    ]), M.facing);
  }
  return buildFreeHand(ctx);
}

// ---------------------------------------------------------------- legs: cuisses, winged poleyns, 5-splint greaves & sabatons
function buildLegs({ pelvis, legs, M, DIM, BODY, mesh }) {
  {
    const [hx, hy, hz] = BODY.hips.r;
    mesh(pelvis, orient.up(ell(hx, hz, hy, 24, 14)), M.pants, ...BODY.hips.c);
  }

  const [th0, th1, thB] = BODY.thigh, [sh0, sh1, shB] = BODY.shin, F = BODY.foot;
  const rT = (y) => lerp(th0, th1, -y / DIM.thigh) + thB * Math.sin(Math.PI * (-y / DIM.thigh));
  const rS = (y) => lerp(sh0, sh1, -y / DIM.shin);

  for (const side of [-1, 1]) {
    const { thigh, shin, foot } = legs[side < 0 ? 'R' : 'L'];

    // Quilted under-thigh + 3-row lamellar armored thigh cuisses & garter straps
    mesh(thigh, limb({ length: DIM.thigh, r0: th0 + 0.004, r1: th1 + 0.006, bulge: thB + 0.004, radial: 18, rings: 8 }), M.pants);
    const cuisse = [], cuisseBev = [];
    const cRows = [
      [-0.08, -0.165, 0.016, 0.014],
      [-0.152, -0.238, 0.016, 0.014],
      [-0.225, -DIM.thigh + 0.045, 0.015, 0.013],
    ];
    cRows.forEach(([y0, y1, o0, o1], idx) => {
      cuisse.push(sub(arcPlate(y0, y1, rT(y0) + o0, rT(y1) + o1, side * 0.42, 1.15, 14), idx & 1));
      cuisseBev.push(arcPlate(y1 + 0.009, y1, rT(y1) + o1 + 0.002, rT(y1) + o1 + 0.002, side * 0.42, 1.15, 16));
    });
    mesh(thigh, mergeGeometries(cuisse), M.spike);
    mesh(thigh, mergeGeometries(cuisseBev), M.bevel);
    mesh(thigh, mergeGeometries([-0.145, -DIM.thigh + 0.075].map((y, i) =>
      sub(bandGeometry(rT(y) + 0.017, rT(y) + 0.017, 0.014, 24).translate(0, y, 0), i),
    )), M.leather);

    // High-density boot shaft + sculpted winged kite poleyn knee guard
    mesh(shin, sub(limb({ length: DIM.shin - 0.02, r0: sh0 + 0.011, r1: sh1 + 0.009, bulge: shB, radial: 18, rings: 10 }), 1), M.shirt, 0, -0.02, 0);

    const lean = -side * 0.22;
    const poleyn = mergeGeometries([
      sub(limb({ length: 0.056, r0: sh0 + 0.024, r1: sh0 + 0.02, radial: 18, rings: 4 }).translate(0, -0.005, 0), 0),
      place(kiteGeometry(0.054, 0.076, 0.022, { yPos: 0.42 }), 0, 0.008, sh0 + 0.026, 0, 0, lean),
      place(kiteGeometry(0.016, 0.036, 0.036), side * (sh0 + 0.026), -0.004, 0.014, 0, side * 0.55, lean),
      place(kiteGeometry(0.014, 0.032, 0.032), -side * (sh0 + 0.024), -0.004, 0.014, 0, -side * 0.55, lean),
    ]);
    mesh(shin, poleyn, M.spike);
    mesh(shin, mergeGeometries([
      wedge(0.044, 0.014, [0, 0.058, sh0 + 0.026], [0, 1, 0.14], [0, 0, 1], 0.06).rotateZ(lean),
      arcPlate(-0.048, -0.058, sh0 + 0.023, sh0 + 0.023, 0, 1.3, 18),
    ]), M.bevel);
    mesh(shin, ell(0.01, 0.013, 0.008, 12, 8), M.facing, 0, 0.012, sh0 + 0.042);

    // 5 dense overlapping front-outer shin splints + rear banded calf armor + double platinum bevel rims
    const spl = [];
    for (let i = 0; i < 5; i++) {
      spl.push(sub(arcPlate(-0.068, -0.32, sh0 + 0.023, sh1 + 0.021, side * 0.42 + (i - 2) * 0.32, 0.19, 6), i & 1));
    }
    // Banded rear calf plates for full 360-degree knight silhouette
    spl.push(
      sub(arcPlate(-0.11, -0.185, sh0 + 0.019, sh0 + 0.015, Math.PI, 1.3, 14), 1),
      sub(arcPlate(-0.185, -0.26, sh0 + 0.015, sh1 + 0.016, Math.PI, 1.25, 14), 0),
    );
    mesh(shin, mergeGeometries(spl), M.spike);
    mesh(shin, mergeGeometries([
      arcPlate(-0.068, -0.078, sh0 + 0.025, sh0 + 0.025, side * 0.42, 0.9, 20),
      arcPlate(-0.31, -0.32, sh1 + 0.023, sh1 + 0.023, side * 0.42, 0.9, 20),
      arcPlate(-0.177, -0.186, sh0 + 0.017, sh0 + 0.017, Math.PI, 1.3, 16),
      arcPlate(-0.252, -0.261, sh1 + 0.017, sh1 + 0.017, Math.PI, 1.25, 16),
    ]), M.bevel);
    mesh(shin, mergeGeometries([-0.125, -0.255].map((y, i) =>
      sub(bandGeometry(rS(y) + 0.027, rS(y) + 0.027, 0.015, 24).translate(0, y, 0), i),
    )), M.leather);

    // Articulated 3-lame armored knight sabaton + reinforced heel + silver sole welt
    mesh(foot, mergeGeometries([
      sub(ell(F.r[0] * 0.98, F.r[1] * 0.96, F.r[2] * 0.99, 18, 12).translate(...F.c), 0),
      sub(boxGeometry(0.064, 0.034, 0.054, 0, -0.052, -0.062), 1),
    ]), M.shirt);
    mesh(foot, mergeGeometries([
      sub(place(ell(0.048, 0.026, 0.044, 16, 10), 0, F.c[1] + F.r[1] - 0.014, 0.056, -0.34), 1),
      sub(place(ell(0.044, 0.023, 0.04, 16, 10), 0, F.c[1] + F.r[1] - 0.028, 0.098, -0.26), 0),
      sub(place(ell(0.036, 0.019, 0.042, 16, 10), 0, F.c[1] + F.r[1] - 0.038, 0.136, -0.16), 1),
    ]), M.spike);
    mesh(foot, mergeGeometries([
      place(ell(0.049, 0.008, 0.045, 16, 6), 0, F.c[1] + F.r[1] - 0.022, 0.078, -0.3),
      ell(F.r[0] + 0.008, 0.008, F.r[2] + 0.009, 24, 6).translate(0, -0.062, F.c[2]),
    ]), M.welt);
  }
}

// ---------------------------------------------------------------- waist: regal split war-skirt
/** Six fuller, sharply flared panels with crisp contrast hems (`hemFrom`) and edge piping. */
export const KNIGHT_PANELS = [
  { az: 0.6, w: [0.13, 0.168, 0.2], len: [0.23, 0.21], strips: [], fork: [], out: 0.005, flare: 0.14, edge: -1, skew: 0.65, slant: 0.02, hemFrom: 0.72 },
  { az: -0.6, w: [0.13, 0.168, 0.2], len: [0.23, 0.21], strips: [], fork: [], out: 0.005, flare: 0.14, edge: 1, skew: -0.65, slant: 0.02, hemFrom: 0.72 },
  { az: 1.65, w: [0.11, 0.135, 0.155], len: [0.15, 0.115], strips: [], fork: [], out: 0, flare: 0.42, hemFrom: 0.72 },
  { az: -1.65, w: [0.11, 0.135, 0.155], len: [0.15, 0.115], strips: [], fork: [], out: 0, flare: 0.42, hemFrom: 0.72 },
  { az: 2.55, w: [0.17, 0.238, 0.308], len: [0.3, 0.29], strips: [], fork: [], out: 0.009, flare: 0.28, edge: 1, skew: -1.25, slant: 0.048, hemFrom: 0.74 },
  { az: -2.55, w: [0.17, 0.238, 0.308], len: [0.3, 0.29], strips: [], fork: [], out: 0.009, flare: 0.28, edge: -1, skew: 1.25, slant: 0.048, hemFrom: 0.74 },
];
const buildSkirt = (ctx) => panelSkirt(ctx, KNIGHT_PANELS, { seed: 70 });

// ---------------------------------------------------------------- back: pleated royal lunar capelet & tail
/** Flowing spring-driven capelet tail (hangSheet on chest). */
export const KNIGHT_MANTLE = {
  at: [-0.11, 0.15, -0.185], ry: Math.PI + 0.45,
  w: [0.185, 0.22, 0.25], len: [0.23, 0.24], out: 0.22, wrap: 0.22, lag: 0.45, max: 1.4, inMax: [0.2, 0.3], hemFrom: 0.72, seed: 7,
};

/** High-density 6-ring draped shoulder capelet (rigid on chest, clear of the sword arm). */
export const KNIGHT_CAPELET = {
  rings: [
    { y: 1.368, rx: 0.304, rz: 0.214, cz: -0.025 },
    { y: 1.392, rx: 0.292, rz: 0.206, cz: -0.023 },
    { y: 1.418, rx: 0.272, rz: 0.193, cz: -0.019 },
    { y: 1.448, rx: 0.238, rz: 0.171, cz: -0.013 },
    { y: 1.476, rx: 0.182, rz: 0.136, cz: -0.005 },
    { y: 1.504, rx: 0.122, rz: 0.104, cz: 0.002 },
  ],
  arc: [-3.5, -0.6],
};

function buildMantle(ctx) {
  const { chest, M, REST, mesh } = ctx;
  const yCh = (h) => h - REST.chest;
  const C = KNIGHT_CAPELET;

  // Deeply pleated indigo capelet outside + radiant self-lit cyan lining inside
  const g = foldLines(
    sub(shellGeometry(C.rings.map((R) => ({ ...R, y: yCh(R.y) })), { sub: 4, cols: 40, arc: C.arc }), 1),
    (x, y, z) => 0.26 * Math.sin(Math.atan2(x, z) * 14) + 0.1 * Math.cos(y * 32),
  );
  mesh(chest, g, M.coat);
  mesh(chest, g, M.collarIn);

  // Gleaming platinum & astral-silver hem border along the capelet's lower arc
  const hemRings = [
    { y: yCh(1.367), rx: 0.307, rz: 0.217, cz: -0.025 },
    { y: yCh(1.381), rx: 0.301, rz: 0.213, cz: -0.024 },
  ];
  mesh(chest, shellGeometry(hemRings, { sub: 1, cols: 36, arc: C.arc }), M.bevel);

  // Ornate collarbone crescent brooch + twin chain-stud finials
  mesh(chest, mergeGeometries([
    place(ring(0.026, 0.026, 0.007, 24), -0.085, yCh(1.47), 0.126, Math.PI / 2, 0, 0),
    kiteGeometry(0.018, 0.036, 0.008, { yPos: 0.4 }).translate(-0.085, yCh(1.454), 0.128),
    ell(0.009, 0.009, 0.008, 12, 8).translate(-0.048, yCh(1.468), 0.132),
  ]), M.trim);
  putCrescent(mesh, chest, M, 0.0165, -0.085, yCh(1.47), 0.132);

  return { streamers: [hangSheet(ctx, chest, KNIGHT_MANTLE, { face: M.coat, back: M.collarIn, hem: M.hem })] };
}

export const KNIGHT_ITEMS = [
  { id: 'knight.band', slot: 'head', name: 'Winged Lunar Circlet', hair: ['cap'], build: buildBand },
  { id: 'knight.bandShaded', slot: 'head', name: 'Winged Lunar Circlet (shadowed)', hair: ['cap'], shadowsFace: true, build: buildBand },
  { id: 'knight.cuirass', slot: 'chest', name: 'Sovereign Lamellar Cuirass', build: buildCuirass },
  { id: 'knight.pauldron', slot: 'shoulders', name: 'Winged Lamellar Pauldron', build: buildPauldron },
  { id: 'knight.arms', slot: 'arms', name: 'Articulated Knight Vambraces', build: buildArms },
  { id: 'knight.legs', slot: 'legs', name: 'Fluted Greaves & Sabatons', build: buildLegs },
  { id: 'knight.skirt', slot: 'waist', name: 'Royal Split War-Skirt', build: buildSkirt },
  { id: 'knight.mantle', slot: 'back', name: 'Pleated Lunar Capelet', build: buildMantle },
];

export const KNIGHT_LOADOUT = Object.freeze({
  head: 'knight.band', chest: 'knight.cuirass', shoulders: 'knight.pauldron', arms: 'knight.arms',
  legs: 'knight.legs', waist: 'knight.skirt', back: 'knight.mantle', weapon: 'wanderer.sword',
});
/** The Knight with the face in shadow (dramatically framed by the winged lunar circlet & cheek-guards). */
export const KNIGHT_SHADED_LOADOUT = Object.freeze({ ...KNIGHT_LOADOUT, head: 'knight.bandShaded' });

/** High-contrast Sovereign Lunar palette tuned for razor-sharp ASCII shading: deep midnight-indigo
 *  cloth, bright star-steel lamellae with crisp specular highlights & alternating-plate depth,
 *  mirror-bright platinum bevels, moon-silver ribbons/hems, and luminous electric-cyan accents. */
export const KNIGHT_TINT = {
  coat: { fill: [0.065, 0.082, 0.155] },
  shirt: { fill: [0.035, 0.04, 0.068] },
  pants: { fill: [0.055, 0.064, 0.105] },
  lining: { fill: [0.16, 0.22, 0.34] },
  collarIn: { fill: [0.12, 0.38, 0.56], ink: [0.55, 0.95, 1.35], inkGlow: 0.48, glowK: 0.65 },
  hem: { fill: [0.68, 0.8, 0.95] },
  leather: { fill: [0.24, 0.145, 0.095] },
  spike: { fill: [0.26, 0.33, 0.45], sub: 0.38, spec: [1.35, 28] },
  bevel: { fill: [0.66, 0.76, 0.9] },
  facing: { fill: [0.22, 0.58, 0.78], ink: [0.62, 1.0, 1.38], inkGlow: 0.55, glowK: 0.75 },
};
