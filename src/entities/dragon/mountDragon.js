import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, TAU, wrapAngle } from '../../core/math.js';
import { createSurfaceGlyphMaterial, FLAG } from '../../render/materials.js';
import { markCaster } from '../../render/pipeline.js';
import { ellipsoidGeometry, limbGeometry, hornGeometry } from '../../render/glyphGeometry.js';
import { devState } from '../../core/devState.js';

// Sleek, compact Rideable Dragon (obsidian-emerald scales + amber-crimson flame breath).
// Distinct from the giant raid boss: sized ~1.5x the Horse's length so its silhouette reads
// razor-sharp in the micro-glyph renderer, folds its wings tightly on the ground (zero clipping),
// and unfurls into articulated flapping climbs and swept-back banking glides in flight.

export const RIDE_DRAGON = Object.freeze({
  mountRange: 4.2,
  mountTime: 0.45,
  dismountTime: 0.36,
  saddleY: 1.56,
  radius: 0.92,
  groundWalk: 4.6,
  groundRun: 11.2,
  flySpeed: 19.5,
  boostSpeed: 31.0,
  climbSpeed: 12.5,
  descendSpeed: 11.0,
  swoopSpeed: 18.0,
  minAlt: 0.0,
  maxAltOffset: 130,
  turnGround: 2.9,
  turnAir: 1.75,
  breathRange: 19.0,
  breathHalfAngle: 0.36,
  breathDps: 92,
  boundFallback: 320,
});

// High-contrast obsidian-emerald drake palette tuned for crisp micro-glyph edge shading.
const LIT = { key: [-0.45, 0.95, 0.85], envSat: 0.28 };
const SCALE_MAIN = { ...LIT, light: [1.14, 0.72, 0.38, 0.03], strokes: 'axis', strokeEdge: 0.48, ink: [0.10, 0.24, 0.19] };
const SCALE_BELLY = { ...LIT, light: [1.06, 0.76, 0.44, 0.03], strokes: 'axis', strokeEdge: 0.38, ink: [0.17, 0.36, 0.28] };
const WING_SKIN = { ...LIT, light: [0.95, 0.62, 0.36, 0.03], strokes: 'axis', strokeEdge: 0.42, ink: [0.06, 0.15, 0.12] };
const BONE_HORN = { ...LIT, light: [1.08, 0.78, 0.50, 0.03], strokes: 'axis', strokeEdge: 0.46, ink: [0.22, 0.26, 0.24] };
const SPINE_GLOW = { ...LIT, light: [1.55, 1.15, 0.72, 0.12], strokes: 'none', ink: [0.28, 0.92, 0.64] };
const EYE_EMBER = { ...LIT, light: [1.85, 1.25, 0.35, 0.18], strokes: 'none', ink: [1.65, 0.76, 0.16] };

