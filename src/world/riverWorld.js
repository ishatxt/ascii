import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createAsciiObjectMaterial, createCarvedGlyphMaterial } from '../render/materials.js';
import { markCaster } from '../render/pipeline.js';
import { mulberry32, range, fbm2 } from '../core/rng.js';
import { CONFIG } from '../core/config.js';
import { TAU } from '../core/math.js';
import {
  slabGeometry, carve, STONE, STONE_LOOK, SLAB_LOOK,
  buildBonfire, buildStandingStone, buildBoulder, buildDeadTree,
} from './forest.js';
import {
  RIVER_LAYOUT, PATH_INDEX, SKY_STORM, yawAcrossPath, distToAnyPath, samplePolyline, inWater, smooth01,
} from './riverWorld/layout.js';
import {
  DARK_PINE, buildDarkPine, buildTwilightPine, buildAutumnOak, buildSilverBirch,
  buildLanternPost, buildFallenLog, buildCypressTree, buildHauntedTrunk,
} from './riverWorld/foliage.js';
import {
  buildRuinedArch, buildObelisk, buildSunkenAltar, buildGravestone,
  buildSteppingStones, buildSanctuaryPavilion, buildCryptFacade, buildWatchtower,
  buildFloodedStairs, buildFlutedPillar, buildRuinWall,
} from './riverWorld/architecture.js';
import { createWater } from './riverWorld/water.js';
import { createPilgrimageAmbience } from './riverWorld/ambience.js';
import {
  POIS, SWITCHBACK_TRAIL, terrainY, resolveDeepWater, rawWaterDepth, biomeLabel,
} from './riverWorld/terrain.js';
import { createTerrainMesh, buildNaturalStoneArch, buildSwitchbackMasonry } from './riverWorld/terrainMesh.js';
import { createWaterfallsAndGrotto } from './riverWorld/waterfall.js';
import { createRichFlora } from './riverWorld/flora.js';
import { createWildlife } from './creatures.js';

// `i++` — THE LONG PILGRIMAGE (layout in riverWorld/layout.js, ~500 m playable diameter)
//
// The world is split into modules under ./riverWorld/:
//   layout.js       master coordinates: trails, landmarks, lanterns, sky ramp, path math
//   foliage.js      procedural ASCII trees, lantern posts and fallen logs (one merged mesh)
//   architecture.js carved-glyph stone structures with exact collider registration
//   water.js        four custom ASCII glyph-field water shaders + sky/stone/koi reflections
//   ambience.js     continuous day-night clock, sky, biome weather, streamed point lights
//   life.js         pooled god-rays, wildlife, birds, footprints, grass trail and ward ring
// This file assembles the 4 acts, merges the static geometry into three batching meshes
// (trees + timber, carved stone, carved trail slabs) and returns the set contract.

export { RIVER_LAYOUT, RIVER_WORLD } from './riverWorld/layout.js';

