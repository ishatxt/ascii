import { ellipsoidGeometry } from '../../../render/glyphGeometry.js';
import {
  shellGeometry, bandGeometry, boxGeometry, kiteGeometry, mergeGeometries, sub, foldLines,
  limb, gripFist, place, ring, wedge,
} from '../heroGeo.js';
import { hangSheet, panelSkirt } from './sheet.js';
import { buildFreeHand } from './hands.js';
import { buildHoodHair } from './hermit.js';

// OUTFIT OPTION "King" (gear/looks.js `king`): a Chinese Vampire (Jiangshi) dark swordsman.
// Clean, high-density ASCII silhouette modeled after the structured full-length flowing robe:
//   head   king.crown / king.crownShaded  clean round traditional conical hat (douli) with peak
//                                         finial, hanging Daoist talisman (fulu), and dark locks
//   chest  king.robe                      structured mandarin-collar robe, cloud-collar shoulder
//                                         mantle, imperial chest rank square, and sash (KING_SASH)
//   arms   king.sleeves                   full traditional long sleeves reaching both hands + KING_WING
//   waist  king.skirt                     KING_PANELS: full-length flowing robe dress to the ankles
//   weapon king.sword                     long slightly curved blade wrapped in blazing red flames

const ell = (rx, ry, rz, w = 16, h = 10) => ellipsoidGeometry(rx, ry, rz, { widthSegs: w, heightSegs: h });

// ---------------------------------------------------------------- head: traditional round conical hat
/** Sleek dark hair framing the jaw and nape cleanly beneath the conical hat brim (head space). */
const KING_LOCKS = {
  fringe: [
    [-0.042, 0.215, 0.075, -0.35, -1, 0.35, 0.085, 0.013, 0.2],
    [0.042, 0.215, 0.075, 0.35, -1, 0.35, 0.085, 0.013, 0.2],
  ],
  sides: [
    [0.082, 0.195, 0.04, 0.1, -1, 0.05, 0.24, 0.018, 0.16],
    [0.08, 0.185, -0.03, 0.14, -1, -0.45, 0.3, 0.02, 0.15],
    [0.042, 0.19, -0.09, 0.06, -1, -0.75, 0.32, 0.022, 0.12],
  ],
};

function buildCrown({ head, M, mesh }) {
  buildHoodHair(head, M, mesh, KING_LOCKS);

  // Clean, perfectly round traditional conical hat (douli / Qing-style vampiric cone hat)
  const cone = foldLines(
    shellGeometry([
      { y: 0.206, rx: 0.335, rz: 0.335, cz: -0.004, gap: 0 },
      { y: 0.244, rx: 0.265, rz: 0.265, cz: -0.004, gap: 0 },
      { y: 0.286, rx: 0.185, rz: 0.185, cz: -0.004, gap: 0 },
      { y: 0.328, rx: 0.102, rz: 0.102, cz: -0.004, gap: 0 },
      { y: 0.362, rx: 0.032, rz: 0.032, cz: -0.004, gap: 0 },
      { y: 0.376, rx: 0.004, rz: 0.004, cz: -0.004, gap: 0 },
    ], { sub: 4, cols: 40 }),
    (x, y, z) => 0.16 * Math.sin(Math.atan2(x, z) * 24),
  );
  mesh(head, cone, M.coat);
  mesh(head, sub(cone, 1), M.lining);

  // Clean outer rim piping + fitted inner crown ring & antique gold peak finial cap
  mesh(head, mergeGeometries([
    sub(bandGeometry(0.337, 0.337, 0.009, 40).translate(0, 0.207, -0.004), 0),
    sub(bandGeometry(0.118, 0.122, 0.024, 28).translate(0, 0.212, -0.004), 1),
    ell(0.026, 0.016, 0.026, 18, 10).translate(0, 0.376, -0.004),
    ell(0.014, 0.02, 0.014, 14, 8).translate(0, 0.394, -0.004),
  ]), M.trim);

  // Traditional crimson crown tassel cord & top ruby bead on the hat apex
  mesh(head, mergeGeometries([
    ell(0.016, 0.018, 0.016, 14, 10).translate(0, 0.412, -0.004),
    bandGeometry(0.036, 0.036, 0.012, 20).translate(0, 0.366, -0.004),
  ]), M.facing);

  // Iconic Jiangshi (Chinese Vampire) yellow-gold paper talisman strip (fulu) hanging at the front brow
  mesh(head, boxGeometry(0.042, 0.118, 0.005, 0, 0.155, 0.132, 0.08, 0, 0), M.hem);
  // Crimson spirit-seal script accents on the talisman
  mesh(head, mergeGeometries([
    boxGeometry(0.024, 0.014, 0.006, 0, 0.188, 0.135, 0.08, 0, 0),
    boxGeometry(0.018, 0.046, 0.006, 0, 0.152, 0.133, 0.08, 0, 0),
    boxGeometry(0.024, 0.012, 0.006, 0, 0.116, 0.13, 0.08, 0, 0),
  ]), M.facing);
}

