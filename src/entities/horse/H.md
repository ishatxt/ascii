import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, dampAngle, lerp, smoothstep, TAU, wrapAngle } from '../../core/math.js';
import { createSurfaceGlyphMaterial, FLAG } from '../../render/materials.js';
import { markCaster } from '../../render/pipeline.js';
import { ellipsoidGeometry, limbGeometry, hornGeometry } from '../../render/glyphGeometry.js';

// The Celestial War-Steed (ultra-dense ASCII upgrade of MagicalHorse). Drop-in compatible with
// world/field.js (`horseSpawn`), player.js / anim.js (`horseRide`), and all movement, collision,
// mounting, dismounting, and Starlight Dash mechanics.
//
// Visual overhaul:
//   - Deep obsidian-ebony coat with sculpted muscular anatomy (pectorals, shoulders, ribcage, haunches)
//   - Burnished celestial-gold barding (chanfron head-plate, crinet neck-bands, peytral chest-plate
//     with sunburst medallion, crupper rump armor, gilded knee-guards, and shod hooves)
//   - Royal crimson-velvet caparison, imperial saddle with high pommel/cantle, reins & stirrups
//   - Blazing molten-gold / solar-ember layered mane, wind-swept forelock, feathered fetlocks,
//     3-stage articulated streaming tail, and piercing solar-amber eyes & brow star

export const HORSE = Object.freeze({
  mountRange: 3.4, // m: he must stand this close to the horse to mount it
  mountTime: 0.5, // s: rising onto the saddle
  dismountTime: 0.38, // s: stepping down beside it
  saddleY: 1.70, // m: the rider's root on the saddle (anim.js `horseRide` seats the hips here)
  radius: 0.82, // m: the horse's body for the ground's collision circles
  walkSpeed: 2.5, // m/s: a short W press
  trotSpeed: 5.7, // m/s: W held
  gallopSpeed: 11.2, // m/s: Shift
  reverseSpeed: 2.1, // m/s: S
  walkHold: 0.55, // s of forward input before the walk eases into a trot
  accel: 3.6, // 1/s: the speed's damping onto the wanted one
  decel: 2.6, // 1/s: ... with no input (it coasts down)
  brake: 9.5, // 1/s: Space
  turn: 2.5, // rad/s: standing / walking
  turnGallop: 1.45, // rad/s: at full gallop
  dashSpeed: 20, // m/s: Starlight Dash
  dashTime: 0.4, // s
  dashCooldown: 4.5, // s
  dashAccel: 14, // 1/s: the dash's speed ease
  dashTurn: 0.55, // the turn rate's share while dashing
  bound: 58, // m: the walking circle (the level's playerBound wins)
  gaitWalk: 3.2, // m/s: below this, the walk
  gaitGallop: 7.6, // m/s: at or above this, the gallop
  stepTrot: 0.24, // s between hoofbeats at a trot
  stepGallop: 0.16, // ... and at a gallop
});

// cosmetic noise from this module's own stream (the seeded sims replay Math.random)
let seed = 0x2f6e1b91;
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const rr = (a, b) => a + (b - a) * rnd();

// High-contrast Obsidian, Burnished Gold, Royal Crimson & Solar-Ember palette tuned for dense ASCII
// glyph separation across every muscle plane, armor edge, and flowing hair strand.
const LIT = { key: [-0.5, 0.92, 1.0], envSat: 0.36 };
const COAT = { ...LIT, light: [1.05, 0.78, 0.42, 0.02], strokes: 'axis', strokeEdge: 0.48, ink: [0.055, 0.052, 0.072] };
const MANE = { ...LIT, light: [1.1, 0.95, 1.35, 0.06], strokes: 'axis', strokeEdge: 0.34, ink: [0.96, 0.68, 0.24], glow: [0, 0.68] };
const TACK = { ...LIT, light: [1.0, 0.84, 0.95, 0.02], strokes: 'axis', strokeEdge: 0.4, ink: [0.42, 0.075, 0.11] };
const GOLD = { ...LIT, light: [1.15, 0.96, 1.25, 0.04], strokes: 'axis', strokeEdge: 0.52, ink: [0.88, 0.7, 0.26] };
const STEEL = { ...LIT, light: [1.05, 0.88, 1.1, 0.03], strokes: 'axis', strokeEdge: 0.46, ink: [0.34, 0.36, 0.42] };
const EYE = { ...LIT, light: [0.4, 0.2, 0.2, 0.12], strokes: 'none', ink: [2.2, 1.45, 0.45], glow: [0, 1] };

const HIP_Y = 1.16; // the leg pivot (inside the body)
const UPPER_LEG = 0.54;
const LOWER_LEG = 0.55;
const HOOF = 0.085;
const NECK_BASE = -0.84; // the neck's local +Z points up / forward
const HEAD_BASE = 0.62; // ... and the head levels out again
const TAIL_BASE = 2.18; // the tail's local +Z points back / down

