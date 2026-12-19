import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, dampAngle, lerp, smoothstep, TAU, wrapAngle } from '../core/math.js';
import { createSurfaceGlyphMaterial, FLAG } from '../render/materials.js';
import { markCaster } from '../render/pipeline.js';
import { ellipsoidGeometry, limbGeometry, hornGeometry } from '../render/glyphGeometry.js';

// The wizard's owl companion (PROMPT step 3): a fully articulated ASCII owl rendered through the
// surface-glyph material (`FLAG.ART`). It soars and circles beside the hero, banks into turns,
// alternates power downstrokes with glides, swoops to a nearby stone or lantern when the player
// rests (or hovers at the shoulder), startles upward when a heavy spell or lightning erupts, and
// carries two unused hooks for future letter delivery (`setCarryingLetter` / `deliverMessage`).

export const OWL = Object.freeze({
  scale: 1.0,
  followAlt: 3.1, // m: cruise height over the hero
  side: 1.9, // m: lateral orbit around the hero
  perchWait: 3.0, // s the player must stand still before the swoop
  perchRange: 17, // m: how far it looks for a standing stone / lantern to land on
  wakeRange: 5.5, // m: the player this far from the perch calls it back
  startleTime: 1.35, // s of the startled climb
});

const LIT = { key: [-0.5, 0.92, 1.0], envSat: 0.22 };
const PLUME = { ...LIT, light: [0.95, 0.7, 0.44, 0.03], strokes: 'axis', strokeEdge: 0.46, ink: [0.27, 0.185, 0.12] };
const CREAM = { ...LIT, light: [1.02, 0.82, 0.56, 0.03], strokes: 'axis', strokeEdge: 0.4, ink: [0.78, 0.7, 0.56] };
const BEAK = { ...LIT, light: [0.9, 0.68, 0.4, 0.03], strokes: 'axis', strokeEdge: 0.46, ink: [0.2, 0.16, 0.11] };
const EYE = { ...LIT, light: [1.7, 1.15, 0.32, 0.12], strokes: 'none', ink: [1.55, 0.95, 0.16] };
const TALON = { ...LIT, light: [0.9, 0.7, 0.42, 0.02], strokes: 'axis', strokeEdge: 0.44, ink: [0.19, 0.17, 0.14] };

let seed = 0x4f776c31;
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const rr = (a, b) => a + (b - a) * rnd();

const ell = (rx, ry, rz, w = 18, h = 12) => ellipsoidGeometry(rx, ry, rz, { widthSegs: w, heightSegs: h });

function springStep(state, target, stiffness, damping, dt) {
  const acc = (target - state.x) * stiffness - state.v * damping;
  state.v += acc * dt;
  state.x += state.v * dt;
  return state.x;
}

export class OwlCompanion {
  constructor(game) {
    this.game = game;
    this.enabled = !!game.scene;
    this.group = new THREE.Group();
    this.group.name = 'owlCompanion';
    this.group.rotation.order = 'YXZ';
    this.position = this.group.position;
    this.time = 0;
    this.state = 'follow'; // follow | swoop | perch | shoulder | startle
    this.stateT = 0;
    this.stopped = 0;
    this.yaw = 0;
    this._prevYaw = 0;
    this._bank = 0;
    this._pitch = 0;
    this._speed = 0;
    this._flapT = 0;
    this._flapDur = 0.62;
    this._glideT = 0;
    this._power = true;
    this._wingL = 0;
    this._wingR = 0;
    this._outerL = 0;
    this._outerR = 0;
    this._legK = 0; // 0 tucked .. 1 extended
    this._tailSpread = 0;
    this._headYaw = 0;
    this._headPitch = 0;
    this._lookT = 0;
    this._lookYaw = 0;
    this._lookPitch = 0;
    this._featherT = 0;
    this._startleClimb = 0;
    this._prev = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._perch = new THREE.Vector3();
    this._hasPerch = false;
    this._perchCollider = null;
    this._carryingLetter = false;
    this._pendingMessage = null;
    this._bodyGroup = null;
    this._head = null;
    this._wings = [];
    this._tail = null;
    this._tailFeathers = [];
    this._legs = [];
    this._mats = null;

    if (this.enabled) {
      this._build();
      this.game.scene.add(this.group);
      markCaster(this.group);
      this._resetPose();
    }
  }