// ---------------------------------------------------------------- chest: structured Jiangshi robe & mantle
/** Flowing crimson-bordered belt streamers at the left hip (hangSheet; spine space). */
export const KING_SASH = [
  { az: 2.65, y: 0.13, w: [0.075, 0.085, 0.09], len: [0.24, 0.23], out: 0.45, wrap: 0.38, lag: 0.72, max: 2.0, inMax: [-0.05, 0.1], hemFrom: 0.72, seed: 101 },
  { az: 2.92, y: 0.12, w: [0.065, 0.072, 0.08], len: [0.2, 0.19], out: 0.4, wrap: 0.38, lag: 0.82, max: 2.0, inMax: [-0.05, 0.1], hemFrom: 0.72, seed: 107 },
];

function buildRobe(ctx) {
  const { spine, chest, M, BODY, REST, mesh } = ctx;
  const ySp = (h) => h - REST.spine, yCh = (h) => h - REST.chest;
  const SHELL = BODY.shell, top = SHELL[SHELL.length - 1];

  // Clean, straight-draped traditional Chinese robe torso matching video_1.mp4's solid body silhouette
  const rings = [...SHELL, { y: top.y + 0.02, rx: 0.072, rz: 0.068 }].map((r) => ({
    ...r, rx: r.rx + 0.012, rz: r.rz + 0.012, gap: 0, y: ySp(r.y),
  }));
  const g = foldLines(
    shellGeometry(rings, { sub: 4, cols: 36 }),
    (x, y, z) => (z > 0 ? 0.38 + 8 * (x - 0.025 + (ySp(1.5) - y) * 0.5) : 0.14 * Math.sin(x * 28)),
  );
  mesh(spine, g, M.coat);

  // Structured traditional shoulder mantle / cloud-collar (yunjian) giving video_1.mp4's crisp upper silhouette
  const mantle = foldLines(
    sub(shellGeometry([
      { y: yCh(1.365), rx: 0.275, rz: 0.185, cz: -0.008 },
      { y: yCh(1.425), rx: 0.248, rz: 0.162, cz: -0.004 },
      { y: yCh(1.482), rx: 0.155, rz: 0.118, cz: 0.002 },
      { y: yCh(1.505), rx: 0.108, rz: 0.098, cz: 0.005 },
    ], { sub: 4, cols: 34 }), 1),
    (x, y, z) => 0.18 * Math.sin(Math.atan2(x, z) * 14),
  );
  mesh(chest, mantle, M.coat);
  mesh(chest, sub(bandGeometry(0.276, 0.186, 0.012, 34).translate(0, yCh(1.368), -0.008), 0), M.piping);

  // Tall upright mandarin collar with antique gold & crimson edge piping
  mesh(chest, sub(bandGeometry(0.104, 0.096, 0.056, 28).translate(0, yCh(1.505), 0.005), 0), M.coat);
  mesh(chest, sub(bandGeometry(0.106, 0.098, 0.009, 28).translate(0, yCh(1.532), 0.005), 1), M.trim);
  mesh(chest, sub(bandGeometry(0.114, 0.106, 0.016, 28).translate(0, yCh(1.478), 0.006), 1), M.facing);

  // Traditional Qing-style imperial chest rank badge (buzi) & front frog-knot clasps
  const chestZ = (SHELL[2]?.rz ?? 0.13) + (SHELL[2]?.cz ?? 0) + 0.02;
  mesh(spine, boxGeometry(0.118, 0.118, 0.012, 0, ySp(1.355), chestZ), M.trim);
  mesh(spine, boxGeometry(0.096, 0.096, 0.015, 0, ySp(1.355), chestZ + 0.002), M.lining);
  mesh(spine, kiteGeometry(0.048, 0.064, 0.012, { yPos: 0.5 }).translate(0, ySp(1.355), chestZ + 0.008), M.facing);

  // Wide embroidered waist sash + gold buckle ring
  const W = SHELL[1];
  mesh(spine, bandGeometry(W.rx + 0.026, W.rz + 0.026, 0.09, 36), M.lining, 0, ySp(1.185), W.cz ?? 0);
  mesh(spine, mergeGeometries([
    bandGeometry(W.rx + 0.028, W.rz + 0.028, 0.01, 36).translate(0, ySp(1.228), W.cz ?? 0),
    bandGeometry(W.rx + 0.028, W.rz + 0.028, 0.01, 36).translate(0, ySp(1.142), W.cz ?? 0),
  ]), M.trim);

  const K = KING_SASH[0].az, on = (a, k) => [Math.sin(a) * (W.rx + 0.026 + k), Math.cos(a) * (W.rz + 0.026 + k) + (W.cz ?? 0)];
  {
    const [x, z] = on(K, 0.005), [rx, rz] = on(K, 0.016);
    mesh(spine, boxGeometry(0.068, 0.058, 0.032, x, ySp(1.18), z, 0, K, 0.25), M.lining);
    mesh(spine, place(ring(0.018, 0.018, 0.006, 14), rx, ySp(1.18), rz, Math.PI / 2, K, 0), M.trim);
  }

  const mats = { face: M.lining, back: M.coat, hem: M.hem };
  return {
    streamers: KING_SASH.map((d) => {
      const [x, z] = on(d.az, 0.013);
      return hangSheet(ctx, spine, { ...d, at: [x, d.y, z], ry: d.az }, mats);
    }),
  };
}

