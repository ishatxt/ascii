import * as THREE from 'three';
import { range, fbm2, hash2 } from '../../core/rng.js';
import { TAU } from '../../core/math.js';
import { prep, lumpy, carve, slabGeometry, mul, STONE } from '../forest.js';

// i++ carved-glyph stone architecture: every structure is built from CarvedGlyph geometries
// (carve() bakes aCol/aAO/aMoss/aInk/aEdge) and merged into ONE stone mesh by the caller.
// Each upright structure registers its own exact circles through `colliders.add(...)`.

export const OBSIDIAN_STONE = [0.085, 0.09, 0.125];
export const WARM_STONE = [0.21, 0.20, 0.18];

const warmTint = (px, py, pz, base = WARM_STONE, k = 1) => {
  const n = 0.72 + 0.52 * fbm2(px * 1.4 + 3.3, pz * 1.4 + py, 2);
  return [base[0] * n + 0.045 * k, base[1] * n + 0.028 * k, base[2] * n + 0.006 * k];
};

/**
 * A stone gateway arch / cloister arch across a trail: two posts and a lintel (or a broken
 * stub). `yaw` is the rotation about Y; the posts stand at local x = ±span/2, so a walker passes
 * through along local z. The two post colliders are registered here (radius `colliderR`).
 * Clear walkable gap between the two post colliders = span - 2 * colliderR.
 */
export function buildRuinedArch(rng, x, z, {
  yaw = 0, span = 6.2, h = 4.8, broken = false, warm = false,
  postW = 0.95, postD = 0.85, colliderR = 0.62,
} = {}, colliders) {
  const parts = [];
  const baseCol = warm ? WARM_STONE : STONE;
  const half = span * 0.5;

  const makeBox = (w, bh, d, lx, ly, lz, seedOff) => {
    const g = prep(new THREE.BoxGeometry(w, bh, d, 2, 3, 2));
    g.translate(lx, ly + bh * 0.5, lz);
    lumpy(g, 0.14, 1.6, rng() * 70 + seedOff, new THREE.Vector3(lx, ly + bh * 0.5, lz));
    return g;
  };

  const leftH = broken ? h * 0.92 : h;
  const rightH = broken ? h * 0.72 : h;
  parts.push(makeBox(postW, leftH, postD, -half, 0, 0, 1));
  parts.push(makeBox(postW, rightH, postD, half, 0, 0, 2));

  if (!broken) {
    // full stone lintel spanning the gate (raised a little higher on monumental warm arches)
    parts.push(makeBox(span + postW * 1.15, 0.85, postD * 1.08, 0, h - 0.15, 0, 3));
  } else {
    // broken lintel stub jutting from the taller pillar
    parts.push(makeBox(span * 0.45, 0.78, postD * 1.05, -half + span * 0.18, leftH - 0.15, 0, 4));
  }

  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const g of parts) {
    g.rotateY(yaw);
    g.translate(x, 0, z);
    carve(g, {
      col: (px, py, pz) => (warm ? warmTint(px, py, pz) : mul(baseCol, 0.72 + 0.52 * fbm2(px * 1.4 + x, pz * 1.4 + py, 2))),
      moss: (px, py, pz, nx, ny) => (ny > 0.55 ? (warm ? 0.22 : 0.82) : py < 0.65 ? (warm ? 0.18 : 0.58) : 0.12),
      ao: (px, py) => 0.55 + 0.45 * Math.min(1, py / 1.4),
    });
  }

  if (colliders) {
    colliders.add(x - half * c, z + half * s, colliderR, 'stone');
    colliders.add(x + half * c, z - half * s, colliderR, 'stone');
  }
  return parts;
}

