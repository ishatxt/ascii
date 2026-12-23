import * as THREE from 'three';
import { CONFIG } from '../../core/config.js';
import { clamp, damp, dampAngle, turnToward, wrapAngle, smoothstep, lerp } from '../../core/math.js';
import { markCaster } from '../../render/pipeline.js';
import { batchRigid } from '../../render/rigidBatch.js';
import { TELL, RESULT, DEFENSE, GUARD, tellDefaults, facingDelta, dodgeOnly, tellOf } from '../../combat/rules.js';
import { buildHero, setHeroGlyphScale, installLean, tintHero, LEAN, PLAYER_SCALE, BLADE_BASE, HERO_INK, DIM } from './model.js';
import { HERO_LOOKS, DEFAULT_LOOK, LOOK_IDS, getLook, isCasterLook } from './gear/looks.js';
import { HeroAnimator, ROLL_SLIDE } from './anim.js';
import { LIGHT, HEAVY, heavyAfter, SPRINT_ATK, ROLL_ATK, THRUST, CLEAVE, CHARGE, REACH, HIT_FEEL, feel, chargeStats, bandHit, SwordSweep } from './combat.js';
import { PlayerFx, EDGE_GLINT } from './fx.js';
import { DEFAULT_LOADOUT, swordFromUrl } from './gear/index.js';
import { WIZARD_TOOLS } from './gear/wizard.js';
import { CLASH, clashBurst, clashGrind, closestOnSegments } from '../../combat/clashFx.js';
import { CUT_LOOK } from '../../combat/cutFx.js';
import { Flurry } from './flurry.js';
import { BroomFlight } from './flight.js';
import { MagicalHorse } from '../horse/horse.js';
import { RideableDragon } from '../dragon/mountDragon.js';
import { devState, isDevFeatureOn, isDragonMountOn } from '../../core/devState.js';
import { DEFAULT_STANCE_ID, getBreathingStyle, nextBreathingStyle, stanceShiftEnvelope } from './breathing.js';

// The Wanderer. Owns input → state machine → movement/collision → animation → sword hits → FX.
// Contract: docs/ARCHITECTURE.md (Player). Combat rules: docs/COMBAT.md + src/combat/rules.js.
// No stamina (v0.2): pacing comes from attack recovery, roll recovery and the enemy's patterns.
// Moveset (combat.js, ADR-041): LMB chain falling cut → rising backhand → whirl → stab → two-handed
// slam (finisher, ground shards); LMB out of a sprint = the sprint slash, out of a forward roll = the
// roll cut; HEAVY (RMB / R2) = the chain's heavy branch (combat.js HEAVY, ADR-115); hold HEAVY =
// crouched charge, release = the dashing cleave. Swings hit giant targets through
// a vertical reach band and step in toward a hurt surface ahead (REACH).
// A perfect dodge is answered by the flurry (flurry.js, ADR-091): as many blows as the streak of
// perfect dodges counts, flash cuts and then an art; the plunge below is the wyrm's first art.

export const TUNE = {
  runSpeed: 4.6,
  sprintSpeed: 7.2, // unlimited
  healSpeed: 1.4,
  accel: 14, // damp lambda toward a faster target velocity
  decel: 18, // ... toward a slower one
  turnRate: 16,
  maxHp: 160,
  maxFlasks: 5,
  roll: { dur: 0.6, dist: 4.2, iframes: [0.04, 0.4], attackAfter: 0.42, rollAfter: 0.5, moveAfter: 0.52, landAt: 0.48 },
  backstep: { dur: 0.4, dist: 1.6, iframes: [0.03, 0.22], attackAfter: 0.28, rollAfter: 0.32, moveAfter: 0.34, landAt: 0.3 },
  heal: { dur: 0.85, at: 0.5, amount: 70 },
  staggerDur: 0.4,
  knockdownDur: 1.3,
  getUpIframes: 0.5, // last part of the knockdown
  knockdownTurn: 11, // rad/s: he turns square to the blow as he falls
  minStaggerDamage: 5, // no-knockback hits below this only flash
  chipGuard: 0.6, // s: after a no-knockback hit, further ones (breath ticks every 0.15 s) don't re-stagger
  defaultPush: 0.35, // m of slide on a stagger without knockback
  knockbackDecay: 6, // slide velocity decay; slide distance = knockback meters
  burnDps: 4,
  burnTick: 0.5,
  buffer: 0.3, // input buffer for roll / attacks / heal
  lockRange: 40,
  lockBreak: 50,
  pusher: 0.8,
  pusherRoll: 1.3,
  pusherDown: 1.0,
  windupSteer: 9, // rad/s of steering allowed during attack windups
  // a light's step in: a push-off and a brake (smoothstep) from `pre` s before the coil to `end` of
  // the active frames, so ~90 % of it is done as the front foot plants (anim.js lungeFeet, 0.45 of
  // the active frames) and the rest is a short skid. It was a constant-speed box to the end of the
  // active frames, and a third of every lunge slid the body on past the planted foot. A held light
  // released late starts its step at the release (`atk.relT`), at least `min` s long
  lungeShape: { pre: 0.08, end: 0.7, min: 0.1 },
  attackDamp: 30, // 1/s: in an attack the root's velocity follows `want` through this filter (_integrate)
  // a roll (and a guard) cancels a swing at ANY point: its windup, the cut itself, the recovery
  // (owner, 2026-11-14: "being able to animation cancel from a swing to a guard or dodge instantly").
  // A flask still waits for this fraction of the recovery
  rollCancel: 0.35,
  moveCancel: 0.6, // fraction of attack recovery after which movement input ends it
  // --- v0.2 defence (the windows themselves live in combat/rules.js DEFENSE)
  blockTurn: 12, // rad/s-ish damp toward the aim while blocking
  blockStun: 0.25, // s guard-stagger after blocking a blue tell
  chipPush: 0.15, // fraction of block pushback applied per stream tick (fire breath)
  blockEventGap: 0.4, // s: blocked stream ticks are reported at most this often (summed damage)
  parryDur: 0.3, // s of the deflect flick
  returnStop: 0.05, // s hit-stop of a perfectly parried bullet (light 0.03 < this < melee 0.08)
  parryCancel: 0.07, // s into the parry after which an attack / roll may cancel it (riposte; was 0.12)
  // the deflect chain (parries in rhythm against a multi-hit string): parries at most this far
  // apart count up (sparks, the clang's pitch, the snap side); each one slides the hero back a little
  deflectChainGap: 1.1,
  deflectPush: 0.16, // m
  guardLinger: [0.32, 0.6], // s after a parry: the guard stays up between taps, then eases down
  guardBreakDur: 0.45, // s stumble before the knockdown
  ghostepDur: 0.32, // s of the Ghostep reappear pose
  ghostepCancel: 0.08, // s into the Ghostep after which attack / roll / block may cancel it
  ghostepIframes: 0.3,
  ghostepMaxRange: 12, // attacker farther than this: slow-mo + crit without the teleport
  ghostepAssist: 1.2, // s of aim assist toward the attacker after a Ghostep (no lock-on)
  ghostepFade: 3.2, // 1/s fade of the reappear dissolve / cold tint
  // the duel's moments (a duelist offers them; the Ash Disciple): a roll INTO a perilous thrust
  // (hit.mikiri) started at most mikiriWindow s before its impact steps on the blade; the counter
  // pose lasts mikiriDur (attack / roll may cancel it after mikiriCancel)
  mikiriWindow: 0.3,
  mikiriToward: 0.55, // the roll's direction · against the attacker's facing (his thrust's line) must be at least this
  mikiriDur: 0.55,
  mikiriCancel: 0.18,
  // impact (owner, 2026-11-12: "epic sword clashes", "more impactful hit stun, not weightless"): a
  // blade's parry freezes the frame (normal / blue / perfect, s at ×0.02), throws a shockwave ring and
  // kicks the camera; a PERFECT one adds a short slow motion (flow.cinematic) and a white flash. A
  // blow that lands on the hero freezes it too (hurtStop / hurtStopBig).
  // (2026-11-14: the freeze is short inside a string, so a seven-cut exchange keeps its rhythm, and
  // long only where the exchange turns: the last blow, a heavy one, a perfect parry. The fighters hold
  // the contact pose while the sparks fly on, game.fxDt; the camera punches in `parryPunch` m.)
  parryStop: { chain: 0.05, normal: 0.075, blue: 0.095, last: 0.11, perfect: 0.14 },
  parryPunch: { normal: 1.5, blue: 2.2, last: 2.6, perfect: 3.6 },
  perfectParry: { slowmo: 0.35, dur: 0.36, zoom: -2.5, weight: 0.25 },
  // the bounce: a duelist's guard DEFLECTS the hero's strike (attacker → onGuarded { deflect }): the
  // blade is thrown back and he gives ground. A guard or a dodge cancels it at once (his counter is
  // coming); an attack only after bounceAttack s
  bounceDur: 0.42,
  bounceAttack: 0.28,
  bouncePush: 0.9, // m
  // the trade clash (DEFENSE.trade: his blow meets the hero's own cut): both blades thrown back, the
  // hero `tradePush` m (the same bounce: the next blow of a string cannot be traded too, it must be
  // guarded or dodged); a freeze of tradeStop s (a heavy cut: × 1.2), a camera punch
  tradePush: 0.55,
  tradeStop: 0.12,
  tradePunch: 3.2,
  // the blade lock (startBladeLock): the two close to `lockDist` m, blades crossed between them
  // (the hero's grip follows the crossing, `lockFit` of the gap a frame); the pair slides `lockSlide`
  // m toward whoever is losing over the meter's whole range
  lockDist: 1.3,
  lockSlide: 0.9,
  lockFit: 0.35,
  hurtStop: 0.085,
  hurtStopBig: 0.13,
  plungeFade: 7, // 1/s: the plunge's reappear above the head resolves faster (it hangs only briefly)
  rollCoatKick: 0.7, // the coat tails fly out as the dodge starts
  gemGlintEvery: 1.8, // s between idle glints of the violet gem (± 40 %)
  // the blade flares where the game camera can see it (part 17's pass gains: at 36 m the blade is one
  // 4 px cell, mostly silhouette line, and the art pass compresses its glow): × (1 + strike) through a
  // strike's window ([light, heavy]), + hit ([light, heavy or crit]) on a landed cut, held through the
  // freeze and cooling in `fall` s of game time; `line` = how much of the gain the ink and rim lines
  // take; `halo` = how much the flare lifts the dot halo
  bladeFlare: { strike: [0.12, 0.2], hit: [0.5, 0.75], fall: 0.12, line: 0.5, halo: 0.6 },
};

const CONTROL = new Set(['explore', 'bossIntro', 'boss']);
// the states a riposte may start from (the parry's flick, a held guard, standing free)
const RIPOSTE_FROM = new Set(['parry', 'block', 'idle', 'run', 'sprint']);
const LOCO = new Set(['idle', 'run', 'sprint']);
const fin = (v, d = 0) => (Number.isFinite(v) ? v : d);
// plunge phases (DEFENSE.plunge; the animator reads player.plungeAnim)
export const PL = Object.freeze({ VANISH: 0, HANG: 1, DIVE: 2, RIDE: 3, FLIP: 4, LAND: 5 });
// the landing search turns the spring-off direction by these (rad) when the body is in the way
const LAND_TURNS = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8, 2.4, -2.4, Math.PI];
const PLUNGE_BEHIND_TURN = 1.0; // rad off the nose: a hero who came from behind lands front-side
const PLUNGE_RIDE_MAX = 40; // m/s: the rider eases through a jump of the head (never teleports)
const PLUNGE_HANG_TRACK = 7; // m/s: the hang point drifts after a moving head at most this fast
// cross-fade (s) into each plunge phase's pose: the impact lands almost at once
const PL_BLEND = [0.02, 0.03, 0.05, 0.025, 0.06, 0.05];
// the shared per-part ink every rig on the page reads (model.js createHeroMaterials rewrites it on
// every build; setLoadout puts it back)
const PART_UNIFORMS = ['uHeroPartInk', 'uHeroPartFill', 'uHeroPartRim'];

const GHOST_PTS = 420; // points of his body an afterimage is drawn from (_sampleBody)

// The wizard's five spells (spells.js SPELL_ORDER): the remappable action → the spell id.
const SPELL_ACTIONS = [
  ['spell1', 'ward'],
  ['spell2', 'grim'],
  ['spell3', 'bolt'],
  ['spell4', 'lumos'],
  ['spell5', 'broom'],
];

export class Player {
  constructor(game) {
    this.game = game;
    this.name = 'ㅤ';
    /** His drawn size (model metres → world; model.js PLAYER_SCALE, ADR-064): the lean and the
     *  animator's foot planner read it. */
    this.drawScale = PLAYER_SCALE;
    // the outfit (gear/looks.js; main.js reads `?heroLook=`): its loadout, and its colours on this
    // rig's own materials. ?sword= (the owner's pick of the sword looks, gear/moonblade.js) swaps the
    // outfit's weapon
    // `?heroLook=` absent in a bare test game: the classic Shrouded wanderer loadout, not a caster
    const L = getLook(game.heroLook);
    this.look = L?.id ?? null;
    const sword = swordFromUrl(), lo = L?.loadout ?? DEFAULT_LOADOUT;
    this.rig = buildHero(game.U, sword ? { ...lo, weapon: sword } : lo);
    tintHero(this.rig.materials, L?.tint ?? null);
    this.object3d = this.rig.root;
    this.position = this.object3d.position;
    this.radius = 0.45;
    this.yaw = Math.PI;

    this.maxHp = TUNE.maxHp;
    this.hp = this.maxHp;
    this.maxFlasks = TUNE.maxFlasks;
    this.flasks = this.maxFlasks;
    this.state = 'idle';
    this.stateT = 0;
    this.lockOn = false;
    this.critTimer = 0;

    this.time = 0;
    this.control = false;
    this.intent = { x: 0, z: 0, len: 0, sprint: false };
    this.buf = { action: null, t: 0, spell: null, spellT: 0 };
    // the HEAVY button's press (game time held): held past CHARGE.hold it is the charge (ADR-115; it
    // was the attack button's until the heavy button came: a light no longer waits to see if it is held)
    this.hb = { held: false, t: 0 };
    this.rmb = { held: false, upT: -Infinity, parryT: -Infinity, edge: false, chain: false };
    // LMB + RMB chord (Avada Kedavra): the press times of attack / heavy, so the two read as one
    // cast when pressed on the same frame or within CHORD_WINDOW of each other
    this.chord = { atkT: -Infinity, heavyT: -Infinity };
    this.vel = { x: 0, z: 0 }; // own movement
    this.want = { x: 0, z: 0 }; // desired movement this frame
    this.kb = { x: 0, z: 0 }; // knockback slide
    this.groundVel = { x: 0, z: 0 }; // actual displacement / dt (drives the gait)
    // { def, t, hit, prevT, pending, damage, poise, charge, gust, lunge, travel, impact, relT, hitAt,
    //   cutDir, glintZ, shaped, svx, svz }
    // (relT: the attack clock at a held light's release, 0 = never held; hitAt: at the landed,
    // unguarded hit, −1 = none. anim.js reads both: the root's step, the bite. Internal: shaped =
    // this frame's `want` is a light's shaped step, svx / svz = the step's velocity _integrate landed
    // the root on last frame: the step's filter pre-compensation)
    this.atk = null;
    this.gemT = 0.6; // s to the next idle gem glint
    this.chargeK = 0; // 0..1 while charging (anim + glow)
    this.chargeFull = false;
    this.releaseK = 0; // charge of the thrust in flight (blade glow, thrust pose)
    this.recoil = 0; // block impact 0..1 (anim)
    this.blockStunT = 0;
    this.blockEvt = { t: -Infinity, attack: null, stream: false, acc: 0 };
    this.iframeT = 0; // Ghostep i-frames
    // perfect dodges, parries and clashes in a row (DEFENSE.flurry): the next perfect dodge (or
    // parried last blow) is answered with one blow more; a blow that hurts him ends it. streakT: s
    // since the last one (DEFENSE.flurry.keepStreak)
    this.streak = 0;
    this.streakT = 0;
    // the guard meter (combat/rules.js GUARD, ADR-095): a blocked blow costs guard, not HP; it
    // refills by itself once guardWait (s) has run out. staggerLen: how long this stagger lasts
    this.maxGuard = GUARD.max;
    this.guard = GUARD.max;
    this.guardWait = 0;
    this.staggerLen = TUNE.staggerDur;
    this.slowmoPending = 0; // Ghostep slow-mo waiting for a harsher freeze to end (s)
    // a riposte waiting for the parry's own freeze to end (flurry.js `riposte`; DEFENSE.flurry)
    this.riposte = { att: null, t: 0, attack: null, tell: TELL.NORMAL, counter: false };
    this.assist = { target: null, t: 0 };
    this.ghostFx = 0; // 1 → 0 after a Ghostep: dissolve-in + cold tint
    this.rollBack = false;
    this.rollDir = { x: 0, z: -1 };
    this.healApplied = false;
    // the spell being cast (spells.js): its id, whether its effect has fired yet, and the clock the
    // broom's cast runs on (player.debug.castWhileFlying: the ride keeps its state, so its cast is
    // clocked here instead of in the 'cast' state)
    this.castId = null;
    this.castFired = false;
    this.castT = 0;
    // Breathing Styles & Form Stances (breathing.js)
    this.stanceId = DEFAULT_STANCE_ID;
    this.stanceShiftT = 0;
    this.castForm = 0;
    this.castFormT = 0;
    this._rollGhostIdx = 0;
    this.burnT = 0;
    this.burnAcc = 0;
    this.burnGlow = 0;
    this.burnLight = null;
    this.healLight = null;
    this.flash = 0;
    this.diedEmitted = false;
    this.onceMask = 0;
    this.enterN = 0; // bumps on every state entry (dodge events are per roll / get-up)
    this.dodgeN = -1;
    this.dodgeKey = '';
    this.chipGuard = 0;
    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._lock = new THREE.Vector3();
    this._hit = { sphere: null, x: 0, y: 0, z: 0 };
    // the drawn contact of the last landed cut (_contactPoint): the point (x, y, z), where it lies
    // along the hit segment (f), the blade's travel there (cx, cy, cz; world, last frame → this one),
    // its ground-plane direction (gx, gz, unit) and the blade's own direction (ex, ey, ez, unit)
    this._cut = { x: 0, y: 0, z: 0, f: 0, cx: 0, cy: 0, cz: 0, gx: 0, gz: 1, ex: 0, ey: 0, ez: 1 };
    this._cA = new THREE.Vector3();
    this._cB = new THREE.Vector3();
    this._cS = new THREE.Vector3();
    this._cP = new THREE.Vector3();
    this._tip = new THREE.Vector3();
    this._tipPrev = new THREE.Vector3();
    this._gem = new THREE.Vector3();
    this._gemPrev = new THREE.Vector3();
    this.gemVel = { x: 0, y: 0, z: 0 }; // the hilt's own velocity: glints ride with the gem
    this.glyphScale = 1; // hero glyph-cell scale from the view distance (model.js setHeroGlyphScale)
    this.viewDist = 36; // camera → hero distance (m), sampled each frame
    this.bladeFar = 1; // 0 close-up … 1 game camera: how much the blade self-lights
    this.bladeFlare = 0; // 0..0.75: a landed cut's flare of the steel (TUNE.bladeFlare; any area may raise it)
    this._ghostSegs = new Float32Array(16 * 6);
    // the afterimage's figure: points on his body as it was last drawn (world; _sampleBody)
    this._ghostPts = new Float32Array(GHOST_PTS * 3);
    this._ghostSrc = null; // { key, list: [{ mesh, idx }] }: which vertices of which meshes are sampled
    // the plunge (state 'plunge', DEFENSE.plunge): the attacker, the phase clock, the head point
    // this frame, the spring-off direction (dx, dz: from the head toward the landing side), the
    // ride offset, the flip's start and landing. position.y carries the visual lift while it runs.
    this.pl = {
      att: null, exec: false, phase: PL.VANISH, t: 0, hit: false, dealt: 0, ox: 0, oz: 0, dx: 0, dz: 1,
      pt: new THREE.Vector3(), off: new THREE.Vector3(), from: new THREE.Vector3(), land: new THREE.Vector3(),
      hitPt: { x: 0, y: 0, z: 0 }, flipDur: 0.5, fxT: 0, streak: false,
    };
    this.plungeAnim = { phase: PL.VANISH, u: 0, t: 0, exec: false, h: 0 }; // read by anim.js
    // the parry chain (TUNE.deflectChainGap); perfect = the last parry was within DEFENSE.perfectParryWindow
    // side / high / nudge: where the deflect pose puts the blade (anim.js deflectPose): on the side
    // the blow's steel is, raised for a blow from above (high > 0) or hung point-down for a low cut
    // (high < 0), the grip moved (nx, ny, nz, body axes, model metres) until the two blades touch
    this.deflect = { n: 0, t: -Infinity, side: 1, perfect: false, high: 0, nx: 0, ny: 0, nz: 0, gap0: 0, gap: 0 };
    this._cp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.tradeT = -Infinity; // when the last trade clash was (DEFENSE.trade.rearm)
    this.quickUntil = -Infinity; // a light started before this is the counter cut (DEFENSE.perfectParry)
    this.guardHold = 0; // 0..1: the guard lingers between parries (anim.js)
    // hit reactions (anim.js; ADR-083)
    this.hitPush = { x: 0, z: -1 }; // the way the last blow drove him, in his own axes (z − = back, x + = his left)
    this.kdProne = false; // the knockdown fell him on his FRONT (the blow came from behind)
    this.kdYaw = 0; // the facing the knockdown turns him to as he falls (square to the blow)
    this.downFrom = 0; // s into the knockdown at which he was killed (the death on the ground)
    this.deadDown = false; // he died where he lay
    this.bladeLock = null; // { att, meter, push, decay, dur } while blades are locked (startBladeLock)

    // Lab hooks (ARCHITECTURE.md: debug = { god, autoPlay, infiniteFlasks, infiniteTeleports, freeCasts,
    // castWhileFlying, attackSpeed, heal(), teleport(x, z) })
    this.debug = {
      god: false,
      infiniteFlasks: false,
      infiniteTeleports: false, // a blink spends no charge (teleport.js)
      freeCasts: false, // every spell and art is ready: no cooldown is ever started (spells.js)
      castWhileFlying: false, // spells and arts may be cast in the saddle, without landing
      // the stance he stands in (stances.js): true holds the fight stance, false at ease; null = the
      // game decides (the fight stance while locked on or in a boss fight)
      fightStance: null,
      // a multiplier on the attack clock: every swing's windup, cut and recovery run this much
      // faster (its lunge covers the same ground). 1 in play; the Lab's slider tries other paces
      attackSpeed: 1,
      heal: () => this._debugHeal(),
      teleport: (x, z) => this._teleport(x, z),
      kill: () => this._debugKill(), // used by flow.debug.toState('dead') when present
      // Lab / captures: start the plunge on the dragon now (any range; also in the air)
      plunge: (execution = false) => this._debugPlunge(execution),
      // the art the next flurries end on (flurry.js ARTS; null = one at random), the streak set by
      // hand, and a flurry of `strikes` blows on the boss now (`art`: for this one only)
      flurryArt: null,
      noRiposte: false, // true: a parried last blow is not answered with the riposte
      flurryAny: false, // true: every perfect dodge is answered with the flurry (DEFENSE.flurry.on 'any')
      streak: (n) => this._debugStreak(n),
      flurry: (strikes = 3, art = null) => this._debugFlurry(strikes, art),
    };

    this.anim = new HeroAnimator(this.rig, this, null, { freeHand: true });
    this.anim.onFootstep = (side, dust) => this._footstep(side, dust);
    this.fx = new PlayerFx(game, this.rig);
    this.flurry = new Flurry(this, TUNE);
    // the broom the Broom Summoning spell calls (flight.js): riding it is state 'fly'
    this.flight = new BroomFlight(this);
    // the one magical horse of the Grass Field (entities/horse/horse.js): riding it is state 'ride';
    // it disables itself on every other level (no horse in a boss arena)
    this.horse = new MagicalHorse(game, this);
    // Sleek compact obsidian-emerald rideable dragon (default public mount on every map)
    this.dragonMount = new RideableDragon(game, this);
    // camera lean (model.js LEAN): visual only; hits and the dragon's aim use unleaned positions
    this.lean = installLean(this.object3d, this.drawScale);
    this.sweep = new SwordSweep(this.rig.sword, (v) => this.unlean(v));

    markCaster(this.object3d);
    // one draw call per material instead of one per mesh (render/rigidBatch.js)
    this.batch = batchRigid(game.U, this.object3d);
    game.scene.add(this.object3d);
    const s = CONFIG.world.playerSpawn;
    this.respawn(s.x, s.z);
    this.dragonMount?.spawnForLevel?.();
  }

  // ------------------------------------------------------------------ contract
  get alive() {
    return this.state !== 'dead' && this.hp > 0;
  }

  /** RMB held and able to block (a blue-tell guard-stagger keeps the guard up). */
  get blocking() {
    return this.state === 'block' || (this.state === 'parry' && this.rmb.held);
  }

  /** Clip time for the animator: attacks run on their own clock (a held light pauses at the coil). */
  get animT() {
    return this.atk && (this.state === 'attack' || this.state === 'heavy') ? this.atk.t : this.stateT;
  }

  /** True while the blade is cutting (a light / heavy swing's active frames): bullets.js cuts bullets on it. */
  isSwinging() {
    const a = this.atk;
    if (!a || a.pending || !a.def || (this.state !== 'attack' && this.state !== 'heavy')) return false;
    return a.t >= a.def.windup && a.t <= a.def.windup + a.def.active + 0.04;
  }

  /** What the animator's flurry clip reads (flurry.js `anim`). */
  get flurryAnim() {
    return this.flurry.anim;
  }

  isInvulnerable() {
    if (!this.alive) return true;
    if (this.state === 'plunge' || this.state === 'flurry') return true; // the whole move (takeHit ignores hits in it)
    if (this.state === 'lock') return true; // blades locked
    if (this.iframeT > 0) return true; // Ghostep / the plunge's landing
    if (this.state === 'roll') {
      const R = this.rollBack ? TUNE.backstep : TUNE.roll;
      return this.stateT >= R.iframes[0] && this.stateT <= R.iframes[1];
    }
    if (this.state === 'knockdown') return this.stateT >= TUNE.knockdownDur - TUNE.getUpIframes;
    return false;
  }

