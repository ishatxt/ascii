import { ellipsoidGeometry } from '../../../render/glyphGeometry.js';
import {
  shellGeometry, skirtSheet, tatterStrip, bandGeometry, boxGeometry, kiteGeometry, mergeGeometries,
  sub, foldLines, ribbonCrease, lerp, limb, gripFist, sheetOffset, clumpGeometry, orientTo, place, ring, wedge,
} from '../heroGeo.js';
import { panelSkirt } from './sheet.js';
import { buildFreeHand } from './hands.js';

// Grim Reaper upgrade (replaces the Shrouded / Hermit set while keeping all export names intact):
//   head   hermit.hood    deep pointed reaper cowl casting the face into total shadow (shadowsFace)
//   chest  hermit.tunic   clean deep-black high-draped reaper robe torso & dark waist cord
//   arms   hermit.arms    full wide-draped deep-black reaper sleeves & bare shadowed hands
//   waist  hermit.skirt   GRIM_PANELS: clean oversized deep-black dress touching & flowing on ground
//   back   hermit.cloak   HERMIT_SHEETS: sweeping ground-skimming deep-black reaper cloak
//   weapon hermit.scythe  tall obsidian polearm with a sweeping curved blade glowing spectral blue

const ell = (rx, ry, rz, w = 16, h = 10) => ellipsoidGeometry(rx, ry, rz, { widthSegs: w, heightSegs: h });

const HERMIT_LAG = 0.56;
const HERMIT_MAX = 1.48;

/** Clean, oversized, ground-touching deep-black cloak panels (`len` ≈ 1.40 m from shoulder anchor
 *  so the hem kisses and flows smoothly along the ground as you move, without messy tattered rags). */
export const HERMIT_SHEETS = [
  // Center back sweeping floor-length cloak panel
  { on: 'chest', at: [0, 0.19, -0.155], ry: Math.PI, w: [0.22, 0.34, 0.46], len: [0.68, 0.72], out: 0.16, wrap: 0.28, strips: [], fork: [], seed: 3 },
  // Left & right back-flank panels creating a seamless, full oversized silhouette down to the floor
  { on: 'chest', at: [0.095, 0.19, -0.14], ry: Math.PI - 0.48, w: [0.16, 0.25, 0.36], len: [0.68, 0.71], out: 0.17, wrap: 0.26, strips: [], fork: [], seed: 17 },
  { on: 'chest', at: [-0.095, 0.19, -0.14], ry: Math.PI + 0.48, w: [0.16, 0.25, 0.36], len: [0.68, 0.71], out: 0.17, wrap: 0.26, strips: [], fork: [], seed: 29 },
  // Clean flowing outer drape over the left arm
  { on: 'armL', at: [0.055, -0.02, 0.0], ry: 1.38, w: [0.11, 0.18, 0.25], len: [0.42, 0.44], out: 0.14, wrap: 0.17, strips: [], fork: [], lag: 0.6, seed: 67 },
  // Sleek short shoulder drape on the scythe arm (keeps the curved blade & swing completely clear)
  { on: 'armR', at: [-0.055, -0.01, -0.02], ry: -1.85, w: [0.13, 0.17, 0.2], len: [0.19, 0.16], out: 0.18, wrap: 0.14, strips: [], fork: [], lag: 0.26, seed: 79 },
];

// ---------------------------------------------------------------- head: deep Grim Reaper cowl
/** Deep, sculpted Grim Reaper hood rings (head space): overhangs the brow to plunge the face into
 *  dark void shadow while tapering cleanly into a sleek hooded peak behind the crown. */
const HOOD_RINGS = [
  { y: -0.035, rx: 0.182, rz: 0.148, cz: -0.012, gap: 0.068 },
  { y: 0.028, rx: 0.148, rz: 0.142, cz: -0.008, gap: 0.072 },
  { y: 0.092, rx: 0.144, rz: 0.156, cz: -0.002, gap: 0.088 },
  { y: 0.155, rx: 0.148, rz: 0.168, cz: 0.004, gap: 0.092 },
  { y: 0.215, rx: 0.142, rz: 0.166, cz: 0.0, gap: 0.074 },
  { y: 0.265, rx: 0.118, rz: 0.148, cz: -0.016, gap: 0.036 },
  { y: 0.305, rx: 0.082, rz: 0.118, cz: -0.042, gap: 0.01 },
  { y: 0.332, rx: 0.042, rz: 0.074, cz: -0.076, gap: 0.003 },
  { y: 0.348, rx: 0.01, rz: 0.022, cz: -0.108, gap: 0.002 },
];

