// Remote multiplayer character rigs, smooth interpolation, mounted horses, and PvP hitboxes.
// Reuses AVADRA's real hero builder (buildHero + HeroAnimator + gear/looks.js) while saving/restoring
// shared per-part ink uniforms so remote rigs never alter the local hero or boss.
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, TAU } from '../core/math.js';
import { markCaster } from '../render/pipeline.js';
import { batchRigid } from '../render/rigidBatch.js';
import { createSurfaceGlyphMaterial } from '../render/materials.js';
import { ellipsoidGeometry, limbGeometry } from '../render/glyphGeometry.js';
import { buildHero, installLean, tintHero, PLAYER_SCALE } from '../entities/player/model.js';
import { getLook, HERO_LOOKS } from '../entities/player/gear/looks.js';
import { HeroAnimator } from '../entities/player/anim.js';
import { LIGHT, HEAVY } from '../entities/player/combat.js';
import { DEFAULT_STANCE_ID, getBreathingStyle, stanceShiftEnvelope } from '../entities/player/breathing.js';

const PART_UNIFORMS = ['uHeroPartInk', 'uHeroPartFill', 'uHeroPartRim'];

function savePartUniforms(U) {
  return PART_UNIFORMS.map((k) => U?.[k]?.value?.map((v) => v.clone()) ?? null);
}

function restorePartUniforms(U, saved) {
  saved.forEach((arr, i) => {
    const dest = U?.[PART_UNIFORMS[i]]?.value;
    if (!arr || !dest) return;
    arr.forEach((v, j) => {
      if (v && dest[j]) dest[j].copy(v);
    });
  });
}

function buildRemoteHorseMesh() {
  const root = new THREE.Group();
  root.name = 'remoteHorse';
  const lit = { key: [-0.5, 0.92, 1.0], envSat: 0.22 };
  const coatMat = createSurfaceGlyphMaterial({ ...lit, light: [1.08, 0.72, 0.34, 0.03], strokes: 'axis', strokeEdge: 0.44, ink: [0.86, 0.88, 0.91] });
  const maneMat = createSurfaceGlyphMaterial({ ...lit, light: [1.12, 0.84, 0.48, 0.04], strokes: 'axis', strokeEdge: 0.32, ink: [0.97, 0.98, 1.0] });
  const tackMat = createSurfaceGlyphMaterial({ ...lit, light: [1.0, 0.76, 0.45, 0.02], strokes: 'axis', strokeEdge: 0.4, ink: [0.16, 0.105, 0.075] });

  const body = new THREE.Mesh(ellipsoidGeometry(0.36, 0.38, 0.95, { widthSegs: 14, heightSegs: 10 }), coatMat);
  body.position.set(0, 1.24, 0);
  root.add(body);

  const neck = new THREE.Mesh(limbGeometry({ length: 0.82, r0: 0.24, r1: 0.16, radial: 10, rings: 5 }), coatMat);
  neck.position.set(0, 1.48, 0.68);
  neck.rotation.x = 0.62;
  root.add(neck);

  const head = new THREE.Mesh(ellipsoidGeometry(0.15, 0.17, 0.34, { widthSegs: 10, heightSegs: 8 }), coatMat);
  head.position.set(0, 1.98, 1.12);
  head.rotation.x = 0.52;
  root.add(head);

  const mane = new THREE.Mesh(ellipsoidGeometry(0.06, 0.42, 0.14, { widthSegs: 8, heightSegs: 6 }), maneMat);
  mane.position.set(0, 1.78, 0.66);
  mane.rotation.x = -0.58;
  root.add(mane);

  const tail = new THREE.Mesh(limbGeometry({ length: 0.86, r0: 0.1, r1: 0.04, radial: 8, rings: 4 }), maneMat);
  tail.position.set(0, 1.32, -0.96);
  tail.rotation.x = -0.35;
  root.add(tail);

  const saddle = new THREE.Mesh(ellipsoidGeometry(0.34, 0.09, 0.32, { widthSegs: 10, heightSegs: 6 }), tackMat);
  saddle.position.set(0, 1.59, -0.02);
  root.add(saddle);

  const legs = [];
  const legGeo = limbGeometry({ length: 1.06, r0: 0.09, r1: 0.055, radial: 8, rings: 4 });
  const spots = [
    [-0.22, 1.1, 0.62, 0],
    [0.22, 1.1, 0.62, Math.PI],
    [-0.22, 1.1, -0.62, Math.PI],
    [0.22, 1.1, -0.62, 0],
  ];
  for (const [lx, ly, lz, phase] of spots) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, ly, lz);
    const mesh = new THREE.Mesh(legGeo, coatMat);
    mesh.position.y = -0.53;
    pivot.add(mesh);
    root.add(pivot);
    legs.push({ pivot, phase });
  }

  markCaster(root);
  root.visible = false;
  return { root, legs, mats: [coatMat, maneMat, tackMat], tail };
}

