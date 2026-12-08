import { CINDERWOOD } from '../levels/cinderwood.js';
import { ASHFALL } from '../levels/ashfall.js';
import { STARLESS } from '../levels/starless.js';

// Spawner — put any boss into the open Verdant Field and fight him, from the Lab (dev only).
//
// The field ships without a boss (`createBoss: () => null`), so the Lab's SPAWN section hands the
// boss slot (`game.dragon` = `game.boss`, ARCHITECTURE.md → Levels) any of the three fighters,
// built by the same level modules a `?level=` load would use — the same body, AI and move set.
// Whatever boss is already there is taken out first, so the buttons double as "switch boss". The
// flow is pushed into `boss` (its HUD, music and arena) and the boss is started without an intro,
// exactly like the pilot's wake. Nothing in a fight reads this module.
export const BOSS_CHOICES = Object.freeze([
  { id: 'wyrm', name: 'Cinder Wyrm', level: CINDERWOOD },
  { id: 'disciple', name: 'Ash Disciple', level: ASHFALL },
  { id: 'lord', name: 'Starless Lord', level: STARLESS },
]);

/** Take the boss out of the world: keys released, AI off, his root out of the scene. */
export function clearBoss(game) {
  if (!game) return null;
  game.pilot?.setActive?.(false);
  const old = game.dragon ?? null;
  game.dragon = null;
  game.boss = null;
  if (old) {
    try {
      old.debug?.setAI?.(false);
    } catch {
      /* an actor without the debug API still goes */
    }
    try {
      old.object3d?.parent?.remove?.(old.object3d);
    } catch {
      /* already detached */
    }
  }
  return old;
}

/**
 * Spawn `id` ('wyrm' | 'disciple' | 'lord') into the level, a few metres north of the hero, facing
 * him, and start the fight. Returns the new boss (already in `game.dragon`), or null.
 */
export function spawnBoss(game, id) {
  const pick = BOSS_CHOICES.find((b) => b.id === id);
  if (!game || !pick) return null;
  clearBoss(game);
  let boss = null;
  try {
    boss = pick.level.createBoss(game);
  } catch (err) {
    console.error(`[spawner] ${pick.name} could not be built here`, err);
    return null;
  }
  if (!boss) return null;
  game.dragon = boss;
  game.boss = boss;

  // in front of the hero, facing him (WASD frame: north is −Z; the hero looks north)
  const p = game.player?.position;
  const x = Number.isFinite(p?.x) ? p.x : 0;
  const z = (Number.isFinite(p?.z) ? p.z : 0) - 9;
  boss.position?.set?.(x, boss.position.y ?? 0, z);
  const yaw = Math.atan2((p?.x ?? x) - x, (p?.z ?? z + 1) - z); // facing the hero
  if (Number.isFinite(boss.yaw)) boss.yaw = yaw;
  if (boss.object3d) boss.object3d.rotation.y = boss.yaw ?? yaw;

  // the fight is on, without its intro (the flow first: HUD, music and arena agree)
  try {
    if (game.state !== 'boss') game.flow?.debug?.toState?.('boss');
  } catch {
    /* no flow debug API: the actor's own start below */
  }
  try {
    boss.debug?.startFight?.();
  } catch (err) {
    console.error(`[spawner] ${pick.name} did not start`, err);
  }
  return boss;
}
