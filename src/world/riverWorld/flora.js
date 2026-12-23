import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COMMON_GLSL } from '../../render/shaderLib.js';
import { FLAG } from '../../render/materials.js';
import { mulberry32, range, fbm2 } from '../../core/rng.js';
import { TAU } from '../../core/math.js';
import { prep, lumpy, paint, mul, BARK } from '../forest.js';
import { distToAnyPath, distToPolyline } from './layout.js';
import {
  POIS, SWITCHBACK_TRAIL, WATER_SURFACE_Y,
  terrainY, terrainNormal, rawWaterDepth, biomeAt, inHiddenGrotto,
} from './terrain.js';

// Dense 6-species InstancedMesh forest + lush multi-layer jungle undergrowth for `i++`
// (Duskmere Vale):
//   6 tree species:
//     1. Giant Banyan / Elder Oaks (buttress roots & hanging vines)
//     2. Tall Slender Dark Cypresses
//     3. Weeping River Willows (draping emerald curtains)
//     4. Highland Dark Pines / Cedars
//     5. Twisted Moss-Clad Hollows / Deadwood Snags
//     6. Young Saplings / Bamboo Thickets
//   Undergrowth & aquatic flora:
//     - Giant tropical ferns & broadleaf monstera clusters
//     - Bioluminescent cyan/amber forest mushrooms
//     - Drifting lily pads with lotus blossoms
//     - Shoreline cattails / tall reeds
//     - Wildflower clusters

const SWAY_VERT = /* glsl */ `
  ${COMMON_GLSL}
  attribute vec3 aCol;
  attribute float aSway;
  attribute float aAO;
  attribute float aFlag;
  uniform float uGlow;
  uniform vec4 uPushers[MAX_PUSH];
  varying vec3 vW;
  varying vec3 vN;
  varying vec3 vCol;
  varying float vAO;
  varying float vFlag;
  void main() {
    vec4 wp = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      wp = instanceMatrix * wp;
    #endif
    wp = modelMatrix * wp;
    // Gentle organic wind sway proportional to vertex height/weight
    float ph = wp.x * 0.19 + wp.z * 0.15;
    float w = sin(uTime * 1.15 + ph) + 0.35 * sin(uTime * 2.1 - ph * 1.4);
    wp.x += w * 0.16 * aSway;
    wp.z += cos(uTime * 0.92 + ph * 0.8) * 0.08 * aSway;

    // Slight bend away from hero / horse (uPushers[0]) for undergrowth
    if (aSway > 0.15 && wp.y < uPushers[0].y + 2.8) {
      vec2 d = wp.xz - uPushers[0].xz;
      float dist = length(d);
      if (uPushers[0].w > 0.0 && dist < uPushers[0].w + 1.2) {
        float k = 1.0 - dist / (uPushers[0].w + 1.2);
        wp.xz += (d / max(dist, 0.05)) * k * 0.55 * aSway;
      }
    }

    vec3 n = normal;
    #ifdef USE_INSTANCING
      n = mat3(instanceMatrix) * n;
    #endif
    vN = normalize(mat3(modelMatrix) * n);
    vW = wp.xyz;
    vCol = aCol;
    vAO = aAO;
    vFlag = aFlag;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SWAY_FRAG = /* glsl */ `
  ${COMMON_GLSL}
  uniform float uGlow;
  varying vec3 vW;
  varying vec3 vN;
  varying vec3 vCol;
  varying float vAO;
  varying float vFlag;
  void main() {
    vec3 N = normalize(vN);
    float sh = shadowAt(vW + N * 0.12);
    float ndl = max(dot(N, normalize(uMoonDir)) * 0.6 + 0.4, 0.0);
    vec3 L = ambientAt(N) * 1.25 + uMoonColor * ndl * sh * 1.08 + pointLights(vW, N, 0.9);
    vec3 col = vCol * L * vAO;
    if (uGlow > 0.01) {
      float pulse = 0.72 + 0.28 * sin(uTime * 2.2 + vW.x * 0.8 + vW.z * 0.6);
      col += vCol * uGlow * pulse;
    }
    col = applyFog(col, vW);
    gl_FragColor = vec4(col, 0.0);
  }