function buildHood({ head, M, mesh }) {
  // High-density smooth sculpted cloth folds on the outer hood and deep shadowed cavity inside
  const g = foldLines(
    shellGeometry(HOOD_RINGS, { sub: 3, cols: 34 }),
    (x, y, z, u) => 0.45 + 0.48 * Math.sin(u * 48 + y * 10) - 1.1 * Math.max(0, (y - 0.23) / 0.12),
  );
  mesh(head, g, M.coat);
  mesh(head, g, M.lining);

  // Clean dark rolled edge framing the shadowed face opening (subtle, sharp silhouette in ASCII)
  const rim = [];
  for (const s of [-1, 1]) {
    rim.push(...[0, 1, 2, 3, 4, 5].map((k) => {
      const A = HOOD_RINGS[k + 1], B = HOOD_RINGS[k + 2];
      const pt = (R) => {
        const a = Math.asin(Math.min(0.95, R.gap / R.rx));
        return [s * Math.sin(a) * (R.rx + 0.003), R.y, Math.cos(a) * (R.rz + 0.003) + R.cz];
      };
      const p = pt(A), q = pt(B);
      const len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      const b = boxGeometry(0.012, len + 0.006, 0.008, 0, 0, 0);
      const ax = Math.atan2(q[2] - p[2], q[1] - p[1]), az = -Math.asin((q[0] - p[0]) / len);
      b.rotateX(ax);
      b.rotateZ(az);
      b.translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2);
      return b;
    }));
  }
  mesh(head, mergeGeometries(rim), M.piping);
}

/** Shared hair-strand builder exported for `queen.js` and `king.js` (preserved intact). */
export function buildHoodHair(head, M, mesh, H) {
  const mass = [], tips = [];
  let k = 0;
  const lock = ([x, y, z, dx, dy, dz, L, w, curl], s) => {
    for (const [t0, t1, out] of [[0, 0.4, mass], [0.4, 1, tips]]) {
      out.push(sub(orientTo(clumpGeometry(L, w, w * 0.5, { t0, t1, curl, taper: 0.7, cols: 6, rows: 2 }), [s * x, y, z], [s * dx, dy, dz], [s * 0.3, 0.2, 1]), k & 1));
    }
    k++;
  };
  for (const l of H.fringe) lock(l, 1);
  for (const s of [-1, 1]) for (const l of H.sides) lock(l, s);
  mesh(head, mergeGeometries(mass), M.hair);
  mesh(head, mergeGeometries(tips), M.hairTip);
}

// ---------------------------------------------------------------- chest: clean deep-black reaper robe torso
function buildTunic({ spine, chest, M, BODY, REST, mesh }) {
  const ySp = (h) => h - REST.spine, yCh = (h) => h - REST.chest;
  const SHELL = BODY.shell, top = SHELL[SHELL.length - 1];

  // Clean, slightly draped deep-black robe body with crisp vertical fabric folds
  const rings = [...SHELL, { y: top.y + 0.02, rx: 0.072, rz: 0.068 }].map((r) => ({
    ...r, rx: r.rx + 0.014, rz: r.rz + 0.014, gap: 0, y: ySp(r.y),
  }));
  const g = foldLines(
    shellGeometry(rings, { sub: 4, cols: 36 }),
    (x, y, z) => (z > 0 ? 0.45 + 0.22 * Math.sin(x * 38) + 6 * (x - 0.03 + (y - ySp(1.32)) * 0.36) : 0.14 * Math.sin(x * 30)),
  );
  mesh(spine, g, M.coat);

  const at = (h) => {
    let k = 0;
    while (k < SHELL.length - 2 && SHELL[k + 1].y < h) k++;
    const A = SHELL[k], B = SHELL[k + 1], u = Math.min(1, Math.max(0, (h - A.y) / (B.y - A.y)));
    return [lerp(A.rx, B.rx, u), lerp(A.rz, B.rz, u), lerp(A.cz ?? 0, B.cz ?? 0, u)];
  };

  // Understated dark waist sash & muted iron clasp
  const W = at(1.2);
  mesh(spine, bandGeometry(W[0] + 0.02, W[1] + 0.02, 0.056, 36), M.lining, 0, ySp(1.2), W[2]);
  mesh(spine, boxGeometry(0.036, 0.038, 0.012, 0, ySp(1.2), W[1] + W[2] + 0.022), M.trim);

  // Deep black draped cowl neck-folds seamlessly joining the hood to the shoulders
  mesh(chest, mergeGeometries([
    sub(bandGeometry(0.112, 0.104, 0.054, 28).translate(0, yCh(1.5), 0.002), 0),
    sub(bandGeometry(0.132, 0.12, 0.048, 28).translate(0, yCh(1.466), 0.004), 1),
  ]), M.coat);
}

