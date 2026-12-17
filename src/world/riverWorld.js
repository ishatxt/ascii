import { createForest } from './forest.js';

// The map `i++`: its own world, built on the forest's clearing and ring of trees, with the living
// river and waterfall switched on (water.js, ADR-136). The existing maps never request the water,
// so Cinderwood, the Grass Field, Ashfall and the Obsidian Throne keep their original sets.
export function createRiverWorld(U, colliders) {
  const set = createForest(U, colliders, { water: true });
  set.worldId = 'i++';
  return set;
}