// High-resolution geometry helpers for crisp ASCII silhouette and smooth normal gradients
const ell = (rx, ry, rz, w = 22, h = 16) => ellipsoidGeometry(rx, ry, rz, { widthSegs: w, heightSegs: h });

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
    this._legs = [];
    this.neck = null;
    this.head = null;
    this.tail = null;
    this._tailTip = null;

    this._build();
    if (!this.enabled) {
      this.group.visible = false;
      return;
    }
    this.game.scene?.add(this.group);
    markCaster(this.group);
    this._placeAtHome();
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
    // hemmed in (or no colliders in a test): the preferred point, pushed clear / inside the bound
    const out = { x: base.x, z: base.z };
    g.world?.resolve?.(out, HORSE.radius, bound);
    if (!Number.isFinite(out.x + out.z)) { out.x = 0; out.z = 0; }
    return out;
  }

  _build() {
    const U = this.game.U;
    if (!U) return;
    const coat = createSurfaceGlyphMaterial(U, { ...COAT, wyrm: COAT, flag: FLAG.ART, glowMask: 1, seed: 1.7 });
    const mane = createSurfaceGlyphMaterial(U, {
      ...MANE, wyrm: MANE, flag: FLAG.ART, glowMask: 0.45, inkGlow: 0.4,
      emissive: [1.35, 0.78, 0.2], seed: 4.3,
    });
    const tack = createSurfaceGlyphMaterial(U, { ...TACK, wyrm: TACK, flag: FLAG.ART, glowMask: 1, seed: 7.1 });
    const gold = createSurfaceGlyphMaterial(U, {
      ...GOLD, wyrm: GOLD, flag: FLAG.ART, glowMask: 0.6, inkGlow: 0.14,
      emissive: [0.65, 0.48, 0.12], seed: 11.3,
    });
    const steel = createSurfaceGlyphMaterial(U, { ...STEEL, wyrm: STEEL, flag: FLAG.ART, glowMask: 1, seed: 14.7 });
    const eye = createSurfaceGlyphMaterial(U, {
      ...EYE, wyrm: EYE, flag: FLAG.ART, glowMask: 1, inkGlow: 2.2,
      emissive: [1.9, 1.15, 0.25], seed: 9.9,
    });
    this.coatMat = coat;
    this.maneMat = mane;
    this.tackMat = tack;
    this.goldMat = gold;
    this.steelMat = steel;
    this.eyeMat = eye;
    this._mats = [coat, mane, tack, gold, steel, eye];

    const pref = this._spawnPreference();
    if (!pref) {
      this.enabled = false;
      return;
    }
    const home = this._safeSpawn(pref);
    this.enabled = true;
    this._home.set(home.x, 0, home.z);
    this.yaw = 0; // facing south, toward the bonfire and the hero's approach
    this.group.add(this.bodyGroup);

    // ---- body: high-density sculpted equine anatomy (barrel, deep pectorals, shoulders, withers, haunches)
    const body = mergeGeometries([
      ell(0.45, 0.51, 1.08, 28, 20).translate(0, 1.34, 0.02),            // core barrel ribcage
      ell(0.39, 0.44, 0.5, 24, 16).translate(0, 1.34, 0.78),             // deep warhorse chest
      ell(0.24, 0.34, 0.34, 20, 14).translate(0.18, 1.24, 0.94),         // right pectoral muscle
      ell(0.24, 0.34, 0.34, 20, 14).translate(-0.18, 1.24, 0.94),        // left pectoral muscle
      ell(0.22, 0.36, 0.38, 20, 14).translate(0.28, 1.44, 0.62),         // right sculpted shoulder blade
      ell(0.22, 0.36, 0.38, 20, 14).translate(-0.28, 1.44, 0.62),        // left sculpted shoulder blade
      ell(0.3, 0.24, 0.44, 22, 14).translate(0, 1.75, 0.54),             // high muscular withers
      ell(0.42, 0.47, 0.52, 24, 16).translate(0, 1.37, -0.76),           // powerful croup / rump
      ell(0.25, 0.38, 0.42, 20, 14).translate(0.24, 1.36, -0.78),        // right haunch muscle
      ell(0.25, 0.38, 0.42, 20, 14).translate(-0.24, 1.36, -0.78),       // left haunch muscle
      ell(0.34, 0.26, 0.72, 20, 14).translate(0, 1.02, 0.08),            // tucked lower belly & girth
    ]);
    this.bodyGroup.add(new THREE.Mesh(body, coat));

    // ---- royal crimson caparison (draped war-blanket), imperial saddle & saddlebags
    const caparison = mergeGeometries([
      ell(0.475, 0.46, 0.58, 28, 18).translate(0, 1.46, -0.02),          // main draped saddlecloth
      ell(0.46, 0.36, 0.46, 24, 16).translate(0, 1.5, -0.64),            // rear crupper drape
      ell(0.44, 0.34, 0.34, 24, 16).translate(0, 1.4, 0.86),             // front chest drape
      ell(0.32, 0.09, 0.42, 24, 14).translate(0, 1.85, -0.02),           // deep contoured saddle seat
      ell(0.25, 0.14, 0.12, 20, 12).translate(0, 1.94, -0.31),           // high armored cantle
      ell(0.22, 0.13, 0.11, 20, 12).translate(0, 1.93, 0.29),            // raised war-pommel
      // twin leather/crimson saddlebags tucked behind the cantle
      ell(0.11, 0.16, 0.22, 16, 12).translate(0.42, 1.56, -0.44),
      ell(0.11, 0.16, 0.22, 16, 12).translate(-0.42, 1.56, -0.44),
    ]);
    this.bodyGroup.add(new THREE.Mesh(caparison, tack));

    // ---- burnished celestial-gold barding: peytral chest-plate, crupper plates, saddle trim & stirrups
    const bodyGold = mergeGeometries([
      // sculpted peytral chest breastplate + central sunburst boss
      ell(0.43, 0.36, 0.22, 26, 16).translate(0, 1.38, 1.02),
      ell(0.13, 0.14, 0.08, 18, 12).translate(0, 1.42, 1.2),
      // twin shoulder pauldrons
      ell(0.16, 0.26, 0.3, 18, 12).translate(0.38, 1.48, 0.66),
      ell(0.16, 0.26, 0.3, 18, 12).translate(-0.38, 1.48, 0.66),
      // gilded saddle pommel & cantle arches
      ell(0.23, 0.06, 0.09, 18, 10).translate(0, 2.02, 0.3),
      ell(0.26, 0.06, 0.1, 18, 10).translate(0, 2.04, -0.32),
      // flank armor ribs & caparison gold trim bands
      limbGeometry({ length: 1.54, r0: 0.036, r1: 0.036, radial: 12, rings: 8 }).translate(0.46, 1.18, -0.78),
      limbGeometry({ length: 1.54, r0: 0.036, r1: 0.036, radial: 12, rings: 8 }).translate(-0.46, 1.18, -0.78),
      // rear crupper flank plates
      ell(0.14, 0.24, 0.34, 18, 12).translate(0.39, 1.48, -0.74),
      ell(0.14, 0.24, 0.34, 18, 12).translate(-0.39, 1.48, -0.74),
      // saddle cinch straps & hanging gilded stirrups
      limbGeometry({ length: 0.56, r0: 0.022, r1: 0.022, radial: 10, rings: 4 }).rotateX(Math.PI / 2).translate(0.45, 1.72, 0.02),
      limbGeometry({ length: 0.56, r0: 0.022, r1: 0.022, radial: 10, rings: 4 }).rotateX(Math.PI / 2).translate(-0.45, 1.72, 0.02),
      ell(0.035, 0.075, 0.075, 14, 10).translate(0.46, 1.12, 0.02),
      ell(0.035, 0.075, 0.075, 14, 10).translate(-0.46, 1.12, 0.02),
    ]);
    this.bodyGroup.add(new THREE.Mesh(bodyGold, gold));

    // glowing solar breastplate rune gem on the peytral
    const chestGem = new THREE.Mesh(ell(0.06, 0.075, 0.045, 16, 12), eye);
    chestGem.position.set(0, 1.42, 1.26);
    this.bodyGroup.add(chestGem);

    // ---- neck: arched muscular crest + armored crinet rings + cascading multi-layer solar mane
    this.neck = new THREE.Group();
    this.neck.position.set(0, 1.62, 0.68);
    this.neck.rotation.x = NECK_BASE;
    this.bodyGroup.add(this.neck);

    const neckGeo = mergeGeometries([
      limbGeometry({ length: 0.84, r0: 0.32, r1: 0.19, radial: 20, rings: 12, bulge: 0.06 }),
      ell(0.18, 0.22, 0.42, 18, 12).translate(0, 0.12, 0.38), // upper neck crest muscle
      ell(0.16, 0.16, 0.36, 16, 12).translate(0, -0.14, 0.32), // throatlatch taper
    ]);
    this.neck.add(new THREE.Mesh(neckGeo, coat));

    // gilded crinet neck armor bands & royal collar gorget
    const neckGold = mergeGeometries([
      ell(0.34, 0.34, 0.09, 22, 12).translate(0, 0.0, 0.08),
      ell(0.28, 0.3, 0.065, 22, 12).translate(0, 0.02, 0.32),
      ell(0.24, 0.26, 0.06, 20, 12).translate(0, 0.03, 0.56),
    ]);
    this.neck.add(new THREE.Mesh(neckGold, gold));

    // dense 11-crest flowing molten-gold mane + wind-swept lateral locks
    const maneParts = [
      ell(0.065, 0.18, 0.28, 18, 12).translate(0, 0.29, 0.14),
      ell(0.058, 0.22, 0.30, 18, 12).translate(0, 0.33, 0.34),
      ell(0.052, 0.24, 0.30, 18, 12).translate(0, 0.34, 0.54),
      ell(0.044, 0.22, 0.26, 18, 12).translate(0, 0.33, 0.72),
      ell(0.036, 0.16, 0.20, 16, 10).translate(0, 0.25, 0.86),
      // swept outer mane cascades framing both sides of the neck
      ell(0.055, 0.14, 0.26, 14, 10).translate(0.11, 0.22, 0.24),
      ell(0.055, 0.14, 0.26, 14, 10).translate(-0.11, 0.22, 0.24),
      ell(0.05, 0.15, 0.26, 14, 10).translate(0.1, 0.24, 0.48),
      ell(0.05, 0.15, 0.26, 14, 10).translate(-0.1, 0.24, 0.48),
      ell(0.042, 0.14, 0.22, 14, 10).translate(0.08, 0.22, 0.7),
      ell(0.042, 0.14, 0.22, 14, 10).translate(-0.08, 0.22, 0.7),
    ];
    this.neck.add(new THREE.Mesh(mergeGeometries(maneParts), mane));

    // ---- head: sculpted cranium, cheekbones, tapered muzzle, alert ears, gold chanfron & celestial horn
    this.head = new THREE.Group();
    this.head.position.set(0, 0, 0.8);
    this.head.rotation.x = HEAD_BASE;
    this.neck.add(this.head);

    const headGeo = mergeGeometries([
      ell(0.23, 0.26, 0.38, 24, 18).translate(0, 0.02, 0.05),                                // cranium
      ell(0.2, 0.18, 0.22, 18, 12).translate(0.09, -0.02, 0.06),                             // right jowl/cheek
      ell(0.2, 0.18, 0.22, 18, 12).translate(-0.09, -0.02, 0.06),                            // left jowl/cheek
      limbGeometry({ length: 0.38, r0: 0.175, r1: 0.11, radial: 18, rings: 10, bulge: 0.01 }).translate(0, -0.03, 0.24),
      ell(0.15, 0.115, 0.29, 18, 12).translate(0, -0.115, 0.26),                             // sculpted lower jaw
      ell(0.125, 0.105, 0.12, 16, 12).translate(0, -0.04, 0.59),                             // soft muzzle tip
      ell(0.055, 0.055, 0.065, 12, 10).translate(0.07, -0.015, 0.55),                        // right flared nostril
      ell(0.055, 0.055, 0.065, 12, 10).translate(-0.07, -0.015, 0.55),                       // left flared nostril
      // alert swept ears
      hornGeometry(0.25, 0.06).rotateX(-Math.PI / 2 + 0.24).translate(0.115, 0.24, -0.01),
      hornGeometry(0.25, 0.06).rotateX(-Math.PI / 2 + 0.24).translate(-0.115, 0.24, -0.01),
    ]);
    this.head.add(new THREE.Mesh(headGeo, coat));

    // gilded chanfron (armored warhorse faceplate), brow crest, cheek-guards, bridle & celestial horn
    const headGold = mergeGeometries([
      ell(0.15, 0.065, 0.32, 20, 12).translate(0, 0.145, 0.28),                              // sculpted nose/brow plate
      ell(0.19, 0.12, 0.16, 18, 12).translate(0, 0.16, 0.08),                                // armored poll crown
      ell(0.055, 0.085, 0.18, 14, 10).translate(0.18, 0.04, 0.16),                           // right cheek-guard
      ell(0.055, 0.085, 0.18, 14, 10).translate(-0.18, 0.04, 0.16),                          // left cheek-guard
      ell(0.135, 0.125, 0.045, 18, 10).translate(0, -0.035, 0.49),                           // gilded noseband
      ell(0.042, 0.042, 0.042, 14, 10).translate(0.135, -0.07, 0.45),                        // right bit ring
      ell(0.042, 0.042, 0.042, 14, 10).translate(-0.135, -0.07, 0.45),                       // left bit ring
      // sleek celestial brow horn rising forward from the chanfron
      hornGeometry(0.42, 0.046).rotateX(-0.52).translate(0, 0.23, 0.28),
    ]);
    this.head.add(new THREE.Mesh(headGold, gold));

    // piercing solar-amber emissive eyes + glowing brow star medallion
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(ell(0.044, 0.052, 0.036, 16, 12), eye);
      e.position.set(sx * 0.19, 0.068, 0.255);
      this.head.add(e);
    }
    const star = new THREE.Mesh(ell(0.052, 0.072, 0.035, 16, 12), eye);
    star.position.set(0, 0.195, 0.27);
    this.head.add(star);

    // ---- tail: 3-stage articulated solar-flame plume (`children[1]` preserved for _gait)
    this.tail = new THREE.Group();
    this.tail.position.set(0, 1.54, -1.03);
    this.tail.rotation.x = TAIL_BASE;
    this.bodyGroup.add(this.tail);

    const tail1Geo = mergeGeometries([
      limbGeometry({ length: 0.52, r0: 0.105, r1: 0.072, radial: 16, rings: 10, bulge: 0.015 }),
      ell(0.085, 0.095, 0.26, 14, 10).translate(0, 0.02, 0.14),
    ]);
    this.tail.add(new THREE.Mesh(tail1Geo, mane)); // children[0]

    const tail2 = new THREE.Group();
    tail2.position.z = 0.5;
    tail2.rotation.x = 0.26;
    this.tail.add(tail2); // children[1] (used by _gait)
    const tail2Geo = mergeGeometries([
      limbGeometry({ length: 0.46, r0: 0.074, r1: 0.044, radial: 14, rings: 10, bulge: 0.01 }),
      ell(0.045, 0.05, 0.24, 12, 8).translate(0.05, 0, 0.22),
      ell(0.045, 0.05, 0.24, 12, 8).translate(-0.05, 0, 0.22),
    ]);
    tail2.add(new THREE.Mesh(tail2Geo, mane));

    const tail3 = new THREE.Group();
    tail3.position.z = 0.44;
    tail3.rotation.x = 0.2;
    tail2.add(tail3);
    tail3.add(new THREE.Mesh(limbGeometry({ length: 0.36, r0: 0.044, r1: 0.012, radial: 12, rings: 8 }), mane));
    this._tailTip = tail3;

    // ---- four high-detail armored legs: sculpted thighs, gilded knee guards, feathered fetlocks & shod hooves
    for (const [x, z, front] of [[-0.34, 0.78, true], [0.34, 0.78, true], [-0.34, -0.82, false], [0.34, -0.82, false]]) {
      const leg = new THREE.Group();
      leg.position.set(x, HIP_Y, z);
      this.group.add(leg);

      const upperGeo = mergeGeometries([
        limbGeometry({ length: UPPER_LEG, r0: front ? 0.15 : 0.165, r1: 0.105, radial: 16, rings: 10, bulge: 0.022 }).rotateX(Math.PI / 2),
        ell(0.11, 0.105, 0.11, 16, 12).translate(0, -UPPER_LEG, 0.01), // sculpted knee / hock joint
      ]);
      leg.add(new THREE.Mesh(upperGeo, coat));

      // burnished gold knee / hock guard
      const kneeArmor = new THREE.Mesh(ell(0.115, 0.11, 0.095, 16, 12), gold);
      kneeArmor.position.set(0, -UPPER_LEG, front ? 0.04 : -0.02);
      leg.add(kneeArmor);

      const knee = new THREE.Group();
      knee.position.y = -UPPER_LEG;
      leg.add(knee);

      const lowerGeo = mergeGeometries([
        limbGeometry({ length: LOWER_LEG, r0: 0.095, r1: 0.074, radial: 16, rings: 10, bulge: -0.008 }).rotateX(Math.PI / 2),
        ell(0.088, 0.075, 0.092, 14, 10).translate(0, -LOWER_LEG + 0.07, -0.01), // fetlock joint
      ]);
      knee.add(new THREE.Mesh(lowerGeo, coat));

      // armored cannon greave band
      const greave = new THREE.Mesh(limbGeometry({ length: 0.24, r0: 0.1, r1: 0.088, radial: 16, rings: 6 }).rotateX(Math.PI / 2), gold);
      greave.position.set(0, -0.1, 0.012);
      knee.add(greave);

      // luminous solar-gold feathered fetlock plumes swept behind each ankle
      const feather = new THREE.Mesh(
        mergeGeometries([
          ell(0.068, 0.11, 0.085, 14, 10).translate(0, -LOWER_LEG + 0.05, -0.07),
          ell(0.052, 0.09, 0.075, 12, 8).translate(0, -LOWER_LEG - 0.01, -0.105),
        ]),
        mane,
      );
      knee.add(feather);

      // heavy forged steel & gold-rimmed warhorse hoof
      const hoof = new THREE.Mesh(limbGeometry({ length: HOOF, r0: 0.095, r1: 0.135, radial: 16, rings: 5 }).rotateX(Math.PI / 2), steel);
      hoof.position.y = -LOWER_LEG;
      knee.add(hoof);

      const shoeRim = new THREE.Mesh(ell(0.138, 0.024, 0.138, 16, 8), gold);
      shoeRim.position.y = -LOWER_LEG - HOOF + 0.015;
      knee.add(shoeRim);

      this._legs.push({ leg, knee, front, off: 0 });
    }
  }

  _placeAtHome() {
    this.group.position.copy(this._home);
    this.group.rotation.set(0, this.yaw, 0);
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
    if (this.neck) this.neck.rotation.x = NECK_BASE;
    if (this.head) this.head.rotation.set(HEAD_BASE, 0, 0);
    if (this.tail) this.tail.rotation.set(TAIL_BASE, 0, 0);
    if (this._tailTip) this._tailTip.rotation.x = 0.2;
    for (const L of this._legs) {
      L.leg.rotation.x = 0;
      L.knee.rotation.x = 0;
    }
    this._updateMats(0);
  }

  /** A reset (respawn / retry / level reset): off the horse, put it back at its meadow point. The hero
   *  is placed by the caller (respawn / flow), never moved here. */
  reset() {
    if (!this.enabled) return;
    if (this.player.state === 'ride') this.player._toLoco(0.12);
    this.mode = 'idle';
    this.modeT = 0;
    this.speed = 0;
    this.dashT = 0;
    this.dashCd = 0;
    this.holdT = 0;
    this.gait = 'idle';
    this.bank = 0;
    this.yaw = 0; // facing south, toward the fire and the hero's approach
    this._placeAtHome();
    this.group.visible = true;
  }

  // ------------------------------------------------------------------ mounting
  get riding() {
    return this.enabled && this.player?.state === 'ride';
  }

  canMount() {
    if (!this.enabled || this.riding || !this.player?.alive) return false;
    const st = this.player.state;
    if (st !== 'idle' && st !== 'run' && st !== 'sprint') return false;
    const g = this.game;
    // the meadow's mount is for exploring: a boss encounter (the Lab's spawn in the field) is fought
    // on foot, exactly like the broom's own "an encounter starts once he is on the ground" rule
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
    this._ring(x, z, 1.05, 32, 'steel', 1.25);
    this._light(x, 1.15, z, [1.55, 1.05, 0.35], 2.8, 7.2, 0.38);
    this._motes(x, 1.5, z, 16, [2.1, 1.45, 0.45]);
    this.game.shake?.(0.11);
    this.game.punch?.(0.5);
    return true;
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (!this.enabled) return;
    dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    this.time += dt;
    if (this.dashCd > 0) this.dashCd = Math.max(0, this.dashCd - dt);

    // a dead / teleported / reset hero never stays in the saddle
    if (!this.player?.alive) {
      if (this.player?.state === 'ride' || this.mode !== 'idle') this.cancel('dead');
      if (this.mode === 'idle') this._idle(dt);
      return;
    }
    // an encounter (the Lab's boss in the field) starts on foot: step down, never ride through it
    if (this.game.state !== 'explore' && this.mode !== 'idle') this.cancel('boss');
    if (this.player.state !== 'ride' && this.mode !== 'idle') {
      // the state was changed from outside (a hit, a rest, a Lab move): step down in place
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
    const breathe = Math.sin(t * 1.35) * 0.012;
    this.bodyGroup.position.y = breathe;
    this.bodyGroup.rotation.x = Math.sin(t * 0.8) * 0.008;
    this.bodyGroup.rotation.z = Math.sin(t * 0.63) * 0.006;
    this.neck.rotation.x = NECK_BASE + Math.sin(t * 1.1 + 0.2) * 0.026;
    this.head.rotation.x = HEAD_BASE + Math.sin(t * 1.35 + 0.7) * 0.03;
    this.head.rotation.y = Math.sin(t * 0.42) * 0.13;
    this.tail.rotation.x = TAIL_BASE + Math.sin(t * 0.85) * 0.06;
    this.tail.rotation.z = Math.sin(t * 1.1) * 0.13;
    if (this._tailTip) this._tailTip.rotation.x = 0.2 + Math.sin(t * 1.4) * 0.08;
    for (let i = 0; i < this._legs.length; i++) {
      const L = this._legs[i];
      L.leg.rotation.x = damp(L.leg.rotation.x, 0, 4, dt);
      L.knee.rotation.x = damp(L.knee.rotation.x, 0, 4, dt);
    }
    // warm solar-gold embers drifting off the mane, fetlocks, and tail
    this.moteT -= dt;
    if (this.moteT <= 0) {
      this.moteT = rr(0.24, 0.44);
      const a = rr(0, TAU);
      const x = this.group.position.x + Math.sin(this.yaw) * rr(-0.4, 0.6) + Math.cos(a) * 0.28;
      const z = this.group.position.z + Math.cos(this.yaw) * rr(-0.4, 0.6) + Math.sin(a) * 0.28;
      this._mote(x, rr(1.45, 2.2), z, [1.85, 1.2, 0.35]);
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
    p.y = lerp(this._from.y, HORSE.saddleY, k) + Math.sin(k * Math.PI) * 0.28;
    pl.yaw = dampAngle(this._fromYaw, this.yaw, 9, dt);
    pl.groundVel.x = pl.groundVel.z = 0;
    this.gait = 'idle';
    this.bodyGroup.position.y = Math.sin(this.time * 1.5) * 0.008;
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
    // E steps down (the flow's rest at the bonfire is not offered to a rider: game/flow.js)
    if (inp?.actPressed?.('interact')) {
      this.requestDismount();
      return;
    }
    const fwd = !!inp?.act?.('up');
    const back = !!inp?.act?.('down');
    const left = !!inp?.act?.('left');
    const right = !!inp?.act?.('right');
    const gallop = !!inp?.act?.('sprint');
    const brake = !!inp?.act?.('dodge'); // Space (the dodge action) is the horse's brake

    if (inp?.actPressed?.('dash')) this.starlightDash();

    // ---- speed: a short W press is a walk; holding it becomes a trot; Shift is the gallop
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
    } else if (fwd) {
      this.holdT += dt;
      target = gallop ? HORSE.gallopSpeed : this.holdT < HORSE.walkHold ? HORSE.walkSpeed : HORSE.trotSpeed;
      lambda = HORSE.accel;
    } else if (back) {
      target = -HORSE.reverseSpeed;
      lambda = HORSE.accel;
      this.holdT = 0;
    } else {
      this.holdT = 0;
    }
    this.speed = damp(this.speed, target, lambda, dt);
    if (target === 0 && Math.abs(this.speed) < 0.04) this.speed = 0;

    // ---- turn: A / D (the walk turns tightest, the gallop widest; the dash barely steers).
    const turnIn = (left ? 1 : 0) - (right ? 1 : 0);
    const sp = clamp(Math.abs(this.speed) / HORSE.gallopSpeed, 0, 1);
    const turnRate = lerp(HORSE.turn, HORSE.turnGallop, sp) * (this.dashT > 0 ? HORSE.dashTurn : 1);
    this.yaw = wrapAngle(this.yaw + turnIn * turnRate * dt);
    this.bank = damp(this.bank, -turnIn * 0.11 * sp, 5, dt);

    // ---- move the collision-checked body along its heading
    const ox = h.x, oz = h.z;
    h.x += Math.sin(this.yaw) * this.speed * dt;
    h.z += Math.cos(this.yaw) * this.speed * dt;
    const bound = Number.isFinite(g.CONFIG?.world?.playerBound) ? g.CONFIG.world.playerBound : HORSE.bound;
    g.world?.resolve?.(h, HORSE.radius, bound);
    if (!Number.isFinite(h.x + h.z)) { h.x = ox; h.z = oz; this.speed = 0; }
    const moved = Math.hypot(h.x - ox, h.z - oz);
    const wanted = Math.abs(this.speed) * dt;
    if (wanted > 1e-4 && moved < wanted * 0.45) this.speed = damp(this.speed, 0, 4, dt);

    // ---- the rider sits on the saddle; the horse writes his position and facing
    p.x = h.x;
    p.z = h.z;
    this._gait(dt);
    p.y = HORSE.saddleY + this.bodyGroup.position.y;
    pl.yaw = this.yaw;
    pl.groundVel.x = Math.sin(this.yaw) * this.speed;
    pl.groundVel.z = Math.cos(this.yaw) * this.speed;
    this.riderBob = this.bodyGroup.position.y;

    // ---- the gait's state, hoofbeats and its dust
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
        if (gait === 'gallop') {
          this._dust(h.x - Math.sin(this.yaw) * 0.7, h.z - Math.cos(this.yaw) * 0.7, 1.25);
          if (rnd() < 0.5) this._mote(h.x - Math.sin(this.yaw) * 0.65, 0.2, h.z - Math.cos(this.yaw) * 0.65, [1.8, 1.15, 0.35]);
        }
      }
    }

    // ---- Starlight Dash's trail: golden heat wake behind the charger
    if (this.dashT > 0) {
      this.trailT -= dt;
      if (this.trailT <= 0) {
        this.trailT = 0.018;
        const bx = h.x - Math.sin(this.yaw) * 0.95;
        const bz = h.z - Math.cos(this.yaw) * 0.95;
        g.fx?.fire?.spawn?.({
          x: bx + rr(-0.2, 0.2), y: rr(0.5, 1.5), z: bz + rr(-0.2, 0.2),
          vx: -Math.sin(this.yaw) * rr(0.9, 3.2), vy: rr(0, 0.45), vz: -Math.cos(this.yaw) * rr(0.9, 3.2),
          life: rr(0.2, 0.38), size: rr(0.2, 0.38), sizeEnd: 0.05,
          heat: rr(0.65, 1.2), heatEnd: 0.12, kind: 'steel', drag: 2.0,
        });
        if (rnd() < 0.65) this._mote(bx, rr(0.75, 1.75), bz, [2.1, 1.45, 0.4]);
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

  /** The legs, body, neck, head and 3-stage tail through walk / trot / gallop. */
  _gait(dt) {
    const s = Math.abs(this.speed);
    const gait = this.gait;
    const amp = gait === 'gallop' ? 0.9 : gait === 'trot' ? 0.62 : gait === 'walk' ? 0.38 : 0;
    this.phase = (this.phase + dt * (2.2 + s * 1.18)) % TAU;
    const offs = gait === 'gallop' ? [0, 0.55, 2.55, 3.1] : gait === 'trot' ? [0, Math.PI, Math.PI, 0] : [0, 0.7, Math.PI, Math.PI + 0.7];
    for (let i = 0; i < this._legs.length; i++) {
      const L = this._legs[i];
      const ph = this.phase + offs[i];
      L.leg.rotation.x = Math.sin(ph) * amp;
      L.knee.rotation.x = -Math.max(0, Math.sin(ph + 0.75)) * amp * 0.9;
    }
    const bob = Math.sin(this.phase * 2) * (gait === 'gallop' ? 0.075 : gait === 'trot' ? 0.045 : gait === 'walk' ? 0.022 : 0);
    this.bodyGroup.position.y = bob;
    this.bodyGroup.rotation.x = -0.03 - (gait === 'gallop' ? 0.07 : gait === 'trot' ? 0.025 : 0) + Math.sin(this.phase * 2 + 0.5) * (gait === 'idle' ? 0 : 0.018);
    this.bodyGroup.rotation.z = this.bank;
    this.neck.rotation.x = NECK_BASE + 0.02 * sp01(s) + Math.sin(this.phase * 2 + 0.4) * (gait === 'gallop' ? 0.035 : 0.018);
    this.head.rotation.x = HEAD_BASE - Math.sin(this.phase * 2 + 0.4) * (gait === 'gallop' ? 0.05 : 0.025);
    this.head.rotation.z = -this.bank * 0.5;
    this.tail.rotation.x = TAIL_BASE - sp01(s) * 0.34 + Math.sin(this.phase * 2 + 1.1) * 0.035;
    this.tail.rotation.z = Math.sin(this.phase + 0.8) * (gait === 'gallop' ? 0.16 : 0.1);
    this.tail.children[1].rotation.x = 0.26 + sp01(s) * 0.28;
    if (this._tailTip) this._tailTip.rotation.x = 0.2 + sp01(s) * 0.34 + Math.sin(this.phase * 2 + 1.8) * 0.08;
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
    const gallop = this.gait === 'gallop';
    const coatU = this.coatMat.uniforms;
    coatU.uGlow.value = damp(coatU.uGlow.value, dash ? 0.72 : gallop ? 0.16 : 0.04, 6, dt);
    coatU.uInkGlow.value = damp(coatU.uInkGlow.value, dash ? 0.25 : 0.04, 6, dt);

    const maneU = this.maneMat.uniforms;
    maneU.uGlow.value = damp(maneU.uGlow.value, dash ? 1.65 : gallop ? 0.65 : 0.42, 6, dt);
    maneU.uInkGlow.value = damp(maneU.uInkGlow.value, dash ? 2.2 : 0.38 + Math.sin(this.time * 1.6) * 0.08, 6, dt);

    const goldU = this.goldMat.uniforms;
    goldU.uGlow.value = damp(goldU.uGlow.value, dash ? 0.95 : gallop ? 0.28 : 0.14, 6, dt);
    goldU.uInkGlow.value = damp(goldU.uInkGlow.value, dash ? 0.55 : 0.14 + Math.sin(this.time * 1.1) * 0.04, 6, dt);

    this.eyeMat.uniforms.uInkGlow.value = 1.9 + Math.sin(this.time * 2.6) * 0.38 + (dash ? 1.6 : 0);
  }

  /** The HUD's contextual line (the flow writes the bonfire prompt first; this wins beside the horse). */
  _prompt() {
    const g = this.game;
    if (g.state !== 'explore' && g.state !== 'boss') return;
    if (g.player?.alive === false) return;
    if (this.mode === 'ridden' || this.mode === 'mount') {
      const cd = this.dashCd > 0 ? ` (${this.dashCd.toFixed(1)} s)` : '';
      g.hud?.prompt?.(`[@dash] Starlight Dash${cd}  ·  [@interact] Dismount`);
    } else if (this.mode === 'idle' && this.canMount()) {
      g.hud?.prompt?.('[@interact] Mount the celestial steed');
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
        vx: Math.cos(a) * 0.18, vy: rr(0.05, 0.3), vz: Math.sin(a) * 0.18,
        life: rr(0.22, 0.4), size: 0.26, sizeEnd: 0.08, heat, heatEnd: 0.1, kind, drag: 2.2,
      });
    }
  }

  _dust(x, z, k = 1) {
    this.game.fx?.alpha?.spawn?.({
      x, y: rr(0.06, 0.18), z,
      vx: rr(-0.35, 0.35) + Math.sin(this.yaw) * 0.4, vy: rr(0.25, 0.75), vz: rr(-0.35, 0.35) + Math.cos(this.yaw) * 0.4,
      life: rr(0.28, 0.54), size: rr(0.08, 0.15) * k, sizeEnd: 0.02,
      glyph: '.,', color: [0.22, 0.23, 0.25], colorEnd: [0.1, 0.11, 0.12], alpha: 0.6, alphaEnd: 0,
      drag: 1.6, gravity: -0.4, spin: rr(-2, 2),
    });
  }

  _mote(x, y, z, color) {
    this.game.fx?.add?.spawn?.({
      x, y, z, vx: rr(-0.35, 0.35), vy: rr(0.12, 0.65), vz: rr(-0.35, 0.35),
      life: rr(0.4, 0.95), size: rr(0.06, 0.13), sizeEnd: 0.01,
      glyph: '.·*', color, colorEnd: [0.35, 0.2, 0.08], alpha: 0.88, alphaEnd: 0,
      drag: 1.3, gravity: -0.5, spin: rr(-3, 3),
    });
  }

  _motes(x, y, z, n, color) {
    for (let i = 0; i < n; i++) this._mote(x + rr(-0.65, 0.65), y + rr(-0.4, 0.65), z + rr(-0.65, 0.65), color);
  }

  _light(x, y, z, color, intensity, radius, life) {
    return this.game.lights?.add?.({ x, y, z, color, intensity, radius, life, fade: 0.28, flicker: 0.08 }) ?? null;
  }
}

const sp01 = (v) => clamp(v / HORSE.gallopSpeed, 0, 1);