// ---------------------------------------------------------------- arms: wide draped deep-black reaper sleeves
function buildArms(ctx) {
  const { arms, sword, M, DIM, BODY, mesh } = ctx;
  const [ua0, ua1] = BODY.upperArm, [fa0, fa1] = BODY.foreArm, HK = BODY.hand;

  // Bare hand gripping the scythe shaft
  {
    const F = gripFist(HK);
    mesh(sword, mergeGeometries([F.fingers, F.thumb, F.ridge]), M.skin);
  }

  for (const side of [-1, 1]) {
    const R = side < 0;
    const { upper, fore } = arms[R ? 'R' : 'L'];

    // Full, clean deep-black upper sleeve
    mesh(upper, mergeGeometries([
      sub(limb({ length: DIM.upperArm, r0: ua0 + 0.014, r1: ua1 + 0.024, bulge: 0.008, radial: 18, rings: 8 }), 1),
      sub(ell(BODY.deltoid[0] + 0.012, BODY.deltoid[1] + 0.008, BODY.deltoid[2] + 0.012, 16, 10).translate(side * 0.008, -0.018, 0), 1),
      sub(ell(ua1 + 0.026, ua1 + 0.02, ua1 + 0.026, 14, 10).translate(0, -DIM.upperArm, -0.004), 1),
    ]), M.coat);

    // Oversized, cleanly draped bell reaper sleeve reaching down to the wrist
    const cuffLen = DIM.foreArm - 0.018;
    const sleeveBell = foldLines(
      sub(shellGeometry([
        { y: 0.008, rx: ua1 + 0.024, rz: ua1 + 0.024 },
        { y: -cuffLen * 0.45, rx: fa0 + 0.028, rz: fa0 + 0.034, cz: -0.008 },
        { y: -cuffLen * 0.85, rx: fa1 + (R ? 0.045 : 0.068), rz: fa1 + (R ? 0.052 : 0.082), cz: -0.018 },
        { y: -cuffLen, rx: fa1 + (R ? 0.056 : 0.088), rz: fa1 + (R ? 0.065 : 0.104), cz: -0.026 },
      ], { sub: 4, cols: 28 }), 1),
      (x, y, z) => 0.18 * Math.sin(Math.atan2(x, z) * 8),
    );
    mesh(fore, sleeveBell, M.coat);
    mesh(fore, sleeveBell, M.lining);

    if (R) {
      mesh(fore, mergeGeometries([
        limb({ length: 0.05, r0: fa1 - 0.006, r1: fa1 - 0.004, radial: 10, rings: 2, capSegs: 1 }).translate(0, -DIM.foreArm + 0.07, 0),
        ell(0.034 * HK, 0.04 * HK, 0.042 * HK, 12, 8).translate(0, -DIM.foreArm + 0.022, 0.004),
      ]), M.skin);
    }
  }
  return buildFreeHand(ctx);
}

// ---------------------------------------------------------------- waist: clean oversized ground-flowing black dress
/** Six clean, full-length panels (~0.91 m total drop from waist) that touch and sweep smoothly
 *  along the ground like an oversized Grim Reaper robe—graceful and clean, never bulky. */
