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

// `i++` — The Storm-to-Dawn Journey:
// Start at the South-West bonfire inside a freezing, dark, magical midnight storm (rain, rolling
// mist, glowing arcane pool, standing stones, and double-flash lightning with wind gusts).
// Follow the winding stone trail north-east through the Shadow Gate and Mist Gorge to emerge into
// a calm, fresh golden morning clearing with swaying autumn oaks and a clean, bright pond.

export const RIVER_LAYOUT = Object.freeze({
  bound: 66,
  arenaRadius: 68,
  bonfire: { x: -32, z: 36 },
  spawn: { x: -31.2, z: 39.2 },
  horse: { x: -24, z: 32 },
  cursedPool: { x: -20, z: 10, r: 5.4 },
  morningPond: { x: 28, z: -32, r: 7.6 },
  // Winding ~145m S-curve trail from the dark storm bonfire to the sunlit autumn pond
  path: [
    [-32, 36], [-32, 26], [-26, 18], [-14, 15], [-4, 11],
    [4, 4], [9, -6], [6, -16], [13, -24], [21, -28],
  ],
});

export const RIVER_WORLD = Object.freeze({
  arenaRadius: RIVER_LAYOUT.arenaRadius,
  playerBound: RIVER_LAYOUT.bound,
  dragonBound: RIVER_LAYOUT.bound,
  bonfire: { x: RIVER_LAYOUT.bonfire.x, z: RIVER_LAYOUT.bonfire.z },
  horseSpawn: { x: RIVER_LAYOUT.horse.x, z: RIVER_LAYOUT.horse.z },
  playerSpawn: { x: RIVER_LAYOUT.spawn.x, z: RIVER_LAYOUT.spawn.z },
  dragonSleep: { x: -20, z: 16, yaw: 0 },
  bossTriggerZ: -1000,
  wakeRadius: 0,
});

// Sky & lighting presets (linear RGB calibrated to AVADRA's lighting model)
const STORM_SKY = Object.freeze({
  moonColor: [0.24, 0.36, 0.68],
  moonDir: [-0.35, 0.62, -0.70],
  ambient: [0.014, 0.022, 0.046],
  fogColor: [0.006, 0.011, 0.024],
  fogNear: 14,
  fogFar: 46,
});

const MORNING_SKY = Object.freeze({
  moonColor: [1.05, 0.82, 0.52],
  moonDir: [0.65, 0.52, -0.55],
  ambient: [0.125, 0.135, 0.118],
  fogColor: [0.14, 0.18, 0.20],
  fogNear: 34,
  fogFar: 96,
});

// Foliage palettes (linear)
const DARK_PINE = [
  [0.06, 0.12, 0.11],
  [0.05, 0.10, 0.12],
  [0.07, 0.13, 0.10],
];
const AUTUMN_LEAF = [
  [0.42, 0.30, 0.06], // sunlit gold
  [0.44, 0.18, 0.04], // burnt orange
  [0.38, 0.08, 0.05], // deep autumn crimson
  [0.36, 0.16, 0.06], // warm copper
  [0.46, 0.25, 0.05], // amber maple
];
const AUTUMN_BARK = [0.16, 0.11, 0.08];

// ---------- small math / curve helpers ----------
const lerp = (a, b, t) => a + (b - a) * t;
const smooth01 = (t) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