function buildRemoteDragonMesh() {
  const root = new THREE.Group();
  root.name = 'remoteDragon';
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x171413, roughness: 0.45, metalness: 0.25 });
  const crestMat = new THREE.MeshBasicMaterial({ color: 0xff6820 });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8c38, transparent: true, opacity: 0.62, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

  const body = new THREE.Mesh(ellipsoidGeometry(0.46, 0.36, 1.38, { widthSegs: 12, heightSegs: 8 }), bodyMat);
  body.position.set(0, 1.24, 0);
  root.add(body);
  const neck = new THREE.Mesh(limbGeometry({ length: 1.05, r0: 0.24, r1: 0.16, radial: 8, rings: 4 }), bodyMat);
  neck.position.set(0, 1.48, 1.08);
  neck.rotation.x = 0.88;
  root.add(neck);
  const head = new THREE.Mesh(ellipsoidGeometry(0.22, 0.18, 0.42, { widthSegs: 8, heightSegs: 6 }), bodyMat);
  head.position.set(0, 1.72, 1.72);
  root.add(head);
  const tail = new THREE.Mesh(limbGeometry({ length: 2.1, r0: 0.2, r1: 0.04, radial: 8, rings: 4 }), bodyMat);
  tail.position.set(0, 1.12, -2.15);
  tail.rotation.x = -1.46;
  root.add(tail);
  for (let i = 0; i < 4; i++) {
    const spike = new THREE.Mesh(ellipsoidGeometry(0.05, 0.16, 0.08, { widthSegs: 6, heightSegs: 4 }), crestMat);
    spike.position.set(0, 1.62 - i * 0.04, 0.72 - i * 0.56);
    root.add(spike);
  }
  const makeWing = (side) => {
    const piv = new THREE.Group();
    piv.position.set(side * 0.42, 1.42, 0.22);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.06, 1.15), bodyMat);
    blade.position.set(side * 1.18, 0, -0.18);
    piv.add(blade);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.04, 0.12), crestMat);
    trim.position.set(side * 1.16, 0.03, 0.36);
    piv.add(trim);
    root.add(piv);
    return piv;
  };
  const wingL = makeWing(-1);
  const wingR = makeWing(1);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.95, 5.2, 10, 1, true), flameMat);
  flame.rotation.x = -Math.PI * 0.5;
  flame.position.set(0, 1.66, 4.4);
  flame.visible = false;
  root.add(flame);

  markCaster(root);
  root.visible = false;
  return { root, wingL, wingR, flame, mats: [bodyMat, crestMat, flameMat] };
}

