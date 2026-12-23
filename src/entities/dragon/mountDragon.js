import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, TAU, wrapAngle } from '../../core/math.js';
import { markCaster } from '../../render/pipeline.js';
import { batchRigid } from '../../render/rigidBatch.js';
import { devState, effectiveDragonScale, isDragonMountOn } from '../../core/devState.js';
import { TUNING, SCALE as BOSS_SCALE } from './tuning.js';
import { buildDrake } from './model.js';
import { Rig, createPose, resetPose } from './rig/anim.js';
import { DragonFx } from './fx.js';

// Rideable Dragon built directly from the exact Cinderwood drake (model.js buildDrake + scale-aware
// rig/anim.js Rig + fx.js DragonFx fire-field torrent). Default public mount on every map.
//
// Proportions: BASE_SCALE = 0.50 (~26.7% of the Cinderwood raid boss SCALE = 1.875) puts the withers
// at ~2.04 m beside a standing ~1.8 m hero — cinematic movie rider-to-dragon ratio while the full
// articulated wingspan reads cleanly in the micro-glyph renderer. Dev Vault scale slider (0.7x–2.0x)
// multiplies BASE_SCALE live.
//
// Uniform Isolation: buildDrake(..., { isolateUniforms: true }) gives the mount its own copies of
// uWyrmLetGo, uWyrmHeat, and uWyrmHeatFrom so the Cinderwood boss's death dissolve, phase glow, and
// telegraph flashes never bleed onto the player's mount.

export const RIDE_DRAGON = Object.freeze({
  baseScale: 0.5, // ~26.7% of boss SCALE (1.875) — cinematic movie rider ratio
  mountRange: 5.2,
  mountTime: 0.42,
  dismountTime: 0.34,
  saddleY: 1.97, // fallback seat height at baseScale (runtime reads saddleAnchor directly)
  radius: 1.15,
  groundWalk: 5.2,
  groundRun: 12.2,
  flySpeed: 20.5,
  boostSpeed: 33.0,
  climbSpeed: 13.0,
  descendSpeed: 11.4,
  swoopSpeed: 18.5,
  minAlt: 0.0,
  maxAltOpen: 130,
  maxAltArena: 36,
  maxAltLab: 18,
  turnGround: 2.65,
  turnAir: 1.85,
  breathRange: 21.0,
  breathHalfAngle: 0.32,
  breathDps: 98,
  boundFallback: 320,
});

// Rider seat inside model.chest frame: nestled between wing roots behind the withers ridge & neck base
const SADDLE_LOCAL = Object.freeze([0, 1.08, -0.28]);
const HEAT_RISE = Object.freeze({ curve: 0.85, on: 14, fade: 5, front: 1, belly: 0.4, low: 0.8 });

const EMBER_HOT = [1.65, 0.78, 0.2];
const EMBER_END = [0.85, 0.18, 0.06];
const DUST_COL = [0.68, 0.62, 0.56];
const DUST_END = [0.28, 0.24, 0.22];
const STEAM_COL = [0.82, 0.9, 0.95];
const STEAM_END = [0.55, 0.62, 0.68];
const WIND_COL = [0.82, 0.8, 0.76];
const WIND_END = [0.42, 0.38, 0.34];

export class RideableDragon {
  constructor(game, player) {
    this.game = game;
    this.player = player;
    this.enabled = false;
    this.mode = 'idle'; // idle | mount | ridden | dismount | swoopLand
    this.time = 0;
    this.speed = 0;
    this.alt = 0; // height above local terrain heightfield (m)
    this.vAlt = 0;
    this.yaw = Math.PI;
    this.pitch = 0;
    this.bank = 0;
    this.wingPhase = 0;
    this.breathing = false;
    this.boosting = false;
    this.scale = 1.0; // Dev Vault multiplier (0.7..2.0)
    this.worldScale = RIDE_DRAGON.baseScale;
    this.breathScale = RIDE_DRAGON.baseScale * 1.42;
    this.breathGroundY = 0;
    this.modeT = 0;
    this._takeoffT = 0;
    this._wasAirborne = false;
    this._flare = 0;
    this._breathDmgT = 0;
    this._waterFxT = 0;
    this._windFxT = 0;
    this._glow = 0;
    this._throat = 0;
    this._throatGlow = 0;
    this._throatPrev = 0;
    this._heatS = 0;
    this._heatW = 0;
    this._heatPath = Array.from({ length: 20 }, () => new THREE.Vector3());
    this._heatLen = new Float32Array(20);
    this._from = new THREE.Vector3();
    this._vel = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._mouthW = new THREE.Vector3();
    this._saddleW = new THREE.Vector3(0, RIDE_DRAGON.saddleY, 0);
    this._tmp = new THREE.Vector3();
    this._spawnOut = { x: 0, z: 0 };

    const U = this.game?.U;
    if (U) {
      // Exact Cinderwood drake model, materials, wing membranes, skull, jaw, and tail
      this.model = buildDrake(U, {
        name: 'rideableDragon',
        scale: this.worldScale,
        isolateUniforms: true,
      });
      this.group = this.model.root;
      this.position = this.group.position;

      // Direct chest-bone saddle anchor so the rider inherits breathing, pitch, heave, and bank
      this.saddleAnchor = new THREE.Object3D();
      this.saddleAnchor.name = 'saddleAnchor';
      this.saddleAnchor.position.set(SADDLE_LOCAL[0], SADDLE_LOCAL[1], SADDLE_LOCAL[2]);
      this.model.chest.add(this.saddleAnchor);

      this.pose = createPose();
      this.rig = new Rig(this.model, this, { scale: this.worldScale });
      this.fx = new DragonFx(this);

      markCaster(this.group);
      this.batch = batchRigid(U, this.group);
      this.group.visible = false;
      this._snapPoseNow();
    } else {
      // Headless unit-test fallback (no WebGL uniforms available)
      this.model = null;
      this.group = new THREE.Group();
      this.group.name = 'rideableDragon';
      this.position = this.group.position;
      this.saddleAnchor = new THREE.Object3D();
      this.saddleAnchor.position.set(0, RIDE_DRAGON.saddleY, 0);
      this.group.add(this.saddleAnchor);
      this.pose = null;
      this.rig = null;
      this.fx = null;
      this.batch = null;
      this.group.visible = false;
    }
  }