  /**
   * Resolve an incoming hit (docs/COMBAT.md), in order: ignored → perfect dodge (the plunge, or
   * the Ghostep) → i-frames → parry → block / guard break → hit. Returns a RESULT value.
   * `hit.plunge === false` (hazards) keeps a perfect dodge from turning into the plunge.
   */
  takeHit(hit = {}) {
    hit = hit && typeof hit === 'object' ? hit : {};
    const hp0 = this.hp, was = this.alive;
    const r = this._takeHit(hit);
    // every blow he answers is announced (the move telemetry, game/telemetry.js): what it was, how
    // it was answered and what it cost. `stream`: a contact tick (breath, burning ground), not a blow
    if (r !== RESULT.IGNORED && was) {
      this._emit('combat:answer', {
        attack: typeof hit.attack === 'string' && hit.attack ? hit.attack : String(hit.kind ?? 'blow'),
        tell: tellOf(hit.tell),
        result: r, damage: Math.max(0, fin(hp0) - fin(this.hp)), dead: !this.alive,
        stream: !hit.bullet && !hit.steel && !(fin(hit.knockback, 0) > 0) && !hit.knockdown && fin(hit.damage, 0) <= 8,
        perfect: r === RESULT.PARRIED && !!this.deflect?.perfect,
      });
    }
    return r;
  }

  _takeHit(hit) {
    if (!this.alive) return RESULT.IGNORED;
    const g = this.game;
    if (g.state === 'victory' || g.state === 'title') return RESULT.IGNORED;
    if (g.mp?.isPvp && g.mp.localShieldT > 0) return RESULT.IGNORED; // brief respawn shield
    if (this.state === 'plunge' || this.state === 'flurry') return RESULT.IGNORED; // in the air / on the head / between two blinks: out of reach
    if (this.state === 'lock') return RESULT.IGNORED; // blades locked: the push decides it
    // a blow takes him off the broom (the flight's own guard, before the reaction sets its state)
    if (this.state === 'fly') this.flight?.cancel?.('hit');
    // ... and out of the saddle (the horse sets him down beside it; no blow lands on the horse)
    if (this.state === 'ride') this.horse?.cancel?.('hit');
    if (this.state === 'dragonRide' && !this.dragonMount?.airborne) this.dragonMount?.cancel?.('hit');
    const kind = typeof hit.kind === 'string' ? hit.kind : 'hit';
    const tell = tellOf(hit.tell);
    const def = tellDefaults(tell);
    const parryable = typeof hit.parryable === 'boolean' ? hit.parryable : def.parryable;
    const blockable = typeof hit.blockable === 'boolean' ? hit.blockable : def.blockable;
    const attack = hit.attack ?? null;
    const attacker = hit.attacker && typeof hit.attacker === 'object' ? hit.attacker : null;

    // (a) mikiri: a perilous thrust (hit.mikiri) met by a roll INTO the attacker, started at most
    // TUNE.mikiriWindow before the impact: the hero steps on the blade (attacker.onMikiri)
    if (hit.mikiri && attacker && this.state === 'roll' && !this.rollBack && this.stateT <= TUNE.mikiriWindow && this._rollToward(attacker)) {
      this._mikiri(attacker, attack);
      return RESULT.PERFECT;
    }
    // (b) perfect dodge: the roll started within the window before this impact → the plunge (or the
    // Ghostep). A stream (breath) ticks every 0.15 s, so it only counts when dodging INTO it, not
    // rolling out of it.
    const streamTick = !(fin(hit.knockback, 0) > 0) && !hit.knockdown;
    if (hit.perfect !== false && this.state === 'roll' && this.stateT <= DEFENSE.perfectDodgeWindow && !(streamTick && this.chipGuard > 0)) {
      this._perfectDodge(attacker, attack, tell, hit.plunge !== false);
      return RESULT.PERFECT;
    }
    // (c) i-frames: one event per roll / get-up per attack (a breath stream ticks many times)
    if (this.isInvulnerable()) {
      const key = `${kind}|${typeof attack === 'string' ? attack : ''}`;
      if (this.dodgeN !== this.enterN || this.dodgeKey !== key) {
        this.dodgeN = this.enterN;
        this.dodgeKey = key;
        this._emit('player:dodge', { kind });
      }
      return RESULT.DODGED;
    }

    const ward = this.game.spells?.ward;
    const wardK = ward && fin(ward.t, 0) > 0 ? 1 - clamp(fin(ward.reduce, 0), 0, 0.9) : 1;
    const dmg = Math.max(0, fin(hit.damage, 0)) * wardK;
    const kb = clamp(fin(hit.knockback, 0), 0, 14);
    const burn = clamp(fin(hit.burn, 0), 0, 15);
    const knockdown = !!hit.knockdown;
    const chip = kb <= 0 && !knockdown; // contact damage streams (breath)

    // push direction: away from the source (fallback: backwards)
    const p = this.position;
    let nx = -Math.sin(this.yaw), nz = -Math.cos(this.yaw);
    const fx = fin(hit.from?.x, NaN), fz = fin(hit.from?.z, NaN);
    const hasFrom = Number.isFinite(fx) && Number.isFinite(fz);
    const ap = attacker?.position;
    const hasAtk = !!ap && Number.isFinite(ap.x) && Number.isFinite(ap.z);
    const sx = hasFrom ? fx : hasAtk ? ap.x : NaN, sz = hasFrom ? fz : hasAtk ? ap.z : NaN;
    const hasSrc = Number.isFinite(sx) && Number.isFinite(sz);
    if (hasSrc) {
      const dx = p.x - sx, dz = p.z - sz;
      const l = Math.hypot(dx, dz);
      if (l > 1e-3) {
        nx = dx / l;
        nz = dz / l;
      }
    }

    // (c2) a BLACK (charged) blow met on a raised guard or a parry press (ADR-118): it is stopped and
    // deals nothing, but the whole guard meter is gone and the guard is knocked open (GUARD.black)
    if (tell === TELL.BLACK && !parryable && !blockable) {
      const arc = (a) => hit.around || this._inArc(a, hasFrom, fx, fz, hasAtk ? ap : null);
      const pressed = this._canGuard() && this.time - this.rmb.parryT <= DEFENSE.parryWindow && arc(DEFENSE.parryArc);
      if (pressed || (this.blocking && arc(DEFENSE.blockArc))) {
        this._guardOpen(attack, nx, nz, true);
        return RESULT.BLOCKED;
      }
    }
    // (d) parry: RMB pressed shortly before impact, attacker in the front arc; pressed within
    // perfectParryWindow it is a perfect parry (computed for every parry; only bullets consume it)
    if (
      parryable &&
      this._canGuard() &&
      this.time - this.rmb.parryT <= DEFENSE.parryWindow &&
      (hit.around || this._inArc(DEFENSE.parryArc, hasFrom, fx, fz, hasAtk ? ap : null))
    ) {
      const perfect = this.time - this.rmb.parryT <= DEFENSE.perfectParryWindow;
      this._parry(tell, attack, hasSrc ? sx : NaN, hasSrc ? sz : NaN, !!hit.light, perfect, hit);
      return RESULT.PARRIED;
    }
    // (d2) the trade clash: a blade's blow that arrives in the hero's own cut meets it
    if (hit.steel && parryable && attacker && this._cutting() && this._inArc(DEFENSE.parryArc, hasFrom, fx, fz, hasAtk ? ap : null)) {
      this._trade(attacker, { tell, attack, last: hit.last !== false, late: true });
      return RESULT.CLASHED;
    }
    // (e) block / (f) guard break
    // (`hit.around`: a foe's flurry comes from every side in turn: a raised guard meets it from any)
    if (this.blocking && (hit.around || this._inArc(DEFENSE.blockArc, hasFrom, fx, fz, hasAtk ? ap : null))) {
      if (blockable) {
        this._block(dmg, tell, attack, chip, nx, nz);
        return RESULT.BLOCKED;
      }
      this._streakEnd();
      this._guardBreak(dmg, kind, burn, kb, attack, nx, nz, hasSrc);
      return RESULT.HIT;
    }

    // (g) plain hit
    const guarded = chip && this.chipGuard > 0;
    if (chip) this.chipGuard = TUNE.chipGuard;
    this._streakEnd(); // hurt: the streak of perfect dodges is over
    if (!chip) this.guardWait = Math.max(this.guardWait, GUARD.regenDelay);
    this._damage(dmg);
    if (burn > 0) this.burnT = Math.max(this.burnT, burn);
    this.flash = 1;
    const big = knockdown || dmg >= 25;
    this.getChestPos(this._v, true);
    this.fx.hurt(this._v.x, this._v.y, this._v.z, nx, nz, big);
    this._emit('player:hurt', { damage: dmg, kind, hp: this.hp });

    if (this.hp <= 0) {
      this._setKb(nx, nz, kb);
      this._die();
      g.shake?.(0.5);
      this._hitstop(0.12);
      return RESULT.HIT;
    }
    g.shake?.(guarded ? 0.06 : clamp(0.3 + dmg * 0.008, 0.3, 0.6));
    if (!guarded) this._hitstop(big ? TUNE.hurtStopBig : TUNE.hurtStop, 0.02);

    // struck in the middle of a move (a swing, the charge, a roll) the reaction fades in over a
    // little longer: the pose it leaves is far from the flinch, and 3 frames threw the blade over a
    // metre in one of them
    const hot = this._midMove();
    if (knockdown) {
      if (this.state !== 'knockdown') {
        this._interrupt();
        this._fallFrom(nx, nz, hasSrc);
        this._setKb(nx, nz, Math.max(kb, 1.2));
        this._enter('knockdown', 'knockdown', hot ? 0.1 : 0.06);
      }
    } else if (kb > 0 || (dmg >= TUNE.minStaggerDamage && !guarded)) {
      if (this.state !== 'knockdown' && this.state !== 'guardBreak') {
        this._interrupt();
        // the way the blow drives him, in his own axes: the flinch gives that way
        const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
        this.hitPush.x = nx * cy - nz * sy;
        this.hitPush.z = nx * sy + nz * cy;
        this._setKb(nx, nz, Math.max(kb, TUNE.defaultPush));
        this._enter('stagger', 'stagger', hot ? 0.1 : 0.05);
      }
    }
    return RESULT.HIT;
  }

  /** In the middle of a move whose pose is far from a reaction's (not standing or running). */
  _midMove() {
    const s = this.state;
    return s !== 'idle' && s !== 'run' && s !== 'sprint' && s !== 'stagger';
  }

  /** A knockdown falls AWAY from the blow: on his back when it came from the front or a side, on
   *  his front when it came from behind (ADR-083: he used to turn round to face it in one frame,
   *  whatever side it came from). The facing eases square to the blow as he falls (_tickKnockdown). */
  _fallFrom(nx, nz, hasSrc) {
    if (!hasSrc) {
      this.kdProne = false;
      this.kdYaw = this.yaw;
      return;
    }
    const toAtk = Math.atan2(-nx, -nz);
    this.kdProne = Math.cos(wrapAngle(toAtk - this.yaw)) < -0.25; // it came from behind him
    this.kdYaw = this.kdProne ? wrapAngle(toAtk + Math.PI) : toAtk;
  }

  /** Chest point, world space. Unleaned (where the body really is) unless `visual` (FX anchors). */
  getChestPos(out, visual = false) {
    out = out || new THREE.Vector3();
    this.rig.chest.getWorldPosition(out);
    if (!visual) this.unlean(out);
    out.y += 0.1;
    if (!Number.isFinite(out.x + out.y + out.z)) out.set(this.position.x, 1.3, this.position.z);
    return out;
  }

  /** Lean away from the camera: LEAN.frac × its pitch below the horizon (model.js LEAN). */
  _updateLean() {
    const L = this.lean, cam = this.game.camera;
    if (!L) return;
    L.k = 0;
    if (!cam?.matrixWorld) return;
    const e = cam.matrixWorld.elements;
    const fx = -e[8], fy = -e[9], fz = -e[10];
    const h = Math.hypot(fx, fz);
    if (!(h > 1e-3) || !Number.isFinite(fy)) return;
    const a = Math.min(LEAN.max, Math.max(0, LEAN.frac * Math.atan2(-fy, h)));
    L.k = Math.tan(a);
    L.dx = fx / h;
    L.dz = fz / h;
  }

  /** World point on the drawn body (leaned, drawScale) → the same point on the upright 1.85 m
   *  gameplay body. */
  unlean(v) {
    const L = this.lean, p = this.position;
    const k = L?.k || 0;
    let x = v.x - p.x, y = v.y - p.y, z = v.z - p.z;
    x -= k * L.dx * y;
    z -= k * L.dz * y;
    const S = this.drawScale;
    v.set(p.x + x / S, p.y + y / S, p.z + z / S);
    return v;
  }

  /** Point on the upright gameplay body → where it is drawn (leaned, drawScale): the name tag. */
  leanPoint(v) {
    const L = this.lean, p = this.position;
    const k = L?.k || 0;
    const S = this.drawScale;
    const x = (v.x - p.x) * S, y = (v.y - p.y) * S, z = (v.z - p.z) * S;
    v.set(p.x + x + k * (L?.dx || 0) * y, p.y + y, p.z + z + k * (L?.dz || 0) * y);
    return v;
  }

  respawn(x, z) {
    const s = CONFIG.world.playerSpawn;
    this.position.set(fin(x, s.x), 0, fin(z, s.z));
    this.yaw = Math.PI;
    this.object3d.rotation.y = this.yaw;
    this.hp = this.maxHp;
    this.flasks = this.maxFlasks;
    this.state = 'idle';
    this.stateT = 0;
    this.onceMask = 0;
    this.vel.x = this.vel.z = 0;
    this.want.x = this.want.z = 0;
    this.kb.x = this.kb.z = 0;
    this.groundVel.x = this.groundVel.z = 0;
    this.atk = null;
    this.bladeLock = null;
    this.kdProne = false;
    this.deadDown = false;
    this.downFrom = 0;
    this.rollBack = false;
    this.healApplied = false;
    this.buf.action = null;
    this.hb.held = false;
    this.hb.t = 0;
    this.rmb.held = false;
    this.rmb.edge = false;
    this.rmb.upT = -Infinity;
    this.rmb.parryT = -Infinity;
    this.rmb.chain = false; // a deflect's instant re-arm doesn't survive a respawn / reset
    this.chord.atkT = -Infinity;
    this.chord.heavyT = -Infinity;
    this.chargeK = 0;
    this.chargeFull = false;
    this.releaseK = 0;
    this.recoil = 0;
    this.blockStunT = 0;
    this.blockEvt.t = -Infinity;
    this.blockEvt.attack = null;
    this.blockEvt.stream = false;
    this.blockEvt.acc = 0;
    this.critTimer = 0;
    this.iframeT = 0;
    this.slowmoPending = 0;
    this.assist.target = null;
    this.assist.t = 0;
    this.ghostFx = 0;
    this.pl.att = null;
    this.pl.phase = PL.VANISH;
    this.streak = 0;
    this.streakT = 0;
    this.guard = this.maxGuard;
    this.guardWait = 0;
    this.riposte.att = null;
    this.flurry.clear();
    this.tradeT = -Infinity;
    this.quickUntil = -Infinity;
    this.deflect.n = 0;
    this.deflect.t = -Infinity;
    this.deflect.perfect = false;
    this.guardHold = 0;
    this.flash = 0;
    this.bladeFlare = 0;
    this.burnGlow = 0;
    this.chipGuard = 0;
    this.dodgeN = -1;
    this.diedEmitted = false;
    this._clearBurn();
    if (this.healLight) {
      this.healLight.kill?.();
      this.healLight = null;
    }
    this._setLock(false);
    this.anim.reset();
    this.fx.reset();
    this.sweep.valid = false;
    this.horse?.reset?.(); // Dev Vault horse goes back to its point (it never moves the hero)
    if (this.dragonMount?.active) this.dragonMount.forceDismount();
    else if (this.dragonMount?.enabled) this.dragonMount.spawnForLevel();
    this._updateMaterials(0);
    this.game.world?.setPusher?.(0, this.position.x, 0, this.position.z, TUNE.pusher);
  }

  /** The equipped gear: slot → item id or null (gear/index.js SLOTS). */
  get loadout() {
    return this.rig.loadout;
  }

  /** Put item `id` (or null: take it off) in `slot`. See setLoadout. */
  equip(slot, id) {
    return this.setLoadout({ ...this.rig.loadout, [slot]: id ?? null });
  }

  /**
   * Wear `loadout` (slot → gear item id or null; gear/README.md): the outfit and the weapon are
   * rebuilt from their items and swapped in under the same root, so `object3d` / `position` stay
   * the objects everything else holds. The animator is rebuilt with the new cloth (its pose restarts
   * from the ready stance: equip out of combat). Throws on an unknown item id or an item in the
   * wrong slot, before anything is changed. Build-time cost (allocates): never call it per frame.
   */
  setLoadout(loadout) {
    // a build rewrites the SHARED per-part ink for every rig on the page (model.js
    // createHeroMaterials): put back what was there (a boss's own, e.g. the Lord's red part 19), even
    // if the build throws
    const U = this.game.U, saved = PART_UNIFORMS.map((k) => U[k]?.value?.map((v) => v.clone()) ?? null);
    let rig;
    try {
      rig = buildHero(U, loadout);
    } finally {
      saved.forEach((a, i) => a && U[PART_UNIFORMS[i]].value.forEach((v, j) => a[j] && v.copy(a[j])));
    }
    tintHero(rig.materials, HERO_LOOKS[this.look]?.tint);
    const root = this.object3d, old = this.rig;
    this.batch?.dispose(); // the old rig's rigid batches (their bone slots are reused below)
    for (const c of [...root.children]) root.remove(c);
    for (const c of [...rig.root.children]) root.add(c);
    rig.root = root;
    old.body?.traverse((o) => {
      if (o.isMesh) o.geometry?.dispose();
    });
    for (const m of old.mats) m.dispose();
    this.rig = rig;
    const onFootstep = this.anim.onFootstep;
    this.anim = new HeroAnimator(rig, this, null, { freeHand: true });
    this.anim.onFootstep = onFootstep;
    this.fx.rig = rig;
    this.sweep.sword = rig.sword;
    this.sweep.valid = false;
    markCaster(root);
    this.batch = batchRigid(this.game.U, root);
    this._updateMaterials(0);
    root.updateMatrixWorld(true);
    return rig.loadout;
  }

  /** Wear outfit option `id` (gear/looks.js): its loadout (the equipped weapon kept) and its colours.
   *  Throws on an unknown id and changes nothing. Build-time cost (setLoadout). */
  setLook(id) {
    const L = getLook(id);
    if (!L) throw new Error(`no hero look "${id}" (${LOOK_IDS.join(', ')})`);
    const prev = this.look;
    this.look = L.id;
    try {
      return this.setLoadout({ ...L.loadout, weapon: this.rig.loadout.weapon });
    } catch (e) {
      this.look = prev;
      throw e;
    }
  }

  /** Off the ground on the broom (flow / HUD read this; game/flow.js holds encounters while it is true). */
  get airborne() {
    return this.state === 'fly' && this.position.y > 0.1;
  }

  /** In the saddle of the horse or compact rideable dragon. */
  get mounted() {
    return this.state === 'ride' || this.state === 'dragonRide';
  }

  restAtBonfire() {
    if (!this.alive) return;
    this.flight?.cancel?.('rest');
    this.horse?.cancel?.('rest');
    this.dragonMount?.cancel?.('rest');
    this.hp = this.maxHp;
    this.guard = this.maxGuard;
    this.guardWait = 0;
    this.flasks = this.maxFlasks;
    this.buf.action = null;
    this.critTimer = 0;
    this._clearBurn();
    this._setLock(false);
  }

  update(dt) {
    dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    const g = this.game;
    this.time += dt;
    // the horse (entities/horse/horse.js) writes his position and yaw through the ride; when he is
    // not riding it idles, breathes and offers the mount prompt. It must run before the input read so
    // a mount / dismount starts on this frame's edge.
    this.horse?.update(dt);
    this.dragonMount?.update(dt);
    const control = this.alive && CONTROL.has(g.state);
    // skip input on the first controllable frame (the click that dismissed a menu)
    this._readInput(control && this.control, dt);
    this.control = control;
    if (this.buf.action && this.time - this.buf.t > TUNE.buffer) this.buf.action = null;
    if (this.chipGuard > 0) this.chipGuard -= dt;
    if (this.critTimer > 0) this.critTimer = Math.max(0, this.critTimer - dt);
    if (this.iframeT > 0) this.iframeT = Math.max(0, this.iframeT - dt);
    if (this.assist.t > 0) this.assist.t -= dt;
    if (this.stanceShiftT > 0) this.stanceShiftT = Math.max(0, this.stanceShiftT - dt);
    if (this.castFormT > 0) {
      this.castFormT = Math.max(0, this.castFormT - dt);
      if (this.castFormT === 0) this.castForm = 0;
    }
    // the guard meter refills by itself, whatever he is doing (GUARD)
    if (this.guardWait > 0) this.guardWait -= dt;
    else if (this.guard < this.maxGuard && this.alive) this.guard = Math.min(this.maxGuard, this.guard + GUARD.regenRate * dt);
    if (this.streak > 0 && DEFENSE.flurry.keepStreak > 0) {
      this.streakT += dt;
      if (this.streakT > DEFENSE.flurry.keepStreak) this._streakEnd();
    }
    if (this.slowmoPending > 0 && !(fin(g.hitstopTimer) > 0)) this._slowmo(this.slowmoPending);
    this.recoil = Math.max(0, this.recoil - dt * 5);
    // between parries in rhythm the guard stays up (anim.js holds the block's arms and blade)
    const GL = TUNE.guardLinger, since = this.time - this.deflect.t;
    this.guardHold = this.alive ? 1 - smoothstep(GL[0], GL[1], since) : 0;
    this._updateLock();

    this.stateT += dt;
    this._tickRiposte(dt);
    if (this.hp <= 0 && this.state !== 'dead') this._die(); // hp zeroed from outside: never stuck half-dead
    // RMB press: raise the guard from anything that can guard (cancels windups, recoveries, a charge
    // or a held light). Pressed mid-swing / mid-roll, the request waits while RMB stays held, so the
    // guard comes up the moment it can instead of only at the end of the recovery.
    const Rb = this.rmb;
    if (Rb.edge && this.state !== 'block' && this.state !== 'parry' && this._canGuard()) {
      // the guard spends the held heavy press, otherwise _tickBlock would re-enter the charge at once
      if (this.state === 'charge' || this.atk?.pending) this.hb.held = false;
      this._startBlock();
    }
    if (!Rb.held || this.state === 'block' || this.state === 'parry') Rb.edge = false;
    this._tick(dt);
    // (a hit or a death can take him off the broom; he is never left standing in the air)
    if (this.state !== 'fly' && this.flight?.phase !== 'idle') this.flight.cancel('state');
    this._integrate(dt);
    this._updateBurn(dt);

    this.yaw = wrapAngle(fin(this.yaw, Math.PI));
    this.object3d.rotation.y = this.yaw;
    this._updateLean();
    // the animator poses the plain upright body; the drawn one (lean, drawScale) is applied after
    this.lean.on = false;
    // (the flurry runs on real time while the world is held: so do his pose and his cloth)
    this.anim.update(this.state === 'flurry' ? this.flurry.animDt : dt);
    this.lean.on = true;
    this.object3d.updateMatrixWorld(true);
    this._combat();
    this._updateFx(dt);
    this._updateMaterials(dt);

    const st = this.state;
    const r = st === 'roll' ? TUNE.pusherRoll : st === 'knockdown' || st === 'dead' || st === 'guardBreak' ? TUNE.pusherDown : TUNE.pusher;
    // (in the air the pusher's height lifts it off the grass: world.setPusher ignores y > 1.5)
    g.world?.setPusher?.(0, this.position.x, st === 'plunge' || st === 'flurry' || st === 'fly' ? fin(this.position.y) : 0, this.position.z, r);
    if (st === 'plunge') this._plungeCamera();
    else if (st === 'flurry') this.flurry.camera();
  }

  /** Ask the camera to keep the hero and the head on screen through the plunge (core/cameraRig). */
  _plungeCamera() {
    const rig = this.game.cameraRig, pl = this.pl, p = this.position;
    if (typeof rig?.keep !== 'function') return;
    rig.keep(p.x, p.y + 1.1, p.z, 1.7, true);
    rig.keep(pl.pt.x, pl.pt.y - 0.9, pl.pt.z, 2.2, true);
    if (pl.phase === PL.FLIP) rig.keep(pl.land.x, 0.9, pl.land.z, 1.4, true);
  }

