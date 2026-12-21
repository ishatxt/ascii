import * as THREE from 'three';
import { FLAG } from '../../render/materials.js';
import { range, hash2, fbm2 } from '../../core/rng.js';
import { TAU } from '../../core/math.js';
import { prep, lumpy, paint, mul, BARK } from '../forest.js';

// i++ foliage: procedural ASCII trees and timber props, all drawn through the set's
// createAsciiObjectMaterial (paint() bakes aCol/aFlag/aSway/aAO). The caller merges every returned
// geometry into ONE static mesh, so the whole forest costs a single draw call.

// Foliage palettes (linear albedo, pre-light).
export const DARK_PINE = [
  [0.055, 0.115, 0.105],
  [0.048, 0.095, 0.118],
  [0.068, 0.128, 0.098],
];
export const TWILIGHT_PINE = [
  [0.08, 0.14, 0.13],
  [0.10, 0.13, 0.14],
];
export const AUTUMN_LEAF = [
  [0.44, 0.31, 0.06], // sunlit gold
  [0.46, 0.19, 0.04], // burnt orange
  [0.40, 0.08, 0.05], // deep autumn crimson
  [0.38, 0.17, 0.06], // warm copper
  [0.48, 0.27, 0.05], // amber maple
];
export const BIRCH_LEAF = [
  [0.46, 0.37, 0.08], // bright lemon-gold
  [0.42, 0.32, 0.07],
];
export const AUTUMN_BARK = [0.16, 0.11, 0.08];
export const BIRCH_BARK = [0.28, 0.27, 0.25];

/** Dark storm pine: a narrow trunk and four heavy, swaying cone tiers (deep teal-black needles). */
export function buildDarkPine(rng, x, z, s, palette = DARK_PINE) {
  const parts = [];
  const trunkH = 2.3 * s;
  const trunk = prep(new THREE.CylinderGeometry(0.12 * s, 0.32 * s, trunkH + 1.6 * s, 6, 2));
  trunk.translate(0, (trunkH + 1.6 * s) / 2, 0);
  paint(trunk, { col: mul(BARK, 0.7), flag: FLAG.STONE, sway: 0.05, ao: 0.55 });
  parts.push(trunk);

  const tiers = 4;
  const col = palette[Math.floor(rng() * palette.length)];
  const seed = rng() * 50;
  const top = trunkH + tiers * 1.55 * s + 1.0 * s;
  for (let t = 0; t < tiers; t++) {
    const r = (2.15 - t * 0.42) * s;
    const h = 2.55 * s;
    const cone = prep(new THREE.ConeGeometry(r, h, 8, 2, true));
    cone.rotateY(rng() * TAU);
    const y0 = trunkH + t * 1.55 * s;
    cone.translate(0, y0 + h / 2, 0);
    lumpy(cone, r * 0.30, 1.55 / s, seed + t, new THREE.Vector3(0, y0 + h / 2, 0));
    paint(cone, {
      col: (px, py, pz) => mul(col, 0.62 + 0.58 * fbm2(px * 1.15 + seed, pz * 1.15 + py, 2)),
      flag: FLAG.LEAF,
      sway: (px, py) => 0.35 + 0.75 * (py / top),
      ao: (px, py, pz, nx, ny) => (0.45 + 0.55 * Math.max(0, ny * 0.5 + 0.5)) * (0.55 + 0.45 * ((py - y0) / h)),
    });
    parts.push(cone);
  }
  for (const g of parts) g.translate(x, 0, z);
  return parts;
}

/** Twilight pine: taller, slimmer, five lighter tiers (the mist transition zone). */
export function buildTwilightPine(rng, x, z, s, palette = TWILIGHT_PINE) {
  const parts = [];
  const trunkH = 2.6 * s;
  const trunk = prep(new THREE.CylinderGeometry(0.11 * s, 0.29 * s, trunkH + 1.5 * s, 6, 2));
  trunk.translate(0, (trunkH + 1.5 * s) / 2, 0);
  paint(trunk, { col: mul(BARK, 0.72), flag: FLAG.STONE, sway: 0.05, ao: 0.55 });
  parts.push(trunk);

  const tiers = 5;
  const col = palette[Math.floor(rng() * palette.length)];
  const seed = rng() * 50;
  const top = trunkH + tiers * 1.35 * s + 0.9 * s;
  for (let t = 0; t < tiers; t++) {
    const r = (1.85 - t * 0.30) * s;
    const h = 2.15 * s;
    const cone = prep(new THREE.ConeGeometry(r, h, 7, 2, true));
    cone.rotateY(rng() * TAU);
    const y0 = trunkH + t * 1.32 * s;
    cone.translate(0, y0 + h / 2, 0);
    lumpy(cone, r * 0.26, 1.7 / s, seed + t * 1.7, new THREE.Vector3(0, y0 + h / 2, 0));
    paint(cone, {
      col: (px, py, pz) => mul(col, 0.64 + 0.52 * fbm2(px * 1.2 + seed, pz * 1.2 + py, 2)),
      flag: FLAG.LEAF,
      sway: (px, py) => 0.4 + 0.8 * (py / top),
      ao: (px, py, pz, nx, ny) => (0.48 + 0.52 * Math.max(0, ny * 0.5 + 0.5)) * (0.6 + 0.4 * ((py - y0) / h)),
    });
    parts.push(cone);
  }
  for (const g of parts) g.translate(x, 0, z);
  return parts;
}

