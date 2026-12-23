import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, dampAngle, lerp, smoothstep, TAU, wrapAngle } from '../../core/math.js';
import { createSurfaceGlyphMaterial, FLAG } from '../../render/materials.js';
import { markCaster } from '../../render/pipeline.js';
import { ellipsoidGeometry, limbGeometry, hornGeometry } from '../../render/glyphGeometry.js';
import { isDevFeatureOn } from '../../core/devState.js';

// Realistic White Horse (clean equine anatomy + spring-damper mane & tail physics).
// Drop-in compatible with world/field.js (`horseSpawn`), player.js / anim.js (`horseRide`),
// and all movement, collision, mounting, dismounting, and Starlight Dash mechanics.

export const HORSE = Object.freeze({
  mountRange: 3.4, // m: he must stand this close to the horse to mount it
  mountTime: 0.5, // s: rising onto the saddle
  dismountTime: 0.38, // s: stepping down beside it
  saddleY: 1.70, // m: the rider's root on the saddle (anim.js `horseRide` seats the hips here)
  radius: 0.82, // m: the horse's body for the ground's collision circles
  walkSpeed: 3.2, // m/s: a short W press
  trotSpeed: 9.4, // m/s: W held (or a half-pushed stick)
  gallopSpeed: 16.5, // m/s: Shift (or a full stick held past the walk)
  reverseSpeed: 3.4, // m/s: S
  walkHold: 0.5, // s of forward input before the walk eases into a trot
  accel: 4.6, // 1/s: the speed's damping onto the wanted one
  decel: 3.2, // 1/s: ... with no input (it coasts down)
  brake: 11, // 1/s: Space
  turn: 3.1, // rad/s: standing / walking (tight pivot)
  turnGallop: 1.25, // rad/s: at full gallop (wide arc)
  stickGallop: 1.3, // s of full forward stick on a phone before the trot eases into a gallop
  dashSpeed: 20, // m/s: Starlight Dash
  dashTime: 0.4, // s
  dashCooldown: 4.5, // s
  dashAccel: 14, // 1/s: the dash's speed ease
  dashTurn: 0.55, // the turn rate's share while dashing
  bound: 58, // m: the walking circle (the level's playerBound wins)
  gaitWalk: 3.7, // m/s: below this, the walk
  gaitGallop: 11.0, // m/s: at or above this, the gallop
  stepTrot: 0.2, // s between hoofbeats at a trot
  stepGallop: 0.125, // ... and at a gallop
});

// cosmetic noise from this module's own stream (the seeded sims replay Math.random)
let seed = 0x2f6e1b91;
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const rr = (a, b) => a + (b - a) * rnd();

// Natural White Horse palette tuned for crisp ASCII shading:
// luminous pearl-white coat with clean shadow falloff, silky snow-white mane & tail,
// rich dark espresso leather tack, subtle brushed iron hardware, dark hooves, and natural dark eyes.
const LIT = { key: [-0.5, 0.92, 1.0], envSat: 0.22 };
const COAT = { ...LIT, light: [1.08, 0.72, 0.34, 0.03], strokes: 'axis', strokeEdge: 0.44, ink: [0.86, 0.88, 0.91] };
const MANE = { ...LIT, light: [1.12, 0.84, 0.48, 0.04], strokes: 'axis', strokeEdge: 0.32, ink: [0.97, 0.98, 1.0] };
const TACK = { ...LIT, light: [1.0, 0.76, 0.45, 0.02], strokes: 'axis', strokeEdge: 0.4, ink: [0.16, 0.105, 0.075] };
const GOLD = { ...LIT, light: [1.1, 0.86, 0.68, 0.03], strokes: 'axis', strokeEdge: 0.46, ink: [0.58, 0.6, 0.64] };
const STEEL = { ...LIT, light: [0.95, 0.72, 0.42, 0.02], strokes: 'axis', strokeEdge: 0.44, ink: [0.15, 0.15, 0.17] };
const EYE = { ...LIT, light: [0.6, 0.4, 0.3, 0.02], strokes: 'none', ink: [0.06, 0.055, 0.07] };

const HIP_Y = 1.15; // the leg pivot (inside the body)
const UPPER_LEG = 0.54;
const LOWER_LEG = 0.54;
const HOOF = 0.075;
const NECK_BASE = -0.82; // local +Z points up / forward
const HEAD_BASE = 0.66; // head levels out naturally forward-down
const TAIL_BASE = 1.92; // local +Z points down / back (Math.PI/2 = straight down, Math.PI = straight back)

// High-resolution geometry helper for smooth ASCII normal gradients
const ell = (rx, ry, rz, w = 22, h = 16) => ellipsoidGeometry(rx, ry, rz, { widthSegs: w, heightSegs: h });

// Second-order spring-damper step for organic hair/tail motion
function springStep(state, target, stiffness, damping, dt) {
  const acc = (target - state.x) * stiffness - state.v * damping;
  state.v += acc * dt;
  state.x += state.v * dt;
  return state.x;
}

export class MagicalHorse {
  constructor(game, player) {
    this.game = game;
    this.player = player;
    this.enabled = false;
    this.mode = 'idle'; // idle | mount | ridden | dismount
    this.time = 0;
    this.phase = 0;
    this.speed = 0;
    this.yaw = Math.PI;
    this.bank = 0;
    this.holdT = 0;
    this.gait = 'idle';
    this.dashT = 0;
    this.dashCd = 0;
    this.trailT = 0;
    this.moteT = 0.4;
    this.stepT = 0;
    this.modeT = 0;
    this.riderBob = 0;
    this._from = new THREE.Vector3();
    this._fromYaw = this.yaw;
    this._home = new THREE.Vector3();
    this._spot = new THREE.Vector3();

    this.group = new THREE.Group();
    this.group.name = 'magicalHorse';
    this.group.rotation.order = 'YXZ';
    this.position = this.group.position;
    this.bodyGroup = new THREE.Group();

    this._mats = null;
    this._built = false;
    this._legs = [];
    this._maneLocks = [];
    this._forelock = null;
    this.neck = null;
    this.head = null;
    this.tail = null;
    this._tailTip = null;
    this._tailWisps = [];

    // Secondary physics state for mane, tail, and turning inertia
    this._prevYaw = this.yaw;
    this._yawRate = 0;
    this._prevBob = 0;
    this._bobVel = 0;
    this._tailPhys = {
      pitch: { x: TAIL_BASE, v: 0 },
      sway: { x: 0, v: 0 },
      midPitch: { x: -0.22, v: 0 },
      midSway: { x: 0, v: 0 },
      tipPitch: { x: -0.18, v: 0 },
      tipSway: { x: 0, v: 0 },
    };

    this._build();
    if (!this.enabled || !isDevFeatureOn('enableHorseMount')) {
      this.enabled = false;
      this.group.visible = false;
      return;
    }
    this.game.scene?.add(this.group);
    markCaster(this.group);
    this._placeAtHome();
  }

  /** Enable/disable the horse dynamically from the Dev Vault (optionally summoning beside the player). */
  setActive(on, { summon = false } = {}) {
    const want = Boolean(on) && isDevFeatureOn('enableHorseMount');
    if (!want) {
      if (this.player?.state === 'ride') this.cancel('devLock');
      this.enabled = false;
      this.mode = 'idle';
      this.speed = 0;
      this.dashT = 0;
      this.group.visible = false;
      if (this.group.parent) this.group.parent.remove(this.group);
      return false;
    }
    if (!this._built) this._build({ force: true });
    if (!this.group.parent && this.game.scene) {
      this.game.scene.add(this.group);
      markCaster(this.group);
    }
    this.enabled = true;
    this.group.visible = true;
    if (summon) {
      this.summonNearPlayer();
    } else if (!Number.isFinite(this._home.x + this._home.z) || (this._home.x === 0 && this._home.z === 0)) {
      this.summonNearPlayer();
    } else {
      this._placeAtHome();
    }
    return true;
  }

