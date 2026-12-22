import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, lerp, smoothstep, TAU } from '../../core/math.js';
import { createPropArtMaterial } from '../../render/materials.js';
import { markCaster } from '../../render/pipeline.js';
import { carve } from '../../world/forest.js';
import { BLOW } from '../../world/breakTuning.js';
import { ARTS, ART_SCHOOLS, SCHOOL_ORDER, artIn, fireArt, updateArts } from './bossArts.js';
import { buildGrim, updateGrim, removeGrim, triggerVanishGrim } from './grim.js';
import { wardCastSweepK } from './anim.js';
import { isCasterLook } from './gear/looks.js';
import { getBreathingStyle } from './breathing.js';

// The wizard's spells (phase 1C). Five spells, one shared cast pipeline:
//
//   1 ward      Protective Circle  a violet ring round the hero for 8 s: blows cost 45 % less
//   2 destruct  Destructive Spell  a targeted blast at the aim point (22 m): fire, shards, a test target
//                                   (and the boss's body in game.dragon, through its takeHit)
//   3 bolt      Attack Spell       a violet bolt thrown along the aim, colliding with the test targets
//                                   (and the boss's body: _bossAlong / _damageBoss)
//   4 lumos     Lumos              toggles a light at the crystal and lights the grass round him
//   5 broom     Broom Summoning    calls a broom: it flies in from the field and stops beside him
//
// Plus the chord spell (LMB + RMB, not on the numbered hotbar):
//   avada       Avada Kedavra – Thunder Strike   a green magical lightning beam: charge glow, a
//               long jagged beam, impact blast and thunder
//
// And the two bosses' arts (bossArts.js): twelve techniques in two schools, six on the hotbar at a
// time (Z switches school; 6 7 8 9 0 - cast). They share this pipeline: the same cast state, the same
// cooldowns, the same damage paths — the field's targets and the boss's own takeHit.
//
// The cast itself lives in player.js (state 'cast', anim.js castPose): this module owns the data,
// the cooldowns, the effects and the field's temporary test targets. Everything visible is drawn
// through the house style: heat in the fire field (render/fireField.js) for the rings, the blast
// and the bolts, glyph particles for sparks and motes, and prop art (FLAG.ART_PROP) for the wicker
// targets and the broom. No meshes for fire, no plain shaded props.
//
// Events (docs/ARCHITECTURE.md): player:cast {spell, name}, player:spell {spell, name},
// player:spellFail {spell, reason}, player:spellHit {spell, damage, x, z, dead},
// player:ward {on, duration}, player:weapon {weapon}, player:broom {state}.

export const SPELLS = Object.freeze({
  ward: {
    id: 'ward', name: 'Protective Circle', castTime: 0.85, castAt: 0.5, cooldown: 16,
    duration: 8, reduce: 0.45, moveScale: 0.55,
  },
  destruct: {
    id: 'destruct', name: 'Destructive Spell', castTime: 1.15, castAt: 0.75, cooldown: 7,
    range: 22, radius: 3.4, damage: 55, poise: 34, heavy: true, moveScale: 0.45,
  },
  grim: {
    id: 'grim', name: 'Grim Summoning', castTime: 1.2, castAt: 0.6, cooldown: 15,
    count: 4, hits: 7, damage: 18, moveScale: 0.45,
  },
  bolt: {
    id: 'bolt', name: 'Attack Spell', castTime: 0.5, castAt: 0.3, cooldown: 1.2,
    speed: 26, range: 30, damage: 16, poise: 10, heavy: false, radius: 0.85, moveScale: 0.6,
  },
  lumos: { id: 'lumos', name: 'Lumos', castTime: 0.45, castAt: 0.22, cooldown: 1, moveScale: 0.7 },
  broom: { id: 'broom', name: 'Broom Summoning', castTime: 1.2, castAt: 0.6, cooldown: 18, moveScale: 0.45 },
  // the chord spell (LMB + RMB, player.js): not in SPELL_ORDER, so it stays off the 1–5 hotbar
  avada: {
    id: 'avada', name: 'Avada Kedavra – Thunder Strike',
    castTime: 1.3, castAt: 0.82, cooldown: 14, moveScale: 0.25,
    range: 36, width: 1.5, speed: 92, damage: 85, poise: 48, heavy: true,
    impactRadius: 2.8, fade: 0.32,
  },
});
export const SPELL_ORDER = Object.freeze(['ward', 'grim', 'bolt', 'lumos', 'broom']);
/** Wizard / Witch free-cast wand spells (LMB 3-hit combo, RMB heavy surge): zero cooldown, always
 *  ready. Not on the 1–5 hotbar; player.js starts them with the same cast state as the spells. */
export const WAND_CASTS = Object.freeze({
  wandBolt: {
    id: 'wandBolt', name: 'Arcane Bolt', castTime: 0.26, castAt: 0.1, cooldown: 0,
    speed: 36, range: 27, damage: 15, poise: 8, heavy: false, radius: 0.7, moveScale: 0.85, wandCombo: 1,
  },
  wandShards: {
    id: 'wandShards', name: 'Glyph Shards', castTime: 0.28, castAt: 0.1, cooldown: 0,
    speed: 32, range: 25, damage: 10, poise: 6, heavy: false, radius: 0.62, moveScale: 0.85, wandCombo: 2, count: 2, spread: 0.13,
  },
  wandPulse: {
    id: 'wandPulse', name: 'Arcane Pulse', castTime: 0.36, castAt: 0.13, cooldown: 0,
    speed: 44, range: 29, damage: 24, poise: 20, heavy: false, radius: 1.15, moveScale: 0.8, wandCombo: 3, pierce: 2,
  },
  wandWave: {
    id: 'wandWave', name: 'Arcane Wave', castTime: 0.58, castAt: 0.26, cooldown: 0,
    range: 9.5, cone: 0.8, radius: 1.5, damage: 46, poise: 42, heavy: true, moveScale: 0.35,
  },
});
/** The six hotbar slots of a school (bossArts.js ART_SCHOOLS): 6 7 8 9 0 - on the keyboard. */
export const ART_SLOTS = 6;

// cosmetic noise from this module's own stream (the seeded sims replay the AI's Math.random)
let seed = 0x7f4a1c33;
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const rr = (a, b) => a + (b - a) * rnd();

const WOOD = [0.15, 0.1, 0.065];
const STRAW = [0.44, 0.31, 0.12];
const STONE = [0.19, 0.2, 0.23];
const RED = [0.52, 0.06, 0.045];
const SILVER = [0.55, 0.57, 0.64];
const TARGET_SHED = { ink: [0.32, 0.23, 0.12], rim: [0.86, 0.62, 0.3], ember: [1.3, 0.65, 0.22], embers: 0.3, rims: 0.7 };
// Avada Kedavra's green: steel blobs are dyed by the fire field's tint (fireField.js tint), the
// glyph sparks carry the same green, and the light is a cold emerald.
const AVADA_TINT = [0.16, 2.35, 0.36];
const AVADA_SPARK = [0.32, 2.0, 0.5];
const AVADA_MOTE = [0.28, 1.8, 0.44];
const AVADA_LIGHT = [0.2, 1.8, 0.42];
const AVADA_TINT_CHARGE = 7801;
const AVADA_TINT_BEAM = 7802;
const AVADA_TINT_IMPACT = 7803;

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _wardTip = new THREE.Vector3();
/** Is ring azimuth `a` inside the arc the wand has already swept (null = the full circle)? */
const inWardArc = (a, arc) => !arc || ((((a - arc.tip) % TAU) + TAU) % TAU) <= arc.cover * TAU;

/** The temporary test targets: a wicker man on a post, drawn as prop art (FLAG.ART_PROP). Built once
 *  and cloned per dummy. */
function dummyGeometry() {
  const parts = [];
  const add = (g, col, ao = 0.9) => {
    parts.push(carve(g, { col, ao, edge: 0.32 }));
  };
  add(new THREE.CylinderGeometry(0.4, 0.46, 0.12, 8).translate(0, 0.06, 0), STONE, 0.75);
  add(new THREE.CylinderGeometry(0.055, 0.07, 1.12, 6).translate(0, 0.66, 0), WOOD, 0.85);
  add(new THREE.BoxGeometry(0.96, 0.08, 0.08).translate(0, 1.2, 0), WOOD, 0.95);
  add(new THREE.SphereGeometry(1, 8, 6).scale(0.33, 0.43, 0.23).translate(0, 1.1, 0), STRAW, 0.95);
  add(new THREE.SphereGeometry(0.17, 8, 6).translate(0, 1.63, 0), STRAW, 1);
  add(new THREE.TorusGeometry(0.17, 0.028, 4, 12).translate(0, 1.1, 0.225), RED, 1);
  add(new THREE.TorusGeometry(0.09, 0.022, 4, 10).translate(0, 1.1, 0.235), STRAW, 1);
  return mergeGeometries(parts);
}

/** The summoned broom: a straw besom on an ironwood handle, prop art like the dummies. */
function broomGeometry() {
  const parts = [];
  const add = (g, col, ao = 0.9) => {
    parts.push(carve(g, { col, ao, edge: 0.38 }));
  };
  add(new THREE.CylinderGeometry(0.024, 0.03, 1.16, 6).translate(0, 0.75, 0), WOOD, 0.95);
  add(new THREE.CylinderGeometry(0.035, 0.19, 0.42, 9).translate(0, 0.21, 0), STRAW, 0.9);
  add(new THREE.TorusGeometry(0.04, 0.012, 4, 8).rotateX(Math.PI / 2).translate(0, 0.43, 0), SILVER, 1);
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.05, 6).translate(0, 1.34, 0), SILVER, 1);
  return mergeGeometries(parts);
}

export class Spellbook {
  constructor(game, player) {
    this.game = game;
    this.player = player;
    this.order = SPELL_ORDER;
    // every spell in SPELLS has a cooldown slot, including chord-only spells off SPELL_ORDER
    this.cd = Object.fromEntries([...Object.keys(SPELLS), ...Object.keys(WAND_CASTS)].map((id) => [id, 0]));
    // the bosses' arts (bossArts.js): the school on the hotbar, its cooldowns, and what is in the air
    this.school = SCHOOL_ORDER[0];
    this.artCd = Object.fromEntries(Object.keys(ARTS).map((id) => [id, 0]));
    this.arts = [];
    this.pending = null;
    this.pendingT = -Infinity;
    // the protective circle (player._takeHit reads this) and Lumos's light; spin: the dome's phase
    this.ward = { t: 0, max: 1, reduce: 0, spin: 0 };
    this.lumos = { on: false, light: null };
    this.projectiles = [];
    this.targets = [];
    this.broom = null;
    this.grims = []; // the summoned Grims (Grim Summoning spell: 4 Grim reapers, 7-hit combo, vanish)
    this.avada = null; // the live Avada Kedavra beam (charge glow is read from the cast state)
    this.avadaChargeT = 0; // cosmetic ember timers for the charge glow
    this.avadaLightT = 0;
    this._scr = { ok: false, mpp: 0.025, px: 0, py: 0, cw: 5, ch: 8, W: 0, H: 0 };
    this.ringT = 0;
    this.tipT = 0;
    this.spawned = false;
    this.time = 0;
    this._aim = { x: 0, z: 0 };
    this.group = new THREE.Group();
    this.group.name = 'spells';
    game.scene?.add(this.group);
    this._mat = null;
    this._dummyGeo = null;
    this._broomGeo = null;
  }

  _emit(name, data) {
    this.game.events?.emit?.(name, data);
  }

