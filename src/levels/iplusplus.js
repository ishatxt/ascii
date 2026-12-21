import { createRiverWorld, RIVER_WORLD } from '../world/riverWorld.js';
import { Dragon } from '../entities/dragon/dragon.js';

// `i++` — Duskmere Vale: ~640 m seamlessly interconnected dark-fantasy open world (315 m radius, 680 m ground).
// Features the original 4-act pilgrimage plus 6 handcrafted Duskmere Vale zones:
//   1. Cypress Ridge & Winding Stone Ascent (W/NW)
//   2. Mirror Moonwell & Starlit Shore (Central/S-Central) — reflects Full Moon + hero
//   3. Overgrown Crypt Isle & Ripple Moat (SW)
//   4. Mossy Crenellated Watchtower & Hearth Brazier (E) — Warmth of the Undying Fire HP+4 buff
//   5. Flooded Subterranean Stairs & Classical Pillars (N) — luminous teal-cyan depths
//   6. Haunted Timberline, Skeletal Horde & Dragon's Roost (NE) — Boss: Ashvael, The False Dawn
export const IPLUSPLUS = Object.freeze({
  id: 'i++',
  aliases: ['i', 'iplusplus', 'river', 'waterfall', 'duskmere'],
  name: 'Duskmere Vale',
  sub: 'the long pilgrimage',
  world: RIVER_WORLD,
  buildSet: createRiverWorld,
  createBoss: (game) => {
    const boss = new Dragon(game);
    boss.name = 'Ashvael, The False Dawn';
    return boss;
  },
  text: Object.freeze({
    arrive: [
      'Mist parts over Duskmere Vale. Ride the cobbled switchbacks to the Mirror Moonwell, Crypt Isle, Watchtower Brazier, and Flooded Sanctum.',
      'Beyond the Haunted Timberline in the north-east waits Ashvael, The False Dawn.',
    ],
    stir: 'Ashvael uncoils beneath the ash…',
    phase2: 'FALSE DAWN IGNITES',
    phase3: 'EMBERS OF THE VALE',
    victory: 'ASHVAEL VANQUISHED',
    fallen: 'The ash endures.',
    restReset: 'The mist settles.',
    again: 'The long road waits.',
    rise: 'You wake beside the storm-fire.',
  }),
});