  // ------------------------------------------------------------------ input + lock-on
  _readInput(control, dt) {
    const I = this.intent, inp = this.game.input, L = this.hb, Rb = this.rmb; // (L: the heavy button)
    if (!control || !inp) {
      I.x = I.z = I.len = 0;
      I.sprint = false;
      L.held = false;
      Rb.held = false;
      Rb.edge = false;
      this.chord.atkT = -Infinity;
      this.chord.heavyT = -Infinity;
      return;
    }
    // astride the horse: horse.js reads the reins itself; none of the hero's own combat actions are
    // read from the saddle, so Space / Shift / LMB never fire a dodge, a sprint or a swing
    if (this.state === 'ride' || this.state === 'dragonRide') {
      I.x = I.z = I.len = 0;
      I.sprint = false;
      L.held = false;
      Rb.held = false;
      Rb.edge = false;
      this.chord.atkT = -Infinity;
      this.chord.heavyT = -Infinity;
      return;
    }
    const m = inp.moveAxis();
    I.x = fin(m?.x);
    I.z = -fin(m?.y); // W = north = −Z
    I.len = Math.hypot(I.x, I.z);
    I.sprint = inp.act('sprint');
    // the broom (flight.js): riding it, the stick flies and Space / Shift climb / sink; V lands. No
    // attacks, guard or casts are read while airborne (they would fire the moment he landed) — the
    // Lab's "cast on broom" (debug.castWhileFlying) reads the spells and arts in the air, and they
    // fire from the saddle (see _tickFlyCast)
    if (this.state === 'fly') {
      if (inp.actPressed('mount')) this.flight.requestLand();
      if (inp.actPressed('teleport')) this.game.teleport?.use?.();
      if (this.debug.castWhileFlying) this._readCast(inp);
      return;
    }
    if (inp.actPressed('mount')) this.flight?.requestMount?.();
    // G summons/mounts the compact obsidian-emerald dragon (default public mount on every map).
    if (inp.pressed?.('KeyG') && isDragonMountOn() && this.dragonMount?.toggleMount?.()) return;
    // E beside the perched dragon or Dev Vault horse mounts it; bonfire rest keeps its own E.
    if (inp.actPressed('interact') && (this.dragonMount?.tryMount?.() || this.horse?.tryMount?.())) return;
    if (inp.actPressed('teleport')) this.game.teleport?.use?.();
    if (inp.actPressed('dodge')) this._buffer('roll');
    if (inp.actPressed('flask')) this._buffer('heal');
    if (inp.actPressed('lockOn')) this._toggleLock();
    // the wizard's tools: swap the wand / staff, and the five spells (phase 1C; bindings.js)
    if (inp.actPressed('swap')) this.switchWeapon();
    // Q cycles Breathing Style ONLY when enabled in the Dev Vault (and never while riding!)
    if (inp.pressed?.('KeyQ') && this.state !== 'ride' && isDevFeatureOn('enableBreathingStyles')) this.cycleStance(1);
    this._readCast(inp);

    // LMB + RMB chord: pressed together (same frame or within CHORD_WINDOW) the two cast Avada
    // Kedavra instead of a light / heavy swing. Either button alone keeps its own attack.
    const CH = this.chord, CHORD_WINDOW = 0.05;
    const aPress = inp.actPressed('attack'), hPress = inp.actPressed('heavy');
    if (aPress) CH.atkT = this.time;
    if (hPress) CH.heavyT = this.time;
    const chord = (aPress && this.time - CH.heavyT <= CHORD_WINDOW) || (hPress && this.time - CH.atkT <= CHORD_WINDOW);
    if (chord) {
      CH.atkT = -Infinity;
      CH.heavyT = -Infinity;
      // drop any light / heavy press from the earlier half of the chord
      this.buf.action = null;
      L.held = false;
      L.t = 0;
      const sp = this.game.spells;
      const canCast = ['idle', 'run', 'sprint', 'attack', 'heavy', 'charge', 'block', 'parry', 'cast'].includes(this.state);
      if (this.alive && canCast && sp?.ready?.('avada')) this._startCast('avada');
      else if (sp?.def?.('avada')) sp.fail?.('avada', sp.ready?.('avada') ? 'busy' : 'cooldown');
    } else {
      // attack (LMB / R1 / ATTACK): a press starts a light attack at once. heavy (RMB / R2 / HEAVY): a
      // press starts the chain's heavy branch (combat.js heavyAfter); held past CHARGE.hold it is the
      // charge, the dashing cleave (ADR-115)
      if (inp.actPressed('attack')) this._buffer('light');
      if (inp.actPressed('heavy')) {
        if (isCasterLook(this.look)) {
          // Wizard / Witch: heavy is a free-cast surge (Arcane Wave), never a held sword charge
          L.held = false;
          L.t = 0;
          this._buffer('heavy');
        } else {
          L.held = true;
          L.t = 0;
          this._buffer('heavy');
        }
      } else if (L.held) {
        L.t += dt;
      }
      if (L.held && (!inp.act('heavy') || L.t >= CHARGE.maxHold)) L.held = false; // released (or auto-release)
    }

    // block (RMB): hold = block; a press counts as a parry attempt only after a full re-arm (anti-mash). A
    // successful deflect re-arms at once (Rb.chain): the next press counts as soon as RMB was released,
    // so a string can be deflected hit after hit even with the guard held between blows; whiffed
    // presses keep the re-arm, so mashing still fails.
    if (inp.actPressed('block')) {
      if (Rb.chain || this.time - Rb.upT >= DEFENSE.parryRearm) Rb.parryT = this.time;
      Rb.chain = false;
      Rb.held = true;
      Rb.edge = true;
    }
    if (Rb.held && !inp.act('block')) {
      Rb.held = false;
      Rb.upT = this.time;
    } else if (!Rb.held && inp.act('block')) {
      Rb.held = true; // held through a pause / menu / respawn: guard again, but no parry attempt
    }
  }

  /** The spell keys (1–5) and the arts' (Z and 6 7 8 9 0 -): the ready one waits in the cast buffer,
   *  a cooling one reports its fail. Read on foot, and in the saddle with debug.castWhileFlying. */
  _readCast(inp) {
    for (const [action, id] of SPELL_ACTIONS) {
      if (!inp.actPressed(action)) continue;
      const sp = this.game.spells;
      if (sp?.ready?.(id)) {
        this.buf.spell = id;
        this.buf.spellT = this.time;
      } else {
        sp?.fail?.(id, 'cooldown');
      }
    }
    // the two bosses' arts (bossArts.js): Z switches the school, 6 7 8 9 0 - cast its six
    if (inp.actPressed('school')) this.game.spells?.cycleSchool?.();
    for (let i = 0; i < 6; i++) {
      if (!inp.actPressed(`art${i + 1}`)) continue;
      const sp = this.game.spells;
      const id = sp?.artAt?.(i);
      if (!id) continue;
      if (sp.ready(id)) {
        this.buf.spell = id;
        this.buf.spellT = this.time;
      } else {
        sp.fail?.(id, 'cooldown');
      }
    }
  }

  _buffer(action) {
    this.buf.action = action;
    this.buf.t = this.time;
  }

  _dragonTargetable(d) {
    return !!d && typeof d.isTargetable === 'function' && typeof d.lockPoint === 'function' && !!d.isTargetable();
  }

  _toggleLock() {
    if (this.lockOn) {
      this._setLock(false);
      return;
    }
    const d = this.game.dragon;
    if (!this._dragonTargetable(d)) return;
    d.lockPoint(this._lock);
    const dist = Math.hypot(this._lock.x - this.position.x, this._lock.z - this.position.z);
    if (dist <= TUNE.lockRange) this._setLock(true);
  }

  _updateLock() {
    if (!this.lockOn) return;
    const d = this.game.dragon;
    if (!this._dragonTargetable(d)) {
      this._setLock(false);
      return;
    }
    d.lockPoint(this._lock);
    const dist = Math.hypot(this._lock.x - this.position.x, this._lock.z - this.position.z);
    if (!(dist <= TUNE.lockBreak)) this._setLock(false);
  }

  _setLock(on) {
    on = !!on;
    if (this.lockOn === on) return;
    this.lockOn = on;
    this._emit('player:lockOn', { on });
  }

  /** Yaw toward the lock target, else the Ghostep target for a moment, else the mouse. */
  _aimYaw(fallback) {
    if (!this.control) return fallback;
    const p = this.position;
    if (this.lockOn) {
      const d = this.game.dragon;
      if (d && typeof d.lockPoint === 'function') {
        d.lockPoint(this._lock);
        const dx = this._lock.x - p.x, dz = this._lock.z - p.z;
        if (Number.isFinite(dx + dz) && dx * dx + dz * dz > 1e-4) return Math.atan2(dx, dz);
      }
    }
    if (this.assist.t > 0) {
      const tg = this.assist.target;
      const tp = typeof tg?.lockPoint === 'function' ? tg.lockPoint(this._lock) : tg?.position;
      if (tp) {
        const dx = tp.x - p.x, dz = tp.z - p.z;
        if (Number.isFinite(dx + dz) && dx * dx + dz * dz > 1e-4 && dx * dx + dz * dz < 144) return Math.atan2(dx, dz);
      }
    }
    const mg = this.game.mouseGround;
    if (mg) {
      const dx = mg.x - p.x, dz = mg.z - p.z;
      if (Number.isFinite(dx + dz) && dx * dx + dz * dz > 0.09) return Math.atan2(dx, dz);
    }
    return fallback;
  }

  /** Can a guard (block / parry) be raised right now? Not mid-roll, drinking or down; a swing is
   *  cancelled by it at once. */
  _canGuard() {
    switch (this.state) {
      case 'idle':
      case 'run':
      case 'sprint':
      case 'block':
      case 'parry':
      case 'charge':
      case 'ghostep':
        return true;
      case 'bounce':
        return true;
      case 'attack':
      case 'heavy':
        // any point of a swing: its windup, the cut itself, the recovery (not the execution's thrust)
        return !this.atk?.exec;
      default:
        return false;
    }
  }

  /** Is the blow's source (attacker body or impact origin) inside the front cone `arc`? */
  _inArc(arc, hasFrom, fx, fz, ap) {
    const p = this.position, half = arc * 0.5;
    let any = false;
    if (ap) {
      any = true;
      if (Math.hypot(ap.x - p.x, ap.z - p.z) < 0.3) return true;
      if (facingDelta(this.yaw, p.x, p.z, ap.x, ap.z) <= half) return true;
    }
    if (hasFrom) {
      any = true;
      if (Math.hypot(fx - p.x, fz - p.z) < 0.3) return true;
      if (facingDelta(this.yaw, p.x, p.z, fx, fz) <= half) return true;
    }
    return !any; // no direction known: give the defender the benefit of the doubt
  }

  // ------------------------------------------------------------------ state machine
  _enter(state, animKey, blend, easeOut = false) {
    this.state = state;
    this.stateT = 0;
    this.onceMask = 0;
    this.enterN++;
    if (state === 'stagger') this.staggerLen = TUNE.staggerDur; // (_guardOpen sets its own after)
    this.anim.play(animKey, blend, easeOut);
  }

  _toLoco(blend = 0.16) {
    this.atk = null;
    // (a cast in the saddle ends with the ride: the broom's cast clock never outlives the state)
    this.castId = null;
    this.castFired = false;
    this.castT = 0;
    this._enter('idle', 'loco', blend);
  }

  /** Drop the current action (hit reactions). */
  _interrupt() {
    this.atk = null;
    this.buf.action = null; // inputs mashed before the hit don't fire after the flinch
    this.buf.spell = null;
    this.castId = null;
    this.castFired = false;
    this.chargeK = 0;
    this.blockStunT = 0;
  }

  _once(bit) {
    if (this.onceMask & bit) return false;
    this.onceMask |= bit;
    return true;
  }

  _tick(dt) {
    switch (this.state) {
      case 'idle':
      case 'run':
      case 'sprint':
        this._tickLoco(dt);
        break;
      case 'block':
        this._tickBlock(dt);
        break;
      case 'parry':
        this._tickParry();
        break;
      case 'charge':
        this._tickCharge(dt);
        break;
      case 'roll':
        this._tickRoll();
        break;
      case 'attack':
      case 'heavy':
        this._tickAttack(dt);
        break;
      case 'heal':
        this._tickHeal(dt);
        break;
      case 'cast':
        this._tickCast(dt);
        break;
      case 'ghostep':
        this._tickGhostep();
        break;
      case 'lock':
        this._tickLock(dt);
        break;
      case 'mikiri':
        this._tickMikiri();
        break;
      case 'bounce':
        this._tickBounce();
        break;
      case 'plunge':
        this._tickPlunge(dt);
        break;
      case 'fly': // the broom (flight.js): it writes his position; no walking
        this.flight.tick(dt);
        // the Lab's "cast on broom": a buffered spell / art fires without leaving the saddle
        if (this.debug.castWhileFlying) this._tickFlyCast(dt);
        break;
      case 'ride': // the horse (horse.js) already wrote his position and yaw this frame; no walking
      case 'dragonRide': // the rideable dragon (mountDragon.js) writes his position & yaw
        break;
      case 'flurry':
        this.flurry.tick(dt);
        break;
      case 'stagger':
        this.want.x = this.want.z = 0;
        if (this.stateT >= this.staggerLen) this._toLoco(0.14);
        break;
      case 'guardBreak':
        this.want.x = this.want.z = 0;
        if (this.stateT >= TUNE.guardBreakDur) {
          this.kdProne = false; // the guard was broken from the front: onto his back
          this.kdYaw = this.yaw;
          this._enter('knockdown', 'knockdown', 0.1);
        }
        break;
      case 'knockdown':
        this.want.x = this.want.z = 0;
        this._tickKnockdown(dt);
        break;
      case 'dead':
        this.want.x = this.want.z = 0;
        this._tickDead();
        break;
      default:
        this._toLoco();
    }
  }

  /** Start whatever is buffered (or a held charge), if allowed. Returns true if a new action began.
   *  An attack press near a posture-broken wyrm's head is the plunge execution instead. */
  _tryAction(allowRoll = true, allowAttack = true, allowHeal = true) {
    if (allowAttack && this.buf.spell) {
      if (this.time - this.buf.spellT > TUNE.buffer) this.buf.spell = null;
      else {
        const id = this.buf.spell;
        this.buf.spell = null;
        return this._startCast(id);
      }
    }
    if (allowAttack && this.hb.held && this.hb.t >= CHARGE.hold) return this._startCharge();
    const a = this.buf.action;
    if (!a) return false;
    if (a === 'roll' && allowRoll) {
      this.buf.action = null;
      return this._startRoll();
    }
    if ((a === 'light' || a === 'heavy') && allowAttack && isCasterLook(this.look)) {
      // Wizard / Witch: 100% wand combat. LMB is the 3-hit free-cast combo, RMB the heavy Arcane Wave.
      this.buf.action = null;
      return this._wandCast(a);
    }
    if (a === 'light' && allowAttack) {
      this.buf.action = null;
      if (this._tryExecution()) return true;
      // out of a sprint: the bounding slash; out of a forward roll: the low rising cut
      if (this.state === 'sprint' && Math.hypot(fin(this.groundVel.x), fin(this.groundVel.z)) > TUNE.runSpeed * 1.05) return this._startAttack(SPRINT_ATK);
      if (this.state === 'roll' && !this.rollBack) return this._startAttack(ROLL_ATK);
      return this._startAttack(LIGHT[0]);
    }
    // a heavy on its own (out of a sprint or a roll too): the gap-closing thrust, HEAVY[0]
    if (a === 'heavy' && allowAttack) {
      this.buf.action = null;
      if (this._tryExecution()) return true;
      return this._startAttack(HEAVY[0]);
    }
    if (a === 'heal' && allowHeal) {
      this.buf.action = null;
      return this._startHeal();
    }
    return false;
  }

  _tickLoco(dt) {
    if (this._tryAction()) return;
    if (this.rmb.held) {
      this._startBlock();
      return;
    }
    const I = this.intent;
    const moving = I.len > 0.1;
    const sprint = moving && I.sprint;
    this.state = moving ? (sprint ? 'sprint' : 'run') : 'idle';
    const sp = sprint ? TUNE.sprintSpeed : TUNE.runSpeed;
    this.want.x = I.x * sp;
    this.want.z = I.z * sp;
    const moveYaw = moving ? Math.atan2(I.x, I.z) : this.yaw;
    // he faces where he walks (phase 1B, the wizard): the mouse aims attacks, not the walk. A locked
    // target still wins, and standing still he keeps turning toward the cursor as before.
    const target = this.lockOn ? this._aimYaw(moveYaw) : moving ? moveYaw : this._aimYaw(this.yaw);
    this.yaw = dampAngle(this.yaw, target, sprint ? 10 : TUNE.turnRate, dt);
  }

  // --- block / parry -------------------------------------------------
  _startBlock(blend = 0.08) {
    this.atk = null;
    this.chargeK = 0;
    if (this.buf.action === 'light' || this.buf.action === 'heavy') this.buf.action = null;
    this._enter('block', 'block', blend);
    return true;
  }

  _tickBlock(dt) {
    if (this.blockStunT > 0) {
      // guard-stagger after a heavy (blue) blow: rooted, the guard stays up
      this.blockStunT -= dt;
      this.want.x = this.want.z = 0;
      return;
    }
    if (!this.rmb.held) {
      this._toLoco(0.12);
      return;
    }
    if (this._tryAction(true, true, true)) return; // attack / roll / drink out of the guard
    const I = this.intent;
    const sp = TUNE.runSpeed * DEFENSE.blockMoveSpeed;
    this.want.x = I.x * sp;
    this.want.z = I.z * sp;
    const moveYaw = I.len > 0.1 ? Math.atan2(I.x, I.z) : this.yaw;
    this.yaw = dampAngle(this.yaw, this._aimYaw(moveYaw), TUNE.blockTurn, dt);
  }

  _tickParry() {
    this.want.x = this.want.z = 0;
    const t = this.stateT;
    if (t >= TUNE.parryCancel && this._tryAction(true, true, false)) return; // riposte
    if (t >= TUNE.parryDur) {
      if (this.rmb.held) this._startBlock(0.12);
      else this._toLoco(0.14);
    }
  }

  /**
   * A parry (deflect). Parries in rhythm (≤ TUNE.deflectChainGap apart: a multi-hit string, Sekiro
   * style) count up the chain: the clash sparks grow, the clang rises in pitch (player:parry `chain`).
   * No lockout: the next tap can parry the next hit at once (the state allows a guard), and the guard
   * lingers between taps (guardHold). `perfect`: pressed within DEFENSE.perfectParryWindow (stored on
   * deflect.perfect for the attacker to read; a light perfect parry is a perfectly parried bullet,
   * which flies back as a shot: a gold burst, 0.05 s stop).
   *
   * The blades MEET (2026-11-14): a blow of steel (`hit.steel`) from an attacker that can say where
   * its blade met the guard (`attacker.parryContact(chest, last)` → the segment a → b and its tip's
   * travel v, drawn space; a duelist poses himself there) is met on that side (raised for a blow from
   * above), posed at once, and the grip nudged until the hero's blade lies on the blow's; the clash
   * is drawn at that crossing. The freeze-frame then shows two crossed blades. Without it (the wyrm's
   * claws, bullets, thrown things) the sides alternate as before.
   */
  _parry(tell, attack, sx, sz, light = false, perfect = false, hit = null) {
    const g = this.game, p = this.position;
    let nx = -Math.sin(this.yaw), nz = -Math.cos(this.yaw); // the pushback: away from the blow
    if (Number.isFinite(sx) && Number.isFinite(sz)) {
      const dx = sx - p.x, dz = sz - p.z;
      const l = Math.hypot(dx, dz);
      if (l > 1e-2) {
        this.yaw = Math.atan2(dx, dz);
        nx = -dx / l;
        nz = -dz / l;
      }
    }
    const D = this.deflect;
    this.rmb.chain = true; // the next RMB press may parry again without the anti-mash re-arm
    D.n = this.time - D.t <= TUNE.deflectChainGap ? Math.min(99, D.n + 1) : 1;
    D.t = this.time;
    D.side = D.n & 1 ? 1 : -1;
    D.high = 0;
    D.nx = D.ny = D.nz = 0;
    D.perfect = !!perfect;
    this.atk = null;
    this.chargeK = 0;
    this.blockStunT = 0;
    // light: a deflected bullet (hit.light). The same clash, without the weight of a claw behind it
    this._setKb(nx, nz, TUNE.deflectPush * (tell === TELL.BLUE ? 1.6 : 1) * (light ? 0.25 : 1));
    // the blow's steel is met (a duelist's blade: _meetBlade); else the clash sits in front of the guard
    const M = this._meetBlade(!light && hit?.steel ? hit.attacker : null, hit?.last !== false, nx, nz);
    const cv = this._v, e1 = M.e1, e2 = M.e2, spray = M.spray, met = M.met;
    const last = hit?.last !== false; // (a string's non-final blow says `last: false`)
    const big = tell === TELL.BLUE;
    const ret = light && !!perfect; // a bullet sent back (bullets.js reads deflect.perfect)
    // a parry MOMENT (a blue flare blow, ADR-118): the blow is beaten aside in a blue burst and the
    // hero answers by himself (the counter: _tickRiposte), wherever in a string it came
    const moment = !light && !!hit?.flare && tell === TELL.BLUE;
    this.fx.parry(cv.x, cv.y, cv.z, big, D.n, -nx, -nz, { e1, e2, spray, perfect: !!perfect && !light, light, ring: light ? 0 : perfect || big ? 2 : last ? 1 : 0, met });
    if (moment) this.fx.flareParry?.(cv.x, cv.y, cv.z, -nx, -nz);
    if (ret) this.fx.perfectParry?.(cv.x, cv.y, cv.z, -nx, -nz);
    if (light) {
      this._hitstop(ret ? TUNE.returnStop : 0.03);
      g.shake?.(ret ? 0.16 : 0.1);
    } else {
      // a blade met: a freeze-frame on the crossed blades (short inside a string, longer where the
      // exchange turns), a camera kick and punch; perfect: a beat of slow motion on top (the blade
      // lock's own moment replaces it when he locks)
      const S = TUNE.parryStop, Pn = TUNE.parryPunch;
      this._hitstop(perfect ? S.perfect : big ? Math.max(S.blue, last ? S.last : 0) : last ? S.last : D.n > 1 ? S.chain : S.normal, 0.02);
      g.shake?.(Math.min(0.5, (perfect ? 0.42 : big ? 0.36 : 0.3) + 0.03 * (D.n - 1)));
      g.punch?.(perfect ? Pn.perfect : last ? Pn.last : big ? Pn.blue : Pn.normal);
      if (perfect) {
        const P = TUNE.perfectParry;
        g.flow?.cinematic?.({ x: cv.x, z: cv.z, slowmo: P.slowmo, dur: P.dur, zoom: P.zoom, weight: P.weight, kind: 'perfectParry' });
      }
    }
    // every parry gives guard back at once (GUARD.parry)
    this._guardGain((light ? GUARD.parryLight : GUARD.parry[tell] ?? GUARD.parry.normal) + (perfect ? GUARD.perfect : 0));
    // a perfect parry of a blow (not a bullet) readies the counter cut (DEFENSE.perfectParry)
    if (perfect && !light) this.quickUntil = this.time + DEFENSE.perfectParry.cutWindow;
    if (!light) {
      // a blade met counts in the streak; meeting a string's LAST blow (or a single one) answers
      // with the riposte once this parry's freeze is over (update)
      this._streakUp();
      const att = hit?.attacker ?? null, R = this.riposte;
      R.att = (last || moment) && att && hit?.melee === true && !this.debug.noRiposte ? att : null;
      R.counter = moment;
      R.t = 0;
      R.attack = attack;
      R.tell = tell;
    }
    this._emit('player:parry', { tell, attack, chain: D.n, light, perfect: !!perfect, last, flare: moment });
  }

  /** The riposte a parried last blow asked for: starts as the parry's freeze ends, if the hero is
   *  still free and the foe in its reach; dropped by a blade lock, a hurt, or half a second. */
  _tickRiposte(dt) {
    const R = this.riposte, g = this.game;
    if (!R.att) return;
    R.t += dt > 0 ? fin(g.realDt, dt) : 0;
    if (!this.alive || R.t > 0.5 || !RIPOSTE_FROM.has(this.state)) {
      if (this.state !== 'parry' && this.state !== 'block') R.att = null;
      else if (R.t > 0.5) R.att = null;
      return;
    }
    if (fin(g.hitstopTimer) > 0) return;
    const att = R.att;
    R.att = null;
    const kind = this.flurry.reach(att, true);
    if (!kind) return;
    const T = this.flurry._v, p = this.position;
    const tp = kind === 'air' ? (this._plungePoint(att, T) ? T : null) : att.position;
    if (!tp || !(Math.hypot(tp.x - p.x, tp.z - p.z) <= DEFENSE.flurry.riposteRange[kind])) return;
    this.flurry.start(att, kind === 'air', this.streak, R.attack, R.tell, { riposte: true, counter: R.counter });
  }

  /** Guard given back (a parry, a cut of his own that landed). */
  _guardGain(n) {
    if (!(n > 0)) return;
    this.guard = clamp(fin(this.guard) + n, 0, this.maxGuard);
  }

  /**
   * The blow that emptied the guard meter (GUARD): it was blocked, and the guard is knocked open.
   * A short stagger (the guard break's opening pose, without its knockdown), no damage; the meter
   * starts to refill as he recovers. `black`: a charged blow met on the guard or a parry (ADR-118):
   * the whole meter at once, a longer stagger, thrown back (GUARD.black).
   */
  _guardOpen(attack, nx, nz, black = false) {
    const g = this.game;
    if (!(black && this.debug.god)) this.guard = 0;
    this.guardWait = GUARD.openDelay;
    this._bladePoint(0.4, this._v);
    this.fx.guardBreak(this._v.x, this._v.y, this._v.z, nx, nz);
    if (black) this.fx.blackBreak?.(this._v.x, this._v.y, this._v.z, nx, nz);
    this._emit('player:guardOpen', { attack, black });
    g.shake?.(black ? 0.45 : 0.3);
    if (black) this._hitstop(0.1);
    this._interrupt();
    this.recoil = 0;
    if (black) {
      this.atk = null;
      this.chargeK = 0;
      this._setKb(nx, nz, GUARD.black.push);
      if (Number.isFinite(nx + nz) && nx * nx + nz * nz > 1e-4) this.yaw = Math.atan2(-nx, -nz);
    }
    this._enter('stagger', 'guardBreak', 0.07);
    this.staggerLen = black ? GUARD.black.openDur : GUARD.openDur;
    this.anim.kickCoat?.(black ? 0.9 : 0.5);
  }

  /**
   * Lay the hero's blade on the blow's (a parry, a trade clash). `att`: an attacker that can say
   * where its blade met the guard (parryContact; null: none: the wyrm's claws, a bullet). The deflect
   * pose is taken on the blade's side (deflect.side), raised for a blow from above or hung for a low
   * cut (deflect.high), posed at once with no cross-fade (state 'parry': the freeze holds this
   * frame), and the grip nudged (deflect.nx / ny / nz) until the two blades touch. Leaves the clash's
   * point in this._v and returns { met, e1, e2 (the two blades' directions), spray (the turned
   * blade's way) }. (nx, nz) = from the blow toward the hero.
   */
  _meetBlade(att, last, nx, nz) {
    const D = this.deflect, M = this._met ?? (this._met = { met: false, e1: null, e2: null, spray: null });
    M.met = false;
    M.e1 = M.e2 = M.spray = null;
    const C = this._cp, cv = this._v;
    this.getChestPos(cv, true);
    let B = null;
    if (typeof att?.parryContact === 'function') {
      try {
        B = att.parryContact(cv, last);
      } catch (err) {
        console.error('[player] attacker.parryContact failed', err);
      }
    }
    if (B) {
      // the point of his blade nearest the hero's chest (from mid-blade to the tip)
      C[0].set(B.ax + (B.bx - B.ax) * 0.4, B.ay + (B.by - B.ay) * 0.4, B.az + (B.bz - B.az) * 0.4);
      C[1].set(B.bx, B.by, B.bz);
      closestOnSegments(C[0], C[1], cv, cv, C[2], C[3]);
      // (+x of the body is his left: left = (cos yaw, −sin yaw))
      const lat = (C[2].x - cv.x) * Math.cos(this.yaw) - (C[2].z - cv.z) * Math.sin(this.yaw);
      if (Math.abs(lat) > 0.06) D.side = lat < 0 ? 1 : -1;
      // above the chest: the overhead ward (high 0..1); below it: the hanging parry (high −1..0)
      const dy = C[2].y - cv.y;
      D.high = dy >= 0 ? smoothstep(0.12, 0.42, dy) : -smoothstep(0.12, 0.42, -dy);
    }
    this.object3d.rotation.y = this.yaw;
    this._enter('parry', 'parry', 0); // no cross-fade: the contact pose IS this frame (it is frozen)
    this._poseNow();
    // the clash: on the crossing of the two blades; without his blade, in front of the guard toward
    // the blow, on the side the blade snapped to
    if (B && this.sweep.valid) {
      const sw = this.sweep;
      let gap = closestOnSegments(sw.a, sw.b, C[0], C[1], C[2], C[3]);
      D.gap0 = gap;
      if (gap > 0.04) {
        // move the grip by the gap (body axes: x his left, z ahead; model metres) and pose again
        const S = this.drawScale || 1, c = Math.cos(this.yaw), sn = Math.sin(this.yaw);
        const gx = C[3].x - C[2].x, gy = C[3].y - C[2].y, gz = C[3].z - C[2].z;
        D.nx = clamp((gx * c - gz * sn) / S, -0.34, 0.34);
        D.ny = clamp(gy / S, -0.34, 0.34);
        D.nz = clamp((gx * sn + gz * c) / S, -0.3, 0.34);
        this._poseNow();
        gap = closestOnSegments(sw.a, sw.b, C[0], C[1], C[2], C[3]);
      }
      D.gap = gap; // (gap0 → gap: how far apart the blades were before / after the nudge, m)
      // (still apart: his blade is out of the arm's reach; the sparks sit on the hero's steel)
      const w = gap < 0.5 ? 0.5 : 0;
      cv.set(C[2].x + (C[3].x - C[2].x) * w, C[2].y + (C[3].y - C[2].y) * w, C[2].z + (C[3].z - C[2].z) * w);
      M.e1 = C[0].set(sw.b.x - sw.a.x, sw.b.y - sw.a.y, sw.b.z - sw.a.z);
      M.e2 = C[1].set(B.bx - B.ax, B.by - B.ay, B.bz - B.az);
      // the turned blade's way: where its point was going, thrown back off the guard and up
      if (Number.isFinite(B.vx + B.vy + B.vz) && B.vx * B.vx + B.vy * B.vy + B.vz * B.vz > 1e-6) {
        const vl = Math.hypot(B.vx, B.vy, B.vz);
        M.spray = C[2].set(B.vx / vl + nx * 0.6, B.vy / vl + 0.25, B.vz / vl + nz * 0.6);
      }
      M.met = true;
    } else {
      cv.x += -nx * 0.42 + nz * D.side * 0.12;
      cv.z += -nz * 0.42 - nx * D.side * 0.12;
      if (!Number.isFinite(cv.x + cv.y + cv.z)) this._bladePoint(0.62, cv);
    }
    return M;
  }

