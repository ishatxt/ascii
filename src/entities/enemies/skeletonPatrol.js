import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSurfaceGlyphMaterial, FLAG } from '../../render/materials.js';
import { mulberry32, range } from '../../core/rng.js';
import { TAU } from '../../core/math.js';
import { RESULT, TELL } from '../../combat/rules.js';

// Roaming armored skeletal warrior patrol for Duskmere Vale (i++ Zone 6 — Haunted Timberline & Dragon's Roost).
// Lightweight procedural geometry with surface-glyph bone/iron shading, telegraph sword swings,
// stagger recoil, radius culling (< 75 m), and kill tracking. Uses only glyph-safe SRC literals.

const BONE_STYLE = {
  color: [0.68, 0.65, 0.56],
  cell: [0.06, 0.08],
  levels: ["'^", "A^", "AA", "8A", "88"],
  glowMask: 1,
  seed: 3.1,
};

const IRON_STYLE = {
  color: [0.28, 0.30, 0.34],
  cell: [0.055, 0.075],
  levels: ["-'", "A-", "A=", "8A", "88"],
  glowMask: 1,
  seed: 7.4,
};

const CULL_DIST = 78;
const AGGRO_DIST = 18;
const SWING_DIST = 2.6;

function buildSkeletonParts() {
  const boneGeo = mergeGeometries([
    new THREE.SphereGeometry(0.14, 8, 7).translate(0, 1.62, 0),            // skull
    new THREE.BoxGeometry(0.11, 0.09, 0.12).translate(0, 1.50, 0.03),     // jaw
    new THREE.CylinderGeometry(0.05, 0.05, 0.22, 5).translate(0, 1.38, 0),// neck/spine
    new THREE.BoxGeometry(0.32, 0.34, 0.18).translate(0, 1.18, 0),        // ribcage
    new THREE.BoxGeometry(0.28, 0.12, 0.16).translate(0, 0.90, 0),        // pelvis
    new THREE.CylinderGeometry(0.045, 0.038, 0.44, 5).translate(-0.09, 0.66, 0), // L femur
    new THREE.CylinderGeometry(0.045, 0.038, 0.44, 5).translate(0.09, 0.66, 0),  // R femur
    new THREE.CylinderGeometry(0.038, 0.032, 0.42, 5).translate(-0.09, 0.24, 0), // L tibia
    new THREE.CylinderGeometry(0.038, 0.032, 0.42, 5).translate(0.09, 0.24, 0),  // R tibia
    new THREE.CylinderGeometry(0.036, 0.030, 0.50, 5).translate(-0.24, 1.14, 0), // L arm
  ]);

  const armorGeo = mergeGeometries([
    new THREE.BoxGeometry(0.18, 0.10, 0.22).translate(-0.21, 1.36, 0),    // L pauldron
    new THREE.BoxGeometry(0.18, 0.10, 0.22).translate(0.21, 1.36, 0),     // R pauldron
    new THREE.BoxGeometry(0.36, 0.22, 0.22).translate(0, 1.24, 0),        // rusted breastband
    new THREE.BoxGeometry(0.08, 0.44, 0.36).translate(-0.30, 1.04, 0.08), // battered shield
  ]);

  // Right sword arm pivoted at shoulder so windup / swing animate cleanly
  const swordGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.036, 0.030, 0.46, 5).rotateX(Math.PI / 2).translate(0, 0, 0.22),
    new THREE.BoxGeometry(0.14, 0.03, 0.04).translate(0, 0, 0.46),        // crossguard
    new THREE.BoxGeometry(0.04, 0.015, 0.92).translate(0, 0, 0.94),       // notched blade
  ]);

  return { boneGeo, armorGeo, swordGeo };
}

export class SkeletonPatrol {
  constructor(center, count = 12) {
    this.center = center;
    this.count = count;
    this.group = new THREE.Group();
    this.group.name = 'skeletonPatrol';
    this.units = [];
    this.ready = false;
    this.killed = 0;
    this._t = 0;
    this._parts = null;
    this._boneMat = null;
    this._ironMat = null;
  }

  setup(game) {
    if (this.ready || !game?.U || !game?.scene) return;
    this.ready = true;
    const U = game.U;
    this._boneMat = createSurfaceGlyphMaterial(U, { ...BONE_STYLE, wyrm: BONE_STYLE, flag: FLAG.ART, glowMask: 1, seed: 3.1 });
    this._ironMat = createSurfaceGlyphMaterial(U, { ...IRON_STYLE, wyrm: IRON_STYLE, flag: FLAG.ART, glowMask: 1, seed: 7.4 });
    this._parts = buildSkeletonParts();

    const rng = mulberry32(0x5ce1e709);
    const C = this.center;
    for (let i = 0; i < this.count; i++) {
      const a = Math.PI * 0.45 + (i / this.count) * Math.PI * 1.15 + range(rng, -0.08, 0.08);
      const rr = (C.r ?? 36) + range(rng, -4.0, 12.0);
      const hx = C.x + Math.cos(a) * rr;
      const hz = C.z + Math.sin(a) * rr;
      const root = new THREE.Group();
      root.position.set(hx, 0, hz);

      const bones = new THREE.Mesh(this._parts.boneGeo, this._boneMat);
      const armor = new THREE.Mesh(this._parts.armorGeo, this._ironMat);
      const armPivot = new THREE.Group();
      armPivot.position.set(0.24, 1.32, 0);
      const sword = new THREE.Mesh(this._parts.swordGeo, this._ironMat);
      armPivot.add(sword);
      root.add(bones, armor, armPivot);
      this.group.add(root);

      this.units.push({
        id: i,
        root,
        armPivot,
        hx,
        hz,
        x: hx,
        z: hz,
        yaw: range(rng, 0, TAU),
        patrolA: range(rng, 0, TAU),
        hp: 75,
        maxHp: 75,
        dead: false,
        state: 'patrol', // patrol | chase | windup | swing | recover | stagger
        timer: 0,
        flinch: 0,
        hitT: 0,
        swung: false,
        phase: rng() * TAU,
      });
    }
    game.scene.add(this.group);
    if (!Array.isArray(game.enemies)) game.enemies = [];
    for (const u of this.units) game.enemies.push(u);
  }

