import { createRiverWorld, RIVER_WORLD } from '../world/riverWorld.js';

// `i++`: The Long Pilgrimage — a 360m x 360m multi-region open world.
// Start at the South-West bonfire inside a freezing arcane storm, explore ruined cloisters,
// cursed pools, a weeping monolith, and a lantern graveyard, then cross the Twin Shadow Gates
// into the Whispering Amber Woods and the sunlit Autumn Sanctuary & Great Mirror Pond.
export const IPLUSPLUS = Object.freeze({
  id: 'i++',
  aliases: ['i', 'iplusplus', 'river', 'waterfall'],
  name: 'i++',
  sub: 'the long pilgrimage',
  world: RIVER_WORLD,
  buildSet: createRiverWorld,
  createBoss: () => null,
  text: Object.freeze({
    arrive: [
      'A freezing storm swallows the hollow. Follow the lanterns north-east along the old pilgrim stones.',
      'Seek the Twin Shadow Gates—beyond the mist waits a quiet autumn morning.',
    ],
    stir: 'The storm stirs…',
    phase2: 'PHASE TWO',
    phase3: 'PHASE THREE',
    victory: 'DAWN BREAKS OVER THE POND',
    fallen: 'The storm endures.',
    restReset: 'The mist settles.',
    again: 'The long road waits.',
    rise: 'You wake beside the storm-fire.',
  }),
});