  /** The spell's or art's data (SPELLS, then bossArts.js ARTS), or null. */
  def(id) {
    return SPELLS[id] ?? WAND_CASTS[id] ?? ARTS[id] ?? null;
  }

  /** The art on hotbar slot i of the school in hand (null past the sixth). */
  artAt(i) {
    return artIn(this.school, i);
  }

  /** The school's six art ids, in hotbar order. */
  schoolArts() {
    return ART_SCHOOLS[this.school]?.arts?.slice() ?? [];
  }

  /** Z: the other school on the hotbar (the ash jian / the Void). Returns the new school id. */
  cycleSchool(dir = 1) {
    const i = SCHOOL_ORDER.indexOf(this.school);
    this.school = SCHOOL_ORDER[(i + dir + SCHOOL_ORDER.length) % SCHOOL_ORDER.length];
    const s = ART_SCHOOLS[this.school];
    this._emit('player:school', { school: this.school, name: s?.name ?? this.school });
    return this.school;
  }

  /** The spell could not start (the HUD / audio may answer). */
  fail(id, reason = 'cooldown') {
    this._emit('player:spellFail', { spell: id, reason });
    return false;
  }

  _propMat() {
    if (!this._mat) this._mat = createPropArtMaterial(this.game.U, { fadeNearPlayer: true });
    return this._mat;
  }

  /** The crystal's world position (the bolt's and Lumos's origin). */
  tip(out = _v) {
    const g = this.player.rig?.gem;
    if (g?.getWorldPosition) return g.getWorldPosition(out);
    const p = this.player.position;
    out.set(p.x + Math.sin(this.player.yaw) * 0.5, 1.2, p.z + Math.cos(this.player.yaw) * 0.5);
    return out;
  }

  /** A spell's or an art's cooldown clock (s left). */
  _cdOf(id) {
    if (WAND_CASTS[id]) return 0;
    return SPELLS[id] ? this.cd[id] : this.artCd[id];
  }

  /** Wizard / Witch: pure free-cast wand combat (zero cooldowns, no lockout timers). */
  _caster() {
    return isCasterLook(this.player?.look);
  }

  /** The Lab's "free casts" (player.debug.freeCasts): nothing ever starts a cooldown. */
  _free() {
    return !!this.player?.debug?.freeCasts;
  }

  ready(id) {
    if (!this.def(id)) return false;
    if (this._caster() && !ARTS[id]) return true; // free casting: never locked out
    return this._cdOf(id) <= 0;
  }

  /** Ask for a spell / art (input): the cast state starts on the next tick if it is ready. */
  request(id) {
    if (!this.def(id)) return false;
    if (this._cdOf(id) > 0 && !(this._caster() && !ARTS[id])) {
      this._emit('player:spellFail', { spell: id, reason: 'cooldown' });
      return false;
    }
    this.pending = id;
    this.pendingT = this.game.time ?? this.time;
    return true;
  }

  takeRequest() {
    const id = this.pending;
    this.pending = null;
    return id;
  }

  /** The cast's effect, at the pose's release (player._tickCast). */
  fire(id) {
    const def = this.def(id);
    if (!def) return false;
    if (this._cdOf(id) > 0 && !(this._caster() && !ARTS[id])) return false;
    // the bosses' arts (bossArts.js): their own cooldowns, their own effects
    if (ARTS[id]) {
      if (!this._free()) this.artCd[id] = def.cooldown;
      this._emit('player:spell', { spell: id, name: def.name });
      return fireArt(this, def);
    }
    // one owned broom: the Broom Summoning never calls a second while the first exists (the one
    // ridden by flight.js), and never under a rider
    if (id === 'broom' && (this.broom || this.player.state === 'fly')) {
      this._emit('player:spellFail', { spell: id, reason: this.broom ? 'owned' : 'riding' });
      return false;
    }
    if (!this._free() && !(this._caster() && !ARTS[id])) this.cd[id] = def.cooldown;
    // Avada resolves its beam line at the release so the thunder can be timed to the impact
    let delay = 0;
    if (id === 'avada') delay = this._avada();
    this._emit('player:spell', { spell: id, name: def.name, delay });
    if (id === 'avada') return true;
    switch (id) {
      case 'ward': this._ward(); break;
      case 'destruct': this._destruct(); break;
      case 'grim': this._grim(); break;
      case 'bolt': this._bolt(); break;
      case 'lumos': this._lumos(); break;
      case 'broom': this._summonBroom(); break;
      case 'wandBolt':
      case 'wandShards':
      case 'wandPulse':
        this._wandShot(def);
        break;
      case 'wandWave': this._wandWave(def); break;
      default: break;
    }
    return true;
  }

  // ------------------------------------------------------------------ the spells
  _ward() {
    const p = this.player.position, def = SPELLS.ward;
    this.ward.t = def.duration;
    this.ward.max = def.duration;
    this.ward.reduce = def.reduce;
    this.ringT = 0;
    this._emit('player:ward', { on: true, duration: def.duration });
    this._ring(p.x, p.z, 1.15, 'void', 1.15, 34);
    this._wardShell(p.x, p.z, true); // the dome from its first frame, not only its first 0.1 s tick
    this._light(p.x, 0.7, p.z, [0.55, 0.72, 1.3], 2.6, 8, 0.7);
    this._spark(p.x, 1.1, p.z, 10, [1.4, 1.7, 2.6]);
  }

  _destruct() {
    const def = SPELLS.destruct, p = this.player.position;
    const a = this._aimPoint(def.range), x = a.x, z = a.z;
    let hit = 0;
    for (const T of this.targets) {
      if (T.dead) continue;
      const d = Math.hypot(T.x - x, T.z - z);
      if (d > def.radius) continue;
      const fall = 1 - 0.45 * clamp(d / def.radius, 0, 1);
      this._damage(T, def.damage * fall, x, z, 'destruct');
      hit++;
    }
    // a boss's body takes it too (the level's own, or a Lab spawn): the same takeHit as a blade,
    // so its part multipliers, posture and hurt flash apply
    const boss = this._boss();
    const B = boss ? this._bossSphere(boss, x, 1.1, z, def.radius) : null;
    if (B) {
      const fall = 1 - 0.45 * clamp(B.d / def.radius, 0, 1);
      if (this._damageBoss(boss, B.h, def.damage * fall, x, z, 'destruct') > 0) hit++;
    }
    if (this.game.mp?.isPvp) {
      for (const P of this.game.mp.getPvpTargets()) {
        if (P.shield) continue;
        const d = Math.hypot(P.x - x, P.z - z);
        if (d > def.radius + P.r) continue;
        const fall = 1 - 0.45 * clamp(d / def.radius, 0, 1);
        this.game.mp.reportPvpHit(P.id, def.damage * fall, 'destruct', { x: P.x, y: 1.1, z: P.z });
        hit++;
      }
    }
    this.game.mp?.onLocalSpellCast?.('destruct', { ox: p.x, oy: 1.2, oz: p.z, tx: x, tz: z, yaw: this.player.yaw });
    // the world answers: grass catches, wood breaks, the floor cracks
    this.game.world?.impact?.(x, z, def.radius, 1.5, { kind: BLOW.BLAST, by: 'player', fire: 0.8 });
    this.game.world?.ignite?.(x, z, def.radius * 0.8, 0.8);
    this._blast(x, z, def.radius);
    this.game.shake?.(0.45);
    this.game.punch?.(3.2);
    this._light(x, 1.4, z, [1.6, 0.55, 0.12], 5.5, 12, 0.8);
    if (!hit) this._spark(x, 1.2, z, 14, [1.9, 0.9, 0.3]);
  }

  _bolt() {
    const def = SPELLS.bolt, p = this.player.position;
    const t = this.tip(new THREE.Vector3());
    let dx = Math.sin(this.player.yaw), dz = Math.cos(this.player.yaw);
    // the cursor's ground point is the aim (the cast's yaw eases toward it, so at the release the
    // wand may still be a frame behind: the bolt itself flies at the point)
    const mx = this.game.mouseGround?.x, mz = this.game.mouseGround?.z;
    if (Number.isFinite(mx + mz)) {
      const l = Math.hypot(mx - p.x, mz - p.z);
      if (l > 0.5) {
        dx = (mx - p.x) / l;
        dz = (mz - p.z) / l;
      }
    }
    this.projectiles.push({
      x: t.x + dx * 0.25, y: Math.max(0.9, t.y), z: t.z + dz * 0.25,
      vx: dx * def.speed, vz: dz * def.speed, life: def.range / def.speed, dist: 0, trail: 0,
    });
    this.game.mp?.onLocalSpellCast?.('bolt', { ox: t.x, oy: Math.max(0.9, t.y), oz: t.z, dx, dz, yaw: this.player.yaw });
    this._spark(t.x, t.y, t.z, 6, [1.2, 1.5, 2.6]);
    this._light(t.x, t.y, t.z, [0.6, 0.7, 1.5], 1.6, 5, 0.25);
  }

  /** The wand's aimed direction (cursor ground point, else facing). */
  _aimDir() {
    const p = this.player.position;
    let dx = Math.sin(this.player.yaw), dz = Math.cos(this.player.yaw);
    const mx = this.game.mouseGround?.x, mz = this.game.mouseGround?.z;
    if (Number.isFinite(mx + mz)) {
      const l = Math.hypot(mx - p.x, mz - p.z);
      if (l > 0.5) { dx = (mx - p.x) / l; dz = (mz - p.z) / l; }
    }
    return { dx, dz };
  }

  /** Arcane Bolt / twin Glyph Shard volley / piercing Arcane Pulse: cyan-white glyph projectiles. */
  _wandShot(def) {
    const p = this.player.position, t = this.tip(new THREE.Vector3());
    const { dx, dz } = this._aimDir();
    const n = def.count ?? 1;
    const spread = def.spread ?? 0;
    const id = def.id;
    for (let k = 0; k < n; k++) {
      const off = n > 1 ? (k - (n - 1) / 2) * spread : 0;
      const c = Math.cos(off), s = Math.sin(off);
      const ux = dx * c - dz * s, uz = dx * s + dz * c;
      this.projectiles.push({
        x: t.x + ux * 0.28 + (n > 1 ? -uz * (k - 0.5) * 0.14 : 0), y: Math.max(0.95, t.y),
        z: t.z + uz * 0.28 + (n > 1 ? ux * (k - 0.5) * 0.14 : 0),
        vx: ux * def.speed, vz: uz * def.speed, life: def.range / def.speed, dist: 0, trail: 0,
        def, spell: id, kind: 'arcane', pierce: def.pierce ?? 0, hitT: new Set(), hitBoss: new Set(),
      });
    }
    const st = getBreathingStyle(this.player?.stanceId);
    const sparkCol = [st.tintRGB[0] * 2.5, st.tintRGB[1] * 2.5, st.tintRGB[2] * 2.5];
    const lightCol = [st.tintRGB[0] * 1.9, st.tintRGB[1] * 1.9, st.tintRGB[2] * 1.9];
    const big = def.id === 'wandPulse';
    this._spark(t.x, t.y, t.z, big ? 13 : 7, sparkCol);
    this._light(t.x, t.y, t.z, lightCol, big ? 2.6 : 1.7, big ? 6.5 : 4.8, 0.24);
    if (big) {
      // wrist-thrust micro-recoil burst + style flourish
      this._ring(p.x + dx * 0.7, p.z + dz * 0.7, 0.45, st.id === 'tempest' ? 'steel' : 'void', 1.1, 14);
      for (let i = 0; i < 6; i++) {
        const hx = st.id === 'serpent' ? Math.sin(i * 1.4) * 0.35 : rr(-0.25, 0.25);
        this._mote(p.x + dx * rr(0.4, 1.5) - dz * hx, rr(0.85, 1.65), p.z + dz * rr(0.4, 1.5) + dx * hx, sparkCol);
      }
      if (st.id === 'flame') this.game.world?.scorch?.ground?.(p.x + dx * 1.8, p.z + dz * 1.8, 1.0);
      this.game.shake?.(0.09);
    }
    if (def.id === 'wandBolt') {
      for (let i = 0; i < 3; i++) this._mote(t.x + dx * rr(0.1, 0.6), t.y + rr(-0.1, 0.2), t.z + dz * rr(0.1, 0.6), sparkCol);
    }
    const castForm = def.id === 'wandBolt' ? 1 : def.id === 'wandShards' ? 2 : 3;
    this.game.mp?.onLocalSpellCast?.(id, { ox: t.x, oy: Math.max(0.95, t.y), oz: t.z, dx, dz, yaw: this.player.yaw, stanceId: st.id, castForm });
    this._emit('player:wand', { cast: id, name: def.name, combo: def.wandCombo ?? 0, stanceId: st.id, castForm });
  }