function makeActorProxy(rp) {
  return {
    get position() { return rp.root.position; },
    get yaw() { return rp.yaw; },
    get look() { return rp.charClass; },
    get state() { return rp.animState; },
    get stateT() { return rp.stateT; },
    get animT() { return rp.animT; },
    get time() { return rp.time; },
    get alive() { return rp.alive; },
    get groundVel() { return rp.groundVel; },
    get atk() { return rp.atk; },
    get chargeK() { return rp.chargeK; },
    get releaseK() { return rp.releaseK; },
    get recoil() { return rp.recoil; },
    get guardHold() { return rp.animState === 'block' ? 1 : 0; },
    get hitPush() { return rp.hitT > 0 ? rp.hitT * 2 : 0; },
    get kdProne() { return rp.animState === 'knockdown' || !rp.alive; },
    get deadDown() { return !rp.alive; },
    get downFrom() { return 0; },
    get castId() { return rp.castId; },
    get stanceId() { return rp.stanceId ?? DEFAULT_STANCE_ID; },
    get stanceShiftT() { return rp.stanceShiftT ?? 0; },
    get castForm() { return rp.castForm ?? 0; },
    get rollBack() { return false; },
    get parry() { return false; },
    get deflect() { return null; },
    get flurryAnim() { return null; },
    get plungeAnim() { return null; },
    get blockStunT() { return 0; },
  };
}

export class RemotePlayers {
  constructor(game) {
    this.game = game;
    this.map = new Map(); // id -> remote entry
  }

  get size() {
    return this.map.size;
  }

  get(id) {
    return this.map.get(id) ?? null;
  }

  values() {
    return this.map.values();
  }

  clear() {
    for (const id of [...this.map.keys()]) this.remove(id);
  }

  syncRoster(players, youId) {
    const keep = new Set();
    for (const p of players ?? []) {
      if (!p || p.id === youId) continue;
      keep.add(p.id);
      this.upsert(p);
    }
    for (const id of [...this.map.keys()]) {
      if (!keep.has(id)) this.remove(id);
    }
  }

  upsert(data) {
    if (!data || !data.id) return null;
    let rp = this.map.get(data.id);
    if (!rp) {
      rp = this._createEntry(data);
      this.map.set(data.id, rp);
    } else {
      if (data.name) rp.name = data.name;
      if (data.charClass && data.charClass !== rp.charClass) {
        rp.charClass = data.charClass;
        this._rebuildRig(rp);
      }
      if (typeof data.hp === 'number') rp.hp = data.hp;
      if (typeof data.maxHp === 'number') rp.maxHp = data.maxHp;
      if (typeof data.alive === 'boolean') rp.alive = data.alive;
      if (typeof data.isHost === 'boolean') rp.isHost = data.isHost;
      if (typeof data.ready === 'boolean') rp.ready = data.ready;
      if (typeof data.kills === 'number') rp.kills = data.kills;
      if (typeof data.deaths === 'number') rp.deaths = data.deaths;
      if (typeof data.ping === 'number') rp.ping = data.ping;
      if (typeof data.shieldMs === 'number') rp.shieldT = Math.max(rp.shieldT, data.shieldMs / 1000);
    }
    return rp;
  }

