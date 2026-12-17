import { buildHero, HERO_SCALE } from './model.js';
import { HeroAnimator, P, v3, guard } from './anim.js';
import { DEFAULT_LOADOUT } from './gear/index.js';
import { batchRigid } from '../../render/rigidBatch.js';
import { markCaster } from '../../render/pipeline.js';
import { clamp, smoothstep, lerp } from '../../core/math.js';

// A Grim summoned by the wizard's Grim Summoning spell (spell 2 / Digit 2).
// Built from the hermit look (gear/index.js DEFAULT_LOADOUT): a hooded reaper in deep black
// with a spectral blue scythe. Four Grims appear on the ground, strike a coordinated
// 7-hit combo together, then teleport away and vanish.
//
// Each Grim is a lightweight actor: a rig, an animator, a rigid batch, and a small state
// machine (idle → attack → vanish). It does not take part in combat as a target — it only
// deals its strikes while its attack clip runs.

/** One Grim's attack: windup, seven rapid strikes, recovery. Total ~1.2 s. */
export const ATTACK_DUR = 1.2;
/** The seven strike times (s) within the attack, evenly spaced through the strike window. */
const HIT_TIMES = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
/** Vanish (teleport away) duration: the Grim draws back, fades, and is gone. */
export const VANISH_DUR = 0.6;
/** How far the Grim teleports away (m) before disappearing. */
const VANISH_DIST = 12;

/** Build one Grim at (x, z) facing `yaw`. Returns the Grim instance. */
export function buildGrim(game, U, x, z, yaw) {
  const rig = buildHero(U, DEFAULT_LOADOUT);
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
  // updateGrim() starts the grimAttack clip on its first frame; no need to pre-play it here.

  markCaster(root);
  const batch = batchRigid(game.U, root);
  game.scene.add(root);

  const grim = {
    game, U, rig, root, position, pilot, anim, batch,
    state: 'idle', // 'idle' | 'attack' | 'vanish'
    stateT: 0,
    yaw,
    hits: 0,
    hitIndex: 0,
    done: false,
    vanishX: x, vanishZ: z,
    // the Grim's strike lands on enemies / the boss within reach of its scythe tip
    reach: 1.6,
    damage: 18,
    // strike callback: set by the Spellbook so each Grim's hits can damage the boss
    onStrike: null,
  };
  return grim;
}

/** The Grim's attack clip: a forward lunge, seven rapid scythe strikes, then home.
 *  The animator calls this every frame while the clip is active. */
