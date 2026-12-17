import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLAG, createAsciiObjectMaterial, createCarvedGlyphMaterial } from '../render/materials.js';
import { COMMON_GLSL } from '../render/shaderLib.js';
import { gis } from '../render/glyphs.js';
import { markCaster } from '../render/pipeline.js';
import { mulberry32, range, hash2, fbm2 } from '../core/rng.js';
import { CONFIG } from '../core/config.js';
import { TAU } from '../core/math.js';
import {
  prep, lumpy, paint, carve, slabGeometry, mul,
  BARK, STONE, STONE_LOOK, SLAB_LOOK,
  buildDeadTree, buildStandingStone, buildBoulder, buildBonfire,
} from './forest.js';

// `i++` — THE LONG PILGRIMAGE (360m x 360m, 6 handcrafted regions, 4 water bodies, 3-stage sky)
//
// Region 1: Howling Hollow (SW)       — Bonfire, cold midnight storm, rain, double-flash lightning
// Region 2: Sunken Arcane Mirror (W)  — Glowing indigo-violet rune pool, standing stone ring
//           + West Spur               — The Weeping Monolith (9m cracked obelisk & fallen ring)
// Region 3: Ruined Cloister (S-Mid)   — Broken stone arches, sunken altar, dead-tree labyrinth
//           + East Spur               — The Lantern Graveyard & Cursed Bog Pool
// Region 4: Twin Shadow Gates (Mid)   — Megalithic archway pass where storm breaks into violet dawn
// Region 5: Whispering Amber Woods (N)— Silver birches, autumn oaks, Dawn Brook Pool, falling leaves
// Region 6: Sunlit Sanctuary (NE)     — 14m crystal-clear Morning Pond, sanctuary arch, golden sun-motes

export const RIVER_LAYOUT = Object.freeze({
  extent: 400,
  bound: 184,
  arenaRadius: 188,
  bonfire: { x: -120, z: 128 },
  spawn: { x: -118.5, z: 131.5 },
  horse: { x: -109, z: 120 },

  // Major landmarks & water bodies
  cursedPool: { x: -92, z: 62, r: 6.4 },
  weepingMonolith: { x: -146, z: 38 },
  ruinedAltar: { x: -12, z: 46 },
  graveyardBog: { x: 92, z: 54, r: 5.2 },
  shadowGate: { x: -18, z: -28 },
  dawnBrook: { x: 24, z: -76, r: 5.8 },
  morningPond: { x: 116, z: -118, r: 14.0 },

  // Main winding pilgrimage route (~550m)
  mainPath: [
    [-120, 128], [-116, 108], [-104, 88], [-82, 74], [-60, 68],
    [-38, 60], [-14, 52], [10, 40], [18, 18], [4, -4],
    [-18, -28], [-8, -52], [14, -70], [42, -84], [70, -96],
    [94, -106], [104, -112],
  ],

  // Secret West Spur: Cursed Pool -> Weeping Monolith
  westSpur: [
    [-98, 62], [-116, 56], [-132, 48], [-142, 41],
  ],

  // Secret East Spur: Ruined Cloister -> Lantern Graveyard -> Eastern Ridge Loop to Sanctuary
  eastSpur: [
    [10, 40], [34, 48], [60, 56], [82, 56], [108, 36],
    [126, 6], [134, -32], [132, -72], [124, -100],
  ],

  // Lantern post coordinates along the pilgrimage routes
  lanterns: [
    [-112, 112, 'storm'], [-88, 76, 'storm'], [-48, 63, 'storm'],
    [-20, 49, 'storm'], [14, 28, 'storm'], [8, 4, 'storm'],
    [-14, -22, 'twilight'], [-4, -48, 'twilight'], [18, -68, 'twilight'],
    [48, -86, 'morning'], [82, -100, 'morning'], [100, -108, 'morning'],
    // Side trails
    [-122, 52, 'storm'], [46, 52, 'storm'], [80, 50, 'storm'],
    [122, 16, 'twilight'], [131, -48, 'morning'],
  ],
});

export const RIVER_WORLD = Object.freeze({
  arenaRadius: RIVER_LAYOUT.arenaRadius,
  playerBound: RIVER_LAYOUT.bound,
  dragonBound: RIVER_LAYOUT.bound,
  bonfire: { x: RIVER_LAYOUT.bonfire.x, z: RIVER_LAYOUT.bonfire.z },
  horseSpawn: { x: RIVER_LAYOUT.horse.x, z: RIVER_LAYOUT.horse.z },
  playerSpawn: { x: RIVER_LAYOUT.spawn.x, z: RIVER_LAYOUT.spawn.z },
  dragonSleep: { x: -80, z: 75, yaw: 0 },
  bossTriggerZ: -1000,
  wakeRadius: 0,
});

// 3-Stage Sky Ramp: Midnight Storm -> Silver-Violet Dawn Mist -> Crisp Golden Morning
const SKY_STORM = Object.freeze({
  moonColor: [0.22, 0.34, 0.68],
  moonDir: [-0.35, 0.62, -0.70],
  ambient: [0.013, 0.021, 0.045],
  fogColor: [0.005, 0.010, 0.022],
  fogNear: 15,
  fogFar: 48,
});

const SKY_TWILIGHT = Object.freeze({
  moonColor: [0.58, 0.56, 0.72],
  moonDir: [0.18, 0.58, -0.64],
  ambient: [0.056, 0.062, 0.088],
  fogColor: [0.046, 0.052, 0.078],
  fogNear: 25,
  fogFar: 74,
});

const SKY_MORNING = Object.freeze({
  moonColor: [1.10, 0.86, 0.54],
  moonDir: [0.68, 0.50, -0.54],
  ambient: [0.135, 0.144, 0.124],
  fogColor: [0.155, 0.195, 0.215],
  fogNear: 38,
  fogFar: 112,
});

// Foliage palettes (linear)
const DARK_PINE = [
  [0.055, 0.115, 0.105],
  [0.048, 0.095, 0.118],
  [0.068, 0.128, 0.098],
];
const TWILIGHT_PINE = [
  [0.08, 0.14, 0.13],
  [0.10, 0.13, 0.14],
];
const AUTUMN_LEAF = [
  [0.44, 0.31, 0.06], // sunlit gold
  [0.46, 0.19, 0.04], // burnt orange
  [0.40, 0.08, 0.05], // deep autumn crimson
  [0.38, 0.17, 0.06], // warm copper
  [0.48, 0.27, 0.05], // amber maple
];
const BIRCH_LEAF = [
  [0.46, 0.37, 0.08], // bright lemon-gold
  [0.42, 0.32, 0.07],
];
const AUTUMN_BARK = [0.16, 0.11, 0.08];
const BIRCH_BARK = [0.28, 0.27, 0.25];
const OBSIDIAN_STONE = [0.085, 0.09, 0.125];
const WARM_STONE = [0.21, 0.20, 0.18];

// ---------- math & path helpers ----------
const lerp = (a, b, t) => a + (b - a) * t;
const smooth01 = (t) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

