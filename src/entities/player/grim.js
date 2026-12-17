import { buildHero, HERO_SCALE } from './model.js';
import { HeroAnimator, P, v3, guard, to3 } from './anim.js';
import { batchRigid } from '../../render/rigidBatch.js';
import { markCaster } from '../../render/pipeline.js';
import { clamp, smoothstep, lerp } from '../../core/math.js';

// A Grim summoned by the wizard's Grim Summoning spell (spell 2 / Digit 2).
// Built from the hermit look (hermit.js): a hooded reaper in deep black, floor-sweeping dress
// and cloak, with the spectral blue scythe. Four Grims appear on the ground, strike a
// coordinated 7-hit combo together, then teleport away and vanish.
//
// Each Grim is a lightweight actor: a rig, an animator, a rigid batch, and a small state
// machine (idle → attack → wait → vanish). It does not take part in combat as a target — it only
// deals its strikes while its attack clip runs.

/** The full hermit / Grim Reaper kit (hermit.js), scythe included. */
export const GRIM_LOADOUT = Object.freeze({
  head: 'hermit.hood',
  chest: 'hermit.tunic',
  shoulders: null,
  arms: 'hermit.arms',
  legs: 'wanderer.legs',
  waist: 'hermit.skirt',
  back: 'hermit.cloak',
  weapon: 'hermit.scythe',
});

/** One Grim's attack: windup, seven rapid strikes, recovery. Total ~1.2 s. */
export const ATTACK_DUR = 1.2;
/** The seven strike times (s) within the attack, one per swing. */
const HIT_TIMES = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
/** Vanish (teleport away and disappear) duration. */
export const VANISH_DUR = 0.6;
/** When inside the vanish the Grim actually teleports and disappears. */
export const TELEPORT_AT = 0.16;
/** How far the Grim teleports away (m) before disappearing. */
const VANISH_DIST = 12;
/** The strike window of the attack clip (windup ends / recovery starts). */
const SWING_FROM = 0.25, SWING_TO = 0.95;

/** Deterministic cosmetic noise per Grim (no Math.random in the sim's seeded streams). */
const fr = (seed, k) => {
  const x = Math.sin((seed + k * 12.9898) * 43758.5453) * 43758.5453;
  return x - Math.floor(x);
};
const TAU = Math.PI * 2;

/** Build one Grim at (x, z) facing `yaw`. Returns the Grim instance. */
export function buildGrim(game, U, x, z, yaw) {
  const rig = buildHero(U, GRIM_LOADOUT);
  const root = rig.root;
  root.name = 'grim';
  root.position.set(x, 0, z);
  root.rotation.y = yaw;
  const position = root.position;

  // the animator's pilot object: the HeroAnimator reads state / stateT / animT / atk / …
  const pilot = {
    position,
    yaw: 0,
    state: 'idle',
    stateT: 0,
    animT: 0,
    atk: { def: null },
    groundVel: { x: 0, z: 0 },
    chargeK: 0,
    releaseK: 0,
    recoil: 0,
    lockOn: false,
    guardHold: 0,
    updraft: 0,
    drawScale: HERO_SCALE,
  };
  const anim = new HeroAnimator(rig, pilot, { grimAttack: grimAttackPose }, { freeHand: false });

  markCaster(root);
  const batch = batchRigid(game.U, root);
  game.scene.add(root);

  const grim = {
    game, U, rig, root, position, pilot, anim, batch,
    state: 'idle', // 'idle' | 'attack' | 'wait' | 'vanish'
    stateT: 0,
    yaw,
    hits: 0,
    hitIndex: 0,
    done: false,
    teleported: false,
    vanishX: x, vanishZ: z,
    seed: (Math.abs(Math.sin(x * 19.1 + z * 7.3 + yaw * 3.7)) * 1000) % 97,
    // the Grim's strike lands on enemies / the boss within reach of its scythe tip
    reach: 1.6,
    damage: 18,
    // strike callback: set by the Spellbook so each Grim's hits can damage the boss
    onStrike: null,
  };
  return grim;
}

/** The Grim's attack clip: a forward lunge, seven rapid scythe sweeps, then home.
 *  The animator calls this every frame while the clip is active. The hermit scythe's shaft runs
 *  along the rig's +Y (swF) with its curved blade reaching along +Z (swD), so the pose keeps the
 *  shaft upright and sweeps the blade across the front for each of the seven strikes. */