  get active() {
    return this.enabled && (this.mode === 'ridden' || this.mode === 'mount' || this.mode === 'dismount' || this.mode === 'swoopLand');
  }

  get airborne() {
    return this.alt > 0.35;
  }

  get saddleHeight() {
    if (this.saddleAnchor && this.model) {
      return Number.isFinite(this._saddleW.y) && this._saddleW.y > 0.3
        ? this._saddleW.y
        : RIDE_DRAGON.saddleY * this.scale;
    }
    return RIDE_DRAGON.saddleY * this.scale;
  }

  /** Called by Rig when a foot plants during ground locomotion. */
  onStep(limb) {
    if (!this.enabled || this.airborne || !limb?.pos) return;
    if (Math.abs(this.speed) < 0.8) return;
    const baseGround = this.game.world?.heightAt?.(limb.pos.x, limb.pos.z) ?? 0;
    this.game.fx?.alpha?.spawn?.({
      x: limb.pos.x,
      y: baseGround + 0.12,
      z: limb.pos.z,
      vx: (Math.random() - 0.5) * 0.9,
      vy: 0.4 + Math.random() * 0.5,
      vz: (Math.random() - 0.5) * 0.9,
      life: 0.36 + Math.random() * 0.2,
      size: 0.24 * this.scale,
      sizeEnd: 0.6 * this.scale,
      color: DUST_COL,
      colorEnd: DUST_END,
      alpha: 0.42,
      alphaEnd: 0,
      glyph: '·°.:',
      drag: 2.2,
      gravity: -0.2,
    });
  }

  /** Called by Rig at the top of each full wing downstroke. */
  onFlap(amp) {
    if (!this.enabled || !(amp > 0.2)) return;
    if (this.alt < 5.5) {
      const baseGround = this.game.world?.heightAt?.(this.position.x, this.position.z) ?? 0;
      const k = clamp(1 - this.alt / 5.5, 0.25, 1);
      this.game.world?.gust?.(this.position.x, this.position.z, 1.15 * k, 5.8 * this.worldScale);
      if (this.alt < 3.0) this._emitDustBurst(baseGround, 6, 3.6 * k);
    }
  }

  _maxAltForMap(baseGround = 0) {
    const stage = this.game.stage;
    const lid = this.game.level?.id;
    if (stage === 'lab') return RIDE_DRAGON.maxAltLab;
    if (lid === 'ash' || lid === 'starless') return RIDE_DRAGON.maxAltArena;
    return Math.max(40, RIDE_DRAGON.maxAltOpen - Math.max(0, baseGround));
  }

  _spawnPreference() {
    const sp = this.game.CONFIG?.world?.playerSpawn ?? { x: 0, z: 22 };
    const stage = this.game.stage;
    const lid = this.game.level?.id;
    if (stage === 'lab') return { x: sp.x + 5.2, z: sp.z - 5.4 };
    if (lid === 'cinderwood') return { x: sp.x + 5.0, z: sp.z - 2.6 };
    if (lid === 'ash' || lid === 'starless') return { x: sp.x + 4.4, z: sp.z - 2.2 };
    return { x: sp.x + 5.4, z: sp.z - 3.6 };
  }

  _safeSpawn(pref) {
    const w = this.game.world;
    const bound = Number.isFinite(this.game.CONFIG?.world?.playerBound)
      ? this.game.CONFIG.world.playerBound
      : RIDE_DRAGON.boundFallback;
    const bonfire = w?.bonfire ?? this.game.CONFIG?.world?.bonfire ?? null;
    const circles = w?.colliders?.circles ?? [];
    const r = RIDE_DRAGON.radius * this.scale;

    const isClear = (x, z) => {
      if (!Number.isFinite(x + z)) return false;
      if (Math.hypot(x, z) > bound - r - 2.2) return false;
      if (bonfire && Math.hypot(x - bonfire.x, z - bonfire.z) < 4.5 + r) return false;
      const wd = w?.waterDepthAt?.(x, z) ?? 0;
      if (wd > 0.35) return false;
      for (let i = 0; i < circles.length; i++) {
        const c = circles[i];
        if (Math.hypot(x - c.x, z - c.z) < (c.r ?? 0) + r + 0.6) return false;
      }
      return true;
    };

    if (isClear(pref.x, pref.z)) {
      this._spawnOut.x = pref.x;
      this._spawnOut.z = pref.z;
      return this._spawnOut;
    }

    for (let ring = 1; ring <= 10; ring++) {
      const dist = ring * 2.4;
      const steps = 12;
      for (let s = 0; s < steps; s++) {
        const a = (s / steps) * TAU;
        const tx = pref.x + Math.cos(a) * dist;
        const tz = pref.z + Math.sin(a) * dist;
        if (isClear(tx, tz)) {
          this._spawnOut.x = tx;
          this._spawnOut.z = tz;
          return this._spawnOut;
        }
      }
    }

    const sp = this.game.CONFIG?.world?.playerSpawn ?? { x: 0, z: 0 };
    let fx = sp.x + 2.8, fz = sp.z - 2.8;
    const rad = Math.hypot(fx, fz);
    if (rad > bound - 3.2) {
      const k = (bound - 3.2) / rad;
      fx *= k;
      fz *= k;
    }
    this._spawnOut.x = fx;
    this._spawnOut.z = fz;
    return this._spawnOut;
  }