// ---------------------------------------------------------------- arms: full long sleeves down to the hands
/** Flowing sleeve drape off the back of the left arm (hangSheet on the left upper arm). */
export const KING_WING = {
  ry: Math.PI, w: [0.13, 0.165, 0.19], len: [0.13, 0.11], out: 0.12, wrap: 0.08,
  lag: 0.78, max: 2.0, inMax: [0.15, 0.15], arm: 2, hemFrom: 0.65, seed: 91,
};

function buildSleeves(ctx) {
  const { arms, sword, M, DIM, BODY, mesh } = ctx;
  const [ua0, ua1] = BODY.upperArm, [fa0, fa1] = BODY.foreArm, HK = BODY.hand;

  // Bare pale hand gripping the curved flame sword
  {
    const F = gripFist(HK);
    mesh(sword, mergeGeometries([F.fingers, F.thumb, F.ridge]), M.skin);
  }

  const deltoid = (side) => sub(ell(BODY.deltoid[0] + 0.008, BODY.deltoid[1] + 0.006, BODY.deltoid[2] + 0.008, 16, 10).translate(side * 0.008, -0.016, 0), 1);

  // Both arms wear clean, full-length traditional Chinese robe sleeves reaching all the way to the hands
  for (const side of [-1, 1]) {
    const isSwordArm = side < 0;
    const { upper, fore } = arms[isSwordArm ? 'R' : 'L'];

    // Full draped upper sleeve
    mesh(upper, mergeGeometries([
      sub(limb({ length: DIM.upperArm, r0: ua0 + 0.012, r1: ua1 + 0.022, bulge: 0.008, radial: 18, rings: 8 }), 1),
      deltoid(side),
      sub(ell(ua1 + 0.024, ua1 + 0.018, ua1 + 0.024, 14, 10).translate(0, -DIM.upperArm, -0.004), 1),
    ]), M.coat);

    // Long flowing forearm sleeve extending cleanly all the way down to the wrist/hand
    const cuffLen = DIM.foreArm - 0.015;
    const sleeveBell = foldLines(
      sub(shellGeometry([
        { y: 0.006, rx: ua1 + 0.022, rz: ua1 + 0.022 },
        { y: -cuffLen * 0.45, rx: fa0 + 0.022, rz: fa0 + 0.026, cz: -0.004 },
        { y: -cuffLen * 0.85, rx: fa1 + (isSwordArm ? 0.028 : 0.038), rz: fa1 + (isSwordArm ? 0.032 : 0.044), cz: -0.008 },
        { y: -cuffLen, rx: fa1 + (isSwordArm ? 0.032 : 0.046), rz: fa1 + (isSwordArm ? 0.036 : 0.052), cz: -0.01 },
      ], { sub: 3, cols: 26 }), 1),
      (x, y, z) => 0.16 * Math.sin(Math.atan2(x, z) * 8),
    );
    mesh(fore, sleeveBell, M.coat);
    mesh(fore, sleeveBell, M.lining);

    // Crisp gold-piped traditional cuff hem right at the hand
    const cRx = fa1 + (isSwordArm ? 0.033 : 0.047);
    const cRz = fa1 + (isSwordArm ? 0.037 : 0.053);
    mesh(fore, bandGeometry(cRx, cRz, 0.012, 26).translate(0, -cuffLen + 0.006, -0.01), M.trim);

    // Inner wrist & back of hand peeking neatly out of the long sleeve cuff
    if (isSwordArm) {
      mesh(fore, mergeGeometries([
        limb({ length: 0.048, r0: fa1 - 0.005, r1: fa1 - 0.004, radial: 10, rings: 2, capSegs: 1 }).translate(0, -DIM.foreArm + 0.068, 0),
        ell(0.034 * HK, 0.04 * HK, 0.042 * HK, 12, 8).translate(0, -DIM.foreArm + 0.022, 0.004),
      ]), M.skin);
    }
  }

  const H = buildFreeHand(ctx);
  const wing = hangSheet(ctx, arms.L.upper, { ...KING_WING, at: [0, -(DIM.upperArm - 0.035), -0.032] }, { face: M.coat, back: M.lining, hem: M.hem });
  return { offHand: H.offHand, keep: H.keep, streamers: [wing] };
}