  applyState(msg) {
    let rp = this.map.get(msg.id);
    if (!rp) return;
    rp.netX = Number.isFinite(msg.x) ? msg.x : rp.netX;
    rp.netY = Number.isFinite(msg.y) ? msg.y : rp.netY;
    rp.netZ = Number.isFinite(msg.z) ? msg.z : rp.netZ;
    rp.netYaw = Number.isFinite(msg.yaw) ? msg.yaw : rp.netYaw;
    rp.vx = Number.isFinite(msg.vx) ? msg.vx : 0;
    rp.vz = Number.isFinite(msg.vz) ? msg.vz : 0;
    rp.netTime = performance.now() / 1000;
    if (msg.charClass && msg.charClass !== rp.charClass) {
      rp.charClass = msg.charClass;
      this._rebuildRig(rp);
    }
    if (typeof msg.anim === 'string' && msg.anim !== rp.animState) {
      if (msg.anim === 'attack' || msg.anim === 'heavy') {
        // Keep active attack clip briefly until timer finishes unless moving away.
      } else {
        rp.animState = msg.anim;
        rp.stateT = 0;
      }
    }
    if (typeof msg.hp === 'number') rp.hp = msg.hp;
    if (typeof msg.maxHp === 'number') rp.maxHp = msg.maxHp;
    if (typeof msg.alive === 'boolean') rp.alive = msg.alive;
    if (typeof msg.stanceId === 'string' && msg.stanceId !== rp.stanceId) {
      rp.stanceId = msg.stanceId;
      rp.stanceShiftT = 0.18;
    }
    if (typeof msg.castForm === 'number') rp.castForm = msg.castForm;
    rp.mounted = Boolean(msg.mounted);
    rp.mountType = msg.mountType === 'dragon' ? 'dragon' : msg.mountType === 'horse' ? 'horse' : (msg.mounted ? 'horse' : null);
    rp.mountAlt = Number.isFinite(msg.mountAlt) ? msg.mountAlt : 0;
    rp.mountPitch = Number.isFinite(msg.mountPitch) ? msg.mountPitch : 0;
    rp.mountBank = Number.isFinite(msg.mountBank) ? msg.mountBank : 0;
    rp.mountScale = Number.isFinite(msg.mountScale) ? clamp(msg.mountScale, 0.7, 2.0) : 1;
    rp.wingPhase = Number.isFinite(msg.wingPhase) ? msg.wingPhase : rp.wingPhase;
    rp.breathing = Boolean(msg.breathing);
    rp.horseYaw = Number.isFinite(msg.horseYaw) ? msg.horseYaw : rp.netYaw;
    rp.horseSpeed = Number.isFinite(msg.horseSpeed) ? msg.horseSpeed : 0;

    // Snap immediately on huge teleports (e.g. respawn).
    if (Math.hypot(rp.x - rp.netX, rp.z - rp.netZ) > 16) {
      rp.x = rp.netX;
      rp.y = rp.netY;
      rp.z = rp.netZ;
      rp.yaw = rp.netYaw;
      rp.root.position.set(rp.x, rp.y, rp.z);
    }
  }

  triggerMelee(msg) {
    const rp = this.map.get(msg.id);
    if (!rp) return;
    const isHeavy = msg.kind === 'heavy' || msg.kind === 'cleave' || msg.kind === 'slam' || msg.kind === 'thrust';
    const list = isHeavy ? HEAVY : LIGHT;
    const idx = Math.max(0, Math.min(list.length - 1, (Number(msg.combo) || 1) - 1));
    const def = list[idx] ?? LIGHT[0];
    rp.yaw = Number.isFinite(msg.yaw) ? msg.yaw : rp.yaw;
    rp.animState = isHeavy ? 'heavy' : 'attack';
    rp.stateT = 0;
    rp.chargeK = Number.isFinite(msg.charge) ? msg.charge : 0;
    rp.atk = { def, t: 0, charge: rp.chargeK, hitAt: -1 };
  }

  triggerCast(msg) {
    const rp = this.map.get(msg.id);
    if (!rp) return;
    rp.animState = 'cast';
    rp.castId = msg.spellId ?? 'wandBolt';
    if (typeof msg.stanceId === 'string') rp.stanceId = msg.stanceId;
    if (typeof msg.castForm === 'number') rp.castForm = msg.castForm;
    rp.castT = 0.34;
    rp.stateT = 0;
    rp.yaw = Number.isFinite(msg.yaw) ? msg.yaw : rp.yaw;
  }

  triggerHurt(id, hp, maxHp, killed) {
    const rp = this.map.get(id);
    if (!rp) return;
    if (typeof hp === 'number') rp.hp = hp;
    if (typeof maxHp === 'number') rp.maxHp = maxHp;
    rp.hitT = 0.28;
    rp.recoil = 0.65;
    if (killed) {
      rp.alive = false;
      rp.animState = 'dead';
      rp.stateT = 0;
    }
  }