  _stopBreath() {
    if (this.breathing) {
      this.breathing = false;
      this.fx?.breathEnd?.();
    }
    this._throat = 0;
  }

  setScale(s) {
    const k = clamp(Number(s) || 1.0, 0.7, 2.0);
    const prev = this.worldScale;
    this.scale = k;
    this.worldScale = RIDE_DRAGON.baseScale * k;
    this.breathScale = this.worldScale * 1.42;
    this.group.scale.setScalar(this.worldScale);
    if (this.rig && Math.abs(this.worldScale - prev) > 1e-4) {
      this.rig.setScale(this.worldScale);
    }
  }

  enable(show = true) {
    this.enabled = Boolean(show);
    if (this.enabled) {
      if (!this.group.parent && this.game.scene) this.game.scene.add(this.group);
      this.group.visible = true;
      this.setScale(effectiveDragonScale());
    } else {
      if (this.active) this.forceDismount();
      this.group.visible = false;
      this._stopBreath();
    }
  }

  _snapPoseNow() {
    this._syncTransform();
    if (!this.rig || !this.pose) {
      this._saddleW.set(this.position.x, this.alt + RIDE_DRAGON.saddleY * this.scale, this.position.z);
      return;
    }
    this._writePose(0);
    this.rig.snap();
    this.rig.update(0, this.pose);
    this.wingPhase = this.rig.s.flapPhase;
    this.group.updateMatrixWorld(true);
    this.saddleAnchor.getWorldPosition(this._saddleW);
    this._applyMaterials(0);
  }

  /** Automatically places the perched Cinderwood drake in a clear spot on every map at load. */
  spawnForLevel() {
    if (!isDragonMountOn()) {
      this.enable(false);
      return false;
    }
    this.forceDismount();
    this.enable(true);
    const spot = this._safeSpawn(this._spawnPreference());
    const sp = this.game.CONFIG?.world?.playerSpawn ?? { x: 0, z: 0 };
    this.position.set(spot.x, 0, spot.z);
    this.yaw = Math.atan2(sp.x - spot.x, sp.z - spot.z);
    this.alt = 0;
    this.vAlt = 0;
    this.speed = 0;
    this.pitch = 0;
    this.bank = 0;
    this._flare = 0;
    this._takeoffT = 0;
    this._wasAirborne = false;
    this.mode = 'idle';
    this.group.visible = true;
    this._snapPoseNow();
    return true;
  }

  summonNearPlayer() {
    const p = this.player;
    if (!p) return false;
    this.enable(true);
    const yaw = p.yaw ?? 0;
    const pref = {
      x: p.position.x + Math.sin(yaw + 0.9) * 3.8,
      z: p.position.z + Math.cos(yaw + 0.9) * 3.8,
    };
    const spot = this._safeSpawn(pref);
    this.position.set(spot.x, 0, spot.z);
    this.yaw = yaw;
    this.alt = 0;
    this.vAlt = 0;
    this.speed = 0;
    this.pitch = 0;
    this.bank = 0;
    this._flare = 0;
    this._takeoffT = 0;
    this._wasAirborne = false;
    this.mode = 'idle';
    this.group.visible = true;
    this._snapPoseNow();
    return true;
  }

  tryMount() {
    if (!this.enabled || !isDragonMountOn()) return false;
    if (this.mode !== 'idle' || !this.player?.alive) return false;
    const p = this.player;
    if (p.state === 'ride' || p.state === 'fly' || p.state === 'dragonRide') return false;
    const d = Math.hypot(p.position.x - this.position.x, p.position.z - this.position.z);
    if (d > RIDE_DRAGON.mountRange * this.scale) return false;
    this._beginMount();
    return true;
  }

  toggleMount() {
    if (!isDragonMountOn()) return false;
    if (!this.enabled) {
      this.summonNearPlayer();
      this._beginMount();
      return true;
    }
    if (this.mode === 'idle') {
      const p = this.player;
      if (p) {
        const d = Math.hypot(p.position.x - this.position.x, p.position.z - this.position.z);
        if (d > RIDE_DRAGON.mountRange * 2.2) this.summonNearPlayer();
      }
      this._beginMount();
      return true;
    }
    if (this.mode === 'ridden') {
      this.requestDismount();
      return true;
    }
    return false;
  }

  _beginMount() {
    const p = this.player;
    if (!p) return;
    p.horse?.cancel?.('dragon');
    p.flight?.cancel?.();
    this._from.copy(p.position);
    this.mode = 'mount';
    this.modeT = 0;
    if (typeof p._enter === 'function') p._enter('dragonRide', 'dragonRide', 0.16);
    else {
      p.state = 'dragonRide';
      p.stateT = 0;
      p.anim?.play?.('dragonRide', 0.16);
    }
    this.game.hud?.log?.('Mounted Cinderwood drake.', 'system');
  }

