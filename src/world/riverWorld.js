import * as THREE from 'three';
import { createForest, buildStandingStone, buildBoulder, STONE_LOOK } from './forest.js';
import { createCarvedGlyphMaterial } from '../render/materials.js';
import { markCaster } from '../render/pipeline.js';
import { mulberry32, range } from '../core/rng.js';
import { TAU } from '../core/math.js';
import { WATER_LAYOUT } from './water.js';

function isNearRiverPath(x, z, pad = 3.2) {
  for (const [px, pz] of WATER_LAYOUT.path) {
    if (Math.hypot(x - px, z - pz) < pad) return true;
  }
  return false;
}

function addHauntedRiverLandmarks(U, set, colliders) {
  const rng = mulberry32(0x1e41100);
  const stoneMat = createCarvedGlyphMaterial(U, STONE_LOOK);
  const geos = [];

  // Ring of eerie standing stones around the northern/western river clearing
  const pillars = [
    { x: -18.5, z: -22.5, h: 3.4, w: 0.95, d: 0.75, yaw: 0.4, broken: true },
    { x: -8.2,  z: -21.0, h: 3.8, w: 1.0,  d: 0.8,  yaw: -0.6, broken: false },
    { x: -6.5,  z: -12.5, h: 2.9, w: 0.85, d: 0.7,  yaw: 1.1, broken: true },
    { x: -16.2, z: -9.5,  h: 3.2, w: 0.9,  d: 0.75, yaw: -0.2, broken: false },
    { x: -14.5, z: 7.5,   h: 2.7, w: 0.85, d: 0.7,  yaw: 0.8, fallen: false, broken: true },
  ];

  for (const p of pillars) {
    if (isNearRiverPath(p.x, p.z, 2.4)) continue;
    geos.push(buildStandingStone(rng, p.x, p.z, p));
    const colR = Math.max(p.w, p.d) * 0.55;
    colliders.add(p.x, p.z, colR, 'river_monolith');
  }

  // Extra jagged boulders along the outer bank
  for (let i = 0; i < 6; i++) {
    const a = range(rng, Math.PI * 0.55, Math.PI * 1.45);
    const r = range(rng, 14, 24);
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;
    if (isNearRiverPath(bx, bz, 2.8)) continue;
    const br = range(rng, 0.7, 1.25);
    geos.push(buildBoulder(rng, bx, bz, br));
    colliders.add(bx, bz, br * 0.85, 'river_boulder');
  }

  if (geos.length) {
    const merged = new THREE.BufferGeometry();
    // Merge non-indexed carved geometries safely by concatenating attributes if needed
    const posList = [];
    const colList = [];
    const aoList = [];
    const mossList = [];
    const inkList = [];
    const edgeList = [];

    for (const g of geos) {
      const nonIdx = g.index ? g.toNonIndexed() : g;
      const pos = nonIdx.attributes.position;
      const count = pos.count;
      const col = nonIdx.attributes.aCol;
      const ao = nonIdx.attributes.aAO;
      const moss = nonIdx.attributes.aMoss;
      const ink = nonIdx.attributes.aInk;
      const edge = nonIdx.attributes.aEdge;

      for (let i = 0; i < count; i++) {
        posList.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        colList.push(
          col ? col.getX(i) : 0.15,
          col ? col.getY(i) : 0.165,
          col ? col.getZ(i) : 0.205,
        );
        aoList.push(ao ? ao.getX(i) : 1);
        mossList.push(moss ? moss.getX(i) : 0.2);
        inkList.push(ink ? ink.getX(i) : 1);
        edgeList.push(edge ? edge.getX(i) : 0);
      }
    }

    merged.setAttribute('position', new THREE.Float32BufferAttribute(posList, 3));
    merged.setAttribute('aCol', new THREE.Float32BufferAttribute(colList, 3));
    merged.setAttribute('aAO', new THREE.Float32BufferAttribute(aoList, 1));
    merged.setAttribute('aMoss', new THREE.Float32BufferAttribute(mossList, 1));
    merged.setAttribute('aInk', new THREE.Float32BufferAttribute(inkList, 1));
    merged.setAttribute('aEdge', new THREE.Float32BufferAttribute(edgeList, 1));
    merged.computeVertexNormals();

    const mesh = new THREE.Mesh(merged, stoneMat);
    mesh.name = 'riverHauntStones';
    markCaster(mesh);
    set.group.add(mesh);
  }
}