function lerp3(a, b, c, t) {
  if (t <= 0.5) {
    const k = t * 2;
    return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  }
  const k = (t - 0.5) * 2;
  return [lerp(b[0], c[0], k), lerp(b[1], c[1], k), lerp(b[2], c[2], k)];
}

function lerpScalar3(a, b, c, t) {
  return t <= 0.5 ? lerp(a, b, t * 2) : lerp(b, c, (t - 0.5) * 2);
}

function samplePolyline(pts, step = 2.4) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}

function distToPolyline(x, z, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const abx = bx - ax, abz = bz - az;
    const len2 = abx * abx + abz * abz || 1e-6;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / len2));
    const d = Math.hypot(x - (ax + abx * t), z - (az + abz * t));
    if (d < best) best = d;
  }
  return best;
}

function distToAnyPath(x, z) {
  return Math.min(
    distToPolyline(x, z, RIVER_LAYOUT.mainPath),
    distToPolyline(x, z, RIVER_LAYOUT.westSpur),
    distToPolyline(x, z, RIVER_LAYOUT.eastSpur),
  );
}

// ---------- custom tree & prop builders (AsciiObject / paint) ----------
function buildDarkPine(rng, x, z, s, palette = DARK_PINE) {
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

function buildAutumnOak(rng, x, z, s) {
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
          lerp(leafA[0], leafB[0], mixK),
          lerp(leafA[1], leafB[1], mixK),
          lerp(leafA[2], leafB[2], mixK),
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

function buildSilverBirch(rng, x, z, s) {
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

function buildLanternPost(rng, x, z, yaw, tone) {
  const parts = [];
  const woodCol = tone === 'morning' ? [0.18, 0.13, 0.09] : [0.11, 0.10, 0.10];
  const post = prep(new THREE.CylinderGeometry(0.07, 0.11, 2.75, 5, 1));
  post.translate(0, 1.375, 0);
  paint(post, { col: woodCol, flag: FLAG.STONE, sway: 0.03, ao: 0.75 });
  parts.push(post);

  const arm = prep(new THREE.BoxGeometry(0.85, 0.09, 0.09));
  arm.translate(0.32, 2.58, 0);
  paint(arm, { col: woodCol, flag: FLAG.STONE, sway: 0.04, ao: 0.8 });
  parts.push(arm);

  const cageCol = tone === 'morning' ? [0.85, 0.65, 0.25] : tone === 'twilight' ? [0.55, 0.62, 0.85] : [0.28, 0.78, 1.0];
  const lantern = prep(new THREE.BoxGeometry(0.24, 0.34, 0.24));
  lantern.translate(0.68, 2.30, 0);
  paint(lantern, { col: cageCol, flag: FLAG.STONE, sway: 0.08, ao: 1.0 });
  parts.push(lantern);

  for (const g of parts) {
    g.rotateY(yaw);
    g.translate(x, 0, z);
  }
  return parts;
}

// ---------- custom carved stone architecture (CarvedGlyph / carve) ----------
function buildRuinedArch(rng, x, z, { yaw = 0, span = 4.6, h = 4.8, broken = false, warm = false } = {}, colliders) {
  const parts = [];
  const baseCol = warm ? WARM_STONE : STONE;
  const half = span * 0.5;
  const pW = 0.95, pD = 0.85;

  const makeBox = (w, bh, d, lx, ly, lz, seedOff) => {
    const g = prep(new THREE.BoxGeometry(w, bh, d, 2, 3, 2));
    g.translate(lx, ly + bh * 0.5, lz);
    lumpy(g, 0.14, 1.6, rng() * 70 + seedOff, new THREE.Vector3(lx, ly + bh * 0.5, lz));
    return g;
  };

  const leftH = broken ? h * 0.92 : h;
  const rightH = broken ? h * 0.72 : h;
  parts.push(makeBox(pW, leftH, pD, -half, 0, 0, 1));
  parts.push(makeBox(pW, rightH, pD, half, 0, 0, 2));

  if (!broken) {
    // Full stone lintel spanning the gate
    parts.push(makeBox(span + pW * 1.15, 0.85, pD * 1.08, 0, h - 0.15, 0, 3));
  } else {
    // Broken lintel stub jutting from the taller pillar
    parts.push(makeBox(span * 0.45, 0.78, pD * 1.05, -half + span * 0.18, leftH - 0.15, 0, 4));
  }

  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const g of parts) {
    g.rotateY(yaw);
    g.translate(x, 0, z);
    carve(g, {
      col: (px, py, pz) => mul(baseCol, 0.72 + 0.52 * fbm2(px * 1.4 + x, pz * 1.4 + py, 2)),
      moss: (px, py, pz, nx, ny) => (ny > 0.55 ? (warm ? 0.45 : 0.82) : py < 0.65 ? 0.58 : 0.12),
      ao: (px, py) => 0.55 + 0.45 * Math.min(1, py / 1.4),
    });
  }

  if (colliders) {
    colliders.add(x - half * c, z + half * s, 0.62, 'stone');
    colliders.add(x + half * c, z - half * s, 0.62, 'stone');
  }
  return parts;
}

function buildObelisk(rng, x, z, { h = 8.8, w = 1.65, yaw = 0, dark = true } = {}) {
  const baseCol = dark ? OBSIDIAN_STONE : WARM_STONE;
  const shaftH = h * 0.84;
  const tipH = h * 0.16;

  const shaft = prep(new THREE.BoxGeometry(w, shaftH, w, 2, 6, 2));
  shaft.translate(0, shaftH * 0.5, 0);
  const p = shaft.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const t = 1 - 0.34 * (y / shaftH);
    p.setX(i, p.getX(i) * t);
    p.setZ(i, p.getZ(i) * t);
  }
  lumpy(shaft, 0.16, 1.3, rng() * 99, new THREE.Vector3(0, shaftH * 0.5, 0));

  const tip = prep(new THREE.ConeGeometry(w * 0.48, tipH, 4, 1));
  tip.rotateY(Math.PI * 0.25);
  tip.translate(0, shaftH + tipH * 0.5 - 0.05, 0);

  const parts = [shaft, tip];
  for (const g of parts) {
    g.rotateY(yaw);
    g.translate(x, 0, z);
    carve(g, {
      col: (px, py, pz) => mul(baseCol, 0.78 + 0.48 * fbm2(px * 1.2 + x, pz * 1.2 + py, 2)),
      moss: (px, py) => (py < 1.2 ? 0.5 : 0.08),
      ao: (px, py) => 0.52 + 0.48 * Math.min(1, py / 2.2),
    });
  }
  return parts;
}

function buildAltar(rng, x, z) {
  const parts = [];
  const step1 = prep(new THREE.BoxGeometry(4.4, 0.36, 4.4, 2, 1, 2));
  step1.translate(0, 0.18, 0);
  const step2 = prep(new THREE.BoxGeometry(3.0, 0.38, 3.0, 2, 1, 2));
  step2.translate(0, 0.54, 0);
  const table = prep(new THREE.BoxGeometry(1.7, 0.92, 1.15, 2, 2, 2));
  table.translate(0, 1.16, 0);
  lumpy(table, 0.08, 2.2, rng() * 44, new THREE.Vector3(0, 1.16, 0));

  parts.push(step1, step2, table);
  for (const g of parts) {
    g.translate(x, 0, z);
    carve(g, {
      col: (px, py, pz) => mul(STONE, 0.7 + 0.5 * fbm2(px * 1.8, pz * 1.8 + py, 2)),
      moss: (px, py, pz, nx, ny) => (ny > 0.6 ? 0.65 : 0.25),
      ao: (px, py) => 0.6 + 0.4 * Math.min(1, py / 1.4),
    });
  }
  return parts;
}

function buildGravestone(rng, x, z, yaw) {
  const h = range(rng, 1.05, 1.75);
  const w = range(rng, 0.55, 0.82);
  const g = prep(new THREE.BoxGeometry(w, h, 0.24, 1, 3, 1));
  g.translate(0, h * 0.48, 0);
  lumpy(g, 0.06, 2.6, rng() * 88, new THREE.Vector3(0, h * 0.5, 0));
  g.rotateZ(range(rng, -0.22, 0.22));
  g.rotateX(range(rng, -0.16, 0.16));
  g.rotateY(yaw);
  g.translate(x, 0, z);
  carve(g, {
    col: (px, py, pz) => mul(STONE, 0.68 + 0.46 * fbm2(px * 2.1, pz * 2.1 + py, 2)),
    moss: (px, py) => (py < 0.45 ? 0.75 : 0.2),
    ao: (px, py) => 0.55 + 0.45 * Math.min(1, py / 1.0),
  });
  return g;
}

// ---------- custom ASCII water disc shader (0 = arcane pool, 0.5 = dawn brook, 1 = sunlit pond) ----------
const POOL_VERT = /* glsl */ `
  varying vec3 vW;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const POOL_FRAG = /* glsl */ `
  ${COMMON_GLSL}
  uniform vec3 uPool;      // x, z, radius
  uniform float uStyle;    // 0.0 = arcane cursed pool, 0.5 = silver dawn brook, 1.0 = crystal morning pond
  uniform vec3 uDeepG;
  uniform vec4 uRippleG;
  uniform vec4 uCrestG;
  uniform vec4 uBankG;
  varying vec3 vW;

  float g3(vec3 a, float i) { return i < 0.5 ? a.x : (i < 1.5 ? a.y : a.z); }
  float g4(vec4 a, float i) { return i < 0.5 ? a.x : (i < 1.5 ? a.y : (i < 2.5 ? a.z : a.w)); }

  void main() {
    vec2 rel = vW.xz - uPool.xy;
    float d = length(rel);
    float R = uPool.z;
    float ang = atan(rel.y, rel.x);
    float wobble = sin(ang * 3.0 + 0.7) * (R * 0.065) + cos(ang * 5.0 - 1.1) * (R * 0.035);
    float edgeR = R + wobble;
    float bank = edgeR - d;

    if (bank < -1.1) discard;

    float t = uTime;
    float sh = shadowAt(vW + vec3(0.0, 0.06, 0.0));
    vec3 L = ambientAt(vec3(0.0, 1.0, 0.0)) + uMoonColor * max(uMoonDir.y, 0.0) * sh * 0.95
           + pointLights(vW + vec3(0.0, 0.06, 0.0), vec3(0.0, 1.0, 0.0), 0.35);

    // Wet shoreline bank
    if (bank < 0.0) {
      vec2 g = vec2(vW.x, -vW.z) / vec2(0.30, 0.42);
      g.x += step(1.0, mod(floor(g.y), 2.0)) * 0.5;
      vec2 cell = floor(g);
      vec2 f = fract(g);
      float h = hash12(cell);
      float wet = smoothstep(-1.1, 0.0, bank);
      float m = 0.0;
      if (h > mix(0.55, 0.24, wet)) {
        float idx = g4(uBankG, floor(fract(h * 11.3) * 4.0));
        m = glyphGrad(idx, f, dFdx(g), dFdy(g));
      }
      vec3 darkBase = mix(vec3(0.010, 0.012, 0.018), vec3(0.012, 0.018, 0.034), wet);
      vec3 darkInk  = mix(vec3(0.045, 0.055, 0.085), vec3(0.085, 0.145, 0.24), wet);
      vec3 dawnBase = mix(vec3(0.048, 0.044, 0.032), vec3(0.068, 0.062, 0.044), wet);
      vec3 dawnInk  = mix(vec3(0.15, 0.135, 0.095), vec3(0.26, 0.235, 0.17), wet);
      vec3 base = mix(darkBase, dawnBase, uStyle);
      vec3 ink  = mix(darkInk, dawnInk, uStyle);
      vec3 col = base * L + ink * L * m * 1.35;
      col = applyFog(col, vW);
      gl_FragColor = vec4(col, 0.0);
      return;
    }

    float depth = smoothstep(0.0, R * 0.58, bank);
    float shore = smoothstep(0.0, 1.3, bank);

    float w1 = sin(d * 2.5 - t * mix(1.3, 1.9, uStyle) + sin(ang * 3.0) * 0.6);
    float w2 = sin(vW.x * 1.7 + vW.z * 1.3 - t * 1.05);
    float w3 = sin(d * 5.2 - t * 2.5 + ang * 2.0) * (1.0 - depth * 0.55);
    float wave = 0.5 + 0.24 * w1 + 0.16 * w2 + 0.10 * w3;

    vec2 drift = vec2(t * mix(0.12, 0.28, uStyle), -t * mix(0.08, 0.19, uStyle));
    vec2 fp = (vec2(vW.x, -vW.z) + drift) / vec2(0.31, 0.41);
    fp.x += step(1.0, mod(floor(fp.y), 2.0)) * 0.5;
    vec2 cell = floor(fp);
    vec2 f = fract(fp);
    float h = hash12(cell);
    float var = floor(fract(h * 17.3) * 4.0);

    float glint = smoothstep(0.68, 0.96, 0.5 + 0.5 * sin(vW.x * 2.2 - vW.z * 1.8 + t * 1.8 + sin(d * 1.2)));
    float crest = smoothstep(0.58, 0.88, wave);
    float bright = clamp(crest * 0.7 + glint * 0.68, 0.0, 1.0);
    float rimFoam = (1.0 - smoothstep(0.05, 0.65, bank)) * (0.45 + 0.35 * sin(ang * 10.0 + t * 1.6));

    float idx;
    if (rimFoam > 0.42 || bright > 0.78) idx = g4(uCrestG, var);
    else if (wave > 0.53 || bright > 0.42) idx = g4(uRippleG, var);
    else idx = g3(uDeepG, min(2.0, var));

    float m = glyphGrad(idx, f, dFdx(fp), dFdy(fp));

    vec3 col;
    if (uStyle < 0.35) {
      // Cursed Arcane Pool / Bog: abyssal indigo with pulsing mystic cyan-violet runes
      vec3 base = mix(vec3(0.012, 0.016, 0.038), vec3(0.005, 0.006, 0.022), depth);
      vec3 ink = mix(vec3(0.05, 0.11, 0.24), vec3(0.26, 0.66, 0.96), smoothstep(0.32, 0.88, bright + rimFoam * 0.5));
      float runePulse = 0.5 + 0.5 * sin(t * 1.7 - d * 1.2);
      col = base * L + ink * L * m * (1.05 + 0.68 * bright);
      col += vec3(0.06, 0.19, 0.35) * (1.0 - smoothstep(0.0, R * 0.78, d)) * (0.28 + 0.46 * runePulse) * (0.3 + 0.9 * m);
    } else if (uStyle < 0.75) {
      // Silver Dawn Brook Pool: cool misty teal-silver reflecting twilight
      vec3 base = mix(vec3(0.030, 0.068, 0.088), vec3(0.015, 0.042, 0.068), depth);
      vec3 ink = mix(vec3(0.12, 0.25, 0.34), vec3(0.55, 0.70, 0.82), smoothstep(0.30, 0.86, bright));
      col = base * L + ink * L * m * (1.0 + 0.55 * bright + 0.4 * rimFoam);
      col += uMoonColor * vec3(0.28, 0.34, 0.42) * glint * sh * 0.35;
    } else {
      // Crystal Bright Morning Pond: emerald-turquoise shallows, clear azure core, golden sun sparkles & autumn leaf flecks
      vec3 shallowC = vec3(0.082, 0.178, 0.165);
      vec3 deepC    = vec3(0.034, 0.115, 0.158);
      vec3 base = mix(shallowC, deepC, depth) * (0.86 + 0.14 * shore);
      vec3 ink = mix(vec3(0.18, 0.40, 0.46), vec3(0.72, 0.90, 0.92), smoothstep(0.24, 0.84, bright));
      ink = mix(ink, vec3(0.98, 0.94, 0.78), smoothstep(0.64, 0.94, glint));
      col = base * L + ink * L * m * (1.08 + 0.58 * bright + 0.48 * rimFoam);
      col += uMoonColor * vec3(0.48, 0.44, 0.32) * glint * (0.45 + 0.55 * crest) * sh * 0.56;
      float leafH = hash12(cell + vec2(31.7, 19.3));
      if (leafH > 0.968 && shore > 0.18) {
        vec3 leafC = leafH > 0.984 ? vec3(0.88, 0.40, 0.08) : vec3(0.95, 0.72, 0.12);
        col = mix(col, leafC * L * 1.5, m * 0.88);
      }
    }

    col = applyFog(col, vW);
    gl_FragColor = vec4(col, 0.0);
  }
`;

function createPoolMesh(U, { x, z, r }, style, name) {
  const geo = new THREE.CircleGeometry(r + 2.2, 64);
  geo.rotateX(-Math.PI / 2);
  geo.translate(x, 0.045, z);

  const deep = gis(".:'");
  const ripple = gis("~-_·");
  const crest = gis("*°+o");
  const bank = gis(".,':");

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uMoonDir: U.uMoonDir, uMoonColor: U.uMoonColor, uAmbient: U.uAmbient,
      uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar, uFocus: U.uFocus,
      uCamPos: U.uCamPos, uPLPos: U.uPLPos, uPLCol: U.uPLCol, uPLRad: U.uPLRad,
      uShadowMap: U.uShadowMap, uShadowMatrix: U.uShadowMatrix, uShadowTexel: U.uShadowTexel,
      uGlyphAtlas: U.uGlyphAtlas, uScorch: U.uScorch, uScorchBounds: U.uScorchBounds,
      uPool: { value: new THREE.Vector3(x, z, r) },
      uStyle: { value: style },
      uDeepG: { value: new THREE.Vector3(deep[0], deep[1], deep[2]) },
      uRippleG: { value: new THREE.Vector4(ripple[0], ripple[1], ripple[2], ripple[3]) },
      uCrestG: { value: new THREE.Vector4(crest[0], crest[1], crest[2], crest[3]) },
      uBankG: { value: new THREE.Vector4(bank[0], bank[1], bank[2], bank[3]) },
    },
    vertexShader: POOL_VERT,
    fragmentShader: POOL_FRAG,
    blending: THREE.NoBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  return mesh;
}

// ---------- Dynamic Multi-Biome Ambience (Storm -> Twilight Mist -> Golden Morning) ----------
function createPilgrimageAmbience() {
  const L = RIVER_LAYOUT;
  const CP = L.cursedPool;
  const WM = L.weepingMonolith;
  const BG = L.graveyardBog;
  const SG = L.shadowGate;
  const DB = L.dawnBrook;
  const MP = L.morningPond;

  let t = 0;
  let curDawn = 0;
  let rainAcc = 0;
  let stormMistAcc = 0;
  let sporeAcc = 0;
  let leafAcc = 0;
  let moteAcc = 0;
  let pondMistAcc = 0;

  let lightningTimer = 4.2;
  let flash = 0;
  let doubleStrike = false;
  let boltLight = null;

  // Spirit wisps anchored at mystical dark-side landmarks
  const wisps = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    wisps.push({ x: CP.x + Math.cos(a) * (CP.r + 0.8), z: CP.z + Math.sin(a) * (CP.r + 0.8), y: 0.95 + (i % 3) * 0.35, phase: i * 1.2, col: [0.3, 1.2, 1.8] });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    wisps.push({ x: WM.x + Math.cos(a) * 5.2, z: WM.z + Math.sin(a) * 5.2, y: 1.5 + (i % 3) * 0.7, phase: i * 1.7 + 2, col: [0.75, 0.35, 1.85] });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    wisps.push({ x: BG.x + Math.cos(a) * (BG.r + 2.2), z: BG.z + Math.sin(a) * (BG.r + 2.2), y: 0.85 + (i % 3) * 0.3, phase: i * 1.5 + 4, col: [0.25, 1.45, 1.1] });
  }
  for (let i = 0; i < 4; i++) {
    wisps.push({ x: SG.x + (i - 1.5) * 3.2, z: SG.z + ((i % 2) * 2 - 1) * 2.2, y: 1.4 + (i % 2) * 0.5, phase: i * 2.1, col: [0.55, 0.95, 1.5] });
  }

  const applySky = (game, d, bolt) => {
    const U = game.U;
    if (!U) return;

    const amb = lerp3(SKY_STORM.ambient, SKY_TWILIGHT.ambient, SKY_MORNING.ambient, d);
    U.uAmbient?.value?.setRGB(amb[0] + bolt * 0.28, amb[1] + bolt * 0.36, amb[2] + bolt * 0.56);

    const moon = lerp3(SKY_STORM.moonColor, SKY_TWILIGHT.moonColor, SKY_MORNING.moonColor, d);
    U.uMoonColor?.value?.setRGB(moon[0] + bolt * 0.95, moon[1] + bolt * 1.15, moon[2] + bolt * 1.65);

    const fog = lerp3(SKY_STORM.fogColor, SKY_TWILIGHT.fogColor, SKY_MORNING.fogColor, d);
    U.uFogColor?.value?.setRGB(fog[0] + bolt * 0.036, fog[1] + bolt * 0.050, fog[2] + bolt * 0.085);

    if (U.uFogNear) U.uFogNear.value = lerpScalar3(SKY_STORM.fogNear, SKY_TWILIGHT.fogNear, SKY_MORNING.fogNear, d);
    if (U.uFogFar) U.uFogFar.value = lerpScalar3(SKY_STORM.fogFar, SKY_TWILIGHT.fogFar, SKY_MORNING.fogFar, d);

    if (U.uMoonDir?.value?.set) {
      const dir = lerp3(SKY_STORM.moonDir, SKY_TWILIGHT.moonDir, SKY_MORNING.moonDir, d);
      U.uMoonDir.value.set(dir[0], dir[1], dir[2]).normalize();
    }

    if (game.scene?.background?.isColor && U.uFogColor?.value) {
      game.scene.background.copy(U.uFogColor.value);
    }
  };

  return {
    setup(game) {
      const addLight = (o) => game.lights?.add?.(o);

      // Major landmark lights
      addLight({ x: CP.x, y: 1.6, z: CP.z, color: [0.22, 0.65, 1.25], intensity: 2.4, radius: 15, flicker: 0.25 });
      addLight({ x: WM.x, y: 2.8, z: WM.z, color: [0.62, 0.28, 1.35], intensity: 2.5, radius: 16, flicker: 0.3 });
      addLight({ x: L.ruinedAltar.x, y: 1.8, z: L.ruinedAltar.z, color: [0.32, 0.72, 1.05], intensity: 1.8, radius: 12, flicker: 0.22 });
      addLight({ x: BG.x, y: 1.4, z: BG.z, color: [0.20, 0.95, 0.78], intensity: 2.1, radius: 14, flicker: 0.28 });
      addLight({ x: SG.x, y: 2.2, z: SG.z, color: [0.55, 0.68, 1.15], intensity: 1.9, radius: 14, flicker: 0.15 });
      addLight({ x: DB.x, y: 1.8, z: DB.z, color: [0.78, 0.85, 0.80], intensity: 2.0, radius: 15, flicker: 0.08 });
      addLight({ x: MP.x, y: 3.2, z: MP.z, color: [1.22, 0.95, 0.58], intensity: 3.4, radius: 28, flicker: 0.05 });

      // Key trail lantern lights
      for (const [lx, lz, tone] of L.lanterns) {
        const col = tone === 'morning'
          ? [1.15, 0.82, 0.36]
          : tone === 'twilight'
            ? [0.62, 0.70, 0.92]
            : [0.28, 0.78, 1.15];
        addLight({ x: lx, y: 2.3, z: lz, color: col, intensity: 1.05, radius: 8.5, flicker: 0.16 });
      }

      boltLight = addLight({ x: 0, y: 14, z: 0, color: [0.55, 0.80, 1.55], intensity: 0, radius: 48, flicker: 0 }) ?? null;
    },

    setVisible() {},

    update(dt, game) {
      t += dt;
      const focus = game.U?.uFocus?.value;
      const fxA = game.fx?.add;
      const fxB = game.fx?.alpha;
      if (!focus || !fxA || !fxB) return;

      // Distance from the Great Morning Pond drives the 3-stage Storm -> Twilight -> Morning progression:
      // >175m = full dark storm (SW Hollow, Arcane Pool, Monolith, Cloister, Graveyard)
      // 175m -> 45m = smooth transition through Shadow Gate, Mist Canyon & Dawn Brook
      // <45m = full crisp golden morning sanctuary
      const dPond = Math.hypot(focus.x - MP.x, focus.z - MP.z);
      const targetDawn = 1 - smooth01((dPond - 42) / 138);
      curDawn += (targetDawn - curDawn) * (1 - Math.exp(-dt * 1.25));
      const stormK = 1 - smooth01(curDawn / 0.65);
      const morningK = smooth01((curDawn - 0.38) / 0.62);

      // Storm lightning + sudden wind gusts through the grass
      if (stormK > 0.25) {
        lightningTimer -= dt;
        if (lightningTimer <= 0) {
          flash = 1.0;
          doubleStrike = Math.random() < 0.55;
          lightningTimer = 5.2 + Math.random() * 8.5;
          if (boltLight) {
            boltLight.x = focus.x + (Math.random() - 0.5) * 20;
            boltLight.z = focus.z + (Math.random() - 0.5) * 20;
          }
          game.world?.gust?.(focus.x, focus.z, 1.25 * stormK, 24);
        }
      }
      if (flash > 0) {
        flash = Math.max(0, flash - dt * 4.3);
        if (doubleStrike && flash < 0.25 && flash > 0.05) {
          flash = 0.86;
          doubleStrike = false;
        }
      }
      const effectiveBolt = flash * stormK;
      if (boltLight) boltLight.intensity = effectiveBolt * 4.6;

      applySky(game, curDawn, effectiveBolt);

      // ---------- DARK MAGICAL STORM WEATHER ----------
      if (stormK > 0.04) {
        rainAcc += dt * 64 * stormK;
        while (rainAcc >= 1) {
          rainAcc -= 1;
          fxA.spawn({
            x: focus.x + (Math.random() - 0.5) * 38,
            y: 5.5 + Math.random() * 4.2,
            z: focus.z + (Math.random() - 0.5) * 30,
            vx: -1.6, vy: -14.2 - Math.random() * 3.0, vz: 0.45,
            life: 0.52, size: 0.18, glyph: "|/\\'",
            color: [
              (0.30 + effectiveBolt * 0.85) * stormK,
              (0.48 + effectiveBolt * 0.95) * stormK,
              (0.78 + effectiveBolt * 1.15) * stormK,
            ],
            alpha: 0.48 * stormK, alphaEnd: 0.08,
          });
        }

        stormMistAcc += dt * 4.4 * stormK;
        while (stormMistAcc >= 1) {
          stormMistAcc -= 1;
          fxB.spawn({
            x: focus.x + (Math.random() - 0.5) * 38,
            y: 0.3 + Math.random() * 0.95,
            z: focus.z + (Math.random() - 0.5) * 30,
            vx: 0.35, vy: 0.02, vz: 0.22,
            life: 7.2 + Math.random() * 3.5,
            size: 3.0 + Math.random() * 2.5, sizeEnd: 5.0,
            glyph: '~-', color: [0.14, 0.20, 0.34],
            alpha: 0.085 * stormK, alphaEnd: 0,
          });
        }

        sporeAcc += dt * 7.0 * stormK;
        while (sporeAcc >= 1) {
          sporeAcc -= 1;
          const violet = Math.random() < 0.42;
          fxA.spawn({
            x: focus.x + (Math.random() - 0.5) * 34,
            y: 0.3 + Math.random() * 2.4,
            z: focus.z + (Math.random() - 0.5) * 28,
            vx: (Math.random() - 0.5) * 0.35, vy: 0.35 + Math.random() * 0.48, vz: (Math.random() - 0.5) * 0.35,
            life: 2.8 + Math.random() * 2.2, size: 0.14, sizeEnd: 0.05, glyph: "·°*+",
            color: violet ? [0.58, 0.32, 1.4] : [0.22, 0.98, 1.5],
            alpha: 0.85 * stormK, alphaEnd: 0, flicker: 0.4,
          });
        }

        for (const w of wisps) {
          if (Math.hypot(w.x - focus.x, w.z - focus.z) > 40) continue;
          const pulse = (0.65 + 0.35 * Math.sin(t * 2.3 + w.phase)) * Math.max(stormK, 0.35);
          fxA.spawn({
            x: w.x + Math.cos(t * 0.55 + w.phase) * 0.55,
            y: w.y + Math.sin(t * 1.45 + w.phase) * 0.28,
            z: w.z + Math.sin(t * 0.48 + w.phase) * 0.55,
            life: dt * 1.6 + 0.01, size: 0.25, glyph: '*°·',
            color: [w.col[0] * pulse, w.col[1] * pulse, w.col[2] * pulse],
            alpha: 0.92, alphaEnd: 0.5,
          });
        }
      }

      // ---------- CALM FRESH MORNING AUTUMN WEATHER ----------
      if (morningK > 0.04) {
        leafAcc += dt * 19 * morningK;
        while (leafAcc >= 1) {
          leafAcc -= 1;
          const pick = Math.random();
          const col = pick < 0.38
            ? [0.96, 0.74, 0.14]
            : pick < 0.74
              ? [0.94, 0.42, 0.08]
              : [0.84, 0.18, 0.10];
          fxB.spawn({
            x: focus.x + (Math.random() - 0.5) * 36,
            y: 4.5 + Math.random() * 4.8,
            z: focus.z + (Math.random() - 0.5) * 30,
            vx: 0.45 + Math.random() * 0.55,
            vy: -0.56 - Math.random() * 0.32,
            vz: (Math.random() - 0.5) * 0.35,
            life: 6.8 + Math.random() * 3.0,
            size: 0.24 + Math.random() * 0.11,
            glyph: ",`'~*",
            color: col, colorEnd: [col[0] * 0.55, col[1] * 0.55, col[2] * 0.55],
            alpha: 0.94 * morningK, alphaEnd: 0,
            spin: (Math.random() - 0.5) * 3.8, drag: 0.22,
          });
        }

        moteAcc += dt * 11 * morningK;
        while (moteAcc >= 1) {
          moteAcc -= 1;
          fxA.spawn({
            x: focus.x + (Math.random() - 0.5) * 32,
            y: 0.35 + Math.random() * 3.0,
            z: focus.z + (Math.random() - 0.5) * 28,
            vx: 0.16 + (Math.random() - 0.5) * 0.24,
            vy: 0.12 + Math.random() * 0.18,
            vz: (Math.random() - 0.5) * 0.24,
            life: 3.8 + Math.random() * 2.6, size: 0.13, sizeEnd: 0.05, glyph: "·°*",
            color: [1.38 * morningK, 1.18 * morningK, 0.66 * morningK],
            alpha: 0.80 * morningK, alphaEnd: 0, flicker: 0.28,
          });
        }

        // Delicate sunlit mist curling off the Great Morning Pond
        if (dPond < 48) {
          pondMistAcc += dt * 2.6 * morningK;
          while (pondMistAcc >= 1) {
            pondMistAcc -= 1;
            const a = Math.random() * TAU;
            const rr = Math.random() * (MP.r * 0.85);
            fxB.spawn({
              x: MP.x + Math.cos(a) * rr,
              y: 0.20 + Math.random() * 0.5,
              z: MP.z + Math.sin(a) * rr,
              vx: 0.18, vy: 0.08, vz: -0.10,
              life: 6.2 + Math.random() * 3.0,
              size: 2.6 + Math.random() * 2.2, sizeEnd: 4.5,
              glyph: '~-', color: [0.62, 0.70, 0.72],
              alpha: 0.055 * morningK, alphaEnd: 0,
            });
          }
        }
      }
    },
  };
}