  requestDismount() {
    if (this.mode !== 'ridden') return;
    this._stopBreath();
    this.boosting = false;
    this.game.cameraRig?.setRideFeel?.(0);
    if (this.alt > 0.65) {
      this.mode = 'swoopLand';
      this.modeT = 0;
      return;
    }
    this.alt = 0;
    this.vAlt = 0;
    this.mode = 'dismount';
    this.modeT = 0;
    this._from.copy(this.player.position);
  }

  forceDismount() {
    this._stopBreath();
    this.boosting = false;
    this.alt = 0;
    this.vAlt = 0;
    this.speed = 0;
    this.pitch = 0;
    this.bank = 0;
    this._flare = 0;
    this._takeoffT = 0;
    this._wasAirborne = false;
    this.mode = 'idle';
    if (this.player?.state === 'dragonRide') {
      this.game.cameraRig?.setRideFeel?.(0);
      this.player.position.y = 0;
      if (typeof this.player._toLoco === 'function') this.player._toLoco(0.14);
      else {
        this.player.state = 'idle';
        this.player.stateT = 0;
      }
    }
  }

  cancel() {
    if (this.active) this.forceDismount();
  }

  promptText() {
    if (!this.enabled || !isDragonMountOn()) return null;
    if (this.mode !== 'idle' || !this.player?.alive) return null;
    const d = Math.hypot(this.player.position.x - this.position.x, this.player.position.z - this.position.z);
    if (d <= RIDE_DRAGON.mountRange * this.scale) return '[@interact] Mount Drake';
    return null;
  }