export const GRIM_PANELS = [
  { az: 0.5, w: [0.19, 0.28, 0.39], len: [0.45, 0.45], strips: [], fork: [], out: 0.014, flare: 0.24, edge: -1, skew: 1.0, slant: 0.035, hemFrom: 0.92 },
  { az: -0.5, w: [0.19, 0.28, 0.39], len: [0.45, 0.45], strips: [], fork: [], out: 0.014, flare: 0.24, edge: 1, skew: -1.0, slant: 0.035, hemFrom: 0.92 },
  { az: 1.55, w: [0.18, 0.27, 0.4], len: [0.46, 0.46], strips: [], fork: [], out: 0.012, flare: 0.34, hemFrom: 0.92 },
  { az: -1.55, w: [0.18, 0.27, 0.4], len: [0.46, 0.46], strips: [], fork: [], out: 0.012, flare: 0.34, hemFrom: 0.92 },
  { az: 2.55, w: [0.23, 0.34, 0.47], len: [0.47, 0.47], strips: [], fork: [], out: 0.018, flare: 0.3, edge: 1, skew: -1.3, slant: 0.05, hemFrom: 0.92 },
  { az: -2.55, w: [0.23, 0.34, 0.47], len: [0.47, 0.47], strips: [], fork: [], out: 0.018, flare: 0.3, edge: -1, skew: 1.3, slant: 0.05, hemFrom: 0.92 },
];
const buildSkirt = (ctx) => panelSkirt(ctx, GRIM_PANELS, { seed: 404 });

// ---------------------------------------------------------------- back: clean oversized ground-touching cloak
function buildCloak({ chest, arms, M, REST, mesh, joint }) {
  const yCh = (h) => h - REST.chest;

  // Clean, smooth deep-black shoulder mantle draping neatly over both shoulders
  {
    const rings = [
      { y: yCh(1.365), rx: 0.285, rz: 0.21, cz: -0.022, gap: 0.038 },
      { y: yCh(1.42), rx: 0.262, rz: 0.19, cz: -0.016, gap: 0.035 },
      { y: yCh(1.472), rx: 0.205, rz: 0.15, cz: -0.008, gap: 0.03 },
      { y: yCh(1.508), rx: 0.122, rz: 0.106, cz: 0.002, gap: 0.024 },
    ];
    const g = foldLines(
      sub(shellGeometry(rings, { sub: 3, cols: 36 }), 1),
      (x, y, z) => 0.18 * Math.sin(Math.atan2(x, z) * 12),
    );
    mesh(chest, g, M.coat);
    mesh(chest, g, M.lining);
    mesh(chest, place(ring(0.016, 0.016, 0.005, 16), 0, yCh(1.482), 0.126, Math.PI / 2, 0, 0), M.trim);
  }

  const streamers = [];
  HERMIT_SHEETS.forEach((d, i) => {
    const parent = d.on === 'armL' ? arms.L.upper : d.on === 'armR' ? arms.R.upper : chest;
    const base = joint(parent, ...d.at);
    base.rotation.y = d.ry;
    const [w0, w1, w2] = d.w, [L0, L1] = d.len;
    const nF = Math.max(1, Math.round(w2 / 0.11)) + 0.5, ph = i * 1.9 + 0.4;
    const wAt = (dd) => (dd < L0 ? lerp(w0, w1, dd / L0) : lerp(w1, w2, Math.min(1, (dd - L0) / L1)));
    const pleat = (d0) => (x, y, z, u, gy) => {
      const dd = d0 - gy, w = wAt(dd);
      const f = Math.PI * 2 * nF * (u / w + 0.5 + 0.04 * Math.sin(dd * 6 + i * 1.7)) + ph + Math.PI;
      return 0.5 + 0.55 * (Math.sin(f) + 0.25 * Math.sin(f * 2.2 + 1.5)) - 0.85 * Math.max(0, 1 - dd / 0.16);
    };

    const s0 = joint(base);
    const g0 = foldLines(skirtSheet(L0, w0, w1, d.wrap, 0.22, 0, d.seed, [0.004, 0.016, nF, ph]), pleat(0));
    mesh(s0, g0, M.coat);
    mesh(s0, g0, M.lining);

    const s1 = joint(s0, 0, -L0, 0);
    const R1 = d.wrap + 0.22 * L0;
    const fold = [0.016, 0.036, nF, ph];

    // Clean, continuous deep-black lower drape all the way to the ground (no jagged pale rags)
    const g1 = foldLines(skirtSheet(L1, w1, w2, R1, 0.24, 0.03, d.seed + 7, fold, 0, 1), pleat(L0));
    mesh(s1, g1, M.coat);
    mesh(s1, g1, M.lining);

    // Optional strips preserved cleanly if ever customized
    const n = d.strips.length, R2 = R1 + 0.24 * L1, wr = w2 / Math.max(1, n);
    for (let k = 0; k < n; k++) {
      const u = ((k + 0.5) / n - 0.5) * w2 + sheetOffset(w2, w0, 0), a = u / R2;
      const sw = Math.max(0.06, wr * 1.2);
      const m = mesh(s1, foldLines(tatterStrip(d.strips[k], sw, { fork: !!d.fork[k], curl: 0.18, seed: 500 + d.seed * 13 + k * 7 }), ribbonCrease(sw, i * 2.7 + k * 1.3)), M.coat, Math.sin(a) * R2, -L1 + 0.012, (Math.cos(a) - 1) * R2);
      m.rotation.y = a;
    }

    streamers.push({
      segs: [s0, s1], len: d.len, out: d.out, lag: d.lag ?? HERMIT_LAG, max: HERMIT_MAX,
      w: d.w, arm: d.on === 'armR' ? 1 : d.on === 'armL' ? 2 : 0, wrap: d.wrap,
    });
  });
  return { streamers };
}