  /** Pose the body NOW (outside the frame's own animator step): an impact's contact pose must be on
   *  screen in the frame the freeze holds, and the blade's points read from it. */
  _poseNow() {
    this.lean.on = false;
    this.anim.update(0); // (no time passes: the cross-fade is none, the elbows are not rate-limited)
    this.lean.on = true;
    this.object3d.updateMatrixWorld(true);
    this.sweep.sample();
  }

  /**
   * The hero's strike met a duelist's guard (the duelist calls it from takeHit). `o.deflect`: he did
   * not just hold it, he threw the blade back (his counter follows): the bounce, which a guard or a
   * dodge cancels at once. A plain guard lets the chain go on (each blow still wears his posture).
   */
  onGuarded(o = {}) {
    if (!this.alive) return;
    const a = this.atk;
    if (a) a.guarded = true;
    if (!o.deflect || this.state === 'plunge' || this.state === 'lock' || a?.exec) return;
    this._bounce(o.attacker, TUNE.bouncePush);
    this._emit('player:bounced', { heavy: !!o.heavy });
  }

  /** The blade is thrown back and he gives `push` m, away from `att`: the bounce (state 'bounce': a
   *  guard or a dodge cancels it at once, an attack after TUNE.bounceAttack). */
  _bounce(att, push) {
    const ap = att?.position, p = this.position;
    let nx = -Math.sin(this.yaw), nz = -Math.cos(this.yaw);
    if (ap && Number.isFinite(ap.x + ap.z)) {
      const dx = p.x - ap.x, dz = p.z - ap.z, l = Math.hypot(dx, dz);
      if (l > 1e-3) {
        nx = dx / l;
        nz = dz / l;
        this.yaw = Math.atan2(-nx, -nz);
      }
    }
    this.atk = null;
    this.chargeK = 0;
    this.releaseK = 0;
    this.hb.held = false;
    if (this.buf.action === 'light' || this.buf.action === 'heavy') this.buf.action = null;
    this._setKb(nx, nz, push);
    this._enter('bounce', 'bounce', 0.04);
    this.anim.kickCoat(0.5, this.anim.noise);
  }

  /** Is the hero's own cut in the air right now (DEFENSE.trade: its active frames, a few
   *  hundredths either side) and not yet landed? A blade's blow that arrives now meets it. */
  _cutting() {
    const a = this.atk;
    if (!this.canTrade() || a.pending) return false;
    if (a.hit && !a.guarded) return false; // it already bit: a plain trade of blows, as before
    const T = DEFENSE.trade, W = a.def.windup;
    return a.t >= W - T.early && a.t <= W + a.def.active + T.late;
  }

  /** Could a swing of the hero's meet a blow right now? He is swinging (not the execution), and the
   *  last trade clash is DEFENSE.trade.rearm s behind him. */
  canTrade() {
    const a = this.atk;
    if (!this.alive || !a || a.exec || !a.def || (this.state !== 'attack' && this.state !== 'heavy')) return false;
    return this.time - this.tradeT >= DEFENSE.trade.rearm;
  }

  /**
   * The trade clash (DEFENSE.trade): the hero's cut and a duelist's blow at the same moment. Neither
   * lands. The attacker is held where his blade met the hero (attacker.parryContact), the hero's cut
   * is stopped on it (_meetBlade: the contact pose of a parry), the clash is drawn on that crossing
   * (white-hot, two rings), the frame freezes, and the hero's blade is thrown back (the bounce). A
   * full cleave (`crush`: its posture reaches the attacker's TUNING.guard.crushPoise) is not thrown
   * back: it beats his blow aside and carries on.
   * Called from takeHit (his blow arrives in the hero's cut) and by the attacker (onTrade: the hero's
   * cut connects just before his blow would land). Emits 'combat:clash'. Returns { heavy, crush }.
   */
  _trade(att, o = {}) {
    const g = this.game, a = this.atk, sw = this.sweep, D = this.deflect;
    const heavy = !!a?.def?.heavy;
    const crush = heavy && fin(a?.poise) >= fin(att?.T?.guard?.crushPoise, Infinity);
    // the flash counter (DEFENSE.counter): his blow arrived as the cut only just became a cut
    const K = DEFENSE.counter;
    const counter = !!o.late && !crush && !!a && !a.hit && a.t <= a.def.windup + K.window && typeof att?.onCounter === 'function';
    if (a) a.traded = true;
    this.tradeT = this.time;
    this._streakUp(); // two cuts met: it counts in the streak
    const C = this._cp, cv = this._v, p = this.position, ap = att?.position;
    let nx = -Math.sin(this.yaw), nz = -Math.cos(this.yaw);
    if (ap && Number.isFinite(ap.x + ap.z)) {
      const dx = p.x - ap.x, dz = p.z - ap.z, l = Math.hypot(dx, dz);
      if (l > 1e-3) {
        nx = dx / l;
        nz = dz / l;
      }
    }
    let e1 = null, e2 = null;
    if (crush || counter) {
      // the cleave (the counter) keeps its line: his blade is held where it is nearest the hero's
      this.getChestPos(cv, true);
      let B = null;
      if (typeof att?.parryContact === 'function') {
        try {
          B = att.parryContact(cv, o.last !== false, sw.valid ? sw : null);
        } catch (err) {
          console.error('[player] attacker.parryContact failed', err);
        }
      }
      if (B && sw.valid) {
        C[0].set(B.ax, B.ay, B.az);
        C[1].set(B.bx, B.by, B.bz);
        D.gap = closestOnSegments(sw.a, sw.b, C[0], C[1], C[2], C[3]);
        cv.set((C[2].x + C[3].x) / 2, (C[2].y + C[3].y) / 2, (C[2].z + C[3].z) / 2);
        e1 = C[0].set(sw.b.x - sw.a.x, sw.b.y - sw.a.y, sw.b.z - sw.a.z);
        e2 = C[1].set(B.bx - B.ax, B.by - B.ay, B.bz - B.az);
      } else if (sw.valid) sw.point(0.7, cv);
    } else {
      // the cut is stopped ON his blade: the deflect's contact pose (as in a parry), which the
      // bounce then throws back. (His blade is low and the hero's cut high as often as not: left
      // in their swing poses the two were 0.7 m apart in the frozen frame.)
      this.yaw = Math.atan2(-nx, -nz);
      D.side = 1;
      D.high = D.nx = D.ny = D.nz = 0;
      const M = this._meetBlade(att, o.last !== false, nx, nz);
      e1 = M.e1;
      e2 = M.e2;
    }
    clashBurst(g, cv.x, Math.max(0.75, cv.y), cv.z, { pal: counter ? CLASH.perfect : CLASH.trade, power: counter ? 2 : heavy ? 1.6 : 1.35, e1, e2, ring: 2 });
    this._hitstop(counter ? K.stop : TUNE.tradeStop * (heavy ? 1.2 : 1), 0.02);
    g.shake?.(counter ? K.shake : heavy ? 0.5 : 0.4);
    g.punch?.(counter ? K.punch : TUNE.tradePunch);
    this._emit('combat:clash', { heavy, crush, counter, x: cv.x, y: cv.y, z: cv.z });
    if (counter) {
      // the cut is not thrown back: it goes through him. The damage is dealt here (final), so the
      // swing itself lands nothing more; he reels and the crit window opens on him
      a.hit = true;
      let dealt = 0;
      try {
        dealt = fin(att.onCounter({ point: { x: cv.x, y: Math.max(0.75, cv.y), z: cv.z }, dir: { x: -nx, z: -nz }, attack: o.attack ?? null }), 0);
      } catch (err) {
        console.error('[player] attacker.onCounter failed', err);
      }
      this.critTimer = Math.max(fin(this.critTimer), DEFENSE.ghostep.critWindow);
      this.bladeFlare = Math.max(this.bladeFlare, TUNE.bladeFlare.hit[1]);
      this._emit('player:counter', { attack: o.attack ?? null, damage: dealt });
    } else if (!crush) this._bounce(att, TUNE.tradePush);
    return { heavy, crush, counter };
  }

  /** The attacker's side of a trade it resolved itself (the hero's cut connected just before its
   *  blow would have landed): the same clash. Returns { heavy, crush } or null (no cut in the air). */
  onTrade(att, o = {}) {
    if (!this.canTrade()) return null;
    return this._trade(att, o);
  }

  _tickBounce() {
    this.want.x = this.want.z = 0;
    const t = this.stateT;
    // (a guard: update() raises it on the press; held, it comes up here)
    if (this.rmb.held) {
      this._startBlock(0.06);
      return;
    }
    if (this._tryAction(true, t >= TUNE.bounceAttack, false)) return;
    if (t >= TUNE.bounceDur) this._toLoco(0.14);
  }

  _block(dmg, tell, attack, chip, nx, nz) {
    const g = this.game;
    // a blow costs guard and no HP (GUARD); a contact stream (the breath's ticks, a bullet) is no
    // blow: it keeps its HP chip and leaves the meter alone
    const red = DEFENSE.blockReduction[tell] ?? DEFENSE.blockReduction.normal;
    const taken = chip ? dmg * (1 - clamp(fin(red, 0.8), 0, 1)) : 0;
    let open = false;
    if (chip) this._damage(taken);
    else if (!this.debug.god) {
      const cost = clamp(dmg * (GUARD.cost[tell] ?? GUARD.cost.normal), GUARD.costMin, GUARD.costMax);
      this.guard = Math.max(0, fin(this.guard) - cost);
      this.guardWait = Math.max(this.guardWait, GUARD.regenDelay);
      open = this.guard <= 0;
    }
    const push = (DEFENSE.blockPushback[tell] ?? DEFENSE.blockPushback.normal) * (chip ? TUNE.chipPush : 1);
    this._setKb(nx, nz, Math.max(fin(this.kb.x * nx + this.kb.z * nz) / TUNE.knockbackDecay, push));
    const heavy = tell === TELL.BLUE && !chip;
    this._bladePoint(0.45, this._v);
    if (chip) this.chipGuard = TUNE.chipGuard; // standing in a stream: rolling out of it is no perfect dodge
    if (chip) {
      this.recoil = Math.max(this.recoil, 0.35);
      this.fx.blockChip(this._v.x, this._v.y, this._v.z);
    } else {
      this.recoil = heavy ? 1 : 0.7;
      if (heavy) this.blockStunT = TUNE.blockStun;
      this.fx.block(this._v.x, this._v.y, this._v.z, nx, nz, heavy);
      g.shake?.(heavy ? 0.28 : 0.14);
      this._hitstop(heavy ? 0.07 : 0.04);
    }
    // report: every real blow; ticks of one stream are summed and reported at most every
    // blockEventGap (a leftover from an earlier stream is not added to a different blow)
    const E = this.blockEvt;
    const sameStream = chip && E.stream && E.attack === attack;
    if (sameStream && this.time - E.t < TUNE.blockEventGap) {
      E.acc += taken;
    } else {
      this._emit('player:block', { damage: taken + (sameStream ? E.acc : 0), tell });
      E.t = this.time;
      E.attack = attack;
      E.stream = chip;
      E.acc = 0;
    }
    if (this.hp <= 0) this._die();
    else if (open) this._guardOpen(attack, nx, nz);
  }

  _guardBreak(dmg, kind, burn, kb, attack, nx, nz, hasSrc) {
    const g = this.game;
    this.guardWait = Math.max(this.guardWait, GUARD.regenDelay);
    this._damage(dmg);
    if (burn > 0) this.burnT = Math.max(this.burnT, burn);
    this.flash = 1;
    this._bladePoint(0.4, this._v);
    this.fx.guardBreak(this._v.x, this._v.y, this._v.z, nx, nz);
    this._emit('player:hurt', { damage: dmg, kind, hp: this.hp });
    this._emit('player:guardBreak', { attack });
    g.shake?.(0.45);
    this._hitstop(0.1);
    this._interrupt();
    this._setKb(nx, nz, Math.max(kb, 1.6));
    if (this.hp <= 0) {
      this._die();
      return;
    }
    if (hasSrc) this.yaw = Math.atan2(-nx, -nz);
    this._enter('guardBreak', 'guardBreak', 0.07);
    this.anim.kickCoat(0.8);
  }

  // --- perfect dodge: the plunge / the Ghostep ------------------------------
  /**
   * Perfect dodge reward. The streak counts up, and an attacker the flurry can reach is answered
   * with that many blows (flurry.js: the wyrm's head in the plunge's range when the hit allows it,
   * a foe with a body within the Ghostep's): flash cuts, then an art. The first perfect dodge of a
   * streak is the art alone, and one of the wyrm's arts is the plunge. Out of its reach: the
   * Ghostep, slow-mo + crits where the hero dodged (an attacker that offers no plunge: a blink
   * behind it).
   */
  _perfectDodge(attacker, attack, tell, allowPlunge = true) {
    const n = this._streakUp();
    // (ADR-102) only a red blow is answered with the flurry: a white or heavy one can be parried, so
    // its perfect dodge counts in the streak and gives the slow-mo where he stands (no crit window),
    // and the string goes on
    if (!dodgeOnly(tell) && DEFENSE.flurry.on === 'red' && !this.debug.flurryAny) {
      this._ghostep(attacker, attack, tell, false, DEFENSE.ghostep.critWindowWhite);
      return;
    }
    // (a flare blow dodged in time: a burst in its colour where he stood, as the answer begins)
    this.getChestPos(this._v, true);
    this.fx.flareDodge?.(this._v.x, this._v.y, this._v.z, tell === TELL.BLACK);
    const kind = this.flurry.reach(attacker, allowPlunge);
    if (kind && this.flurry.start(attacker, kind === 'air', n, attack, tell)) return;
    this._ghostep(attacker, attack, tell, !this._plungeable(attacker));
  }

  /** A perfect dodge: the streak counts one more (DEFENSE.flurry). Returns the count. */
  _streakUp() {
    this.streak = Math.min(99, fin(this.streak) + 1);
    this.streakT = 0;
    this._emit('player:streak', { count: this.streak, lost: 0 });
    return this.streak;
  }

  /** The streak is over (he was hurt, he died, it ran out). */
  _streakEnd() {
    const lost = this.streak;
    if (!(lost > 0)) return;
    this.streak = 0;
    this._emit('player:streak', { count: 0, lost });
  }