/** Autumn oak: leaning trunk and a lumpy crown of gold, burnt-orange and crimson leaf blobs. */
export function buildAutumnOak(rng, x, z, s) {
  const parts = [];
  const lean = new THREE.Vector2(range(rng, -0.1, 0.1), range(rng, -0.1, 0.1));
  const trunkH = range(rng, 3.1, 4.3) * s;
  const trunk = prep(new THREE.CylinderGeometry(0.18 * s, 0.40 * s, trunkH, 7, 3));
  trunk.translate(0, trunkH / 2, 0);
  {
    const p = trunk.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      p.setX(i, p.getX(i) + lean.x * y);
      p.setZ(i, p.getZ(i) + lean.y * y);
    }
  }
  paint(trunk, {
    col: (px, py) => mul(AUTUMN_BARK, 0.78 + 0.45 * hash2(px * 9 + x, py * 5 + z)),
    flag: FLAG.STONE,
    sway: (px, py) => (py / trunkH) * 0.12,
    ao: (px, py) => 0.6 + 0.4 * Math.min(1, py / trunkH),
  });
  parts.push(trunk);

  const cTop = new THREE.Vector3(lean.x * trunkH, trunkH + 1.0 * s, lean.y * trunkH);
  const nBlobs = 4 + Math.floor(rng() * 3);
  const leafA = AUTUMN_LEAF[Math.floor(rng() * AUTUMN_LEAF.length)];
  const leafB = AUTUMN_LEAF[Math.floor(rng() * AUTUMN_LEAF.length)];
  const canopyBottom = trunkH - 0.6 * s;
  const canopyTop = trunkH + 3.6 * s;
  const seed = rng() * 100;

  for (let b = 0; b < nBlobs; b++) {
    const r = range(rng, 1.35, 2.25) * s;
    const ico = prep(new THREE.IcosahedronGeometry(r, 1));
    const a = (b / nBlobs) * TAU + rng() * 0.8;
    const d = b === 0 ? 0 : range(rng, 0.85, 1.8) * s;
    const off = new THREE.Vector3(
      Math.cos(a) * d,
      range(rng, -0.45, 0.85) * s + (b === 0 ? 0.75 * s : 0),
      Math.sin(a) * d,
    );
    ico.scale(1, 0.82, 1);
    lumpy(ico, r * 0.36, 1.2 / s, seed + b);
    ico.translate(cTop.x + off.x, cTop.y + off.y, cTop.z + off.z);
    paint(ico, {
      col: (px, py, pz) => {
        const n = fbm2(px * 0.85 + seed, pz * 0.85 - py * 0.45, 2);
        const mixK = Math.max(0, Math.min(1, n));
        const base = [
          leafA[0] + (leafB[0] - leafA[0]) * mixK,
          leafA[1] + (leafB[1] - leafA[1]) * mixK,
          leafA[2] + (leafB[2] - leafA[2]) * mixK,
        ];
        return mul(base, 0.80 + 0.46 * n);
      },
      flag: FLAG.LEAF,
      sway: (px, py) => 0.55 + 0.6 * Math.max(0, (py - canopyBottom) / (canopyTop - canopyBottom)),
      ao: (px, py) => 0.64 + 0.36 * Math.max(0, Math.min(1, (py - canopyBottom) / (canopyTop - canopyBottom))),
    });
    parts.push(ico);
  }
  for (const g of parts) g.translate(x, 0, z);
  return parts;
}