// ---------------------------------------------------------------- waist: full-length flowing robe dress
/** Six full-length flowing panels matching video_1.mp4's clean, straight floor-sweeping coat/dress
 *  silhouette, finished with a crisp imperial gold-and-crimson hem border (`hemFrom`). */
export const KING_PANELS = [
  { az: 0.52, w: [0.175, 0.215, 0.255], len: [0.39, 0.37], strips: [], fork: [], out: 0.008, flare: 0.14, edge: -1, skew: 0.85, slant: 0.025, hemFrom: 0.84 },
  { az: -0.52, w: [0.175, 0.215, 0.255], len: [0.39, 0.37], strips: [], fork: [], out: 0.008, flare: 0.14, edge: 1, skew: -0.85, slant: 0.025, hemFrom: 0.84 },
  { az: 1.55, w: [0.16, 0.205, 0.265], len: [0.4, 0.38], strips: [], fork: [], out: 0.006, flare: 0.22, hemFrom: 0.85 },
  { az: -1.55, w: [0.16, 0.205, 0.265], len: [0.4, 0.38], strips: [], fork: [], out: 0.006, flare: 0.22, hemFrom: 0.85 },
  { az: 2.55, w: [0.195, 0.255, 0.33], len: [0.42, 0.39], strips: [], fork: [], out: 0.01, flare: 0.2, edge: 1, skew: -1.15, slant: 0.04, hemFrom: 0.86 },
  { az: -2.55, w: [0.195, 0.255, 0.33], len: [0.42, 0.39], strips: [], fork: [], out: 0.01, flare: 0.2, edge: -1, skew: 1.15, slant: 0.04, hemFrom: 0.86 },
];
const buildSkirt = (ctx) => panelSkirt(ctx, KING_PANELS, { seed: 130 });

// ---------------------------------------------------------------- weapon: long curved Red-Flame Sword
/** Long (~1.24 m), slightly curved Eastern katana/dao blade wreathed in dense, visible sculpted
 *  crimson-red flames (white-hot scarlet core `M.gem` + roaring outer red flame tongues `M.facing`). */