  /** Heavy free-cast: a bright two-beat Arcane Wave — cone burst, gust, lights, heavy stagger. */
  _wandWave(def) {
    const p = this.player.position, t = this.tip(new THREE.Vector3());
    const { dx, dz } = this._aimDir();
    const yaw = Math.atan2(dx, dz);
    const waveColor = [1.6, 2.2, 2.8];
    let hits = 0;
    for (const T of this.targets) {
      if (T.dead) continue;
      const ddx = T.x - p.x, ddz = T.z - p.z, d = Math.hypot(ddx, ddz);
      if (d > def.range || d < 0.2) continue;
      const ang = Math.abs(Math.atan2(Math.sin(Math.atan2(ddx, ddz) - yaw), Math.cos(Math.atan2(ddx, ddz) - yaw)));
      if (ang > def.cone) continue;
      this._damage(T, def.damage, T.x, T.z, 'wandWave');
      T.leanV += 6.5; // heavy stagger
      hits++;
    }
    const boss = this._boss();
    if (boss) {
      const B = this._bossAlong(boss, p.x, p.z, p.x + dx * def.range, p.z + dz * def.range, 1.2, def.radius);
      if (B && this._damageBoss(boss, B.h, def.damage, B.x, B.z, 'wandWave') > 0) hits++;
    }
    if (this.game.mp?.isPvp) {
      for (const P of this.game.mp.getPvpTargets()) {
        if (P.shield) continue;
        const ddx = P.x - p.x, ddz = P.z - p.z, d = Math.hypot(ddx, ddz);
        if (d > def.range + P.r || d < 0.2) continue;
        const ang = Math.abs(Math.atan2(Math.sin(Math.atan2(ddx, ddz) - yaw), Math.cos(Math.atan2(ddx, ddz) - yaw)));
        if (ang > def.cone + 0.14) continue;
        this.game.mp.reportPvpHit(P.id, def.damage, 'wandWave', { x: P.x, y: 1.1, z: P.z });
        hits++;
      }
    }
    const st = getBreathingStyle(this.player?.stanceId);
    const sparkCol = [st.tintRGB[0] * 2.6, st.tintRGB[1] * 2.6, st.tintRGB[2] * 2.6];
    const lightCol = [st.tintRGB[0] * 2.2, st.tintRGB[1] * 2.2, st.tintRGB[2] * 2.2];
    this.game.mp?.onLocalSpellCast?.('wandWave', { ox: p.x, oy: 1.2, oz: p.z, dx, dz, yaw, stanceId: st.id, castForm: 3 });
    // visible energy arc: dense bright heat blobs sweeping forward in a fan
    const F = this.game.fx?.fire;
    if (F?.spawn) {
      for (let i = 0; i < 46; i++) {
        const a = yaw + rr(-def.cone, def.cone) * 0.92;
        const r = rr(0.7, def.range * 0.85);
        const x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
        F.spawn({
          x, y: rr(0.25, 1.85), z, vx: Math.sin(a) * rr(1.5, 5.2), vy: rr(0.2, 1.9), vz: Math.cos(a) * rr(1.5, 5.2),
          life: rr(0.28, 0.62), size: rr(0.5, 1.05), sizeEnd: 0.14, heat: rr(1.3, 2.0), heatEnd: 0.12,
          kind: i % 3 === 0 ? 'void' : 'steel', drag: 2.0, gravity: 0.5,
        });
      }
    }
    for (let i = 0; i < 5; i++) {
      const r = 0.9 + i * 1.35;
      this._ring(p.x + dx * r * 0.55, p.z + dz * r * 0.55, r * 0.55, st.id === 'tempest' ? 'steel' : 'void', 1.25 - i * 0.12, 18);
    }
    this._spark(p.x + dx * 1.5, 1.25, p.z + dz * 1.5, 26, sparkCol);
    for (let i = 0; i < 16; i++) {
      const a = yaw + rr(-def.cone, def.cone) * 0.9, r = rr(0.6, def.range * 0.8);
      this._mote(p.x + Math.sin(a) * r, rr(0.3, 2.2), p.z + Math.cos(a) * r, sparkCol);
    }
    // lights up the grass, trees and stones around the surge
    const fx = p.x + dx * 2.6, fz = p.z + dz * 2.6;
    if (st.id === 'flame') this.game.world?.scorch?.ground?.(fx, fz, 2.1);
    this._light(fx, 1.6, fz, lightCol, 5.8, 13, 0.65);
    this._light(t.x, t.y, t.z, sparkCol, 3.2, 7, 0.3);
    this.game.world?.gust?.(fx, fz, 2.6, 11);
    this._tintZone(7811, fx, 1.2, fz, def.range * 0.8, def.range * 0.8, 0.28);
    this.game.shake?.(0.36);
    this.game.punch?.(2.6);
    this._emit('player:wand', { cast: 'wandWave', name: def.name, combo: 0, hits, stanceId: st.id, castForm: 3 });
    this._emit('player:wandWave', { x: fx, z: fz, hits });
    // world reactivity: the owl starts into a quick climb and sheds a few feathers
    this.game.owl?.startle?.(p.x + dx * 2, p.z + dz * 2);
  }

  _lumos() {
    const L = this.lumos, t = this.tip(new THREE.Vector3());
    if (L.on) {
      L.on = false;
      L.light?.kill?.();
      L.light = null;
      this._emit('player:lumos', { on: false });
      this._spark(t.x, t.y, t.z, 5, [0.9, 1.1, 1.8]);
      return;
    }
    L.on = true;
    L.light = this.game.lights?.add?.({ x: t.x, y: t.y, z: t.z, color: [0.72, 0.82, 1.15], intensity: 2.4, radius: 9, life: Infinity, fade: 0.35, flicker: 0.12 }) ?? null;
    this._emit('player:lumos', { on: true });
    this._ring(t.x, t.z, 0.5, 'steel', 0.7, 16);
    this._spark(t.x, t.y, t.z, 8, [1.5, 1.8, 2.6]);
  }

  _summonBroom() {
    const p = this.player.position;
    if (this.broom || this.player.state === 'fly') return false; // one broom, and never under a rider
    const side = this.player.yaw + Math.PI / 2;
    const to = this._broomSpot(p, side); // a safe landing spot: clear of the ground's circles
    const from = { x: p.x + Math.sin(side + 0.9) * 13, z: p.z + Math.cos(side + 0.9) * 13, y: 5.5 };
    const group = new THREE.Group();
    if (!this._broomGeo) this._broomGeo = broomGeometry();
    const mesh = new THREE.Mesh(this._broomGeo, this._propMat());
    group.add(mesh);
    group.rotation.order = 'YXZ';
    this.group.add(group);
    markCaster(group);
    this.broom = { group, from, to, t: 0, dur: 1.5, yaw: Math.atan2(to.x - from.x, to.z - from.z), arrived: false, bob: rr(0, TAU) };
    this._emit('player:broom', { state: 'called' });
  }