`;

function makeFloraMaterial(U, glow = 0.0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uMoonDir: U.uMoonDir, uMoonColor: U.uMoonColor, uAmbient: U.uAmbient,
      uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar, uFocus: U.uFocus,
      uCamPos: U.uCamPos, uPLPos: U.uPLPos, uPLCol: U.uPLCol, uPLRad: U.uPLRad,
      uShadowMap: U.uShadowMap, uShadowMatrix: U.uShadowMatrix, uShadowTexel: U.uShadowTexel,
      uPushers: U.uPushers, uScorch: U.uScorch, uScorchBounds: U.uScorchBounds,
      uGlow: { value: glow },
    },
    vertexShader: SWAY_VERT,
    fragmentShader: SWAY_FRAG,
    blending: THREE.NoBlending,
    side: THREE.DoubleSide,
  });
}

function buildBanyanProto(rng) {
  const parts = [];
  // Massive fluted trunk
  const trunk = prep(new THREE.CylinderGeometry(0.42, 0.92, 6.2, 7, 3));
  trunk.translate(0, 3.1, 0);
  lumpy(trunk, 0.14, 1.1, 3.1);
  paint(trunk, { col: mul(BARK, 0.58), flag: FLAG.STONE, sway: 0.03, ao: (px, py) => 0.45 + 0.55 * (py / 6.2) });
  parts.push(trunk);
  // Buttress roots flaring wide
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.25;
    const rt = prep(new THREE.BoxGeometry(0.32, 2.2, 1.65, 1, 2, 1));
    rt.rotateX(0.38);
    rt.translate(0, 0.9, 0.95);
    rt.rotateY(a);
    paint(rt, { col: mul(BARK, 0.48), flag: FLAG.STONE, sway: 0.02, ao: 0.48 });
    parts.push(rt);
  }
  // Wide sprawling layered emerald canopy
  const leafCol = [0.036, 0.165, 0.072];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    const rad = i === 0 ? 0 : 2.35;
    const r = i === 0 ? 3.2 : 2.2;
    const ico = prep(new THREE.IcosahedronGeometry(r, 1));
    ico.scale(1.2, 0.52, 1.2);
    lumpy(ico, r * 0.28, 1.0, 12 + i * 3);
    ico.translate(Math.cos(a) * rad, 6.6 + (i === 0 ? 1.0 : 0.0), Math.sin(a) * rad);
    paint(ico, {
      col: (px, py, pz) => mul(leafCol, 0.55 + 0.72 * fbm2(px * 0.65, pz * 0.65 + py * 0.3, 2)),
      flag: FLAG.LEAF,
      sway: 0.75,
      ao: (px, py) => 0.52 + 0.48 * Math.min(1, (py - 5.2) / 3.0),
    });
    parts.push(ico);
  }
  // Hanging jungle vines
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rng() * 0.4;
    const v = prep(new THREE.CylinderGeometry(0.035, 0.055, 3.6, 4, 2));
    v.translate(Math.cos(a) * 2.8, 4.4, Math.sin(a) * 2.8);
    paint(v, { col: [0.032, 0.14, 0.068], flag: FLAG.LEAF, sway: 1.15, ao: 0.6 });
    parts.push(v);
  }
  return mergeGeometries(parts);
}

function buildCypressProto() {
  const parts = [];
  const trunk = prep(new THREE.CylinderGeometry(0.11, 0.24, 2.8, 6, 1));
  trunk.translate(0, 1.4, 0);
  paint(trunk, { col: mul(BARK, 0.55), flag: FLAG.STONE, sway: 0.04, ao: 0.5 });
  parts.push(trunk);
  const col = [0.026, 0.118, 0.078];
  for (let t = 0; t < 5; t++) {
    const f = t / 4;
    const cone = prep(new THREE.ConeGeometry(0.95 * (1 - f * 0.62) + 0.12, 2.7, 7, 1, true));
    cone.translate(0, 2.6 + t * 1.45, 0);
    lumpy(cone, 0.22, 1.9, 21 + t);
    paint(cone, {
      col: (px, py, pz) => mul(col, 0.58 + 0.65 * fbm2(px * 1.5, pz * 1.5 + py, 2)),
      flag: FLAG.LEAF,
      sway: 0.25 + f * 0.72,
      ao: 0.45 + f * 0.5,
    });
    parts.push(cone);
  }
  return mergeGeometries(parts);
}

function buildWillowProto() {
  const parts = [];
  const trunk = prep(new THREE.CylinderGeometry(0.22, 0.46, 4.6, 6, 2));
  trunk.rotateZ(0.14);
  trunk.translate(0, 2.2, 0);
  paint(trunk, { col: [0.09, 0.08, 0.07], flag: FLAG.STONE, sway: 0.04, ao: 0.55 });
  parts.push(trunk);
  const dome = prep(new THREE.IcosahedronGeometry(2.8, 1));
  dome.scale(1.15, 0.62, 1.15);
  lumpy(dome, 0.45, 1.1, 44);
  dome.translate(0.3, 4.9, 0);
  paint(dome, {
    col: (px, py, pz) => mul([0.055, 0.21, 0.125], 0.65 + 0.6 * fbm2(px * 0.8, pz * 0.8, 2)),
    flag: FLAG.LEAF,
    sway: 0.62,
    ao: 0.65,
  });
  parts.push(dome);
  // Draping weeping curtains around the crown rim
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const strand = prep(new THREE.CylinderGeometry(0.06, 0.12, 3.8, 4, 2));
    strand.translate(0.3 + Math.cos(a) * 2.45, 2.8, Math.sin(a) * 2.45);
    paint(strand, {
      col: [0.048, 0.195, 0.13],
      flag: FLAG.LEAF,
      sway: 1.35,
      ao: (px, py) => 0.42 + 0.58 * (py / 4.8),
    });
    parts.push(strand);
  }
  return mergeGeometries(parts);
}

function buildHighlandPineProto() {
  const parts = [];
  const trunk = prep(new THREE.CylinderGeometry(0.14, 0.34, 3.6, 6, 1));
  trunk.translate(0, 1.8, 0);
  paint(trunk, { col: mul(BARK, 0.6), flag: FLAG.STONE, sway: 0.04, ao: 0.5 });
  parts.push(trunk);
  const col = [0.036, 0.095, 0.098];
  for (let t = 0; t < 4; t++) {
    const cone = prep(new THREE.ConeGeometry(2.05 - t * 0.38, 2.45, 7, 1, true));
    cone.translate(0, 2.9 + t * 1.48, 0);
    lumpy(cone, 0.32, 1.4, 55 + t);
    paint(cone, {
      col: (px, py, pz) => mul(col, 0.62 + 0.58 * fbm2(px * 1.1, pz * 1.1 + py, 2)),
      flag: FLAG.LEAF,
      sway: 0.28 + t * 0.22,
      ao: 0.48 + t * 0.14,
    });
    parts.push(cone);
  }
  return mergeGeometries(parts);
}

function buildSnagProto() {
  const parts = [];
  const trunk = prep(new THREE.CylinderGeometry(0.15, 0.42, 7.2, 6, 3));
  lumpy(trunk, 0.18, 1.3, 77);
  trunk.rotateZ(0.16);
  trunk.translate(0, 3.5, 0);
  paint(trunk, {
    col: (px, py) => (py < 2.2 ? [0.042, 0.092, 0.058] : [0.095, 0.098, 0.105]),
    flag: FLAG.STONE,
    sway: 0.06,
    ao: 0.58,
  });
  parts.push(trunk);
  for (let i = 0; i < 3; i++) {
    const b = prep(new THREE.CylinderGeometry(0.04, 0.12, 2.4, 5, 1));
    b.rotateZ((i % 2 === 0 ? 1 : -1) * 0.92);
    b.rotateY(i * 2.1);
    b.translate(0, 3.4 + i * 1.15, 0);
    paint(b, { col: [0.085, 0.09, 0.10], flag: FLAG.STONE, sway: 0.08, ao: 0.62 });
    parts.push(b);
  }
  return mergeGeometries(parts);
}

function buildBambooProto() {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.3;
    const rad = 0.22 + (i % 2) * 0.26;
    const h = 4.6 + (i % 3) * 1.3;
    const culm = prep(new THREE.CylinderGeometry(0.06, 0.09, h, 5, 2));
    culm.rotateZ((i % 2 === 0 ? 1 : -1) * 0.08);
    culm.translate(Math.cos(a) * rad, h * 0.5, Math.sin(a) * rad);
    paint(culm, {
      col: [0.065, 0.24, 0.11],
      flag: FLAG.LEAF,
      sway: 0.95,
      ao: (px, py) => 0.45 + 0.55 * (py / h),
    });
    parts.push(culm);
  }
  return mergeGeometries(parts);
}

function buildFernProto() {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const f = prep(new THREE.BoxGeometry(0.28, 0.04, 1.35, 1, 1, 2));
    f.translate(0, 0.2, 0.65);
    f.rotateX(-0.42);
    f.rotateY(a);
    paint(f, {
      col: [0.055, 0.265, 0.115],
      flag: FLAG.LEAF,
      sway: 0.85,
      ao: 0.65,
    });
    parts.push(f);
  }
  return mergeGeometries(parts);
}

function buildMushroomProto() {
  const parts = [];
  const cap = prep(new THREE.ConeGeometry(0.22, 0.18, 6));
  cap.translate(0, 0.34, 0);
  paint(cap, { col: [0.18, 0.92, 0.86], flag: FLAG.LEAF, sway: 0.1, ao: 1.0 });
  const stem = prep(new THREE.CylinderGeometry(0.045, 0.065, 0.32, 5));
  stem.translate(0, 0.16, 0);
  paint(stem, { col: [0.35, 0.58, 0.58], flag: FLAG.STONE, sway: 0.04, ao: 0.8 });
  parts.push(cap, stem);
  return mergeGeometries(parts);
}

function buildLilyLotusProto() {
  const parts = [];
  const pad = prep(new THREE.CylinderGeometry(0.68, 0.68, 0.04, 9));
  pad.translate(0, 0.03, 0);
  paint(pad, { col: [0.045, 0.215, 0.11], flag: FLAG.LEAF, sway: 0.25, ao: 0.85 });
  const lotus = prep(new THREE.OctahedronGeometry(0.18, 0));
  lotus.scale(1.1, 0.65, 1.1);
  lotus.translate(0.12, 0.14, -0.08);
  paint(lotus, { col: [0.92, 0.66, 0.78], flag: FLAG.LEAF, sway: 0.25, ao: 1.0 });
  parts.push(pad, lotus);
  return mergeGeometries(parts);
}

function buildCattailProto() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const ox = (i - 1) * 0.22;
    const h = 1.45 + (i % 2) * 0.35;
    const stalk = prep(new THREE.CylinderGeometry(0.025, 0.04, h, 4));
    stalk.translate(ox, h * 0.5, (i % 2) * 0.12);
    paint(stalk, { col: [0.06, 0.22, 0.10], flag: FLAG.LEAF, sway: 1.15, ao: 0.75 });
    const head = prep(new THREE.CylinderGeometry(0.055, 0.055, 0.28, 5));
    head.translate(ox, h - 0.16, (i % 2) * 0.12);
    paint(head, { col: [0.24, 0.12, 0.05], flag: FLAG.STONE, sway: 1.15, ao: 0.8 });
    parts.push(stalk, head);
  }
  return mergeGeometries(parts);
}

export function createRichFlora(U, L, colliders, { existingTreeSpots = [] } = {}) {
  const group = new THREE.Group();
  group.name = 'pilgrimageRichFlora';
  const rng = mulberry32(0x4f104a77);
  const disposables = [];
  const mat = makeFloraMaterial(U, 0.0);
  const glowMat = makeFloraMaterial(U, 0.85);
  disposables.push(mat, glowMat);

  const buckets = {
    banyan: [], cypress: [], willow: [], pine: [], snag: [], bamboo: [],
    fern: [], mushroom: [], lily: [], cattail: [],
  };

  const nrm = [0, 1, 0];
  const isClear = (x, z, pad = 6.2) => {
    if (Math.hypot(x, z) > 286) return false;
    if (inHiddenGrotto(x, z)) return false;
    if (rawWaterDepth(x, z) > -0.6) return false;
    if (distToAnyPath(x, z) < pad) return false;
    if (distToPolyline(x, z, SWITCHBACK_TRAIL) < 6.8) return false;
    if (Math.hypot(x - L.bonfire.x, z - L.bonfire.z) < 12) return false;
    if (Math.hypot(x - L.dragonRoost.x, z - L.dragonRoost.z) < L.dragonRoost.r - 1) return false;
    if (Math.hypot(x - POIS.grandWaterfall.x, z - POIS.grandWaterfall.z) < 22) return false;
    if (Math.hypot(x - POIS.mountainOverlook.x, z - POIS.mountainOverlook.z) < 12) return false;
    if (Math.hypot(x - L.floodedSanctum.x, z - L.floodedSanctum.z) < L.floodedSanctum.r + 5) return false;
    if (Math.hypot(x - L.cryptIsle.x, z - L.cryptIsle.z) < L.cryptIsle.moatR + 4) return false;
    if (Math.hypot(x - L.watchtower.x, z - L.watchtower.z) < L.watchtower.moatR + 4) return false;
    if (Math.hypot(x - L.moonwell.x, z - L.moonwell.z) < L.moonwell.r + 5) return false;
    for (const s of existingTreeSpots) if (Math.hypot(x - s.x, z - s.z) < 4.5) return false;
    return true;
  };

  // Scatter 6 instanced tree species biome-appropriately across the 680x680 wilderness
  for (let i = 0; i < 3600; i++) {
    const x = range(rng, -275, 275);
    const z = range(rng, -275, 275);
    if (!isClear(x, z, 6.2)) continue;
    terrainNormal(x, z, nrm);
    if (nrm[1] < 0.72) continue; // skip sheer cliffs
    const y = terrainY(x, z);
    if (y > 62) continue; // alpine snow/rock crest stays bare
    const b = biomeAt(x, z);
    const yaw = rng() * TAU;
    const sc = range(rng, 0.85, 1.38);

    if (b === 'jungle' || b === 'sanctuary') {
      const r = rng();
      if (r < 0.24 && buckets.banyan.length < 95) {
        buckets.banyan.push({ x, y: y - 0.15, z, yaw, s: sc * 1.05 });
        colliders?.add(x, z, 0.78 * sc, 'trunk');
      } else if (r < 0.50 && buckets.bamboo.length < 150) {
        buckets.bamboo.push({ x, y: y - 0.08, z, yaw, s: sc });
      } else if (r < 0.72 && buckets.cypress.length < 160) {
        buckets.cypress.push({ x, y: y - 0.1, z, yaw, s: sc * 1.1 });
        colliders?.add(x, z, 0.36 * sc, 'trunk');
      }
    } else if (b === 'mirrorLake' && buckets.willow.length < 85 && rawWaterDepth(x, z) > -18) {
      buckets.willow.push({ x, y: y - 0.12, z, yaw, s: sc * 1.05 });
      colliders?.add(x, z, 0.45 * sc, 'trunk');
    } else if (b === 'mountain' || b === 'waterfall') {
      if (rng() < 0.68 && buckets.pine.length < 190) {
        buckets.pine.push({ x, y: y - 0.12, z, yaw, s: sc * 1.08 });
        colliders?.add(x, z, 0.38 * sc, 'trunk');
      } else if (buckets.cypress.length < 160) {
        buckets.cypress.push({ x, y: y - 0.1, z, yaw, s: sc * 1.15 });
      }
    } else if (b === 'dragonPeak' && buckets.snag.length < 75) {
      buckets.snag.push({ x, y: y - 0.15, z, yaw, s: sc * 1.1 });
      colliders?.add(x, z, 0.42 * sc, 'trunk');
    }
  }

  // Dedicated weeping willows right along Mirror Lake shoreline & river mouth
  for (let i = 0; i < 24 && buckets.willow.length < 95; i++) {
    const a = (i / 24) * TAU + range(rng, -0.1, 0.1);
    const rr = POIS.mirrorLake.r + range(rng, 4.5, 11.5);
    const x = POIS.mirrorLake.x + Math.cos(a) * rr;
    const z = POIS.mirrorLake.z + Math.sin(a) * rr;
    if (isClear(x, z, 5.2)) {
      buckets.willow.push({ x, y: terrainY(x, z) - 0.1, z, yaw: rng() * TAU, s: range(rng, 0.9, 1.3) });
      colliders?.add(x, z, 0.44, 'trunk');
    }
  }

  // Giant tropical ferns / monstera undergrowth in Emerald Jungle, Sanctuary, Waterfall Basin
  for (let i = 0; i < 2600 && buckets.fern.length < 520; i++) {
    const x = range(rng, -240, 210);
    const z = range(rng, -210, 190);
    if (rawWaterDepth(x, z) > -0.3 || inHiddenGrotto(x, z)) continue;
    if (distToAnyPath(x, z) < 3.6 || distToPolyline(x, z, SWITCHBACK_TRAIL) < 4.5) continue;
    const y = terrainY(x, z);
    if (y > 26) continue;
    const b = biomeAt(x, z);
    if (b === 'jungle' || b === 'waterfall' || b === 'mirrorLake' || (b === 'sanctuary' && rng() < 0.5)) {
      buckets.fern.push({ x, y: y - 0.04, z, yaw: rng() * TAU, s: range(rng, 0.72, 1.45) });
    }
  }

  // Bioluminescent mushrooms clustered near Hidden Grotto, jungle logs, and Waterfall Basin
  for (let i = 0; i < 160; i++) {
    const inG = i < 42;
    const x = inG ? POIS.hiddenGrotto.x + range(rng, -8.5, 8.5) : POIS.emeraldJungle.x + range(rng, -95, 95);
    const z = inG ? POIS.hiddenGrotto.z + range(rng, -8.5, 8.5) : POIS.emeraldJungle.z + range(rng, -95, 95);
    if (!inG && (rawWaterDepth(x, z) > -0.2 || distToAnyPath(x, z) < 3.2)) continue;
    buckets.mushroom.push({ x, y: terrainY(x, z), z, yaw: rng() * TAU, s: range(rng, 0.75, 1.65) });
  }

  // Drifting lily pads + lotus blossoms on calm Mirror Lake shallows & plunge pool edge
  for (let i = 0; i < 95; i++) {
    const ml = POIS.mirrorLake;
    const a = rng() * TAU;
    const rr = range(rng, 10, ml.r - 1.5);
    const x = ml.x + Math.cos(a) * rr;
    const z = ml.z + Math.sin(a) * rr;
    if (rawWaterDepth(x, z) > 0.15) {
      buckets.lily.push({ x, y: WATER_SURFACE_Y + 0.02, z, yaw: rng() * TAU, s: range(rng, 0.75, 1.45) });
    }
  }

  // Shoreline cattails hugging Mirror Lake & river edges
  for (let i = 0; i < 1100 && buckets.cattail.length < 220; i++) {
    const x = range(rng, -130, 185);
    const z = range(rng, -185, -75);
    const d = rawWaterDepth(x, z);
    if (d > -0.9 && d < 0.35 && distToAnyPath(x, z) > 3.8) {
      buckets.cattail.push({ x, y: Math.max(WATER_SURFACE_Y - 0.18, terrainY(x, z) - 0.05), z, yaw: rng() * TAU, s: range(rng, 0.8, 1.35) });
    }
  }

  const dummy = new THREE.Object3D();
  const buildInstanced = (name, protoGeo, items, m) => {
    if (!items.length) return null;
    disposables.push(protoGeo);
    const im = new THREE.InstancedMesh(protoGeo, m, items.length);
    im.name = name;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.setScalar(it.s);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
    return im;
  };

  buildInstanced('speciesBanyanOaks', buildBanyanProto(rng), buckets.banyan, mat);
  buildInstanced('speciesCypresses', buildCypressProto(), buckets.cypress, mat);
  buildInstanced('speciesWeepingWillows', buildWillowProto(), buckets.willow, mat);
  buildInstanced('speciesHighlandPines', buildHighlandPineProto(), buckets.pine, mat);
  buildInstanced('speciesMossySnags', buildSnagProto(), buckets.snag, mat);
  buildInstanced('speciesBambooThickets', buildBambooProto(), buckets.bamboo, mat);
  buildInstanced('floraGiantFerns', buildFernProto(), buckets.fern, mat);
  buildInstanced('floraBioMushrooms', buildMushroomProto(), buckets.mushroom, glowMat);
  buildInstanced('floraLilyLotus', buildLilyLotusProto(), buckets.lily, mat);
  buildInstanced('floraCattails', buildCattailProto(), buckets.cattail, mat);

  return {
    group,
    counts: Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, v.length])),
    dispose() {
      for (const d of disposables) d?.dispose?.();
      disposables.length = 0;
    },
  };
}