/** Silver birch: white bark with dark lenticel bands and a light lemon-gold crown. */
export function buildSilverBirch(rng, x, z, s) {
  const parts = [];
  const trunkH = range(rng, 4.2, 5.6) * s;
  const trunk = prep(new THREE.CylinderGeometry(0.11 * s, 0.22 * s, trunkH, 6, 3));
  trunk.translate(0, trunkH / 2, 0);
  paint(trunk, {
    col: (px, py) => {
      const band = hash2(Math.floor(py * 4.5), x + z) > 0.74 ? 0.32 : 1.0;
      return mul(BIRCH_BARK, band * (0.85 + 0.25 * hash2(px * 7, py * 3)));
    },
    flag: FLAG.STONE,
    sway: (px, py) => (py / trunkH) * 0.16,
    ao: (px, py) => 0.65 + 0.35 * Math.min(1, py / trunkH),
  });
  parts.push(trunk);

  const leaf = BIRCH_LEAF[Math.floor(rng() * BIRCH_LEAF.length)];
  const seed = rng() * 100;
  for (let b = 0; b < 4; b++) {
    const r = range(rng, 1.15, 1.8) * s;
    const ico = prep(new THREE.IcosahedronGeometry(r, 1));
    const a = (b / 4) * TAU + rng() * 0.7;
    const d = b === 0 ? 0 : range(rng, 0.7, 1.3) * s;
    ico.scale(1, 0.9, 1);
    lumpy(ico, r * 0.32, 1.3 / s, seed + b);
    ico.translate(Math.cos(a) * d, trunkH + range(rng, -0.4, 0.9) * s, Math.sin(a) * d);
    paint(ico, {
      col: (px, py, pz) => mul(leaf, 0.8 + 0.42 * fbm2(px * 0.9 + seed, pz * 0.9, 2)),
      flag: FLAG.LEAF,
      sway: 0.95,
      ao: 0.78,
    });
    parts.push(ico);
  }
  for (const g of parts) g.translate(x, 0, z);
  return parts;
}

/** Trail lantern post: timber post, arm and a glowing glyph cage (tone picks the glass colour). */
export function buildLanternPost(rng, x, z, yaw, tone) {
  const parts = [];
  const warm = tone === 'morning';
  const woodCol = warm ? [0.18, 0.13, 0.09] : [0.11, 0.10, 0.10];
  const post = prep(new THREE.CylinderGeometry(0.07, 0.11, 2.75, 5, 1));
  post.translate(0, 1.375, 0);
  paint(post, { col: woodCol, flag: FLAG.STONE, sway: 0.03, ao: 0.75 });
  parts.push(post);

  const arm = prep(new THREE.BoxGeometry(0.85, 0.09, 0.09));
  arm.translate(0.32, 2.58, 0);
  paint(arm, { col: woodCol, flag: FLAG.STONE, sway: 0.04, ao: 0.8 });
  parts.push(arm);

  const cageCol = tone === 'morning'
    ? [0.85, 0.65, 0.25]
    : tone === 'twilight'
      ? [0.55, 0.62, 0.85]
      : tone === 'bog'
        ? [0.16, 0.86, 0.62]
        : [0.28, 0.78, 1.0];
  const lantern = prep(new THREE.BoxGeometry(0.24, 0.34, 0.24));
  lantern.translate(0.68, 2.30, 0);
  paint(lantern, { col: cageCol, flag: FLAG.STONE, sway: 0.08, ao: 1.0 });
  parts.push(lantern);

  // a small peaked cap over the cage
  const cap = prep(new THREE.ConeGeometry(0.20, 0.16, 4, 1));
  cap.rotateY(Math.PI * 0.25);
  cap.translate(0.68, 2.56, 0);
  paint(cap, { col: woodCol, flag: FLAG.STONE, sway: 0.06, ao: 0.8 });
  parts.push(cap);

  for (const g of parts) {
    g.rotateY(yaw);
    g.translate(x, 0, z);
  }
  return parts;
}

/** A fallen mossy trunk lying on the ground (paint attrs, merged with the trees mesh). */
export function buildFallenLog(rng, x, z, len = 3.4, yaw = 0) {
  const log = prep(new THREE.CylinderGeometry(0.20, 0.28, len, 7, 2));
  log.rotateZ(Math.PI / 2); // lie along local x
  lumpy(log, 0.10, 2.0, rng() * 99);
  log.rotateY(yaw);
  log.translate(x, 0.24, z);
  paint(log, {
    col: (px, py, pz) => mul(AUTUMN_BARK, 0.62 + 0.42 * fbm2(px * 1.3, pz * 1.3 + py, 2)),
    flag: FLAG.STONE,
    sway: 0.02,
    ao: (px, py) => 0.58 + 0.42 * Math.min(1, py / 0.5),
  });
  return log;
}