function samplePolyline(pts, step = 1.8) {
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

// ---------- custom tree builders ----------
function buildDarkPine(rng, x, z, s) {
  const parts = [];
  const trunkH = 2.2 * s;
  const trunk = prep(new THREE.CylinderGeometry(0.12 * s, 0.30 * s, trunkH + 1.6 * s, 6, 2));
  trunk.translate(0, (trunkH + 1.6 * s) / 2, 0);
  paint(trunk, { col: mul(BARK, 0.72), flag: FLAG.STONE, sway: 0.05, ao: 0.55 });
  parts.push(trunk);

  const tiers = 4;
  const col = DARK_PINE[Math.floor(rng() * DARK_PINE.length)];
  const seed = rng() * 50;
  const top = trunkH + tiers * 1.55 * s + 1.0 * s;
  for (let t = 0; t < tiers; t++) {
    const r = (2.15 - t * 0.42) * s;
    const h = 2.55 * s;
    const cone = prep(new THREE.ConeGeometry(r, h, 9, 2, true));
    cone.rotateY(rng() * TAU);
    const y0 = trunkH + t * 1.55 * s;
    cone.translate(0, y0 + h / 2, 0);
    lumpy(cone, r * 0.32, 1.6 / s, seed + t, new THREE.Vector3(0, y0 + h / 2, 0));
    paint(cone, {
      col: (px, py, pz) => mul(col, 0.6 + 0.6 * fbm2(px * 1.2 + seed, pz * 1.2 + py, 2)),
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
  const trunkH = range(rng, 3.0, 4.1) * s;
  const trunk = prep(new THREE.CylinderGeometry(0.18 * s, 0.38 * s, trunkH, 7, 3));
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
  const canopyTop = trunkH + 3.5 * s;
  const seed = rng() * 100;

  for (let b = 0; b < nBlobs; b++) {
    const r = range(rng, 1.35, 2.2) * s;
    const ico = prep(new THREE.IcosahedronGeometry(r, 1));
    const a = (b / nBlobs) * TAU + rng() * 0.8;
    const d = b === 0 ? 0 : range(rng, 0.85, 1.75) * s;
    const off = new THREE.Vector3(
      Math.cos(a) * d,
      range(rng, -0.45, 0.85) * s + (b === 0 ? 0.75 * s : 0),
      Math.sin(a) * d,
    );
    ico.scale(1, 0.82, 1);
    lumpy(ico, r * 0.38, 1.25 / s, seed + b);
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
        return mul(base, 0.78 + 0.48 * n);
      },
      flag: FLAG.LEAF,
      sway: (px, py) => 0.55 + 0.6 * Math.max(0, (py - canopyBottom) / (canopyTop - canopyBottom)),
      ao: (px, py) => 0.62 + 0.38 * Math.max(0, Math.min(1, (py - canopyBottom) / (canopyTop - canopyBottom))),
    });
    parts.push(ico);
  }
  for (const g of parts) g.translate(x, 0, z);
  return parts;
}

// ---------- custom ASCII water disc shader (cursed arcane pool + bright morning pond) ----------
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
  uniform float uStyle;    // 0.0 = dark arcane pool, 1.0 = clean bright morning pond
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
    // Soft organic shoreline wobble
    float ang = atan(rel.y, rel.x);
    float edgeR = R + sin(ang * 3.0 + 0.7) * 0.42 + cos(ang * 5.0 - 1.1) * 0.24;
    float bank = edgeR - d; // >0 inside water, <0 on wet shore

    if (bank < -0.95) discard;

    float t = uTime;
    float sh = shadowAt(vW + vec3(0.0, 0.06, 0.0));
    vec3 L = ambientAt(vec3(0.0, 1.0, 0.0)) + uMoonColor * max(uMoonDir.y, 0.0) * sh * 0.95
           + pointLights(vW + vec3(0.0, 0.06, 0.0), vec3(0.0, 1.0, 0.0), 0.35);

    // Wet shore ring
    if (bank < 0.0) {
      vec2 g = vec2(vW.x, -vW.z) / vec2(0.30, 0.42);
      g.x += step(1.0, mod(floor(g.y), 2.0)) * 0.5;
      vec2 cell = floor(g);
      vec2 f = fract(g);
      float h = hash12(cell);
      float wet = smoothstep(-0.95, 0.0, bank);
      float m = 0.0;
      if (h > mix(0.55, 0.25, wet)) {
        float idx = g4(uBankG, floor(fract(h * 11.3) * 4.0));
        m = glyphGrad(idx, f, dFdx(g), dFdy(g));
      }
      vec3 darkBase = mix(vec3(0.010, 0.012, 0.018), vec3(0.012, 0.018, 0.032), wet);
      vec3 darkInk  = mix(vec3(0.045, 0.055, 0.085), vec3(0.08, 0.14, 0.22), wet);
      vec3 dawnBase = mix(vec3(0.045, 0.042, 0.030), vec3(0.065, 0.060, 0.042), wet);
      vec3 dawnInk  = mix(vec3(0.14, 0.125, 0.085), vec3(0.24, 0.22, 0.16), wet);
      vec3 base = mix(darkBase, dawnBase, uStyle);
      vec3 ink  = mix(darkInk, dawnInk, uStyle);
      vec3 col = base * L + ink * L * m * 1.35;
      col = applyFog(col, vW);
      gl_FragColor = vec4(col, 0.0);
      return;
    }

    float depth = smoothstep(0.0, R * 0.65, bank);
    float shore = smoothstep(0.0, 1.1, bank);

    // Gentle expanding ripples + breeze wave
    float w1 = sin(d * 2.8 - t * mix(1.3, 1.9, uStyle) + sin(ang * 3.0) * 0.6);
    float w2 = sin(vW.x * 1.9 + vW.z * 1.4 - t * 1.1);
    float w3 = sin(d * 5.5 - t * 2.6 + ang * 2.0) * (1.0 - depth * 0.6);
    float wave = 0.5 + 0.24 * w1 + 0.16 * w2 + 0.10 * w3;

    // Fine ASCII water lattice
    vec2 drift = vec2(t * mix(0.12, 0.26, uStyle), -t * mix(0.08, 0.18, uStyle));
    vec2 fp = (vec2(vW.x, -vW.z) + drift) / vec2(0.31, 0.41);
    fp.x += step(1.0, mod(floor(fp.y), 2.0)) * 0.5;
    vec2 cell = floor(fp);
    vec2 f = fract(fp);
    float h = hash12(cell);
    float var = floor(fract(h * 17.3) * 4.0);

    float glint = smoothstep(0.70, 0.96, 0.5 + 0.5 * sin(vW.x * 2.4 - vW.z * 1.9 + t * 1.8 + sin(d * 1.4)));
    float crest = smoothstep(0.60, 0.88, wave);
    float bright = clamp(crest * 0.7 + glint * 0.65, 0.0, 1.0);
    float rimFoam = (1.0 - smoothstep(0.04, 0.55, bank)) * (0.45 + 0.35 * sin(ang * 9.0 + t * 1.6));

    float idx;
    if (rimFoam > 0.42 || bright > 0.78) idx = g4(uCrestG, var);
    else if (wave > 0.54 || bright > 0.42) idx = g4(uRippleG, var);
    else idx = g3(uDeepG, min(2.0, var));

    float m = glyphGrad(idx, f, dFdx(fp), dFdy(fp));

    vec3 col;
    if (uStyle < 0.5) {
      // Cursed Arcane Mirror Pool: dark indigo-abyss with eerie cyan-violet mystic glints
      vec3 base = mix(vec3(0.012, 0.016, 0.036), vec3(0.005, 0.006, 0.020), depth);
      vec3 ink = mix(vec3(0.05, 0.10, 0.22), vec3(0.24, 0.62, 0.92), smoothstep(0.35, 0.90, bright + rimFoam * 0.5));
      float runePulse = 0.5 + 0.5 * sin(t * 1.8 - d * 1.4);
      col = base * L + ink * L * m * (1.05 + 0.65 * bright);
      // Faint mystic inner glow pulsing in the depths
      col += vec3(0.05, 0.18, 0.32) * (1.0 - smoothstep(0.0, R * 0.75, d)) * (0.25 + 0.45 * runePulse) * (0.3 + 0.9 * m);
    } else {
      // Clean Bright Morning Pond: crystal turquoise-emerald shallow rim, clear azure depths, warm sun sparkles
      vec3 shallowC = vec3(0.075, 0.165, 0.155);
      vec3 deepC    = vec3(0.032, 0.105, 0.145);
      vec3 base = mix(shallowC, deepC, depth) * (0.85 + 0.15 * shore);
      vec3 ink = mix(vec3(0.16, 0.36, 0.42), vec3(0.68, 0.86, 0.88), smoothstep(0.25, 0.85, bright));
      ink = mix(ink, vec3(0.95, 0.92, 0.78), smoothstep(0.65, 0.95, glint));
      col = base * L + ink * L * m * (1.05 + 0.55 * bright + 0.45 * rimFoam);
      // Warm golden morning sun-shimmer on the ripples
      col += uMoonColor * vec3(0.45, 0.42, 0.32) * glint * (0.45 + 0.55 * crest) * sh * 0.52;
      // Occasional tiny floating autumn leaf fleck on the clean pond surface
      float leafH = hash12(cell + vec2(31.7, 19.3));
      if (leafH > 0.972 && shore > 0.2) {
        vec3 leafC = leafH > 0.986 ? vec3(0.85, 0.42, 0.08) : vec3(0.92, 0.68, 0.12);
        col = mix(col, leafC * L * 1.45, m * 0.85);
      }
    }

    col = applyFog(col, vW);
    gl_FragColor = vec4(col, 0.0);
  }