function buildSword({ sword, M, mesh }) {
  // Wrapped ebony-and-crimson sword hilt + antique gold pommel cap & ornate round guard (tsuba)
  mesh(sword, limb({ length: 0.26, r0: 0.015, r1: 0.016, radial: 14, rings: 8 }).translate(0, 0.07, 0), M.leather);
  mesh(sword, mergeGeometries([
    // Pommel cap & grip collar bands
    ell(0.02, 0.022, 0.022, 14, 8).translate(0, -0.195, 0),
    bandGeometry(0.018, 0.019, 0.014, 16).translate(0, -0.165, 0),
    bandGeometry(0.019, 0.021, 0.016, 16).translate(0, 0.058, 0),
    // Ornate circular Eastern guard (tsuba)
    ell(0.052, 0.01, 0.062, 20, 8).translate(0, 0.082, 0),
    place(ring(0.054, 0.064, 0.007, 22), 0, 0.082, 0, 0, 0, 0),
    // Blade collar (habaki)
    boxGeometry(0.02, 0.036, 0.038, 0, 0.104, 0),
  ]), M.trim);

  // Smooth, long, slightly curved katana/dao steel blade (y = 0.11 -> 1.24, graceful sweep toward -Z)
  const bladeLen = 1.13;
  const bladeBase = 0.11;
  const curveZ = (u) => -0.115 * u * u; // subtle, authentic single-edge curve
  const bladeRings = [];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const y = bladeBase + u * bladeLen;
    const taper = u < 0.82 ? 1 - u * 0.18 : (1 - 0.82 * 0.18) * Math.max(0.04, 1 - (u - 0.82) / 0.18);
    bladeRings.push({
      y,
      rx: 0.0085 * taper + 0.001,
      rz: 0.028 * taper + 0.002,
      cz: curveZ(u),
      gap: 0,
    });
  }
  mesh(sword, shellGeometry(bladeRings, { sub: 2, cols: 16 }), M.shirt);

  // ---- VISIBLE RED FLAMES: 2-layer blazing Hinokami-style fire spiraling along the curved blade ----
  // Layer 1: Inner incandescent white-red / hot-scarlet flame core hugging the curved edge (`M.gem`)
  const coreFlames = [];
  // Layer 2: Outer roaring crimson-red jagged flame tongues & drifting embers (`M.facing`)
  const outerFlames = [];

  for (let i = 0; i < 15; i++) {
    const u = 0.06 + (i / 14) * 0.92;
    const y = bladeBase + u * bladeLen;
    const cz = curveZ(u);
    const angle = u * Math.PI * 3.8;
    const sx = Math.sin(angle);
    const sz = Math.cos(angle);
    const size = (0.72 + Math.sin(u * Math.PI) * 0.55); // fullest along mid-to-upper blade

    // Swirling inner white-red core ribbon + sharp licking flame crest
    coreFlames.push(
      kiteGeometry(0.038 * size, 0.135 * size, 0.042 * size, { yPos: 0.35 })
        .rotateX(-0.28 + sz * 0.22)
        .rotateZ(sx * 0.35)
        .translate(sx * 0.022, y, cz + 0.028 + sz * 0.016),
    );
    coreFlames.push(
      ell(0.022 * size, 0.062 * size, 0.028 * size, 10, 6)
        .translate(-sx * 0.014, y + 0.02, cz + 0.012),
    );

    // Swept roaring outer crimson flame tongues flaring off the cutting edge and spine
    const flareDir = i % 2 === 0 ? 1 : -1;
    outerFlames.push(
      wedge(0.165 * size, 0.042 * size, [flareDir * 0.018, y - 0.02, cz + 0.032], [flareDir * 0.42, 0.82, 0.38], [0, 0, 1], 0.16),
    );
    outerFlames.push(
      wedge(0.145 * size, 0.038 * size, [-flareDir * 0.024, y + 0.01, cz - 0.018], [-flareDir * 0.35, 0.85, -0.36], [0, 0, 1], 0.18),
    );
    outerFlames.push(
      kiteGeometry(0.056 * size, 0.16 * size, 0.058 * size, { yPos: 0.3 })
        .rotateX(-0.34)
        .rotateZ(-sx * 0.42)
        .translate(-sx * 0.032, y + 0.03, cz + 0.046 * sz),
    );

    // Floating ember sparks trailing off every second flame wave
    if (i % 2 === 0) {
      outerFlames.push(
        ell(0.013, 0.02, 0.013, 8, 6).translate(flareDir * (0.068 + (i % 3) * 0.014), y + 0.05, cz + 0.055),
      );
    }
  }

  // Blazing flame spearhead crowning the curved blade tip
  const tipY = bladeBase + bladeLen;
  const tipZ = curveZ(1);
  coreFlames.push(
    kiteGeometry(0.046, 0.21, 0.052, { yPos: 0.28 }).rotateX(-0.22).translate(0, tipY + 0.06, tipZ - 0.02),
  );
  outerFlames.push(
    wedge(0.24, 0.048, [0, tipY - 0.01, tipZ], [0.15, 0.94, -0.32], [0, 0, 1], 0.14),
    wedge(0.21, 0.042, [0, tipY - 0.02, tipZ + 0.015], [-0.22, 0.92, 0.28], [0, 0, 1], 0.14),
  );

  const gem = mesh(sword, mergeGeometries(coreFlames), M.gem);
  mesh(sword, mergeGeometries(outerFlames), M.facing);
  return { gem };
}