  /** Where the broom lands: beside him, at the first of several rings / angles that is clear of the
   *  ground's collision circles and inside the arena (a summon never puts it inside a stone). */
  _broomSpot(p, side) {
    const g = this.game, bound = g.CONFIG?.world?.playerBound ?? Infinity;
    const circles = g.world?.colliders?.circles;
    const clear = (x, z) => {
      if (!Number.isFinite(x + z) || Math.hypot(x, z) > bound - 0.6) return false;
      if (Array.isArray(circles)) {
        for (const c of circles) {
          if (!(c.r > 0)) continue;
          if (Math.hypot(x - c.x, z - c.z) < c.r + 0.6) return false;
        }
      }
      return true;
    };
    for (const d of [1.35, 1.9, 2.5, 0.9]) {
      for (const da of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, Math.PI]) {
        const a = side + da;
        const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
        if (clear(x, z)) return { x, z };
      }
    }
    // hemmed in: the spot in front of him, pushed out of whatever is there
    const out = { x: p.x + Math.sin(this.player.yaw) * 1.2, z: p.z + Math.cos(this.player.yaw) * 1.2 };
    g.world?.resolve?.(out, 0.35, bound);
    if (!Number.isFinite(out.x + out.z)) { out.x = p.x; out.z = p.z; }
    return out;
  }

  _clearBroom(remove = true) {
    const b = this.broom;
    if (!b) return;
    if (remove) this.group.remove(b.group);
    this.broom = null;
  }

  // ------------------------------------------------------------------ Grim Summoning (spell 2 / Digit 2)
  /** Summon 4 Grims from the Grim look: they appear on the ground around the caster, strike a
   *  coordinated 7-hit combo together, then teleport away and vanish. Each Grim's onStrike callback
   *  damages the boss / targets within scythe reach. */
  _grim() {
    const count = SPELLS.grim.count;
    // focus the summon on the nearest enemy / boss body if one is in reach; otherwise the
    // four Grims ring the caster. Either way they face the focus so all their scythes reach it.
    const focus = this._grimFocus();
    const radius = focus.target ? 1.25 : 1.45;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const x = focus.x + Math.sin(a) * radius, z = focus.z + Math.cos(a) * radius;
      const g = buildGrim(this.game, this.game.U, x, z, a + Math.PI);
      g.onStrike = (grim) => this._grimStrike(grim);
      this.grims.push(g);
      // dark summoning swirl at each Grim's feet
      this._ring(x, z, 0.85, 'void', 0.75, 16);
      this._spark(x, 0.7, z, 6, [0.62, 0.48, 1.15]);
    }
    this._emit('player:grim', { count, spell: 'grim', name: SPELLS.grim.name });
  }

  /** The ground point the Grims gather round: the nearest live target or boss body within 14 m
   *  of the caster, else the caster himself. */
  _grimFocus() {
    const p = this.player.position;
    let x = p.x, z = p.z, best = 14, target = false;
    for (const T of this.targets) {
      if (T.dead) continue;
      const d = Math.hypot(T.x - p.x, T.z - p.z);
      if (d < best) { best = d; x = T.x; z = T.z; target = true; }
    }
    const boss = this._boss();
    if (boss) {
      for (const h of boss.hurtSpheres) {
        if (!h || !(h.r > 0) || !Number.isFinite(h.x + h.z)) continue;
        const d = Math.hypot(h.x - p.x, h.z - p.z) - h.r * 0.5;
        if (d < best) { best = d; x = h.x; z = h.z; target = true; }
      }
    }
    return { x, z, target };
  }

  /** One Grim's strike: damage everything within scythe reach of the Grim. */
  _grimStrike(grim) {
    const def = SPELLS.grim;
    const p = grim.position;
    let hit = 0;
    for (const T of this.targets) {
      if (T.dead) continue;
      const d = Math.hypot(T.x - p.x, T.z - p.z);
      if (d > grim.reach) continue;
      this._damage(T, def.damage, p.x, p.z, 'grim');
      hit++;
    }
    const boss = this._boss?.();
    const B = boss ? this._bossSphere?.(boss, p.x, 1.1, p.z, grim.reach) : null;
    if (B) {
      if (this._damageBoss?.(boss, B.h, def.damage, p.x, p.z, 'grim') > 0) hit++;
    }
    if (this.game.mp?.isPvp) {
      for (const P of this.game.mp.getPvpTargets()) {
        if (P.shield) continue;
        if (Math.hypot(P.x - p.x, P.z - p.z) <= grim.reach + P.r) {
          this.game.mp.reportPvpHit(P.id, def.damage, 'grim', { x: P.x, y: 1.1, z: P.z });
          hit++;
        }
      }
    }
    if (hit) {
      // the world answers the scythe sweep too (a cut through grass / a breakable)
      this.game.world?.impact?.(p.x, p.z, 0.65, 0.55, { kind: BLOW.CUT, by: 'player' });
    } else {
      this._spark(p.x, 1.2, p.z, 6, [1.2, 1.0, 1.6]);
    }
  }

  /** Update all summoned Grims. Once every Grim has finished its seven strikes, the whole group
   *  teleports away together; finished Grims are then removed. */
  _updateGrims(dt) {
    for (const g of this.grims) updateGrim(g, dt);
    let allWaiting = this.grims.length > 0;
    for (const g of this.grims) if (g.state !== 'wait') { allWaiting = false; break; }
    if (allWaiting) for (const g of this.grims) triggerVanishGrim(g);
    for (let i = this.grims.length - 1; i >= 0; i--) {
      const g = this.grims[i];
      if (g.done) {
        removeGrim(g);
        this.grims.splice(i, 1);
      }
    }
  }

  /** Clear all summoned Grims (cleanup / level reset). */
  _clearGrims() {
    for (const g of this.grims) removeGrim(g);
    this.grims.length = 0;
  }

  // ------------------------------------------------------------------ Avada Kedavra – Thunder Strike (LMB + RMB)
  /** Fire the Avada beam: resolve the line at once (nearest target / boss sphere, or max range),
   *  begin the travelling lightning beam, and return seconds until impact (for the thunder cue). */
  _avada() {
    const def = SPELLS.avada, p = this.player.position, t = this.tip(_v);
    const ox = t.x, oy = Math.max(1.0, t.y), oz = t.z;
    let dx = Math.sin(this.player.yaw), dz = Math.cos(this.player.yaw);
    const mx = this.game.mouseGround?.x, mz = this.game.mouseGround?.z;
    if (Number.isFinite(mx + mz)) {
      const l = Math.hypot(mx - p.x, mz - p.z);
      if (l > 0.5) { dx = (mx - p.x) / l; dz = (mz - p.z) / l; }
    }
    let dist = def.range, hitT = null, hitBoss = null, hitH = null;
    // field targets: the nearest body the beam's line crosses
    for (const T of this.targets) {
      if (T.dead) continue;
      const rx = T.x - ox, rz = T.z - oz;
      const along = rx * dx + rz * dz;
      if (along < 0.4 || along > dist) continue;
      const perp = Math.abs(rx * dz - rz * dx);
      if (perp > def.width + 0.55) continue;
      dist = along; hitT = T; hitBoss = null; hitH = null;
    }
    // the boss's hurt spheres (3D ray against each sphere, widened by the beam's width)
    const boss = this._boss();
    if (boss) {
      for (const h of boss.hurtSpheres) {
        if (!h || !(h.r > 0) || !Number.isFinite(h.x + h.y + h.z)) continue;
        const rx = h.x - ox, ry = h.y - oy, rz = h.z - oz;
        const along = rx * dx + rz * dz;
        if (along < 0.4 || along - h.r > dist) continue;
        const rad = h.r + def.width;
        const perp2 = rx * rx + ry * ry + rz * rz - along * along;
        const r2 = rad * rad;
        if (perp2 > r2) continue;
        const d = Math.max(0.4, along - Math.sqrt(r2 - perp2));
        if (d < dist) { dist = d; hitBoss = boss; hitH = h; hitT = null; }
      }
    }
    dist = clamp(dist, 1.0, def.range);
    this.avada = {
      ox, oy, oz, dx, dz, dist, len: 0, t: 0, impactT: 0,
      hitT, hitBoss, hitH, impacted: false, sparkT: 0,
    };
    this.avadaChargeT = 0;
    this.avadaLightT = 0;
    this._spark(ox, oy, oz, 14, AVADA_SPARK);
    this._light(ox, oy, oz, AVADA_LIGHT, 5.0, 9, 0.3);
    return dist / def.speed;
  }

  /** Per frame: the green glow round the wand while charging, then the beam and its impact. */
  _updateAvada(dt) {
    const def = SPELLS.avada, p = this.player;
    // --- charging glow: while the cast state is winding up before castAt
    const casting = p?.castId === 'avada' && !p.castFired && (p.state === 'cast' || p.state === 'fly');
    if (casting) {
      const t = this.tip(_v);
      const cur = p.state === 'cast' ? p.stateT : p.castT;
      const k = clamp((Number.isFinite(cur) ? cur : 0) / Math.max(0.01, def.castAt), 0, 1);
      const tx = t.x, ty = Math.max(0.9, t.y), tz = t.z;
      // green heat gathers round the wand: steel blobs in the charge tint zone
      const n = 4 + Math.round(k * 4);
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU, r = rr(0.05, 0.28 + 0.25 * k);
        this.game.fx?.fire?.spawn?.({
          x: tx + Math.cos(a) * r, y: ty + rr(-0.25, 0.3) + (rnd() - 0.5) * 0.4 * k, z: tz + Math.sin(a) * r,
          vx: -Math.cos(a) * rr(0.2, 0.7), vy: rr(0.15, 0.65), vz: -Math.sin(a) * rr(0.2, 0.7),
          life: rr(0.16, 0.3), size: rr(0.3, 0.55) * (0.7 + 0.5 * k), sizeEnd: 0.1,
          heat: rr(0.7, 1.05) * (0.65 + 0.65 * k), heatEnd: 0.12, kind: 'steel', drag: 1.4,
        });
      }
      this._tintZone(AVADA_TINT_CHARGE, tx, ty, tz, 0.65 + 0.85 * k, 0.75 + 0.9 * k, 0.06);
      this.avadaChargeT -= dt;
      if (this.avadaChargeT <= 0) {
        this.avadaChargeT = 0.055;
        this._spark(tx, ty, tz, 2, AVADA_SPARK);
        if (rnd() < 0.6) this._mote(tx + rr(-0.35, 0.35), ty + rr(-0.2, 0.35), tz + rr(-0.35, 0.35), AVADA_MOTE);
      }
      this.avadaLightT -= dt;
      if (this.avadaLightT <= 0) {
        this.avadaLightT = 0.08;
        this._light(tx, ty, tz, AVADA_LIGHT, 1.8 + 2.6 * k, 5 + 3 * k, 0.16);
      }
    }
    // --- the beam
    const b = this.avada;
    if (!b) return;
    b.t += dt;
    if (!b.impacted) {
      b.len = Math.min(b.dist, b.len + def.speed * dt);
      this._drawAvadaBeam(b, dt);
      if (b.len >= b.dist - 1e-4) this._avadaImpact(b);
    } else {
      b.impactT += dt;
      if (b.impactT >= def.fade) { this.avada = null; return; }
      // the beam lingers as it fades, thinner and cooler
      this._drawAvadaBeam(b, dt, 1 - b.impactT / def.fade);
    }
  }

  /** A green-dyed steel beam from the wand to its current head, with jagged lightning branches. */
  _drawAvadaBeam(b, dt, fade = 1) {
    const def = SPELLS.avada, fire = this.game.fx?.fire;
    const ex = b.ox + b.dx * b.len, ez = b.oz + b.dz * b.len;
    const px = -b.dz, pz = b.dx; // sideways perpendicular in the ground plane
    // the dye: one green zone covering the beam's on-screen bounding ellipse
    if (fire?.tint) {
      const A = this._screen(b.ox, b.oy, b.oz);
      if (A.ok) {
        const ax = A.px, ay = A.py, am = A.mpp;
        const B = this._screen(ex, b.oy, ez);
        if (B.ok) {
          const padM = def.width * 1.8 + 0.5, mpp = Math.min(am, B.mpp);
          const cx = (ax + B.px) * 0.5, cy = (ay + B.py) * 0.5;
          const rx = Math.max(10, Math.abs(B.px - ax) * 0.5 + padM / mpp);
          const ry = Math.max(10, Math.abs(B.py - ay) * 0.5 + padM / mpp);
          fire.tint(AVADA_TINT_BEAM, cx, cy, rx, ry, AVADA_TINT, 0.95 * fade, 0.14, 0.06);
        }
      }
    }
    if (fire?.spawn) {
      // the core: a thick line of overlapping steel blobs, a little jagged each frame
      const n = Math.max(1, Math.ceil(b.len / 0.42));
      const width = def.width * (0.55 + 0.45 * fade);
      for (let i = 0; i <= n; i++) {
        const u = i / n, d = u * b.len;
        const j = (rnd() - 0.5) * 0.28 * (u > 0 && u < 1 ? 1 : 0.35);
        fire.spawn({
          x: b.ox + b.dx * d + px * j, y: b.oy + rr(-0.16, 0.16) * fade, z: b.oz + b.dz * d + pz * j,
          vx: 0, vy: rr(0.05, 0.35), vz: 0,
          life: rr(0.1, 0.19), size: rr(0.46, 0.72) * width, sizeEnd: 0.14,
          heat: rr(1.25, 1.85) * (0.55 + 0.45 * fade), heatEnd: 0.08, kind: 'steel', drag: 0.8,
        });
      }
      // a cooler wide sheath so the beam reads as a body of heat, not a hairline
      const m = Math.max(1, Math.ceil(b.len / 1.1));
      for (let i = 0; i <= m; i++) {
        const d = (i / m) * b.len;
        fire.spawn({
          x: b.ox + b.dx * d, y: b.oy + rr(-0.22, 0.22), z: b.oz + b.dz * d,
          vx: 0, vy: rr(0.1, 0.5), vz: 0,
          life: rr(0.12, 0.22), size: rr(1.0, 1.5) * fade, sizeEnd: 0.2,
          heat: rr(0.32, 0.52) * fade, heatEnd: 0.04, kind: 'steel', drag: 0.8,
        });
      }
      // jagged lightning branches: forks peeling off the beam at random angles
      const forks = 4 + ((rnd() * 3) | 0);
      for (let f = 0; f < forks; f++) {
        let fx = b.ox + b.dx * b.len * rr(0.12, 0.96), fy = b.oy + rr(-0.1, 0.1), fz = b.oz + b.dz * b.len * rr(0.12, 0.96);
        let side = (rnd() < 0.5 ? -1 : 1) * rr(0.35, 1.15), up = rr(-0.75, 0.85);
        const segs = 2 + ((rnd() * 3) | 0);
        for (let s = 0; s < segs; s++) {
          const len = rr(0.55, 1.35) * (1 - s * 0.12);
          const nxp = fx + (px * side + b.dx * rr(-0.35, 0.35)) * len;
          const nzp = fz + (pz * side + b.dz * rr(-0.35, 0.35)) * len;
          const nyp = fy + up * len;
          const steps = Math.max(1, Math.ceil(len / 0.28));
          for (let k = 0; k <= steps; k++) {
            const u = k / steps;
            fire.spawn({
              x: fx + (nxp - fx) * u + rr(-0.09, 0.09), y: fy + (nyp - fy) * u + rr(-0.09, 0.09), z: fz + (nzp - fz) * u + rr(-0.09, 0.09),
              vx: 0, vy: rr(0.05, 0.4), vz: 0,
              life: rr(0.09, 0.17), size: rr(0.26, 0.4), sizeEnd: 0.08,
              heat: rr(0.85, 1.35) * (0.5 + 0.5 * fade), heatEnd: 0.06, kind: 'steel', drag: 0.6,
            });
          }
          fx = nxp; fy = nyp; fz = nzp;
          side = -side * rr(0.3, 0.9);
          up = -up * rr(0.25, 0.8);
        }
      }
    }
    // green sparks and motes shed along the beam
    b.sparkT -= dt;
    if (b.sparkT <= 0 && fade > 0.25) {
      b.sparkT = 0.045;
      const d = rr(0, b.len);
      const x = b.ox + b.dx * d, z = b.oz + b.dz * d, y = b.oy + rr(-0.2, 0.25);
      this._spark(x, y, z, 2, AVADA_SPARK);
      if (rnd() < 0.6) this._mote(x + rr(-0.4, 0.4), y + rr(-0.3, 0.5), z + rr(-0.4, 0.4), AVADA_MOTE);
    }
    // lights along the head: a bright emerald where it is travelling
    this.avadaLightT -= dt;
    if (this.avadaLightT <= 0 && fade > 0.2) {
      this.avadaLightT = 0.05;
      this._light(ex, b.oy + 0.1, ez, AVADA_LIGHT, 3.8 * fade, 8, 0.14);
    }
  }

  /** The beam's head reached a body or its full range: damage, shake, and a green explosion. */
  _avadaImpact(b) {
    const def = SPELLS.avada;
    b.impacted = true;
    b.impactT = 0;
    const x = b.ox + b.dx * b.dist, z = b.oz + b.dz * b.dist, y = b.oy;
    let hit = 0;
    if (b.hitT && !b.hitT.dead) {
      this._damage(b.hitT, def.damage, x, z, 'avada');
      hit++;
    }
    if (b.hitBoss) {
      const B = this._bossSphere(b.hitBoss, x, 1.1, z, def.width + 0.6);
      const h = B?.h ?? b.hitH;
      if (h && this._damageBoss(b.hitBoss, h, def.damage, x, z, 'avada') > 0) hit++;
      this._spark(x, y, z, 18, AVADA_SPARK);
    }
    if (this.game.mp?.isPvp) {
      for (const P of this.game.mp.getPvpTargets()) {
        if (P.shield) continue;
        if (Math.hypot(P.x - x, P.z - z) <= def.impactRadius + P.r) {
          this.game.mp.reportPvpHit(P.id, def.damage, 'avada', { x: P.x, y: 1.1, z: P.z });
          hit++;
        }
      }
    }
    this.game.mp?.onLocalSpellCast?.('avada', { ox: b.ox, oy: b.oy, oz: b.oz, dx: b.dx, dz: b.dz, tx: x, tz: z, yaw: this.player.yaw });
    // the world answers the lightning: a blast knocks pieces loose and scorches a patch
    this.game.world?.impact?.(x, z, def.impactRadius, 1.8, { kind: 'blast', by: 'player', fire: 0.7 });
    this.game.world?.ignite?.(x, z, def.impactRadius * 0.65, 0.8);
    this.game.world?.scorch?.ground?.(x, z, def.impactRadius * 0.4);
    // screen shake + punch: the thunder lands with the impact
    this.game.shake?.(0.78);
    this.game.punch?.(4.6);
    this._avadaBlast(x, y, z);
    if (!hit) this._spark(x, y, z, 12, AVADA_SPARK);
  }

  /** The impact explosion: green steel heat, rings, glyph sparks and a bright emerald flash. */
  _avadaBlast(x, y, z) {
    const def = SPELLS.avada, R = def.impactRadius;
    const fire = this.game.fx?.fire;
    if (fire?.spawn) {
      // a radial burst of green-dyed steel blobs
      for (let i = 0; i < 42; i++) {
        const a = rnd() * TAU, sp = rr(1.4, 8.5);
        const cs = Math.cos(a) * sp, sn = Math.sin(a) * sp;
        fire.spawn({
          x: x + Math.cos(a) * rr(0, 0.6), y: Math.max(0.15, y + rr(-0.4, 0.7)), z: z + Math.sin(a) * rr(0, 0.6),
          vx: cs, vy: rr(0.4, 3.2), vz: sn,
          life: rr(0.3, 0.8), size: rr(0.65, 1.35) * (R / 2.8), sizeEnd: rr(0.2, 0.45),
          heat: rr(0.9, 1.65), heatEnd: 0.1, kind: 'steel', drag: 2.0, gravity: 1.1,
        });
      }
      // scattered hot core letters
      for (let i = 0; i < 22; i++) {
        const a = rnd() * TAU, r = R * Math.sqrt(rnd()) * 0.8;
        fire.spawn({
          x: x + Math.cos(a) * r, y: rr(0.25, 1.8), z: z + Math.sin(a) * r,
          vx: Math.cos(a) * rr(0.3, 2.4), vy: rr(0.8, 4.2), vz: Math.sin(a) * rr(0.3, 2.4),
          life: rr(0.35, 0.7), size: rr(0.55, 0.95), sizeEnd: 0.2,
          heat: rr(0.55, 1.05), heatEnd: 0.08, kind: 'steel', drag: 1.8, gravity: 1.6,
        });
      }
    }
    // two green rings on the ground: a hot inner and a wide outer ring
    this._ring(x, z, R * 0.5, 'steel', 1.35, 40);
    this._ring(x, z, R, 'steel', 1.0, 56);
    // dye the blast zone green
    this._tintZone(AVADA_TINT_IMPACT, x, Math.max(0.8, y), z, R * 1.35, R * 1.5, 0.3);
    // cinematic burst of glyph sparks and motes (green)
    this._spark(x, Math.max(0.8, y), z, 34, AVADA_SPARK);
    for (let i = 0; i < 18; i++) {
      this._mote(x + rr(-R, R) * 0.8, rr(0.4, 2.0), z + rr(-R, R) * 0.8, AVADA_MOTE);
    }
    this._light(x, Math.max(1.0, y), z, AVADA_LIGHT, 7.0, 14, 0.6);
    this._light(x, 1.2, z, [0.35, 2.3, 0.55], 4.0, 9, 0.35);
  }

  /** Screen position of a world point (headless fallback: the camera's rough scale). Writes _scr. */
  _screen(x, y, z) {
    const S = this._scr, g = this.game, cam = g.camera, p = g.pipeline;
    S.ok = false;
    S.mpp = 0.025;
    S.cw = p?.artCell?.x > 0 ? p.artCell.x : 5;
    S.ch = p?.artCell?.y > 0 ? p.artCell.y : 8;
    const W = p?.width > 8 ? p.width : Number(globalThis.innerWidth) > 8 ? globalThis.innerWidth : 1280;
    const H = p?.height > 8 ? p.height : Number(globalThis.innerHeight) > 8 ? globalThis.innerHeight : 720;
    const m = cam?.matrixWorldInverse?.elements, e = cam?.projectionMatrix?.elements;
    if (!m || !e || !(W > 8) || !(H > 8)) return S;
    const vx = m[0] * x + m[4] * y + m[8] * z + m[12], vy = m[1] * x + m[5] * y + m[9] * z + m[13], vz = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
    if (!(vz > 0.1) || !Number.isFinite(vx + vy + vz) || !(e[5] > 0)) return S;
    const mpp = (2 * vz) / (H * e[5]);
    const px = (((vx * e[0]) / vz) * 0.5 + 0.5) * W, py = (((vy * e[5]) / vz) * 0.5 + 0.5) * H;
    if (!Number.isFinite(mpp + px + py) || !(mpp > 1e-5)) return S;
    S.mpp = mpp; S.px = px; S.py = py; S.W = W; S.H = H; S.ok = true;
    return S;
  }

  /** Dye steel printed round a world point green, in an on-screen ellipse of rxM / ryM metres. */
  _tintZone(id, x, y, z, rxM, ryM, ttl) {
    const F = this.game.fx?.fire;
    if (!F?.tint) return;
    const S = this._screen(x, y, z);
    if (!S.ok) return;
    F.tint(id, S.px, S.py, Math.max(8, rxM / S.mpp), Math.max(8, ryM / S.mpp), AVADA_TINT, 1, 0.2, ttl);
  }

  // ------------------------------------------------------------------ the field's test targets
  /** Spawn the three wicker targets on the meadow (the destructive spell's and the bolt's test). */
  spawnTargets() {
    if (this.targets.length) return this.targets.length;
    if (!this._dummyGeo) this._dummyGeo = dummyGeometry();
    for (const [x, z] of [[5.5, 6], [-6.5, 2], [9, -7]]) this._addTarget(x, z);
    return this.targets.length;
  }

  _addTarget(x, z) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const mesh = new THREE.Mesh(this._dummyGeo, this._propMat());
    group.add(mesh);
    markCaster(group);
    this.group.add(group);
    this.targets.push({ group, mesh, x, z, yaw: Math.atan2(-x, -z), hp: 70, maxHp: 70, dead: false, deadT: 0, respawn: 0, hitT: 0, lean: 0, leanV: 0 });
  }

  /** Damage one target; the spell's own hit. */
  _damage(T, amount, x, z, spell) {
    if (!T || T.dead || !(amount > 0)) return;
    T.hp -= amount;
    T.hitT = 0.22;
    T.leanV += 2.4 + amount * 0.03;
    const dx = Math.sin(T.yaw + Math.PI), dz = Math.cos(T.yaw + Math.PI);
    this.game.fx?.shed?.burst?.(x, 1.15, z, dx, dz, 10, TARGET_SHED);
    this._spark(x, 1.15, z, 7, [1.6, 1.1, 0.5]);
    this._light(x, 1.2, z, [1.5, 0.7, 0.3], 1.8, 4, 0.25);
    const dead = T.hp <= 0;
    this._emit('player:spellHit', { spell, damage: Math.round(amount), x, z, dead });
    if (dead) {
      T.dead = true;
      T.deadT = 0;
      T.respawn = 6;
      this.game.fx?.shed?.burst?.(T.x, 1.3, T.z, 0, 1, 28, TARGET_SHED);
      this._spark(T.x, 1.3, T.z, 16, [1.7, 1.2, 0.55]);
      this._light(T.x, 1.3, T.z, [1.8, 0.75, 0.3], 2.4, 6, 0.5);
    }
  }

  // ------------------------------------------------------------------ the boss's body
  /** The boss in play (the level's own, or a Lab spawn in its slot) if its body can be hit. */
  _boss() {
    const d = this.game.dragon;
    if (!d || typeof d.takeHit !== 'function' || !Array.isArray(d.hurtSpheres) || !d.hurtSpheres.length) return null;
    if (d.state === 'dead' || d.state === 'dying' || d.mode === 'dead' || d.mode === 'dying') return null;
    return d;
  }

  /** The nearest hurt sphere a point (x, y, z) reaches within `reach` m, with its surface gap. */
  _bossSphere(boss, x, y, z, reach) {
    let best = null, bd = Infinity;
    for (const h of boss.hurtSpheres) {
      if (!h || !(h.r > 0) || !Number.isFinite(h.x + h.y + h.z)) continue;
      const d = Math.hypot(h.x - x, h.y - y, h.z - z) - h.r;
      if (d <= reach && d < bd) { bd = d; best = h; }
    }
    return best ? { h: best, d: Math.max(0, bd) } : null;
  }

  /** The nearest hurt sphere a ground-plane segment (sx, sz) → (ex, ez) at height `y` sweeps
   *  through within `reach` m, and the point on the segment where it happens. */
  _bossAlong(boss, sx, sz, ex, ez, y, reach) {
    const dx = ex - sx, dz = ez - sz, l2 = dx * dx + dz * dz;
    let best = null, bd = Infinity;
    for (const h of boss.hurtSpheres) {
      if (!h || !(h.r > 0) || !Number.isFinite(h.x + h.y + h.z)) continue;
      const u = l2 > 1e-8 ? clamp(((h.x - sx) * dx + (h.z - sz) * dz) / l2, 0, 1) : 0;
      const cx = sx + dx * u, cz = sz + dz * u;
      const d = Math.hypot(cx - h.x, y - h.y, cz - h.z) - h.r;
      if (d <= reach && d < bd) { bd = d; best = { h, x: cx, z: cz }; }
    }
    return best;
  }

  /** A spell's contact with a boss's body, through its own takeHit (part multipliers, posture, hurt
   *  flash, dragon:hurt). Returns the damage dealt (0: his guard took it, or it was ignored). */
  _damageBoss(boss, h, amount, x, z, spell) {
    const def = this.def(spell);
    const dx = x - h.x, dz = z - h.z, l = Math.hypot(dx, dz);
    const ux = l > 1e-3 ? dx / l : Math.sin(this.player.yaw), uz = l > 1e-3 ? dz / l : Math.cos(this.player.yaw);
    const point = { x: h.x + ux * h.r, y: h.y, z: h.z + uz * h.r };
    let dealt = 0;
    try {
      dealt = boss.takeHit({
        damage: amount, part: typeof h.part === 'string' ? h.part : 'body', point, spell: true,
        dir: { x: -ux, z: -uz }, poise: def?.poise, heavy: !!def?.heavy,
      }) ?? 0;
    } catch (err) {
      console.error(`[spells] ${spell}: boss.takeHit failed`, err);
    }
    if (!(dealt > 0)) return 0;
    this.game.fx?.shed?.burst?.(point.x, point.y, point.z, -ux, -uz, 8, TARGET_SHED);
    this._spark(point.x, point.y, point.z, 6, [1.5, 1.0, 0.5]);
    return dealt;
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    dt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.time += dt;
    for (const id of Object.keys(SPELLS)) if (this.cd[id] > 0) this.cd[id] = Math.max(0, this.cd[id] - dt);
    for (const id in this.artCd) if (this.artCd[id] > 0) this.artCd[id] = Math.max(0, this.artCd[id] - dt);
    if (this.pending && this.time - this.pendingT > 0.45) this.pending = null;

    // Wizard / Witch: a faint arcane glint gathers on the wand tip at rest (the ready glow)
    if (this._caster() && this.player.alive !== false && !this.lumos.on) {
      this.wandGlowT = (this.wandGlowT ?? 0) - dt;
      if (this.wandGlowT <= 0) {
        this.wandGlowT = 0.16;
        const t = this.tip(new THREE.Vector3());
        this._mote(t.x, t.y, t.z, [0.7, 1.7, 2.6]);
      }
    }

    // the protective circle: its timer, the ring that follows him, and the ring's fade
    if (this.ward.t > 0) {
      this.ward.t = Math.max(0, this.ward.t - dt);
      const p = this.player.position;
      this.ringT -= dt;
      if (this.ringT <= 0 && this.player.alive !== false) {
        this.ringT = 0.1;
        this._wardShell(p.x, p.z);
      }
      if (this.ward.t <= 0) {
        this.ward.reduce = 0;
        this._emit('player:ward', { on: false, duration: 0 });
      }
    }

    // Lumos: the light rides the crystal, and a faint glint gathers on it
    if (this.lumos.on) {
      const t = this.tip(new THREE.Vector3());
      const L = this.lumos.light;
      if (L) {
        L.x = t.x; L.y = t.y; L.z = t.z;
      }
      this.tipT -= dt;
      if (this.tipT <= 0) {
        this.tipT = 0.09;
        this.game.fx?.fire?.spawn?.({ x: t.x, y: t.y, z: t.z, vx: rr(-0.15, 0.15), vy: rr(0.05, 0.35), vz: rr(-0.15, 0.15), life: 0.28, size: 0.22, sizeEnd: 0.06, heat: 0.9, heatEnd: 0.1, kind: 'steel', drag: 1.5 });
        if (rnd() < 0.3) this._mote(t.x, t.y, t.z, [1.2, 1.4, 2.0]);
      }
    }

    // the field's test targets: appear once the meadow is being played
    if (!this.spawned && this.game.level?.id === 'field' && this.game.state !== 'title' && this.game.state !== 'bossIntro') {
      this.spawned = true;
      this.spawnTargets();
    }
    this._updateTargets(dt);
    this._updateProjectiles(dt);
    this._updateBroom(dt);
    this._updateGrims(dt);
    this._updateAvada(dt);
    updateArts(this, dt);
  }

  _updateTargets(dt) {
    for (const T of this.targets) {
      T.hitT = Math.max(0, T.hitT - dt);
      if (T.dead) {
        T.deadT += dt;
        const k = smoothstep(0, 0.7, T.deadT);
        T.group.scale.setScalar(Math.max(0.02, 1 - k));
        T.group.position.y = -0.55 * k;
        T.group.rotation.z = 0.55 * k;
        if (T.deadT > 0.9) T.group.visible = false;
        T.respawn -= dt;
        if (T.respawn <= 0) {
          T.dead = false;
          T.deadT = 0;
          T.hp = T.maxHp;
          T.lean = T.leanV = 0;
          T.group.visible = true;
          T.group.scale.setScalar(1);
          T.group.position.y = 0;
          T.group.rotation.z = 0;
          this._ring(T.x, T.z, 0.7, 'steel', 0.8, 18);
          this._light(T.x, 0.9, T.z, [0.8, 0.9, 1.2], 1.4, 4, 0.4);
        }
        continue;
      }
      // the blow rocks him and he springs back
      T.leanV += (-T.lean * 34 - T.leanV * 7) * dt;
      T.lean = clamp(T.lean + T.leanV * dt, -0.5, 0.7);
      if (!Number.isFinite(T.lean + T.leanV)) T.lean = T.leanV = 0;
      T.group.rotation.x = -T.lean * 0.22;
      T.group.rotation.z = T.lean * 0.1;
      T.group.rotation.y = T.yaw + T.lean * 0.12;
    }
  }

  _updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const b = this.projectiles[i];
      const def = b.def ?? SPELLS.bolt;
      const id = b.spell ?? 'bolt';
      const arc = b.kind === 'arcane';
      const sparkCol = arc ? [1.1, 2.1, 2.8] : [1.4, 1.1, 2.4];
      const trailKind = arc ? 'steel' : 'void';
      const sx = b.x, sz = b.z;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.life -= dt;
      b.dist += Math.hypot(b.x - sx, b.z - sz);
      b.trail -= dt;
      if (b.trail <= 0) {
        b.trail = arc ? 0.014 : 0.018;
        this.game.fx?.fire?.spawn?.({ x: b.x, y: b.y, z: b.z, vx: b.vx * 0.03, vy: rr(-0.1, 0.25), vz: b.vz * 0.03, life: arc ? 0.2 : 0.24, size: arc ? 0.46 : 0.5, sizeEnd: 0.12, heat: arc ? 1.75 : 1.45, heatEnd: 0.12, kind: trailKind, drag: 1.4 });
        if (rnd() < (arc ? 0.5 : 0.35)) this._mote(b.x, b.y, b.z, arc ? [0.8, 1.8, 2.7] : [1.1, 1.3, 2.2]);
      }
      let hit = null;
      for (const T of this.targets) {
        if (T.dead) continue;
        if (b.hitT?.has(T)) continue;
        if (Math.hypot(T.x - b.x, T.z - b.z) <= def.radius) { hit = T; break; }
      }
      if (hit) {
        this._damage(hit, def.damage, b.x, b.z, id);
        this._spark(b.x, b.y, b.z, arc ? 9 : 12, sparkCol);
        this.game.shake?.(arc ? 0.07 : 0.1);
        if (b.pierce > 0) {
          // Piercing Bolt / Arcane Pulse: punch through and carry on, a little weaker each body
          b.pierce--;
          b.hitT?.add(hit);
          b.def = { ...def, damage: def.damage * 0.72, poise: (def.poise ?? 0) * 0.7 };
          hit = null;
        }
      } else {
        // no dummy in the way: a boss's body takes the bolt (the level's own, or a Lab spawn)
        const boss = this._boss();
        const B = boss ? this._bossAlong(boss, sx, sz, b.x, b.z, b.y, def.radius) : null;
        if (B) {
          hit = B.h;
          if (b.hitBoss?.has(B.h)) hit = null;
          else if (this._damageBoss(boss, B.h, def.damage, B.x, B.z, id) > 0) this.game.shake?.(arc ? 0.07 : 0.1);
          else this._spark(B.x, b.y, B.z, 8, arc ? [1.0, 1.8, 2.5] : [1.2, 1.1, 2.0]); // his guard turned it
          if (B && (b.hitBoss?.has(B.h) || hit) && B.h) {
            if (b.pierce > 0) {
              b.pierce--;
              b.hitBoss?.add(B.h);
              b.def = { ...def, damage: def.damage * 0.72, poise: (def.poise ?? 0) * 0.7 };
              hit = null;
            }
          }
        }
      }
      if (!hit && !b.remote && this.game.mp?.isPvp) {
        for (const P of this.game.mp.getPvpTargets()) {
          if (P.shield || b.hitT?.has(P.id)) continue;
          if (Math.hypot(P.x - b.x, P.z - b.z) <= def.radius + P.r) {
            this.game.mp.reportPvpHit(P.id, def.damage, id, { x: P.x, y: b.y, z: P.z });
            this._spark(b.x, b.y, b.z, arc ? 9 : 12, sparkCol);
            this._light(b.x, b.y, b.z, [0.8, 1.6, 2.5], 2.0, 4.5, 0.2);
            if (b.pierce > 0) {
              b.pierce--;
              b.hitT?.add(P.id);
              b.def = { ...def, damage: def.damage * 0.72 };
            } else {
              hit = P;
            }
            break;
          }
        }
      }
      if (hit || b.life <= 0 || b.dist > def.range) {
        if (!hit) this._spark(b.x, b.y, b.z, 7, sparkCol);
        this.projectiles.splice(i, 1);
      }
    }
  }

  _updateBroom(dt) {
    const b = this.broom;
    if (!b) return;
    if (this.player.state === 'fly') return; // the rider places it (flight.js)
    if (!b.arrived) {
      b.t = Math.min(1, b.t + dt / b.dur);
      const u = b.t * b.t * (3 - 2 * b.t);
      const x = lerp(b.from.x, b.to.x, u);
      const z = lerp(b.from.z, b.to.z, u);
      const y = lerp(b.from.y, 0.35, u) + Math.sin(u * Math.PI) * 3.2;
      b.group.position.set(x, y, z);
      // it flies handle-first, level, and levels out as it comes in
      b.group.rotation.y = b.yaw;
      b.group.rotation.x = Math.PI / 2 * (1 - smoothstep(0.72, 1, b.t));
      b.group.rotation.z = Math.sin(u * Math.PI) * 0.25;
      if (rnd() < 0.35) this._mote(x, y, z, [1.0, 1.2, 1.7]);
      if (b.t >= 1) {
        b.arrived = true;
        b.bob = 0;
        this._emit('player:broom', { state: 'arrived' });
        this._ring(b.to.x, b.to.z, 0.55, 'steel', 0.8, 18);
        this._light(b.to.x, 0.8, b.to.z, [0.7, 0.8, 1.1], 1.6, 4.5, 0.45);
        this.game.fx?.shed?.burst?.(b.to.x, 1.0, b.to.z, 0, 1, 6, TARGET_SHED);
      }
      return;
    }
    // it waits beside him, leaning a little, bobbing on its own
    b.bob += dt;
    const p = this.player.position;
    const side = this.player.yaw + Math.PI / 2;
    const tx = p.x + Math.sin(side) * 1.35, tz = p.z + Math.cos(side) * 1.35;
    b.to.x = damp(b.to.x, tx, 4, dt);
    b.to.z = damp(b.to.z, tz, 4, dt);
    b.group.position.set(b.to.x, 0.32 + Math.sin(b.bob * 2.1) * 0.05, b.to.z);
    b.group.rotation.y = damp(b.group.rotation.y, this.player.yaw + 0.6, 3, dt);
    b.group.rotation.x = 0.18;
    b.group.rotation.z = Math.sin(b.bob * 1.4) * 0.04;
  }

  /** The broom leaves (a level change / a reset). */
  clear() {
    for (const b of this.projectiles) this.game.fx?.fire?.spawn?.({ x: b.x, y: b.y, z: b.z, life: 0.3, size: 0.5, heat: 0.8, kind: 'void' });
    this.projectiles.length = 0;
    this.arts.length = 0;
    this._clearBroom(true);
    this._clearGrims();
    this.avada = null;
    this.avadaChargeT = 0;
    this.avadaLightT = 0;
    this.lumos.on = false;
    this.lumos.light?.kill?.();
    this.lumos.light = null;
    this.ward.t = 0;
    this.ward.reduce = 0;
    for (const T of this.targets) this.group.remove(T.group);
    this.targets.length = 0;
    this.spawned = false;
  }

  // ------------------------------------------------------------------ helpers
  _aimPoint(range) {
    const p = this.player.position, g = this.game, a = this._aim;
    let x = Number.isFinite(g.mouseGround?.x) ? g.mouseGround.x : NaN;
    let z = Number.isFinite(g.mouseGround?.z) ? g.mouseGround.z : NaN;
    const d = g.dragon;
    if (!Number.isFinite(x + z) && d && typeof d.lockPoint === 'function' && d.isTargetable?.()) {
      d.lockPoint(_v);
      x = _v.x; z = _v.z;
    }
    if (!Number.isFinite(x + z)) {
      x = p.x + Math.sin(this.player.yaw) * range;
      z = p.z + Math.cos(this.player.yaw) * range;
    }
    let dx = x - p.x, dz = z - p.z;
    const len = Math.hypot(dx, dz);
    if (len > range) { x = p.x + (dx / len) * range; z = p.z + (dz / len) * range; }
    if (len < 1.2) { x = p.x + Math.sin(this.player.yaw) * 1.6; z = p.z + Math.cos(this.player.yaw) * 1.6; }
    // a target near the aim point takes the blow (the field's test targets)
    let best = null, bd = 2.6;
    for (const T of this.targets) {
      if (T.dead) continue;
      const dd = Math.hypot(T.x - x, T.z - z);
      if (dd < bd) { bd = dd; best = T; }
    }
    if (best) { x = best.x; z = best.z; }
    a.x = x; a.z = z;
    return a;
  }

  /**
   * The Protective Circle as a body round him, not a line on the floor: a denser floor ring plus a
   * dome of heat on the shell (1.55 m at the feet, narrowing to ~1.2 m at 2.45 m up, a faint crown
   * where it closes), redrawn every 0.1 s so it follows him and shimmers. Every letter is fire-field
   * 'void' heat (the house style: no new style, no mesh). `first` seeds the whole dome at the cast;
   * afterwards a rotating band keeps it alive without emptying the field's budget.
   */
  _wardShell(x, z, first = false) {
    const R = 1.55, H = 2.45;
    // the floor: an outer and an inner ring, so the base reads solid from the game camera
    this._ring(x, z, R, 'void', 0.6, first ? 34 : 24);
    this._ring(x, z, R * 0.9, 'void', 0.4, first ? 24 : 16);
    // the dome: an irrational phase step, so no column is drawn twice in a row and no seam shows
    const spin = (this.ward.spin = (this.ward.spin + 0.3819660113) % 1);
    const n = first ? 64 : 22;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * TAU + spin * TAU;
      const u = (i * 0.6180339887 + spin) % 1; // 0 at the feet … 1 at the crown
      const r = R - 0.35 * u * u; // the dome's inward curve
      this.game.fx?.fire?.spawn?.({
        x: x + Math.cos(a) * r, y: 0.1 + H * u, z: z + Math.sin(a) * r,
        vx: Math.cos(a) * rr(-0.06, 0.14), vy: rr(0.2, 0.55), vz: Math.sin(a) * rr(-0.06, 0.14),
        life: rr(0.3, 0.52), size: rr(0.26, 0.42), sizeEnd: rr(0.06, 0.16),
        heat: rr(0.35, 0.85), heatEnd: 0.08, kind: 'void', drag: 2.4,
      });
    }
    // the crown: a few letters where the dome closes, so its top edge is legible against the sky
    const m = first ? 18 : 8;
    for (let i = 0; i < m; i++) {
      const a = ((i + 0.5) / m) * TAU + spin * TAU;
      this.game.fx?.fire?.spawn?.({
        x: x + Math.cos(a) * (R - 0.35), y: 0.1 + H + rr(-0.05, 0.08), z: z + Math.sin(a) * (R - 0.35),
        vx: Math.cos(a) * 0.1, vy: rr(0.1, 0.3), vz: Math.sin(a) * 0.1,
        life: rr(0.28, 0.45), size: rr(0.24, 0.36), sizeEnd: 0.06, heat: rr(0.45, 0.9), heatEnd: 0.1,
        kind: 'void', drag: 2.6,
      });
    }
  }

  _ring(x, z, r, kind, heat, n, size = 0.26, arc = null) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      if (arc && !inWardArc(a, arc)) continue;
      this.game.fx?.fire?.spawn?.({
        x: x + Math.cos(a) * r, y: 0.08, z: z + Math.sin(a) * r,
        vx: Math.cos(a) * 0.15, vy: rr(0.05, 0.3), vz: Math.sin(a) * 0.15,
        life: rr(0.22, 0.4), size, sizeEnd: size * 0.4, heat, heatEnd: 0.12, kind, drag: 2.2,
      });
    }
  }

  _blast(x, z, r) {
    for (let i = 0; i < 46; i++) {
      const a = rnd() * TAU, rad = r * Math.sqrt(rnd());
      this.game.fx?.fire?.spawn?.({
        x: x + Math.cos(a) * rad, y: rr(0.1, 0.6), z: z + Math.sin(a) * rad,
        vx: Math.cos(a) * rr(0.5, 3.5), vy: rr(1.5, 6.5), vz: Math.sin(a) * rr(0.5, 3.5),
        life: rr(0.45, 0.95), size: rr(0.7, 1.4), sizeEnd: rr(0.2, 0.5),
        heat: rr(0.9, 1.8), heatEnd: 0.15, kind: 'fire', drag: 1.6, gravity: 2.2,
      });
    }
    this._ring(x, z, r * 0.55, 'fire', 1.2, 40);
    this._ring(x, z, r, 'steel', 1.4, 30);
    for (let i = 0; i < 18; i++) this._mote(x + rr(-r, r) * 0.7, rr(0.4, 1.8), z + rr(-r, r) * 0.7, [2.0, 1.0, 0.35]);
  }

  _spark(x, y, z, n, color) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, sp = rr(0.5, 2.6);
      this.game.fx?.add?.spawn?.({
        x, y, z, vx: Math.cos(a) * sp, vy: rr(0.4, 2.2), vz: Math.sin(a) * sp,
        life: rr(0.25, 0.55), size: rr(0.1, 0.2), sizeEnd: 0.02,
        glyph: '.*+', color, colorEnd: [0.3, 0.25, 0.4], alpha: 0.9, alphaEnd: 0,
        drag: 2.4, gravity: -1.2, spin: rr(-4, 4),
      });
    }
  }

  _mote(x, y, z, color) {
    this.game.fx?.add?.spawn?.({
      x, y, z, vx: rr(-0.4, 0.4), vy: rr(0.15, 0.7), vz: rr(-0.4, 0.4),
      life: rr(0.4, 0.9), size: rr(0.06, 0.12), sizeEnd: 0.01,
      glyph: '.·', color, colorEnd: [0.2, 0.2, 0.3], alpha: 0.8, alphaEnd: 0,
      drag: 1.4, gravity: -0.5, spin: rr(-3, 3),
    });
  }

  _light(x, y, z, color, intensity, radius, life) {
    return this.game.lights?.add?.({ x, y, z, color, intensity, radius, life, fade: 0.3, flicker: 0.08 }) ?? null;
  }
}
// --- Green Lumos + Dense Blue-Fire Protego Diabolica (bottom of spells.js) ---
Spellbook.prototype._lumos = function () {
  const L = this.lumos, t = this.tip(new THREE.Vector3());
  if (L.on) {
    L.on = false;
    L.light?.kill?.();
    L.light = null;
    this._emit('player:lumos', { on: false });
    this._spark(t.x, t.y, t.z, 5, [0.25, 1.45, 0.45]);
    return;
  }
  L.on = true;
  L.light = this.game.lights?.add?.({
    x: t.x, y: t.y, z: t.z,
    color: [0.2, 1.55, 0.45],
    intensity: 2.8,
    radius: 10,
    life: Infinity,
    fade: 0.35,
    flicker: 0.1,
  }) ?? null;
  this._emit('player:lumos', { on: true });
  this._ring(t.x, t.z, 0.55, 'steel', 0.75, 24);
  this._spark(t.x, t.y, t.z, 10, [0.3, 2.0, 0.65]);
};