  get aliveCount() {
    let n = 0;
    for (const u of this.units) if (!u.dead) n++;
    return n;
  }

  update(dt, game) {
    if (!this.ready || !game?.player?.position || !(dt > 0)) return;
    this._t += dt;
    const pp = game.player.position;
    const fxA = game.fx?.add;

    // Allow player attacks/spells near a skeleton to deal damage or stagger
    const pAtk = game.player.state === 'attack' || game.player.state === 'heavy' || game.player.state === 'cast';
    const pSwing = pAtk && (game.player.attackHitActive ?? true);

    for (const u of this.units) {
      if (u.dead) continue;
      const dx = pp.x - u.x, dz = pp.z - u.z;
      const dist = Math.hypot(dx, dz);

      if (dist > CULL_DIST) {
        u.root.visible = false;
        continue;
      }
      u.root.visible = true;

      if (u.hitT > 0) u.hitT = Math.max(0, u.hitT - dt);
      if (u.flinch > 0) {
        u.flinch = Math.max(0, u.flinch - dt);
        const fx = u.x - Math.sin(u.yaw) * 0.25 * u.flinch;
        const fz = u.z - Math.cos(u.yaw) * 0.25 * u.flinch;
        const gy = game.world?.heightAt?.(fx, fz) ?? 0;
        u.root.position.set(fx, gy, fz);
        u.armPivot.rotation.x = -0.6;
        continue;
      }

      // Check simple player melee proximity damage when hero swings into a skeleton
      if (pSwing && dist < 3.1 && u.hitT <= 0) {
        u.hitT = 0.42;
        u.hp -= 38;
        u.flinch = 0.32;
        if (fxA) {
          for (let k = 0; k < 5; k++) {
            fxA.spawn({
              x: u.x, y: 1.1 + (k % 2) * 0.3, z: u.z,
              vx: (Math.random() - 0.5) * 3.0, vy: 1.5 + Math.random() * 1.8, vz: (Math.random() - 0.5) * 3.0,
              life: 0.45, size: 0.14, sizeEnd: 0.04, glyph: '*+x',
              color: [0.95, 0.90, 0.72], alpha: 0.9, alphaEnd: 0,
            });
          }
        }
        if (u.hp <= 0) {
          u.dead = true;
          u.root.visible = false;
          this.killed++;
          game.hud?.log?.('Armored skeleton shattered.', 'combat');
          continue;
        }
      }

      // AI state machine: patrol -> chase -> telegraph windup -> swing -> recover
      if (u.state === 'windup') {
        u.timer -= dt;
        u.armPivot.rotation.x = -1.65;
        if (u.timer <= 0) {
          u.state = 'swing';
          u.timer = 0.24;
          u.swung = false;
        }
      } else if (u.state === 'swing') {
        u.timer -= dt;
        const k = 1 - Math.max(0, u.timer / 0.24);
        u.armPivot.rotation.x = -1.65 + k * 2.55;
        if (!u.swung && k > 0.35) {
          u.swung = true;
          if (dist < SWING_DIST + 0.65 && game.player.alive !== false && !game.player.isInvulnerable?.()) {
            const res = game.player.takeHit?.({
              damage: 14,
              tell: TELL.NORMAL,
              blockable: true,
              parryable: true,
              kind: 'slash',
              from: { x: u.x, z: u.z },
            });
            if (res === RESULT.PARRY) {
              u.flinch = 0.8;
              u.state = 'recover';
              u.timer = 0.9;
            }
          }
        }
        if (u.timer <= 0) {
          u.state = 'recover';
          u.timer = 0.72;
        }
      } else if (u.state === 'recover') {
        u.timer -= dt;
        u.armPivot.rotation.x = 0.35;
        if (u.timer <= 0) u.state = 'chase';
      } else if (dist < AGGRO_DIST) {
        u.state = 'chase';
        const targetYaw = Math.atan2(dx, dz);
        u.yaw = targetYaw;
        if (dist > SWING_DIST) {
          const sp = 2.6;
          u.x += (dx / dist) * sp * dt;
          u.z += (dz / dist) * sp * dt;
          u.armPivot.rotation.x = Math.sin(this._t * 6.5 + u.phase) * 0.25;
        } else {
          u.state = 'windup';
          u.timer = 0.56; // clear telegraph windup
        }
      } else {
        u.state = 'patrol';
        u.patrolA += dt * 0.34;
        const tx = u.hx + Math.cos(u.patrolA) * 5.2;
        const tz = u.hz + Math.sin(u.patrolA * 0.8) * 5.2;
        const pdx = tx - u.x, pdz = tz - u.z;
        const pd = Math.hypot(pdx, pdz) || 1;
        u.x += (pdx / pd) * 1.35 * dt;
        u.z += (pdz / pd) * 1.35 * dt;
        u.yaw = Math.atan2(pdx, pdz);
        u.armPivot.rotation.x = Math.sin(this._t * 3.0 + u.phase) * 0.14;
      }

      const bob = Math.abs(Math.sin(this._t * (u.state === 'chase' ? 6.2 : 2.8) + u.phase)) * 0.05;
      const gy = game.world?.heightAt?.(u.x, u.z) ?? 0;
      u.root.position.set(u.x, gy + bob, u.z);
      u.root.rotation.y = u.yaw;
    }
  }
}