export const KING_ITEMS = [
  { id: 'king.crown', slot: 'head', name: 'Conical Jiangshi Hat', hair: ['cap'], build: buildCrown },
  { id: 'king.crownShaded', slot: 'head', name: 'Conical Jiangshi Hat (face in shadow)', hair: ['cap'], shadowsFace: true, build: buildCrown },
  { id: 'king.robe', slot: 'chest', name: 'Imperial Jiangshi Robe', build: buildRobe },
  { id: 'king.sleeves', slot: 'arms', name: 'Long Flowing Sleeves', build: buildSleeves },
  { id: 'king.skirt', slot: 'waist', name: 'Full-Length Robe Skirt', build: buildSkirt },
  { id: 'king.sword', slot: 'weapon', name: 'Crimson Flame Curved Blade', build: buildSword },
];

export const KING_LOADOUT = Object.freeze({
  head: 'king.crown', chest: 'king.robe', shoulders: null, arms: 'king.sleeves',
  legs: 'wanderer.legs', waist: 'king.skirt', back: null, weapon: 'king.sword',
});
/** The King with the face in shadow (the head item's `shadowsFace` twin). */
export const KING_SHADED_LOADOUT = Object.freeze({ ...KING_LOADOUT, head: 'king.crownShaded' });

/** High-contrast Jiangshi palette: deep obsidian-ink robe, rich crimson lining, parchment-gold
 *  talisman & hem border, antique gold trim, and blazing self-lit crimson/white-hot red flames
 *  (`facing` = outer roaring crimson flame, `gem` = blazing incandescent red-white flame core). */
export const KING_TINT = {
  coat: { fill: [0.045, 0.05, 0.068] },         // deep ink-black traditional Jiangshi robe & cone hat
  lining: { fill: [0.34, 0.045, 0.065] },       // rich imperial crimson inner lining & sash
  hem: { fill: [0.84, 0.72, 0.36] },            // warm parchment-gold talisman & bright robe hem
  facing: { fill: [0.95, 0.1, 0.12], ink: [1.85, 0.22, 0.24], inkGlow: 0.95, glowK: 1.0 }, // vivid red outer flame
  gem: { fill: [1.0, 0.42, 0.38], ink: [2.2, 0.72, 0.58], inkGlow: 1.0, glowK: 1.0 },      // blazing flame core
  piping: { fill: [0.76, 0.62, 0.28] },         // crisp gold mantle & border piping
  shirt: { fill: [0.22, 0.23, 0.28] },          // dark forged curved steel blade
  pants: { fill: [0.04, 0.04, 0.055] },         // dark boots beneath the full robe
  trim: { fill: [0.82, 0.66, 0.28] },           // antique gold guard, chest square & cuff trim
  leather: { fill: [0.16, 0.07, 0.06] },        // crimson-ebony wrapped sword hilt
};