  /** Ghostep: slow time, open the crit window; with `teleport`, blink behind the attacker (within
   *  TUNE.ghostepMaxRange). */
  _ghostep(attacker, attack, tell, teleport = true, crit = DEFENSE.ghostep.critWindow) {
    const g = this.game, p = this.position;
    const ox = p.x, oz = p.z;
    const nSegs = this._sampleGhost();
    const ap = attacker?.position;
    const hasAtk = !!ap && Number.isFinite(ap.x) && Number.isFinite(ap.z);
    let moved = false;
    if (teleport && hasAtk && Math.hypot(ap.x - ox, ap.z - oz) <= TUNE.ghostepMaxRange) {
      // behind = attacker.position − attacker forward × distance (forward from its yaw, else away from us)
      let fwd = fin(attacker.yaw, NaN);
      if (!Number.isFinite(fwd)) fwd = Math.atan2(ox - ap.x, oz - ap.z);
      // an attacker may ask for its own distance (`ghostepBehind`: a human duelist wants the hero
      // within sword reach of his back; the default suits a giant)
      const D = fin(attacker.ghostepBehind, DEFENSE.ghostep.distanceBehind);
      p.x = ap.x - Math.sin(fwd) * D;
      p.z = ap.z - Math.cos(fwd) * D;
      this._collide();
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) {
        p.x = ox;
        p.z = oz;
      } else moved = true;
    }
    if (hasAtk) {
      const dx = ap.x - p.x, dz = ap.z - p.z;
      if (dx * dx + dz * dz > 1e-4) this.yaw = Math.atan2(dx, dz);
    }
    this.vel.x = this.vel.z = this.kb.x = this.kb.z = 0;
    this.want.x = this.want.z = 0;
    this.groundVel.x = this.groundVel.z = 0;
    this.atk = null;
    this.chargeK = 0;
    this.buf.action = null;
    this.iframeT = TUNE.ghostepIframes;
    this.critTimer = Math.max(fin(this.critTimer), crit);
    this.assist.target = hasAtk ? attacker : null;
    this.assist.t = hasAtk ? TUNE.ghostepAssist : 0;
    this.ghostFx = 1;
    this.object3d.rotation.y = this.yaw;
    this._enter('ghostep', 'ghostep', 0.03);
    if (moved) {
      this.anim.teleported();
      this.sweep.valid = false;
    }
    this.anim.kickCoat(1);
    this.fx.ghostep(this._ghostSegs, nSegs, ox, oz, p.x, p.z);
    this._slowmo(DEFENSE.ghostep.slowmoTime);
    g.shake?.(0.15);
    g.world?.setPusher?.(0, p.x, 0, p.z, TUNE.pusher);
    this._emit('player:perfectDodge', { attack, tell, streak: this.streak });
    this._emit('player:ghostep', { x: p.x, z: p.z });
  }

  /** Bone segments (world) of the current pose for the Ghostep afterimage. */
  _sampleGhost() {
    const out = this._ghostSegs;
    let n = 0;
    for (const chain of this.rig.ghostChains) {
      for (let i = 0; i + 1 < chain.length && n < 16; i++) {
        chain[i].getWorldPosition(this._v);
        chain[i + 1].getWorldPosition(this._v2);
        const k = n * 6;
        out[k] = this._v.x;
        out[k + 1] = this._v.y;
        out[k + 2] = this._v.z;
        out[k + 3] = this._v2.x;
        out[k + 4] = this._v2.y;
        out[k + 5] = this._v2.z;
        n++;
      }
    }
    // the blade
    if (n < 16 && this.sweep.valid) {
      const k = n * 6, a = this.sweep.a, b = this.sweep.b;
      out[k] = a.x;
      out[k + 1] = a.y;
      out[k + 2] = a.z;
      out[k + 3] = b.x;
      out[k + 4] = b.y;
      out[k + 5] = b.z;
      n++;
    }
    // the figure the afterimage is drawn as (fx.js _afterimage): his body's own points
    this.fx.body = this._ghostPts;
    this.fx.bodyN = this._sampleBody();
    return n;
  }

  /**
   * Points on the hero's body, in the pose he was last drawn in → this._ghostPts (world). Returns
   * how many. GHOST_PTS vertices spread over his meshes by their size (picked once per rig; read
   * from the geometry each time, so the coat's cloth is where it hangs now). Never throws.
   */
  _sampleBody() {
    const out = this._ghostPts, root = this.object3d;
    let n = 0;
    try {
      const key = this.batch ?? this.rig;
      if (this._ghostSrc?.key !== key) {
        const list = [];
        let sum = 0;
        root.traverse((o) => {
          const g = o.geometry, pos = g?.attributes?.position;
          if (!o.isMesh || !pos || pos.count < 3) return;
          // (not the batches drawn in the sources' place, nor an inside face that doubles an outside)
          if (g.attributes.aRigid || o.material?.name === 'rigidShadowProxy' || o.material?.side === THREE.BackSide) return;
          if (!g.boundingSphere) g.computeBoundingSphere();
          const r = g.boundingSphere?.radius;
          if (!(r > 0) || !Number.isFinite(r)) return;
          list.push({ mesh: o, pos, w: r * r, idx: null });
          sum += r * r;
        });
        for (const s of list) {
          const k = clamp(Math.round((GHOST_PTS * 0.92 * s.w) / Math.max(1e-6, sum)), 1, Math.min(s.pos.count, 48));
          s.idx = new Uint32Array(k);
          for (let j = 0; j < k; j++) s.idx[j] = Math.min(s.pos.count - 1, Math.floor(((j + 0.5) * s.pos.count) / k));
        }
        this._ghostSrc = { key, list };
      }
      for (const s of this._ghostSrc.list) {
        let vis = true;
        for (let o = s.mesh; o && o !== root; o = o.parent) {
          if (o.visible === false) {
            vis = false;
            break;
          }
        }
        if (!vis) continue;
        const e = s.mesh.matrixWorld.elements, a = s.pos.array, st = s.pos.itemSize ?? 3;
        if (!a || s.pos.isInterleavedBufferAttribute) continue;
        for (let j = 0; j < s.idx.length && n < GHOST_PTS; j++) {
          const i = s.idx[j] * st, x = a[i], y = a[i + 1], z = a[i + 2];
          const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wy = e[1] * x + e[5] * y + e[9] * z + e[13], wz = e[2] * x + e[6] * y + e[10] * z + e[14];
          if (!Number.isFinite(wx + wy + wz)) continue;
          out[n * 3] = wx;
          out[n * 3 + 1] = wy;
          out[n * 3 + 2] = wz;
          n++;
        }
      }
    } catch (err) {
      console.error('[player] _sampleBody failed', err);
      n = 0;
    }
    return n;
  }

  // --- the duel's moments: the blade lock, the mikiri counter (a duelist offers them) ---------------
  /**
   * Blade lock: a duelist whose heavy blow the hero parried perfectly calls this. The blades cross;
   * every press of attack or guard pushes (`L.push`), the attacker pushes back (`L.decay` per s). The
   * meter (from `L.start`) reaching 1 wins, 0 loses; when `L.dur` s run out it wins if at `L.hold` or
   * above. The attacker hears onLockEnd(won).
   * Returns false when the hero can't lock (down, plunging).
   */
  startBladeLock(att, L = {}) {
    if (!this.alive || this.state === 'plunge' || this.state === 'dead' || this.state === 'lock' || this.state === 'flurry') return false;
    this.riposte.att = null;
    this._interrupt();
    this.bladeLock = { att, meter: fin(L.start, 0.5), push: fin(L.push, 0.085), decay: fin(L.decay, 0.32), dur: fin(L.dur, 2.6), hold: fin(L.hold, 0.6), shown: -1 };
    const ap = att?.position, p = this.position;
    if (ap && Number.isFinite(ap.x + ap.z)) this.yaw = Math.atan2(ap.x - p.x, ap.z - p.z);
    this.object3d.rotation.y = this.yaw;
    this.vel.x = this.vel.z = this.kb.x = this.kb.z = 0;
    this.hb.held = false;
    // (the cross-fade runs after the perfect parry's freeze, which holds the contact it was won on)
    const D = this.deflect;
    D.high = D.nx = D.ny = D.nz = 0;
    this.bladeLock.slid = this.bladeLock.meter;
    this.bladeLock.cross = new THREE.Vector3(NaN, NaN, NaN);
    this._enter('lock', 'lock', 0.1);
    this.recoil = 1;
    this._emit('player:lock', { phase: 'start' });
    return true;
  }

  /** The crossing of the locked blades (drawn space), found each frame from the two blades as they
   *  are posed: the hero's grip is moved toward it (deflect.nx / ny / nz: the lock pose reads them),
   *  the sparks of the grind fall from it. */
  _lockCross() {
    const B = this.bladeLock, sw = this.sweep, seg = B?.att?.bladeSegment?.();
    if (!B || !seg || !sw.valid) return null;
    const C = this._cp;
    const gap = closestOnSegments(sw.a, sw.b, seg.a, seg.b, C[2], C[3]);
    if (!Number.isFinite(gap)) return null;
    const S = this.drawScale || 1, c = Math.cos(this.yaw), sn = Math.sin(this.yaw), D = this.deflect, k = TUNE.lockFit;
    const gx = C[3].x - C[2].x, gy = C[3].y - C[2].y, gz = C[3].z - C[2].z;
    D.nx = clamp(D.nx + (k * (gx * c - gz * sn)) / S, -0.3, 0.3);
    D.ny = clamp(D.ny + (k * gy) / S, -0.25, 0.3);
    D.nz = clamp(D.nz + (k * (gx * sn + gz * c)) / S, -0.25, 0.3);
    D.gap = gap;
    const w = gap < 0.5 ? 0.5 : 0;
    return B.cross.set(C[2].x + gx * w, C[2].y + gy * w, C[2].z + gz * w);
  }

  _tickLock(dt) {
    const B = this.bladeLock;
    this.want.x = this.want.z = 0;
    if (!B) {
      this._toLoco(0.12);
      return;
    }
    // a press of any button pushes: a buffered light or heavy (ATTACK / HEAVY) or a guard's edge
    let pushed = false;
    if (this.buf.action === 'light' || this.buf.action === 'heavy') {
      this.buf.action = null;
      pushed = true;
    }
    if (this.rmb.edge) {
      this.rmb.edge = false;
      pushed = true;
    }
    this.hb.held = false; // a held press must not become a charge once the lock is over
    if (pushed) {
      B.meter += B.push;
      this.recoil = 1;
      // a shove: a spit of sparks off the crossing (small: a mashed flare every 0.1 s would white
      // the crossed blades out)
      const x = B.cross;
      if (Number.isFinite(x.x + x.y + x.z)) clashBurst(this.game, x.x, x.y, x.z, { pal: CLASH.parry, power: 0.5, embers: false, light: (B.pushes = (B.pushes ?? 0) + 1) % 3 === 0 });
      this.game.shake?.(0.08);
      this.game.punch?.(0.35);
      this._emit('player:lock', { phase: 'push' });
    }
    B.meter -= B.decay * dt;
    // the pair closes to the lock's distance, then slides with the push: toward him as the hero
    // gains, back onto the hero as he loses
    const ap = B.att?.position, p = this.position;
    if (ap && Number.isFinite(ap.x + ap.z)) {
      const dx = ap.x - p.x, dz = ap.z - p.z, dist = Math.hypot(dx, dz);
      if (dist > 1e-3) {
        const fx = dx / dist, fz = dz / dist;
        this.yaw = Math.atan2(dx, dz);
        const sl = (B.meter - B.slid) * TUNE.lockSlide;
        B.slid = B.meter;
        // (half the closing is the hero's: the attacker steps in the other half, brain.startLock)
        const close = clamp((dist - TUNE.lockDist) * 0.5, -0.5, 0.5) * Math.min(1, dt * 9);
        p.x += fx * (sl + close);
        p.z += fz * (sl + close);
        this._collide();
        try {
          B.att.moveBy?.(fx * sl, fz * sl);
        } catch (err) {
          console.error('[player] attacker.moveBy failed', err);
        }
      }
    }
    this._lockPrompt(B);
    if (B.meter >= 1) this._endLock(true);
    else if (B.meter <= 0) this._endLock(false);
    else if (this.stateT >= B.dur) this._endLock(B.meter >= B.hold);
  }

  /** The lock's prompt and meter (HUD prompt, ASCII bar): redrawn only when it moves a notch. */
  _lockPrompt(B) {
    const n = Math.round(clamp(B.meter, 0, 1) * 10);
    if (n === B.shown) return;
    B.shown = n;
    const key = this.game.touch?.active ? 'TAP ATTACK' : 'MASH [@attack]';
    this.game.hud?.prompt?.(`${key}  [${'#'.repeat(n)}${'-'.repeat(10 - n)}]`);
  }

  _endLock(won) {
    const B = this.bladeLock;
    this.bladeLock = null;
    this.game.hud?.prompt?.(null);
    this._emit('player:lock', { phase: won ? 'won' : 'lost' });
    const x = B?.cross;
    if (x && Number.isFinite(x.x + x.y + x.z)) {
      // the blades break apart: gold when the hero throws him off, hot orange when he is thrown
      clashBurst(this.game, x.x, x.y, x.z, { pal: won ? CLASH.perfect : CLASH.deflect, power: 1.5, ring: 2, spray: { x: Math.sin(this.yaw) * (won ? 1 : -1), y: 0.4, z: Math.cos(this.yaw) * (won ? 1 : -1) } });
      this.game.punch?.(won ? 3 : 2);
    }
    this.deflect.nx = this.deflect.ny = this.deflect.nz = 0;
    if (won) {
      this.critTimer = DEFENSE.ghostep.critWindow;
      this.iframeT = 0.3;
    }
    this._toLoco(0.1);
    try {
      B?.att?.onLockEnd?.(won);
    } catch (err) {
      console.error('[player] onLockEnd failed', err);
    }
  }

  /** Is the current roll heading INTO the attacker's thrust (TUNE.mikiriToward)? Read against the
   *  way he faces (his blade's line), not his position: a dashing thrust is often already alongside
   *  the hero at the impact, where "toward him" points sideways. */
  _rollToward(att) {
    const ap = att?.position, p = this.position;
    if (!ap) return false;
    if (Number.isFinite(att.yaw)) return -(Math.sin(att.yaw) * this.rollDir.x + Math.cos(att.yaw) * this.rollDir.z) >= TUNE.mikiriToward;
    const dx = ap.x - p.x, dz = ap.z - p.z, l = Math.hypot(dx, dz);
    if (!(l > 1e-3)) return true;
    return (dx * this.rollDir.x + dz * this.rollDir.z) / l >= TUNE.mikiriToward;
  }

  /** Mikiri: rolled into a perilous thrust, the hero steps on the blade: i-frames, the crit window,
   *  a stamping counter pose; the attacker reels (onMikiri). */
  _mikiri(att, attack) {
    const p = this.position, ap = att.position;
    this._streakUp();
    this.atk = null;
    this.chargeK = 0;
    this.buf.action = null;
    this.vel.x = this.vel.z = this.kb.x = this.kb.z = 0;
    if (ap && Number.isFinite(ap.x + ap.z)) this.yaw = Math.atan2(ap.x - p.x, ap.z - p.z);
    this.object3d.rotation.y = this.yaw;
    this.iframeT = TUNE.mikiriDur;
    this.critTimer = DEFENSE.ghostep.critWindow;
    this.deflect.side = -this.deflect.side;
    this.deflect.high = this.deflect.nx = this.deflect.ny = this.deflect.nz = 0;
    this._enter('mikiri', 'parry', 0.03);
    this.anim.kickCoat(1, this.anim.noise);
    this._bladePoint(0.5, this._v);
    this.fx.parry(this._v.x, 0.35, this._v.z, true, 4, Math.sin(this.yaw), Math.cos(this.yaw));
    this.game.shake?.(0.35);
    this._emit('player:mikiri', { attack: typeof attack === 'string' ? attack : 'strike' });
    try {
      att.onMikiri?.({ attack });
    } catch (err) {
      console.error('[player] onMikiri failed', err);
    }
  }

  _tickMikiri() {
    this.want.x = this.want.z = 0;
    if (this.stateT >= TUNE.mikiriCancel && this._tryAction(true, true, false)) return;
    if (this.stateT >= TUNE.mikiriDur) this._toLoco(0.12);
  }

  _tickGhostep() {
    this.want.x = this.want.z = 0;
    const t = this.stateT;
    if (t >= TUNE.ghostepCancel) {
      if (this._tryAction(true, true, false)) return;
      if (this.rmb.held) {
        this._startBlock();
        return;
      }
    }
    if (t >= TUNE.ghostepDur) this._toLoco(0.14);
  }

  // --- the plunge (contract 2; numbers: DEFENSE.plunge) ----------------------
  // VANISH (afterimage at the dodge spot, hidden) → HANG (reappears above the head, coiled, in the
  // slow-mo) → DIVE (accelerating, blade trail) → impact: attacker.onPlunge once, hitstop, burst →
  // RIDE (keeps its offset to the head top while the head is slammed down) → FLIP (backflip arc to a
  // landing in front of the head, toward where he came from) → LAND (crouch, crit window, then free).
  // position.y is the visual lift; x / z stay the ground point under the hero. Hits are ignored and
  // body circles don't push him until LAND.

  /** Does `att` offer the plunge (plungePoint + onPlunge) and stand alive? */
  _plungeable(att) {
    return !!att && typeof att.plungePoint === 'function' && typeof att.onPlunge === 'function' &&
      att.state !== 'dying' && att.state !== 'dead' && att.state !== 'sleeping';
  }

  /** att.plungePoint into `out` (finite), else null. Never throws. */
  _plungePoint(att, out) {
    if (!att || typeof att.plungePoint !== 'function') return null;
    try {
      const r = att.plungePoint(out);
      if (r && Number.isFinite(out.x + out.y + out.z)) return out;
    } catch (err) {
      console.error('[player] plungePoint failed', err);
    }
    return null;
  }

  /** Posture-broken wyrm, attack pressed within DEFENSE.plunge.execRange of its head: execution.
   *  A broken duelist (the Ash Disciple: `onExecute`, no plunge) within its `execRange`: the lunging
   *  execution thrust (_startExecuteThrust). */
  _tryExecution() {
    const d = this.game.dragon;
    if (!d?.broken) return false;
    if (!this._plungeable(d)) return this._startExecuteThrust(d);
    if (!this._startPlunge(d, true)) return false;
    this.hb.held = false; // the press is spent: no charge waiting after the landing
    return true;
  }

  /**
   * The execution against a duelist: a full thrust that lunges to him and, on its first active frame,
   * runs him through: `d.onExecute({ damage })` instead of the sweep test (DEFENSE.plunge.execDamage;
   * the EXECUTION call-out through player:plungeHit {execution}). False when he is out of range.
   */
  _startExecuteThrust(d) {
    if (typeof d?.onExecute !== 'function' || d.state === 'dying' || d.state === 'dead') return false;
    const p = this.position, dp = d.position;
    if (!dp) return false;
    const dist = Math.hypot(dp.x - p.x, dp.z - p.z);
    if (!(dist <= fin(d.execRange, 3.2))) return false;
    this._startHeavy(THRUST, chargeStats(CHARGE.full, THRUST));
    this.yaw = Math.atan2(dp.x - p.x, dp.z - p.z);
    this.object3d.rotation.y = this.yaw;
    this.atk.exec = d;
    this.atk.travel = clamp(dist - 1.0, 0, 3);
    this.hb.held = false;
    this._emit('player:plunge', { execution: true });
    return true;
  }

  /** The execution thrust reaches him (see _startExecuteThrust). */
  _executeHit(a) {
    const d = a.exec;
    a.hit = true;
    let dealt = 0;
    try {
      dealt = fin(d.onExecute({ damage: DEFENSE.plunge.execDamage }), 0);
    } catch (err) {
      console.error('[player] onExecute failed', err);
    }
    // the drawn contact (the blade run into his drawn body), else his lock point
    const C = this._contactPoint(d, 'thrust', this._cut) ? this._cut : null;
    const pt = C ?? d.lockPoint?.(this._v) ?? this._v.set(d.position.x, 1.2, d.position.z);
    if (dealt > 0) this._emit('player:hitDragon', { damage: dealt, part: 'body', point: { x: pt.x, y: pt.y, z: pt.z }, heavy: true, crit: true, kind: 'execute', combo: 1, weight: 'execute' });
    this._emit('player:plungeHit', { damage: dealt, execution: true });
    a.hitAt = a.t;
    a.cutDir = this._cutDir(C, a.cutDir);
    this.bladeFlare = Math.max(this.bladeFlare, TUNE.bladeFlare.hit[1]);
    const X = THRUST.exec;
    this._hitstop(X.hitstop);
    this.game.shake?.(X.shake);
    this.game.punch?.(X.punch);
    if (C) this.game.kick?.(C.cx, C.cy, C.cz, X.kick);
    else this.game.kick?.(Math.sin(this.yaw), 0, Math.cos(this.yaw), X.kick);
    this.fx.contact(pt, 'execute', C, true, 1);
    if (C) this._edgeFlash(C, true, true, true);
  }

  /** The contact's mark on the steel (fx.edgeFlash) at contact C's height along the blade (a contact
   *  out in the arc, past the drawn steel, flashes at the point). */
  _edgeFlash(C, heavy, crit, ridge = false) {
    if (!this.rig.loadout?.weapon) return;
    const z = clamp(DIM.bladeBase + C.f * (DIM.bladeTip + REACH.tipExt - DIM.bladeBase), DIM.forte, DIM.drawnTip - 0.02);
    // the frames the freeze holds, in fx time (main.js: this frame at the full rate, the freeze at
    // fxLive, whole frames: one more of margin): the mark is gone as the blade swings on
    const g = this.game, rd = fin(g.realDt, 1 / 60), k = fin(g.timeScale, 1) * fin(g.debugTimeScale, 1);
    const hold = (rd + (Math.max(0, fin(g.hitstopTimer, 0)) + rd) * fin(CONFIG.render?.fxLive, 0.6)) * k;
    this.fx.edgeFlash(this.sweep, z, heavy, crit, ridge, hold);
  }

  /**
   * Start the plunge on `att` (false: out of range / no head point). `exec` = the posture-break
   * execution (starts at the hang, no slow-mo, no perfect-dodge events). `chain` (the flurry, whose
   * flash cuts led into it): { ox, oz } = where the hero dodged (the side he lands on); he is already
   * gone from there, and the perfect dodge has been announced.
   */
  _startPlunge(att, exec, attack = null, tell = TELL.NORMAL, anyRange = false, chain = null) {
    const g = this.game, p = this.position, P = DEFENSE.plunge, pl = this.pl;
    if (!this._plungePoint(att, pl.pt)) return false;
    const ox = chain ? fin(chain.ox, p.x) : p.x, oz = chain ? fin(chain.oz, p.z) : p.z;
    if (!anyRange && !(Math.hypot(pl.pt.x - ox, pl.pt.z - oz) <= (exec ? P.execRange : P.range))) return false;
    const nSegs = chain ? 0 : this._sampleGhost(); // the afterimage left at the dodge spot
    pl.att = att;
    pl.exec = !!exec;
    pl.ox = ox;
    pl.oz = oz;
    pl.hit = false;
    pl.dealt = 0;
    pl.fxT = 0;
    this._plungeDir(att, pl);
    pl.phase = exec ? PL.HANG : PL.VANISH;
    pl.t = 0;
    this._plungeHang(pl, 0, p);
    this.yaw = Math.atan2(-pl.dx, -pl.dz); // facing the head, his back to the landing side
    this.object3d.rotation.y = this.yaw;
    this.vel.x = this.vel.z = this.kb.x = this.kb.z = 0;
    this.want.x = this.want.z = 0;
    this.groundVel.x = this.groundVel.z = 0;
    this.atk = null;
    this.chargeK = 0;
    this.blockStunT = 0;
    this.buf.action = null;
    this.critTimer = 0; // reopened on landing
    this.iframeT = 0;
    this.assist.target = null;
    this.assist.t = 0;
    this.ghostFx = 1;
    this._enter('plunge', 'plunge', 0.02);
    this.anim.teleported();
    this.sweep.valid = false;
    this.anim.kickCoat(1, this.anim.noise);
    if (chain) this.flurry.fx.appear(p.x, p.y + 1, p.z, 0, 0, 0, 1, true);
    else this.fx.plungeBlink(this._ghostSegs, nSegs, ox, oz, p.x, p.y, p.z);
    g.world?.setPusher?.(0, p.x, p.y, p.z, TUNE.pusher);
    if (!exec) {
      this._slowmo(DEFENSE.ghostep.slowmoTime);
      g.shake?.(0.15);
      if (!chain) {
        this._emit('player:perfectDodge', { attack, tell, streak: this.streak });
        this._emit('player:ghostep', { x: p.x, z: p.z });
      }
    }
    this._plungeAnimSync();
    return true;
  }

  /**
   * The spring-off direction (unit, ground plane): from the head toward where the hero came from.
   * One who came from behind the head (over the body) springs off in front of it on his side.
   */
  _plungeDir(att, pl) {
    const pt = pl.pt, ay = fin(att?.yaw, NaN);
    const fx = Number.isFinite(ay) ? Math.sin(ay) : 0, fz = Number.isFinite(ay) ? Math.cos(ay) : 1;
    let vx = pl.ox - pt.x, vz = pl.oz - pt.z;
    const l = Math.hypot(vx, vz);
    if (l > 0.3) {
      vx /= l;
      vz /= l;
    } else {
      vx = fx; // right under the head: off along its nose
      vz = fz;
    }
    if (vx * fx + vz * fz < -0.3) {
      const side = fx * vz - fz * vx > 0 ? -1 : 1; // which side of the nose he came from
      const a = Math.atan2(fx, fz) + side * PLUNGE_BEHIND_TURN;
      vx = Math.sin(a);
      vz = Math.cos(a);
    }
    pl.dx = vx;
    pl.dz = vz;
  }

  /** The hang point above the head at hang progress u (a short rise that settles: the apex). */
  _plungeHang(pl, u, out) {
    const P = DEFENSE.plunge, rise = 0.32 * (1 - (1 - u) * (1 - u));
    return out.set(pl.pt.x + pl.dx * P.appearBack, pl.pt.y + P.appearUp + rise, pl.pt.z + pl.dz * P.appearBack);
  }

  /** Where he lands on the head: just on his side of the head top. */
  _plungeSeat(pl, out) {
    const P = DEFENSE.plunge;
    return out.set(pl.pt.x + pl.dx * P.rideBack, pl.pt.y - 0.05, pl.pt.z + pl.dz * P.rideBack);
  }

  /** Next plunge phase; the animator re-enters the clip with a short cross-fade (anim.js). */
  _plungePhase(n) {
    this.pl.phase = n;
    this.pl.t = 0;
    this._plungeAnimSync();
    this.anim.play('plunge', PL_BLEND[n] ?? 0.05);
  }

  _tickPlunge(dt) {
    const P = DEFENSE.plunge, pl = this.pl, p = this.position;
    this.want.x = this.want.z = 0;
    pl.t += dt;
    // the head this frame (the wyrm's pose of the last frame); gone (killed and removed, a reset
    // that drops the API): spring off from where he is
    const head = this._plungePoint(pl.att, pl.pt);
    if (!head && pl.phase < PL.FLIP) {
      if (pl.phase === PL.DIVE) this._plungeImpact(); // he still lands his blow
      this._plungeFlip();
    }
    switch (pl.phase) {
      case PL.VANISH:
      case PL.HANG: {
        // the apex holds still: it drifts after a moving head at PLUNGE_HANG_TRACK m/s at most (a
        // spinning tail sweep swung the head, and him with it, round in a wide arc)
        const hang = pl.phase === PL.HANG;
        this._plungeHang(pl, hang ? clamp(pl.t / P.hang, 0, 1) : 0, this._v);
        const d = this._v.distanceTo(p), max = PLUNGE_HANG_TRACK * dt;
        if (d > max && d > 1e-6) p.lerp(this._v, max / d);
        else p.copy(this._v);
        if (!hang && pl.t >= P.vanish) {
          this._plungePhase(PL.HANG);
          this.ghostFx = 1; // resolves out of the cold dissolve over the hang
        } else if (hang && pl.t >= P.hang) {
          pl.from.copy(p); // the dive starts where he hangs and pursues the head
          this._plungePhase(PL.DIVE);
          this.anim.kickCoat(0.6, this.anim.noise);
          this._emit('player:plunge', { execution: pl.exec });
        }
        break;
      }
      case PL.DIVE: {
        const u = clamp(pl.t / P.dive, 0, 1);
        this._plungeSeat(pl, this._v2);
        p.lerpVectors(pl.from, this._v2, u * u); // accelerating onto the head
        if (u >= 1) this._plungeImpact();
        break;
      }
      case PL.RIDE: {
        // riding the head down: keep the offset to its top (eased through a jump of the head)
        this._v.copy(pl.pt).add(pl.off);
        const d = this._v.distanceTo(p), max = PLUNGE_RIDE_MAX * dt;
        if (d > max && d > 1e-6) p.lerp(this._v, max / d);
        else p.copy(this._v);
        if (pl.t >= P.ride) this._plungeFlip();
        break;
      }
      case PL.FLIP: {
        const u = clamp(pl.t / pl.flipDur, 0, 1), f = pl.from, L = pl.land;
        p.x = f.x + (L.x - f.x) * u;
        p.z = f.z + (L.z - f.z) * u;
        p.y = Math.max(0, f.y * (1 - u) + P.flipUp * 4 * u * (1 - u));
        if (u >= 1) this._plungeLand();
        break;
      }
      case PL.LAND:
      default:
        // the landing crouch: free to act after landCancel (attack, roll, guard), then loco
        if (pl.t >= P.landCancel) {
          if (this._tryAction(true, true, false)) return;
          if (this.rmb.held) {
            this._startBlock(0.12);
            return;
          }
          if (pl.t >= P.land * 0.6 && this.intent.len > 0.1) {
            this._toLoco(0.16);
            return;
          }
        }
        if (pl.t >= P.land) this._toLoco(0.16);
    }
    if (!Number.isFinite(p.x + p.y + p.z)) {
      p.set(fin(pl.ox, CONFIG.world.playerSpawn.x), 0, fin(pl.oz, CONFIG.world.playerSpawn.z));
      this._plungeLand();
    }
    this._plungeAnimSync();
  }

  /** The blade meets the head: onPlunge once, the hitstop, the burst, then ride it. */
  _plungeImpact() {
    const P = DEFENSE.plunge, pl = this.pl, g = this.game, p = this.position;
    if (pl.hit) return;
    pl.hit = true;
    this._plungeSeat(pl, p);
    pl.off.subVectors(p, pl.pt);
    const exec = pl.exec;
    const damage = exec ? P.execDamage : P.damage;
    const hp = pl.hitPt;
    hp.x = pl.pt.x;
    hp.y = pl.pt.y - 0.25;
    hp.z = pl.pt.z;
    let dealt = damage;
    if (this._plungeable(pl.att)) {
      try {
        const r = pl.att.onPlunge({ damage, posture: P.posture, point: hp, execution: exec });
        if (Number.isFinite(r)) dealt = r;
      } catch (err) {
        console.error('[player] onPlunge failed', err);
      }
    } else dealt = 0;
    pl.dealt = dealt;
    this._plungePhase(PL.RIDE);
    this._hitstop(P.impactStop, 0.03);
    g.shake?.(exec ? P.execShake : P.impactShake);
    g.world?.gust?.(hp.x, hp.z, 1.4, 8);
    this.anim.kickCoat(0.9, this.anim.noise);
    this.fx.plungeImpact(hp.x, hp.y, hp.z, pl.dx, pl.dz, exec);
    if (dealt > 0) this._emit('player:hitDragon', { damage: dealt, part: 'head', point: { x: hp.x, y: hp.y, z: hp.z }, heavy: true, crit: exec, kind: 'plunge' });
    this._emit('player:plungeHit', { damage: dealt, execution: exec });
    this.flurry.burst(dealt, hp); // the cuts a flurry left hanging open on this blow
  }

  /** Rip the blade out and spring off: a backflip arc to a clear landing in front of the head. */
  _plungeFlip(rMin = undefined) {
    const P = DEFENSE.plunge, pl = this.pl, p = this.position;
    if (!Number.isFinite(p.y) || p.y < 0) p.y = 0;
    pl.from.copy(p);
    this._plungeLanding(pl, pl.land, rMin);
    pl.flipDur = clamp(P.flip[0] + 0.035 * Math.max(0, p.y - 2), P.flip[0], P.flip[1]);
    // facing the head (his takeoff point) from the landing: the flip carries him backward
    const fx = p.x - pl.land.x, fz = p.z - pl.land.z;
    if (fx * fx + fz * fz > 0.04) this.yaw = Math.atan2(fx, fz);
    this._plungePhase(PL.FLIP);
    this.anim.kickCoat(0.8, this.anim.noise);
    if (pl.hit) this.fx.plungeRip(pl.hitPt.x, pl.hitPt.y, pl.hitPt.z, pl.dx, pl.dz);
  }

  /** A clear landing in front of the head along the spring-off direction (turned off the body if
   *  it is in the way), clamped to the arena and resolved against the stones. `rMin`: the nearest
   *  to the head it may be (the flurry's drop-off lands beyond where he hangs). */
  _plungeLanding(pl, out, rMin = DEFENSE.plunge.landMin) {
    const P = DEFENSE.plunge, g = this.game, pt = pl.pt;
    const circles = pl.att?.bodyCircles ?? g.dragon?.bodyCircles;
    const B = CONFIG.world.playerBound;
    const base = Math.atan2(pl.dx, pl.dz);
    for (const da of LAND_TURNS) {
      const a = base + da, sx = Math.sin(a), sz = Math.cos(a);
      for (let r = clamp(fin(rMin, P.landMin), P.landMin, P.landMax); r <= P.landMax + 1e-6; r += 0.75) {
        const x = pt.x + sx * r, z = pt.z + sz * r;
        if (Math.hypot(x, z) > B - 1) break; // farther only leaves the arena
        if (this._inBody(circles, x, z, this.radius + P.landClear)) continue;
        out.set(x, 0, z);
        g.world?.resolve?.(out, this.radius, B);
        if (!Number.isFinite(out.x + out.z)) continue;
        if (Math.hypot(out.x - x, out.z - z) > 1.5 || this._inBody(circles, out.x, out.z, this.radius + 0.2)) continue;
        pl.dx = sx;
        pl.dz = sz;
        return out;
      }
    }
    // cornered: come down where he is (resolve pushes him clear of stones and the arena edge)
    out.set(fin(pl.from.x, pl.ox), 0, fin(pl.from.z, pl.oz));
    g.world?.resolve?.(out, this.radius, B);
    if (!Number.isFinite(out.x + out.z)) out.set(pl.ox, 0, pl.oz);
    return out;
  }

  _inBody(circles, x, z, r) {
    if (!Array.isArray(circles)) return false;
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i];
      if (!c || !(c.r > 0) || !Number.isFinite(c.x + c.z)) continue;
      const m = c.r + r;
      if ((x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) < m * m) return true;
    }
    return false;
  }

  /** Touchdown: the crouch, a short slide, the crit window, a moment of i-frames. */
  _plungeLand() {
    const P = DEFENSE.plunge, pl = this.pl, g = this.game, p = this.position;
    p.set(fin(pl.land.x, p.x), 0, fin(pl.land.z, p.z));
    this._collide();
    if (!Number.isFinite(p.x + p.z)) p.set(pl.ox, 0, pl.oz);
    p.y = 0;
    const tx = pl.pt.x - p.x, tz = pl.pt.z - p.z;
    if (Number.isFinite(tx + tz) && tx * tx + tz * tz > 0.04) this.yaw = Math.atan2(tx, tz);
    this.critTimer = DEFENSE.ghostep.critWindow;
    this.iframeT = P.landIframes;
    const tgt = this._plungeable(pl.att) ? pl.att : null;
    this.assist.target = tgt;
    this.assist.t = tgt ? TUNE.ghostepAssist : 0;
    this.vel.x = this.vel.z = 0; // the flip's momentum goes into the crouch and a short slide
    this._setKb(pl.dx, pl.dz, 0.55);
    this._plungePhase(PL.LAND);
    this.fx.plungeLand(p.x, p.z, pl.dx, pl.dz);
    g.shake?.(0.22);
    g.world?.gust?.(p.x, p.z, 0.8, 4);
    this._emit('player:footstep', { x: p.x, z: p.z, sprint: true });
    this.anim.kickCoat(0.7, this.anim.noise);
  }

  /** What the animator reads (anim.js plunge block). */
  _plungeAnimSync() {
    const pl = this.pl, A = this.plungeAnim, P = DEFENSE.plunge;
    A.phase = pl.phase;
    A.t = pl.t;
    A.exec = pl.exec;
    A.h = this.position.y;
    const dur = pl.phase === PL.VANISH ? P.vanish : pl.phase === PL.HANG ? P.hang : pl.phase === PL.DIVE ? P.dive
      : pl.phase === PL.RIDE ? P.ride : pl.phase === PL.FLIP ? pl.flipDur : P.land;
    A.u = clamp(pl.t / Math.max(1e-3, dur), 0, 1);
  }

  /** Lab / captures: plunge onto the dragon now, from anywhere (even onto a flying wyrm). */
  _debugPlunge(execution = false) {
    const d = this.game.dragon;
    if (!this.alive || !this._plungeable(d) || this.state === 'plunge' || this.state === 'flurry') return false;
    return this._startPlunge(d, !!execution, 'debug', TELL.RED, true);
  }

  /** Lab / tests: the streak of perfect dodges, set by hand. */
  _debugStreak(n) {
    n = clamp(Math.round(fin(Number(n), 0)), 0, 99);
    if (n === this.streak) return n;
    const lost = n ? 0 : this.streak;
    this.streak = n;
    this.streakT = 0;
    this._emit('player:streak', { count: n, lost });
    return n;
  }

  /** Lab / captures: a flurry of `strikes` blows on the boss now, as a perfect dodge at this streak
   *  would start it (`art`: flurry.js ARTS, for this one only). False when it cannot reach it. */
  _debugFlurry(strikes = 3, art = null) {
    const d = this.game.dragon;
    if (!this.alive || this.state === 'plunge' || this.state === 'flurry' || this.state === 'lock') return false;
    const kind = this.flurry.reach(d, true);
    if (!kind) return false;
    const n = clamp(Math.round(fin(Number(strikes), 3)), 1, DEFENSE.flurry.max);
    this._debugStreak(n);
    const pin = this.debug.flurryArt;
    if (typeof art === 'string') this.debug.flurryArt = art;
    let ok = false;
    try {
      ok = this.flurry.start(d, kind === 'air', n, 'debug', TELL.RED);
    } finally {
      this.debug.flurryArt = pin;
    }
    return ok;
  }

  // --- roll --------------------------------------------------------------
  _startRoll() {
    const I = this.intent;
    const back = I.len <= 0.1;
    if (back) {
      this.rollDir.x = -Math.sin(this.yaw);
      this.rollDir.z = -Math.cos(this.yaw);
    } else {
      this.rollDir.x = I.x / I.len;
      this.rollDir.z = I.z / I.len;
      this.yaw = Math.atan2(I.x, I.z); // roll toward the input
    }
    this.rollBack = back;
    this._rollGhostIdx = 0;
    const along = Math.max(0, this.want.x * this.rollDir.x + this.want.z * this.rollDir.z);
    this.want.x = this.rollDir.x * along;
    this.want.z = this.rollDir.z * along;
    this.atk = null;
    this.chargeK = 0;
    this._enter('roll', back ? 'backstep' : 'roll', 0.05);
    if (!back) this.anim.kickCoat(TUNE.rollCoatKick);
    // Breathing Style dodge burst & opening afterimage
    const st = getBreathingStyle(this.stanceId);
    const nSegs = this._sampleGhost();
    this.fx.stanceAfterimage?.(this._ghostSegs, nSegs, this.rollDir.x, this.rollDir.z, st.rgb, true);
    this.fx.stanceBurst?.(this.position.x, this.position.y, this.position.z, st.rgb, st.dodge.sparkCount);
    this._emit('player:roll', { backstep: back, stanceId: st.id });
    this.fx.dust(this.position.x, this.position.z, back ? 5 : 9, back ? 0.7 : 1);
    return true;
  }

  _tickRoll() {
    const R = this.rollBack ? TUNE.backstep : TUNE.roll;
    const st = getBreathingStyle(this.stanceId);
    const dur = R.dur * (st.dodge.durMult || 1);
    const dist = R.dist * (st.dodge.distMult || 1);
    const t = this.stateT;
    const u = clamp(t / dur, 0, 1);
    // fast out of the gate, settling at the end; Serpent curves laterally like a coiling mist-step
    const v = (dist / dur) * (0.6 + 0.8 * (1 - u));
    const curve = st.dodge.curveBias ? Math.sin(u * Math.PI) * st.dodge.curveBias : 0;
    const rx = this.rollDir.x - this.rollDir.z * curve;
    const rz = this.rollDir.z + this.rollDir.x * curve;
    this.want.x = rx * v;
    this.want.z = rz * v;
    // Periodic Breathing Style afterimage drops along the dodge arc
    const ghostCount = st.dodge.afterimages || 3;
    const step = Math.floor(u * ghostCount);
    if (step > this._rollGhostIdx && u < 0.92) {
      this._rollGhostIdx = step;
      const nSegs = this._sampleGhost();
      this.fx.stanceAfterimage?.(this._ghostSegs, nSegs, rx, rz, st.rgb, true);
    }
    if (t >= R.landAt * (st.dodge.durMult || 1) && this._once(1) && !this.rollBack) this.fx.dust(this.position.x, this.position.z, 7, 0.8);
    if (t >= R.attackAfter * (st.dodge.durMult || 1) && this._tryAction(t >= R.rollAfter * (st.dodge.durMult || 1), true, false)) return;
    if (t >= R.moveAfter * (st.dodge.durMult || 1) && (this.intent.len > 0.1 || this.rmb.held)) {
      if (this.rmb.held) this._startBlock(0.1);
      else this._toLoco(0.12);
      return;
    }
    if (t >= dur) this._toLoco(0.12);
  }

  // --- attacks -----------------------------------------------------------
  _startAttack(def) {
    if (!def) return false;
    const light = def.kind === 'light';
    // the counter cut: the first light after a perfect parry winds up faster and crits
    const quick = light && this.time <= fin(this.quickUntil, -Infinity);
    this.quickUntil = -Infinity;
    this.atk = {
      def, t: 0, hit: false, prevT: 0, gust: false, impact: false, flared: false, lunge: null, travel: fin(def.travel, 0),
      quick, crit: quick,
      // hitAt: the attack clock at the contact (-1 none); cutDir: the blade's unit travel there ({x, y, z},
      // world) or null; glintZ: how far up the edge the glint has run (fx.edgeGlint)
      hitAt: -1, cutDir: null, glintZ: null,
      // a heavy press still held: it may become the charge (the swing waits at the coil). A light
      // never waits (ADR-115: the charge moved to the heavy button)
      pending: def.button === 'heavy' && this.hb.held,
      damage: fin(def.damage, 30), poise: fin(def.poise, 12), charge: 0, relT: 0, shaped: false, svx: 0, svz: 0,
    };
    this.chargeK = 0;
    if (!def.keepYaw) this.yaw = this._aimYaw(this.yaw); // commit the swing direction
    // the cross-fade IS the windup: the body eases into the coil pose
    this._enter('attack', 'attack', (def.windup * 0.85) / this._attackSpeed(), true);
    if (!this.atk.pending) this._swingStarted(def, 0);
    return true;
  }

  /** A swing really starts (a held light only once it is released): announce it, glint the gem. */
  _swingStarted(def, charge) {
    this._emit('player:attack', { kind: def.kind, combo: def.combo, charge, name: def.name ?? null });
    this.game.mp?.onLocalMeleeSwing?.(def.kind, def.combo ?? 1, this.yaw, charge);
    if (def.kind !== 'light') this.anim.kickCoat(def.dash ? 0.5 + 0.5 * charge : 0.45);
    this.rig.gem.getWorldPosition(this._gem);
    const gv = this.gemVel;
    this.fx.gemGlint(this._gem.x, this._gem.y, this._gem.z, def.kind === 'light' ? 0.6 : 1, gv.x, gv.z, gv.y);
  }

  _startCharge() {
    this.atk = null;
    if (this.buf.action === 'light' || this.buf.action === 'heavy') this.buf.action = null;
    this.chargeK = chargeStats(this.hb.t).k;
    this.chargeFull = false;
    this._enter('charge', 'charge', 0.16);
    this._emit('player:charge', { t: Math.max(0.25, CHARGE.full - this.hb.t) });
    return true;
  }

  _tickCharge(dt) {
    const L = this.hb;
    if (!this.control) {
      this._toLoco(0.14); // pause / cutscene mid-charge: drop it rather than fire it
      return;
    }
    const st = chargeStats(L.t);
    this.chargeK = st.k;
    if (st.k >= 1 && !this.chargeFull) {
      this.chargeFull = true;
      this._bladePoint(0.95, this._v);
      this.fx.chargeReady(this._v.x, this._v.y, this._v.z, this.position.x, this.position.z);
    }
    if (!L.held) {
      this._releaseCharge(L.t);
      return;
    }
    if (this.buf.action === 'roll') {
      this.buf.action = null;
      this._startRoll();
      return;
    }
    const I = this.intent;
    const sp = TUNE.runSpeed * CHARGE.move;
    this.want.x = I.x * sp;
    this.want.z = I.z * sp;
    const moveYaw = I.len > 0.1 ? Math.atan2(I.x, I.z) : this.yaw;
    this.yaw = dampAngle(this.yaw, this._aimYaw(moveYaw), TUNE.turnRate, dt);
  }

  /** Release the charge: the dashing cleave, whose travel, damage and posture grow with the charge. */
  _releaseCharge(holdT) {
    this._startHeavy(CLEAVE, chargeStats(holdT, CLEAVE));
  }

  /** Start a dashing heavy (`def.dash`: the cleave, the execution's thrust) with `st` = chargeStats. */
  _startHeavy(def, st) {
    this.atk = {
      def, t: 0, hit: false, prevT: 0, gust: false, impact: false, flared: false, pending: false,
      lunge: 0, travel: st.travel, damage: st.damage, poise: st.poise, charge: st.k, relT: 0,
      hitAt: -1, cutDir: null, glintZ: null, // (as _startAttack)
    };
    this.releaseK = st.k;
    this.chargeK = 0;
    this.yaw = this._aimYaw(this.yaw);
    this._enter('heavy', 'attack', def.windup * 0.9, true);
    this._swingStarted(def, st.k);
  }

  /**
   * Step-in assist (REACH.assist): the lunge that carries a swing of `def.reach` into the nearest
   * hurt surface ahead — within `range` m and `arc` rad of the facing, at heights the reach band can
   * touch — never shorter than def.lunge nor longer than def.lunge + max.
   */
  _lungeFor(def) {
    const base = Math.max(0, fin(def.lunge, 0));
    const dr = this.game.dragon, A = REACH.assist;
    if (!this._dragonTargetable(dr) || !Array.isArray(dr.hurtSpheres)) return base;
    const p = this.position, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const top = 1.3 + REACH.up; // a swing at hero height plus the band
    let gap = Infinity;
    for (const h of dr.hurtSpheres) {
      if (!h || !(h.r > 0) || !Number.isFinite(h.x + h.y + h.z)) continue;
      const dy = h.y > top ? h.y - top : 0;
      if (dy >= h.r) continue;
      const rr = Math.sqrt(h.r * h.r - dy * dy); // horizontal radius at the band's top
      const dx = h.x - p.x, dz = h.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (!(dist > 1e-3)) continue;
      const off = Math.acos(clamp((dx * fx + dz * fz) / dist, -1, 1)) - Math.asin(clamp(rr / dist, 0, 1));
      if (off > A.arc) continue;
      gap = Math.min(gap, dist - rr);
    }
    if (!(gap < A.range)) return base;
    return clamp(gap - fin(def.reach, 2) + 0.4, base, base + A.max);
  }

  /** The Lab's attack-speed multiplier (debug.attackSpeed), 1 in play. */
  _attackSpeed() {
    const a = this.atk;
    const quick = a?.quick && a.def && a.t < a.def.windup ? DEFENSE.perfectParry.cutSpeed : 1;
    return clamp(fin(this.debug.attackSpeed, 1) * quick, 0.25, 4);
  }

  _tickAttack(dt) {
    const a = this.atk;
    if (!a) {
      this._toLoco();
      return;
    }
    const d = a.def;
    const W = d.windup, A = d.active, R = d.recovery;
    const sp = this._attackSpeed();
    dt *= sp; // the attack's own clock (the root's speeds below are scaled back, so distances hold)
    if (a.pending) {
      if (!this.hb.held) {
        a.pending = false; // tap: the swing goes ahead
        a.relT = a.t; // its step starts here (the root's step in; a late release compresses it)
        this._swingStarted(d, 0);
      } else if (this.hb.t >= CHARGE.hold) {
        this._startCharge();
        return;
      }
    }
    // a dodge cancels a swing at any point (TUNE.rollCancel's note): the windup, the cut, the recovery
    if (this.buf.action === 'roll' && !a.exec) {
      this.buf.action = null;
      if (this._startRoll()) return;
    }
    a.t = a.pending ? Math.min(W, a.t + dt) : a.t + dt; // a held light waits at the coil
    const t = a.t;
    if (t < W && !d.keepYaw) this.yaw = turnToward(this.yaw, this._aimYaw(this.yaw), TUNE.windupSteer * dt);
    // lunge forward through the strike (stretched by the step-in assist); a dashing heavy's root
    // travel (the cleave, the execution's thrust) is front-loaded through its active frames
    let lv = 0, shaped = false;
    if (d.dash) {
      if (t >= W && t <= W + A) lv = (a.travel / A) * (1.5 - (t - W) / A);
    } else if (a.travel > 0) {
      // a travelling light (the sprint slash): the run's momentum carries on through the windup and
      // the cut, dying out (integrates to a.travel)
      const T = W + A;
      if (!a.pending && t <= T) lv = (a.travel / T) * (1.4 - (0.8 * t) / T);
    } else {
      // (the exact share of the step this frame. Nothing while the button is still held: it may
      // become a charge; a late release starts the step there and compresses it)
      shaped = true;
      const LS = TUNE.lungeShape, l0 = Math.max(W - LS.pre, fin(a.relT, 0)), l1 = Math.max(W + A * LS.end, l0 + LS.min);
      if (!a.pending && t > l0 && t - dt < l1 && dt > 1e-6) {
        if (a.lunge === null) a.lunge = this._lungeFor(d);
        lv = (a.lunge * (smoothstep(l0, l1, t) - smoothstep(l0, l1, t - dt))) / dt;
      }
    }
    this.want.x = Math.sin(this.yaw) * lv * sp;
    this.want.z = Math.cos(this.yaw) * lv * sp;
    a.shaped = shaped; // (_integrate lands the root's velocity on this step's shape)

    if (t >= W + A) {
      const r = (t - W - A) / R;
      const b = this.buf.action;
      // (the next hit waits for the cut to carry through: `chain` of the recovery, combat.js)
      if (b === 'light' && r >= fin(d.chain, 0)) {
        this.buf.action = null;
        if (this._tryExecution()) return;
        const next = d.kind === 'light' ? LIGHT[d.combo % LIGHT.length] : LIGHT[0];
        if (this._startAttack(next)) return;
      } else if (b === 'heavy' && r >= fin(d.chain, 0)) {
        // the heavy branch: after the n-th light its own heavy (combat.js HEAVY); it ends the chain
        this.buf.action = null;
        if (this._tryExecution()) return;
        if (this._startAttack(heavyAfter(d))) return;
      } else if (b === 'heal' && r >= TUNE.rollCancel) {
        this.buf.action = null;
        if (this._startHeal()) return;
      }
      if (this.hb.held && this.hb.t >= CHARGE.hold) {
        this._startCharge();
        return;
      }
      if (r >= TUNE.moveCancel && (this.intent.len > 0.1 || this.rmb.held)) {
        if (this.rmb.held) this._startBlock(0.12);
        else this._toLoco(0.14);
        return;
      }
    }
    if (t >= W + A + R) {
      if (this.rmb.held) this._startBlock(0.14);
      else this._toLoco(0.16);
    }
  }

  // --- flask -------------------------------------------------------------
  _startHeal() {
    if (this.flasks <= 0 && !this.debug.infiniteFlasks) {
      this._emit('player:noFlask');
      return false;
    }
    if (!this.debug.infiniteFlasks) this.flasks--;
    this.healApplied = false;
    this.atk = null;
    this.chargeK = 0;
    this._enter('heal', 'heal', 0.12);
    return true;
  }

  _tickHeal(dt) {
    const I = this.intent, t = this.stateT, H = TUNE.heal;
    this.want.x = I.x * TUNE.healSpeed;
    this.want.z = I.z * TUNE.healSpeed;
    this.yaw = dampAngle(this.yaw, this._aimYaw(I.len > 0.1 ? Math.atan2(I.x, I.z) : this.yaw), 6, dt);
    if (!this.healApplied && t >= H.at) {
      this.healApplied = true;
      const before = this.hp;
      this.hp = Math.min(this.maxHp, this.hp + H.amount);
      this._emit('player:heal', { amount: this.hp - before, flasks: this.flasks });
      const p = this.position;
      this.fx.healBurst(p.x, p.z);
      this.healLight?.kill?.();
      this.healLight = this.game.lights?.add?.({ x: p.x, y: 1.3, z: p.z, color: [0.6, 1.0, 0.35], intensity: 2.2, radius: 4.5, life: 0.9, fade: 0.6, fadeIn: 0.05 }) ?? null;
    }
    if (t >= H.dur) this._toLoco(0.15);
  }

  // --- cast (the wizard's spells, spells.js) ---------------------------------
  /** Wizard / Witch free cast: LMB cycles Arcane Bolt -> Glyph Shards -> Arcane Pulse (a fresh
   *  press within the combo window advances it, otherwise it restarts at Arcane Bolt); RMB starts
   *  the heavy Arcane Wave. Zero cooldown: the only limit is the short cast animation, which a
   *  roll, a step, or the next press cancels. */
  _wandCast(kind) {
    const now = this.time ?? 0;
    if (kind === 'heavy') {
      this._wandCombo = 0;
      this._wandComboT = -Infinity;
      const ok = this._startCast('wandWave');
      if (!ok) this._wandCombo = 0;
      return ok;
    }
    if (!(this._wandCombo >= 1 && this._wandCombo <= 3) || now - fin(this._wandComboT, -Infinity) > 0.95 || now < fin(this._wandComboT, 0)) {
      this._wandCombo = 0;
    }
    this._wandCombo = (fin(this._wandCombo, 0) % 3) + 1;
    const id = ['wandBolt', 'wandShards', 'wandPulse'][this._wandCombo - 1];
    const ok = this._startCast(id);
    if (ok) this._wandComboT = now;
    else this._wandCombo = 0;
    return ok;
  }

  /** Cycle Breathing Style mid-combat (Serpent → Blue-Flame → Tempest) with 180ms transition wave & aura burst. */
  cycleStance(dir = 1) {
    const st = nextBreathingStyle(this.stanceId, dir);
    this.stanceId = st.id;
    this.stanceShiftT = 0.18;
    this.castForm = 1;
    this.castFormT = 0.65;
    this.anim?.kickCoat?.(0.75, this.anim.noise);
    const nSegs = this._sampleGhost();
    this.fx?.stanceAfterimage?.(this._ghostSegs, nSegs, 0, 0, st.rgb, true);
    this.fx?.stanceBurst?.(this.position.x, this.position.y, this.position.z, st.rgb, 20);
    this._emit('player:stance', { stanceId: st.id, name: st.name, hex: st.hex });
    return st;
  }

  /** Begin `id` (spells.js SPELLS): the effect fires at the spell's `castAt`, the state ends at
   *  `castTime`. A dodge (roll) cancels it; walking keeps working at the spell's `moveScale`. */
  _startCast(id) {
    const sp = this.game.spells;
    const def = sp?.def?.(id);
    if (!def) return false;
    if (!sp.ready(id)) {
      sp.fail?.(id, 'cooldown');
      return false;
    }
    this.atk = null;
    this.chargeK = 0;
    this.castId = id;
    this.castFired = false;
    // Map spell/combo step to live Form pip (I / II / III)
    if (id === 'wandBolt') this.castForm = 1;
    else if (id === 'wandShards') this.castForm = 2;
    else if (id === 'wandPulse' || id === 'wandWave' || id === 'avada' || id === 'destruct' || id === 'ward') this.castForm = 3;
    else this.castForm = Math.max(1, (this._wandCombo || 1));
    this.castFormT = 1.25;
    this._emit('player:cast', { spell: id, name: def.name, stanceId: this.stanceId, castForm: this.castForm });
    this._enter('cast', 'cast', 0.1);
    return true;
  }

  _tickCast(dt) {
    const sp = this.game.spells, id = this.castId, def = sp?.def?.(id);
    if (!def) {
      this._toLoco(0.12);
      return;
    }
    const I = this.intent;
    const spd = TUNE.runSpeed * clamp(fin(def.moveScale, 0.5), 0, 1);
    this.want.x = I.x * spd;
    this.want.z = I.z * spd;
    this.yaw = dampAngle(this.yaw, this._aimYaw(I.len > 0.1 ? Math.atan2(I.x, I.z) : this.yaw), 10, dt);
    if (!this.castFired && this.stateT >= fin(def.castAt, 0.3)) {
      this.castFired = true;
      sp.fire(id);
      this.anim?.kickCoat?.(id === 'wandWave' || id === 'avada' || id === 'ward' ? 1.15 : 0.65, this.anim.noise);
    }
    const wand = typeof id === 'string' && id.startsWith('wand');
    if (wand && this.castFired) {
      // keep an attack pressed during the cast buffered until the cast point has passed
      if (this.buf.action === 'light' || this.buf.action === 'heavy' || this.buf.action === 'roll') this.buf.t = this.time;
      // wand casts cancel cleanly: a held direction steps out of the recovery at once ...
      if (I.len > 0.2 && !this.buf.action && !this.buf.spell) {
        this._toLoco(0.06);
        return;
      }
      // ... and the next LMB / RMB chains directly into the combo or the heavy surge
      if (this._tryAction(true, true, false)) return;
    }
    // a roll out of the cast (the buffered dodge), but no attack / flask / recast
    if (this._tryAction(true, false, false)) return;
    if (this.stateT >= fin(def.castTime, 0.6)) this._toLoco(0.14);
  }

  /** A cast in the saddle (player.debug.castWhileFlying): the ride keeps state 'fly' (flight.js owns
   *  the position and the pose), so the spell's clock runs here — same castAt / castTime, same
   *  spells.js effect; the hero never lands to cast. */
  _tickFlyCast(dt) {
    const sp = this.game.spells;
    if (this.castId) {
      const def = sp?.def?.(this.castId);
      if (!def) {
        this.castId = null;
        return;
      }
      this.castT += dt;
      if (!this.castFired && this.castT >= fin(def.castAt, 0.3)) {
        this.castFired = true;
        sp.fire(this.castId);
      }
      if (this.castT >= fin(def.castTime, 0.6)) {
        this.castId = null;
        this.castFired = false;
        this.castT = 0;
      }
      return;
    }
    const id = this.buf.spell;
    if (!id) return;
    if (this.time - this.buf.spellT > TUNE.buffer) {
      this.buf.spell = null;
      return;
    }
    this.buf.spell = null;
    const def = sp?.def?.(id);
    if (!def || !sp.ready(id)) {
      sp?.fail?.(id, 'cooldown');
      return;
    }
    this.castId = id;
    this.castFired = false;
    this.castT = 0;
    this._emit('player:cast', { spell: id, name: def.name });
  }

  // --- wand / staff ---------------------------------------------------------
  /** Cycle the wizard's tools (gear/wizard.js WIZARD_TOOLS). Idle / walking only: rebuilding the rig
   *  mid-swing would restart the pose under it. */
  switchWeapon() {
    if (!this.alive) return false;
    if (!['idle', 'run', 'sprint'].includes(this.state)) return false;
    const lo = this.rig.loadout, cur = lo.weapon;
    const i = WIZARD_TOOLS.indexOf(cur);
    if (i < 0) return false;
    const next = WIZARD_TOOLS[(i + 1) % WIZARD_TOOLS.length];
    this.setLoadout({ ...lo, weapon: next });
    this._emit('player:weapon', { weapon: next });
    return true;
  }

  // --- down / dead -------------------------------------------------------
  _tickKnockdown(dt) {
    const t = this.stateT, p = this.position;
    // he turns square to the blow as he falls (at most a quarter turn, over ~0.15 s)
    if (t < 0.3 && dt > 0) this.yaw = turnToward(this.yaw, this.kdYaw, TUNE.knockdownTurn * dt);
    if (t >= 0.3 && this._once(1)) {
      // the body lands ~half a meter behind the feet (on his front: ahead of them)
      const s = this.kdProne ? 0.6 : -0.6;
      this.fx.dust(p.x + Math.sin(this.yaw) * s, p.z + Math.cos(this.yaw) * s, 12, 1.2);
      this.game.shake?.(0.15);
    }
    if (t >= TUNE.knockdownDur) this._toLoco(0.12);
  }

  _tickDead() {
    if (this.deadDown) return; // he died where he lay: no knee to drop, no body to land
    const t = this.stateT, p = this.position;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    if (t >= 0.5 && this._once(1)) this.fx.dust(p.x, p.z, 5, 0.6);
    if (t >= 1.38 && this._once(2)) {
      this.fx.dust(p.x + fx * 0.6, p.z + fz * 0.6, 14, 1.3);
      this.game.shake?.(0.12);
    }
  }

  _die() {
    if (this.state === 'dead') return;
    this.flight?.cancel?.('death'); // off the broom first: he falls where he hovers
    this.horse?.cancel?.('death'); // ... and out of the saddle (he falls where the horse stood)
    this.dragonMount?.cancel?.('death');
    this.hp = 0;
    this.atk = null;
    this.buf.action = null;
    this.burnT = 0;
    this.burnAcc = 0;
    this.chargeK = 0;
    this.critTimer = 0;
    this.iframeT = 0;
    this.slowmoPending = 0;
    this.blockStunT = 0;
    this._streakEnd();
    this._setLock(false);
    // killed on the ground (falling or lying in the knockdown): he dies where he lies
    const down = this.state === 'knockdown' && this.stateT < TUNE.knockdownDur - TUNE.getUpIframes + 0.1;
    this.deadDown = down;
    this.downFrom = down ? this.stateT : 0;
    this._enter('dead', down ? 'deadDown' : 'dead', down ? 0.22 : this._midMove() ? 0.14 : 0.1);
    this.want.x = this.want.z = 0;
    if (!this.diedEmitted) {
      this.diedEmitted = true;
      this._emit('player:died');
    }
  }

  /** Lose HP unless the Lab's god mode is on (the hit still reacts and reports). */
  _damage(amount) {
    if (this.debug.god || (devState.devUnlocked && devState.godMode)) return;
    this.hp = Math.max(0, this.hp - Math.max(0, fin(amount)));
  }

  _setKb(nx, nz, dist) {
    const v = Math.max(0, fin(dist)) * TUNE.knockbackDecay; // exp decay → total slide = dist
    this.kb.x = fin(nx) * v;
    this.kb.z = fin(nz) * v;
  }

  /** Short freeze-frame, skipped while a longer slow-mo (Ghostep) runs so it can't turn into a freeze. */
  _hitstop(sec, scale = 0.04) {
    const g = this.game;
    if (fin(g.hitstopTimer) > sec && fin(g.hitstopScale, 1) > scale) return;
    g.hitstop?.(sec, scale);
  }

  /**
   * Ghostep slow-mo. game.hitstop keeps the harsher scale for the longer timer, so starting it during
   * a freeze already running (the leap slam freezes on landing, then strikes) would turn the whole
   * slow-mo into a freeze: wait for that freeze to end instead (update() fires the pending one).
   */
  _slowmo(sec) {
    const g = this.game;
    if (fin(g.hitstopTimer) > 0 && fin(g.hitstopScale, 1) < DEFENSE.ghostep.slowmoScale) {
      this.slowmoPending = sec;
      return;
    }
    this.slowmoPending = 0;
    g.hitstop?.(sec, DEFENSE.ghostep.slowmoScale);
  }

  // ------------------------------------------------------------------ movement
  _integrate(dt) {
    if (dt <= 0) return;
    if (this.state === 'fly') return; // the broom sets his position (flight.tick)
    if (this.state === 'ride') return; // the horse sets his position (horse.js)
    if (this.state === 'dragonRide') return; // the rideable dragon sets his position (mountDragon.js)
    const v = this.vel, w = this.want;
    if ((this.state === 'plunge' && this.pl.phase < PL.LAND) || this.state === 'flurry') {
      // in the air / on the head / cutting through his foe: the move's own tick placed him (no body
      // push-out, no ground clamp)
      v.x = v.z = this.kb.x = this.kb.z = 0;
      this.groundVel.x = this.groundVel.z = 0;
      return;
    }
    let lambda;
    switch (this.state) {
      case 'roll':
        v.x = w.x;
        v.z = w.z;
        lambda = 0;
        break;
      case 'attack':
      case 'heavy': {
        lambda = TUNE.attackDamp;
        const a = this.atk;
        if (a?.shaped) {
          // a light's shaped step (`want`): through the filter alone it ran ~2 frames late (74 % of it
          // by the plant, still 0.8-1.4 m/s past the cut). The velocity lands ON the step's shape each
          // frame, and only what it carries beyond the shape it had last frame (atk.svx / svz: a run's
          // momentum into the swing) dies out through the filter. (`want` stays the step's own speed:
          // a roll out of the swing starts from it)
          const k = 1 - Math.exp(-lambda * dt);
          v.x = w.x + (v.x - fin(a.svx, 0)) * (1 - k);
          v.z = w.z + (v.z - fin(a.svz, 0)) * (1 - k);
          a.svx = w.x;
          a.svz = w.z;
          lambda = 0;
        }
        break;
      }
      case 'stagger':
      case 'knockdown':
      case 'guardBreak':
      case 'parry':
      case 'bounce':
      case 'ghostep':
      case 'plunge':
      case 'dead':
        lambda = 10;
        break;
      case 'heal':
        lambda = 12;
        break;
      case 'cast':
        lambda = 12;
        break;
      default:
        lambda = w.x * w.x + w.z * w.z > v.x * v.x + v.z * v.z ? TUNE.accel : TUNE.decel;
    }
    if (lambda) {
      v.x = damp(v.x, w.x, lambda, dt);
      v.z = damp(v.z, w.z, lambda, dt);
    }
    const kd = Math.exp(-TUNE.knockbackDecay * dt);
    this.kb.x *= kd;
    this.kb.z *= kd;

    const p = this.position;
    const ox = p.x, oz = p.z;
    p.x += (v.x + this.kb.x) * dt;
    p.z += (v.z + this.kb.z) * dt;
    this._collide();
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) {
      p.x = fin(ox, CONFIG.world.playerSpawn.x);
      p.z = fin(oz, CONFIG.world.playerSpawn.z);
      v.x = v.z = this.kb.x = this.kb.z = 0;
    }
    p.y = 0;
    this.groundVel.x = damp(this.groundVel.x, (p.x - ox) / dt, 20, dt);
    this.groundVel.z = damp(this.groundVel.z, (p.z - oz) / dt, 20, dt);
    if (!Number.isFinite(this.groundVel.x + this.groundVel.z)) this.groundVel.x = this.groundVel.z = 0;
  }

  _collide() {
    const p = this.position, r = this.radius;
    const circles = this.game.dragon?.bodyCircles;
    if (Array.isArray(circles)) {
      for (let i = 0; i < circles.length; i++) {
        const c = circles[i];
        if (!c || !(c.r > 0) || !Number.isFinite(c.x + c.z)) continue;
        const dx = p.x - c.x, dz = p.z - c.z;
        const min = r + c.r;
        const d2 = dx * dx + dz * dz;
        if (!(d2 < min * min)) continue;
        const d = Math.sqrt(d2);
        if (d > 1e-4) {
          p.x = c.x + (dx / d) * min;
          p.z = c.z + (dz / d) * min;
        } else {
          p.x = c.x - Math.sin(this.yaw) * min;
          p.z = c.z - Math.cos(this.yaw) * min;
        }
      }
    }
    this.game.world?.resolve?.(p, r, CONFIG.world.playerBound);
  }

  // ------------------------------------------------------------------ burn status
  _updateBurn(dt) {
    // takeHit ignores damage on the title / after victory; burn must not finish the hero off there
    const st = this.game.state;
    if (this.burnT > 0 && (st === 'victory' || st === 'title')) this._clearBurn();
    if (this.burnT > 0 && this.alive) {
      this.burnAcc += TUNE.burnDps * Math.min(dt, this.burnT);
      this.burnT -= dt;
      const tick = TUNE.burnDps * TUNE.burnTick;
      while (this.burnAcc >= tick && this.alive) {
        this.burnAcc -= tick;
        this._damage(tick);
        this._emit('player:hurt', { damage: tick, kind: 'burn', hp: this.hp });
        if (this.hp <= 0) this._die();
      }
      if (this.burnT <= 0) {
        this.burnT = 0;
        this.burnAcc = 0;
      }
    }
    const k = this.burnT > 0 ? clamp(this.burnT / 1.5, 0.35, 1) : 0;
    this.fx.flames(dt, k);
    const p = this.position;
    if (k > 0) {
      if (!this.burnLight || this.burnLight.dead) {
        this.burnLight = this.game.lights?.add?.({ x: p.x, y: 1, z: p.z, color: [1, 0.45, 0.12], intensity: 1.4, radius: 3.5, flicker: 0.5, fade: 0.3, fadeIn: 0.1 }) ?? null;
      }
      this.burnLight?.set?.(p.x, 1.0, p.z);
    } else if (this.burnLight) {
      this.burnLight.kill?.();
      this.burnLight = null;
    }
  }

  _clearBurn() {
    this.burnT = 0;
    this.burnAcc = 0;
    if (this.burnLight) {
      this.burnLight.kill?.();
      this.burnLight = null;
    }
  }

  // ------------------------------------------------------------------ sword hits
  /** Point `f` (0 hilt … 1 tip) along the blade, world space (falls back to the chest). */
  _bladePoint(f, out) {
    if (this.sweep.valid) return this.sweep.point(f, out);
    return this.getChestPos(out, true);
  }

  _combat() {
    const sw = this.sweep;
    if (!sw.sample()) return;
    const a = this.atk;
    if (a && !a.pending && (this.state === 'attack' || this.state === 'heavy')) {
      const d = a.def, t = a.t;
      const W = d.windup, end = W + d.active;
      const prevT = a.prevT;
      a.prevT = t;
      const crit = this.critTimer > 0 || !!a.crit;
      const armed = !!this.rig.loadout?.weapon;
      // any overlap of this frame with the active window counts (robust to long frames)
      if (t >= W && prevT <= end + 0.04) {
        // the hit first: a cut that lands this frame draws its contact, not the arc's glint
        if (!a.hit && prevT <= end) this._tryHit(a);
        // the blade meets the world too (ADR-107): what it sweeps through is chipped, cut down, felled
        if (prevT <= end) this._cutWorld(a, sw);
        // (the arc bites as a cut lands: white-hot for 0.06 s of the attack clock after the contact)
        this.fx.trail(sw.pa, sw.pb, sw.a, sw.b, d.kind, crit, true, a.hit && a.hitAt >= 0 && a.t - a.hitAt < 0.06);
        // a glint on the arc's edge as the cut comes through (the cleave cuts late in its dash). The
        // edge runs just past the steel's point (fx.arcAt), not at the end of the reach. A landed
        // cut's core is the beat's one star: a whiff keeps the glint
        if (!a.hit && !a.glint && d.kind !== 'thrust' && t >= W + d.active * (d.kind === 'cleave' ? 0.82 : 0.6)) {
          a.glint = true;
          const f = this.fx.arcAt(d.kind);
          this._tip.lerpVectors(sw.a, sw.b, f);
          this._tipPrev.lerpVectors(sw.pa, sw.pb, f);
          this.fx.arcGlint(this._tip.x, this._tip.y, this._tip.z, this._tip.x - this._tipPrev.x, this._tip.y - this._tipPrev.y, this._tip.z - this._tipPrev.z, !!d.heavy, crit);
        }
        // the sweep's snap flares the coat tails (cosmetic: the animator's own noise, not the RNG)
        if (d.kind === 'light' && !a.flared) {
          a.flared = true;
          this.anim.kickCoat(0.32, this.anim.noise);
        }
      }
      // the edge glint runs up the leading edge as the cut comes in (fx.edgeGlint): from just before
      // the active frames until the cut lands (after the hit test: never a second star on the contact
      // frame) or reaches the arc's glint on a whiff. Not the execution's thrust
      if (armed && !a.hit && d.kind !== 'thrust') {
        const G = EDGE_GLINT, g0 = W - G.lead, g1 = W + d.active * (d.kind === 'cleave' ? G.atCleave : G.at);
        if (t >= g0 && prevT <= g1) {
          const u = clamp((t - g0) / (g1 - g0), 0, 1), z = lerp(G.z[0], G.z[1], u ** G.ease);
          this.fx.edgeGlint(sw, a.glintZ ?? G.z[0], z, this.bladeFar, crit, fin(this.game.realDt, 1 / 60), d.glint === 'ridge');
          a.glintZ = z;
        }
      }
      if (d.kind === 'cleave') {
        if (!a.gust && t >= W) {
          a.gust = true; // the burst forward throws a gust through the grass and a ring of dust
          const p = this.position;
          this.game.world?.gust?.(p.x + Math.sin(this.yaw) * 1.5, p.z + Math.cos(this.yaw) * 1.5, 0.4 + 0.6 * a.charge, 4 + 2 * a.charge);
          this.fx.release(p.x, p.z, a.charge);
        }
        // the cut ends low before him: the blade's wind tears a second gust and dust out of the grass
        if (!a.impact && t >= end - 0.02) {
          a.impact = true;
          sw.point(1, this._tip);
          if (Number.isFinite(this._tip.x + this._tip.z)) {
            this.game.world?.gust?.(this._tip.x, this._tip.z, 0.8 + 0.4 * a.charge, 4 + a.charge);
            this.fx.dust(this._tip.x, this._tip.z, 8 + Math.round(6 * a.charge), 1 + 0.5 * a.charge);
          }
          this.anim.kickCoat(0.5 + 0.3 * a.charge, this.anim.noise);
        }
      } else if (d.kind === 'thrust') {
        if (!a.gust && t >= W) {
          a.gust = true; // the lunge throws a gust through the grass and a ring of dust
          const p = this.position;
          this.game.world?.gust?.(p.x + Math.sin(this.yaw) * 1.5, p.z + Math.cos(this.yaw) * 1.5, 0.4 + 0.6 * a.charge, 4 + 2 * a.charge);
          this.fx.release(p.x, p.z, a.charge);
          sw.point(1, this._tipPrev);
        }
        // the long cyan streak behind the driving point
        if (t >= W && prevT <= end + 0.02) {
          sw.point(1, this._tip);
          this.fx.thrustStreak(this._tipPrev, this._tip, a.charge, crit);
          this._tipPrev.copy(this._tip);
        }
      } else if (d.kind === 'slam' && !a.impact && t >= end - 0.02) {
        a.impact = true;
        this._slamImpact(a);
      }
    } else if (this.state === 'plunge') this._plungeTrail(sw);
    // (the flurry draws its own cuts, flurryFx.js: carried 1 m a frame, the blade's frame-to-frame
    // arc is a wide curl that has nothing to do with the cut)
    sw.commit();
  }

  /** The dive's blade trail: the swept band between frames + a long streak behind the point (the
   *  impact frame draws the last stretch into the head). */
  _plungeTrail(sw) {
    const pl = this.pl, ph = pl.phase;
    sw.point(1, this._tip);
    if (ph === PL.DIVE || (ph === PL.RIDE && pl.streak)) {
      this.fx.trail(sw.pa, sw.pb, sw.a, sw.b, 'slam', pl.exec, false); // (the dive carries the blade: no turn to gate on)
      this.fx.thrustStreak(this._tipPrev, this._tip, 1, pl.exec);
      pl.streak = ph === PL.DIVE;
    } else pl.streak = false;
    this._tipPrev.copy(this._tip);
  }

  /** The slam meets the ground: crystal shards burst at the blade's point (and hit, if the blade
   *  itself missed: d.shards = { radius, height }), a gust, a heavy shake. */
  _slamImpact(a) {
    const d = a.def, g = this.game;
    this.sweep.point(1, this._tip);
    const x = this._tip.x, z = this._tip.z;
    if (!Number.isFinite(x + z)) return;
    this.fx.slamShards(x, z, this.critTimer > 0);
    this.anim.kickCoat(0.6, this.anim.noise); // the impact's blast throws the coat tails out
    g.world?.gust?.(x, z, 1.1, 4.5);
    g.shake?.(d.shake * 0.6);
    this._emit('player:slam', { x, z });
    // the ground takes it: a crack where the point went in, and whatever stands in the shards' reach
    const wb = this._worldBlowOf(a, true);
    if (wb) g.world?.impact?.(x, z, fin(d.shards?.radius, 1.5), fin(a.damage, 60) / 110, wb);
    const S = d.shards;
    if (a.hit || !S) return;
    const dr = g.dragon;
    if (!dr || typeof dr.takeHit !== 'function' || dr.state === 'dead' || dr.state === 'dying') return;
    const spheres = dr.hurtSpheres;
    if (!Array.isArray(spheres) || !spheres.length) return;
    // (viaShards: the blade is in the ground, the shards are the contact: no drawn cut)
    if (bandHit(spheres, x, 0, z, x, 0, z, fin(S.radius, 1.5), fin(S.height, 3), 0, this._hit) > 0) this._applyHit(a, this._hit, true);
  }

  /** This swing as a blow on the world (world.destructibles: one id per swing, so a piece takes it once). */
  _worldBlowOf(a, ground = false) {
    const D = this.game.world?.destructibles;
    if (!D?.swing) return null;
    if (a.wsrc === undefined) a.wsrc = D.swing();
    const o = (this._worldBlow ??= { kind: 'cut', by: 'player', dx: 0, dz: 0, y: 0, src: -1, scar: true });
    o.kind = a.def.heavy ? 'blunt' : 'cut'; // a heavy cut bites stone; a quick one barely marks it
    o.src = a.wsrc;
    o.scar = ground;
    return o;
  }

  /**
   * The swing against the world's breakables (ADR-107): each piece the blade sweeps through takes one
   * blow per swing, as hard as the cut (POWER = its damage / 110: a full cleave fells a tree). What
   * falls, falls away from him: stand so the thing is between you and the foe.
   */
  _cutWorld(a, sw) {
    const o = this._worldBlowOf(a);
    if (!o) return;
    const p = this.position;
    o.dx = (sw.a.x + sw.b.x) * 0.5 - p.x;
    o.dz = (sw.a.z + sw.b.z) * 0.5 - p.z;
    o.y = Math.min(sw.a.y, sw.b.y) - 0.3;
    const n = this.game.world.destructibles.sweep(sw.a.x, sw.a.z, sw.b.x, sw.b.z, REACH.radius, fin(a.damage, 30) / 110, o);
    if (n > 0 && !a.wfelt) {
      a.wfelt = true; // the hand feels it: one small jolt per swing
      this.game.shake?.(a.def.heavy ? 0.12 : 0.05);
    }
  }

  _tryHit(a) {
    if (a.exec) {
      this._executeHit(a);
      return;
    }
    // Multiplayer PvP: check remote player hitboxes when in a PvP duel.
    const mp = this.game.mp;
    if (mp?.isPvp) {
      const peers = mp.getPvpTargets();
      if (peers.length > 0) {
        const sw = this.sweep;
        const spheres = peers.map((t) => ({ x: t.x, y: (t.y ?? 0) + 1.0, z: t.z, r: t.r ?? 0.78, part: 'body', _mpTarget: t }));
        const h = this._hit;
        if (sw.test(spheres, h, fin(a.def.up, REACH.up))) {
          const tgt = h.sphere._mpTarget;
          if (tgt && !tgt.shield) {
            a.hit = true;
            a.hitAt = a.t;
            const d = a.def;
            const dmg = Math.round(fin(a.damage, 28));
            const pt = { x: h.x, y: h.y, z: h.z };
            mp.reportPvpHit(tgt.id, dmg, d.kind === 'heavy' ? 'heavy' : d.kind === 'cleave' ? 'cleave' : 'light', pt);
            this.bladeFlare = Math.max(this.bladeFlare, d.heavy ? TUNE.bladeFlare.hit[1] : TUNE.bladeFlare.hit[0]);
            this.game.shake?.(d.heavy ? 0.22 : 0.1);
            this.fx.contact(pt, d.contact ?? 'light', null, false, fin(a.charge, 0));
            return;
          }
        }
      }
    }
    const dr = this.game.dragon;
    if (!dr || typeof dr.takeHit !== 'function') return;
    if (dr.state === 'dead' || dr.state === 'dying') return;
    const spheres = dr.hurtSpheres;
    if (!Array.isArray(spheres) || !spheres.length) return;
    const h = this._hit;
    if (!this.sweep.test(spheres, h, fin(a.def.up, REACH.up))) return;
    this._applyHit(a, h);
  }

  /**
   * Deal one swing's damage at contact h {sphere, x, y, z} (the upright gameplay point the hit test
   * found). The cut is DRAWN where the drawn blade meets the drawn body (_contactPoint): the FX, his
   * spray and the damage number go there, and the camera is thrown along the cut. `viaShards`: the
   * slam's ground burst hit (the blade is in the ground: no drawn cut).
   */
  _applyHit(a, h, viaShards = false) {
    const dr = this.game.dragon;
    a.hit = true; // one hit per swing

    const d = a.def, heavy = !!d.heavy;
    const part = typeof h.sphere.part === 'string' ? h.sphere.part : 'body';
    const crit = this.critTimer > 0 || !!a.crit;
    const damage = a.damage * (crit ? DEFENSE.ghostep.critMult : 1); // raw: the dragon applies part multipliers
    const dir = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; // the facing: the shove
    const C = !viaShards && this._contactPoint(dr, d.kind, this._cut) ? this._cut : null;
    const point = C ? { x: C.x, y: C.y, z: C.z } : { x: h.x, y: h.y, z: h.z };
    const cut = C ? { x: C.gx, z: C.gz } : null; // the blade's ground-plane travel: his spray
    const dp = dr.position, x0 = fin(dp?.x, NaN), y0 = fin(dp?.y, NaN), z0 = fin(dp?.z, NaN);
    let dealt = damage;
    try {
      // (`reel` 2: a blow that throws a duelist out of what he is doing, the Rising Crescent)
      const r = dr.takeHit({ damage, part, point, dir, cut, poise: a.poise, heavy, crit, swing: true, ...(d.reel ? { reel: d.reel } : null) });
      if (Number.isFinite(r)) dealt = r;
    } catch (err) {
      console.error('[player] dragon.takeHit failed', err);
    }
    // his shove: a duelist's takeHit moves him at once (TUNING.hitStun push), and the freeze holds the
    // frame he is drawn in after it: the cut goes with his drawn body (his spray did the same)
    const mx = fin(dp?.x, NaN) - x0, my = fin(dp?.y, NaN) - y0, mz = fin(dp?.z, NaN) - z0;
    if (Number.isFinite(mx + my + mz) && mx * mx + my * my + mz * mz < 1) {
      point.x += mx;
      point.y += my;
      point.z += mz;
      if (C) {
        C.x += mx;
        C.y += my;
        C.z += mz;
      }
    }
    // (this.atk may be gone: a deflect or a trade clash bounced him)
    const guarded = (!!a.guarded || !!a.traded) && dealt === 0;
    // (the slam's ground shards: the blade is in the ground, no cut: no cut weight, no blade sound)
    this._emit('player:hitDragon', { damage: dealt, part, point, heavy, crit, kind: d.kind, guarded, combo: d.combo ?? 1, weight: viaShards ? null : d.contact ?? (heavy ? 'slam' : 'light'), shards: viaShards });
    // turned by a guard: the guard draws the clash and sets its own freeze; no cut, no sparks of his
    if (guarded) return;
    if (dealt > 0) this._guardGain(heavy ? GUARD.hit.heavy : GUARD.hit.light);
    // (the steel flares at its own contact: not when the shards hit and the blade is in the ground)
    if (!viaShards) this.bladeFlare = Math.max(this.bladeFlare, heavy || crit ? TUNE.bladeFlare.hit[1] : TUNE.bladeFlare.hit[0]);
    // the contact, for the animator and other areas: when (the attack clock: anim.js attackPose's bite;
    // −1 = none) and which way the blade went
    a.hitAt = a.t;
    a.cutDir = this._cutDir(C, a.cutDir);
    const HF = HIT_FEEL.crit, k = fin(a.charge, 0);
    this._hitstop(fin(d.hitstop, 0.05) * (crit ? HF.stop : 1) * (d.kind === 'cleave' ? 1 + 0.3 * k : 1));
    this.game.shake?.(fin(d.shake, 0) * (crit ? HF.shake : 1));
    const pm = feel(d.punch, k) + (crit ? HF.punch : 0);
    if (pm > 0) this.game.punch?.(pm);
    const km = feel(d.kick, k) * (crit ? HF.kick : 1);
    if (km > 0 && C) this.game.kick?.(C.cx, C.cy, C.cz, km);
    if (!viaShards) this.fx.contact(point, d.contact ?? 'light', C, crit || dr.broken === true, k);
    if (C) this._edgeFlash(C, heavy, crit, d.glint === 'ridge');
    if (d.kind === 'cleave') this.fx.cleaveImpact(point.x, point.y, point.z, C ? C.gx : dir.x, C ? C.gz : dir.z, k, crit, true);
  }

  /** The unit world travel of the blade at contact C (into `out`, reused), or null without one. */
  _cutDir(C, out) {
    const l = C ? Math.hypot(C.cx, C.cy, C.cz) : 0;
    if (!(l > 1e-6) || !Number.isFinite(l)) return null;
    const o = out ?? { x: 0, y: 0, z: 0 };
    o.x = C.cx / l;
    o.y = C.cy / l;
    o.z = C.cz / l;
    return o;
  }

  /**
   * Where a landed cut is DRAWN (→ out; false when there is no drawn body or no blade): the hit test
   * runs on the upright gameplay bodies (unleaned, unscaled), so its point floats 13-65 px off the
   * drawn blade and the drawn body at the game camera. Here the drawn blade's stretch from
   * CUT_LOOK.from to the arc's edge (fx.arcAt) is met with the boss's DRAWN hurt spheres
   * (dr.drawnPoint, × dr.drawScale; identity without one, the wyrm): the nearest sphere to that
   * stretch; the contact is on the blade, moved CUT_LOOK.toBody of the way onto its surface (and at
   * most CUT_LOOK.offMax off it; on the blade where it is inside). Fills out { x, y, z, f (along the
   * hit segment), cx, cy, cz (the blade's travel there since last frame, less the hero's own), gx, gz
   * (its unit ground-plane direction; the facing if it has none), ex, ey, ez (the blade's unit
   * direction) }. No allocation.
   */
  _contactPoint(dr, kind, out) {
    const sw = this.sweep, H = dr?.hurtSpheres;
    if (!sw.valid || !Array.isArray(H) || !H.length) return false;
    const f0 = CUT_LOOK.from, f1 = this.fx.arcAt(kind);
    const A = this._cA.lerpVectors(sw.a, sw.b, f0), B = this._cB.lerpVectors(sw.a, sw.b, f1);
    const abx = B.x - A.x, aby = B.y - A.y, abz = B.z - A.z, l2 = abx * abx + aby * aby + abz * abz;
    if (!(l2 > 1e-8)) return false;
    const toDrawn = typeof dr.drawnPoint === 'function', sc = toDrawn ? fin(dr.drawScale, 1) : 1;
    const S = this._cS;
    let best = Infinity, bu = 0, px = 0, py = 0, pz = 0, sx = 0, sy = 0, sz = 0, br = 0, bd = 0;
    for (let i = 0; i < H.length; i++) {
      const q = H[i];
      if (!q || !(q.r > 0)) continue;
      S.set(q.x, q.y, q.z);
      if (toDrawn) dr.drawnPoint(S);
      if (!Number.isFinite(S.x + S.y + S.z)) continue;
      const r = q.r * sc;
      const u = clamp(((S.x - A.x) * abx + (S.y - A.y) * aby + (S.z - A.z) * abz) / l2, 0, 1);
      const qx = A.x + abx * u, qy = A.y + aby * u, qz = A.z + abz * u;
      const dd = Math.hypot(qx - S.x, qy - S.y, qz - S.z), g = dd - r;
      if (g < best) {
        best = g;
        bu = u;
        px = qx;
        py = qy;
        pz = qz;
        sx = S.x;
        sy = S.y;
        sz = S.z;
        br = r;
        bd = dd;
      }
    }
    if (best === Infinity) return false;
    const P = this._cP.set(px, py, pz);
    if (best > 0 && bd > 1e-6) {
      // the sphere's surface point nearest the blade, and toBody of the way there from the blade (at
      // most offMax off the surface: a wide gap is the reach band's, the cut lands on the body)
      const k = br / bd, T = Math.max(CUT_LOOK.toBody, 1 - CUT_LOOK.offMax / best);
      P.x += (sx + (px - sx) * k - px) * T;
      P.y += (sy + (py - sy) * k - py) * T;
      P.z += (sz + (pz - sz) * k - pz) * T;
    }
    out.x = P.x;
    out.y = P.y;
    out.z = P.z;
    out.f = f0 + bu * (f1 - f0);
    // the blade's travel at f since last frame (pa / pb: _combat commits after the hit), less the
    // root's own (the cleave's dash would tilt the cut forward)
    const cur = this._cA.lerpVectors(sw.a, sw.b, out.f), prev = this._cB.lerpVectors(sw.pa, sw.pb, out.f);
    const gdt = fin(this.game.dt, 0);
    out.cx = cur.x - prev.x - fin(this.groundVel.x, 0) * gdt;
    out.cy = cur.y - prev.y;
    out.cz = cur.z - prev.z - fin(this.groundVel.z, 0) * gdt;
    const gl = Math.hypot(out.cx, out.cz);
    if (gl > 1e-4) {
      out.gx = out.cx / gl;
      out.gz = out.cz / gl;
    } else {
      out.gx = Math.sin(this.yaw);
      out.gz = Math.cos(this.yaw);
    }
    const ex = sw.b.x - sw.a.x, ey = sw.b.y - sw.a.y, ez = sw.b.z - sw.a.z, el = Math.hypot(ex, ey, ez) || 1;
    out.ex = ex / el;
    out.ey = ey / el;
    out.ez = ez / el;
    return Number.isFinite(out.x + out.y + out.z + out.f + out.cx + out.cy + out.cz + out.gx + out.gz + out.ex + out.ey + out.ez);
  }

  // ------------------------------------------------------------------ fx / visuals
  /** A foot touches down (the gait's planner, the thrust dash's steps): `dust` (0..1, optional)
   *  kicks up a puff of its own size (the dash's bounding steps). */
  _footstep(side, dust = 0) {
    const leg = side < 0 ? this.rig.legs.R : this.rig.legs.L;
    leg.foot.getWorldPosition(this._v);
    const sprint = this.state === 'sprint';
    this._emit('player:footstep', { x: this._v.x, z: this._v.z, sprint });
    if (dust > 0) this.fx.dust(this._v.x, this._v.z, Math.round(3 + 5 * dust), 0.5 + 0.6 * dust);
    else if (sprint) this.fx.dust(this._v.x, this._v.z, 2, 0.4);
  }

  _updateFx(dt) {
    const p = this.position;
    if (this.state === 'heal') {
      const t = this.stateT;
      this.fx.healTick(dt, p.x, p.z, smoothstep(0.27, 0.5, t) * (1 - smoothstep(0.7, 0.84, t)));
    }
    if (this.healLight) {
      if (this.healLight.dead) this.healLight = null;
      else this.healLight.set?.(p.x, 1.3, p.z);
    }
    const sw = this.sweep;
    if (this.state === 'lock' && dt > 0) {
      const x = this._lockCross();
      if (x && this.stateT > 0.12) clashGrind(this.game, x.x, x.y, x.z, 0.4 + 0.6 * this.recoil);
    }
    const armed = !!this.rig.loadout?.weapon; // no weapon equipped: no blade halo, no gem glow
    // the roll's sliding kneel (the root still carries 4-6 m/s through it): dust and torn grass
    // off the shin and the planted foot, cold sparks off the point dragging behind
    if (this.state === 'roll' && !this.rollBack && dt > 0) {
      const t = this.stateT, S = ROLL_SLIDE;
      const k = smoothstep(S[0] - 0.02, S[0] + 0.03, t) * (1 - smoothstep(S[1] - 0.05, S[1], t));
      const gx = this.groundVel.x, gz = this.groundVel.z, sp = Math.hypot(gx, gz);
      if (k > 0.01 && sp > 0.3) {
        const dx = gx / sp, dz = gz / sp;
        this.rig.legs.R.shin.getWorldPosition(this._v);
        this.fx.skid(dt, 0, this._v.x, this._v.z, dx, dz, sp, k);
        this.rig.legs.L.foot.getWorldPosition(this._v);
        this.fx.skid(dt, 1, this._v.x, this._v.z, dx, dz, sp, 0.55 * k);
        if (sw.valid) {
          sw.point(1, this._v);
          if (this._v.y < 0.14) this.fx.scrape(dt, this._v.x, this._v.y, this._v.z, dx, dz, sp * k);
        }
      }
    }
    // the plunge: cold motes gathering on him through the hang, embers spurting from the wound while
    // he rides the head
    const hidden = (this.state === 'plunge' && this.pl.phase === PL.VANISH) || (this.state === 'flurry' && this.flurry.hidden);
    this.flurry.draw(dt); // the cuts it left hanging; the wake of a pass
    if (this.state === 'plunge' && dt > 0) {
      const pl = this.pl;
      if (pl.phase === PL.HANG) {
        this.getChestPos(this._v, true);
        this.fx.plungeHang(dt, this._v.x, this._v.y, this._v.z);
      } else if (pl.phase === PL.RIDE && pl.hit) {
        this.fx.plungeRide(dt, pl.hitPt.x, pl.pt.y - 0.1, pl.hitPt.z, pl.dx, pl.dz, 1 - smoothstep(0.5, 1, this.plungeAnim.u));
      }
    }
    if (sw.valid) {
      if (this.state === 'charge') this.fx.chargeTick(dt, sw.a, sw.b, this.chargeK);
      else if (this.critTimer > 0 && this.alive) this.fx.critTick(dt, sw.a, sw.b);
      // the blade's dot halo: dim at idle, brighter while it glows (strikes, charge, crit)
      if (this.alive && this.object3d.visible !== false && !hidden && armed) {
        const bu = this.rig.materials.blade.uniforms;
        this.fx.bladeHalo(dt, clamp((bu.uInkGlow.value - 0.16) * 0.8 + TUNE.bladeFlare.halo * this.bladeFlare, 0.25, 2), this.bladeFar);
      }
    }
    // the violet gem: an always-on glow point, idle glints, a fast flicker while charging. Every
    // gem particle moves with the hilt's own velocity (not the root's), so nothing is left behind
    // by a swing or the lunge.
    this.rig.gem.getWorldPosition(this._gem);
    const gv = this.gemVel, gp = this._gemPrev;
    if (dt > 0 && Number.isFinite(gp.x)) {
      gv.x = clamp((this._gem.x - gp.x) / dt, -30, 30);
      gv.y = clamp((this._gem.y - gp.y) / dt, -30, 30);
      gv.z = clamp((this._gem.z - gp.z) / dt, -30, 30);
    }
    gp.copy(this._gem);
    if (this.state !== 'dead' && this.object3d.visible !== false && !hidden && armed) {
      const charging = this.state === 'charge';
      this.fx.gemTick(dt, this._gem.x, this._gem.y, this._gem.z, charging ? 0.5 + this.chargeK : 0.35, gv.x, gv.z, gv.y);
      this.gemT -= dt;
      if (this.gemT <= 0) {
        // (the animator's own noise: a cosmetic timer must not move the AI's seeded Math.random)
        this.gemT = charging ? 0.22 : TUNE.gemGlintEvery * (0.6 + 0.8 * this.anim.noise());
        // only while the hilt is steady: a glint left behind by a fast swing floats off the gem
        if (charging || LOCO.has(this.state)) this.fx.gemGlint(this._gem.x, this._gem.y, this._gem.z, charging ? 0.5 + 0.5 * this.chargeK : 0.45, gv.x, gv.z, gv.y);
      }
    }
  }

  _updateMaterials(dt) {
    const M = this.rig.materials;
    // glyph cells follow the view distance: in-game size at the 36 m camera, a ~30-row field in
    // the Lab / showroom close-ups (hero.md §7)
    const cam = this.game.camera?.position;
    if (cam) {
      const p = this.position;
      const d = Math.hypot(cam.x - p.x, cam.y - p.y - 1.1, cam.z - p.z);
      if (Number.isFinite(d)) {
        this.viewDist = d;
        this.glyphScale = setHeroGlyphScale(this.rig.mats, d);
      }
    }
    const far = smoothstep(10, 28, this.viewDist); // 0 in close-ups … 1 at the game camera
    this.flash = Math.max(0, this.flash - dt * 6);
    const plunging = this.state === 'plunge', flurrying = this.state === 'flurry';
    // (the flurry holds its cold cast for as long as it runs: its own clock is real time)
    if (!flurrying) this.ghostFx = Math.max(0, this.ghostFx - dt * (plunging ? TUNE.plungeFade : TUNE.ghostepFade));
    const burnTarget = this.burnT > 0 ? 0.28 + 0.1 * Math.sin(this.time * 17) : 0;
    this.burnGlow = damp(this.burnGlow, burnTarget, 8, dt);
    // Ghostep / plunge reappear: cells resolve out of a cold dissolve, ink tinted blue-white (the
    // plunge's vanish: gone entirely until he reappears above the head)
    const gk = this.ghostFx;
    const dissolve = (plunging && this.pl.phase === PL.VANISH) || (flurrying && this.flurry.hidden) ? 1 : smoothstep(0.55, 1, gk) * 0.85;
    // through the hang and the dive he keeps a cold cast: it parts him from the wyrm's grey scales
    // (the flurry: a full cold cast, so the dark coat reads against the night between two blinks)
    const tk = flurrying ? 1 : plunging && (this.pl.phase === PL.HANG || this.pl.phase === PL.DIVE) ? Math.max(gk, 0.4) : gk;
    // Breathing Style aura shimmer on stance shift & spell release
    const stInfo = getBreathingStyle(this.stanceId);
    const sShift = stanceShiftEnvelope(this.stanceShiftT, 0.18);
    const castPulse = this.state === 'cast' ? 0.55 : this.castFormT > 0 ? clamp(this.castFormT * 0.25, 0, 0.25) : 0;
    const auraK = Math.max(sShift * 0.85, castPulse);
    const tr = 1 + tk * 0.8 + auraK * (stInfo.rgb[0] * 0.9 - 0.1);
    const tg = 1 + tk * 1.4 + auraK * (stInfo.rgb[1] * 0.9 - 0.1);
    const tb = 1 + tk * 2.6 + auraK * (stInfo.rgb[2] * 0.9 - 0.1);
    for (const m of this.rig.mats) {
      const u = m.uniforms;
      u.uFlash.value = this.flash * 0.85;
      u.uDissolve.value = dissolve;
      u.uTint.value.setRGB(Math.max(0.2, tr), Math.max(0.2, tg), Math.max(0.2, tb));
      if (m !== M.blade && m !== M.bladeTip && m !== M.flask && m !== M.gem) u.uGlow.value = this.burnGlow + auraK * 0.22;
    }
    // blade: dark faceted flats with the icy edge / ridge seams always lit (a slow shimmer),
    // flaring through every strike, rising with the charge (the thrust stays hot through its
    // follow-through) and pulsing in the crit window. At the game camera the 0.09 m blade is ~4 px
    // wide and its seams are sub-pixel, so the flats self-light more with distance: the sword stays
    // the brightest thing on the hero there, while close-ups keep dark steel with glowing edges.
    // (lean reference match: 2.3 → 1.25 × far: the self-lit blade bloomed into a halo that hid his body)
    const restInk = 0.6 + 1.0 * far;
    let ink = restInk + 0.08 * Math.sin(this.time * 2.6), glow = 1.45 + 0.15 * Math.sin(this.time * 3.7);
    const a = this.atk, st = this.state;
    if (st === 'charge') {
      const k = this.chargeK;
      ink = 1.0 + 1.6 * k + (this.chargeFull ? 0.3 * Math.sin(this.time * 18) : 0);
      glow = 1.0 + 0.8 * k;
    } else if (a && (st === 'attack' || st === 'heavy') && !a.pending) {
      const d = a.def, t = a.t;
      if (t >= d.windup - 0.06 && t <= d.windup + d.active + 0.12) {
        // relative to rest: at the game camera the rest ink is already 1.6 and the rest glow 1.45 (a
        // flat 1.6 / 1.25 left a light strike no brighter than the idle blade there, its seams dimmer)
        ink = Math.max(d.heavy ? 2.2 : 1.6, restInk + (d.heavy ? 0.6 : 0.3));
        glow = Math.max(1.45, d.heavy ? 1.6 : 1.5);
      }
      if (d.dash) {
        const fade = 1 - smoothstep(d.windup + d.active, d.windup + d.active + 0.3, t);
        ink = Math.max(ink, (1.2 + 1.4 * this.releaseK) * fade);
        glow = Math.max(glow, (1.0 + 0.6 * this.releaseK) * fade);
      }
    } else if (flurrying) {
      // the flurry: the blade blazes through every cut; an art's coil winds its light up
      const k = clamp(this.flurry.glow, 0, 1);
      ink = 1.5 + 1.3 * k + (k > 0.6 ? 0.25 * Math.sin(this.time * 40) : 0);
      glow = 1.25 + 0.5 * k;
    } else if (plunging) {
      // the plunge: the blade blazes from the hang through the ride, cooling through the flip
      const ph = this.pl.phase;
      if (ph >= PL.HANG && ph <= PL.RIDE) {
        ink = ph === PL.HANG ? 1.8 + 0.3 * Math.sin(this.time * 30) : 2.6;
        glow = ph === PL.HANG ? 1.4 : 1.7;
      } else if (ph === PL.FLIP) {
        ink = Math.max(ink, 1.6);
        glow = Math.max(glow, 1.25);
      }
    }
    if (this.critTimer > 0) {
      ink = Math.max(ink, 1.3 + 0.4 * Math.sin(this.time * 14));
      glow = Math.max(glow, 1.2);
    }
    if (!this.alive) {
      ink *= 0.5;
      glow *= 0.4;
    }
    const bu = M.blade.uniforms, tu = M.bladeTip.uniforms;
    const bdt = flurrying ? this.flurry.animDt : dt; // (the flurry's blade follows real time)
    bu.uInkGlow.value = bdt > 0 ? damp(bu.uInkGlow.value, ink, 18, bdt) : dt > 0 ? bu.uInkGlow.value : ink;
    bu.uGlow.value = bdt > 0 ? damp(bu.uGlow.value, glow, 14, bdt) : dt > 0 ? bu.uGlow.value : glow;
    tu.uInkGlow.value = bu.uInkGlow.value + 0.3; // the point stays the brightest steel
    tu.uGlow.value = bu.uGlow.value;
    // far away the chevrons grow to fill their cells, so the ~4 px blade reads as a solid cyan line
    bu.uGlyphZoom.value = tu.uGlyphZoom.value = 0.72 - 0.26 * far;
    // … and the dark steel between them lights up too (gaps are base × light)
    bu.uBase.value.setRGB(BLADE_BASE[0] + 0.2 * far, BLADE_BASE[1] + 0.36 * far, BLADE_BASE[2] + 0.5 * far);
    this.bladeFar = far;
    {
      // the flare where the game camera sees it: part 17's pass gains (the art pass compresses luma, so
      // uInkGlow alone does not read at 36 m; the fill gain is linear past the far HDR cap, and the
      // blade there is one 4 px cell of mostly silhouette line, so its ink AND rim lines flare too).
      // Part 17 is only the hero's sword (gear/wanderer.js M.blade / M.bladeTip; HERO_INK.bladeTip
      // writes it last). ABSOLUTE values every frame: another buildHero (the boss's, setLoadout) resets
      // the shared arrays; at g = 1 this writes exactly the HERO_INK base
      const F = TUNE.bladeFlare, B = HERO_INK.bladeTip, P = B.part;
      const inStrike = !!a && (st === 'attack' || st === 'heavy') && !a.pending && a.t >= a.def.windup - 0.06 && a.t <= a.def.windup + a.def.active + 0.12;
      const g = this.alive ? 1 + (inStrike ? (a.def.heavy ? F.strike[1] : F.strike[0]) : 0) + this.bladeFlare : 1;
      if (Number.isFinite(g)) {
        const U = this.game.U, lk = 1 + F.line * (g - 1), rl = B.rimLine ?? B.line;
        const pf = U?.uHeroPartFill?.value?.[P], pi = U?.uHeroPartInk?.value?.[P], pr = U?.uHeroPartRim?.value?.[P];
        if (pf) pf.x = (B.fillGain ?? 1) * g;
        if (pi) pi.w = B.line[3] * lk;
        if (pr) pr.w = rl[3] * lk;
      }
      // (after the write: the contact frame shows the full flare; game dt, so it holds through the freeze)
      this.bladeFlare = Math.max(0, this.bladeFlare - (Number.isFinite(dt) ? dt : 0) / F.fall);
    }
    // the violet gem breathes; burns brighter while charging and through heavy swings
    const heavyNow = st === 'charge' || flurrying || (plunging && this.pl.phase <= PL.RIDE) || (!!a && !!a.def?.heavy && (st === 'attack' || st === 'heavy'));
    const gemTarget = (heavyNow ? 1.6 : 0.8) + 0.25 * Math.sin(this.time * 2.1) + (st === 'charge' ? 0.8 * this.chargeK : 0);
    const gu = M.gem.uniforms;
    gu.uGlow.value = dt > 0 ? damp(gu.uGlow.value, gemTarget, 10, dt) : gemTarget;
    gu.uInkGlow.value = 0.45 + 0.4 * gu.uGlow.value; // saturated violet, not blown out to white
  }

  // ------------------------------------------------------------------ debug (Lab)
  _debugHeal() {
    if (!this.alive) return false;
    this.hp = this.maxHp;
    this.guard = this.maxGuard;
    this.guardWait = 0;
    this._clearBurn();
    return true;
  }

  _teleport(x, z) {
    x = Number(x);
    z = Number(z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const p = this.position;
    if (this.state === 'plunge' || this.state === 'flurry') {
      this.flurry.clear();
      this._toLoco(0.1); // a Lab teleport ends a plunge / a flurry on the ground
    }
    p.set(x, 0, z);
    this._collide();
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) p.set(x, 0, z);
    this.vel.x = this.vel.z = this.kb.x = this.kb.z = 0;
    this.want.x = this.want.z = 0;
    this.groundVel.x = this.groundVel.z = 0;
    this.sweep.valid = false;
    this.anim.teleported();
    this.game.world?.setPusher?.(0, p.x, 0, p.z, TUNE.pusher);
    return true;
  }

  _debugKill() {
    if (!this.alive) return false;
    this.hp = 0;
    this._die();
    return true;
  }

  _emit(name, data) {
    this.game.events?.emit(name, data);
  }
}
// --- Auto-play: perfect parries, perfect dodges, clean cuts -------------------------------
// The Lab's PLAYER → Auto-play toggle (also `?auto=1`): a bot that fights by the same rules the
// player is held to. It listens to the game's own cues (`combat:tell` / `combat:flash`, emitted by
// the wyrm, its fire, bullets and hazards alike) and answers every impact at the last moment:
//   · a PARRY tapped inside DEFENSE.perfectParryWindow (a perfect parry: posture x1.5 + the counter
//     cut, which the bot follows with the quick light),
//   · a DODGE started inside DEFENSE.perfectDodgeWindow for a red / black blow (the plunge / the
//     Ghostep / the flurry, as for the player),
// and between them it closes to its reach and cuts. It ADDS to the player: movement, attacks,
// teleport, spells, block and the rest are read as usual, and the bot layers its perfect answers on
// top (with no stick input it closes in and circles by itself). Turn it off in the Lab to drop the bot.
const AP = {
  flashLead: 0.35, // TUNING.flashLead (dragon/tuning.js): a flash is this long before impact
  parryAt: 0.075, // s before impact the guard is tapped (perfectParryWindow = 0.08)
  dodgeAt: 0.13, // s before impact the roll starts (perfectDodgeWindow = 0.2)
  cutGap: 0.3, // no cut is started with an impact closer than this
  healGap: 0.9, // ... nor a flask
  reach: 3.2, // m from the lock point: cut from here
  close: 2.0, // m: closer than this and he steps off the body
  sprintAt: 6.5,
  healBelow: 0.42,
  dodgeCooldown: 0.18,
};
// states the bot must not talk over: a move with its own clock / no input of its own
const AP_BUSY = new Set(['plunge', 'flurry', 'ghostep', 'mikiri', 'lock', 'knockdown', 'getup', 'dead', 'ride', 'dragonRide', 'fly']);
const AP_URL = () => {
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('auto') === '1';
  } catch {
    return false;
  }
};