Spellbook.prototype._ward = function () {
  const p = this.player.position, def = SPELLS.ward;
  this.ward.t = def.duration;
  this.ward.max = def.duration;
  this.ward.reduce = def.reduce;
  this.ward.cx = p.x;
  this.ward.cz = p.z;
  this.ward.burnT = 0;
  this.ward.fireT = 0;
  this.ringT = 0;
  this._emit('player:ward', { on: true, duration: def.duration });
  this._wardShell(p.x, p.z, true);
  this.game.mp?.onLocalSpellCast?.('ward', { ox: p.x, oy: 1.0, oz: p.z, yaw: this.player.yaw });
  this.game.shake?.(0.28);
};

// While the Protective Circle is being cast (the ward's own plant-and-turn animation, anim.js),
// the ring only exists on the arc the wand has swept so far: { tip: the live wand-tip azimuth,
// cover: the fraction of the turn done }. Outside that cast the ring is whole (null).
Spellbook.prototype._wardArc = function () {
  const pl = this.player, def = SPELLS.ward;
  if (!pl || pl.state !== 'cast' || pl.castId !== 'ward') return null;
  const cover = wardCastSweepK(pl.stateT, def.castTime);
  if (!(cover < 0.999)) return null;
  const t = this.tip(_wardTip), p = pl.position;
  return { tip: Math.atan2(t.z - p.z, t.x - p.x), cover: clamp(cover, 0, 1) };
};