function grimAttackPose(p, A) {
  const t = A.t;
  if (t >= ATTACK_DUR) return;

  // base: the hermit's ready stance (feet, spine, head, arms)
  guard(p, A);

  // --- windup: sink, lean in, draw the scythe back behind the right shoulder
  const wind = smoothstep(0, 0.22, t) * (1 - smoothstep(SWING_FROM, SWING_FROM + 0.06, t));
  p[P.bodyZ] = lerp(p[P.bodyZ], 0.38, wind); // lunge forward
  p[P.bodyY] -= 0.05 * wind;
  p[P.spX] = lerp(p[P.spX], 0.16, wind); // chest leans into the lunge
  p[P.hdX] = lerp(p[P.hdX], 0.02, wind);
  to3(p, P.rH, -0.18, -0.12, 0.08, wind);
  to3(p, P.rP, -0.85, -0.45, -0.55, wind);
  to3(p, P.lH, 0.12, -0.38, 0.16, wind);
  to3(p, P.lP, 0.65, -0.25, -0.5, wind);
  // shaft tipped back, blade raised behind the shoulder
  to3(p, P.swF, 0.12, 0.92, -0.28, wind);
  to3(p, P.swD, 0.05, 0.55, -0.65, wind);

  // --- seven strikes: each is a quick diagonal sweep across the front, alternating sides
  const s = clamp((t - SWING_FROM) / (SWING_TO - SWING_FROM), 0, 1);
  const swings = Math.floor(s * 7); // which strike we're on (0..6)
  const within = s * 7 - swings; // 0..1 within the current swing
  const arc = Math.sin(within * Math.PI); // 0 → 1 → 0 within one strike
  const side = swings % 2 === 0 ? 1 : -1;
  const strikeK = clamp((t - SWING_FROM) / 0.04, 0, 1) * (1 - smoothstep(SWING_TO, SWING_TO + 0.08, t));

  if (t > SWING_FROM && strikeK > 0) {
    // the blade crosses from high-outside to low-inside, forward of the body
    to3(p, P.swD, side * (0.18 + 0.58 * arc), 0.48 - 0.78 * arc, 0.58 + 0.42 * arc, strikeK);
    // the shaft stays close to upright, tilting into the cut
    to3(p, P.swF, side * 0.20 * arc, 0.96, -0.10 - 0.08 * arc, strikeK);
    // the hands drive the shaft with the swing
    to3(p, P.rH, -0.14 + side * 0.05 * arc, -0.18 - 0.06 * arc, 0.16 + 0.20 * arc, strikeK);
    to3(p, P.rP, -0.65, -0.35, -0.55, strikeK);
    to3(p, P.lH, 0.18, -0.34 + 0.10 * arc, 0.22 + 0.12 * arc, strikeK);
    to3(p, P.lP, 0.72, -0.18, -0.55, strikeK);
    // the body snaps with each strike: a small jolt on the connecting frame
    const jolt = Math.sin(within * Math.PI) * 0.03;
    p[P.spX] += jolt;
    p[P.spZ] = lerp(p[P.spZ], side * 0.08 * arc, strikeK);
    p[P.bodyX] += side * 0.025 * arc * strikeK;
    p[P.pelvY] = lerp(p[P.pelvY], side * 0.10 * arc, strikeK);
  }

  // --- recovery: settle back to the ready stance, scythe upright and still
  const rec = smoothstep(SWING_TO, ATTACK_DUR, t);
  p[P.bodyZ] = lerp(p[P.bodyZ], 0, rec);
  p[P.bodyY] = lerp(p[P.bodyY], -0.035, rec);
  p[P.spX] = lerp(p[P.spX], 0.04, rec);
  p[P.spZ] = lerp(p[P.spZ], -0.03, rec);
  p[P.hdX] = lerp(p[P.hdX], 0.14, rec);
  to3(p, P.rH, -0.19, -0.32, 0.08, rec);
  to3(p, P.rP, -0.45, -0.25, -0.85, rec);
  to3(p, P.lH, 0.07, -0.46, 0.06, rec);
  to3(p, P.lP, 0.45, -0.15, -0.85, rec);
  // rest: shaft upright, blade forward
  to3(p, P.swF, 0.0, 1.0, -0.04, rec);
  to3(p, P.swD, 0.0, 0.2, 1.0, rec);
}

/** Transition the Grim into its vanish (called together for the whole group once every Grim
 *  has finished its seven strikes). It teleports away and disappears at TELEPORT_AT. */
export function triggerVanishGrim(g) {
  if (g.state === 'vanish' || g.done) return;
  g.state = 'vanish';
  g.stateT = 0;
  g.teleported = false;
  g.root.visible = true;
  g.root.scale.setScalar(1);
  g.position.y = 0;
  // pick a teleport destination: far out from the caster, away from where it stands
  const p = g.game.player?.position;
  let dx = g.position.x - (p?.x ?? g.position.x), dz = g.position.z - (p?.z ?? g.position.z);
  const l = Math.hypot(dx, dz);
  if (!(l > 0.05) || !Number.isFinite(l)) {
    dx = Math.sin(g.yaw);
    dz = Math.cos(g.yaw);
  } else {
    dx /= l;
    dz /= l;
  }
  g.vanishX = g.position.x + dx * VANISH_DIST;
  g.vanishZ = g.position.z + dz * VANISH_DIST;
  inkBurst(g, g.position.x, g.position.z, 14, 0);
}

