import { createRiverWorld } from '../world/riverWorld.js';

// `i++`: the living-river map. A separate, bossless exploration world (like the Grass Field) built
// on the forest clearing with the adaptive ASCII river and layered waterfall (water.js, ADR-136).
// It is selected with `?level=i++` (URL-encoded `i%2B%2B`), `?level=i` / `?level=river`, or from the
// title screen's and Lab's level picker. The existing maps are untouched.
export const IPLUSPLUS = Object.freeze({
  id: 'i++',
  aliases: ['i', 'iplusplus', 'river', 'waterfall'],
  name: 'i++',
  sub: 'the living river',
  world: null,
  buildSet: createRiverWorld,
  createBoss: () => null, // an exploration map: no boss
  text: Object.freeze({
    arrive: ['A river runs through the hollow. Follow it north to the sound of falling water.', 'Rest at the bonfire to restore your flasks.'],
    stir: 'The water stirs…',
    phase2: 'PHASE TWO',
    phase3: 'PHASE THREE',
    victory: 'THE RIVER RUNS QUIET',
    fallen: 'The river keeps flowing.',
    restReset: 'The water settles.',
    again: 'The river waits.',
    rise: 'You rise again at the bonfire.',
  }),
});
