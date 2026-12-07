import { createField, FIELD_WORLD } from '../world/field.js';

// The Grass Field: phase 1A of the wizard RPG. One flat, open meadow under the same night as the
// rest of the game, with the bonfire for rest and respawn and nothing else — no trees, stones,
// ruins, story or boss. It is the default level (`?level=field` names it too); the three fights
// stay one `?level=` away (levels/index.js). The set itself is world/field.js.
export const FIELD = Object.freeze({
  id: 'field',
  aliases: ['grass', 'meadow', 'test'],
  name: 'Verdant Field',
  sub: 'a quiet meadow, open in every direction',
  world: FIELD_WORLD,
  buildSet: createField,
  createBoss: () => null, // a testing ground: nothing to fight here (flow explores without a boss)
  text: Object.freeze({
    arrive: ['An open meadow under the moon. Grass to the horizon in every direction.', 'Rest at the bonfire to restore your flasks.'],
    stir: 'Something stirs…',
    phase2: 'PHASE TWO',
    phase3: 'PHASE THREE',
    victory: 'THE FIELD IS QUIET',
    fallen: 'The grass closes over the silence.',
    restReset: 'The meadow is still.',
    again: 'The field waits.',
    rise: 'You rise again at the bonfire.',
  }),
});