// ---------------------------------------------------------------- weapon: Grim Reaper Curved Scythe (Blue Glow)
/** Tall (~2.14 m) Grim Reaper scythe: sleek fluted black polearm shaft, sculpted gothic iron
 *  head-collar, and a long sweeping curved crescent blade whose cutting edge glows vivid blue. */
function buildScythe({ sword, M, mesh }) {
  // Long slender obsidian-black shaft (y = -1.16 -> +0.96)
  const lowerShaft = foldLines(
    limb({ length: 1.16, r0: 0.017, r1: 0.013, radial: 16, rings: 12 }),
    (x, y, z) => 0.18 * Math.sin(y * 32 + Math.atan2(x, z) * 2),
  );
  const upperShaft = foldLines(
    limb({ length: 0.96, r0: 0.017, r1: 0.02, radial: 16, rings: 12 }).rotateX(Math.PI),
    (x, y, z) => 0.18 * Math.sin(y * 32 + Math.atan2(x, z) * 2),
  );
  mesh(sword, mergeGeometries([lowerShaft, upperShaft]), M.leather);

  // Dark forged-iron fittings: bottom counter-spike, grip rings, top gothic collar & counter-horn
  const fittings = [
    limb({ length: 0.16, r0: 0.015, r1: 0.003, radial: 12, rings: 4 }).translate(0, -1.08, 0),
    bandGeometry(0.022, 0.022, 0.018, 16).translate(0, 0.095, 0),
    bandGeometry(0.022, 0.022, 0.018, 16).translate(0, -0.095, 0),
    bandGeometry(0.023, 0.023, 0.014, 16).translate(0, 0.48, 0),
    // Sculpted head collar housing the curved blade root (y = 0.85 -> 1.01)
    shellGeometry([
      { y: 0.85, rx: 0.022, rz: 0.024 },
      { y: 0.91, rx: 0.032, rz: 0.044, cz: 0.01 },
      { y: 0.97, rx: 0.028, rz: 0.048, cz: 0.016 },
      { y: 1.01, rx: 0.014, rz: 0.024, cz: 0.006 },
    ], { sub: 2, cols: 20 }),
    // Sharp upper pole-finial spire & rear counter-spike balancing the scythe silhouette
    wedge(0.18, 0.022, [0, 0.98, 0.005], [0, 0.96, -0.22], [0, 0, 1], 0.14),
    wedge(0.16, 0.02, [0, 0.95, -0.02], [0, 0.25, -0.96], [0, 0, 1], 0.16),
  ];
  mesh(sword, mergeGeometries(fittings), M.trim);

  // ---- LONG SWEPT CURVED SCYTHE BLADE + GLOWING BLUE CUTTING EDGE ----
  // Parametric crescent arc curving forward (+Z) and sweeping gracefully downward (-Y) to a razor tip
  const N = 18;
  const pt = (u) => [
    0.955 + 0.075 * Math.sin(u * Math.PI * 0.72) - 0.36 * u * u, // y
    0.03 + 0.76 * Math.sin(u * 1.44),                            // z
  ];

  const darkSpine = [];
  const blueGlowEdge = [];
  const blueAura = [];

  for (let i = 0; i < N; i++) {
    const u0 = i / N, u1 = (i + 1) / N, um = (u0 + u1) * 0.5;
    const [y0, z0] = pt(u0);
    const [y1, z1] = pt(u1);
    const dy = y1 - y0, dz = z1 - z0;
    const segLen = Math.hypot(dy, dz) + 0.008; // slight overlap keeps the arc watertight
    const rx = -Math.atan2(dy, dz);
    const ym = (y0 + y1) * 0.5, zm = (z0 + z1) * 0.5;
    // Inward concave normal pointing toward the razor edge
    const ny = -dz / Math.hypot(dy, dz), nz = dy / Math.hypot(dy, dz);

    // Smooth blade taper: widest near the collar, narrowing into a lethal needle tip
    const width = 0.095 * Math.pow(1 - um * 0.88, 0.78);
    const spineW = width * 0.54;
    const edgeW = width * 0.52;
    const thick = 0.015 * (1 - um * 0.72) + 0.003;

    // 1. Dark forged-steel upper spine of the curved scythe
    darkSpine.push(
      boxGeometry(thick, spineW, segLen, 0, ym, zm, rx, 0, 0),
    );

    // 2. Intense glowing spectral-blue razor cutting edge along the entire inner curve (`M.gem`)
    const edgeOffset = spineW * 0.5 + edgeW * 0.42;
    blueGlowEdge.push(
      boxGeometry(thick * 0.62, edgeW, segLen + 0.004, 0, ym + ny * edgeOffset, zm + nz * edgeOffset, rx, 0, 0),
    );

    // 3. Soft glowing blue light-sheen flanking the blade edge (`M.facing`)
    const auraOffset = spineW * 0.5 + edgeW * 0.78;
    blueAura.push(
      boxGeometry(thick * 0.34, edgeW * 0.65, segLen, 0, ym + ny * auraOffset, zm + nz * auraOffset, rx, 0, 0),
    );
  }

  // Razor-sharp glowing blue scythe tip & floating blue soul-ember at the collar socket
  const [ty, tz] = pt(1);
  const [py, pz] = pt(0.92);
  const tdy = ty - py, tdz = tz - pz;
  const tLen = Math.hypot(tdy, tdz) || 1;
  blueGlowEdge.push(
    wedge(0.11, 0.022, [0, ty, tz], [0, tdy / tLen, tdz / tLen], [1, 0, 0], 0.14),
  );
  blueAura.push(
    ell(0.022, 0.028, 0.022, 12, 8).translate(0, 0.94, 0.045),
    place(ring(0.042, 0.042, 0.005, 18), 0, 0.94, 0.045, 0.4, 0, 0.4),
  );

  mesh(sword, mergeGeometries(darkSpine), M.shirt);
  const gem = mesh(sword, mergeGeometries(blueGlowEdge), M.gem);
  mesh(sword, mergeGeometries(blueAura), M.facing);

  return { gem };
}

