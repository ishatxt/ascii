import { createRiverWorld, RIVER_WORLD } from '../world/riverWorld.js';

// `i++`: The Long Pilgrimage — a ~500 m open-world pilgrimage (245 m radius, 540 m ground).
// Four acts, in one continuous walk:
//   I    The Howling Hollow & Sunken Arcane Basin (SW)   storm bonfire, midnight rain, mirror pool
//   II   Ruined Cloister, Weeping Monolith & Lantern Graveyard (mid-south + secret west/east spurs)
//   III  The Twin Shadow Gates & Living Gorge (centre)   dusk breaks as you pass the Dawn Brook
//   IV   Whispering Amber Woods & Sunlit Autumn Sanctuary (NE)  golden morning, Great Morning Pond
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
      'A freezing midnight storm swallows the Howling Hollow. Follow the lanterns north-east along the old pilgrim stones.',
      'Past the Twin Shadow Gates, beyond the rain and the mist, a quiet golden autumn morning waits by the Great Morning Pond.',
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