/** One cue in the bot's ledger: an impact due at `at` (game time), and how it must be answered. */
Player.prototype._apCue = function (e, flash) {
  const S = this._ap;
  if (!S || !this.debug?.autoPlay || !e) return;
  const now = fin(this.game?.time, this.time);
  const tell = tellOf(e.tell ?? TELL.NORMAL);
  let cue = null;
  if (flash) {
    // the flash is authoritative (it accounts for a held windup): re-time its tell
    const at = now + AP.flashLead;
    for (const c of S.cues) {
      if (c.flashed || c.at < now - 0.05 || c.attack !== (e.attack ?? '')) continue;
      if (!cue || Math.abs(c.at - at) < Math.abs(cue.at - at)) cue = c;
    }
    if (cue) Object.assign(cue, { at, tell, hazard: !!e.hazard, bullet: !!e.bullet, flashed: true });
    else S.cues.push({ at, tell, attack: e.attack ?? '', hazard: !!e.hazard, bullet: !!e.bullet, flashed: true });
  } else {
    if (!Number.isFinite(e.impactIn)) return;
    S.cues.push({ at: now + e.impactIn, tell, attack: e.attack ?? '', hazard: !!e.hazard, bullet: !!e.bullet, flashed: false });
  }
  if (S.cues.length > 32) S.cues.splice(0, S.cues.length - 32);
};