export const HERMIT_ITEMS = [
  { id: 'hermit.hood', slot: 'head', name: 'Grim Reaper Cowl', hair: ['cap'], shadowsFace: true, build: buildHood },
  { id: 'hermit.tunic', slot: 'chest', name: 'Reaper Shroud Robe', build: buildTunic },
  { id: 'hermit.arms', slot: 'arms', name: 'Wide Reaper Sleeves', build: buildArms },
  { id: 'hermit.skirt', slot: 'waist', name: 'Ground-Flowing Reaper Dress', build: buildSkirt },
  { id: 'hermit.cloak', slot: 'back', name: 'Floor-Sweeping Shroud', build: buildCloak },
  { id: 'hermit.scythe', slot: 'weapon', name: 'Spectral Blue Scythe', build: buildScythe },
];

////////** Full Grim Reaper loadout (wire into `gear/index.js` or `gear/looks.js` to equip the dress & scythe). */
export const HERMIT_LOADOUT = Object.freeze({
  head: 'hermit.hood', chest: 'hermit.tunic', shoulders: null, arms: 'hermit.arms',
  legs: 'wanderer.legs', waist: 'hermit.skirt', back: 'hermit.cloak', weapon: 'hermit.scythe',
});

/** Clean deep-black cloth with subtle dark-slate edge definition and bright spectral-blue
 *  self-lit glow along the curved scythe blade (`gem` = ice-blue core, `facing` = blue aura). */