/** A tapered obelisk / monolith (obsidian by default, warm sandstone for the sanctuary). */
export function buildObelisk(rng, x, z, { h = 8.8, w = 1.65, yaw = 0, dark = true, colliderR = 0 } = {}, colliders) {
  const baseCol = dark ? OBSIDIAN_STONE : WARM_STONE;
  const shaftH = h * 0.84;
  const tipH = h * 0.16;

  const shaft = prep(new THREE.BoxGeometry(w, shaftH, w, 2, 7, 2));
  shaft.translate(0, shaftH * 0.5, 0);
  const p = shaft.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const t = 1 - 0.34 * (y / shaftH);
    p.setX(i, p.getX(i) * t);
    p.setZ(i, p.getZ(i) * t);
  }
  // cracked, weeping surface: strong layered displacement on the obsidian shaft
  lumpy(shaft, dark ? 0.22 : 0.15, 1.25, rng() * 99, new THREE.Vector3(0, shaftH * 0.5, 0));
  if (dark) {
    const p2 = shaft.attributes.position;
    for (let i = 0; i < p2.count; i++) {
      const y = p2.getY(i), gx = p2.getX(i), gz = p2.getZ(i);
      const crack = hash2(Math.floor(y * 2.2 + gx * 0.7), Math.floor(gz * 3.0)) > 0.8 ? 0.06 : 0;
      p2.setX(i, gx + Math.sign(gx || 1) * crack);
      p2.setZ(i, gz + Math.sign(gz || 1) * crack * 0.5);
    }
  }

  const tip = prep(new THREE.ConeGeometry(w * 0.48, tipH, 4, 1));
  tip.rotateY(Math.PI * 0.25);
  tip.translate(0, shaftH + tipH * 0.5 - 0.05, 0);

  const parts = [shaft, tip];
  for (const g of parts) {
    g.rotateY(yaw);
    g.translate(x, 0, z);
    carve(g, {
      col: (px, py, pz) => (dark ? mul(baseCol, 0.78 + 0.48 * fbm2(px * 1.2 + x, pz * 1.2 + py, 2)) : warmTint(px, py, pz)),
      moss: (px, py) => (py < 1.2 ? (dark ? 0.5 : 0.18) : 0.08),
      ao: (px, py) => 0.52 + 0.48 * Math.min(1, py / 2.2),
    });
  }
  if (colliders && colliderR > 0) colliders.add(x, z, colliderR, 'stone');
  return parts;
}

/**
 * Stepped sunken altar for the ruined cloister: three broad mossy steps rising to a stone table.
 * Its base registers a single circle collider; the low steps stay walkable.
 */
export function buildSunkenAltar(rng, x, z, colliders) {
  const parts = [];
  const step1 = prep(new THREE.BoxGeometry(5.0, 0.26, 5.0, 2, 1, 2));
  step1.translate(0, 0.13, 0);
  const step2 = prep(new THREE.BoxGeometry(3.8, 0.26, 3.8, 2, 1, 2));
  step2.translate(0, 0.39, 0);
  const step3 = prep(new THREE.BoxGeometry(2.8, 0.24, 2.8, 2, 1, 2));
  step3.translate(0, 0.64, 0);
  const table = prep(new THREE.BoxGeometry(1.75, 0.92, 1.15, 2, 2, 2));
  table.translate(0, 1.22, 0);
  lumpy(table, 0.08, 2.2, rng() * 44, new THREE.Vector3(0, 1.22, 0));

  parts.push(step1, step2, step3, table);
  for (const g of parts) {
    g.translate(x, 0, z);
    carve(g, {
      col: (px, py, pz) => mul(STONE, 0.7 + 0.5 * fbm2(px * 1.8, pz * 1.8 + py, 2)),
      moss: (px, py, pz, nx, ny) => (ny > 0.6 ? 0.68 : 0.28),
      ao: (px, py) => 0.6 + 0.4 * Math.min(1, py / 1.5),
    });
  }
  if (colliders) colliders.add(x, z, 1.5, 'stone');
  return parts;
}

/** A tilted carved gravestone (the Lantern Graveyard). */
export function buildGravestone(rng, x, z, yaw, colliders) {
  const h = range(rng, 1.05, 1.85);
  const w = range(rng, 0.55, 0.86);
  const g = prep(new THREE.BoxGeometry(w, h, 0.24, 1, 3, 1));
  g.translate(0, h * 0.48, 0);
  lumpy(g, 0.06, 2.6, rng() * 88, new THREE.Vector3(0, h * 0.5, 0));
  g.rotateZ(range(rng, -0.24, 0.24));
  g.rotateX(range(rng, -0.18, 0.18));
  g.rotateY(yaw);
  g.translate(x, 0, z);
  carve(g, {
    col: (px, py, pz) => mul(STONE, 0.68 + 0.46 * fbm2(px * 2.1, pz * 2.1 + py, 2)),
    moss: (px, py) => (py < 0.45 ? 0.78 : 0.22),
    ao: (px, py) => 0.55 + 0.45 * Math.min(1, py / 1.0),
  });
  if (colliders) colliders.add(x, z, 0.46, 'stone');
  return g;
}

/**
 * A line of flat stepping stones from (ax, az) to (bx, bz) across the Dawn Brook: irregular
 * carved slabs just above the water surface. Purely visual (no colliders): the trail stays walkable.
 */