  _emitDustBurst(baseGround, count, speed) {
    const fxA = this.game.fx?.alpha;
    const fxAdd = this.game.fx?.add;
    const gx = this.position.x;
    const gz = this.position.z;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + Math.random() * 0.4;
      const spd = speed * (0.65 + Math.random() * 0.6);
      if (fxA?.spawn) {
        fxA.spawn({
          x: gx + Math.cos(a) * 0.9 * this.scale,
          y: baseGround + 0.25,
          z: gz + Math.sin(a) * 0.9 * this.scale,
          vx: Math.cos(a) * spd,
          vy: 0.7 + Math.random() * 1.4,
          vz: Math.sin(a) * spd,
          life: 0.52 + Math.random() * 0.35,
          size: 0.45 * this.scale,
          sizeEnd: 1.15 * this.scale,
          color: DUST_COL,
          colorEnd: DUST_END,
          alpha: 0.55,
          alphaEnd: 0,
          glyph: '·°.:~',
          drag: 2.2,
          gravity: -0.25,
        });
      }
      if (fxAdd?.spawn && i % 3 === 0) {
        fxAdd.spawn({
          x: gx + Math.cos(a) * 0.65 * this.scale,
          y: baseGround + 0.4,
          z: gz + Math.sin(a) * 0.65 * this.scale,
          vx: Math.cos(a) * (spd * 1.2),
          vy: 1.8 + Math.random() * 2.0,
          vz: Math.sin(a) * (spd * 1.2),
          life: 0.42 + Math.random() * 0.22,
          size: 0.22,
          sizeEnd: 0.08,
          color: EMBER_HOT,
          colorEnd: EMBER_END,
          alpha: 0.85,
          alphaEnd: 0,
          glyph: '*+·',
          drag: 1.6,
          gravity: -1.4,
        });
      }
    }
    this.game.world?.gust?.(gx, gz, 1.35, 6.2 * this.worldScale);
  }

  update(dt) {
    if (!this.enabled || !(dt > 0)) return;
    if (!isDragonMountOn()) {
      this.enable(false);
      return;
    }
    this.setScale(effectiveDragonScale());
    this.time += dt;
    if (this._takeoffT > 0) this._takeoffT = Math.max(0, this._takeoffT - dt);

    const p = this.player;
    const inp = this.game.input;

    if (this.mode === 'mount') {
      this.modeT += dt;
      const k = clamp(this.modeT / RIDE_DRAGON.mountTime, 0, 1);
      const e = 1 - (1 - k) * (1 - k);
      p.position.x = lerp(this._from.x, this._saddleW.x, e);
      p.position.z = lerp(this._from.z, this._saddleW.z, e);
      p.position.y = lerp(this._from.y, this._saddleW.y, e);
      p.yaw = dampAngle(p.yaw, this.yaw, 14, dt);
      if (k >= 1) {
        this.mode = 'ridden';
        this.modeT = 0;
      }
    } else if (this.mode === 'dismount') {
      this.modeT += dt;
      const k = clamp(this.modeT / RIDE_DRAGON.dismountTime, 0, 1);
      const sideX = this.position.x + Math.cos(this.yaw) * 2.1 * this.scale;
      const sideZ = this.position.z - Math.sin(this.yaw) * 2.1 * this.scale;
      p.position.x = lerp(this._from.x, sideX, k);
      p.position.z = lerp(this._from.z, sideZ, k);
      p.position.y = lerp(this._from.y, 0, k);
      if (k >= 1) {
        this.mode = 'idle';
        p.position.y = 0;
        p.state = 'idle';
        p.stateT = 0;
      }
    } else if (this.mode === 'swoopLand') {
      const baseGround = this.game.world?.heightAt?.(this.position.x, this.position.z) ?? 0;
      this.speed = damp(this.speed, RIDE_DRAGON.swoopSpeed * 0.52, 3.5, dt);
      const descendRate = this.alt < 3.5 ? Math.max(4.5, this.alt * 2.1) : Math.max(9.0, this.alt * 2.2);
      this.alt = Math.max(0, this.alt - descendRate * dt);
      this._flare = damp(this._flare, this.alt < 3.5 ? 1 : 0, 7.5, dt);
      this.pitch = damp(this.pitch, this.alt < 3.5 ? -0.14 : 0.22, 6, dt);
      this.position.x += Math.sin(this.yaw) * this.speed * dt;
      this.position.z += Math.cos(this.yaw) * this.speed * dt;
      this._clampWorldBounds();
      if (this.alt <= 0.05) {
        this.alt = 0;
        this.vAlt = 0;
        this.pitch = 0;
        this.speed = 0;
        this._flare = 0;
        this._wasAirborne = false;
        this._emitDustBurst(baseGround, 10, 4.2);
        this.mode = 'dismount';
        this.modeT = 0;
        this._from.copy(p.position);
      }
    } else if (this.mode === 'ridden') {
      this._tickRidden(dt, inp);
    } else {
      this.speed = damp(this.speed, 0, 5, dt);
      this.alt = damp(this.alt, 0, 8, dt);
      this.pitch = damp(this.pitch, 0, 6, dt);
      this.bank = damp(this.bank, 0, 6, dt);
      this._flare = damp(this._flare, 0, 6, dt);
      this.boosting = false;
      this._stopBreath();
    }

    // Update Cinderwood rig & transform BEFORE reading saddleAnchor or emitting breath from mouth
    this._syncTransform();
    if (this.rig && this.pose) {
      this._writePose(dt);
      this.rig.update(dt, this.pose);
      this.wingPhase = this.rig.s.flapPhase;
      this.group.updateMatrixWorld(true);
      this.saddleAnchor.getWorldPosition(this._saddleW);
      this._applyMaterials(dt);
    } else {
      this._saddleW.set(this.position.x, this.alt + RIDE_DRAGON.saddleY * this.scale, this.position.z);
    }

    // Lock rider to exact world position of chest-mounted saddleAnchor
    if ((this.mode === 'ridden' || this.mode === 'swoopLand') && p) {
      p.position.copy(this._saddleW);
      p.yaw = this.yaw;
    }

    // Emit Cinderwood fire-field torrent directly from the solved world mouth joint
    if (this.mode === 'ridden' && this.breathing) {
      const baseGround = this.game.world?.heightAt?.(this.position.x, this.position.z) ?? 0;
      this._tickFlameBreath(dt, baseGround);
    }
  }

  _tickRidden(dt, inp) {
    const m = inp?.moveAxis?.() ?? { x: 0, y: 0 };
    const fwdIn = clamp(m.y ?? 0, -1, 1);
    const turnIn = clamp(m.x ?? 0, -1, 1);
    const ascend = Boolean(inp?.act?.('dodge') || inp?.down?.('Space') || inp?.down?.('@dodge'));
    const descend = Boolean(inp?.down?.('KeyC') || inp?.down?.('ControlLeft') || inp?.down?.('ControlRight') || inp?.act?.('dragonDown') || inp?.down?.('@dragonDown'));
    const boost = Boolean(inp?.act?.('sprint') || inp?.down?.('ShiftLeft') || inp?.down?.('ShiftRight') || inp?.down?.('@sprint'));
    const wantBreath = Boolean(inp?.act?.('attack') || inp?.down?.('Mouse0') || inp?.act?.('dragonBreath') || inp?.down?.('@dragonBreath'));

    if (inp?.pressed?.('KeyG') || inp?.actPressed?.('interact')) {
      this.requestDismount();
      return;
    }

    const baseGround = this.game.world?.heightAt?.(this.position.x, this.position.z) ?? 0;

    if (ascend && !this._wasAirborne && this.alt < 0.25 && this._takeoffT <= 0) {
      this._takeoffT = 0.42;
      this.vAlt = Math.max(this.vAlt, 9.2);
      this._emitDustBurst(baseGround, 14, 5.6);
    }

    const nearGroundFlare = !ascend && descend && this.alt > 0.25 && this.alt < 3.6;
    this._flare = damp(this._flare, nearGroundFlare ? 1 : 0, 7.5, dt);

    if (ascend) {
      this.vAlt = damp(this.vAlt, RIDE_DRAGON.climbSpeed * (boost ? 1.25 : 1.0), 6.5, dt);
    } else if (descend) {
      const targetDown = nearGroundFlare
        ? -Math.max(3.6, this.alt * 2.2)
        : -RIDE_DRAGON.descendSpeed * (boost ? 1.32 : 1.0);
      this.vAlt = damp(this.vAlt, targetDown, 6.8, dt);
    } else {
      this.vAlt = damp(this.vAlt, 0, 5.5, dt);
    }

    const maxAlt = this._maxAltForMap(baseGround);
    this.alt = clamp(this.alt + this.vAlt * dt, RIDE_DRAGON.minAlt, maxAlt);
    if (this.alt < 0.04 && this.vAlt < 0) {
      this.alt = 0;
      this.vAlt = 0;
    }

    const inAir = this.airborne;
    if (!inAir && this._wasAirborne) {
      this._emitDustBurst(baseGround, 10, 4.2);
    }
    this._wasAirborne = inAir;

    this.boosting = boost && (inAir || fwdIn > 0.1);
    const mul = devState.devUnlocked ? (devState.speedMul ?? 1.0) : 1.0;

    const turnRate = (inAir ? RIDE_DRAGON.turnAir : RIDE_DRAGON.turnGround) * (this.boosting ? 0.78 : 1.0);
    if (Math.abs(turnIn) > 0.05) {
      this.yaw = wrapAngle(this.yaw - turnIn * turnRate * dt);
    }
    // Positive Rig.pose.roll leans model left/right naturally into turns
    const wantBank = inAir ? turnIn * (this.boosting ? 0.54 : 0.4) : turnIn * 0.08;
    this.bank = damp(this.bank, wantBank, 6.4, dt);

    let targetSpd = 0;
    if (Math.abs(fwdIn) > 0.05) {
      if (inAir) {
        targetSpd = (fwdIn > 0 ? (this.boosting ? RIDE_DRAGON.boostSpeed : RIDE_DRAGON.flySpeed) : -6.5) * Math.abs(fwdIn) * mul;
      } else {
        targetSpd = (fwdIn > 0 ? (this.boosting ? RIDE_DRAGON.groundRun : RIDE_DRAGON.groundWalk + 4.4) : -3.4) * Math.abs(fwdIn) * mul;
      }
    } else if (inAir && this.boosting) {
      targetSpd = RIDE_DRAGON.boostSpeed * 0.8 * mul;
    }
    this.speed = damp(this.speed, targetSpd, inAir ? 3.8 : 6.0, dt);

    // Rig.pose.pitch is + = nose down
    const wantPitch = inAir
      ? (nearGroundFlare ? -0.16 : clamp(-this.vAlt / 18, -0.34, 0.42))
      : (this._takeoffT > 0 ? -0.18 : 0);
    this.pitch = damp(this.pitch, wantPitch, 6.2, dt);

    this.position.x += Math.sin(this.yaw) * this.speed * dt;
    this.position.z += Math.cos(this.yaw) * this.speed * dt;
    this._clampWorldBounds();

    if (this.game.cameraRig?.setRideFeel) {
      this.game.cameraRig.setRideFeel(this.boosting ? 0.95 : inAir ? 0.45 : 0.0);
    }

    if (inAir && this.speed > 13.5) {
      this._windFxT -= dt;
      if (this._windFxT <= 0) {
        this._windFxT = this.boosting ? 0.032 : 0.078;
        const side = (Math.random() - 0.5) * 6.5 * this.worldScale;
        const cx = this.position.x + Math.cos(this.yaw) * side;
        const cz = this.position.z - Math.sin(this.yaw) * side;
        const cy = baseGround + this.alt + 3.2 * this.worldScale;
        this.game.fx?.alpha?.spawn?.({
          x: cx, y: cy, z: cz,
          vx: -Math.sin(this.yaw) * 6, vy: 0.25, vz: -Math.cos(this.yaw) * 6,
          life: 0.34,
          size: 0.22, sizeEnd: 0.04,
          color: WIND_COL, colorEnd: WIND_END,
          alpha: 0.52, alphaEnd: 0,
          glyph: '-=~',
          drag: 1.5, stretch: 0.06,
        });
        if (this.boosting) {
          this.game.fx?.add?.spawn?.({
            x: cx, y: cy - 0.1, z: cz,
            vx: -Math.sin(this.yaw) * 9, vy: (Math.random() - 0.5) * 1.4, vz: -Math.cos(this.yaw) * 9,
            life: 0.28,
            size: 0.18, sizeEnd: 0.05,
            color: EMBER_HOT, colorEnd: EMBER_END,
            alpha: 0.72, alphaEnd: 0,
            glyph: '*·+',
            drag: 1.2,
          });
        }
      }
    }

    if (wantBreath) {
      if (!this.breathing) {
        this.breathing = true;
        this.breathScale = this.worldScale * 1.42;
        this.breathGroundY = baseGround;
        this.fx?.breathBegin?.();
      }
      this._throat = 1.0;
    } else if (this.breathing) {
      this._stopBreath();
    }
  }

  _writePose() {
    const p = this.pose;
    resetPose(p);
    const inAir = this.airborne;
    const takeoff = this._takeoffT > 0;
    const spd = Math.abs(this.speed);
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const diving = inAir && this.vAlt < -2.2 && this.boosting && this._flare < 0.25;
    const gliding = inAir && !diving && spd > 10 && Math.abs(this.vAlt) < 2.2 && !takeoff && this._flare < 0.25;
    const hovering = inAir && spd < 5.0 && !diving && !gliding;

    this._vel.set(fwdX * this.speed, this.vAlt, fwdZ * this.speed);
    p.vel.copy(this._vel);
    p.speed = spd;
    p.alt = this.alt;
    p.altRate = 18;
    p.airborne = inAir || takeoff ? 1 : 0;
    p.pitch = this.pitch;
    p.roll = this.bank;
    p.bodyRate = 7;
    p.spreadRate = 5.0;

    if (inAir || takeoff) {
      p.spread[0] = p.spread[1] = 1;
      p.hover = hovering ? 0.8 : this._flare * 0.5;
      p.glide = gliding ? 0.78 : 0;
      p.dive = diving ? 0.88 : 0;
      p.airReach = this._flare;
      p.tailLift = 0;
      p.tailWave = hovering ? 0.14 : 0.05;
      if (diving) {
        p.flap = 0.04;
        p.flapHz = 0.6;
      } else if (gliding) {
        p.flap = 0.14;
        p.flapHz = 0.8;
      } else {
        p.flap = takeoff ? 0.62 : this._flare > 0.2 ? 0.52 : this.vAlt > 1.0 ? 0.58 : this.boosting ? 0.44 : 0.48;
        p.flapHz = takeoff ? 1.55 : this._flare > 0.2 ? 1.35 : this.vAlt > 1.0 ? 1.28 : this.boosting ? 1.15 : 0.96;
      }
      if (this.breathing) p.mantle = 0.22;
    } else {
      // Grounded Cinderwood silhouette: neatly folded wings, gentle breathing & stalking stance
      p.spread[0] = p.spread[1] = this.breathing ? 0.68 : spd > 0.5 ? 0.06 : 0;
      p.mantle = this.breathing ? 0.6 : 0;
      p.idle = spd < 0.4 && !this.breathing ? 1 : 0;
      p.tailLift = 1;
      p.tailWave = 0.07;
      p.flap = 0;
    }

    // Head look & open jaw aligned with rider heading and fire-breath stream
    const lookDist = 14 * this.worldScale + 8;
    const lookPitchDrop = this.breathing ? Math.max(0.14, this.pitch + 0.18) : this.pitch;
    this._look.set(
      this.position.x + fwdX * lookDist,
      Math.max(0.4, this.alt + 4.0 * this.worldScale - Math.sin(lookPitchDrop) * lookDist * 0.6),
      this.position.z + fwdZ * lookDist,
    );
    p.look.copy(this._look);
    p.lookRate = this.breathing ? 14 : 8;
    p.lookDown = this.breathing ? 0.62 : 0.35;
    p.headExact = this.breathing;
    p.jaw = this.breathing ? 0.92 : 0.06;
    p.jawRate = this.breathing ? 14 : 8;
    p.swell = this.breathing ? 0.85 : 0;
    p.eyes = 1;
  }

  _applyMaterials(dt) {
    const m = this.model?.mats;
    const G = this.model?.glow;
    if (!m || !G) return;

    const wantGlow = this.breathing ? 0.55 : this.boosting ? 0.25 : 0.0;
    this._glow = dt > 0 ? damp(this._glow, wantGlow, 2.2, dt) : wantGlow;
    this._throatGlow = dt > 0 ? damp(this._throatGlow, this._throat, 6.0, dt) : this._throat;

    const t = this.time;
    const ember = 0.82 + 0.18 * Math.sin(t * 1.7) * Math.sin(t * 0.63 + 1.1);
    const body = this._glow * (0.85 + 0.15 * Math.sin(t * 2.3));
    const throat = this._throatGlow;
    const eyes = this.rig?.s?.eyes ?? 1;

    this._riseHeat(dt);

    for (const k in m) {
      const u = m[k].uniforms;
      if (!u) continue;
      const g = G[k];
      if (g) {
        const r = u.uGlowRise;
        const c = g[2] * throat;
        const v = g[0] * ember + g[1] * body + (r ? 0 : c);
        if (u.uGlow) u.uGlow.value = Number.isFinite(v) ? v : 0;
        if (r) r.value = Number.isFinite(c) ? c : 0;
      }
      if (u.uFlash) u.uFlash.value = 0;
      if (u.uDissolve) u.uDissolve.value = 0;
      if (u.uWarn?.value?.isVector4) u.uWarn.value.set(0, 0, 0, 0);
    }
    if (this.model.letGo) this.model.letGo.x = 0;
    if (m.eye?.uniforms) {
      m.eye.uniforms.uGlow.value = eyes;
      m.eye.uniforms.uInkGlow.value = eyes * 1.3;
    }
  }

  _riseHeat(dt) {
    const H = this.model?.heat;
    const F = this.model?.heatFrom;
    if (!H || !F || !this.rig) return;
    if (!(dt > 0)) return;
    const th = this._throat;
    const R = HEAT_RISE;
    const rising = th > this._throatPrev + 1e-5 || th > 0.5;
    this._throatPrev = th;
    if (rising) this._heatS = Math.min(1, this._heatS + dt * 5.0);
    this._heatW = damp(this._heatW, rising ? 1 : 0, rising ? R.on : R.fade, dt);
    if (!(this._heatW > 0.01)) {
      H.w = F.w = 0;
      this._heatS = 0;
      return;
    }
    const P = this._heatPath, L = this._heatLen, pt = this.rig.pt, nk = this.rig.neck.p;
    let n = 0;
    P[n++].lerpVectors(pt.chestC, pt.hips, R.belly).setY(pt.chestC.y - R.low * this.worldScale);
    P[n++].copy(pt.chestC);
    for (let i = 0; i < nk.length && n < P.length - 1; i++) P[n++].copy(nk[i]);
    P[n++].copy(pt.mouth);
    L[0] = 0;
    for (let i = 1; i < n; i++) L[i] = L[i - 1] + P[i].distanceTo(P[i - 1]);
    const at = clamp(this._heatS, 0, 1) * L[n - 1];
    let k = 1;
    while (k < n - 1 && L[k] < at) k++;
    const seg = L[k] - L[k - 1];
    const v = this._tmp.lerpVectors(P[k - 1], P[k], seg > 1e-6 ? (at - L[k - 1]) / seg : 0);
    if (Number.isFinite(v.x + v.y + v.z + P[0].x + P[0].y + P[0].z)) {
      H.set(v.x, v.y, v.z, this._heatW);
      F.set(P[0].x, P[0].y, P[0].z, this._heatW * Math.max(0.4, th) * R.front);
    } else {
      H.w = F.w = 0;
    }
  }

  _tickFlameBreath(dt, baseGround) {
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const breathR = RIDE_DRAGON.breathRange * Math.max(0.85, this.scale * 0.95);
    const breathHA = RIDE_DRAGON.breathHalfAngle;
    const aimPitch = clamp(this.pitch + (this.airborne ? 0.24 : 0.14), 0.04, 0.72);

    this.breathScale = this.worldScale * 1.42;
    this.breathGroundY = baseGround;

    if (this.rig) {
      this._mouthW.copy(this.rig.pt.mouth);
      this._mouthW.y += baseGround;
    } else {
      this._mouthW.set(
        this.position.x + sinY * 2.2 * this.worldScale,
        baseGround + this.alt + 3.4 * this.worldScale,
        this.position.z + cosY * 2.2 * this.worldScale,
      );
    }

    // Exact Cinderwood fire-field torrent (white-hot rod -> billowing flame -> smoke -> splash -> lights -> scorch)
    if (this.fx) {
      this.fx.breathBody(dt, this._mouthW, this.yaw, aimPitch, breathR, breathHA, 0.85);
      this.fx._breathCommon(dt, this._mouthW, this.yaw, aimPitch, cosY, sinY, breathR, breathHA);
    }

    // Water ripples + steam wisps when the flame cone sweeps across water, plus destructible hits
    this._waterFxT -= dt;
    if (this._waterFxT <= 0) {
      this._waterFxT = 0.09;
      const w = this.game.world;
      const hitDist = clamp(7.5 + this.alt * 0.5, 4.5, breathR);
      const sx = this.position.x + sinY * hitDist;
      const sz = this.position.z + cosY * hitDist;
      const wd = w?.waterDepthAt?.(sx, sz) ?? 0;
      if (wd > 0.05) {
        w?.water?.addRipple?.(sx, sz, 1.45);
        this.game.fx?.alpha?.spawn?.({
          x: sx,
          y: (w?.heightAt?.(sx, sz) ?? 0) + wd + 0.35,
          z: sz,
          vx: (Math.random() - 0.5) * 1.1,
          vy: 2.6 + Math.random() * 1.2,
          vz: (Math.random() - 0.5) * 1.1,
          life: 0.85 + Math.random() * 0.3,
          size: 0.55,
          sizeEnd: 1.65,
          color: STEAM_COL,
          colorEnd: STEAM_END,
          alpha: 0.58,
          alphaEnd: 0,
          glyph: '°~·.',
          drag: 1.2,
          gravity: -0.4,
        });
      }
      w?.destructibles?.strike?.(sx, sz, 3.2, 2.4, { by: 'player', fire: 0.75 });
    }

    // Damage + knockback on boss and skeleton units inside the flame cone (rider is 100% immune)
    this._breathDmgT -= dt;
    if (this._breathDmgT <= 0) {
      this._breathDmgT = 0.16;
      const dmg = RIDE_DRAGON.breathDps * 0.16;
      const cosCut = Math.cos(breathHA);

      const boss = this.game.boss ?? this.game.dragon;
      if (boss && boss !== this && boss.position && boss.isTargetable?.() !== false && boss.state !== 'dead' && boss.state !== 'dying') {
        const dx = boss.position.x - this.position.x;
        const dz = boss.position.z - this.position.z;
        const dist = Math.hypot(dx, dz);
        const bossR = (TUNING.partMult ? 2.4 * BOSS_SCALE : 3.5);
        if (dist > 0.2 && dist <= breathR + bossR && (dx * sinY + dz * cosY) / dist >= cosCut) {
          if (typeof boss.takeHit === 'function') {
            boss.takeHit({ damage: dmg, part: 'body', point: boss.position, dir: { x: sinY, z: cosY }, source: 'dragonBreath' });
          } else {
            boss.takeDamage?.(dmg, { source: 'dragonBreath', point: boss.position });
          }
        }
      }
      const units = this.game.world?.ambience?.skeletons?.units;
      if (Array.isArray(units)) {
        for (let i = 0; i < units.length; i++) {
          const u = units[i];
          if (!u?.alive) continue;
          const dx = u.x - this.position.x;
          const dz = u.z - this.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.1 && dist <= breathR && (dx * sinY + dz * cosY) / dist >= cosCut) {
            u.hp = (u.hp ?? 40) - dmg;
            const nx = dx / dist, nz = dz / dist;
            u.x += nx * 0.45;
            u.z += nz * 0.45;
            if (u.hp <= 0) u.alive = false;
          }
        }
      }
    }
  }

  _clampWorldBounds() {
    const bound = Number.isFinite(this.game.CONFIG?.world?.playerBound)
      ? this.game.CONFIG.world.playerBound
      : RIDE_DRAGON.boundFallback;
    const r = Math.hypot(this.position.x, this.position.z);
    if (r > bound - 2.5) {
      const k = (bound - 2.5) / r;
      this.position.x *= k;
      this.position.z *= k;
    }
  }

  _syncTransform() {
    this.group.rotation.y = this.yaw;
    // Keep simulation y = 0 (terrain elevation is bridged by main.js); Rig applies altitude via s.alt / S.
    this.group.position.y = 0;
  }

  dispose() {
    this._stopBreath();
    this.fx?.reset?.();
    this.batch?.dispose?.();
    this.batch = null;
    if (this.group.parent) this.group.parent.remove(this.group);
    if (this.model?.root) {
      const geos = new Set();
      const mats = new Set();
      this.model.root.traverse((o) => {
        if (o.geometry) geos.add(o.geometry);
        if (o.material && o.material.name !== 'rigidShadowProxy') {
          if (Array.isArray(o.material)) o.material.forEach((m) => m && mats.add(m));
          else mats.add(o.material);
        }
      });
      for (const g of geos) g?.dispose?.();
      for (const m of mats) m?.dispose?.();
      this.model = null;
    }
  }
}