  summonNearPlayer() {
    if (!isDevFeatureOn('enableHorseMount')) return false;
    const p = this.player;
    const base = p?.position
      ? { x: p.position.x + Math.sin((p.yaw ?? 0) + 1.05) * 3.0, z: p.position.z + Math.cos((p.yaw ?? 0) + 1.05) * 3.0 }
      : (this._spawnPreference() ?? { x: 4, z: 4 });
    const spot = this._safeSpawn(base);
    this._home.set(spot.x, 0, spot.z);
    if (!this._built) this._build({ force: true });
    if (!this.group.parent && this.game.scene) {
      this.game.scene.add(this.group);
      markCaster(this.group);
    }
    this.enabled = true;
    this.mode = 'idle';
    this.speed = 0;
    this.dashT = 0;
    this.yaw = p?.yaw ?? 0;
    this.group.visible = true;
    this._placeAtHome();
    return true;
  }

  // ------------------------------------------------------------------ build / spawn
  /** The level's meadow point (`CONFIG.world.horseSpawn`, set by world/field.js) or, for the field
   *  level only, its built-in point. Other levels get no horse (boss arenas stay untouched). */
  _spawnPreference() {
    const W = this.game.CONFIG?.world;
    const p = W?.horseSpawn;
    if (p && Number.isFinite(p.x + p.z)) return { x: p.x, z: p.z };
    if (this.game.level?.id === 'field') return { x: 14, z: 8 };
    return null;
  }