function createRiverStormAmbience() {
  let t = 0;
  let rainAcc = 0;
  let mistAcc = 0;
  let lightningTimer = 4.5;
  let flash = 0;
  let baseAmb = null;
  let baseMoon = null;

  const wisps = Array.from({ length: 14 }, (_, i) => {
    const pt = WATER_LAYOUT.path[Math.min(WATER_LAYOUT.path.length - 1, (i * 2) % WATER_LAYOUT.path.length)];
    return {
      x: pt[0] + Math.cos(i * 1.7) * 1.4,
      z: pt[1] + Math.sin(i * 2.1) * 1.4,
      y: 0.65 + (i % 4) * 0.28,
      phase: i * 1.15,
    };
  });

  return {
    setup(game) {
      const U = game.U;
      if (U?.uAmbient?.value) baseAmb = U.uAmbient.value.clone();
      if (U?.uMoonColor?.value) baseMoon = U.uMoonColor.value.clone();
    },

    update(dt, game) {
      t += dt;
      const fxA = game.fx?.add;
      const fxB = game.fx?.alpha;
      const focus = game.U?.uFocus?.value;
      if (!fxA || !fxB || !focus) return;

      // Occasional distant lightning flash
      lightningTimer -= dt;
      if (lightningTimer <= 0) {
        flash = 1.0;
        lightningTimer = 5.5 + Math.random() * 8.5;
      }
      if (flash > 0) {
        flash = Math.max(0, flash - dt * 3.8);
      }

      const U = game.U;
      if (baseAmb && U?.uAmbient?.value) {
        U.uAmbient.value.setRGB(
          baseAmb.r + flash * 0.14,
          baseAmb.g + flash * 0.18,
          baseAmb.b + flash * 0.26,
        );
      }
      if (baseMoon && U?.uMoonColor?.value) {
        U.uMoonColor.value.setRGB(
          baseMoon.r + flash * 0.45,
          baseMoon.g + flash * 0.55,
          baseMoon.b + flash * 0.75,
        );
      }

      // Slanting rain streaks
      rainAcc += dt * 55;
      while (rainAcc >= 1) {
        rainAcc -= 1;
        const rx = focus.x + (Math.random() - 0.5) * 38;
        const rz = focus.z + (Math.random() - 0.5) * 30;
        fxA.spawn({
          x: rx,
          y: 5.5 + Math.random() * 3.5,
          z: rz,
          vx: -1.4,
          vy: -13.5 - Math.random() * 3.0,
          vz: 0.5,
          life: 0.55,
          size: 0.18,
          glyph: "|/\\'",
          color: [0.35 + flash * 0.6, 0.52 + flash * 0.7, 0.72 + flash * 0.8],
          alpha: 0.45,
          alphaEnd: 0.1,
        });
      }

      // Low creeping river mist
      mistAcc += dt * 4.0;
      while (mistAcc >= 1) {
        mistAcc -= 1;
        const idx = Math.floor(Math.random() * WATER_LAYOUT.path.length);
        const [px, pz] = WATER_LAYOUT.path[idx];
        fxB.spawn({
          x: px + (Math.random() - 0.5) * 5.5,
          y: 0.25 + Math.random() * 0.85,
          z: pz + (Math.random() - 0.5) * 4.0,
          vx: 0.25,
          vy: 0.02,
          vz: 0.35,
          life: 6.5 + Math.random() * 3.0,
          size: 2.8 + Math.random() * 2.5,
          sizeEnd: 4.6,
          glyph: '~-',
          color: [0.18, 0.26, 0.34],
          alpha: 0.09,
          alphaEnd: 0,
        });
      }

      // Pale floating wisps drifting above the river
      for (const w of wisps) {
        const wy = w.y + Math.sin(t * 1.4 + w.phase) * 0.22;
        const wx = w.x + Math.cos(t * 0.55 + w.phase) * 0.45;
        const wz = w.z + Math.sin(t * 0.45 + w.phase) * 0.45;
        const pulse = 0.65 + 0.35 * Math.sin(t * 2.6 + w.phase);
        fxA.spawn({
          x: wx,
          y: wy,
          z: wz,
          life: dt * 1.6 + 0.01,
          size: 0.22,
          glyph: '*°·',
          color: [0.35 * pulse, 1.35 * pulse, 1.55 * pulse],
          alpha: 0.9,
          alphaEnd: 0.6,
        });
      }
    },
  };
}

// The map `i++`: its own world, built on the forest's clearing and ring of trees, with the living
// river and waterfall switched on (water.js, ADR-136). The existing maps never request the water,
// so Cinderwood, the Grass Field, Ashfall and the Obsidian Throne keep their original sets.
export function createRiverWorld(U, colliders) {
  const set = createForest(U, colliders, { water: true });
  set.worldId = 'i++';
  set.ambience = createRiverStormAmbience();
  addHauntedRiverLandmarks(U, set, colliders);
  return set;
}