/** Update one Grim for `dt` seconds. Returns true when the Grim is done and should be removed.
 *  After its attack the Grim waits in 'wait' until the Spellbook calls triggerVanishGrim. */
export function updateGrim(grim, dt) {
  const g = grim;
  if (g.done) return true;

  if (g.state === 'idle') {
    // the Grim spawns idle for one frame, then attacks
    g.state = 'attack';
    g.stateT = 0;
    g.hits = 0;
    g.hitIndex = 0;
    g.anim.play('grimAttack', 0.08);
  }

  g.stateT += dt;
  g.pilot.stateT = g.stateT;
  g.anim.update(dt);

  if (g.state === 'attack') {
    // count strikes as their hit times pass
    while (g.hitIndex < HIT_TIMES.length && g.stateT >= HIT_TIMES[g.hitIndex]) {
      g.hits++;
      g.hitIndex++;
      if (typeof g.onStrike === 'function') g.onStrike(g);
    }
    if (g.stateT >= ATTACK_DUR) {
      g.state = 'wait'; // all four wait for the group before vanishing together
      g.stateT = 0;
    }
  } else if (g.state === 'vanish') {
    const tp = TELEPORT_AT;
    if (!g.teleported) {
      // draw in for a beat, then teleport and disappear in a puff of dark glyphs
      const pre = smoothstep(0, tp, g.stateT);
      g.position.y = -0.22 * pre;
      g.root.scale.setScalar(1 - 0.25 * pre);
      if (g.stateT >= tp) {
        g.teleported = true;
        g.position.set(g.vanishX, 0, g.vanishZ);
        g.root.position.set(g.vanishX, 0, g.vanishZ);
        g.root.rotation.y = g.yaw;
        g.root.visible = false;
        inkBurst(g, g.vanishX, g.vanishZ, 12, 31);
      }
    }
    if (g.stateT >= VANISH_DUR) g.done = true;
  }

  // keep the rig's matrix current for the batch
  if (g.root.visible) g.root.updateMatrixWorld(true);
  return g.done;
}

/** Dark glyph smoke for a summon / teleport (glyph particles only: the house style). */
function inkBurst(g, x, z, n, seedOff) {
  const fx = g.game?.fx;
  if (!fx?.add?.spawn) return;
  const seed = g.seed + seedOff;
  for (let i = 0; i < n; i++) {
    const a = fr(seed, i) * TAU, r = 0.12 + fr(seed, i + 50) * 0.45;
    const sp = 0.5 + fr(seed, i + 23) * 1.6;
    fx.add.spawn({
      x: x + Math.cos(a) * r, y: 0.15 + fr(seed, i + 71) * 1.5, z: z + Math.sin(a) * r,
      vx: Math.cos(a) * sp * 0.6, vy: 0.8 + fr(seed, i + 11) * 1.4, vz: Math.sin(a) * sp * 0.6,
      life: 0.32 + fr(seed, i + 37) * 0.34, size: 0.12 + fr(seed, i + 5) * 0.09, sizeEnd: 0.02,
      glyph: '.*+', color: [0.58, 0.46, 0.98], colorEnd: [0.14, 0.1, 0.28], alpha: 0.85, alphaEnd: 0,
      drag: 2.2, gravity: -0.5, spin: (fr(seed, i + 61) - 0.5) * 6,
    });
  }
  for (let i = 0; i < Math.max(2, (n / 4) | 0); i++) {
    const a = fr(seed, i + 91) * TAU, r = 0.3 + fr(seed, i + 17) * 0.4;
    fx.fire?.spawn?.({
      x: x + Math.cos(a) * r, y: 0.08, z: z + Math.sin(a) * r,
      vx: Math.cos(a) * 0.35, vy: 0.45 + fr(seed, i + 43) * 0.5, vz: Math.sin(a) * 0.35,
      life: 0.28 + fr(seed, i + 7) * 0.2, size: 0.38, sizeEnd: 0.1, heat: 0.55, heatEnd: 0.06,
      kind: 'void', drag: 2.0,
    });
  }
}

/** Remove a Grim from the scene and release its resources. */
export function removeGrim(grim) {
  const g = grim;
  try {
    g.batch?.dispose?.();
  } catch { /* best effort */ }
  g.game.scene.remove(g.root);
  g.done = true;
}