  /** A clear meadow spot: inside the walking bound and outside every static circle (and a little
   *  away from the bonfire, so the horse does not sit on the rest point). Never inside an obstacle. */
  _safeSpawn(pref) {
    const g = this.game;
    const bound = Number.isFinite(g.CONFIG?.world?.playerBound) ? g.CONFIG.world.playerBound : HORSE.bound;
    const circles = g.world?.colliders?.circles;
    const bf = g.world?.bonfire;
    const clear = (x, z) => {
      if (!Number.isFinite(x + z)) return false;
      if (Math.hypot(x, z) > bound - HORSE.radius - 0.5) return false;
      if (bf && Math.hypot(x - bf.x, z - bf.z) < 4.0) return false;
      if (Array.isArray(circles)) {
        for (const c of circles) {
          if (!(c.r > 0)) continue;
          if (Math.hypot(x - c.x, z - c.z) < c.r + HORSE.radius + 0.45) return false;
        }
      }
      return true;
    };
    const base = pref ?? { x: 0, z: 0 };
    for (const d of [0, 1.5, 3, 5, 8, 12, 18, 25, 34]) {
      for (const da of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.6, -2.6, Math.PI]) {
        const x = base.x + Math.sin(da) * d;
        const z = base.z + Math.cos(da) * d;
        if (clear(x, z)) return { x, z };
      }
    }
    const out = { x: base.x, z: base.z };
    g.world?.resolve?.(out, HORSE.radius, bound);
    if (!Number.isFinite(out.x + out.z)) { out.x = 0; out.z = 0; }
    return out;
  }

  _build({ force = false } = {}) {
    if (this._built) return;
    if (!force && !isDevFeatureOn('enableHorseMount')) {
      this.enabled = false;
      return;
    }
    const U = this.game.U;
    if (!U) return;
    const pref = this._spawnPreference() ?? (force ? { x: (this.player?.position?.x ?? 0) + 3, z: (this.player?.position?.z ?? 0) + 2 } : null);
    if (!pref) {
      this.enabled = false;
      return;
    }
    if (!this._mats) {
      const coat = createSurfaceGlyphMaterial(U, { ...COAT, wyrm: COAT, flag: FLAG.ART, glowMask: 1, seed: 1.7 });
      const mane = createSurfaceGlyphMaterial(U, { ...MANE, wyrm: MANE, flag: FLAG.ART, glowMask: 1, seed: 4.3 });
      const tack = createSurfaceGlyphMaterial(U, { ...TACK, wyrm: TACK, flag: FLAG.ART, glowMask: 1, seed: 7.1 });
      const gold = createSurfaceGlyphMaterial(U, { ...GOLD, wyrm: GOLD, flag: FLAG.ART, glowMask: 1, seed: 11.3 });
      const steel = createSurfaceGlyphMaterial(U, { ...STEEL, wyrm: STEEL, flag: FLAG.ART, glowMask: 1, seed: 14.7 });
      const eye = createSurfaceGlyphMaterial(U, { ...EYE, wyrm: EYE, flag: FLAG.ART, glowMask: 1, seed: 9.9 });

      this.coatMat = coat;
      this.maneMat = mane;
      this.tackMat = tack;
      this.goldMat = gold;
      this.steelMat = steel;
      this.eyeMat = eye;
      this._mats = [coat, mane, tack, gold, steel, eye];
    }
    const { coatMat: coat, maneMat: mane, tackMat: tack, goldMat: gold, steelMat: steel, eyeMat: eye } = this;
    this._built = true;
    const home = this._safeSpawn(pref);
    this.enabled = true;
    this._home.set(home.x, 0, home.z);
    this.yaw = 0;
    this._prevYaw = 0;
    this.group.add(this.bodyGroup);

    // ---- body: sleek, athletic natural equine musculature (barrel, chest, withers, sloped croup, tucked flank)
    const body = mergeGeometries([
      ell(0.39, 0.45, 1.02, 28, 20).translate(0, 1.34, 0.02),            // lean barrel ribcage
      ell(0.34, 0.41, 0.48, 24, 16).translate(0, 1.34, 0.72),            // natural chest
      ell(0.20, 0.31, 0.30, 18, 12).translate(0.15, 1.24, 0.87),         // right pectoral
      ell(0.20, 0.31, 0.30, 18, 12).translate(-0.15, 1.24, 0.87),        // left pectoral
      ell(0.18, 0.34, 0.36, 18, 12).translate(0.23, 1.44, 0.56),         // right shoulder slope
      ell(0.18, 0.34, 0.36, 18, 12).translate(-0.23, 1.44, 0.56),        // left shoulder slope
      ell(0.24, 0.22, 0.42, 20, 14).translate(0, 1.72, 0.50),            // defined withers
      ell(0.37, 0.43, 0.50, 24, 16).translate(0, 1.38, -0.74),           // rounded athletic croup
      ell(0.22, 0.36, 0.40, 18, 12).translate(0.20, 1.34, -0.75),        // right hindquarter
      ell(0.22, 0.36, 0.40, 18, 12).translate(-0.20, 1.34, -0.75),       // left hindquarter
      ell(0.29, 0.22, 0.66, 18, 12).translate(0, 1.03, 0.06),            // clean tucked belly
    ]);
    this.bodyGroup.add(new THREE.Mesh(body, coat));

    // ---- clean, realistic riding saddle, crimson saddle blanket, girth strap & stirrup leathers
    const CRIMSON_PAD = {
      color: [0.54, 0.085, 0.075],
      cell: [0.06, 0.085],
      levels: ["'^", "A^", "AA", "8A", "88"],
      glowMask: 1,
      seed: 12.1,
    };
    const crimson = createSurfaceGlyphMaterial(U, { ...CRIMSON_PAD, wyrm: CRIMSON_PAD, flag: FLAG.ART, glowMask: 1, seed: 12.1 });
    this._mats.push(crimson);
    const padGeo = mergeGeometries([
      ell(0.425, 0.34, 0.44, 24, 16).translate(0, 1.48, -0.02),           // rich crimson saddle blanket
    ]);
    this.bodyGroup.add(new THREE.Mesh(padGeo, crimson));

    const saddle = mergeGeometries([
      ell(0.28, 0.08, 0.36, 22, 12).translate(0, 1.80, -0.02),           // contoured leather seat
      ell(0.21, 0.09, 0.09, 18, 10).translate(0, 1.86, -0.27),           // subtle curved cantle
      ell(0.18, 0.08, 0.08, 18, 10).translate(0, 1.86, 0.24),            // subtle pommel
      // girth cinch wrapping cleanly around the barrel
      ell(0.405, 0.44, 0.065, 24, 12).translate(0, 1.33, 0.16),
      // stirrup leathers
      limbGeometry({ length: 0.54, r0: 0.016, r1: 0.016, radial: 8, rings: 4 }).rotateX(Math.PI / 2).translate(0.40, 1.66, 0.03),
      limbGeometry({ length: 0.54, r0: 0.016, r1: 0.016, radial: 8, rings: 4 }).rotateX(Math.PI / 2).translate(-0.40, 1.66, 0.03),
    ]);
    this.bodyGroup.add(new THREE.Mesh(saddle, tack));

    // subtle brushed iron stirrup irons & girth buckle
    const hardware = mergeGeometries([
      ell(0.026, 0.06, 0.06, 12, 8).translate(0.405, 1.09, 0.03),
      ell(0.026, 0.06, 0.06, 12, 8).translate(-0.405, 1.09, 0.03),
    ]);
    this.bodyGroup.add(new THREE.Mesh(hardware, gold));

    // ---- neck: graceful arched equine neck + articulated individual flowing white mane locks
    this.neck = new THREE.Group();
    this.neck.position.set(0, 1.60, 0.64);
    this.neck.rotation.x = NECK_BASE;
    this.bodyGroup.add(this.neck);

    const neckGeo = mergeGeometries([
      limbGeometry({ length: 0.86, r0: 0.27, r1: 0.16, radial: 20, rings: 12, bulge: 0.045 }),
      ell(0.14, 0.19, 0.42, 18, 12).translate(0, 0.11, 0.40),            // arched upper crest
      ell(0.13, 0.13, 0.34, 16, 10).translate(0, -0.11, 0.34),           // clean throatlatch
    ]);
    this.neck.add(new THREE.Mesh(neckGeo, coat));

    // Articulated mane locks along the neck crest: each lock pivots with real spring-damper physics!
    const maneSpecs = [
      { z: 0.10, y: 0.22, len: 0.30, rx: 0.042, ry: 0.034, side: 0.025, phase: 0.0 },
      { z: 0.20, y: 0.23, len: 0.34, rx: 0.044, ry: 0.035, side: -0.022, phase: 0.45 },
      { z: 0.30, y: 0.23, len: 0.36, rx: 0.044, ry: 0.036, side: 0.026, phase: 0.9 },
      { z: 0.40, y: 0.22, len: 0.37, rx: 0.042, ry: 0.035, side: -0.024, phase: 1.35 },
      { z: 0.50, y: 0.21, len: 0.36, rx: 0.040, ry: 0.034, side: 0.024, phase: 1.8 },
      { z: 0.60, y: 0.19, len: 0.34, rx: 0.038, ry: 0.032, side: -0.020, phase: 2.25 },
      { z: 0.70, y: 0.17, len: 0.30, rx: 0.035, ry: 0.030, side: 0.018, phase: 2.7 },
      { z: 0.79, y: 0.15, len: 0.24, rx: 0.030, ry: 0.026, side: -0.015, phase: 3.15 },
    ];
    for (const s of maneSpecs) {
      const pivot = new THREE.Group();
      pivot.position.set(s.side, s.y, s.z);
      // Natural drape: local +Y points back/up from neck; rotate so lock hangs gracefully down-back
      const lockGeo = mergeGeometries([
        ell(s.rx, s.len * 0.52, s.ry, 12, 8).translate(0, s.len * 0.42, -0.02),
        ell(s.rx * 0.72, s.len * 0.38, s.ry * 0.75, 10, 6).translate(s.side * 0.8, s.len * 0.74, -0.05),
      ]);
      pivot.add(new THREE.Mesh(lockGeo, mane));
      this.neck.add(pivot);
      this._maneLocks.push({
        pivot,
        baseX: -0.52, // natural drape angle along the neck crest
        baseZ: s.side * 3.8, // slight natural fall to the side of the neck
        phase: s.phase,
        pitch: { x: -0.52, v: 0 },
        roll: { x: s.side * 3.8, v: 0 },
      });
    }

    // ---- head: refined natural equine head, slim tapered muzzle, nostrils, alert ears, clean leather bridle
    this.head = new THREE.Group();
    this.head.position.set(0, 0, 0.82);
    this.head.rotation.x = HEAD_BASE;
    this.neck.add(this.head);

    const headGeo = mergeGeometries([
      ell(0.185, 0.215, 0.33, 22, 16).translate(0, 0.02, 0.04),                              // refined cranium
      ell(0.155, 0.145, 0.19, 16, 12).translate(0.065, -0.02, 0.05),                         // right cheek/jowl
      ell(0.155, 0.145, 0.19, 16, 12).translate(-0.065, -0.02, 0.05),                        // left cheek/jowl
      limbGeometry({ length: 0.39, r0: 0.14, r1: 0.088, radial: 18, rings: 10, bulge: 0.005 }).translate(0, -0.025, 0.21),
      ell(0.115, 0.085, 0.27, 16, 10).translate(0, -0.095, 0.24),                            // slender lower jaw
      ell(0.10, 0.088, 0.105, 16, 10).translate(0, -0.035, 0.58),                            // soft rounded muzzle
      ell(0.042, 0.042, 0.05, 10, 8).translate(0.055, -0.015, 0.54),                         // right nostril
      ell(0.042, 0.042, 0.05, 10, 8).translate(-0.055, -0.015, 0.54),                        // left nostril
      // alert upright equine ears (no fantasy horn)
      hornGeometry(0.22, 0.048).rotateX(-Math.PI / 2 + 0.26).translate(0.095, 0.21, -0.02),
      hornGeometry(0.22, 0.048).rotateX(-Math.PI / 2 + 0.26).translate(-0.095, 0.21, -0.02),
    ]);
    this.head.add(new THREE.Mesh(headGeo, coat));

    // Simple, authentic leather bridle (browband, cheekpieces, noseband) + silver bit rings
    const bridle = mergeGeometries([
      ell(0.112, 0.102, 0.024, 18, 8).translate(0, -0.03, 0.48),                             // noseband
      ell(0.165, 0.024, 0.024, 14, 8).translate(0, 0.14, 0.14),                              // browband
      limbGeometry({ length: 0.42, r0: 0.012, r1: 0.012, radial: 8, rings: 4 }).translate(0.14, 0.01, 0.08),
      limbGeometry({ length: 0.42, r0: 0.012, r1: 0.012, radial: 8, rings: 4 }).translate(-0.14, 0.01, 0.08),
    ]);
    this.head.add(new THREE.Mesh(bridle, tack));

    const bits = mergeGeometries([
      ell(0.028, 0.028, 0.028, 12, 8).translate(0.108, -0.06, 0.46),
      ell(0.028, 0.028, 0.028, 12, 8).translate(-0.108, -0.06, 0.46),
    ]);
    this.head.add(new THREE.Mesh(bits, gold));

    // Articulated silky white forelock between the ears that sways with head movement & wind
    const forelockPivot = new THREE.Group();
    forelockPivot.position.set(0, 0.18, 0.12);
    const forelockGeo = mergeGeometries([
      ell(0.036, 0.028, 0.14, 12, 8).translate(0, -0.01, 0.10),
      ell(0.024, 0.022, 0.10, 10, 6).translate(0.018, -0.025, 0.18),
    ]);
    forelockPivot.add(new THREE.Mesh(forelockGeo, mane));
    this.head.add(forelockPivot);
    this._forelock = { pivot: forelockPivot, pitch: { x: 0.22, v: 0 }, sway: { x: 0, v: 0 } };

    // Natural dark equine eyes
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(ell(0.032, 0.038, 0.028, 14, 10), eye);
      e.position.set(sx * 0.155, 0.055, 0.22);
      this.head.add(e);
    }

    // ---- tail: full, silky 3-stage articulated white tail with cascading side wisps (`children[1]` preserved)
    this.tail = new THREE.Group();
    this.tail.position.set(0, 1.50, -0.99);
    this.tail.rotation.x = TAIL_BASE;
    this.bodyGroup.add(this.tail);

    const tail1Geo = mergeGeometries([
      limbGeometry({ length: 0.44, r0: 0.072, r1: 0.082, radial: 16, rings: 10, bulge: 0.018 }),
      ell(0.075, 0.078, 0.24, 14, 10).translate(0, 0.01, 0.22),
    ]);
    this.tail.add(new THREE.Mesh(tail1Geo, mane)); // children[0]

    const tail2 = new THREE.Group();
    tail2.position.z = 0.42;
    tail2.rotation.x = -0.22;
    this.tail.add(tail2); // children[1] (preserved for compatibility)
    const tail2Geo = mergeGeometries([
      limbGeometry({ length: 0.46, r0: 0.082, r1: 0.056, radial: 16, rings: 10, bulge: 0.014 }),
      ell(0.05, 0.052, 0.24, 12, 8).translate(0.044, 0, 0.22),
      ell(0.05, 0.052, 0.24, 12, 8).translate(-0.044, 0, 0.22),
    ]);
    tail2.add(new THREE.Mesh(tail2Geo, mane));

    const tail3 = new THREE.Group();
    tail3.position.z = 0.44;
    tail3.rotation.x = -0.18;
    tail2.add(tail3);
    const tail3Geo = mergeGeometries([
      limbGeometry({ length: 0.42, r0: 0.056, r1: 0.014, radial: 14, rings: 10 }),
      ell(0.032, 0.034, 0.20, 10, 8).translate(0.028, 0, 0.16),
      ell(0.032, 0.034, 0.20, 10, 8).translate(-0.028, 0, 0.16),
    ]);
    tail3.add(new THREE.Mesh(tail3Geo, mane));
    this._tailTip = tail3;

    // ---- four clean, athletic equine legs: sculpted upper thigh/forearm, knee/hock, slender cannon, pastern & dark hoof
    for (const [x, z, front] of [[-0.29, 0.72, true], [0.29, 0.72, true], [-0.29, -0.78, false], [0.29, -0.78, false]]) {
      const leg = new THREE.Group();
      leg.position.set(x, HIP_Y, z);
      this.group.add(leg);

      const upperGeo = mergeGeometries([
        limbGeometry({ length: UPPER_LEG, r0: front ? 0.125 : 0.145, r1: 0.072, radial: 16, rings: 10, bulge: 0.018 }).rotateX(Math.PI / 2),
        ell(0.074, 0.072, 0.078, 14, 10).translate(0, -UPPER_LEG, front ? 0.008 : -0.016), // clean knee / hock
      ]);
      leg.add(new THREE.Mesh(upperGeo, coat));

      const knee = new THREE.Group();
      knee.position.y = -UPPER_LEG;
      leg.add(knee);

      const lowerGeo = mergeGeometries([
        limbGeometry({ length: LOWER_LEG, r0: 0.066, r1: 0.052, radial: 16, rings: 10, bulge: -0.006 }).rotateX(Math.PI / 2),
        ell(0.062, 0.055, 0.066, 12, 8).translate(0, -LOWER_LEG + 0.08, -0.008), // fetlock joint
        // subtle angled pastern leading cleanly into the hoof
        limbGeometry({ length: 0.09, r0: 0.052, r1: 0.058, radial: 12, rings: 4 }).rotateX(Math.PI / 2 - 0.22).translate(0, -LOWER_LEG + 0.06, 0.012),
      ]);
      knee.add(new THREE.Mesh(lowerGeo, coat));

      // Subtle natural white fetlock hair tuft (clean, not bulky)
      const fetlockTuft = new THREE.Mesh(ell(0.042, 0.058, 0.048, 10, 8), mane);
      fetlockTuft.position.set(0, -LOWER_LEG + 0.055, -0.045);
      knee.add(fetlockTuft);

      // Clean, natural dark equine hoof
      const hoof = new THREE.Mesh(limbGeometry({ length: HOOF, r0: 0.066, r1: 0.088, radial: 16, rings: 5 }).rotateX(Math.PI / 2), steel);
      hoof.position.set(0, -LOWER_LEG - 0.005, 0.025);
      knee.add(hoof);

      this._legs.push({ leg, knee, front, off: 0 });
    }
  }

  _placeAtHome() {
    this.group.position.copy(this._home);
    this.group.rotation.set(0, this.yaw, 0);
    this._prevYaw = this.yaw;
    this._yawRate = 0;
    this._prevBob = 0;
    this._bobVel = 0;
    this.speed = 0;
    this.holdT = 0;
    this.dashT = 0;
    this.dashCd = 0;
    this.gait = 'idle';
    this.mode = 'idle';
    this.modeT = 0;
    this.phase = 0;
    this.bank = 0;
    this.bodyGroup.position.set(0, 0, 0);
    this.bodyGroup.rotation.set(0, 0, 0);
    if (this.neck) this.neck.rotation.set(NECK_BASE, 0, 0);
    if (this.head) this.head.rotation.set(HEAD_BASE, 0, 0);
    if (this.tail) this.tail.rotation.set(TAIL_BASE, 0, 0);
    if (this.tail?.children?.[1]) this.tail.children[1].rotation.set(-0.22, 0, 0);
    if (this._tailTip) this._tailTip.rotation.set(-0.18, 0, 0);
    this._tailPhys.pitch.x = TAIL_BASE;
    this._tailPhys.pitch.v = 0;
    this._tailPhys.sway.x = 0;
    this._tailPhys.sway.v = 0;
    this._tailPhys.midPitch.x = -0.22;
    this._tailPhys.midPitch.v = 0;
    this._tailPhys.midSway.x = 0;
    this._tailPhys.midSway.v = 0;
    this._tailPhys.tipPitch.x = -0.18;
    this._tailPhys.tipPitch.v = 0;
    this._tailPhys.tipSway.x = 0;
    this._tailPhys.tipSway.v = 0;
    for (const m of this._maneLocks) {
      m.pitch.x = m.baseX;
      m.pitch.v = 0;
      m.roll.x = m.baseZ;
      m.roll.v = 0;
      m.pivot.rotation.set(m.baseX, 0, m.baseZ);
    }
    if (this._forelock) {
      this._forelock.pitch.x = 0.22;
      this._forelock.pitch.v = 0;
      this._forelock.sway.x = 0;
      this._forelock.sway.v = 0;
      this._forelock.pivot.rotation.set(0.22, 0, 0);
    }
    for (const L of this._legs) {
      L.leg.rotation.x = 0;
      L.knee.rotation.x = 0;
    }
    this._updateMats(0);
  }

  /** A reset (respawn / retry / level reset): off the horse, put it back at its meadow point. */
  reset() {
    if (!this.enabled || !isDevFeatureOn('enableHorseMount')) return;
    if (this.player.state === 'ride') this.player._toLoco(0.12);
    this.mode = 'idle';
    this.modeT = 0;
    this.speed = 0;
    this.dashT = 0;
    this.dashCd = 0;
    this.holdT = 0;
    this.gait = 'idle';
    this.bank = 0;
    this.yaw = 0;
    this.game?.cameraRig?.setRideFeel?.(0);
    this._placeAtHome();
    this.group.visible = true;
  }

  // ------------------------------------------------------------------ mounting
  get riding() {
    return this.enabled && this.player?.state === 'ride';
  }

  canMount() {
    if (!this.enabled || !isDevFeatureOn('enableHorseMount') || this.riding || !this.player?.alive) return false;
    const st = this.player.state;
    if (st !== 'idle' && st !== 'run' && st !== 'sprint') return false;
    const g = this.game;
    if (g.state !== 'explore') return false;
    const p = this.player.position, h = this.group.position;
    return Math.hypot(p.x - h.x, p.z - h.z) <= HORSE.mountRange;
  }

  /** E on foot beside it. False when it cannot start (the caller then lets the game use E). */
  tryMount() {
    if (!this.canMount()) return false;
    const p = this.player;
    this.mode = 'mount';
    this.modeT = 0;
    this._from.copy(p.position);
    this._fromYaw = p.yaw;
    this.speed = 0;
    this.dashT = 0;
    this.holdT = 0;
    p._enter('ride', 'horseRide', 0.22);
    p.buf.action = null;
    p.buf.spell = null;
    p.hb.held = false;
    p.rmb.held = false;
    p._setLock?.(false);
    p.vel.x = p.vel.z = 0;
    p.want.x = p.want.z = 0;
    p.kb.x = p.kb.z = 0;
    p.groundVel.x = p.groundVel.z = 0;
    this._emit('mounted', { x: +this.group.position.x.toFixed(2), z: +this.group.position.z.toFixed(2) });
    return true;
  }

  /** E while riding: step down at once (the dismount runs in update). */
  requestDismount() {
    if (this.mode !== 'ridden' || this.player?.state !== 'ride') return false;
    this._spot.copy(this._dismountSpot());
    this.mode = 'dismount';
    this.modeT = 0;
    this.speed = 0;
    this.dashT = 0;
    this.game.cameraRig?.setRideFeel?.(0);
    this._emit('dismounting', { x: +this._spot.x.toFixed(2), z: +this._spot.z.toFixed(2) });
    return true;
  }

  /** A hit, a death, a rest, a reset: put him down beside the horse now, never mid-air. */
  cancel(reason = 'cancel') {
    if (!this.enabled) return false;
    if (this.player.state !== 'ride' && this.mode === 'idle') return false;
    const p = this.player.position;
    const spot = this._dismountSpot();
    p.x = spot.x;
    p.z = spot.z;
    p.y = 0;
    this.speed = 0;
    this.dashT = 0;
    this.mode = 'idle';
    this.modeT = 0;
    this.holdT = 0;
    this.gait = 'idle';
    this.bank = 0;
    if (this.player.state === 'ride') this.player._toLoco(0.12);
    this.player.groundVel.x = this.player.groundVel.z = 0;
    this._emit('dismounted', { reason, x: +spot.x.toFixed(2), z: +spot.z.toFixed(2) });
    return true;
  }

  /** A safe place to stand beside the horse: its left, then a few rings / angles; clear of every
   *  static circle and inside the walking bound. */
  _dismountSpot() {
    const h = this.group.position;
    const bound = Number.isFinite(this.game.CONFIG?.world?.playerBound) ? this.game.CONFIG.world.playerBound : HORSE.bound;
    const circles = this.game.world?.colliders?.circles;
    const side = this.yaw + Math.PI / 2;
    const clear = (x, z) => {
      if (!Number.isFinite(x + z)) return false;
      if (Math.hypot(x, z) > bound - 0.5) return false;
      if (Array.isArray(circles)) {
        for (const c of circles) {
          if (!(c.r > 0)) continue;
          if (Math.hypot(x - c.x, z - c.z) < c.r + 0.55) return false;
        }
      }
      return true;
    };
    for (const d of [1.25, 1.7, 2.2]) {
      for (const da of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, Math.PI]) {
        const a = side + da;
        const x = h.x + Math.sin(a) * d, z = h.z + Math.cos(a) * d;
        if (clear(x, z)) return { x, z };
      }
    }
    const out = { x: h.x + Math.sin(this.yaw) * 1.3, z: h.z + Math.cos(this.yaw) * 1.3 };
    this.game.world?.resolve?.(out, 0.45, bound);
    if (!Number.isFinite(out.x + out.z)) { out.x = h.x; out.z = h.z; }
    return out;
  }

  // ------------------------------------------------------------------ Starlight Dash
  starlightDash() {
    if (!this.enabled || this.mode !== 'ridden' || this.player?.state !== 'ride') return false;
    if (this.dashCd > 0 || this.dashT > 0 || !this.player.alive) return false;
    this.dashCd = HORSE.dashCooldown;
    this.dashT = HORSE.dashTime;
    this.trailT = 0;
    this.speed = Math.max(this.speed, HORSE.dashSpeed * 0.8);
    const x = this.group.position.x, z = this.group.position.z;
    this._emit('dash', { x: +x.toFixed(2), z: +z.toFixed(2) });
    this._ring(x, z, 1.0, 26, 'steel', 0.95);
    this._light(x, 1.15, z, [0.85, 0.92, 1.05], 2.1, 6.4, 0.34);
    this._motes(x, 1.45, z, 14, [0.92, 0.96, 1.05]);
    this.game.shake?.(0.09);
    this.game.punch?.(0.45);
    return true;
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (!isDevFeatureOn('enableHorseMount')) {
      if (this.enabled) this.setActive(false);
      return;
    }
    if (!this.enabled) return;
    dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    this.time += dt;
    if (this.dashCd > 0) this.dashCd = Math.max(0, this.dashCd - dt);

    if (!this.player?.alive) {
      if (this.player?.state === 'ride' || this.mode !== 'idle') this.cancel('dead');
      if (this.mode === 'idle') {
        this._idle(dt);
        this._hairPhysics(dt);
      }
      return;
    }
    if (this.game.state !== 'explore' && this.mode !== 'idle') this.cancel('boss');
    if (this.player.state !== 'ride' && this.mode !== 'idle') {
      this.mode = 'idle';
      this.modeT = 0;
      this.speed = 0;
      this.dashT = 0;
      this.gait = 'idle';
    }

    switch (this.mode) {
      case 'mount': this._mountStep(dt); break;
      case 'ridden': this._ride(dt); break;
      case 'dismount': this._dismountStep(dt); break;
      default: this._idle(dt); break;
    }

    // Track angular & vertical velocity for spring-damper mane & tail inertia
    if (dt > 1e-5) {
      const dyaw = wrapAngle(this.yaw - this._prevYaw);
      this._yawRate = damp(this._yawRate, clamp(dyaw / dt, -4, 4), 10, dt);
      const bob = this.bodyGroup.position.y;
      this._bobVel = damp(this._bobVel, clamp((bob - this._prevBob) / dt, -3, 3), 12, dt);
      this._prevBob = bob;
    }
    this._prevYaw = this.yaw;

    this._hairPhysics(dt);
    this.group.rotation.y = this.yaw;
    this._updateMats(dt);
    this._prompt();
  }

  _idle(dt) {
    this.speed = damp(this.speed, 0, 6, dt);
    this.gait = 'idle';
    this.holdT = 0;
    this.bank = damp(this.bank, 0, 6, dt);
    const t = this.time;
    const breathe = Math.sin(t * 1.25) * 0.01;
    this.bodyGroup.position.y = breathe;
    this.bodyGroup.rotation.x = Math.sin(t * 0.72) * 0.006;
    this.bodyGroup.rotation.z = Math.sin(t * 0.55) * 0.005;
    this.neck.rotation.x = NECK_BASE + Math.sin(t * 0.95 + 0.2) * 0.024;
    this.neck.rotation.y = Math.sin(t * 0.36) * 0.06;
    this.head.rotation.x = HEAD_BASE + Math.sin(t * 1.15 + 0.7) * 0.026;
    this.head.rotation.y = Math.sin(t * 0.42) * 0.14;
    this.head.rotation.z = Math.sin(t * 0.31) * 0.025;
    for (let i = 0; i < this._legs.length; i++) {
      const L = this._legs[i];
      L.leg.rotation.x = damp(L.leg.rotation.x, 0, 4, dt);
      L.knee.rotation.x = damp(L.knee.rotation.x, 0, 4, dt);
    }
  }

  _mountStep(dt) {
    this.modeT += dt;
    const k = smoothstep(0, HORSE.mountTime, this.modeT);
    const pl = this.player, p = pl.position;
    const h = this.group.position;
    const tx = h.x + Math.sin(this.yaw) * -0.02;
    const tz = h.z + Math.cos(this.yaw) * -0.02;
    p.x = lerp(this._from.x, tx, k);
    p.z = lerp(this._from.z, tz, k);
    p.y = lerp(this._from.y, HORSE.saddleY, k) + Math.sin(k * Math.PI) * 0.26;
    pl.yaw = dampAngle(this._fromYaw, this.yaw, 9, dt);
    pl.groundVel.x = pl.groundVel.z = 0;
    this.gait = 'idle';
    this.bodyGroup.position.y = Math.sin(this.time * 1.4) * 0.007;
    this._legsNeutral(dt);
    if (k >= 1) {
      this.mode = 'ridden';
      this.modeT = 0;
      this._emit('ridden');
    }
  }

  _ride(dt) {
    const g = this.game, pl = this.player, p = pl.position, h = this.group.position;
    const inp = g.input;
    if (inp?.actPressed?.('interact')) {
      this.requestDismount();
      return;
    }
    // Steering + throttle: analog stick / touch joystick first (full 360°), keyboard as the fallback.
    const ax = inp?.moveAxis?.() ?? null;
    const axX = Number.isFinite(ax?.x) ? clamp(ax.x, -1, 1) : 0;
    const axY = Number.isFinite(ax?.y) ? clamp(ax.y, -1, 1) : 0;
    const usingStick = Math.abs(axX) > 0.08 || Math.abs(axY) > 0.08;
    const kFwd = !!inp?.act?.('up'), kBack = !!inp?.act?.('down');
    const kLeft = !!inp?.act?.('left'), kRight = !!inp?.act?.('right');
    const gallop = !!inp?.act?.('sprint');
    const brake = !!inp?.act?.('dodge');

    if (inp?.actPressed?.('dash')) this.starlightDash();

    // throttle: +1 full forward .. -1 full reverse
    const thr = usingStick ? axY : clamp((kFwd ? 1 : 0) - (kBack ? 1 : 0), -1, 1);
    // turn: +1 left (counter-clockwise nose) .. -1 right; the stick's right is the rider's right
    const turnIn = Math.abs(axX) > 0.08 ? -axX : clamp((kLeft ? 1 : 0) - (kRight ? 1 : 0), -1, 1);

    let target = 0;
    let lambda = HORSE.decel;
    if (this.dashT > 0) {
      this.dashT = Math.max(0, this.dashT - dt);
      target = HORSE.dashSpeed;
      lambda = HORSE.dashAccel;
    } else if (brake) {
      target = 0;
      lambda = HORSE.brake;
      this.holdT = 0;
    } else if (thr > 0.05) {
      this.holdT += dt * thr;
      // A phone's full stick eases trot → gallop on its own; a keyboard needs Shift
      const stickGallop = usingStick && Math.abs(axY) > 0.92 && this.holdT > HORSE.stickGallop;
      const top = gallop || stickGallop ? HORSE.gallopSpeed : this.holdT < HORSE.walkHold ? HORSE.walkSpeed : HORSE.trotSpeed;
      // partial stick: the walk / trot speed scales smoothly with the push
      target = top * (usingStick ? lerp(0.45, 1, thr) : 1);
      lambda = HORSE.accel;
    } else if (thr < -0.05) {
      target = HORSE.reverseSpeed * (usingStick ? clamp(thr, -1, -0.3) : -1);
      lambda = HORSE.accel;
      this.holdT = 0;
    } else {
      this.holdT = 0;
    }

    // turning scrubs a little speed at a gallop: wide, committed arcs instead of a pivot at full tilt
    const spNow = clamp(Math.abs(this.speed) / HORSE.gallopSpeed, 0, 1);
    if (thr > 0.05 && Math.abs(turnIn) > 0.2 && spNow > 0.45) {
      target *= lerp(1, 0.78, (spNow - 0.45) / 0.55 * Math.abs(turnIn));
    }

    this.speed = damp(this.speed, target, lambda, dt);
    if (Math.abs(target) < 1e-4 && Math.abs(this.speed) < 0.04) this.speed = 0;

    const sp = clamp(Math.abs(this.speed) / HORSE.gallopSpeed, 0, 1);
    const turnRate = lerp(HORSE.turn, HORSE.turnGallop, smoothstep(0.12, 1, sp)) * (this.dashT > 0 ? HORSE.dashTurn : 1);
    const turnDir = this.speed < -0.25 ? -1 : 1; // backing up steers like a real horse
    this.yaw = wrapAngle(this.yaw + turnIn * turnRate * turnDir * dt);
    const bankTarget = -turnIn * (0.06 + 0.16 * sp) * (Math.abs(this.speed) > 0.15 ? 1 : 0.3);
    this.bank = damp(this.bank, bankTarget, 5.5, dt);
    if (Number.isFinite(this._yawRate)) this._yawRate = turnIn * turnRate;

    const ox = h.x, oz = h.z;
    const step = this.speed * dt;
    const wantX = Math.sin(this.yaw) * step, wantZ = Math.cos(this.yaw) * step;
    h.x += wantX;
    h.z += wantZ;
    const px = h.x, pz = h.z;
    const bound = Number.isFinite(g.CONFIG?.world?.playerBound) ? g.CONFIG.world.playerBound : HORSE.bound;
    g.world?.resolve?.(h, HORSE.radius, bound);
    // circle slide: when the body is pushed off a tree, stone, arch or boulder, swing the heading
    // along the obstacle's tangent so the horse grazes past instead of sticking dead on it
    const cx = h.x - px, cz = h.z - pz, cl = Math.hypot(cx, cz);
    if (cl > 1e-4 && Math.abs(step) > 1e-5) {
      const nx = cx / cl, nz = cz / cl;
      const wx = wantX / Math.abs(step), wz = wantZ / Math.abs(step);
      const ux = wx - nx * (wx * nx + wz * nz), uz = wz - nz * (wx * nx + wz * nz);
      const ul = Math.hypot(ux, uz);
      if (ul > 0.12) {
        const ty = Math.atan2(ux, uz);
        this.yaw = wrapAngle(dampAngle(this.yaw, ty, 7, dt));
        this.bank = damp(this.bank, -Math.sign(cx * wz - cz * wx) * 0.12 * sp, 6, dt);
      }
      // head-on: bleed the speed; a glancing touch barely slows it
      this.speed *= lerp(0.72, 0.97, clamp(ul, 0, 1));
    }
    if (!Number.isFinite(h.x + h.z)) { h.x = ox; h.z = oz; this.speed = 0; }
    const moved = Math.hypot(h.x - ox, h.z - oz);
    const wanted = Math.abs(this.speed) * dt;
    if (wanted > 1e-4 && moved < wanted * 0.2) this.speed = damp(this.speed, 0, 5, dt);

    p.x = h.x;
    p.z = h.z;
    this._gait(dt);
    p.y = HORSE.saddleY + this.bodyGroup.position.y;
    pl.yaw = this.yaw;
    pl.groundVel.x = Math.sin(this.yaw) * this.speed;
    pl.groundVel.z = Math.cos(this.yaw) * this.speed;
    this.riderBob = this.bodyGroup.position.y;

    // camera feel: pull back, widen the FOV and loosen the follow at the gallop
    g.cameraRig?.setRideFeel?.(smoothstep(0.35, 0.85, sp) * clamp(Math.abs(this.speed) / 6, 0, 1));

    const gait = Math.abs(this.speed) < 0.18 ? 'idle' : Math.abs(this.speed) < HORSE.gaitWalk ? 'walk' : Math.abs(this.speed) < HORSE.gaitGallop ? 'trot' : 'gallop';
    if (gait !== this.gait) {
      this.gait = gait;
      if (gait !== 'idle') this._emit(gait, { speed: +this.speed.toFixed(2) });
    }
    if (gait === 'trot' || gait === 'gallop') {
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = gait === 'gallop' ? HORSE.stepGallop : HORSE.stepTrot;
        g.events?.emit?.('player:footstep', { x: +h.x.toFixed(2), z: +h.z.toFixed(2), sprint: gait === 'gallop' });
        const bx = h.x - Math.sin(this.yaw) * 0.72, bz = h.z - Math.cos(this.yaw) * 0.72;
        this._dust(bx, bz, gait === 'gallop' ? 1.35 : 0.85);
        if (gait === 'gallop') {
          // grass / hoof gusts: glyph tufts torn up behind the hooves, and a soft radial wind on the field
          this._gustT = (this._gustT ?? 0) - dt;
          if (this._gustT <= 0) {
            this._gustT = 0.09;
            const sx = bx + rr(-0.4, 0.4), sz = bz + rr(-0.4, 0.4);
            g.fx?.add?.spawn?.({
              x: sx, y: rr(0.05, 0.22), z: sz,
              vx: -Math.sin(this.yaw) * rr(1.2, 2.6) + rr(-0.8, 0.8), vy: rr(0.5, 1.6), vz: -Math.cos(this.yaw) * rr(1.2, 2.6) + rr(-0.8, 0.8),
              life: rr(0.35, 0.7), size: rr(0.09, 0.17), sizeEnd: 0.02,
              glyph: '~\'.,', color: [0.42, 0.55, 0.34], colorEnd: [0.3, 0.36, 0.24], alpha: 0.7, alphaEnd: 0,
              drag: 1.2, gravity: -1.8, spin: rr(-4, 4),
            });
            g.world?.gust?.(bx, bz, 1.1, 4.6);
          }
        }
      }
    }

    // Starlight Dash wake: clean silver-white mist & wind motes
    if (this.dashT > 0) {
      this.trailT -= dt;
      if (this.trailT <= 0) {
        this.trailT = 0.02;
        const bx = h.x - Math.sin(this.yaw) * 0.95;
        const bz = h.z - Math.cos(this.yaw) * 0.95;
        this._dust(bx + rr(-0.18, 0.18), bz + rr(-0.18, 0.18), 1.35);
        if (rnd() < 0.65) this._mote(bx, rr(0.75, 1.7), bz, [0.92, 0.96, 1.05]);
      }
    }
  }

  _dismountStep(dt) {
    this.modeT += dt;
    const k = smoothstep(0, HORSE.dismountTime, this.modeT);
    const p = this.player.position;
    const h = this.group.position;
    const sx = h.x + Math.sin(this.yaw) * -0.02;
    const sz = h.z + Math.cos(this.yaw) * -0.02;
    p.x = lerp(sx, this._spot.x, k);
    p.z = lerp(sz, this._spot.z, k);
    p.y = lerp(HORSE.saddleY, 0, k) + Math.sin(k * Math.PI) * 0.12;
    this.gait = 'idle';
    this._legsNeutral(dt);
    if (k >= 1) {
      p.x = this._spot.x;
      p.z = this._spot.z;
      p.y = 0;
      this.mode = 'idle';
      this.modeT = 0;
      this.player.groundVel.x = this.player.groundVel.z = 0;
      this.player._toLoco(0.16);
      this._emit('dismounted', { x: +p.x.toFixed(2), z: +p.z.toFixed(2) });
    }
  }

  /** Realistic equine biomechanics: 4-beat walk, 2-beat diagonal trot, and 3-beat rotary gallop
   *  with proper front-knee (backward tuck) vs hind-hock (forward fold) flexion and neck nod. */
  _gait(dt) {
    const s = Math.abs(this.speed);
    const dir = this.speed < -0.05 ? -1 : 1;
    const gait = this.gait;
    const sp = sp01(s);

    const amp = gait === 'gallop' ? 0.88 : gait === 'trot' ? 0.58 : gait === 'walk' ? 0.34 : 0;
    const freq = gait === 'gallop' ? 3.2 + s * 0.95 : gait === 'trot' ? 2.4 + s * 1.08 : 2.0 + s * 1.1;
    this.phase = (this.phase + dt * freq * dir + TAU) % TAU;

    // Order of _legs: [0: FL, 1: FR, 2: BL, 3: BR]
    const offs = gait === 'gallop'
      ? [0.0, 0.52, 2.65, 3.18]           // asymmetric rotary gallop leads
      : gait === 'trot'
        ? [0.0, Math.PI, Math.PI, 0.0]    // diagonal 2-beat trot (FL+BR, FR+BL)
        : [0.0, Math.PI, 1.57, 4.71];     // true 4-beat walk (BL -> FL -> BR -> FR)

    for (let i = 0; i < this._legs.length; i++) {
      const L = this._legs[i];
      const ph = this.phase + offs[i];
      const swing = Math.sin(ph);
      // Forward reach (-X rotation swings leg forward, +X swings backward)
      L.leg.rotation.x = damp(L.leg.rotation.x, -swing * amp, 18, dt);

      // Realistic joint flexion during the swing/recovery phase:
      // Front carpus (knee) bends BACKWARD (+X), hind hock folds FORWARD (-X)
      const lift = Math.max(0, Math.cos(ph - 0.35));
      const targetKnee = L.front
        ? lift * amp * 1.05
        : -lift * amp * 0.85;
      L.knee.rotation.x = damp(L.knee.rotation.x, targetKnee, 18, dt);
    }

    // Natural suspension bounce & rocking pitch
    const bobAmp = gait === 'gallop' ? 0.082 : gait === 'trot' ? 0.044 : gait === 'walk' ? 0.018 : 0;
    const bobWave = gait === 'gallop' ? Math.sin(this.phase + 0.4) : Math.sin(this.phase * 2);
    const bob = bobWave * bobAmp;
    this.bodyGroup.position.y = damp(this.bodyGroup.position.y, bob, 16, dt);

    const pitchAmp = gait === 'gallop' ? 0.072 : gait === 'trot' ? 0.02 : gait === 'walk' ? 0.01 : 0;
    const pitchTarget = (gait === 'gallop' ? -0.045 : -0.015) + Math.cos(this.phase) * pitchAmp;
    this.bodyGroup.rotation.x = damp(this.bodyGroup.rotation.x, pitchTarget, 12, dt);
    this.bodyGroup.rotation.z = this.bank;

    // Equine head-neck counter-balance: stretches slightly forward at gallop & nods organically
    const neckStretch = sp * 0.14;
    const neckNod = (gait === 'gallop' ? Math.sin(this.phase + 0.9) * 0.075 : Math.sin(this.phase * 2 + 0.4) * 0.025) * (gait === 'idle' ? 0 : 1);
    this.neck.rotation.x = damp(this.neck.rotation.x, NECK_BASE + neckStretch + neckNod, 12, dt);
    this.neck.rotation.y = damp(this.neck.rotation.y, clamp(this._yawRate * 0.14, -0.25, 0.25), 8, dt);

    const headStabilize = -neckStretch * 0.55 - neckNod * 0.72;
    this.head.rotation.x = damp(this.head.rotation.x, HEAD_BASE + headStabilize, 14, dt);
    this.head.rotation.y = damp(this.head.rotation.y, clamp(this._yawRate * 0.12, -0.22, 0.22), 8, dt);
    this.head.rotation.z = damp(this.head.rotation.z, -this.bank * 0.45, 10, dt);
  }

  /** Spring-damper physics for the 3-stage white tail, articulated mane locks, and forelock. */
  _hairPhysics(dt) {
    if (dt <= 0) return;
    const t = this.time;
    const sp = sp01(Math.abs(this.speed));
    const dashBoost = this.dashT > 0 ? 0.22 : 0;
    const wind = Math.sin(t * 2.1) * 0.06 + Math.sin(t * 4.7) * 0.03;
    const turnWhip = clamp(-this._yawRate * (0.14 + sp * 0.22), -0.55, 0.55);
    const bobKick = clamp(-this._bobVel * 0.14, -0.28, 0.28);

    // ---- 1. Articulated 3-stage white tail: droops naturally at idle, streams back smoothly at gallop
    // Idle occasional soft swish
    const idleSwish = (1 - sp) * (Math.sin(t * 1.15) * 0.09 + Math.pow(Math.max(0, Math.sin(t * 0.42)), 6) * Math.sin(t * 6.5) * 0.22);
    const rootPitchTarget = clamp(TAIL_BASE + sp * 0.86 + dashBoost + bobKick * 0.7 + wind * 0.35, 1.72, 3.02);
    const rootSwayTarget = idleSwish + turnWhip + wind * (0.4 + sp * 0.8) + Math.sin(this.phase + 0.8) * (0.04 + sp * 0.1);

    const rp = springStep(this._tailPhys.pitch, rootPitchTarget, 34, 6.2, dt);
    const rs = springStep(this._tailPhys.sway, rootSwayTarget, 26, 5.2, dt);
    this.tail.rotation.x = rp;
    this.tail.rotation.z = rs;

    // Mid-tail segment lags behind root with gravity droop when slow and horizontal extension when fast
    const midPitchTarget = lerp(-0.24, 0.14, sp) + dashBoost * 0.25 + bobKick * 0.9 + Math.sin(t * 3.8 + 0.9) * (0.04 + sp * 0.09);
    const midSwayTarget = turnWhip * 0.65 + (rs - rootSwayTarget) * 0.45 + Math.sin(t * 4.2 + 1.4) * (0.05 + sp * 0.12);
    const mp = springStep(this._tailPhys.midPitch, midPitchTarget, 28, 5.0, dt);
    const ms = springStep(this._tailPhys.midSway, midSwayTarget, 22, 4.4, dt);
    const tail2 = this.tail.children[1];
    if (tail2) {
      tail2.rotation.x = mp;
      tail2.rotation.z = ms;
    }

    // Lower tail tip trails with the longest lag & wind whip
    if (this._tailTip) {
      const tipPitchTarget = lerp(-0.18, 0.18, sp) + bobKick * 1.1 + Math.sin(t * 5.1 + 1.8) * (0.06 + sp * 0.14);
      const tipSwayTarget = turnWhip * 0.85 + Math.sin(t * 5.6 + 2.3) * (0.07 + sp * 0.18);
      this._tailTip.rotation.x = springStep(this._tailPhys.tipPitch, tipPitchTarget, 22, 4.0, dt);
      this._tailTip.rotation.z = springStep(this._tailPhys.tipSway, tipSwayTarget, 18, 3.6, dt);
    }

    // ---- 2. Articulated mane locks: wave from poll to withers with speed, wind, bounce & turns
    for (let i = 0; i < this._maneLocks.length; i++) {
      const m = this._maneLocks[i];
      const wave = Math.sin(t * (3.2 + sp * 5.8) - m.phase);
      const flutter = Math.sin(t * (6.5 + sp * 7.0) - m.phase * 1.6);
      // Faster speed sweeps the mane locks smoothly back along the neck crest
      const targetPitch = m.baseX - sp * 0.56 - dashBoost * 0.45 + bobKick * 0.85 + wave * (0.045 + sp * 0.14) + flutter * (0.015 + sp * 0.06);
      const targetRoll = m.baseZ + turnWhip * 0.72 + wave * (0.05 + sp * 0.12);

      m.pivot.rotation.x = springStep(m.pitch, targetPitch, 42, 6.8, dt);
      m.pivot.rotation.z = springStep(m.roll, targetRoll, 34, 5.8, dt);
    }

    // ---- 3. Forelock: sweeps back over the brow at speed and bobs lightly with stride
    if (this._forelock) {
      const f = this._forelock;
      const fw = Math.sin(t * (3.8 + sp * 5.5) + 0.5);
      const fPitchTarget = 0.22 - sp * 0.52 - dashBoost * 0.35 + bobKick * 0.7 + fw * (0.04 + sp * 0.12);
      const fSwayTarget = turnWhip * 0.55 + fw * (0.05 + sp * 0.1);
      f.pivot.rotation.x = springStep(f.pitch, fPitchTarget, 46, 7.2, dt);
      f.pivot.rotation.z = springStep(f.sway, fSwayTarget, 36, 6.0, dt);
    }
  }

  _legsNeutral(dt) {
    for (const L of this._legs) {
      L.leg.rotation.x = damp(L.leg.rotation.x, 0, 5, dt);
      L.knee.rotation.x = damp(L.knee.rotation.x, 0, 5, dt);
    }
  }

  _updateMats(dt) {
    if (!this._mats) return;
    const dash = this.dashT > 0;
    const coatU = this.coatMat.uniforms;
    coatU.uGlow.value = damp(coatU.uGlow.value, dash ? 0.35 : 0.0, 6, dt);
    coatU.uInkGlow.value = damp(coatU.uInkGlow.value, dash ? 0.18 : 0.0, 6, dt);

    const maneU = this.maneMat.uniforms;
    maneU.uGlow.value = damp(maneU.uGlow.value, dash ? 0.5 : 0.0, 6, dt);
    maneU.uInkGlow.value = damp(maneU.uInkGlow.value, dash ? 0.25 : 0.0, 6, dt);

    const goldU = this.goldMat.uniforms;
    goldU.uGlow.value = damp(goldU.uGlow.value, 0.0, 6, dt);
    goldU.uInkGlow.value = damp(goldU.uInkGlow.value, 0.0, 6, dt);

    this.eyeMat.uniforms.uInkGlow.value = 0.0;
  }

  /** The HUD's contextual line (the flow writes the bonfire prompt first; this wins beside the horse). */
  _prompt() {
    if (!this.enabled || !isDevFeatureOn('enableHorseMount')) return;
    const g = this.game;
    if (g.state !== 'explore' && g.state !== 'boss') return;
    if (g.player?.alive === false) return;
    if (this.mode === 'ridden' || this.mode === 'mount') {
      const cd = this.dashCd > 0 ? ` (${this.dashCd.toFixed(1)} s)` : '';
      g.hud?.prompt?.(`[@dash] Starlight Dash${cd}  ·  [@interact] Dismount`);
    } else if (this.mode === 'idle' && this.canMount()) {
      g.hud?.prompt?.('[@interact] Mount the starlit horse');
    }
  }

  // ------------------------------------------------------------------ effects
  _emit(state, extra) {
    this.game.events?.emit?.('player:horse', { state, ...extra });
  }

  _ring(x, z, r, n, kind, heat) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      this.game.fx?.fire?.spawn?.({
        x: x + Math.cos(a) * r, y: 0.07, z: z + Math.sin(a) * r,
        vx: Math.cos(a) * 0.18, vy: rr(0.05, 0.28), vz: Math.sin(a) * 0.18,
        life: rr(0.2, 0.36), size: 0.22, sizeEnd: 0.06, heat, heatEnd: 0.1, kind, drag: 2.2,
      });
    }
  }

  _dust(x, z, k = 1) {
    this.game.fx?.alpha?.spawn?.({
      x, y: rr(0.06, 0.18), z,
      vx: rr(-0.35, 0.35) + Math.sin(this.yaw) * 0.4, vy: rr(0.25, 0.72), vz: rr(-0.35, 0.35) + Math.cos(this.yaw) * 0.4,
      life: rr(0.28, 0.54), size: rr(0.08, 0.15) * k, sizeEnd: 0.02,
      glyph: '.,', color: [0.32, 0.34, 0.36], colorEnd: [0.14, 0.15, 0.16], alpha: 0.55, alphaEnd: 0,
      drag: 1.6, gravity: -0.4, spin: rr(-2, 2),
    });
  }

  _mote(x, y, z, color) {
    this.game.fx?.add?.spawn?.({
      x, y, z, vx: rr(-0.32, 0.32), vy: rr(0.1, 0.55), vz: rr(-0.32, 0.32),
      life: rr(0.35, 0.8), size: rr(0.05, 0.11), sizeEnd: 0.01,
      glyph: '.·*', color, colorEnd: [0.45, 0.5, 0.58], alpha: 0.75, alphaEnd: 0,
      drag: 1.4, gravity: -0.35, spin: rr(-2.5, 2.5),
    });
  }

  _motes(x, y, z, n, color) {
    for (let i = 0; i < n; i++) this._mote(x + rr(-0.65, 0.65), y + rr(-0.4, 0.65), z + rr(-0.65, 0.65), color);
  }

  _light(x, y, z, color, intensity, radius, life) {
    return this.game.lights?.add?.({ x, y, z, color, intensity, radius, life, fade: 0.28, flicker: 0.05 }) ?? null;
  }
}

const sp01 = (v) => clamp(v / HORSE.gallopSpeed, 0, 1);