export const CYPRESS_EMERALD = [
  [0.032, 0.135, 0.088],
  [0.028, 0.118, 0.082],
  [0.042, 0.155, 0.098],
];

/** Tall slender Mediterranean/gothic cypress tree (Zone 1 Cypress Ridge) casting sharp diagonal shadows. */
export function buildCypressTree(rng, x, z, s = 1.0, palette = CYPRESS_EMERALD) {
  const parts = [];
  const trunkH = 1.9 * s;
  const trunk = prep(new THREE.CylinderGeometry(0.11 * s, 0.23 * s, trunkH + 1.2 * s, 6, 2));
  trunk.translate(0, (trunkH + 1.2 * s) / 2, 0);
  paint(trunk, { col: mul(BARK, 0.62), flag: FLAG.STONE, sway: 0.03, ao: 0.48 });
  parts.push(trunk);

  const col = palette[Math.floor(rng() * palette.length)];
  const seed = rng() * 70;
  const tiers = 6;
  const top = trunkH + tiers * 1.45 * s + 1.8 * s;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    // Tapered columnar flame silhouette (thickest just above the base, needle tip on top)
    const r = (0.98 * (1 - f * 0.66) + Math.sin(f * Math.PI) * 0.22) * s;
    const h = (2.6 - f * 0.5) * s;
    const cone = prep(new THREE.ConeGeometry(r, h, 8, 2, true));
    cone.rotateY(rng() * TAU);
    const y0 = trunkH + t * 1.38 * s;
    cone.translate(0, y0 + h * 0.5, 0);
    lumpy(cone, r * 0.24, 2.1 / s, seed + t * 1.3, new THREE.Vector3(0, y0 + h * 0.5, 0));
    paint(cone, {
      col: (px, py, pz) => mul(col, 0.52 + 0.66 * fbm2(px * 1.6 + seed, pz * 1.6 + py * 0.8, 2)),
      flag: FLAG.LEAF,
      sway: (px, py) => 0.18 + 0.68 * Math.pow(py / top, 1.3),
      ao: (px, py, pz, nx, ny) => (0.38 + 0.62 * Math.max(0, ny * 0.5 + 0.5)) * (0.48 + 0.52 * ((py - y0) / h)),
    });
    parts.push(cone);
  }
  for (const g of parts) g.translate(x, 0, z);
  return parts;
}

/** Towering stark vertical bark trunk with sparse dead boughs (Zone 6 Haunted Timberline). */
export function buildHauntedTrunk(rng, x, z, s = 1.0) {
  const parts = [];
  const h = (11.5 + rng() * 4.5) * s;
  const r0 = (0.28 + rng() * 0.14) * s;
  const trunk = prep(new THREE.CylinderGeometry(r0 * 0.52, r0 * 1.18, h, 7, 5));
  trunk.translate(0, h * 0.5, 0);
  lumpy(trunk, 0.10 * s, 1.15, rng() * 99, new THREE.Vector3(0, h * 0.5, 0));
  paint(trunk, {
    col: (px, py, pz) => {
      const n = 0.45 + 0.55 * fbm2(px * 2.1, py * 0.7 + pz * 2.1, 2);
      return [0.16 * n, 0.17 * n, 0.19 * n];
    },
    flag: FLAG.STONE,
    sway: (px, py) => 0.04 * (py / h),
    ao: (px, py) => 0.42 + 0.58 * Math.min(1, py / 4.0),
  });
  parts.push(trunk);

  // 2–3 stark high snapped limbs
  const nLimbs = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < nLimbs; i++) {
    const lh = (1.6 + rng() * 2.2) * s;
    const ly = h * (0.36 + rng() * 0.42);
    const limb = prep(new THREE.CylinderGeometry(0.03 * s, 0.10 * s, lh, 5, 1));
    limb.rotateZ(range(rng, 0.7, 1.25) * (i % 2 === 0 ? 1 : -1));
    limb.rotateY(rng() * TAU);
    limb.translate(0, ly, 0);
    paint(limb, { col: [0.11, 0.12, 0.14], flag: FLAG.STONE, sway: 0.05, ao: 0.6 });
    parts.push(limb);
  }
  for (const g of parts) g.translate(x, 0, z);
  return parts;
}