Spellbook.prototype._wardShell = function (x, z, burst = false) {
  const R = 3.2;
  const cx = Number.isFinite(this.ward.cx) ? this.ward.cx : x;
  const cz = Number.isFinite(this.ward.cz) ? this.ward.cz : z;
  // Stay in the palette's vivid body-to-hot range so the blue reads deep and bright, not white.
  const heat = burst ? 1.9 : 1.7;
  // An irrational phase step, so no column is drawn twice in a row and no seam shows.
  const spin = (this.ward.spin = ((this.ward.spin || 0) + 0.3819660113) % 1);
  const fire = this.game.fx?.fire;
  const arc = this._wardArc();

  // Thick blue wall: a hot core ring between two cooler shoulders keeps the rim crisp.
  this._ring(cx, cz, R - 0.22, 'blue', heat * 0.72, 72, 0.26, arc);
  this._ring(cx, cz, R,        'blue', heat,        96, 0.26, arc);
  this._ring(cx, cz, R + 0.22, 'blue', heat * 0.72, 72, 0.26, arc);

  // Blue fire inside the circle: a filled ember bed and inner rings, so the floor reads as a
  // solid rune circle instead of a thin outline.
  this._ring(cx, cz, R * 0.84, 'blue', heat * 0.46, 40, 0.44, arc);
  this._ring(cx, cz, R * 0.55, 'blue', heat * 0.38, 28, 0.48, arc);
  this._ring(cx, cz, R * 0.24, 'blue', heat * 0.3, 16, 0.5, arc);
  const inner = burst ? 44 : 22;
  for (let i = 0; i < inner; i++) {
    const a = rnd() * TAU, rad = Math.sqrt(rnd()) * R * 0.86;
    if (arc && !inWardArc(a, arc)) continue;
    fire?.spawn?.({
      x: cx + Math.cos(a) * rad, y: rr(0.1, 0.45), z: cz + Math.sin(a) * rad,
      vx: Math.cos(a) * rr(0.1, 0.5), vy: rr(0.5, 1.4), vz: Math.sin(a) * rr(0.1, 0.5),
      life: rr(0.26, 0.5), size: rr(0.3, 0.52), sizeEnd: 0.12,
      heat: rr(0.55, 1.0), heatEnd: 0.15, kind: 'blue', drag: 1.8,
    });
  }

  // Rising blue tongues round the rim, tall enough to read as a wall from the game camera.
  const steps = burst ? 64 : 40;
  for (let i = 0; i < steps; i++) {
    const a = spin * TAU + (i / steps) * TAU;
    if (arc && !inWardArc(a, arc)) continue;
    const gx = cx + Math.cos(a) * R;
    const gz = cz + Math.sin(a) * R;
    const h = 0.25 + ((i * 7 + Math.floor(this.time * 24)) % 10) * 0.23;
    const col = i % 3 === 0 ? [0.16, 0.62, 2.7] : i % 3 === 1 ? [0.3, 0.95, 3.0] : [0.55, 1.25, 3.2];
    this._spark(gx, h, gz, 2, col);
  }

  // The leading edge of the ring: fire still erupting along the wand's path (closing the circle).
  if (arc) {
    for (let j = 0; j < 6; j++) {
      const aa = arc.tip + rr(-0.09, 0.09), rad = R + rr(-0.28, 0.28);
      fire?.spawn?.({
        x: cx + Math.cos(aa) * rad, y: rr(0.15, 1.15), z: cz + Math.sin(aa) * rad,
        vx: Math.cos(aa) * rr(0.2, 0.8), vy: rr(0.6, 1.8), vz: Math.sin(aa) * rr(0.2, 0.8),
        life: rr(0.24, 0.42), size: rr(0.34, 0.56), sizeEnd: 0.1,
        heat: rr(1.0, 1.5), heatEnd: 0.15, kind: 'blue', drag: 1.8,
      });
    }
  }

  this._light(cx, 1.35, cz, [0.14, 0.58, 2.4], burst ? 4.8 : 3.8, 13, 0.3);
};