  // ------------------------------------------------------------------ build
  _build() {
    const U = this.game.U;
    if (!U) { this.enabled = false; return; }
    const mk = (look, s) => createSurfaceGlyphMaterial(U, { ...look, wyrm: look, flag: FLAG.ART, glowMask: 1, seed: s });
    const plume = mk(PLUME, 2.3);
    const cream = mk(CREAM, 5.9);
    const beak = mk(BEAK, 8.1);
    const eye = mk(EYE, 10.7);
    const talon = mk(TALON, 13.3);
    this.plumeMat = plume;
    this.eyeMat = eye;
    this._mats = [plume, cream, beak, eye, talon];

    const body = new THREE.Group();
    this._bodyGroup = body;
    this.group.add(body);

    // body: compact, upright owl barrel with a pale breast and mottled belly
    const torso = mergeGeometries([
      ell(0.15, 0.19, 0.155, 20, 14).translate(0, 0.0, -0.01),
      ell(0.125, 0.15, 0.12, 18, 12).translate(0, 0.05, 0.06),          // breast
      ell(0.115, 0.1, 0.12, 16, 10).translate(0, -0.13, -0.04),          // rump
    ]);
    body.add(new THREE.Mesh(torso, plume));
    const breast = mergeGeometries([
      ell(0.1, 0.13, 0.055, 16, 10).translate(0, 0.01, 0.13),
      ell(0.06, 0.045, 0.04, 12, 8).translate(0.06, -0.055, 0.115),
      ell(0.06, 0.045, 0.04, 12, 8).translate(-0.06, -0.055, 0.115),
      ell(0.05, 0.04, 0.035, 10, 8).translate(0, -0.105, 0.1),
    ]);
    body.add(new THREE.Mesh(breast, cream));

    // ---- head: independent yaw / pitch tracking, ear tufts, facial discs, curved beak, amber eyes
    const head = new THREE.Group();
    head.position.set(0, 0.19, 0.075);
    this._head = head;
    body.add(head);

    const skull = mergeGeometries([
      ell(0.125, 0.115, 0.115, 22, 14),
      ell(0.105, 0.075, 0.065, 18, 10).translate(0, -0.035, 0.075),      // facial disc
      hornGeometry(0.105, 0.032).rotateX(-0.28).rotateZ(0.36).translate(0.098, 0.105, -0.01), // ear tuft R
      hornGeometry(0.105, 0.032).rotateX(-0.28).rotateZ(-0.36).translate(-0.098, 0.105, -0.01), // ear tuft L
    ]);
    head.add(new THREE.Mesh(skull, plume));

    const disc = mergeGeometries([
      ell(0.062, 0.058, 0.03, 16, 10).translate(0.055, 0.005, 0.105),
      ell(0.062, 0.058, 0.03, 16, 10).translate(-0.055, 0.005, 0.105),
      ell(0.028, 0.06, 0.025, 10, 8).translate(0, -0.01, 0.118),         // pale brow bridge
    ]);
    head.add(new THREE.Mesh(disc, cream));

    const beakGeo = mergeGeometries([
      hornGeometry(0.075, 0.032).rotateX(1.95).translate(0, -0.022, 0.135),
    ]);
    head.add(new THREE.Mesh(beakGeo, beak));

    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(ell(0.024, 0.026, 0.02, 14, 10), eye);
      e.position.set(sx * 0.05, 0.02, 0.124);
      head.add(e);
    }