const ell = (rx, ry, rz, w = 16, h = 12) => ellipsoidGeometry(rx, ry, rz, { widthSegs: w, heightSegs: h });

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
    this.wingFold = 1; // 1 = tightly folded on ground, 0 = fully unfurled in flight
    this.breathing = false;
    this.boosting = false;
    this.scale = 1.0;
    this.modeT = 0;
    this._breathFxT = 0;
    this._breathDmgT = 0;
    this._windFxT = 0;
    this._scorchT = 0;
    this._from = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._jawPos = new THREE.Vector3();
    this._mats = [];
    this._geos = [];

    this.group = new THREE.Group();
    this.group.name = 'rideableDragon';
    this.group.rotation.order = 'YXZ';
    this.position = this.group.position;
    this.bodyGroup = new THREE.Group();
    this.bodyGroup.rotation.order = 'YXZ';
    this.group.add(this.bodyGroup);

    this._build();
    this.group.visible = false;
  }

  _mat(spec, opts = {}) {
    const seed = 3.1 + this._mats.length * 1.7;
    const U = this.game.U;
    const m = U
      ? createSurfaceGlyphMaterial(U, { ...spec, wyrm: spec, flag: FLAG.ART, glowMask: 1, seed })
      : new THREE.MeshBasicMaterial({ color: 0x1a3a2f });
    if (opts.doubleSide) m.side = THREE.DoubleSide;
    this._mats.push(m);
    return m;
  }

  _geo(g) {
    if (g?.attributes?.position && !g.attributes.aGUV) {
      const pos = g.attributes.position;
      const uv = g.attributes.uv;
      const arr = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        arr[i * 2] = uv ? uv.getX(i) * 4 : pos.getX(i) * 2;
        arr[i * 2 + 1] = uv ? uv.getY(i) * 4 : pos.getZ(i) * 2;
      }
      g.setAttribute('aGUV', new THREE.BufferAttribute(arr, 2));
    }
    this._geos.push(g);
    return g;
  }

  _build() {
    const mScale = this._mat(SCALE_MAIN);
    const mBelly = this._mat(SCALE_BELLY);
    const mWing = this._mat(WING_SKIN, { doubleSide: true });
    const mHorn = this._mat(BONE_HORN);
    const mSpine = this._mat(SPINE_GLOW);
    const mEye = this._mat(EYE_EMBER);

    // Compact slender torso (~2.3m body, ~1.5x horse length overall with neck & tail)
    const chest = new THREE.Mesh(this._geo(ell(0.46, 0.36, 0.72)), mScale);
    chest.position.set(0, 1.18, 0.28);
    this.bodyGroup.add(chest);

    const belly = new THREE.Mesh(this._geo(ell(0.36, 0.20, 0.92, 12, 8)), mBelly);
    belly.position.set(0, 0.98, 0.02);
    this.bodyGroup.add(belly);

    const pelvis = new THREE.Mesh(this._geo(ell(0.34, 0.30, 0.68)), mScale);
    pelvis.position.set(0, 1.14, -0.58);
    this.bodyGroup.add(pelvis);

    // Subtle saddle cradle between shoulders (keeps rider's fiery halo unmistakably visible)
    const saddle = new THREE.Mesh(this._geo(ell(0.30, 0.07, 0.28, 10, 6)), mHorn);
    saddle.position.set(0, 1.48, 0.08);
    this.bodyGroup.add(saddle);

    // Luminous obsidian-emerald dorsal spine crests
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(this._geo(hornGeometry({ length: 0.22 - i * 0.015, r0: 0.055, r1: 0.01, bend: -0.25 })), mSpine);
      sp.position.set(0, 1.45 - Math.abs(i - 2) * 0.03, 0.56 - i * 0.26);
      sp.rotation.x = Math.PI * 0.38;
      this.bodyGroup.add(sp);
    }

    // Neck + sculpted head + articulated flame jaw + swept horns
    this.neckPivot = new THREE.Group();
    this.neckPivot.position.set(0, 1.24, 0.84);
    this.bodyGroup.add(this.neckPivot);

    const neck = new THREE.Mesh(this._geo(limbGeometry({ length: 0.92, r0: 0.25, r1: 0.16, radial: 10, rings: 5 })), mScale);
    neck.rotation.x = 0.68;
    neck.position.set(0, 0.32, 0.32);
    this.neckPivot.add(neck);

    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.64, 0.64);
    this.neckPivot.add(this.headPivot);

    const skull = new THREE.Mesh(this._geo(ell(0.19, 0.16, 0.36, 12, 8)), mScale);
    skull.position.set(0, 0.04, 0.14);
    this.headPivot.add(skull);

    const snout = new THREE.Mesh(this._geo(ell(0.12, 0.09, 0.28, 10, 6)), mScale);
    snout.position.set(0, 0.01, 0.42);
    this.headPivot.add(snout);

    this.jawPivot = new THREE.Group();
    this.jawPivot.position.set(0, -0.05, 0.12);
    this.headPivot.add(this.jawPivot);
    const jaw = new THREE.Mesh(this._geo(ell(0.11, 0.055, 0.28, 8, 6)), mBelly);
    jaw.position.set(0, -0.03, 0.22);
    this.jawPivot.add(jaw);

    this.jawGlow = new THREE.Mesh(this._geo(ell(0.08, 0.04, 0.12, 6, 4)), mEye);
    this.jawGlow.position.set(0, 0.02, 0.26);
    this.jawGlow.visible = false;
    this.jawPivot.add(this.jawGlow);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(this._geo(ell(0.035, 0.028, 0.04, 6, 4)), mEye);
      eye.position.set(s * 0.14, 0.08, 0.24);
      this.headPivot.add(eye);

      const horn = new THREE.Mesh(this._geo(hornGeometry({ length: 0.46, r0: 0.05, r1: 0.008, bend: 0.35 })), mHorn);
      horn.position.set(s * 0.12, 0.14, -0.04);
      horn.rotation.set(-1.12, s * 0.28, -s * 0.22);
      this.headPivot.add(horn);
    }

    // Tapered articulated tail (2 segments for graceful airborne whip)
    this.tailPivot = new THREE.Group();
    this.tailPivot.position.set(0, 1.12, -1.06);
    this.bodyGroup.add(this.tailPivot);

    const tail1 = new THREE.Mesh(this._geo(limbGeometry({ length: 1.05, r0: 0.20, r1: 0.10, radial: 8, rings: 5 })), mScale);
    tail1.rotation.x = -Math.PI * 0.5;
    tail1.position.set(0, -0.04, -0.52);
    this.tailPivot.add(tail1);

    this.tailTipPivot = new THREE.Group();
    this.tailTipPivot.position.set(0, -0.06, -1.02);
    this.tailPivot.add(this.tailTipPivot);

    const tail2 = new THREE.Mesh(this._geo(limbGeometry({ length: 0.98, r0: 0.10, r1: 0.025, radial: 8, rings: 4 })), mScale);
    tail2.rotation.x = -Math.PI * 0.5;
    tail2.position.set(0, 0, -0.48);
    this.tailTipPivot.add(tail2);

    const fin = new THREE.Mesh(this._geo(ell(0.03, 0.14, 0.28, 6, 4)), mSpine);
    fin.position.set(0, 0.06, -0.92);
    this.tailTipPivot.add(fin);

    // 4 compact limbs (stand firmly on ground, tuck neatly back during flight)
    this.legs = [];
    const legGeo = this._geo(limbGeometry({ length: 0.98, r0: 0.11, r1: 0.055, radial: 8, rings: 4 }));
    const legSpots = [
      [-0.36, 0.98, 0.56, 0],
      [0.36, 0.98, 0.56, Math.PI],
      [-0.32, 0.98, -0.54, Math.PI],
      [0.32, 0.98, -0.54, 0],
    ];
    for (const [lx, ly, lz, ph] of legSpots) {
      const piv = new THREE.Group();
      piv.position.set(lx, ly, lz);
      const mesh = new THREE.Mesh(legGeo, mScale);
      mesh.position.y = -0.46;
      piv.add(mesh);
      const claw = new THREE.Mesh(this._geo(ell(0.065, 0.04, 0.11, 6, 4)), mHorn);
      claw.position.set(0, -0.94, 0.06);
      piv.add(claw);
      this.bodyGroup.add(piv);
      this.legs.push({ piv, ph });
    }

    // Articulated sleek ribbed wings (inner arm -> outer wrist + membrane panels)
    this.wings = [];
    const innerWingShape = new THREE.Shape();
    innerWingShape.moveTo(0, 0);
    innerWingShape.lineTo(1.32, 0.22);
    innerWingShape.lineTo(1.12, -0.86);
    innerWingShape.quadraticCurveTo(0.55, -0.62, 0, -0.78);
    innerWingShape.closePath();
    const innerWingGeo = this._geo(new THREE.ShapeGeometry(innerWingShape, 6));
    innerWingGeo.rotateX(-Math.PI / 2);

    const outerWingShape = new THREE.Shape();
    outerWingShape.moveTo(0, 0.22);
    outerWingShape.lineTo(1.75, 0.34);
    outerWingShape.lineTo(1.22, -0.74);
    outerWingShape.quadraticCurveTo(0.68, -0.58, -0.20, -0.86);
    outerWingShape.closePath();
    const outerWingGeo = this._geo(new THREE.ShapeGeometry(outerWingShape, 6));
    outerWingGeo.rotateX(-Math.PI / 2);

    const sparInnerGeo = this._geo(limbGeometry({ length: 1.38, r0: 0.065, r1: 0.042, radial: 6, rings: 3 }));
    const sparOuterGeo = this._geo(limbGeometry({ length: 1.80, r0: 0.044, r1: 0.018, radial: 6, rings: 3 }));

    for (const side of [-1, 1]) {
      const root = new THREE.Group();
      root.position.set(side * 0.34, 1.34, 0.34);
      root.scale.x = side;
      this.bodyGroup.add(root);

      const spar1 = new THREE.Mesh(sparInnerGeo, mHorn);
      spar1.rotation.z = -Math.PI / 2;
      spar1.position.set(0.68, 0.02, 0.11);
      root.add(spar1);

      const mem1 = new THREE.Mesh(innerWingGeo, mWing);
      root.add(mem1);

      const outer = new THREE.Group();
      outer.position.set(1.32, 0, 0);
      root.add(outer);

      const spar2 = new THREE.Mesh(sparOuterGeo, mHorn);
      spar2.rotation.z = -Math.PI / 2;
      spar2.position.set(0.88, 0.02, 0.26);
      outer.add(spar2);

      const mem2 = new THREE.Mesh(outerWingGeo, mWing);
      outer.add(mem2);

      // Subtle glowing emerald vein ribs along outer membrane
      for (let r = 0; r < 2; r++) {
        const rib = new THREE.Mesh(this._geo(limbGeometry({ length: 0.92 - r * 0.14, r0: 0.018, r1: 0.008, radial: 4, rings: 2 })), mSpine);
        rib.rotation.x = Math.PI * 0.5;
        rib.rotation.z = 0.25 + r * 0.35;
        rib.position.set(0.28 + r * 0.32, 0.02, -0.32);
        outer.add(rib);
      }

      this.wings.push({ root, outer, side });
    }

    // Visual ASCII flame cone attached to jaw (additive amber-crimson core)
    const coneGeo = this._geo(new THREE.ConeGeometry(1.6, 12.5, 10, 4, true));
    coneGeo.rotateX(-Math.PI / 2);
    coneGeo.translate(0, 0, 6.4);
    const coneMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.game.U?.uTime ?? { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vP;
        void main() {
          vUv = uv;
          vP = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vP;
        void main() {
          float k = clamp(1.0 - vP.z / 12.5, 0.0, 1.0);
          float flick = 0.72 + 0.28 * sin(uTime * 34.0 + vP.z * 2.4 + vP.x * 5.0);
          vec3 core = vec3(1.55, 0.92, 0.26);
          vec3 edge = vec3(1.18, 0.22, 0.08);
          vec3 col = mix(edge, core, smoothstep(0.15, 0.85, k)) * flick;
          float a = k * k * 0.72;
          gl_FragColor = vec4(col, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this._mats.push(coneMat);
    this.breathCone = new THREE.Mesh(coneGeo, coneMat);
    this.breathCone.position.set(0, 0, 0.36);
    this.breathCone.visible = false;
    this.headPivot.add(this.breathCone);

    markCaster(this.group);
  }

  get active() {
    return this.enabled && (this.mode === 'ridden' || this.mode === 'mount' || this.mode === 'dismount' || this.mode === 'swoopLand');
  }

  get airborne() {
    return this.alt > 0.35;
  }

  get saddleHeight() {
    return RIDE_DRAGON.saddleY * this.scale;
  }

  setScale(s) {
    const k = clamp(Number(s) || 1.0, 0.7, 2.0);
    this.scale = k;
    this.group.scale.setScalar(k);
  }

  enable(show = true) {
    this.enabled = Boolean(show);
    if (this.enabled) {
      if (!this.group.parent && this.game.scene) this.game.scene.add(this.group);
      this.group.visible = true;
      this.setScale(devState.dragonScale ?? 1.0);
    } else {
      if (this.active) this.forceDismount();
      this.group.visible = false;
      this.breathing = false;
      this.breathCone.visible = false;
      this.jawGlow.visible = false;
    }
  }

  summonNearPlayer() {
    const p = this.player;
    if (!p) return false;
    this.enable(true);
    const yaw = p.yaw ?? 0;
    const x = p.position.x + Math.sin(yaw + 0.9) * 3.1;
    const z = p.position.z + Math.cos(yaw + 0.9) * 3.1;
    this.position.set(x, 0, z);
    this.yaw = yaw;
    this.alt = 0;
    this.vAlt = 0;
    this.speed = 0;
    this.pitch = 0;
    this.bank = 0;
    this.wingFold = 1;
    this.mode = 'idle';
    this.group.visible = true;
    this._syncTransform();
    this.game.events?.emit?.('dragonMount:summon', { x, z });
    return true;
  }

  tryMount() {
    if (!this.enabled || !devState.devUnlocked || !devState.enableDragonMount) return false;
    if (this.mode !== 'idle' || !this.player?.alive) return false;
    const p = this.player;
    if (p.state === 'ride' || p.state === 'fly' || p.state === 'dragonRide') return false;
    const d = Math.hypot(p.position.x - this.position.x, p.position.z - this.position.z);
    if (d > RIDE_DRAGON.mountRange * this.scale) return false;
    this._beginMount();
    return true;
  }

  toggleMount() {
    if (!devState.devUnlocked || !devState.enableDragonMount) return false;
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
    this.game.events?.emit?.('dragonMount:mount', { scale: this.scale });
    this.game.hud?.log?.('Mounted obsidian-emerald drake.', 'system');
  }

  requestDismount() {
    if (this.mode !== 'ridden') return;
    this.breathing = false;
    this.breathCone.visible = false;
    this.jawGlow.visible = false;
    if (this.alt > 0.65) {
      // Graceful swoop-to-land when dismounting mid-air so players never fall glitchily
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
    this.breathing = false;
    this.breathCone.visible = false;
    this.jawGlow.visible = false;
    this.alt = 0;
    this.vAlt = 0;
    this.speed = 0;
    this.pitch = 0;
    this.bank = 0;
    this.mode = 'idle';
    if (this.player?.state === 'dragonRide') {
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
    if (!this.enabled || !devState.devUnlocked || !devState.enableDragonMount) return null;
    if (this.mode !== 'idle' || !this.player?.alive) return null;
    const d = Math.hypot(this.player.position.x - this.position.x, this.player.position.z - this.position.z);
    if (d <= RIDE_DRAGON.mountRange * this.scale) return '[@interact] Mount Drake';
    return null;
  }

  update(dt) {
    if (!this.enabled || !(dt > 0)) return;
    this.setScale(devState.dragonScale ?? 1.0);
    this.time += dt;

    // Auto-disable cleanly if Dev Vault locks or Dragon flag toggles off
    if (!devState.devUnlocked || !devState.enableDragonMount) {
      this.enable(false);
      return;
    }

    const p = this.player;
    const inp = this.game.input;

    if (this.mode === 'mount') {
      this.modeT += dt;
      const k = clamp(this.modeT / RIDE_DRAGON.mountTime, 0, 1);
      const e = 1 - (1 - k) * (1 - k);
      p.position.x = lerp(this._from.x, this.position.x, e);
      p.position.z = lerp(this._from.z, this.position.z, e);
      p.position.y = lerp(this._from.y, this.alt + this.saddleHeight, e);
      p.yaw = dampAngle(p.yaw, this.yaw, 14, dt);
      if (k >= 1) {
        this.mode = 'ridden';
        this.modeT = 0;
      }
    } else if (this.mode === 'dismount') {
      this.modeT += dt;
      const k = clamp(this.modeT / RIDE_DRAGON.dismountTime, 0, 1);
      const sideX = this.position.x + Math.cos(this.yaw) * 1.9 * this.scale;
      const sideZ = this.position.z - Math.sin(this.yaw) * 1.9 * this.scale;
      p.position.x = lerp(this._from.x, sideX, k);
      p.position.z = lerp(this._from.z, sideZ, k);
      p.position.y = lerp(this._from.y, 0, k);
      if (k >= 1) {
        this.mode = 'idle';
        p.position.y = 0;
        p.state = 'idle';
        p.stateT = 0;
        this.game.events?.emit?.('dragonMount:dismount', {});
      }
    } else if (this.mode === 'swoopLand') {
      // Safe aerial swoop straight down to terrain before dismounting
      this.speed = damp(this.speed, RIDE_DRAGON.swoopSpeed * 0.55, 3.5, dt);
      this.alt = Math.max(0, this.alt - Math.max(9.0, this.alt * 2.2) * dt);
      this.pitch = damp(this.pitch, -0.22, 6, dt);
      this.position.x += Math.sin(this.yaw) * this.speed * dt;
      this.position.z += Math.cos(this.yaw) * this.speed * dt;
      this._clampWorldBounds();
      p.position.set(this.position.x, this.alt + this.saddleHeight, this.position.z);
      p.yaw = this.yaw;
      if (this.alt <= 0.05) {
        this.alt = 0;
        this.vAlt = 0;
        this.pitch = 0;
        this.speed = 0;
        this.mode = 'dismount';
        this.modeT = 0;
        this._from.copy(p.position);
      }
    } else if (this.mode === 'ridden') {
      this._tickRidden(dt, inp, p);
    } else {
      // Perched / idling gently on ground with folded wings
      this.speed = damp(this.speed, 0, 5, dt);
      this.alt = damp(this.alt, 0, 8, dt);
      this.pitch = damp(this.pitch, 0, 6, dt);
      this.bank = damp(this.bank, 0, 6, dt);
      this.breathing = false;
    }

    this._animateRig(dt);
    this._syncTransform();
  }

  _tickRidden(dt, inp, p) {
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

    // Climb / descend / smooth terrain auto-landing
    if (ascend) {
      this.vAlt = damp(this.vAlt, RIDE_DRAGON.climbSpeed * (boost ? 1.25 : 1.0), 6.5, dt);
    } else if (descend) {
      this.vAlt = damp(this.vAlt, -RIDE_DRAGON.descendSpeed * (boost ? 1.35 : 1.0), 6.5, dt);
    } else {
      this.vAlt = damp(this.vAlt, 0, 5.5, dt);
    }

    const baseGround = this.game.world?.heightAt?.(this.position.x, this.position.z) ?? 0;
    const maxAlt = Math.max(40, RIDE_DRAGON.maxAltOffset - Math.max(0, baseGround));
    this.alt = clamp(this.alt + this.vAlt * dt, RIDE_DRAGON.minAlt, maxAlt);
    if (this.alt < 0.04 && this.vAlt < 0) {
      this.alt = 0;
      this.vAlt = 0;
    }

    const inAir = this.airborne;
    this.boosting = boost && (inAir || fwdIn > 0.1);
    const mul = devState.speedMul ?? 1.0;

    // Turning & dynamic banking
    const turnRate = (inAir ? RIDE_DRAGON.turnAir : RIDE_DRAGON.turnGround) * (this.boosting ? 0.78 : 1.0);
    if (Math.abs(turnIn) > 0.05) {
      this.yaw = wrapAngle(this.yaw - turnIn * turnRate * dt);
    }
    const wantBank = inAir ? -turnIn * (this.boosting ? 0.56 : 0.40) : -turnIn * 0.08;
    this.bank = damp(this.bank, wantBank, 6.2, dt);

    // Forward/reverse speed
    let targetSpd = 0;
    if (Math.abs(fwdIn) > 0.05) {
      if (inAir) {
        targetSpd = (fwdIn > 0 ? (this.boosting ? RIDE_DRAGON.boostSpeed : RIDE_DRAGON.flySpeed) : -6.5) * Math.abs(fwdIn) * mul;
      } else {
        targetSpd = (fwdIn > 0 ? (this.boosting ? RIDE_DRAGON.groundRun : RIDE_DRAGON.groundWalk + 4.4) : -3.4) * Math.abs(fwdIn) * mul;
      }
    } else if (inAir && this.boosting) {
      targetSpd = RIDE_DRAGON.boostSpeed * 0.78 * mul;
    }
    this.speed = damp(this.speed, targetSpd, inAir ? 3.8 : 6.0, dt);

    // Nose pitch tracks climb / dive smoothly
    const wantPitch = inAir ? clamp(-this.vAlt / 18, -0.45, 0.36) + (this.boosting && this.vAlt < -1 ? 0.12 : 0) : 0;
    this.pitch = damp(this.pitch, wantPitch, 6.0, dt);

    this.position.x += Math.sin(this.yaw) * this.speed * dt;
    this.position.z += Math.cos(this.yaw) * this.speed * dt;
    this._clampWorldBounds();

    // Subtle wind-streak particles during boost / high-speed flight
    if (inAir && this.speed > 14 && this.game.fx?.add?.spawn) {
      this._windFxT -= dt;
      if (this._windFxT <= 0) {
        this._windFxT = this.boosting ? 0.03 : 0.08;
        const side = (Math.random() - 0.5) * 3.4 * this.scale;
        const cx = this.position.x + Math.cos(this.yaw) * side;
        const cz = this.position.z - Math.sin(this.yaw) * side;
        const cy = baseGround + this.alt + 1.2;
        this.game.fx.alpha?.spawn?.(cx, cy, cz, -Math.sin(this.yaw) * 4, 0, -Math.cos(this.yaw) * 4, 0.32, 0.18, 0.65, 0.85, 0.80, 0.35);
      }
    }

    // Dragon Flame Breath (amber-crimson ASCII cone)
    this.breathing = wantBreath;
    this.breathCone.visible = this.breathing;
    this.jawGlow.visible = this.breathing;
    if (this.breathing) {
      this._tickFlameBreath(dt, baseGround);
    }

    // Lock seated player posture between the dragon's shoulders
    p.position.x = this.position.x;
    p.position.z = this.position.z;
    p.position.y = this.alt + this.saddleHeight;
    p.yaw = this.yaw;
  }

  _tickFlameBreath(dt, baseGround) {
    this._fwd.set(Math.sin(this.yaw), -Math.sin(this.pitch) * 0.55, Math.cos(this.yaw)).normalize();
    this._jawPos.set(
      this.position.x + Math.sin(this.yaw) * 1.65 * this.scale,
      baseGround + this.alt + 1.65 * this.scale,
      this.position.z + Math.cos(this.yaw) * 1.65 * this.scale,
    );

    // Emit high-density amber-crimson flame glyphs along cone
    this._breathFxT -= dt;
    if (this._breathFxT <= 0 && this.game.fx?.add?.spawn) {
      this._breathFxT = 0.025;
      for (let i = 0; i < 3; i++) {
        const spread = (Math.random() - 0.5) * 0.42;
        const vx = (this._fwd.x + Math.cos(this.yaw) * spread) * (16 + Math.random() * 8);
        const vy = (this._fwd.y + (Math.random() - 0.5) * 0.16) * 14;
        const vz = (this._fwd.z - Math.sin(this.yaw) * spread) * (16 + Math.random() * 8);
        const hot = Math.random() > 0.45;
        this.game.fx.add.spawn(
          this._jawPos.x, this._jawPos.y, this._jawPos.z,
          vx, vy, vz,
          0.42 + Math.random() * 0.25, 0.22,
          hot ? 1.55 : 1.15, hot ? 0.85 : 0.26, hot ? 0.22 : 0.08, 0.9,
        );
      }
    }

    // Scorch ground or raise water steam wisps under the breath cone
    this._scorchT -= dt;
    if (this._scorchT <= 0) {
      this._scorchT = 0.09;
      const hitDist = clamp(7.5 + this.alt * 0.45, 5, RIDE_DRAGON.breathRange);
      const sx = this.position.x + Math.sin(this.yaw) * hitDist;
      const sz = this.position.z + Math.cos(this.yaw) * hitDist;
      const wd = this.game.world?.waterDepthAt?.(sx, sz) ?? 0;
      if (wd > 0.05) {
        this.game.fx?.alpha?.spawn?.(sx, (this.game.world?.heightAt?.(sx, sz) ?? 0) + wd + 0.35, sz, 0, 2.8, 0, 0.9, 0.55, 0.72, 0.86, 0.90, 0.55);
      } else if (this.alt < 16) {
        this.game.world?.scorch?.stamp?.(sx, sz, 2.4, 0.65);
      }
    }

    // Damage enemies / skeletons / boss inside the flame cone
    this._breathDmgT -= dt;
    if (this._breathDmgT <= 0) {
      this._breathDmgT = 0.16;
      const dmg = RIDE_DRAGON.breathDps * 0.16;
      const range = RIDE_DRAGON.breathRange * Math.max(0.85, this.scale * 0.95);
      const cosCut = Math.cos(RIDE_DRAGON.breathHalfAngle);
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);

      const boss = this.game.boss ?? this.game.dragon;
      if (boss?.alive && boss.position) {
        const dx = boss.position.x - this.position.x;
        const dz = boss.position.z - this.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.2 && dist <= range + 3.5 && (dx * fx + dz * fz) / dist >= cosCut) {
          boss.takeDamage?.(dmg, { source: 'dragonBreath', point: boss.position });
        }
      }
      const units = this.game.world?.ambience?.skeletons?.units;
      if (Array.isArray(units)) {
        for (const u of units) {
          if (!u?.alive) continue;
          const dx = u.x - this.position.x;
          const dz = u.z - this.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.1 && dist <= range && (dx * fx + dz * fz) / dist >= cosCut) {
            u.hp = (u.hp ?? 40) - dmg;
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

  _animateRig(dt) {
    const inAir = this.airborne;
    this.wingFold = damp(this.wingFold, inAir ? 0 : 1, 5.2, dt);

    const flapRate = this.boosting ? 7.8 : this.vAlt > 1.0 ? 6.6 : 4.2;
    if (inAir) this.wingPhase = (this.wingPhase + flapRate * dt) % TAU;
    else this.wingPhase = damp(this.wingPhase, 0, 4, dt);

    const gliding = inAir && this.vAlt < -1.5 && this.boosting;
    const flap = inAir ? (gliding ? 0.12 : Math.sin(this.wingPhase)) : 0;

    // Smart wing folding: tightly tucked on flanks on the ground; wide articulated sweep in flight
    for (const w of this.wings) {
      const foldZ = 1.18;
      const foldY = -1.12;
      const foldOuterZ = -1.65;
      const flyRootZ = flap * 0.62 + (gliding ? -0.18 : 0.08);
      const flyRootY = gliding ? -0.45 : -0.14 - Math.cos(this.wingPhase) * 0.12;
      const flyOuterZ = flap * 0.42 - 0.16;

      w.root.rotation.z = lerp(flyRootZ, foldZ, this.wingFold);
      w.root.rotation.y = lerp(flyRootY, foldY, this.wingFold);
      w.outer.rotation.z = lerp(flyOuterZ, foldOuterZ, this.wingFold);
      w.outer.rotation.y = lerp(gliding ? -0.25 : 0, -0.35, this.wingFold);
    }

    // Legs walk on ground, tuck sleekly under belly in flight
    const gaitPh = this.time * (this.speed > 5 ? 9.5 : 5.5);
    for (const l of this.legs) {
      if (inAir) {
        l.piv.rotation.x = damp(l.piv.rotation.x, -1.18, 6.5, dt);
      } else if (Math.abs(this.speed) > 0.3) {
        l.piv.rotation.x = Math.sin(gaitPh + l.ph) * Math.min(0.55, Math.abs(this.speed) * 0.08);
      } else {
        l.piv.rotation.x = damp(l.piv.rotation.x, 0, 6, dt);
      }
    }

    // Jaw opens smoothly when breathing fire
    this.jawPivot.rotation.x = damp(this.jawPivot.rotation.x, this.breathing ? 0.52 : 0.02, 12, dt);
    this.neckPivot.rotation.x = damp(this.neckPivot.rotation.x, this.breathing ? -0.14 : (inAir ? 0.12 : 0.03 * Math.sin(this.time * 2.0)), 6, dt);

    // Subtle undulating tail
    const whip = Math.sin(this.time * (inAir ? 5.2 : 2.1)) * (inAir ? 0.18 : 0.07);
    this.tailPivot.rotation.y = whip + this.bank * 0.45;
    this.tailTipPivot.rotation.y = Math.sin(this.time * (inAir ? 5.2 : 2.1) - 0.9) * (inAir ? 0.25 : 0.09);
  }

  _syncTransform() {
    this.group.rotation.y = this.yaw;
    this.bodyGroup.rotation.x = this.pitch;
    this.bodyGroup.rotation.z = this.bank;
    // Local y holds altitude relative to terrain; main.js applies world.heightAt(x, z) during render!
    this.group.position.y = this.alt;
  }

  dispose() {
    if (this.group.parent) this.group.parent.remove(this.group);
    for (const g of this._geos) g?.dispose?.();
    for (const m of this._mats) m?.dispose?.();
    this._geos.length = 0;
    this._mats.length = 0;
  }
}