  triggerRespawn(id, hp, maxHp, shieldMs = 1800) {
    const rp = this.map.get(id);
    if (!rp) return;
    rp.alive = true;
    rp.hp = hp ?? rp.maxHp;
    rp.maxHp = maxHp ?? rp.maxHp;
    rp.animState = 'idle';
    rp.stateT = 0;
    rp.shieldT = Math.max(0, shieldMs / 1000);
    rp.hitT = 0;
    rp.atk = null;
  }

  showSpeech(id, text, dur = 4.2) {
    const rp = this.map.get(id);
    if (!rp) return;
    rp.speechText = String(text ?? '').slice(0, 72);
    rp.speechT = dur;
  }

  getPvpTargets() {
    const out = [];
    for (const rp of this.map.values()) {
      if (!rp.alive) continue;
      out.push({
        id: rp.id,
        name: rp.name,
        x: rp.x,
        y: rp.y,
        z: rp.z,
        r: 0.78,
        h: 2.05,
        shield: rp.shieldT > 0,
      });
    }
    return out;
  }

  remove(id) {
    const rp = this.map.get(id);
    if (!rp) return;
    this.map.delete(id);
    this._disposeRig(rp);
    if (rp.horse) {
      this.game.scene?.remove?.(rp.horse.root);
      rp.horse.root.traverse((o) => { if (o.isMesh) o.geometry?.dispose(); });
      for (const m of rp.horse.mats) m.dispose();
      rp.horse = null;
    }
    if (rp.dragon) {
      this.game.scene?.remove?.(rp.dragon.root);
      rp.dragon.root.traverse((o) => { if (o.isMesh) o.geometry?.dispose(); });
      for (const m of rp.dragon.mats) m.dispose();
      rp.dragon = null;
    }
    this.game.scene?.remove?.(rp.root);
  }