    // ---- wings: shoulder pivot + outer wrist pivot, layered primary feathers
    this._wings = [];
    for (const s of [1, -1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * 0.105, 0.075, 0.02);
      body.add(shoulder);
      const inner = mergeGeometries([
        ell(0.22, 0.032, 0.13, 18, 10).translate(s * 0.2, 0, 0),
        ell(0.15, 0.026, 0.085, 14, 8).translate(s * 0.16, -0.012, 0.075),
        limbGeometry({ length: 0.36, r0: 0.038, r1: 0.02, radial: 10, rings: 6 }).rotateZ(-s * Math.PI / 2).translate(s * 0.17, 0.012, 0.06),
      ]);
      shoulder.add(new THREE.Mesh(inner, plume));
      const wrist = new THREE.Group();
      wrist.position.set(s * 0.36, 0, -0.005);
      shoulder.add(wrist);
      const parts = [];
      for (let i = 0; i < 6; i++) {
        const len = 0.30 - i * 0.022;
        const feather = ell(len * 0.56, 0.018, 0.047, 12, 8)
          .rotateY(s * (0.1 + i * 0.075))
          .translate(s * (len * 0.5 + 0.02), 0, 0.06 - i * 0.052);
        parts.push(feather);
      }
      parts.push(ell(0.16, 0.022, 0.085, 14, 8).translate(s * 0.15, 0, -0.02));
      wrist.add(new THREE.Mesh(mergeGeometries(parts), cream));
      // a second, darker covert row for layered plumage
      const coverts = [];
      for (let i = 0; i < 4; i++) {
        coverts.push(ell(0.12, 0.02, 0.038, 10, 6).rotateY(s * (0.08 + i * 0.1)).translate(s * 0.105, 0.008, 0.055 - i * 0.045));
      }
      wrist.add(new THREE.Mesh(mergeGeometries(coverts), plume));
      this._wings.push({ side: s, shoulder, wrist });
    }

    // ---- fanned tail
    const tail = new THREE.Group();
    tail.position.set(0, -0.07, -0.15);
    this._tail = tail;
    body.add(tail);
    this._tailFeathers = [];
    for (let i = 0; i < 5; i++) {
      const k = i - 2;
      const f = new THREE.Group();
      f.rotation.y = k * 0.19;
      const geo = mergeGeometries([
        ell(0.034, 0.014, 0.19, 10, 6).translate(0, 0, -0.17),
        ell(0.024, 0.013, 0.11, 8, 6).translate(0, 0.006, -0.25),
      ]);
      f.add(new THREE.Mesh(geo, i % 2 ? cream : plume));
      tail.add(f);
      this._tailFeathers.push(f);
    }