export function createRiverWorld(U, colliders) {
  const L = RIVER_LAYOUT;
  const BF = L.bonfire, CP = L.cursedPool, WM = L.weepingMonolith, RA = L.ruinedAltar;
  const BG = L.graveyardBog, DB = L.dawnBrook, MP = L.morningPond, PV = L.pavilion;
  const SA = L.sanctuaryArch, CLO = L.cloister;

  const rng = mulberry32(CONFIG.seed + 9001);
  const group = new THREE.Group();
  group.name = 'pilgrimageWorld';

  // Three merged static meshes (tree + timber / carved stone / trail slabs), one draw call each.
  const treeGeos = [];
  const stoneGeos = [];
  const slabGeos = [];
  const treeSpots = [];
  const slabs = [];

  const allLanterns = [...L.lanterns, ...L.bogLanterns];
  const lanternAt = (x, z, pad = 1.8) => allLanterns.some(([lx, lz]) => Math.hypot(x - lx, z - lz) < pad);

  // =====================================================================================
  // ACT I — THE HOWLING HOLLOW & SUNKEN ARCANE BASIN (south-west)
  // =====================================================================================

  // 1. Storm bonfire: the spawn and rest point (the horse stands beside it).
  treeGeos.push(...buildBonfire(rng, BF.x, BF.z));
  colliders.add(BF.x, BF.z, 0.8, 'bonfire');

  // 2. Winding carved flagstone trails: main pilgrimage (757 m), west spur (96 m), east ridge (362 m).
  const layTrail = (pts, spacing, skipChance = 0.06) => {
    const samples = samplePolyline(pts, spacing);
    for (let i = 1; i < samples.length; i++) {
      if (rng() < skipChance) continue;
      const [tx, tz] = samples[i];
      if (Math.hypot(tx - BF.x, tz - BF.z) < 3.0) continue;
      if (Math.hypot(tx - RA.x, tz - RA.z) < 4.4) continue;
      if (inWater(tx, tz, 2.0)) continue; // pools, bog and brook stay clear; the brook gets stepping stones
      const ox = tx + range(rng, -0.45, 0.45);
      const oz = tz + range(rng, -0.45, 0.45);
      if (inWater(ox, oz, 2.0)) continue;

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
      const isWarm = Math.hypot(ox - MP.x, oz - MP.z) < 118;
      carve(slab, {
        col: (px, py, pz) => {
          const base = isWarm ? [0.23, 0.205, 0.165] : STONE;
          return [base[0] * (0.65 + 0.4 * fbm2(px * 1.8, pz * 1.8, 2)), base[1] * (0.65 + 0.4 * fbm2(px * 1.8, pz * 1.8, 2)), base[2] * (0.65 + 0.4 * fbm2(px * 1.8, pz * 1.8, 2))];
        },
        moss: isWarm ? 0.18 : 0.48,
        ao: 0.85,
        edge: (px, py, pz, nx, ny) => (ny > 0.5 && ny < 0.95 ? 1 : 0),
      });
      slabGeos.push(slab);
      slabs.push({ x: ox, z: oz, r, outline: poly.map(([px, pz]) => [ox + px, oz + pz]) });
    }
  };
  layTrail(L.mainPath, 2.7, 0.05);
  layTrail(L.westSpur, 3.0, 0.14);
  layTrail(L.eastSpur, 3.05, 0.14);
  layTrail(L.cypressTrail, 2.9, 0.08);
  layTrail(L.moonwellTrail, 2.8, 0.06);
  layTrail(L.cryptTrail, 2.8, 0.08);
  layTrail(L.towerTrail, 2.6, 0.05);
  layTrail(L.northTrail, 2.9, 0.06);

  // 3. Guiding lantern posts along every trail (+ the teal bog lanterns) — 3 m off the trail edge.
  for (const [lx, lz, tone] of allLanterns) {
    treeGeos.push(...buildLanternPost(rng, lx, lz, range(rng, 0, TAU), tone));
    colliders.add(lx, lz, 0.28, 'lantern');
  }

  // 4. Sunken Arcane Mirror Pool: ring of tall standing stones around the indigo waters.
  const poolStones = [];
  for (let i = 0; i < CP.stones; i++) {
    const a = (i / CP.stones) * TAU + 0.22;
    const sx = CP.x + Math.cos(a) * (CP.r + 4.4);
    const sz = CP.z + Math.sin(a) * (CP.r + 4.4);
    if (distToAnyPath(sx, sz) < 4.8 || lanternAt(sx, sz)) continue;
    const h = range(rng, 3.8, 5.6);
    stoneGeos.push(buildStandingStone(rng, sx, sz, { h, w: 1.05, d: 0.85, yaw: -a, broken: i % 2 === 0 }));
    poolStones.push({ x: sx, z: sz, h });
    colliders.add(sx, sz, 0.62, 'stone');
  }

  // =====================================================================================
  // ACT II — RUINED CLOISTER, WEEPING MONOLITH, LANTERN GRAVEYARD & CURSED BOG
  // =====================================================================================

  // 5. West Secret Spur — the Weeping Monolith: a 10.8 m cracked obsidian obelisk ringed by
  //    fallen megaliths.
  stoneGeos.push(...buildObelisk(rng, WM.x, WM.z, { h: WM.h, w: 1.95, yaw: 0.35, dark: true, colliderR: 1.25 }, colliders));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.18;
    const rx = WM.x + Math.cos(a) * WM.ring;
    const rz = WM.z + Math.sin(a) * WM.ring;
    if (distToAnyPath(rx, rz) < 4.8 || lanternAt(rx, rz)) continue;
    const fallen = i === 2 || i === 6;
    const broken = i % 2 === 1;
    stoneGeos.push(buildStandingStone(rng, rx, rz, { h: range(rng, 2.6, 4.0), w: 0.9, d: 0.72, yaw: -a, fallen, broken }));
    if (!fallen) colliders.add(rx, rz, 0.56, 'stone');
  }

  // 6. Ruined Cloister (Act II, mid-south): stepped sunken altar, mossy court flagstones and a ring
  //    of broken stone arches (each arch keeps > 4.9 m clear between its post colliders).
  stoneGeos.push(...buildSunkenAltar(rng, RA.x, RA.z, colliders));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.35;
    const ax = CLO.x + Math.cos(a) * CLO.r;
    const az = CLO.z + Math.sin(a) * CLO.r;
    // standing tangentially around the court: the arch's posts lie on the radial line
    const yaw = Math.atan2(Math.sin(a), -Math.cos(a));
    const half = 3.1; // span 6.2
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const postA = [ax - half * c, az + half * s];
    const postB = [ax + half * c, az - half * s];
    if ([postA, postB].some(([qx, qz]) => distToAnyPath(qx, qz) < 3.4 || lanternAt(qx, qz, 2.0))) continue;
    stoneGeos.push(...buildRuinedArch(rng, ax, az, {
      yaw, span: 6.2, h: range(rng, 4.2, 4.8), broken: i !== 1, postW: 0.9, postD: 0.8,
    }, colliders));
  }
  // mossy cloister court flagstones in two rings around the altar
  for (let i = 0; i < 20; i++) {
    const ringR = i < 10 ? 5.4 : 8.8;
    const a = ((i % 10) / 10) * TAU + (i < 10 ? 0.15 : 0.47);
    const sx = RA.x + Math.cos(a) * ringR, sz = RA.z + Math.sin(a) * ringR;
    const sides = 5 + Math.floor(rng() * 3);
    const r = range(rng, 0.9, 1.25);
    const poly = [];
    for (let k = 0; k < sides; k++) {
      const b = (k / sides) * TAU + range(rng, -0.2, 0.2);
      const rk = r * range(rng, 0.78, 1.08);
      poly.push([Math.cos(b) * rk, Math.sin(b) * rk]);
    }
    const slab = slabGeometry(poly, { top: 0.042, inset: 0.07, drop: 0.04 });
    slab.translate(sx, 0, sz);
    carve(slab, {
      col: (px, py, pz) => {
        const n = 0.66 + 0.42 * fbm2(px * 1.7, pz * 1.7, 2);
        return [STONE[0] * n, STONE[1] * n, STONE[2] * n];
      },
      moss: 0.62,
      ao: 0.85,
      edge: (px, py, pz, nx, ny) => (ny > 0.5 && ny < 0.95 ? 1 : 0),
    });
    slabGeos.push(slab);
    slabs.push({ x: sx, z: sz, r, outline: poly.map(([px, pz]) => [sx + px, sz + pz]) });
  }

  // 7. East Secret Spur — Lantern Graveyard & Cursed Bog: tilted gravestones around the bog, plus
  //    a broken entrance arch on its north-west side.
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * TAU + range(rng, -0.13, 0.13);
    const rr = BG.r + range(rng, 4.6, 21.0);
    const gx = BG.x + Math.cos(a) * rr;
    const gz = BG.z + Math.sin(a) * rr;
    if (distToAnyPath(gx, gz) < 4.9 || lanternAt(gx, gz) || inWater(gx, gz, 3)) continue;
    stoneGeos.push(buildGravestone(rng, gx, gz, -a + range(rng, -0.3, 0.3), colliders));
  }
  stoneGeos.push(...buildRuinedArch(rng, BG.x - 11.5, BG.z - 9.5, { yaw: 0.8, span: 6.0, h: 4.4, broken: true }, colliders));

  // =====================================================================================
  // ACT III — THE TWIN SHADOW GATES & LIVING GORGE (central transition)
  // =====================================================================================

  // 8. Monumental twin gateway arches framing the gorge pass (7.1 m clear between the post colliders).
  const gateDefs = [
    [PATH_INDEX.shadowGate1, L.shadowGate],
    [PATH_INDEX.shadowGate2, L.shadowGate2],
  ];
  for (const [idx, g] of gateDefs) {
    const yaw = yawAcrossPath(L.mainPath, idx);
    stoneGeos.push(...buildRuinedArch(rng, g.x, g.z, {
      yaw, span: g.yawSpan, h: g.h, postW: 1.25, postD: 1.05, colliderR: 0.85,
    }, colliders));
    // flanking sentinel stones outside the walkway (6.4 m to either side of the trail centre)
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const side of [-1, 1]) {
      const sx = g.x + side * 6.4 * c, sz = g.z - side * 6.4 * s;
      if (distToAnyPath(sx, sz) < 4.6 || lanternAt(sx, sz)) continue;
      stoneGeos.push(buildStandingStone(rng, sx, sz, { h: range(rng, 4.4, 5.2), w: 1.1, d: 0.9, yaw: -yaw, broken: side < 0 }));
      colliders.add(sx, sz, 0.62, 'stone');
    }
  }

  // 9. Dawn Brook crossing: stepping stones laid across the brook along the trail.
  {
    const a = L.mainPath[PATH_INDEX.dawnBrook - 1], b = L.mainPath[PATH_INDEX.dawnBrook + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    const half = DB.r + 2.0;
    stoneGeos.push(...buildSteppingStones(
      rng,
      DB.x - (dx / l) * half, DB.z - (dz / l) * half,
      DB.x + (dx / l) * half, DB.z + (dz / l) * half,
      { n: 10, radius: 0.68 },
    ));
  }

  // =====================================================================================
  // ACT IV — WHISPERING AMBER WOODS & SUNLIT AUTUMN SANCTUARY (north-east)
  // =====================================================================================

  // 10. Warm stone sanctuary archway (6.0 m clear), open shrine pavilion and warm obelisk.
  stoneGeos.push(...buildRuinedArch(rng, SA.x, SA.z, {
    yaw: yawAcrossPath(L.mainPath, PATH_INDEX.sanctuaryArch),
    span: 7.4, h: 6.0, warm: true, postW: 1.05, postD: 0.92, colliderR: 0.68,
  }, colliders));
  stoneGeos.push(...buildSanctuaryPavilion(rng, PV.x, PV.z, { ring: PV.ring, pillars: 6 }, colliders));
  stoneGeos.push(...buildObelisk(rng, L.sanctuaryObelisk.x, L.sanctuaryObelisk.z, {
    h: 6.8, w: 1.25, yaw: 0.6, dark: false, colliderR: 0.85,
  }, colliders));

  // Smooth shore boulders framing the Great Morning Pond, with clear viewing gaps at the SW trail
  // arrival, the east ridge arrival and the pavilion side.
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU + range(rng, -0.12, 0.12);
    const rr = MP.r + range(rng, 0.9, 2.8);
    const bx = MP.x + Math.cos(a) * rr, bz = MP.z + Math.sin(a) * rr;
    if (Math.hypot(bx - SA.x, bz - SA.z) < 8.0) continue;
    if (Math.hypot(bx - L.pondShore.x, bz - L.pondShore.z) < 8.5) continue;
    if (Math.hypot(bx - 146, bz + 122) < 7.0) continue; // east ridge arrival clearing
    if (Math.hypot(bx - PV.x, bz - PV.z) < PV.ring + 2.5) continue;
    if (distToAnyPath(bx, bz) < 4.6) continue;
    const br = range(rng, 0.7, 1.5);
    stoneGeos.push(buildBoulder(rng, bx, bz, br));
    colliders.add(bx, bz, br * 0.82, 'boulder');
  }
  // cool boulders along the Dawn Brook bank (off the trail)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.3;
    const rr = DB.r + range(rng, 1.1, 2.4);
    const bx = DB.x + Math.cos(a) * rr, bz = DB.z + Math.sin(a) * rr;
    if (distToAnyPath(bx, bz) < 4.8 || lanternAt(bx, bz)) continue;
    const br = range(rng, 0.55, 1.1);
    stoneGeos.push(buildBoulder(rng, bx, bz, br));
    colliders.add(bx, bz, br * 0.8, 'boulder');
  }

  // =====================================================================================
  // DUSKMERE VALE — 6 HANDCRAFTED OPEN-WORLD ZONES (680 x 680 m)
  // =====================================================================================
  const CR = L.cypressRidge, MW = L.moonwell, CI = L.cryptIsle, WT = L.watchtower;
  const FS = L.floodedSanctum, DR = L.dragonRoost;
  const WT_BRAZIER = { x: WT.x + WT.towerR + 2.6, z: WT.z };

  // Zone 2 — Mirror Moonwell shore boulders (framing the reflective full-moon pond)
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + range(rng, -0.1, 0.1);
    const bx = MW.x + Math.cos(a) * (MW.r + range(rng, 1.4, 3.8));
    const bz = MW.z + Math.sin(a) * (MW.r + range(rng, 1.4, 3.8));
    if (distToAnyPath(bx, bz) < 4.4) continue;
    const br = range(rng, 0.9, 1.85);
    stoneGeos.push(buildBoulder(rng, bx, bz, br));
    colliders.add(bx, bz, br * 0.82, 'boulder');
  }

  // Zone 3 — Overgrown Crypt Isle facade, domed mound & cracked stone stairs
  stoneGeos.push(...buildCryptFacade(rng, CI.x, CI.z, { yaw: 0.42, r: CI.isleR }, colliders));

  // Zone 4 — Mossy Crenellated Watchtower & Hearth Brazier (East)
  stoneGeos.push(...buildWatchtower(rng, WT.x, WT.z, { towerR: WT.towerR, h: WT.h }, colliders));

  // Zone 5 — Flooded Subterranean Stairs & Colossal Fluted Classical Pillars (North)
  stoneGeos.push(...buildFloodedStairs(rng, FS.x, FS.z, { span: FS.r * 2 - 2, width: 6.2 }));
  const pillarOffsets = [
    [-11, -11], [11, -11], [-11, 11], [11, 11],
    [-18, -4], [18, -4], [-4, -18], [4, -18],
  ];
  for (const [px, pz] of pillarOffsets) {
    stoneGeos.push(...buildFlutedPillar(rng, FS.x + px, FS.z + pz, { r: 1.6, h: 15.5 }, colliders));
  }

  // Zone 6 — Crumbling ancient masonry walls framing Dragon's Roost & Haunted Timberline (NE)
  const roostWalls = [
    [-34, -10, 0.4], [-28, -26, -0.5], [22, -32, 0.25], [34, -8, 1.4], [-18, 30, 0.1],
  ];
  for (const [wx, wz, wyaw] of roostWalls) {
    stoneGeos.push(...buildRuinWall(rng, DR.x + wx, DR.z + wz, { len: 8.6, h: 4.8, yaw: wyaw }, colliders));
  }

  // 11. Multi-biome forest: dense autumn crowns around the pond, slender cypress groves on Zone 1,
  //     haunted vertical trunks around Zone 6, then a world-wide fill.
  const placed = [];
  const canPlaceTree = (x, z, minClear = 5.6) => {
    if (Math.hypot(x, z) > L.worldRadius) return false;
    if (Math.hypot(x - BF.x, z - BF.z) < 11) return false;
    if (inWater(x, z, 5.8)) return false;
    if (Math.hypot(x - CP.x, z - CP.z) < CP.r + 6.5) return false;
    if (Math.hypot(x - WM.x, z - WM.z) < WM.ring + 4.0) return false;
    if (Math.hypot(x - RA.x, z - RA.z) < CLO.r + 4.5) return false;
    if (Math.hypot(x - BG.x, z - BG.z) < BG.r + 6.0) return false;
    if (Math.hypot(x - L.shadowGate.x, z - L.shadowGate.z) < 10) return false;
    if (Math.hypot(x - L.shadowGate2.x, z - L.shadowGate2.z) < 10) return false;
    if (Math.hypot(x - MP.x, z - MP.z) < MP.r + 8.5) return false;
    if (Math.hypot(x - PV.x, z - PV.z) < PV.ring + 5.5) return false;
    if (Math.hypot(x - SA.x, z - SA.z) < 9) return false;
    if (Math.hypot(x - L.sanctuaryObelisk.x, z - L.sanctuaryObelisk.z) < 5) return false;
    // Keep Duskmere Vale showcase clearings open (horse-friendly trails + arena clarity)
    if (Math.hypot(x - MW.x, z - MW.z) < MW.r + 6.5) return false;
    if (Math.hypot(x - CI.x, z - CI.z) < CI.moatR + 5.0) return false;
    if (Math.hypot(x - WT.x, z - WT.z) < WT.moatR + 5.5) return false;
    if (Math.hypot(x - FS.x, z - FS.z) < FS.r + 6.5) return false;
    if (Math.hypot(x - DR.x, z - DR.z) < DR.r - 4.0) return false;
    if (distToAnyPath(x, z) < 6.4) return false;
    if (lanternAt(x, z)) return false;
    for (const p of placed) if (Math.hypot(x - p.x, z - p.z) < minClear) return false;
    return true;
  };

  // Dedicated Zone 1 tall slender cypress grove lining Cypress Ridge
  for (let i = 0; i < 120 && placed.length < 52; i++) {
    const a = rng() * TAU;
    const rr = range(rng, 7.0, CR.r);
    const x = CR.x + Math.cos(a) * rr, z = CR.z + Math.sin(a) * rr;
    if (!canPlaceTree(x, z, 5.2)) continue;
    const s = range(rng, 1.05, 1.55);
    treeGeos.push(...buildCypressTree(rng, x, z, s));
    colliders.add(x, z, 0.36 * s, 'trunk');
    treeSpots.push({ x, z, r: 1.9 * s });
    placed.push({ x, z });
  }

  // Dedicated Zone 6 haunted vertical tree trunks framing the Dragon's Roost margin
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * TAU + range(rng, -0.08, 0.08);
    const rr = DR.r + range(rng, 1.5, 18.0);
    const x = DR.x + Math.cos(a) * rr, z = DR.z + Math.sin(a) * rr;
    if (distToAnyPath(x, z) < 6.0 || inWater(x, z, 4.0)) continue;
    const s = range(rng, 0.92, 1.32);
    treeGeos.push(...buildHauntedTrunk(rng, x, z, s));
    colliders.add(x, z, 0.42 * s, 'trunk');
    treeSpots.push({ x, z, r: 2.0 * s });
    placed.push({ x, z });
  }

  // Dedicated autumn oak & silver birch crown framing the Sunlit Sanctuary Pond.
  for (let i = 0; i < 110 && placed.length < 130; i++) {
    const a = rng() * TAU;
    const rr = MP.r + range(rng, 9.0, 33.0);
    const x = MP.x + Math.cos(a) * rr, z = MP.z + Math.sin(a) * rr;
    if (!canPlaceTree(x, z, 5.0)) continue;
    const s = range(rng, 0.95, 1.4);
    if (i % 4 === 0) treeGeos.push(...buildSilverBirch(rng, x, z, s));
    else treeGeos.push(...buildAutumnOak(rng, x, z, s));
    colliders.add(x, z, 0.42 * s, 'trunk');
    treeSpots.push({ x, z, r: 2.6 * s });
    placed.push({ x, z });
  }

  const TREE_TARGET = 580;
  for (let attempt = 0; attempt < 15000 && placed.length < TREE_TARGET; attempt++) {
    const a = rng() * TAU;
    const rr = Math.sqrt(rng()) * L.worldRadius;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (!canPlaceTree(x, z, 6.2)) continue;
    const s = range(rng, 0.88, 1.38);
    const dPond = Math.hypot(x - MP.x, z - MP.z);
    if (dPond < 100) {
      if (rng() < 0.34) treeGeos.push(...buildSilverBirch(rng, x, z, s));
      else treeGeos.push(...buildAutumnOak(rng, x, z, s));
    } else if (x < -80 && z < 10) {
      // Western highlands favor slender dark emerald cypresses
      treeGeos.push(...buildCypressTree(rng, x, z, s * range(rng, 0.95, 1.25)));
    } else if (dPond < 160) {
      const pick = rng();
      if (pick < 0.30) treeGeos.push(...buildAutumnOak(rng, x, z, s * 0.92));
      else if (pick < 0.46) treeGeos.push(...buildSilverBirch(rng, x, z, s * 0.9));
      else treeGeos.push(...buildTwilightPine(rng, x, z, s));
    } else {
      const nearRuins = Math.hypot(x - RA.x, z - RA.z) < 42 || Math.hypot(x - BG.x, z - BG.z) < 42;
      if (rng() < (nearRuins ? 0.5 : 0.28)) treeGeos.push(...buildDeadTree(rng, x, z, s));
      else treeGeos.push(...buildDarkPine(rng, x, z, s, DARK_PINE));
    }
    colliders.add(x, z, 0.42 * s, 'trunk');
    treeSpots.push({ x, z, r: 2.6 * s });
    placed.push({ x, z });
  }

  // 12. Fallen logs and scattered wilderness boulders (all off the 4.5 m trail corridor).
  const logs = [];
  for (let attempt = 0; attempt < 500 && logs.length < 18; attempt++) {
    const a = rng() * TAU, rr = range(rng, 24, L.worldRadius - 6);
    const lx = Math.cos(a) * rr, lz = Math.sin(a) * rr;
    const dP = distToAnyPath(lx, lz);
    if (dP < 6.5 || inWater(lx, lz, 3) || lanternAt(lx, lz)) continue;
    if (placed.some((p) => Math.hypot(lx - p.x, lz - p.z) < 3.2)) continue;
    if (Math.hypot(lx - BF.x, lz - BF.z) < 10 || Math.hypot(lx - RA.x, lz - RA.z) < 9) continue;
    if (Math.hypot(lx - MP.x, lz - MP.z) < MP.r + 9) continue;
    if (Math.hypot(lx - DR.x, lz - DR.z) < DR.r) continue;
    if (logs.some((p) => Math.hypot(lx - p.x, lz - p.z) < 5)) continue;
    const len = range(rng, 2.8, 4.4);
    const yaw = rng() * TAU;
    treeGeos.push(buildFallenLog(rng, lx, lz, len, yaw));
    const dx = Math.cos(yaw), dz = -Math.sin(yaw);
    for (const o of [-len * 0.28, len * 0.28]) colliders.add(lx + dx * o, lz + dz * o, 0.34, 'log');
    logs.push({ x: lx, z: lz });
  }

  let boulderCount = 0;
  for (let attempt = 0; attempt < 110 && boulderCount < 54; attempt++) {
    const a = rng() * TAU, rr = range(rng, 22, L.worldRadius - 4);
    const bx = Math.cos(a) * rr, bz = Math.sin(a) * rr;
    if (distToAnyPath(bx, bz) < 5.6 || inWater(bx, bz, 3.2) || lanternAt(bx, bz)) continue;
    if (Math.hypot(bx - BF.x, bz - BF.z) < 10 || Math.hypot(bx - RA.x, bz - RA.z) < 9) continue;
    if (Math.hypot(bx - MP.x, bz - MP.z) < MP.r + 7) continue;
    if (Math.hypot(bx - WM.x, bz - WM.z) < WM.ring + 2) continue;
    if (Math.hypot(bx - DR.x, bz - DR.z) < DR.r) continue;
    if (placed.some((p) => Math.hypot(bx - p.x, bz - p.z) < 2.2)) continue;
    const br = range(rng, 0.7, 1.6);
    stoneGeos.push(buildBoulder(rng, bx, bz, br));
    colliders.add(bx, bz, br * 0.85, 'boulder');
    boulderCount++;
  }

  // Sculpted Natural Mossy Stone Arch spanning the river canyon + switchback steps/retaining walls
  stoneGeos.push(...buildNaturalStoneArch(rng, colliders));
  stoneGeos.push(...buildSwitchbackMasonry(rng, colliders));

  // Translate merged static tree/stone/slab vertices vertically onto the analytical terrainY(x, z)
  // heightfield so every landmark, trunk, boulder, arch, lantern, and flagstone rests flush!
  const groundGeoList = (geos) => {
    for (const g of geos) {
      const p = g.attributes?.position;
      if (!p) continue;
      // Compute geometry base centroid (xz) so rigid buildings/arches stay level on their plateau
      let sx = 0, sz = 0, minY = Infinity;
      for (let i = 0; i < p.count; i++) {
        sx += p.getX(i);
        sz += p.getZ(i);
        if (p.getY(i) < minY) minY = p.getY(i);
      }
      const cx = sx / Math.max(1, p.count);
      const cz = sz / Math.max(1, p.count);
      // Skip geometries already elevated on mountain switchbacks / natural arch / grotto
      if (minY > 1.2 || Math.hypot(cx - POIS.stoneArch.x, cz - POIS.stoneArch.z) < 16) continue;
      const gy = terrainY(cx, cz);
      if (Math.abs(gy) > 0.02) g.translate(0, gy, 0);
    }
  };
  groundGeoList(treeGeos);
  groundGeoList(stoneGeos);
  groundGeoList(slabGeos);

  // 13. Merge static meshes + sculpted 680x680 stratified terrain mesh.
  const mat = createAsciiObjectMaterial(U, { fadeNearPlayer: true, side: THREE.DoubleSide });
  const stoneMat = createCarvedGlyphMaterial(U, STONE_LOOK);
  const slabMat = createCarvedGlyphMaterial(U, SLAB_LOOK);

  const terrain = createTerrainMesh(U, { segments: 210 });
  group.add(terrain.mesh);

  const staticMeshes = [];
  if (treeGeos.length) {
    const treesMesh = new THREE.Mesh(mergeGeometries(treeGeos), mat);
    treesMesh.name = 'pilgrimageTrees';
    group.add(treesMesh);
    staticMeshes.push(treesMesh);
  }
  if (stoneGeos.length) {
    const stonesMesh = new THREE.Mesh(mergeGeometries(stoneGeos), stoneMat);
    stonesMesh.name = 'pilgrimageStones';
    group.add(stonesMesh);
    staticMeshes.push(stonesMesh);
  }
  if (slabGeos.length) {
    const slabsMesh = new THREE.Mesh(mergeGeometries(slabGeos), slabMat);
    slabsMesh.name = 'pilgrimageTrails';
    group.add(slabsMesh);
    staticMeshes.push(slabsMesh);
  }
  markCaster(group);

  // 14. Custom ASCII water bodies (4 original in w.bodies + showcase + unified next-gen river/lake).
  const water = createWater(U, L, { poolStones });
  group.add(water.group);

  // 14b. Twin-Tier Grand Waterfall, 2 jungle cascades, Secret Cave / Hidden Grotto & glowing Rune Shrine.
  const waterfalls = createWaterfallsAndGrotto(U, colliders, { stoneMaterial: stoneMat, water });
  group.add(waterfalls.group);
  if (waterfalls.light) water.shrineLight = waterfalls.light;

  // 14c. Dense 6-species GPU-instanced forest + jungle undergrowth + aquatic flora.
  const flora = createRichFlora(U, L, colliders, { existingTreeSpots: treeSpots });
  group.add(flora.group);

  // 14d. Living wildlife ecosystem (hawks, startled crows, stag herds, fish, leaping frogs, serpents, foxes).
  const wildlife = createWildlife(U, { water });
  group.add(wildlife.group);

  // Wrap ambience methods directly so getters (phase, timeOfDay) remain live
  const baseAmbience = createPilgrimageAmbience({ treeSpots, poolStones });
  const _origSetup = baseAmbience.setup.bind(baseAmbience);
  const _origSetVisible = baseAmbience.setVisible.bind(baseAmbience);
  const _origUpdate = baseAmbience.update.bind(baseAmbience);
  baseAmbience.waterfalls = waterfalls;
  baseAmbience.wildlife = wildlife;
  baseAmbience.flora = flora;
  baseAmbience.setup = (game) => {
    _origSetup(game);
    game.pipeline?.setWaterReflector?.({
      waterY: water.waterY,
      hideList: [water.group, game.world?.grass?.mesh].filter(Boolean),
      onUpdate: (tex, mat4, on) => water.onReflectUpdate(tex, mat4, on),
    });
    game.events?.on?.('player:spell', () => {
      const pp = game.player?.position;
      if (pp) water.addRipple(pp.x, pp.z, 1.85);
    });
  };
  baseAmbience.setVisible = (on) => {
    _origSetVisible(on);
    waterfalls.group.visible = on;
    flora.group.visible = on;
    wildlife.group.visible = on;
  };
  baseAmbience.update = (dt, game) => {
    _origUpdate(dt, game);
    waterfalls.update(dt, game);
    wildlife.update(dt, game);
  };
  const ambience = baseAmbience;

  // 15. Smart grass density: concentrates the instanced grass budget along every trail, clearing,
  //     and all 6 Duskmere Vale zones, while keeping water, flagstone footpaths, and stone floors bare.
  const density = (x, z) => {
    const r = Math.hypot(x, z);
    if (r >= L.arenaRadius) return 0;
    if (Math.hypot(x - BF.x, z - BF.z) < 2.5) return 0;
    if (inWater(x, z, 0.9)) return 0;
    if (Math.hypot(x - RA.x, z - RA.z) < 4.4) return 0;
    if (Math.hypot(x - PV.x, z - PV.z) < PV.ring - 0.6) return 0;
    if (Math.hypot(x - WM.x, z - WM.z) < 1.6) return 0;
    if (Math.hypot(x - WT.x, z - WT.z) < WT.towerR + 0.8) return 0;
    if (Math.hypot(x - FS.x, z - FS.z) < FS.r) return 0;

    const dPath = distToAnyPath(x, z);
    const dPond = Math.hypot(x - MP.x, z - MP.z);
    const dStart = Math.hypot(x - BF.x, z - BF.z);
    const dCloister = Math.hypot(x - RA.x, z - RA.z);
    const dBog = Math.hypot(x - BG.x, z - BG.z);
    const dPool = Math.hypot(x - CP.x, z - CP.z);
    const dMono = Math.hypot(x - WM.x, z - WM.z);
    const dCypress = Math.hypot(x - CR.x, z - CR.z);
    const dMoon = Math.hypot(x - MW.x, z - MW.z);
    const dCrypt = Math.hypot(x - CI.x, z - CI.z);
    const dRoost = Math.hypot(x - DR.x, z - DR.z);

    let k = 0.08;
    if (dPond < 46) k = Math.max(k, 1.0);
    else if (dPond < 80) k = Math.max(k, 1.0 - smooth01((dPond - 46) / 34) * 0.45);
    if (dStart < 30) k = Math.max(k, 0.9);
    if (dCloister < 28) k = Math.max(k, 0.82);
    if (dPool < 26) k = Math.max(k, 0.72);
    if (dBog < 24) k = Math.max(k, 0.66);
    if (dMono < 24) k = Math.max(k, 0.62);
    if (dCypress < 56) k = Math.max(k, 0.95);
    if (dMoon < 44) k = Math.max(k, 1.0);
    if (dCrypt < CI.isleR - 0.6) k = Math.max(k, 0.95);
    if (dRoost < DR.r + 14) k = Math.max(k, 1.0);
    if (dPath < 28) k = Math.max(k, 1.0 - smooth01((dPath - 8) / 20) * 0.72);
    if (dPath < 2.0) k *= 0.10 + 0.32 * (dPath / 2.0); // trodden footpath over the flagstones

    const edgeFade = r > L.worldRadius - 5 ? Math.max(0, 1 - (r - (L.worldRadius - 5)) / 18) : 1;
    return Math.max(0, k * edgeFade * (0.58 + 0.42 * fbm2(x * 0.06 + 2.1, z * 0.06 - 1.4)));
  };

  const bare = [
    { x: BF.x, z: BF.z, r: 2.5 },
    { x: CP.x, z: CP.z, r: CP.r + 1.2 },
    { x: BG.x, z: BG.z, r: BG.r + 1.1 },
    { x: DB.x, z: DB.z, r: DB.r + 1.1 },
    { x: MP.x, z: MP.z, r: MP.r + 1.5 },
    { x: RA.x, z: RA.z, r: 4.2 },
    { x: PV.x, z: PV.z, r: PV.ring + 0.4 },
    { x: MW.x, z: MW.z, r: MW.r + 1.2 },
    { x: WT.x, z: WT.z, r: WT.towerR + 1.2 },
    { x: FS.x, z: FS.z, r: FS.r + 1.2 },
  ];

  return {
    worldId: 'i++',
    extent: L.extent,
    hideFlatGround: true,
    heightAt: terrainY,
    waterDepthAt: (x, z) => Math.max(0, rawWaterDepth(x, z)),
    resolveBarrier: resolveDeepWater,
    biomeAt: biomeLabel,
    pois: POIS,
    switchbackTrail: SWITCHBACK_TRAIL,
    group,
    water,
    waterfalls,
    flora,
    wildlife,
    treeSpots,
    bare,
    slabs,
    zones: L.zones,
    watchtowerBrazier: WT_BRAZIER,
    nest: null,
    bonfire: { x: BF.x, z: BF.z },
    material: mat,
    stoneMaterial: stoneMat,
    slabMaterial: slabMat,
    breakables: [],
    grass: { replace: true, density, height: 1, ash: 0 },
    sky: SKY_STORM,
    scarInk: [0.025, 0.032, 0.042],
    ambience,
    dispose() {
      terrain.geometry?.dispose?.();
      terrain.material?.dispose?.();
      for (const m of staticMeshes) m.geometry?.dispose?.();
      mat.dispose?.();
      stoneMat.dispose?.();
      slabMat.dispose?.();
      water.dispose?.();
      waterfalls.dispose?.();
      flora.dispose?.();
      wildlife.dispose?.();
    },
  };
}