function grimAttackPose(p, A) {
  const t = A.t;
  if (t >= ATTACK_DUR) return;

  // base: the hermit's ready stance (feet, spine, head)
  guard(p, A);

  // --- windup: step forward, draw the scythe back behind the right shoulder
  const windup = smoothstep(0, 0.2, t) * (1 - smoothstep(0.2, 0.3, t));
  p[P.bodyZ] = lerp(p[P.bodyZ], 0.45, windup); // lunge forward
  p[P.bodyX] = 0.03 * Math.sin(windup * Math.PI);
  p[P.spX] = lerp(p[P.spX], 0.1, windup); // chest leans into the lunge

  const draw = smoothstep(0, 0.2, t);
  v3(p, P.rH, -0.18, -0.3, 0.15, draw);
  v3(p, P.rP, -1.0, -0.4, -0.5, draw);
  // blade back and up (set directly: dirTo is internal to anim.js)
  p[P.swD] = -0.4 + 0.4 * draw;
  p[P.swD + 1] = 0.2 + 0.1 * draw;
  p[P.swD + 2] = -0.9 + 1.9 * draw;
  p[P.swF] = 0.15;
  p[P.swF + 1] = 0.05;
  p[P.swF + 2] = 1;

  // --- seven strikes: the scythe sweeps across in alternating arcs
  // each strike is a quick forward-down chop; the blade crosses the front 7 times
  const strikeWindow = 0.7; // 0.2 … 0.9 s
  const s = clamp((t - 0.2) / strikeWindow, 0, 1);
  const swings = Math.floor(s * 7); // which strike we're on (0..6)
  const within = (s * 7) - swings; // 0..1 within the current swing

  // each strike: blade arcs forward and down, then back up
  const arc = Math.sin(within * Math.PI); // 0 → 1 → 0 within one strike
  const side = swings % 2 === 0 ? 1 : -1; // alternate sides
  const arcX = side * 0.5 * arc;
  const arcY = 0.5 - 0.45 * arc; // high → low → high
  const arcZ = 0.9 + 0.3 * arc; // forward

  // only apply the strike arc once the windup is done
  const strikeK = clamp((t - 0.2) / 0.05, 0, 1);
  if (t > 0.2 && strikeK > 0) {
    v3(p, P.rH, -0.18 + 0.25 * arc * strikeK, -0.3 + 0.2 * arc * strikeK, 0.15 + 0.4 * arc * strikeK, strikeK);
    v3(p, P.rP, -1.0 + 0.6 * arc * strikeK, -0.4 + 0.3 * arc * strikeK, -0.5 + 0.5 * arc * strikeK, strikeK);
    p[P.swD] = arcX * strikeK;
    p[P.swD + 1] = arcY * strikeK;
    p[P.swD + 2] = arcZ * strikeK;
    p[P.swF] = 0.15;
    p[P.swF + 1] = 0.05;
    p[P.swF + 2] = 1;

    // the body snaps with each strike: a small jolt on the connecting frame
    const jolt = Math.sin(within * Math.PI) * 0.03;
    p[P.spX] += jolt;
    p[P.spZ] += side * jolt * 0.5;
    p[P.bodyX] += side * 0.02 * arc;
  }

  // --- recovery: step back to the ready stance
  const rec = smoothstep(0.9, 1.1, t);
  p[P.bodyZ] = lerp(p[P.bodyZ], 0, rec);
  p[P.bodyX] = lerp(p[P.bodyX], 0, rec);
  p[P.spX] = lerp(p[P.spX], 0, rec);
  const home = smoothstep(0.9, 1.15, t);
  v3(p, P.rH, -0.19, -0.435, 0.06, home);
  v3(p, P.rP, 0.5, -0.3, -1, home);
  p[P.swD] = lerp(p[P.swD], -0.15, home);
  p[P.swD + 1] = lerp(p[P.swD + 1], -0.22, home);
  p[P.swD + 2] = lerp(p[P.swD + 2], 1, home);
  p[P.swF] = 0.15;
  p[P.swF + 1] = 0.05;
  p[P.swF + 2] = 1;
}

/** Update one Grim for `dt` seconds. Returns true when the Grim is done and should be removed. */
export function updateGrim(grim, dt) {
  const g = grim;
  g.stateT += dt;
  g.pilot.stateT = g.stateT; // the animator reads pilot.stateT for clip time
  g.anim.update(dt);

  if (g.state === 'idle') {
    // the Grim spawns idle for one frame, then attacks
    g.state = 'attack';
    g.stateT = 0;
    g.hits = 0;
    g.hitIndex = 0;
    g.anim.play('grimAttack', 0.08);
  } else if (g.state === 'attack') {
    // count strikes as their hit times pass
    while (g.hitIndex < HIT_TIMES.length && g.stateT >= HIT_TIMES[g.hitIndex]) {
      g.hits++;
      g.hitIndex++;
      if (typeof g.onStrike === 'function') g.onStrike(g);
    }
    if (g.stateT >= ATTACK_DUR) {
      g.state = 'vanish';
      g.stateT = 0;
      // pick a teleport destination: behind the caster, far away
      const p = g.game.player?.position;
      if (p) {
        const a = g.yaw + Math.PI;
        g.vanishX = p.x + Math.sin(a) * VANISH_DIST;
        g.vanishZ = p.z + Math.cos(a) * VANISH_DIST;
      } else {
        g.vanishX = g.position.x + Math.sin(g.yaw + Math.PI) * VANISH_DIST;
        g.vanishZ = g.position.z + Math.cos(g.yaw + Math.PI) * VANISH_DIST;
      }
    }
  } else if (g.state === 'vanish') {
    // teleport away: slide quickly to the vanish point and rise up
    const k = clamp(g.stateT / VANISH_DUR, 0, 1);
    const ease = k * k * (3 - 2 * k); // smoothstep
    g.position.x = lerp(g.position.x, g.vanishX, ease);
    g.position.z = lerp(g.position.z, g.vanishZ, ease);
    // rise up as it teleports (the "vanish" beat)
    g.position.y = Math.sin(k * Math.PI) * 1.2;
    // the root follows the position
    g.root.position.set(g.position.x, g.position.y, g.position.z);
    g.root.rotation.y = g.yaw;
    if (g.stateT >= VANISH_DUR) {
      g.done = true;
    }
  }

  // keep the rig's matrix current for the batch
  g.root.updateMatrixWorld(true);
  return g.done;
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