    // ---- talons (tuck in flight, reach out to perch)
    this._legs = [];
    for (const s of [1, -1]) {
      const leg = new THREE.Group();
      leg.position.set(s * 0.07, -0.13, 0.03);
      body.add(leg);
      const limb = mergeGeometries([
        limbGeometry({ length: 0.11, r0: 0.022, r1: 0.016, radial: 8, rings: 5 }).translate(0, -0.055, 0),
        ell(0.035, 0.022, 0.045, 10, 8).translate(0, -0.11, 0.015),
      ]);
      leg.add(new THREE.Mesh(limb, talon));
      const toes = [];
      for (const a of [-0.42, 0, 0.42]) {
        toes.push(hornGeometry(0.07, 0.012).rotateX(Math.PI * 0.5).rotateY(a).translate(Math.sin(a) * 0.03, -0.13, 0.045 + Math.cos(a) * 0.025));
      }
      leg.add(new THREE.Mesh(mergeGeometries(toes), talon));
      this._legs.push({ side: s, leg });
    }
  }

  _resetPose() {
    this.state = 'follow';
    this.stateT = 0;
    this.stopped = 0;
    this._bank = 0;
    this._pitch = 0;
    this._speed = 0;
    this._legK = 0;
    this._tailSpread = 0.1;
    this._headYaw = 0;
    this._headPitch = 0;
    this._wingL = this._wingR = 0.15;
    this._outerL = this._outerR = 0;
    const g = this.game;
    const p = g.player?.position;
    this.yaw = g.player?.yaw ?? 0;
    this._prevYaw = this.yaw;
    this.position.set((p?.x ?? 0) + 1.8, OWL.followAlt + 0.3, (p?.z ?? 0) - 1.2);
    this._prev.copy(this.position);
    this.group.visible = true;
    this.group.scale.setScalar(OWL.scale);
  }

  reset() {
    this._hasPerch = false;
    this._perchCollider = null;
    this._startleClimb = 0;
    if (this.enabled) this._resetPose();
  }

  // ------------------------------------------------------------------ future letter hooks
  /** Future hook: the owl carries a letter (a small sealed glyph at its talon). Nothing reads it yet. */
  setCarryingLetter(on = true) {
    this._carryingLetter = !!on;
    return this._carryingLetter;
  }

  /** Future hook: a message for the owl to deliver later. Stored, unused for now. */
  deliverMessage(text = '') {
    this._pendingMessage = String(text ?? '');
    return this._pendingMessage;
  }

  /** Heavy spell / lightning: a quick startled climb and 2-3 drifting feather glyphs. */
  startle(x = null, z = null) {
    if (!this.enabled) return;
    if (this.state === 'startle' && this.stateT < 0.5) return;
    this.state = 'startle';
    this.stateT = 0;
    this._hasPerch = false;
    const bx = x ?? this.position.x, bz = z ?? this.position.z;
    const dx = this.position.x - bx, dz = this.position.z - bz;
    const l = Math.hypot(dx, dz) || 1;
    this._startleClimb = 2.8;
    this._startleDir = { x: dx / l, z: dz / l };
    this._shedFeathers(2 + (rnd() < 0.5 ? 1 : 0));
    this.game.events?.emit?.('owl:startle', { x: this.position.x, z: this.position.z });
  }

  _shedFeathers(n) {
    const fx = this.game.fx?.add;
    if (!fx?.spawn) return;
    const p = this.position;
    for (let i = 0; i < n; i++) {
      fx.spawn({
        x: p.x + rr(-0.16, 0.16), y: p.y + rr(-0.1, 0.14), z: p.z + rr(-0.16, 0.16),
        vx: rr(-0.7, 0.7), vy: rr(0.35, 1.15), vz: rr(-0.7, 0.7),
        life: rr(1.3, 2.2), size: rr(0.22, 0.34), sizeEnd: 0.12,
        glyph: i === 0 ? "'" : '~', color: [1.05, 0.9, 0.68], colorEnd: [0.42, 0.32, 0.2],
        alpha: 0.95, alphaEnd: 0, drag: 2.1, gravity: -0.75, spin: rr(-1.8, 1.8), flicker: 0.2,
      });
    }
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (!this.enabled || !this._bodyGroup) return;
    dt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    if (!(dt > 0)) return;
    const g = this.game;
    this.time += dt;
    this.stateT += dt;
    const t = this.time;
    const pl = g.player;
    const pp = pl?.position;
    const horse = pl?.horse;
    const riding = pl?.state === 'ride' && horse;
    const pvx = riding ? Math.sin(horse.yaw ?? 0) * (horse.speed ?? 0) : (pl?.groundVel?.x ?? 0);
    const pvz = riding ? Math.cos(horse.yaw ?? 0) * (horse.speed ?? 0) : (pl?.groundVel?.z ?? 0);
    const pSpd = Math.hypot(pvx, pvz);
    if (!pp) { this.position.y = OWL.followAlt + Math.sin(t * 0.9) * 0.15; return; }

    // ---- state transitions
    if (this.state === 'follow' || this.state === 'shoulder') {
      if (pSpd < 0.3) this.stopped += dt; else this.stopped = 0;
      if (this.state === 'follow' && this.stopped >= OWL.perchWait) this._beginSwoop(pp);
    } else if (this.state === 'swoop') {
      if (pSpd > 1.6) { this.state = 'follow'; this.stateT = 0; this._hasPerch = false; }
    } else if (this.state === 'perch') {
      if (pSpd > 1.5 || Math.hypot(pp.x - this.position.x, pp.z - this.position.z) > OWL.wakeRange) {
        this.state = 'follow'; this.stateT = 0; this.stopped = 0; this._hasPerch = false;
        this.game.events?.emit?.('owl:takeoff', { x: this.position.x, z: this.position.z });
      }
    } else if (this.state === 'startle') {
      if (this.stateT >= OWL.startleTime) { this.state = 'follow'; this.stateT = 0; this._hasPerch = false; this.stopped = 0; }
    }

    // ---- where it wants to be
    let targetX, targetY, targetZ;
    const orbit = t * 0.55;
    if (this.state === 'perch' && this._hasPerch) {
      targetX = this._perch.x; targetY = this._perch.y; targetZ = this._perch.z;
    } else if (this.state === 'shoulder') {
      const a = (pl?.yaw ?? 0) + 0.9;
      targetX = pp.x + Math.cos(a) * 0.62;
      targetY = 1.74 + Math.sin(t * 2.1) * 0.03;
      targetZ = pp.z - Math.sin(a) * 0.62;
    } else if (this.state === 'swoop' && this._hasPerch) {
      targetX = this._perch.x; targetY = this._perch.y; targetZ = this._perch.z;
    } else if (this.state === 'startle') {
      const d = this._startleDir ?? { x: 0, z: -1 };
      targetX = pp.x + d.x * 2.4 + Math.cos(orbit) * 0.8;
      targetY = OWL.followAlt + 2.6 + this._startleClimb;
      targetZ = pp.z + d.z * 2.4 + Math.sin(orbit) * 0.8;
    } else {
      // soar alongside / overhead, swinging out a little when the hero is at speed
      const r = OWL.side + Math.min(1.4, pSpd * 0.13);
      targetX = pp.x + Math.cos(orbit) * r - pvx * 0.16;
      targetZ = pp.z + Math.sin(orbit) * r - pvz * 0.16;
      targetY = OWL.followAlt + (riding ? 1.3 : 0.25) + Math.sin(orbit * 1.7) * 0.42 + Math.min(0.9, pSpd * 0.06);
    }
    this._target.set(targetX, targetY, targetZ);

    const prevX = this.position.x, prevZ = this.position.z;
    if (this.state === 'perch' && this._hasPerch) {
      this.position.x = damp(this.position.x, targetX, 9, dt);
      this.position.y = damp(this.position.y, targetY, 9, dt);
      this.position.z = damp(this.position.z, targetZ, 9, dt);
      this._speed = damp(this._speed, 0, 8, dt);
    } else {
      const lam = this.state === 'swoop' ? 3.2 : this.state === 'startle' ? 5.5 : 1.75 + Math.min(1.4, pSpd * 0.12);
      this.position.x = damp(this.position.x, targetX, lam, dt);
      this.position.y = damp(this.position.y, targetY, lam * 1.15, dt);
      this.position.z = damp(this.position.z, targetZ, lam, dt);
      const inst = Math.hypot(this.position.x - prevX, this.position.z - prevZ) / dt;
      this._speed = damp(this._speed, inst, 6, dt);
      if (this.state === 'swoop' && Math.hypot(this.position.x - this._perch.x, this.position.z - this._perch.z) < 0.22 && this.stateT > 0.35) {
        this.state = 'perch'; this.stateT = 0;
        this.game.events?.emit?.('owl:perch', { x: this._perch.x, y: this._perch.y, z: this._perch.z });
      }
    }

    // ---- heading & banking
    const vx = this.position.x - prevX, vz = this.position.z - prevZ;
    let wantYaw = this.yaw;
    if (this.state === 'perch' && this._hasPerch) {
      wantYaw = Math.atan2(pp.x - this.position.x, pp.z - this.position.z);
    } else if (this.state === 'shoulder') {
      wantYaw = pl?.yaw ?? this.yaw;
    } else if (Math.hypot(vx, vz) > 0.002) {
      wantYaw = Math.atan2(vx, vz);
    } else if (pSpd > 0.3) {
      wantYaw = Math.atan2(pvx, pvz);
    } else if (pl?.yaw !== undefined) {
      wantYaw = pl.yaw;
    }
    const prevY = this.yaw;
    this.yaw = dampAngle(this.yaw, wantYaw, 5.2, dt);
    const yawRate = wrapAngle(this.yaw - prevY) / dt;
    const bankTarget = clamp(-yawRate * 0.42, -0.65, 0.65) * (this.state === 'perch' ? 0 : clamp(this._speed / 4, 0.2, 1));
    this._bank = damp(this._bank, bankTarget, 5, dt);
    const pitchTarget = this.state === 'perch' ? 0
      : this.state === 'swoop' ? 0.4
      : this.state === 'startle' ? -0.35
      : clamp(this._speed * 0.035, 0, 0.32) - (vz * 0 + 0);
    this._pitch = damp(this._pitch, pitchTarget, 4, dt);

    this.group.position.set(this.position.x, this.position.y, this.position.z);
    this.group.rotation.y = this.yaw;

    // ---- wingbeat: power downstrokes alternate with calm gliding coasts
    this._flapT += dt;
    if (this.state === 'perch') {
      this._power = false;
    } else if (this.state === 'swoop') {
      this._power = true; this._flapDur = 0.36;
    } else if (this.state === 'startle') {
      this._power = true; this._flapDur = 0.22;
    } else {
      if (this._flapT > this._flapDur) {
        this._flapT = 0;
        if (this._power) { this._power = false; this._glideT = rr(0.85, 1.5); this._flapDur = this._glideT; }
        else { this._power = true; this._flapDur = rr(0.5, 0.72); }
      }
    }
    const f = this._flapDur > 0 ? clamp(this._flapT / this._flapDur, 0, 1) : 0;
    let shoulderAngle, outerAngle, bodyBob = 0;
    if (this.state === 'perch') {
      shoulderAngle = 0.98 + Math.sin(t * 1.1) * 0.015; // folded at the sides
      outerAngle = 1.05;
      bodyBob = Math.sin(t * 1.8) * 0.006 + Math.sin(t * 0.7) * 0.004;
    } else if (this.state === 'swoop') {
      const flare = smoothstep(0.3, 1, f);
      shoulderAngle = lerp(-0.25, 0.72, flare) + Math.sin(f * Math.PI) * 0.55;
      outerAngle = lerp(-0.45, 0.55, flare);
      bodyBob = Math.sin(t * 7) * 0.02;
    } else if (this._power) {
      // power stroke: wide downstroke, outer wing folds slightly on the upstroke recovery
      const down = Math.sin(f * Math.PI); // 0..1..0
      shoulderAngle = 0.62 - down * 1.28;
      outerAngle = f < 0.55 ? -0.28 * Math.sin((f / 0.55) * Math.PI) : 0.22 * Math.sin(((f - 0.55) / 0.45) * Math.PI);
      bodyBob = -down * 0.035;
    } else {
      // glide: a shallow dihedral, tiny trim adjustments
      shoulderAngle = 0.16 + Math.sin(t * 1.7) * 0.035;
      outerAngle = -0.06 + Math.sin(t * 2.1 + 0.8) * 0.02;
      bodyBob = Math.sin(t * 1.4) * 0.018;
    }
    this._wingL = damp(this._wingL, shoulderAngle, 18, dt);
    this._wingR = damp(this._wingR, shoulderAngle, 18, dt);
    this._outerL = damp(this._outerL, outerAngle, 16, dt);
    this._outerR = damp(this._outerR, outerAngle, 16, dt);
    for (const w of this._wings) {
      const ang = w.side > 0 ? this._wingR : this._wingL;
      const out = w.side > 0 ? this._outerR : this._outerL;
      // right (+X) lifts with +z; left mirrors
      w.shoulder.rotation.z = w.side > 0 ? ang : -ang;
      w.shoulder.rotation.x = w.side > 0 ? out * 0.25 : out * 0.25;
      w.wrist.rotation.z = w.side > 0 ? out : -out;
      w.wrist.rotation.y = w.side > 0 ? -out * 0.35 : out * 0.35;
    }

    // ---- tail fan & talons
    const spreadTarget = this.state === 'swoop' ? 0.42
      : this.state === 'perch' ? 0.12
      : clamp(0.14 + Math.abs(yawRate) * 0.16 + (this._power ? 0.05 : 0), 0.12, 0.36);
    this._tailSpread = damp(this._tailSpread, spreadTarget, 6, dt);
    if (this._tail) {
      this._tail.rotation.x = this._pitch * 0.6 + (this.state === 'swoop' ? 0.55 : this.state === 'perch' ? -0.5 : 0.08) + Math.sin(t * 2.3) * 0.035;
      this._tail.rotation.z = this._bank * 0.45;
      for (let i = 0; i < this._tailFeathers.length; i++) {
        const k = i - 2;
        this._tailFeathers[i].rotation.y = k * (0.15 + this._tailSpread * 0.62);
        this._tailFeathers[i].rotation.x = Math.abs(k) * this._tailSpread * 0.16 + Math.sin(t * 3.1 + i) * 0.025;
      }
    }
    const legTarget = (this.state === 'swoop' && this.stateT > 0.35) || this.state === 'perch' ? 1 : 0;
    this._legK = damp(this._legK, legTarget, 7, dt);
    for (const L of this._legs) {
      L.leg.rotation.x = lerp(1.05, 0.12, this._legK) + (this.state === 'perch' ? 0 : Math.sin(t * 2.2 + L.side) * 0.03);
      L.leg.rotation.z = L.side * lerp(0.18, 0.04, this._legK);
    }

    // ---- body orientation, breathing & head tracking
    if (this._bodyGroup) {
      this._bodyGroup.position.y = bodyBob + Math.sin(t * 1.6) * 0.004;
      this._bodyGroup.rotation.x = -this._pitch + Math.sin(t * 2.4) * 0.012;
      this._bodyGroup.rotation.z = this._bank;
    }
    if (this._head) {
      // glances at landmarks now and then, otherwise keeps its eyes on the hero
      this._lookT -= dt;
      if (this._lookT <= 0) {
        this._lookT = rr(1.6, 3.8);
        this._lookYaw = rr(-0.75, 0.75);
        this._lookPitch = rr(-0.25, 0.2);
      }
      const dx = pp.x - this.position.x, dz = pp.z - this.position.z;
      const bearing = wrapAngle(Math.atan2(dx, dz) - this.yaw);
      const lookYaw = this.state === 'startle' ? clamp(bearing, -1.2, 1.2) * 0.4 + this._lookYaw * 0.3
        : clamp(bearing, -1.15, 1.15) * 0.82 + this._lookYaw * 0.35;
      const dy = (riding ? 2.2 : 1.2) - this.position.y;
      const lookPitch = clamp(Math.atan2(dy, Math.max(1.2, Math.hypot(dx, dz))), -0.6, 0.55) * 0.8 + this._lookPitch * 0.3;
      this._headYaw = damp(this._headYaw, lookYaw, 4.5, dt);
      this._headPitch = damp(this._headPitch, lookPitch, 4.0, dt);
      this._head.rotation.y = this._headYaw + Math.sin(t * 1.3) * 0.025;
      this._head.rotation.x = this._headPitch + (this.state === 'perch' ? Math.sin(t * 1.8) * 0.02 : 0);
      this._head.rotation.z = -this._bank * 0.35;
    }

    // ---- glowing amber eyes (subtle pulse; brighten during startle or perched watchfulness)
    if (this.eyeMat) {
      const glow = 0.16 + Math.sin(t * 2.2) * 0.03 + (this.state === 'startle' ? 0.35 : this.state === 'perch' ? 0.1 : 0);
      const eu = this.eyeMat.uniforms;
      if (eu?.uInkGlow) eu.uInkGlow.value = glow;
      if (eu?.uGlow) eu.uGlow.value = glow * 0.5;
    }

    this._prevYaw = this.yaw;
    this._prev.set(this.position.x, this.position.y, this.position.z);
  }

  // ------------------------------------------------------------------ perch search
  _beginSwoop(pp) {
    const g = this.game;
    const circles = g.world?.colliders?.circles;
    let best = null, bd = Infinity;
    if (Array.isArray(circles)) {
      for (const c of circles) {
        if (!c || c.soft) continue;
        if (c.tag !== 'stone' && c.tag !== 'lantern') continue;
        if (!(c.r >= 0.5 && c.r <= 1.25)) continue;
        const d = Math.hypot(c.x - pp.x, c.z - pp.z);
        // beside the hero, not right under their feet
        if (d < 2.6 || d > OWL.perchRange || d >= bd) continue;
        bd = d;
        best = c;
      }
    }
    if (best) {
      const h = best.tag === 'lantern' ? 2.32 : (best.tag === 'stone' ? 1.42 : 1.3);
      this._perch.set(best.x, h, best.z);
      this._hasPerch = true;
      this._perchCollider = best;
      this.state = 'swoop';
      this.stateT = 0;
      g.events?.emit?.('owl:swoop', { x: best.x, z: best.z, tag: best.tag });
    } else {
      // no perch in reach: come down and hover close to the shoulder
      this.state = 'shoulder';
      this.stateT = 0;
      this._hasPerch = false;
    }
  }
}