Player.prototype._apInit = function () {
  const S = this._ap = { cues: [], wired: false, lastDodge: -Infinity };
  const ev = this.game?.events;
  if (typeof ev?.on !== 'function') return S;
  S.wired = true;
  ev.on('combat:tell', (e) => this._apCue(e, false));
  ev.on('combat:flash', (e) => this._apCue(e, true));
  return S;
};

/** Tap the guard now (a perfect parry if the blow lands inside perfectParryWindow). Only the parry
 *  clock is armed: a manual swing / teleport is not cancelled, and a held guard stays the player's. */
Player.prototype._apParry = function () {
  this.rmb.parryT = this.time;
  this.rmb.chain = false;
};

Player.prototype._autoPlayTick = function () {
  const g = this.game, d = g?.dragon, st = this.state;
  const S = this._ap ?? this._apInit();
  // per-frame: the bot's footing / the answer it is arming (applied after the real input is read)
  S.move = null;
  S.arm = false;
  S.roll = false;
  if (!this.alive || !g || AP_BUSY.has(st)) return;
  // the player still walks: the physical stick wins over the bot's footing, so auto-play never
  // feels stuck (and on the field, before the wyrm is targetable, it is the only thing moving him)
  const inp = g.input;
  const stick = inp?.moveAxis?.();
  const sx = fin(stick?.x), sy = fin(stick?.y);
  const stickLen = Math.hypot(sx, sy);
  const manual = stickLen > 0.12;
  const I = this.intent;
  if (manual) {
    I.x = sx;
    I.z = -sy; // W = north = −Z
    I.len = Math.min(1, stickLen);
    I.sprint = !!inp.act?.('sprint');
  }
  if (!this._dragonTargetable(d)) {
    if (!manual) {
      I.x = I.z = I.len = 0;
      I.sprint = false;
    }
    return;
  }
  if (!this.lockOn) this._setLock(true);
  d.lockPoint(this._lock);
  const p = this.position;
  const dx = this._lock.x - p.x, dz = this._lock.z - p.z;
  const dist = Math.hypot(dx, dz) || 1;
  const nx = dx / dist, nz = dz / dist;
  const now = fin(g.time, this.time);
  const cues = S.cues;
  for (let i = cues.length - 1; i >= 0; i--) if (cues[i].at < now - 0.12) cues.splice(i, 1);
  let cue = null;
  for (const c of cues) if (c.at >= now - 0.02 && (!cue || c.at < cue.at)) cue = c;
  const rem = cue ? cue.at - now : Infinity;

  // 1. the next blow: answer it at the last moment (armed here, applied after _readInput so a
  //    manual attack / teleport pressed on this frame cannot swallow the dodge)
  if (cue && rem <= AP.dodgeAt && rem >= -0.02) {
    if (dodgeOnly(cue.tell)) {
      if (st !== 'roll' && st !== 'heal' && now - S.lastDodge > AP.dodgeCooldown) {
        if (!manual) {
          // roll across the blow: a sidestep that keeps the wyrm in front
          I.x = -nz; I.z = nx; I.len = 1; I.sprint = false;
          S.move = { x: I.x, z: I.z, len: 1, sprint: false };
        }
        S.roll = true;
        S.lastDodge = now;
        return;
      }
    } else if (rem <= AP.parryAt && this._canGuard()) {
      S.arm = true;
      return;
    }
  }
  // a cue inside the parry window is close enough to hold position for it
  if (cue && rem <= AP.parryAt) return;

  // 2. the flask, only with a clear moment (a heal cannot be dodged out of)
  if (
    st !== 'heal' && LOCO.has(st) && !this.buf.action &&
    this.hp < this.maxHp * AP.healBelow && (this.flasks > 0 || this.debug.infiniteFlasks) &&
    rem > AP.healGap
  ) {
    this._buffer('heal');
    if (!manual) {
      I.x = -nx; I.z = -nz; I.len = 1; I.sprint = false;
      S.move = { x: I.x, z: I.z, len: 1, sprint: false };
    }
    return;
  }

  // 3. footing: close in, keep off the body, otherwise circle (unless the player is steering)
  if (!manual) {
    if (dist > AP.reach) {
      I.x = nx; I.z = nz; I.len = 1; I.sprint = dist > AP.sprintAt;
    } else if (dist < AP.close) {
      I.x = -nx * 0.7; I.z = -nz * 0.7; I.len = 0.7; I.sprint = false;
    } else {
      I.x = -nz; I.z = nx; I.len = 0.55; I.sprint = false;
    }
    S.move = { x: I.x, z: I.z, len: I.len, sprint: I.sprint };
  }

  // 4. clean cuts: only in a real opening (the quick counter cut after a perfect parry first)
  if (st === 'heal' || !LOCO.has(st) || this.buf.action || rem <= AP.cutGap) return;
  if (this.time <= fin(this.quickUntil, -Infinity)) this._buffer('light');
  else if (dist <= AP.reach) this._buffer(d.broken ? 'heavy' : 'light');
};

