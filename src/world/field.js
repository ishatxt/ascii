import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createAsciiObjectMaterial } from '../render/materials.js';
import { markCaster } from '../render/pipeline.js';
import { mulberry32 } from '../core/rng.js';
import { CONFIG } from '../core/config.js';
import { buildBonfire } from './forest.js';

// The Grass Field (phase 1A of the wizard RPG): one flat, open meadow and nothing else. No trees,
// stones, ruins or boss — a place to walk, measure movement and, later, cast. Nothing new is drawn:
// world.js lays the shared carved-glyph ground (world/ground.js) and the shared instanced grass
// (world/grass.js) under every set, and the only prop here (the bonfire, the rest and respawn point)
// is built by forest.js and drawn through the prop art path like every other object.
//
// Same output shape as createForest / createCourtyard / createThroneHall (world.js reads it). The
// grass replaces the forest meadow (grass.replace): the clearing's radial thinning is Cinderwood's
// layout, not a field's, so this set gives its own density — full out to `grassEdge`, easing to
// nothing by `grassOuter` (under the fog, so the meadow has no visible edge).

export const FIELD = Object.freeze({
  bound: 58, // the player's circle: inside the grass, inside the ground plane
  arenaRadius: 62, // the minimap disc / arena bound
  bonfire: { x: 0, z: 18 },
  spawn: { x: 0.6, z: 20.4 },
  horse: { x: 14, z: 8 }, // the magical horse waits in the open grass, east-north-east of the fire
  center: { x: 0, z: -10 }, // the empty middle; the title camera looks here (no boss)
  grassEdge: 62, // grass is full inside this radius ...
  grassOuter: 72, // ... and gone by this one
});

// A moonlit open field: the same night as Cinderwood, further fog so the meadow reads as open, and
// a deep blue sky (the renderer's background is the fog colour).
export const FIELD_LOOK = Object.freeze({
  sky: {
    moonColor: [0.44, 0.5, 0.68],
    ambient: [0.03, 0.04, 0.058],
    fogColor: [0.01, 0.016, 0.028],
    fogNear: 38,
    fogFar: 76,
  },
  scarInk: [0.03, 0.034, 0.03], // dark cracks in the dark turf
});

/** The flat meadow's grass density: full inside `grassEdge`, eased out by `grassOuter`, and a
 *  trodden ring at the bonfire. */
export function fieldDensity(x, z) {
  const F = FIELD;
  const bf = F.bonfire;
  if (Math.hypot(x - bf.x, z - bf.z) < 1.7) return 0;
  const r = Math.hypot(x, z);
  if (r <= F.grassEdge) return 1;
  if (r >= F.grassOuter) return 0;
  return 1 - (r - F.grassEdge) / (F.grassOuter - F.grassEdge);
}

export function createField(U, colliders) {
  const F = FIELD;
  const rng = mulberry32(CONFIG.seed + 1301);
  const group = new THREE.Group();
  group.name = 'field';

  // the one prop: the bonfire (the flow's rest and respawn point). Everything else is grass.
  const BF = F.bonfire;
  const props = buildBonfire(rng, BF.x, BF.z);
  colliders.add(BF.x, BF.z, 0.75, 'bonfire');

  const mat = createAsciiObjectMaterial(U, { fadeNearPlayer: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(mergeGeometries(props), mat);
  mesh.name = 'bonfire';
  group.add(mesh);
  markCaster(group);

  // an empty ambience: an open field has no canopy to drop leaves, no forest edge for mist or
  // fireflies. The bonfire's own flames and embers still run (world/atmosphere.js).
  const ambience = {
    setup() {},
    setVisible() {},
    update() {},
  };

  return {
    group,
    treeSpots: [],
    bare: [{ x: BF.x, z: BF.z, r: 1.8 }],
    slabs: [],
    nest: null,
    bonfire: { x: BF.x, z: BF.z },
    material: mat,
    stoneMaterial: null, // no stonework in the field (the set contract allows it)
    slabMaterial: mat,
    breakables: [],
    grass: { replace: true, density: fieldDensity, height: 1, ash: 0 },
    sky: FIELD_LOOK.sky,
    scarInk: FIELD_LOOK.scarInk,
    ambience,
  };
}

/** The world overrides for the field (levels/field.js, levels/index.js applyLevel). */
export const FIELD_WORLD = Object.freeze({
  arenaRadius: FIELD.arenaRadius,
  playerBound: FIELD.bound,
  dragonBound: FIELD.bound,
  bonfire: { x: FIELD.bonfire.x, z: FIELD.bonfire.z },
  horseSpawn: { x: FIELD.horse.x, z: FIELD.horse.z },
  playerSpawn: { x: FIELD.spawn.x, z: FIELD.spawn.z },
  dragonSleep: { x: FIELD.center.x, z: FIELD.center.z, yaw: 0 },
  bossTriggerZ: -1000, // no boss to wake
  wakeRadius: 0,
});