export function buildSteppingStones(rng, ax, az, bx, bz, { n = 9, radius = 0.66 } = {}) {
  const parts = [];
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len, nz = dx / len;
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const cx = ax + dx * t + nx * range(rng, -0.35, 0.35);
    const cz = az + dz * t + nz * range(rng, -0.35, 0.35);
    const sides = 6 + Math.floor(rng() * 2);
    const poly = [];
    const a0 = rng() * TAU;
    for (let k = 0; k < sides; k++) {
      const a = a0 + (k / sides) * TAU;
      const rk = radius * range(rng, 0.8, 1.12);
      poly.push([Math.cos(a) * rk, Math.sin(a) * rk]);
    }
    const slab = slabGeometry(poly, { top: 0.115, inset: 0.07, drop: 0.05, bottom: -0.35 });
    slab.translate(cx, 0, cz);
    carve(slab, {
      col: (px, py, pz) => mul(STONE, 0.72 + 0.42 * fbm2(px * 2.0, pz * 2.0, 2)),
      moss: 0.35,
      ao: 0.9,
      edge: (px, py, pz, nx2, ny2) => (ny2 > 0.5 && ny2 < 0.95 ? 1 : 0),
    });
    parts.push(slab);
  }
  return parts;
}

/**
 * Open sanctuary shrine pavilion: a low carved plinth, six warm stone pillars in a ring and
 * three lintel beams across their tops. No walls: every gap between pillars is ~4.8 m of clear
 * walkway. Each pillar registers its own collider.
 */
export function buildSanctuaryPavilion(rng, x, z, { ring = 5.8, pillars = 6 } = {}, colliders) {
  const parts = [];

  // low circular plinth (walkable step)
  const plinth = prep(new THREE.CylinderGeometry(ring - 0.55, ring - 0.25, 0.14, 14, 1));
  plinth.translate(x, 0.07, z);
  lumpy(plinth, 0.05, 1.5, rng() * 77, new THREE.Vector3(x, 0.07, z));
  carve(plinth, {
    col: (px, py, pz) => warmTint(px, py, pz, WARM_STONE, 0.6),
    moss: (px, py, pz, nx, ny) => (ny > 0.6 ? 0.16 : 0.08),
    ao: 0.85,
    edge: (px, py, pz, nx, ny) => (ny > 0.5 && ny < 0.95 ? 1 : 0),
  });
  parts.push(plinth);

  for (let i = 0; i < pillars; i++) {
    const a = (i / pillars) * TAU + 0.26;
    const px = x + Math.cos(a) * ring;
    const pz = z + Math.sin(a) * ring;

    // base block, tapering shaft, capital
    const base = prep(new THREE.BoxGeometry(0.9, 0.34, 0.9, 1, 1, 1));
    base.translate(px, 0.17 + 0.14, pz);
    const shaft = prep(new THREE.CylinderGeometry(0.34, 0.28, 4.2, 4, 4));
    shaft.rotateY(Math.PI * 0.25 + a);
    shaft.translate(px, 0.48 + 2.1, pz);
    lumpy(shaft, 0.07, 1.6, rng() * 55 + i, new THREE.Vector3(px, 0.48 + 2.1, pz));
    const cap = prep(new THREE.BoxGeometry(0.88, 0.30, 0.88, 1, 1, 1));
    cap.translate(px, 0.48 + 4.2 + 0.15, pz);
    for (const g of [base, shaft, cap]) {
      carve(g, {
        col: (qx, qy, qz) => warmTint(qx, qy, qz),
        moss: (qx, qy) => (qy < 0.7 ? 0.2 : 0.06),
        ao: (qx, qy) => 0.58 + 0.42 * Math.min(1, qy / 2.0),
      });
      parts.push(g);
    }
    if (colliders) colliders.add(px, pz, 0.5, 'stone');
  }

  // three open lintel beams across opposite pillars (above head height, no colliders)
  for (let i = 0; i < Math.floor(pillars / 2); i++) {
    const a = (i / pillars) * TAU + 0.26;
    const beam = prep(new THREE.BoxGeometry(ring * 2 + 1.0, 0.32, 0.42, 3, 1, 1));
    lumpy(beam, 0.05, 1.8, rng() * 33 + i, new THREE.Vector3(0, 0, 0));
    beam.rotateY(-a);
    beam.translate(x, 0.48 + 4.2 + 0.46, z);
    carve(beam, {
      col: (qx, qy, qz) => warmTint(qx, qy, qz),
      moss: (qx, qy, qz, nx, ny) => (ny > 0.55 ? 0.2 : 0.06),
      ao: 0.82,
    });
    parts.push(beam);
  }
  return parts;
}