`;

function createPoolMesh(U, { x, z, r }, style) {
  const geo = new THREE.CircleGeometry(r + 1.45, 48);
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
  mesh.name = style > 0.5 ? 'morningPond' : 'cursedPool';
  return mesh;
}

// ---------- Storm-to-Morning Dynamic Ambience ----------
function createJourneyAmbience() {
  const L = RIVER_LAYOUT;
  const CP = L.cursedPool;
  const MP = L.morningPond;

  let t = 0;
  let curDawn = 0; // 0 = dark cold storm, 1 = calm fresh morning sanctuary
  let rainAcc = 0;
  let stormMistAcc = 0;
  let sporeAcc = 0;
  let leafAcc = 0;
  let moteAcc = 0;
  let pondMistAcc = 0;

  let lightningTimer = 4.0;
  let flash = 0;
  let doubleStrike = false;

  let poolLight = null;
  let pondLight = null;
  let boltLight = null;
  const guideLights = [];

  // Pale spirit wisps hovering around the Cursed Pool & Shadow Gate
  const wisps = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * TAU;
    const isGate = i >= 8;
    return {
      x: isGate ? 4 + (i - 9.5) * 2.8 : CP.x + Math.cos(a) * (CP.r + 0.6),
      z: isGate ? 4 + ((i % 2) * 2 - 1) * 1.4 : CP.z + Math.sin(a) * (CP.r + 0.6),
      y: 0.9 + (i % 3) * 0.35,
      phase: i * 1.37,
    };
  });

  const applySkyBlend = (game, d, bolt) => {
    const U = game.U;
    if (!U) return;

    const ambR = lerp(STORM_SKY.ambient[0], MORNING_SKY.ambient[0], d) + bolt * 0.28;
    const ambG = lerp(STORM_SKY.ambient[1], MORNING_SKY.ambient[1], d) + bolt * 0.36;
    const ambB = lerp(STORM_SKY.ambient[2], MORNING_SKY.ambient[2], d) + bolt * 0.56;
    U.uAmbient?.value?.setRGB(ambR, ambG, ambB);

    const moonR = lerp(STORM_SKY.moonColor[0], MORNING_SKY.moonColor[0], d) + bolt * 0.95;
    const moonG = lerp(STORM_SKY.moonColor[1], MORNING_SKY.moonColor[1], d) + bolt * 1.15;
    const moonB = lerp(STORM_SKY.moonColor[2], MORNING_SKY.moonColor[2], d) + bolt * 1.65;
    U.uMoonColor?.value?.setRGB(moonR, moonG, moonB);

    const fogR = lerp(STORM_SKY.fogColor[0], MORNING_SKY.fogColor[0], d) + bolt * 0.035;
    const fogG = lerp(STORM_SKY.fogColor[1], MORNING_SKY.fogColor[1], d) + bolt * 0.048;
    const fogB = lerp(STORM_SKY.fogColor[2], MORNING_SKY.fogColor[2], d) + bolt * 0.082;
    U.uFogColor?.value?.setRGB(fogR, fogG, fogB);

    if (U.uFogNear) U.uFogNear.value = lerp(STORM_SKY.fogNear, MORNING_SKY.fogNear, d);
    if (U.uFogFar) U.uFogFar.value = lerp(STORM_SKY.fogFar, MORNING_SKY.fogFar, d);

    if (U.uMoonDir?.value?.set) {
      U.uMoonDir.value.set(
        lerp(STORM_SKY.moonDir[0], MORNING_SKY.moonDir[0], d),
        lerp(STORM_SKY.moonDir[1], MORNING_SKY.moonDir[1], d),
        lerp(STORM_SKY.moonDir[2], MORNING_SKY.moonDir[2], d),
      ).normalize();
    }

    // Keep sky clear colour matched to fog colour for seamless morning sky
    if (game.scene?.background?.isColor && U.uFogColor?.value) {
      game.scene.background.copy(U.uFogColor.value);
    }
  };

  return {
    setup(game) {
      poolLight = game.lights?.add?.({
        x: CP.x, y: 1.4, z: CP.z,
        color: [0.22, 0.62, 1.15], intensity: 2.2, radius: 13, flicker: 0.25,
      }) ?? null;

      pondLight = game.lights?.add?.({
        x: MP.x, y: 2.2, z: MP.z,
        color: [1.15, 0.90, 0.56], intensity: 2.8, radius: 19, flicker: 0.06,
      }) ?? null;

      boltLight = game.lights?.add?.({
        x: 0, y: 12, z: 0,
        color: [0.55, 0.78, 1.45], intensity: 0, radius: 42, flicker: 0,
      }) ?? null;

      // Subtle guiding lantern glows along the misty middle trail
      for (const [gx, gz, col] of [
        [-14, 15, [0.28, 0.75, 1.05]],
        [4, 4,    [0.35, 0.85, 0.95]],
        [9, -6,   [0.65, 0.72, 0.58]],
        [13, -24, [1.05, 0.78, 0.36]],
      ]) {
        const gl = game.lights?.add?.({
          x: gx, y: 1.2, z: gz, color: col, intensity: 1.15, radius: 7.5, flicker: 0.18,
        });
        if (gl) guideLights.push(gl);
      }
    },

    setVisible() {},

    update(dt, game) {
      t += dt;
      const focus = game.U?.uFocus?.value;
      const fxA = game.fx?.add;
      const fxB = game.fx?.alpha;
      if (!focus || !fxA || !fxB) return;

      // Smooth biome progress: 0 at dark storm / cursed pool, 1 inside the morning autumn sanctuary
      const dPond = Math.hypot(focus.x - MP.x, focus.z - MP.z);
      const targetDawn = 1 - smooth01((dPond - 17) / 29);
      curDawn += (targetDawn - curDawn) * (1 - Math.exp(-dt * 1.45));
      const stormK = 1 - curDawn;

      // Double-flash lightning in the storm zone + sudden storm wind gust through the grass
      if (stormK > 0.35) {
        lightningTimer -= dt;
        if (lightningTimer <= 0) {
          flash = 1.0;
          doubleStrike = Math.random() < 0.55;
          lightningTimer = 5.5 + Math.random() * 8.0;
          if (boltLight) {
            boltLight.x = focus.x + (Math.random() - 0.5) * 18;
            boltLight.z = focus.z + (Math.random() - 0.5) * 18;
          }
          game.world?.gust?.(focus.x, focus.z, 1.15 * stormK, 22);
        }
      }
      if (flash > 0) {
        flash = Math.max(0, flash - dt * 4.4);
        if (doubleStrike && flash < 0.25 && flash > 0.05) {
          flash = 0.88;
          doubleStrike = false;
        }
      }
      const effectiveBolt = flash * stormK;
      if (boltLight) boltLight.intensity = effectiveBolt * 4.2;

      applySkyBlend(game, curDawn, effectiveBolt);

      // ---------- ZONE 1: COLD MAGICAL STORM ----------
      if (stormK > 0.04) {
        // Slanting cold rain
        rainAcc += dt * 62 * stormK;
        while (rainAcc >= 1) {
          rainAcc -= 1;
          fxA.spawn({
            x: focus.x + (Math.random() - 0.5) * 38,
            y: 5.5 + Math.random() * 4.0,
            z: focus.z + (Math.random() - 0.5) * 30,
            vx: -1.5,
            vy: -14.0 - Math.random() * 3.0,
            vz: 0.45,
            life: 0.52,
            size: 0.18,
            glyph: "|/\\'",
            color: [
              (0.30 + effectiveBolt * 0.8) * stormK,
              (0.48 + effectiveBolt * 0.9) * stormK,
              (0.75 + effectiveBolt * 1.1) * stormK,
            ],
            alpha: 0.48 * stormK,
            alphaEnd: 0.08,
          });
        }

        // Low cold creeping storm mist
        stormMistAcc += dt * 4.2 * stormK;
        while (stormMistAcc >= 1) {
          stormMistAcc -= 1;
          fxB.spawn({
            x: focus.x + (Math.random() - 0.5) * 36,
            y: 0.3 + Math.random() * 0.9,
            z: focus.z + (Math.random() - 0.5) * 28,
            vx: 0.35, vy: 0.02, vz: 0.22,
            life: 7.0 + Math.random() * 3.5,
            size: 2.8 + Math.random() * 2.4,
            sizeEnd: 4.8,
            glyph: '~-',
            color: [0.14, 0.20, 0.34],
            alpha: 0.085 * stormK,
            alphaEnd: 0,
          });
        }

        // Floating arcane cyan-violet frost spores
        sporeAcc += dt * 6.5 * stormK;
        while (sporeAcc >= 1) {
          sporeAcc -= 1;
          const violet = Math.random() < 0.4;
          fxA.spawn({
            x: focus.x + (Math.random() - 0.5) * 32,
            y: 0.3 + Math.random() * 2.2,
            z: focus.z + (Math.random() - 0.5) * 26,
            vx: (Math.random() - 0.5) * 0.35,
            vy: 0.35 + Math.random() * 0.45,
            vz: (Math.random() - 0.5) * 0.35,
            life: 2.8 + Math.random() * 2.2,
            size: 0.14, sizeEnd: 0.05,
            glyph: "·°*+",
            color: violet ? [0.55, 0.32, 1.35] : [0.22, 0.95, 1.45],
            alpha: 0.85 * stormK, alphaEnd: 0,
            flicker: 0.4,
          });
        }

        // Pale hovering spirit wisps around the Cursed Pool & Shadow Gate
        for (const w of wisps) {
          if (Math.hypot(w.x - focus.x, w.z - focus.z) > 36) continue;
          const pulse = (0.65 + 0.35 * Math.sin(t * 2.4 + w.phase)) * stormK;
          fxA.spawn({
            x: w.x + Math.cos(t * 0.55 + w.phase) * 0.5,
            y: w.y + Math.sin(t * 1.45 + w.phase) * 0.24,
            z: w.z + Math.sin(t * 0.48 + w.phase) * 0.5,
            life: dt * 1.6 + 0.01,
            size: 0.24,
            glyph: '*°·',
            color: [0.35 * pulse, 1.25 * pulse, 1.75 * pulse],
            alpha: 0.92, alphaEnd: 0.5,
          });
        }
      }

      // ---------- ZONE 2: CALM FRESH MORNING AUTUMN SANCTUARY ----------
      if (curDawn > 0.04) {
        // Gently drifting autumn leaves (gold, amber, crimson)
        leafAcc += dt * 16 * curDawn;
        while (leafAcc >= 1) {
          leafAcc -= 1;
          const pick = Math.random();
          const col = pick < 0.36
            ? [0.95, 0.72, 0.14]   // bright gold
            : pick < 0.72
              ? [0.92, 0.40, 0.08] // autumn orange
              : [0.82, 0.18, 0.10]; // deep crimson
          fxB.spawn({
            x: focus.x + (Math.random() - 0.5) * 34,
            y: 4.2 + Math.random() * 4.5,
            z: focus.z + (Math.random() - 0.5) * 28,
            vx: 0.45 + Math.random() * 0.55,
            vy: -0.58 - Math.random() * 0.32,
            vz: (Math.random() - 0.5) * 0.35,
            life: 6.5 + Math.random() * 3.0,
            size: 0.24 + Math.random() * 0.10,
            glyph: ",`'~*",
            color: col,
            colorEnd: [col[0] * 0.55, col[1] * 0.55, col[2] * 0.55],
            alpha: 0.92 * curDawn,
            alphaEnd: 0,
            spin: (Math.random() - 0.5) * 3.8,
            drag: 0.22,
          });
        }

        // Fresh golden morning sun-motes & pollen drifting over the pond and glade
        moteAcc += dt * 9 * curDawn;
        while (moteAcc >= 1) {
          moteAcc -= 1;
          fxA.spawn({
            x: MP.x + (Math.random() - 0.5) * 26,
            y: 0.35 + Math.random() * 2.8,
            z: MP.z + (Math.random() - 0.5) * 26,
            vx: 0.15 + (Math.random() - 0.5) * 0.25,
            vy: 0.12 + Math.random() * 0.18,
            vz: (Math.random() - 0.5) * 0.25,
            life: 3.8 + Math.random() * 2.6,
            size: 0.13, sizeEnd: 0.05,
            glyph: "·°*",
            color: [1.35 * curDawn, 1.15 * curDawn, 0.65 * curDawn],
            alpha: 0.78 * curDawn, alphaEnd: 0,
            flicker: 0.3,
          });
        }

        // Delicate warm morning mist rising off the crystal pond
        pondMistAcc += dt * 2.2 * curDawn;
        while (pondMistAcc >= 1) {
          pondMistAcc -= 1;
          const a = Math.random() * TAU;
          const rr = Math.random() * (MP.r * 0.85);
          fxB.spawn({
            x: MP.x + Math.cos(a) * rr,
            y: 0.18 + Math.random() * 0.45,
            z: MP.z + Math.sin(a) * rr,
            vx: 0.18, vy: 0.08, vz: -0.10,
            life: 6.0 + Math.random() * 3.0,
            size: 2.2 + Math.random() * 1.8,
            sizeEnd: 3.8,
            glyph: '~-',
            color: [0.58, 0.66, 0.68],
            alpha: 0.055 * curDawn,
            alphaEnd: 0,
          });
        }
      }
    },
  };
}