  update(dt) {
    const now = performance.now() / 1000;
    for (const rp of this.map.values()) {
      rp.time += dt;
      rp.stateT += dt;
      rp.animT += dt;
      if (rp.hitT > 0) rp.hitT = Math.max(0, rp.hitT - dt);
      if (rp.recoil > 0) rp.recoil = Math.max(0, rp.recoil - dt * 2.8);
      if (rp.shieldT > 0) rp.shieldT = Math.max(0, rp.shieldT - dt);
      if (rp.speechT > 0) {
        rp.speechT = Math.max(0, rp.speechT - dt);
        if (rp.speechT === 0) rp.speechText = '';
      }

      // Dead-reckoning prediction capped at 120 ms so Wi-Fi hiccups stay smooth.
      const lead = Math.min(0.12, Math.max(0, now - rp.netTime));
      const tx = rp.netX + rp.vx * lead;
      const tz = rp.netZ + rp.vz * lead;
      const prevX = rp.x, prevZ = rp.z;
      rp.x = damp(rp.x, tx, 13, dt);
      rp.y = damp(rp.y, rp.netY, 13, dt);
      rp.z = damp(rp.z, tz, 13, dt);
      rp.yaw = dampAngle(rp.yaw, rp.netYaw, 14, dt);

      const gvx = dt > 0 ? (rp.x - prevX) / dt : 0;
      const gvz = dt > 0 ? (rp.z - prevZ) / dt : 0;
      rp.groundVel.x = damp(rp.groundVel.x, gvx, 14, dt);
      rp.groundVel.z = damp(rp.groundVel.z, gvz, 14, dt);

      rp.root.position.set(rp.x, rp.y, rp.z);
      rp.root.rotation.y = rp.yaw;

      // Finish temporary attack/cast clips cleanly.
      if (rp.atk) {
        rp.atk.t += dt;
        const dur = (rp.atk.def?.windup ?? 0.14) + (rp.atk.def?.active ?? 0.16) + (rp.atk.def?.recovery ?? 0.24);
        if (rp.atk.t >= dur) {
          rp.atk = null;
          if (rp.alive) rp.animState = Math.hypot(rp.groundVel.x, rp.groundVel.z) > 0.35 ? 'run' : 'idle';
        }
      }
      if (rp.castT > 0) {
        rp.castT -= dt;
        if (rp.castT <= 0) {
          rp.castT = 0;
          rp.castId = null;
          if (rp.alive && rp.animState === 'cast') {
            rp.animState = Math.hypot(rp.groundVel.x, rp.groundVel.z) > 0.35 ? 'run' : 'idle';
          }
        }
      }

      if (rp.anim) {
        try { rp.anim.update(dt); } catch { /* ignore headless/incomplete rig */ }
      }

      if (rp.stanceShiftT > 0) rp.stanceShiftT = Math.max(0, rp.stanceShiftT - dt);
      // Material hit-flash, spawn-shield shimmer, and Breathing Style aura shimmer on shift/cast.
      if (rp.rig?.mats) {
        const hitG = rp.hitT > 0 ? clamp(rp.hitT / 0.28, 0, 1) * 0.95 : 0;
        const shieldG = rp.shieldT > 0 ? (0.3 + 0.2 * Math.sin(rp.time * 16)) : 0;
        const stInfo = getBreathingStyle(rp.stanceId);
        const auraG = Math.max(stanceShiftEnvelope(rp.stanceShiftT ?? 0, 0.18) * 0.55, rp.castT > 0 ? 0.35 : 0);
        const glow = Math.max(hitG, shieldG, auraG * 0.65);
        const tr = 1 + auraG * (stInfo.rgb[0] * 0.7 - 0.08);
        const tg = 1 + auraG * (stInfo.rgb[1] * 0.7 - 0.08);
        const tb = 1 + auraG * (stInfo.rgb[2] * 0.7 - 0.08);
        for (const m of rp.rig.mats) {
          const u = m?.uniforms;
          if (u?.uGlow) u.uGlow.value = glow;
          if (u?.uInkGlow) u.uInkGlow.value = shieldG * 0.65 + hitG * 0.45 + auraG * 0.25;
          if (u?.uTint?.value?.setRGB) u.uTint.value.setRGB(Math.max(0.2, tr), Math.max(0.2, tg), Math.max(0.2, tb));
        }
      }

      // Mounted horse visual sync.
      if (rp.horse) {
        rp.horse.root.visible = rp.mounted && rp.mountType !== 'dragon' && rp.alive;
        if (rp.horse.root.visible) {
          rp.horse.root.position.set(rp.x, Math.max(0, rp.y - 1.65), rp.z);
          rp.horse.root.rotation.y = dampAngle(rp.horse.root.rotation.y, rp.horseYaw, 12, dt);
          rp.horsePhase += dt * (2.5 + clamp(rp.horseSpeed / 12, 0, 1.4) * 7.5);
          const amp = clamp(rp.horseSpeed / 10, 0, 0.72);
          for (const L of rp.horse.legs) {
            L.pivot.rotation.x = Math.sin(rp.horsePhase + L.phase) * amp;
          }
          rp.horse.tail.rotation.x = -0.35 - amp * 0.55 + Math.sin(rp.time * 3.5) * 0.08;
        }
      }
      // Cinderwood obsidian-and-ember rideable dragon visual sync.
      if (rp.dragon) {
        const showDragon = rp.mountType === 'dragon' && rp.alive;
        rp.dragon.root.visible = showDragon;
        if (showDragon) {
          const sc = rp.mountScale || 1;
          rp.dragon.root.scale.setScalar(sc);
          rp.dragon.root.position.set(rp.x, Math.max(0, rp.y - 1.97 * sc), rp.z);
          rp.dragon.root.rotation.y = dampAngle(rp.dragon.root.rotation.y, rp.horseYaw, 12, dt);
          rp.dragon.root.rotation.x = damp(rp.dragon.root.rotation.x, rp.mountPitch || 0, 10, dt);
          rp.dragon.root.rotation.z = damp(rp.dragon.root.rotation.z, rp.mountBank, 10, dt);
          const inAir = rp.mountAlt > 0.35;
          const flap = inAir ? Math.sin(rp.wingPhase || rp.time * 5.2) * 0.55 : -1.05;
          rp.dragon.wingL.rotation.z = flap;
          rp.dragon.wingR.rotation.z = -flap;
          rp.dragon.flame.visible = Boolean(rp.breathing);
        }
      }
    }
  }