const _origSpellUpdate = Spellbook.prototype.update;
Spellbook.prototype.update = function (dt) {
  const res = _origSpellUpdate.call(this, dt);

  // Keep Lumos green
  if (this.lumos?.on && this.lumos.light) {
    const t = this.tip(_v);
    this.lumos.light.x = t.x;
    this.lumos.light.y = t.y;
    this.lumos.light.z = t.z;
    if (this.lumos.light.color) this.lumos.light.color = [0.2, 1.55, 0.45];
    if ((this.tipT || 0) <= 0.02) this._spark(t.x, t.y, t.z, 2, [0.25, 1.9, 0.55]);
  }

  // Keep Protego Diabolica roaring continuously & burning enemies on contact
  if (this.ward?.t > 0) {
    const p = this.player.position;
    this.ward.cx = p.x;
    this.ward.cz = p.z;

    this.ward.fireT = (this.ward.fireT || 0) - dt;
    if (this.ward.fireT <= 0) {
      this.ward.fireT = 0.08;
      this._wardShell(p.x, p.z, false);
    }

    this.ward.burnT = (this.ward.burnT || 0) - dt;
    if (this.ward.burnT <= 0) {
      this.ward.burnT = 0.35;
      const R = 3.2;
      for (const T of this.targets) {
        if (T.dead) continue;
        if (Math.hypot(T.x - p.x, T.z - p.z) <= R + 0.7) this._damage(T, 11, p.x, p.z, 'ward');
      }
      const boss = this._boss?.();
      const B = boss ? this._bossSphere?.(boss, p.x, 1.1, p.z, R + 0.65) : null;
      if (B) this._damageBoss?.(boss, B.h, 13, p.x, p.z, 'ward');
      if (this.game.mp?.isPvp) {
        for (const P of this.game.mp.getPvpTargets()) {
          if (P.shield) continue;
          if (Math.hypot(P.x - p.x, P.z - p.z) <= R + 0.7) {
            this.game.mp.reportPvpHit(P.id, 11, 'ward', { x: P.x, y: 1.0, z: P.z });
          }
        }
      }
    }
  }

  return res;
};

