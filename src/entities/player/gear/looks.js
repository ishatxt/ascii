import { GRIM_LOOK_LOADOUT } from './hermit.js';
import { KNIGHT_LOADOUT, KNIGHT_TINT } from './knight.js';
import { WIZARD_LOADOUT, WIZARD_TINT } from './wizard.js';
import { KING_LOADOUT, KING_TINT } from './king.js';
import { QUEEN_LOADOUT, QUEEN_TINT } from './queen.js';

// The hero's OUTFIT OPTIONS: each look is a loadout plus its colours (a tint on the rig's own
// materials, model.js tintHero). main.js reads `?heroLook=<id>` into `game.heroLook`; the Player
// wears it, the Lab's OUTFIT row and `game.pickHeroLook(id)` switch it live.
//
// The owner's five (2026-12-11; renamed 2026-12-17): the wizard (the game's default), the knight
// (lamellar plates), the grim (hood, cloak and scythe), the vampire (moonlit Jiangshi robe) and
// the witch (gothic gown, hat and staff).

export const HERO_LOOKS = Object.freeze({
  wizard: Object.freeze({ id: 'wizard', name: 'Wizard', loadout: WIZARD_LOADOUT, tint: WIZARD_TINT }),
  knight: Object.freeze({ id: 'knight', name: 'Knight', loadout: KNIGHT_LOADOUT, tint: KNIGHT_TINT }),
  grim: Object.freeze({ id: 'grim', name: 'Grim', loadout: GRIM_LOOK_LOADOUT, tint: null }),
  vampire: Object.freeze({ id: 'vampire', name: 'Vampire', loadout: KING_LOADOUT, tint: KING_TINT }),
  witch: Object.freeze({ id: 'witch', name: 'Witch', loadout: QUEEN_LOADOUT, tint: QUEEN_TINT }),
});
/** The look the game wears: the wizard (a look whose loadout is not the old default's is a "new"
 *  look to the tests: it must meet their cost and cloth budgets). */
export const DEFAULT_LOOK = 'wizard';
export const LOOK_IDS = Object.keys(HERO_LOOKS);

/** The spellcasting looks: pure wand free-cast combat (PROMPT step 2). */
export const CASTER_LOOKS = Object.freeze(['wizard', 'witch']);
/** True for the wand-only casters (wizard, witch); false for the sword looks (knight, grim, vampire). */
export const isCasterLook = (id) => id === 'wizard' || id === 'witch';

/** The look registered under `id`, or null. */
export const getLook = (id) => (typeof id === 'string' && Object.hasOwn(HERO_LOOKS, id) ? HERO_LOOKS[id] : null);

/** The look a URL query asks for (`?heroLook=knight`, case-insensitive); the default when absent or unknown. */
export function heroLookFromSearch(search) {
  let id = null;
  try {
    const q = new URLSearchParams(search ?? '');
    id = q.get('heroLook') ?? q.get('herolook');
  } catch {
    id = null;
  }
  const k = typeof id === 'string' ? id.trim().toLowerCase() : '';
  return getLook(k) ? k : DEFAULT_LOOK;
}

/** `href` with `?heroLook=<id>` set (removed for the default); other params kept. */
export function heroLookUrl(id, href) {
  const u = new URL(href);
  u.searchParams.delete('herolook');
  if (id === DEFAULT_LOOK) u.searchParams.delete('heroLook');
  else u.searchParams.set('heroLook', id);
  return u.toString();
}