// ---------- main world builder ----------
export function createRiverWorld(U, colliders) {
  const L = RIVER_LAYOUT;
  const BF = L.bonfire;
  const CP = L.cursedPool;
  const MP = L.morningPond;
  const rng = mulberry32(CONFIG.seed + 4207);

  const group = new THREE.Group();
  group.name = 'riverJourney';

  const treeGeos = [];
  const stoneGeos = [];
  const slabGeos = [];
  const treeSpots = [];
  const bare = [
    { x: BF.x, z: BF.z, r: 2.2 },
    { x: CP.x, z: CP.z, r: CP.r + 1.0 },
    { x: MP.x, z: MP.z, r: MP.r + 1.2 },
  ];
  const slabs = [];

  // 1. Southern Bonfire (rest & respawn point in the dark storm clearing)
  const bfProps = buildBonfire(rng, BF.x, BF.z);
  treeGeos.push(...bfProps);
  colliders.add(BF.x, BF.z, 0.8, 'bonfire');

  // 2. Winding carved flagstone trail from Storm Bonfire -> Shadow Gate -> Mist Gorge -> Morning Pond
  const trailPts = samplePolyline(L.path, 2.35);
  for (let i = 1; i < trailPts.length; i++) {
    const [tx, tz] = trailPts[i];
    if (Math.hypot(tx - BF.x, tz - BF.z) < 2.6) continue;
    if (Math.hypot(tx - CP.x, tz - CP.z) < CP.r + 1.2) continue;
    if (Math.hypot(tx - MP.x, tz - MP.z) < MP.r + 1.0) continue;

    const ox = tx + range(rng, -0.45, 0.45);
    const oz = tz + range(rng, -0.45, 0.45);
    const sides = 5 + Math.floor(rng() * 3);
    const r = range(rng, 0.65, 1.05);
    const pts = [];
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU + range(rng, -0.2, 0.2);
      const rk = r * range(rng, 0.78, 1.08);
      pts.push([Math.cos(a) * rk, Math.sin(a) * rk]);
    }
    const slab = slabGeometry(pts, { top: 0.038, inset: 0.06, drop: 0.035 });
    slab.translate(ox, 0, oz);
    const isMorning = Math.hypot(ox - MP.x, oz - MP.z) < 26;
    carve(slab, {
      col: (px, py, pz) => mul(isMorning ? [0.22, 0.21, 0.18] : STONE, 0.65 + 0.4 * fbm2(px * 1.9, pz * 1.9, 2)),
      moss: isMorning ? 0.22 : 0.45,
      ao: 0.85,
      edge: (px, py, pz, nx, ny) => (ny > 0.5 && ny < 0.95 ? 1 : 0),
    });
    slabGeos.push(slab);
    slabs.push({ x: ox, z: oz, r, outline: pts.map(([px, pz]) => [ox + px, oz + pz]) });
  }

  // 3. Standing-Stone Ring around the Cursed Arcane Pool + Shadow Gate Pillars
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    const sx = CP.x + Math.cos(a) * (CP.r + 2.3);
    const sz = CP.z + Math.sin(a) * (CP.r + 2.3);
    if (distToPolyline(sx, sz, L.path) < 3.0) continue;
    const h = range(rng, 2.8, 4.4);
    const w = range(rng, 0.85, 1.15);
    const d = range(rng, 0.65, 0.9);
    stoneGeos.push(buildStandingStone(rng, sx, sz, { h, w, d, yaw: -a, broken: i % 2 === 0 }));
    colliders.add(sx, sz, Math.max(w, d) * 0.55, 'stone');
  }

  // Shadow Gate framing the midpoint of the journey (path passes cleanly between them)
  for (const [gx, gz, h, yaw] of [
    [0.6, 2.2, 4.6, 0.55],
    [7.4, 5.8, 4.3, 0.55],
    [10.8, -20.5, 3.4, -0.4],
    [16.8, -26.2, 3.2, -0.4],
  ]) {
    stoneGeos.push(buildStandingStone(rng, gx, gz, { h, w: 1.15, d: 0.9, yaw, broken: false }));
    colliders.add(gx, gz, 0.68, 'stone');
  }

  // 4. Smooth Shore Stones & Peaceful Stepping Slabs around the Bright Morning Pond
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + range(rng, -0.18, 0.18);
    const bx = MP.x + Math.cos(a) * (MP.r + range(rng, 0.4, 1.5));
    const bz = MP.z + Math.sin(a) * (MP.r + range(rng, 0.4, 1.5));
    // Keep the trail entrance clear on the south-west bank
    if (Math.hypot(bx - 21, bz - (-28)) < 4.5) continue;
    const br = range(rng, 0.55, 1.15);
    stoneGeos.push(buildBoulder(rng, bx, bz, br));
    colliders.add(bx, bz, br * 0.82, 'boulder');
  }

  // 5. Biome-Separated Forest:
  //    - Dark Pines & Gnarled Dead Trees in the Storm Zone
  //    - Swaying Gold / Orange / Crimson Autumn Oaks ringing the Morning Sanctuary
  const placed = [];
  const canPlaceTree = (x, z, minClear) => {
    const r0 = Math.hypot(x, z);
    if (r0 > 67) return false;
    if (Math.hypot(x - BF.x, z - BF.z) < 8.5) return false;
    if (Math.hypot(x - CP.x, z - CP.z) < CP.r + 3.6) return false;
    if (Math.hypot(x - MP.x, z - MP.z) < MP.r + 4.4) return false;
    if (distToPolyline(x, z, L.path) < 4.3) return false;
    for (const p of placed) {
      if (Math.hypot(x - p.x, z - p.z) < minClear) return false;
    }
    return true;
  };

  // Dedicated ring of gorgeous Autumn Oaks framing the Morning Sanctuary Pond
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU + range(rng, -0.12, 0.12);
    const rr = MP.r + range(rng, 5.2, 13.5);
    const x = MP.x + Math.cos(a) * rr;
    const z = MP.z + Math.sin(a) * rr;
    if (!canPlaceTree(x, z, 4.4)) continue;
    const s = range(rng, 0.9, 1.28);
    treeGeos.push(...buildAutumnOak(rng, x, z, s));
    colliders.add(x, z, 0.42 * s, 'trunk');
    treeSpots.push({ x, z, r: 2.6 * s });
    placed.push({ x, z });
  }

  // Forest fill across the whole 67m world (dark pines & dead trees -> autumn oaks near sanctuary)
  for (let attempt = 0; attempt < 480 && placed.length < 135; attempt++) {
    const a = rng() * TAU;
    const rr = Math.sqrt(rng()) * 66;
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr;
    if (!canPlaceTree(x, z, 5.2)) continue;

    const dPond = Math.hypot(x - MP.x, z - MP.z);
    const s = range(rng, 0.85, 1.32);

    if (dPond < 25) {
      treeGeos.push(...buildAutumnOak(rng, x, z, s));
    } else if (dPond < 36 && rng() < 0.45) {
      treeGeos.push(...buildAutumnOak(rng, x, z, s * 0.92));
    } else if (rng() < 0.28) {
      treeGeos.push(...buildDeadTree(rng, x, z, s));
    } else {
      treeGeos.push(...buildDarkPine(rng, x, z, s));
    }

    colliders.add(x, z, 0.42 * s, 'trunk');
    treeSpots.push({ x, z, r: 2.6 * s });
    placed.push({ x, z });
  }

  // Scatter atmospheric boulders in the dark woods
  for (let i = 0; i < 16; i++) {
    const a = rng() * TAU;
    const rr = range(rng, 10, 56);
    const bx = Math.cos(a) * rr;
    const bz = Math.sin(a) * rr;
    if (Math.hypot(bx - BF.x, bz - BF.z) < 7) continue;
    if (Math.hypot(bx - CP.x, bz - CP.z) < CP.r + 3) continue;
    if (Math.hypot(bx - MP.x, bz - MP.z) < MP.r + 4) continue;
    if (distToPolyline(bx, bz, L.path) < 3.8) continue;
    const br = range(rng, 0.65, 1.35);
    stoneGeos.push(buildBoulder(rng, bx, bz, br));
    colliders.add(bx, bz, br * 0.85, 'boulder');
  }

  // 6. Merge & add static meshes
  const mat = createAsciiObjectMaterial(U, { fadeNearPlayer: true, side: THREE.DoubleSide });
  const stoneMat = createCarvedGlyphMaterial(U, STONE_LOOK);
  const slabMat = createCarvedGlyphMaterial(U, SLAB_LOOK);

  if (treeGeos.length) {
    const treesMesh = new THREE.Mesh(mergeGeometries(treeGeos), mat);
    treesMesh.name = 'journeyTrees';
    group.add(treesMesh);
  }
  if (stoneGeos.length) {
    const stonesMesh = new THREE.Mesh(mergeGeometries(stoneGeos), stoneMat);
    stonesMesh.name = 'journeyStones';
    group.add(stonesMesh);
  }
  if (slabGeos.length) {
    const slabsMesh = new THREE.Mesh(mergeGeometries(slabGeos), slabMat);
    slabsMesh.name = 'journeyPath';
    group.add(slabsMesh);
  }
  markCaster(group);

  // 7. Add the two custom ASCII water bodies (not shadow casters)
  group.add(createPoolMesh(U, CP, 0.0)); // Cursed Arcane Pool
  group.add(createPoolMesh(U, MP, 1.0)); // Clean Bright Morning Pond

  // 8. Grass density: lush meadow in clearings, cleared inside water & trodden lightly along the path
  const density = (x, z) => {
    const r = Math.hypot(x, z);
    if (r >= 73) return 0;
    if (Math.hypot(x - BF.x, z - BF.z) < 2.1) return 0;
    if (Math.hypot(x - CP.x, z - CP.z) < CP.r + 0.9) return 0;
    if (Math.hypot(x - MP.x, z - MP.z) < MP.r + 1.0) return 0;

    let d = r > 63 ? 1 - (r - 63) / 10 : 1;
    const dp = distToPolyline(x, z, L.path);
    if (dp < 2.0) d *= 0.14 + 0.35 * (dp / 2.0);
    else if (dp < 3.2) d *= 0.49 + 0.51 * ((dp - 2.0) / 1.2);

    return d * (0.62 + 0.38 * fbm2(x * 0.08 + 2.1, z * 0.08 - 1.4));
  };

  return {
    worldId: 'i++',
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
    sky: STORM_SKY,
    scarInk: [0.025, 0.032, 0.042],
    ambience: createJourneyAmbience(),
  };
}