export const HERMIT_TINT = {
  coat: { fill: [0.024, 0.026, 0.034] },       // clean deep void-black dress, hood & cloak
  lining: { fill: [0.016, 0.024, 0.038] },     // shadowed midnight-blue inner folds
  hem: { fill: [0.032, 0.042, 0.06] },         // clean deep-black hem with subtle edge read
  piping: { fill: [0.09, 0.14, 0.22] },        // crisp dark-steel hood rim definition
  shirt: { fill: [0.09, 0.11, 0.15] },         // dark forged steel scythe spine
  pants: { fill: [0.02, 0.022, 0.028] },       // dark boots hidden beneath the floor dress
  trim: { fill: [0.22, 0.25, 0.32] },          // muted weathered iron scythe collar & clasp
  leather: { fill: [0.04, 0.042, 0.05] },      // obsidian-black scythe shaft
  facing: { fill: [0.12, 0.56, 1.0], ink: [0.35, 1.15, 2.0], inkGlow: 0.9, glowK: 1.0 },   // blue blade aura
  gem: { fill: [0.42, 0.85, 1.0], ink: [0.85, 1.65, 2.35], inkGlow: 1.0, glowK: 1.0 },     // bright blue glowing edge
};
function buildScythe({ sword, M, mesh }) {
  const shaft = mergeGeometries([
    limb({ length: 1.16, r0: 0.017, r1: 0.013, radial: 14, rings: 8 }),
    limb({ length: 0.96, r0: 0.017, r1: 0.02, radial: 14, rings: 8 }).rotateX(Math.PI),
  ]);
  mesh(sword, shaft, M.leather);

  const fittings = mergeGeometries([
    limb({ length: 0.16, r0: 0.015, r1: 0.003, radial: 10, rings: 3 }).translate(0, -1.08, 0),
    bandGeometry(0.022, 0.022, 0.018, 14).translate(0, 0.095, 0),
    bandGeometry(0.022, 0.022, 0.018, 14).translate(0, -0.095, 0),
    bandGeometry(0.026, 0.026, 0.08, 16).translate(0, 0.92, 0.01),
    boxGeometry(0.018, 0.14, 0.018, 0, 1.03, 0, 0.15, 0, 0),
  ]);
  mesh(sword, fittings, M.trim);

  const N = 16;
  const pt = (u) => [
    0.955 + 0.075 * Math.sin(u * Math.PI * 0.72) - 0.36 * u * u,
    0.03 + 0.76 * Math.sin(u * 1.44),
  ];

  const spine = [], glowEdge = [], aura = [];
  for (let i = 0; i < N; i++) {
    const u0 = i / N, u1 = (i + 1) / N, um = (u0 + u1) * 0.5;
    const [y0, z0] = pt(u0), [y1, z1] = pt(u1);
    const dy = y1 - y0, dz = z1 - z0;
    const segLen = Math.hypot(dy, dz) + 0.01;
    const rx = -Math.atan2(dy, dz);
    const ym = (y0 + y1) * 0.5, zm = (z0 + z1) * 0.5;
    const len = Math.hypot(dy, dz) || 1;
    const ny = -dz / len, nz = dy / len;

    const width = 0.095 * Math.pow(1 - um * 0.88, 0.78);
    const spineW = width * 0.54, edgeW = width * 0.52;
    const thick = 0.015 * (1 - um * 0.72) + 0.003;

    spine.push(boxGeometry(thick, spineW, segLen, 0, ym, zm, rx, 0, 0));
    glowEdge.push(boxGeometry(thick * 0.65, edgeW, segLen + 0.004, 0, ym + ny * (spineW * 0.5 + edgeW * 0.42), zm + nz * (spineW * 0.5 + edgeW * 0.42), rx, 0, 0));
    aura.push(boxGeometry(thick * 0.36, edgeW * 0.65, segLen, 0, ym + ny * (spineW * 0.5 + edgeW * 0.78), zm + nz * (spineW * 0.5 + edgeW * 0.78), rx, 0, 0));
  }

  const [ty, tz] = pt(1);
  glowEdge.push(boxGeometry(0.012, 0.025, 0.11, 0, ty - 0.04, tz + 0.03, 0.45, 0, 0));
  aura.push(ellipsoidGeometry(0.022, 0.028, 0.022, { widthSegs: 10, heightSegs: 8 }).translate(0, 0.94, 0.045));

  mesh(sword, mergeGeometries(spine), M.shirt);
  const gem = mesh(sword, mergeGeometries(glowEdge), M.gem);
  mesh(sword, mergeGeometries(aura), M.facing);
  return { gem };
}