const _origPlayerUpdate = Player.prototype.update;
Player.prototype.update = function (dt) {
  const dbg = this.debug;
  // once, at the first update: `?auto=1` turns the bot on even over a Lab save that left it off; with
  // no flag the toggle is the Lab's (a saved on/off, or off on a fresh save)
  if (dbg && this._apUrlT === undefined) {
    this._apUrlT = 1;
    if (AP_URL()) dbg.autoPlay = true;
    else if (dbg.autoPlay === undefined) dbg.autoPlay = false;
  }
  if (dbg?.autoPlay && this.alive && CONTROL.has(this.game?.state)) this._autoPlayTick(dt);
  return _origPlayerUpdate.call(this, dt);
};

// auto-play ADDS to the real input, it does not replace it: the keyboard / mouse are read as usual,
// and only then are the bot's footing (when the player is not steering) and its armed answer put
// back — so attacks, teleport, spells, block, swap and the rest keep working while the bot still
// perfect-parries and perfect-dodges.
const _origReadInput = Player.prototype._readInput;
Player.prototype._readInput = function (control, dt) {
  const r = _origReadInput.call(this, control, dt);
  const S = this._ap;
  if (!control || !this.debug?.autoPlay || !S) return r;
  if (S.move) {
    const I = this.intent;
    I.x = S.move.x;
    I.z = S.move.z;
    I.len = S.move.len;
    I.sprint = S.move.sprint;
  }
  if (S.arm) this._apParry();
  else if (S.roll) this._buffer('roll');
  return r;
};