// ---------- Main World Builder ----------
export function createRiverWorld(U, colliders) {
  const L = RIVER_LAYOUT;
  const BF = L.bonfire;
  const CP = L.cursedPool;
  const WM = L.weepingMonolith;
  const RA = L.ruinedAltar;
  const BG = L.graveyardBog;
  const SG = L.shadowGate;
  const DB = L.dawnBrook;
  const MP = L.morningPond;

  const rng = mulberry32(CONFIG.seed + 9001);
  const group = new THREE.Group();
  group.name = 'pilgrimageWorld';

  const treeGeos = [];
  const stoneGeos = [];
  const slabGeos = [];
  const treeSpots = [];
  const slabs = [];
  const bare = [
    { x: BF.x, z: BF.z, r: 2.5 },
    { x: CP.x, z: CP.z, r: CP.r + 1.2 },
    { x: BG.x, z: BG.z, r: BG.r + 1.1 },
    { x: DB.x, z: DB.z, r: DB.r + 1.1 },
    { x: MP.x, z: MP.z, r: MP.r + 1.5 },
    { x: RA.x, z: RA.z, r: 4.0 },
  ];

  // 1. Southern Storm Bonfire
  treeGeos.push(...buildBonfire(rng, BF.x, BF.z));
  colliders.add(BF.x, BF.z, 0.8, 'bonfire');

  // 2. Winding Carved Flagstone Trails (Main Pilgrimage + West Spur + East Ridge Loop)
  const layTrail = (pts, spacing, skipChance = 0.08) => {
    const samples = samplePolyline(pts, spacing);
    for (let i = 1; i < samples.length; i++) {
      if (rng() < skipChance) continue;
      const [tx, tz] = samples[i];
      if (Math.hypot(tx - BF.x, tz - BF.z) < 2.8) continue;
      if (Math.hypot(tx - CP.x, tz - CP.z) < CP.r + 1.4) continue;
      if (Math.hypot(tx - BG.x, tz - BG.z) < BG.r + 1.4) continue;
      if (Math.hypot(tx - DB.x, tz - DB.z) < DB.r + 1.4) continue;
      if (Math.hypot(tx - MP.x, tz - MP.z) < MP.r + 1.2) continue;

      const ox = tx + range(rng, -0.5, 0.5);
      const oz = tz + range(rng, -0.5, 0.5);
      const sides = 5 + Math.floor(rng() * 3);
      const r = range(rng, 0.68, 1.12);
      const poly = [];
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * TAU + range(rng, -0.2, 0.2);
        const rk = r * range(rng, 0.76, 1.08);
        poly.push([Math.cos(a) * rk, Math.sin(a) * rk]);
      }
      const slab = slabGeometry(poly, { top: 0.038, inset: 0.06, drop: 0.035 });
      slab.translate(ox, 0, oz);
      const isWarm = Math.hypot(ox - MP.x, oz - MP.z) < 95;
      carve(slab, {
        col: (px, py, pz) => mul(isWarm ? WARM_STONE : STONE, 0.65 + 0.4 * fbm2(px * 1.8, pz * 1.8, 2)),
        moss: isWarm ? 0.22 : 0.48,
        ao: 0.85,
        edge: (px, py, pz, nx, ny) => (ny > 0.5 && ny < 0.95 ? 1 : 0),
      });
      slabGeos.push(slab);
      slabs.push({ x: ox, z: oz, r, outline: poly.map(([px, pz]) => [ox + px, oz + pz]) });
    }
  };
  layTrail(L.mainPath, 2.7, 0.06);
  layTrail(L.westSpur, 3.0, 0.16);
  layTrail(L.eastSpur, 3.1, 0.18);

  // 3. Guiding Lantern Posts along the routes
  for (const [lx, lz, tone] of L.lanterns) {
    treeGeos.push(...buildLanternPost(rng, lx, lz, range(rng, 0, TAU), tone));
    colliders.add(lx, lz, 0.28, 'lantern');
  }

  // 4. Landmark — Sunken Arcane Mirror Ring (Region 2)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.25;
    const sx = CP.x + Math.cos(a) * (CP.r + 2.8);
    const sz = CP.z + Math.sin(a) * (CP.r + 2.8);
    if (distToAnyPath(sx, sz) < 3.4) continue;
    const h = range(rng, 3.2, 5.2);
    stoneGeos.push(buildStandingStone(rng, sx, sz, { h, w: 1.05, d: 0.85, yaw: -a, broken: i % 2 === 0 }));
    colliders.add(sx, sz, 0.62, 'stone');
  }

  // 5. Landmark — The Weeping Monolith (Secret West Spur)
  stoneGeos.push(...buildObelisk(rng, WM.x, WM.z, { h: 9.2, w: 1.75, yaw: 0.35, dark: true }));
  colliders.add(WM.x, WM.z, 1.15, 'stone');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const rx = WM.x + Math.cos(a) * 7.8;
    const rz = WM.z + Math.sin(a) * 7.8;
    if (distToAnyPath(rx, rz) < 3.2) continue;
    stoneGeos.push(buildStandingStone(rng, rx, rz, { h: range(rng, 2.4, 3.8), w: 0.85, d: 0.7, yaw: -a, fallen: i === 2, broken: i % 2 === 1 }));
    if (i !== 2) colliders.add(rx, rz, 0.55, 'stone');
  }

  // 6. Landmark — Ruined Cloister & Forgotten Altar (Region 3)
  stoneGeos.push(...buildAltar(rng, RA.x, RA.z));
  colliders.add(RA.x, RA.z, 1.35, 'stone');
  stoneGeos.push(...buildRuinedArch(rng, RA.x - 10, RA.z + 6, { yaw: 0.35, span: 5.0, h: 4.8, broken: false }, colliders));
  stoneGeos.push(...buildRuinedArch(rng, RA.x + 10, RA.z - 5, { yaw: 0.45, span: 5.0, h: 4.6, broken: true }, colliders));
  stoneGeos.push(...buildRuinedArch(rng, RA.x - 3, RA.z - 11, { yaw: -0.2, span: 4.8, h: 5.0, broken: true }, colliders));

  // 7. Landmark — The Lantern Graveyard (Secret East Spur)
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + range(rng, -0.15, 0.15);
    const rr = BG.r + range(rng, 3.2, 13.5);
    const gx = BG.x + Math.cos(a) * rr;
    const gz = BG.z + Math.sin(a) * rr;
    if (distToAnyPath(gx, gz) < 3.5) continue;
    stoneGeos.push(buildGravestone(rng, gx, gz, -a + range(rng, -0.3, 0.3)));
    colliders.add(gx, gz, 0.45, 'stone');
  }
  stoneGeos.push(...buildRuinedArch(rng, BG.x - 10, BG.z + 1, { yaw: Math.PI * 0.5, span: 4.4, h: 4.2, broken: true }, colliders));

  // 8. Landmark — The Twin Shadow Gates (Region 4 Transition)
  stoneGeos.push(...buildRuinedArch(rng, SG.x, SG.z, { yaw: -0.42, span: 6.4, h: 6.4, broken: false }, colliders));
  stoneGeos.push(...buildRuinedArch(rng, SG.x + 5, SG.z - 14, { yaw: -0.30, span: 6.0, h: 5.6, broken: true }, colliders));

  // 9. Landmark — Sunlit Autumn Sanctuary Arch, Obelisk & Pond Shore Stones (Region 6)
  stoneGeos.push(...buildRuinedArch(rng, 98, -109, { yaw: -0.58, span: 6.0, h: 5.4, broken: false, warm: true }, colliders));
  stoneGeos.push(...buildObelisk(rng, MP.x + 19, MP.z - 14, { h: 6.4, w: 1.2, yaw: 0.6, dark: false }));
  colliders.add(MP.x + 19, MP.z - 14, 0.85, 'stone');

  // Peaceful shore stones framing the Great Morning Pond & Dawn Brook
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + range(rng, -0.16, 0.16);
    const bx = MP.x + Math.cos(a) * (MP.r + range(rng, 0.6, 2.4));
    const bz = MP.z + Math.sin(a) * (MP.r + range(rng, 0.6, 2.4));
    if (Math.hypot(bx - 103, bz - (-112)) < 6.5) continue; // Keep sanctuary entrance wide open
    const br = range(rng, 0.65, 1.45);
    stoneGeos.push(buildBoulder(rng, bx, bz, br));
    colliders.add(bx, bz, br * 0.82, 'boulder');
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    const bx = DB.x + Math.cos(a) * (DB.r + range(rng, 0.5, 1.8));
    const bz = DB.z + Math.sin(a) * (DB.r + range(rng, 0.5, 1.8));
    if (distToAnyPath(bx, bz) < 3.6) continue;
    const br = range(rng, 0.55, 1.1);
    stoneGeos.push(buildBoulder(rng, bx, bz, br));
    colliders.add(bx, bz, br * 0.8, 'boulder');
  }

  // 10. Multi-Biome Forest Placement (~310 trees across 360m x 360m)
  const placed = [];
  const canPlaceTree = (x, z, minClear) => {
    if (Math.hypot(x, z) > 186) return false;
    if (Math.hypot(x - BF.x, z - BF.z) < 9.5) return false;
    if (Math.hypot(x - CP.x, z - CP.z) < CP.r + 5.2) return false;
    if (Math.hypot(x - WM.x, z - WM.z) < 10.5) return false;
    if (Math.hypot(x - RA.x, z - RA.z) < 12.5) return false;
    if (Math.hypot(x - BG.x, z - BG.z) < BG.r + 8.5) return false;
    if (Math.hypot(x - SG.x, z - SG.z) < 9.5) return false;
    if (Math.hypot(x - DB.x, z - DB.z) < DB.r + 4.8) return false;
    if (Math.hypot(x - MP.x, z - MP.z) < MP.r + 6.5) return false;
    if (distToAnyPath(x, z) < 5.2) return false;
    for (const p of placed) {
      if (Math.hypot(x - p.x, z - p.z) < minClear) return false;
    }
    return true;
  };

  // Dedicated vibrant Autumn Oak & Silver Birch crown framing the Sunlit Sanctuary Pond
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * TAU + range(rng, -0.1, 0.1);
    const rr = MP.r + range(rng, 7.2, 24.0);
    const x = MP.x + Math.cos(a) * rr;
    const z = MP.z + Math.sin(a) * rr;
    if (!canPlaceTree(x, z, 5.2)) continue;
    const s = range(rng, 0.92, 1.35);
    if (i % 4 === 0) treeGeos.push(...buildSilverBirch(rng, x, z, s));
    else treeGeos.push(...buildAutumnOak(rng, x, z, s));
    colliders.add(x, z, 0.42 * s, 'trunk');
    treeSpots.push({ x, z, r: 2.6 * s });
    placed.push({ x, z });
  }

  // World-wide biome-aware forest fill (concentrated near playable zones & corridors for rich density)
  for (let attempt = 0; attempt < 1800 && placed.length < 310; attempt++) {
    const a = rng() * TAU;
    const rr = Math.sqrt(rng()) * 184;
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr;
    const dPath = distToAnyPath(x, z);
    const dPond = Math.hypot(x - MP.x, z - MP.z);
    // Keep forest thick near trails and clearings, slightly looser in far corners
    if (dPath > 42 && dPond > 55 && rng() < 0.65) continue;
    if (!canPlaceTree(x, z, dPath < 16 ? 5.6 : 7.8)) continue;

    const s = range(rng, 0.88, 1.38);
    if (dPond < 78) {
      // Sunlit Sanctuary & Whispering Amber Woods
      if (rng() < 0.30) treeGeos.push(...buildSilverBirch(rng, x, z, s));
      else treeGeos.push(...buildAutumnOak(rng, x, z, s));
    } else if (dPond < 128) {
      // Twilight Mist Transition Zone
      const pick = rng();
      if (pick < 0.32) treeGeos.push(...buildAutumnOak(rng, x, z, s * 0.92));
      else if (pick < 0.48) treeGeos.push(...buildSilverBirch(rng, x, z, s * 0.9));
      else treeGeos.push(...buildDarkPine(rng, x, z, s, TWILIGHT_PINE));
    } else {
      // Deep Dark Storm Woods & Bone-Wood
      const nearRuins = Math.hypot(x - RA.x, z - RA.z) < 42 || Math.hypot(x - BG.x, z - BG.z) < 35;
      if (rng() < (nearRuins ? 0.52 : 0.26)) treeGeos.push(...buildDeadTree(rng, x, z, s));
      else treeGeos.push(...buildDarkPine(rng, x, z, s, DARK_PINE));
    }

    colliders.add(x, z, 0.42 * s, 'trunk');
    treeSpots.push({ x, z, r: 2.6 * s });
    placed.push({ x, z });
  }

  // Scattered wilderness boulders
  for (let i = 0; i < 42; i++) {
    const a = rng() * TAU;
    const rr = range(rng, 18, 172);
    const bx = Math.cos(a) * rr;
    const bz = Math.sin(a) * rr;
    if (distToAnyPath(bx, bz) < 4.5) continue;
    if (Math.hypot(bx - CP.x, bz - CP.z) < CP.r + 3.5) continue;
    if (Math.hypot(bx - BG.x, bz - BG.z) < BG.r + 3.5) continue;
    if (Math.hypot(bx - DB.x, bz - DB.z) < DB.r + 3.5) continue;
    if (Math.hypot(bx - MP.x, bz - MP.z) < MP.r + 5.0) continue;
    const br = range(rng, 0.7, 1.6);
    stoneGeos.push(buildBoulder(rng, bx, bz, br));
    colliders.add(bx, bz, br * 0.85, 'boulder');
  }

  // 11. Merge static meshes (only 3 draw calls for the entire 360m world!)
  const mat = createAsciiObjectMaterial(U, { fadeNearPlayer: true, side: THREE.DoubleSide });
  const stoneMat = createCarvedGlyphMaterial(U, STONE_LOOK);
  const slabMat = createCarvedGlyphMaterial(U, SLAB_LOOK);

  if (treeGeos.length) {
    const treesMesh = new THREE.Mesh(mergeGeometries(treeGeos), mat);
    treesMesh.name = 'pilgrimageTrees';
    group.add(treesMesh);
  }
  if (stoneGeos.length) {
    const stonesMesh = new THREE.Mesh(mergeGeometries(stoneGeos), stoneMat);
    stonesMesh.name = 'pilgrimageStones';
    group.add(stonesMesh);
  }
  if (slabGeos.length) {
    const slabsMesh = new THREE.Mesh(mergeGeometries(slabGeos), slabMat);
    slabsMesh.name = 'pilgrimageTrails';
    group.add(slabsMesh);
  }
  markCaster(group);

  // 12. Add the 4 custom ASCII water bodies
  group.add(createPoolMesh(U, CP, 0.0, 'cursedArcanePool'));
  group.add(createPoolMesh(U, BG, 0.15, 'graveyardBogPool'));
  group.add(createPoolMesh(U, DB, 0.55, 'dawnBrookPool'));
  group.add(createPoolMesh(U, MP, 1.0, 'greatMorningPond'));

  // 13. Smart Grass Density: concentrates blades richly around all 6 regions & trails
  //     so the 260k grass instances look lush across the full 400m extent
  const density = (x, z) => {
    const r = Math.hypot(x, z);
    if (r >= 194) return 0;
    if (Math.hypot(x - BF.x, z - BF.z) < 2.4) return 0;
    if (Math.hypot(x - CP.x, z - CP.z) < CP.r + 1.0) return 0;
    if (Math.hypot(x - BG.x, z - BG.z) < BG.r + 1.0) return 0;
    if (Math.hypot(x - DB.x, z - DB.z) < DB.r + 1.0) return 0;
    if (Math.hypot(x - MP.x, z - MP.z) < MP.r + 1.3) return 0;
    if (Math.hypot(x - RA.x, z - RA.z) < 3.6) return 0;

    const dPath = distToAnyPath(x, z);
    const dPond = Math.hypot(x - MP.x, z - MP.z);
    const dStart = Math.hypot(x - BF.x, z - BF.z);
    const dRuins = Math.hypot(x - RA.x, z - RA.z);

    // Concentrate grass generously along trails, clearings, and the big sanctuary meadow
    let focusK = 0.18;
    if (dPond < 44) focusK = Math.max(focusK, 1.0);
    if (dStart < 28) focusK = Math.max(focusK, 0.85);
    if (dRuins < 24) focusK = Math.max(focusK, 0.72);
    if (dPath < 26) focusK = Math.max(focusK, 1.0 - smooth01((dPath - 8) / 18) * 0.75);

    // Lightly trodden stone footpath
    if (dPath < 2.1) focusK *= 0.12 + 0.35 * (dPath / 2.1);

    const edgeFade = r > 176 ? 1 - (r - 176) / 18 : 1;
    return focusK * edgeFade * (0.58 + 0.42 * fbm2(x * 0.06 + 2.1, z * 0.06 - 1.4));
  };

  return {
    worldId: 'i++',
    extent: L.extent,
    group,
    treeSpots,
    bare,
    slabs,
    nest: null,
    bonfire: { x: BF.x, z: BF.z },
    material: mat,
    stoneMaterial: stoneMat,
    slabMaterial: slabMat,
    breakables: [],
    grass: { replace: true, density, height: 1, ash: 0 },
    sky: SKY_STORM,
    scarInk: [0.025, 0.032, 0.042],
    ambience: createPilgrimageAmbience(),
  };
}