/** Multiplayer: replay another player's spell visuals, scorch & grass gusts with zero self-damage. */
Spellbook.prototype.playRemoteSpell = function (ev) {
  if (!ev || !ev.spellId) return;
  const id = ev.spellId;
  const ox = Number.isFinite(ev.ox) ? ev.ox : 0;
  const oy = Number.isFinite(ev.oy) ? ev.oy : 1.1;
  const oz = Number.isFinite(ev.oz) ? ev.oz : 0;
  const dx = Number.isFinite(ev.dx) ? ev.dx : Math.sin(ev.yaw ?? 0);
  const dz = Number.isFinite(ev.dz) ? ev.dz : Math.cos(ev.yaw ?? 0);
  const tx = Number.isFinite(ev.tx) ? ev.tx : ox;
  const tz = Number.isFinite(ev.tz) ? ev.tz : oz;
  const def = this.def(id);
  if (!def) return;

  const st = getBreathingStyle(ev.stanceId);
  const stSpark = [st.tintRGB[0] * 2.5, st.tintRGB[1] * 2.5, st.tintRGB[2] * 2.5];
  const stLight = [st.tintRGB[0] * 1.9, st.tintRGB[1] * 1.9, st.tintRGB[2] * 1.9];

  if (id === 'wandBolt' || id === 'wandShards' || id === 'wandPulse' || id === 'bolt') {
    const n = def.count ?? 1;
    const spread = def.spread ?? 0;
    const arc = id !== 'bolt';
    for (let k = 0; k < n; k++) {
      const off = n > 1 ? (k - (n - 1) / 2) * spread : 0;
      const c = Math.cos(off), s = Math.sin(off);
      const ux = dx * c - dz * s, uz = dx * s + dz * c;
      this.projectiles.push({
        x: ox + ux * 0.25, y: Math.max(0.95, oy), z: oz + uz * 0.25,
        vx: ux * def.speed, vz: uz * def.speed, life: def.range / def.speed, dist: 0, trail: 0,
        def, spell: id, kind: arc ? 'arcane' : 'bolt', pierce: 0, remote: true, hitT: new Set(), hitBoss: new Set(),
      });
    }
    this._spark(ox, oy, oz, id === 'wandPulse' ? 10 : 6, arc ? stSpark : [1.2, 1.5, 2.6]);
    this._light(ox, oy, oz, arc ? stLight : [0.6, 0.7, 1.5], 1.8, 5, 0.22);
    return;
  }

  if (id === 'wandWave') {
    const yaw = Math.atan2(dx, dz);
    const F = this.game.fx?.fire;
    if (F?.spawn) {
      for (let i = 0; i < 36; i++) {
        const a = yaw + rr(-(def.cone ?? 0.6), def.cone ?? 0.6) * 0.92;
        const r = rr(0.7, (def.range ?? 8) * 0.85);
        F.spawn({
          x: ox + Math.sin(a) * r, y: rr(0.25, 1.8), z: oz + Math.cos(a) * r,
          vx: Math.sin(a) * rr(1.4, 4.8), vy: rr(0.2, 1.8), vz: Math.cos(a) * rr(1.4, 4.8),
          life: rr(0.28, 0.56), size: rr(0.45, 0.95), sizeEnd: 0.14, heat: rr(1.2, 1.9), heatEnd: 0.12,
          kind: i % 3 === 0 ? 'void' : 'steel', drag: 2.0, gravity: 0.5,
        });
      }
    }
    this._ring(ox + dx * 1.4, oz + dz * 1.4, 1.1, st.id === 'tempest' ? 'steel' : 'void', 1.2, 18);
    this._spark(ox + dx * 1.4, 1.25, oz + dz * 1.4, 20, stSpark);
    this.game.world?.gust?.(ox + dx * 3.0, oz + dz * 3.0, 1.1, 6.5);
    return;
  }

  if (id === 'ward') {
    this._ring(ox, oz, 3.1, 'void', 1.25, 30);
    this._spark(ox, 1.1, oz, 14, [0.7, 1.4, 2.8]);
    this._light(ox, 0.9, oz, [0.35, 0.9, 2.1], 3.2, 9, 0.7);
    this.game.world?.scorch?.ground?.(ox, oz, 2.2);
    return;
  }

  if (id === 'destruct') {
    this._blast(tx, tz, def.radius ?? 4);
    this._light(tx, 1.4, tz, [1.6, 0.55, 0.12], 5.0, 11, 0.75);
    this.game.world?.scorch?.ground?.(tx, tz, 2.0);
    this.game.world?.gust?.(tx, tz, 1.4, 8.0);
    return;
  }

  if (id === 'avada') {
    this._avadaBlast(tx, oy, tz);
    this.game.world?.scorch?.ground?.(tx, tz, 2.4);
    this.game.world?.gust?.(tx, tz, 1.5, 9.0);
  }
};