  _createEntry(data) {
    const rp = {
      id: data.id,
      name: data.name ?? 'Wanderer',
      charClass: HERO_LOOKS[data.charClass] ? data.charClass : 'wizard',
      isHost: Boolean(data.isHost),
      ready: Boolean(data.ready),
      hp: data.hp ?? 100,
      maxHp: data.maxHp ?? 100,
      alive: data.alive !== false,
      kills: data.kills ?? 0,
      deaths: data.deaths ?? 0,
      ping: data.ping ?? 0,
      shieldT: Math.max(0, (data.shieldMs ?? 0) / 1000),
      hitT: 0,
      recoil: 0,
      x: data.x ?? 0,
      y: data.y ?? 0,
      z: data.z ?? 6,
      yaw: data.yaw ?? Math.PI,
      netX: data.x ?? 0,
      netY: data.y ?? 0,
      netZ: data.z ?? 6,
      netYaw: data.yaw ?? Math.PI,
      vx: 0,
      vz: 0,
      netTime: performance.now() / 1000,
      groundVel: { x: 0, z: 0 },
      time: 0,
      stateT: 0,
      animT: 0,
      animState: data.anim ?? 'idle',
      atk: null,
      chargeK: 0,
      releaseK: 0,
      castId: null,
      castT: 0,
      mounted: Boolean(data.mounted),
      mountType: data.mountType ?? null,
      mountAlt: 0,
      mountPitch: 0,
      mountBank: 0,
      mountScale: 1,
      wingPhase: 0,
      breathing: false,
      horseYaw: data.horseYaw ?? Math.PI,
      horseSpeed: data.horseSpeed ?? 0,
      horsePhase: 0,
      speechText: '',
      speechT: 0,
      root: new THREE.Group(),
      rig: null,
      anim: null,
      batch: null,
      horse: null,
      dragon: null,
    };
    rp.root.name = `remotePlayer_${rp.id}`;
    rp.root.position.set(rp.x, rp.y, rp.z);
    rp.root.rotation.y = rp.yaw;
    rp.actor = makeActorProxy(rp);
    if (this.game.scene) {
      this._rebuildRig(rp);
      rp.horse = buildRemoteHorseMesh();
      rp.dragon = buildRemoteDragonMesh();
      this.game.scene.add(rp.horse.root);
      this.game.scene.add(rp.dragon.root);
      this.game.scene.add(rp.root);
    }
    return rp;
  }

  _rebuildRig(rp) {
    if (!this.game.scene || !this.game.U) return;
    this._disposeRig(rp);
    const look = getLook(rp.charClass) ?? HERO_LOOKS.wizard;
    const U = this.game.U;
    const saved = savePartUniforms(U);
    let rig;
    try {
      rig = buildHero(U, look.loadout);
    } finally {
      restorePartUniforms(U, saved);
    }
    tintHero(rig.materials, look.tint);
    installLean(rig.root, PLAYER_SCALE);
    markCaster(rig.root);
    while (rp.root.children.length) rp.root.remove(rp.root.children[0]);
    for (const c of [...rig.root.children]) rp.root.add(c);
    rig.root = rp.root;
    rp.rig = rig;
    rp.anim = new HeroAnimator(rig, rp.actor, null, { freeHand: true });
    rp.batch = batchRigid(U, rp.root);
    rp.root.updateMatrixWorld(true);
  }

  _disposeRig(rp) {
    if (rp.batch) {
      try { rp.batch.dispose(); } catch { /* ignore */ }
      rp.batch = null;
    }
    if (rp.rig) {
      rp.rig.body?.traverse((o) => { if (o.isMesh) o.geometry?.dispose(); });
      for (const m of rp.rig.mats ?? []) m.dispose();
      rp.rig = null;
    }
    rp.anim = null;
  }
}
