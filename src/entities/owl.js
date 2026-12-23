import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, dampAngle, lerp, smoothstep, wrapAngle } from '../core/math.js';
import { createSurfaceGlyphMaterial, FLAG } from '../render/materials.js';
import { markCaster } from '../render/pipeline.js';
import { ellipsoidGeometry, limbGeometry, hornGeometry } from '../render/glyphGeometry.js';
import { isDevFeatureOn } from '../core/devState.js';

// The wizard's owl companion: a clean, high-density articulated 3D ASCII owl rendered through
// the surface-glyph material (`FLAG.ART`). Uses smooth, high-segment sculpted forms, clean
// high-contrast plumage blocking, root-anchored cambered wings with slotted primaries, a 7-feather
// barred fan tail, and proper aerodynamic flight + folded-perch kinematics.

export const OWL = Object.freeze({
  scale: 1.0,
  followAlt: 3.1,   // m: cruise height over the hero
  side: 1.9,        // m: lateral orbit around the hero
  perchWait: 3.0,   // s the player must stand still before the swoop
  perchRange: 17,   // m: how far it looks for a standing stone / lantern to land on
  wakeRange: 5.5,   // m: the player this far from the perch calls it back
  startleTime: 1.35 // s of the startled climb
});

const LIT   = { key: [-0.5, 0.92, 1.0], envSat: 0.22 };
const PLUME = { ...LIT, light: [0.96, 0.73, 0.46, 0.03], strokes: 'axis', strokeEdge: 0.44, ink: [0.32, 0.22, 0.14] };
const DARK  = { ...LIT, light: [0.80, 0.60, 0.40, 0.02], strokes: 'axis', strokeEdge: 0.48, ink: [0.14, 0.095, 0.065] };
const CREAM = { ...LIT, light: [1.05, 0.86, 0.62, 0.03], strokes: 'axis', strokeEdge: 0.38, ink: [0.86, 0.79, 0.66] };
const BEAK  = { ...LIT, light: [0.90, 0.70, 0.44, 0.03], strokes: 'axis', strokeEdge: 0.46, ink: [0.17, 0.14, 0.10] };
const EYE   = { ...LIT, light: [1.75, 1.18, 0.32, 0.14], strokes: 'none', ink: [1.62, 1.0, 0.16] };
const TALON = { ...LIT, light: [0.88, 0.68, 0.42, 0.02], strokes: 'axis', strokeEdge: 0.46, ink: [0.16, 0.14, 0.12] };
const WAX   = { ...LIT, light: [1.15, 0.65, 0.45, 0.04], strokes: 'none', ink: [0.76, 0.15, 0.12] };

let seed = 0x4f776c31;
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const rr = (a, b) => a + (b - a) * rnd();

const ell = (rx, ry, rz, w = 20, h = 14) => ellipsoidGeometry(rx, ry, rz, { widthSegs: w, heightSegs: h });

function addMerged(parent, geos, mat) {
  if (!geos.length) return null;
  const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos);
  const mesh = new THREE.Mesh(merged, mat);
  parent.add(mesh);
  return mesh;
}

// Root-anchored primary feather extending from x = 0 toward s * len
function primaryBlade(s, len, halfWidth, thick) {
  return ell(len * 0.5, thick, halfWidth, 12, 8).translate(s * len * 0.5, 0, 0);
}

// Root-anchored secondary / tail feather extending from z = 0 toward -len
function trailingBlade(len, halfWidth, thick) {
  return ell(halfWidth, thick, len * 0.5, 12, 8).translate(0, 0, -len * 0.5);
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
    this._pitch = 0.24;
    this._speed = 0;
    this._flapT = 0;
    this._flapDur = 0.62;
    this._glideT = 0;
    this._power = true;
    this._wingZ = 0.14;
    this._wingY = 0.12;
    this._wingX = 0;
    this._outerZ = 0;
    this._outerY = 0;
    this._legK = 0; // 0 tucked .. 1 extended
    this._tailSpread = 0.14;
    this._headYaw = 0;
    this._headPitch = 0;
    this._headRoll = 0;
    this._lookT = 0;
    this._lookYaw = 0;
    this._lookPitch = 0;
    this._lookRoll = 0;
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
    this._letterMesh = null;
    this._mats = null;

    this._built = false;
    this.enabled = !!game.scene && isDevFeatureOn('enableOwl');
    if (this.enabled) {
      this._build();
      this._built = true;
      this.game.scene.add(this.group);
      markCaster(this.group);
      this._resetPose();
    } else {
      this.group.visible = false;
    }
  }

  /** Live-toggle the Owl companion from the Dev Vault without reloading. */
  setActive(on) {
    const want = Boolean(on) && !!this.game.scene;
    if (want && !this._built) {
      this._build();
      this._built = true;
      markCaster(this.group);
    }
    this.enabled = want;
    if (want) {
      if (!this.group.parent) this.game.scene.add(this.group);
      this.group.visible = true;
      this._resetPose();
    } else {
      this.group.visible = false;
      if (this.group.parent) this.group.parent.remove(this.group);
      this._carryingLetter = false;
      this._pendingMessage = null;
    }
  }

  // ------------------------------------------------------------------ build
  _build() {
    const U = this.game.U;
    if (!U) { this.enabled = false; return; }
    const mk = (look, s) => createSurfaceGlyphMaterial(U, { ...look, wyrm: look, flag: FLAG.ART, glowMask: 1, seed: s });
    const plume = mk(PLUME, 2.3);
    const dark  = mk(DARK,  4.1);
    const cream = mk(CREAM, 6.1);
    const beak  = mk(BEAK,  8.3);
    const eye   = mk(EYE,  10.7);
    const talon = mk(TALON, 13.7);
    const wax   = mk(WAX,  15.3);

    this.plumeMat = plume;
    this.eyeMat = eye;
    this._mats = [plume, dark, cream, beak, eye, talon, wax];

    const body = new THREE.Group();
    body.rotation.order = 'YXZ';
    this._bodyGroup = body;
    this.group.add(body);

    // ================================================================ 1. SCULPTED TORSO
    // Dense, smooth teardrop raptor body + broad shoulder mantle + clean layered back cape
    const torsoPlume = [
      ell(0.155, 0.215, 0.165, 28, 20).translate(0, 0.0, -0.01),       // main core
      ell(0.148, 0.135, 0.138, 24, 16).translate(0, 0.075, -0.045),    // broad upper mantle
      ell(0.125, 0.125, 0.135, 22, 14).translate(0, -0.135, -0.055),   // tapered rump
      ell(0.132, 0.075, 0.122, 22, 14).translate(0, 0.155, 0.015),     // smooth neck collar
    ];
    // Clean overlapping mantle cape plates along the back (sculpted, no noisy speckles)
    const torsoDark = [
      ell(0.118, 0.085, 0.048, 18, 12).rotateX(0.22).translate(0, 0.045, -0.148),
      ell(0.102, 0.095, 0.044, 18, 12).rotateX(0.18).translate(0, -0.055, -0.152),
    ];
    // Clean, plush snowy-cream breast shield & soft lower belly
    const torsoCream = [
      ell(0.116, 0.152, 0.088, 24, 16).translate(0, 0.022, 0.105),
      ell(0.096, 0.115, 0.072, 20, 14).translate(0, -0.095, 0.088),
      ell(0.076, 0.058, 0.068, 16, 10).translate(0, -0.175, 0.028),
    ];

    addMerged(body, torsoPlume, plume);
    addMerged(body, torsoDark,  dark);
    addMerged(body, torsoCream, cream);

    // ================================================================ 2. ICONIC OWL HEAD
    const head = new THREE.Group();
    head.rotation.order = 'YXZ';
    head.position.set(0, 0.22, 0.065);
    this._head = head;
    body.add(head);

    // Smooth, broad owl cranium + sleek ear tufts
    const skullPlume = [
      ell(0.138, 0.122, 0.128, 28, 20),                                // broad rounded skull
      ell(0.126, 0.088, 0.098, 22, 14).translate(0, -0.028, 0.048),    // full cheek ruff
      ell(0.112, 0.078, 0.096, 20, 12).translate(0, -0.055, -0.042),   // nape
    ];

    // Sculpted dark outer facial rim, fierce V-brow ridge, and dual-layered ear tufts
    const skullDark = [
      // smooth dark face mask backing the cream discs
      ell(0.126, 0.096, 0.036, 24, 14).translate(0, 0.002, 0.096),
      // fierce V-brow sweeping cleanly from nose bridge into ear tufts
      ell(0.062, 0.017, 0.028, 16, 10).rotateZ(0.38).rotateY(-0.22).translate(0.055, 0.054, 0.114),
      ell(0.062, 0.017, 0.028, 16, 10).rotateZ(-0.38).rotateY(0.22).translate(-0.055, 0.054, 0.114),
      // swept great-horned ear tufts (primary + secondary plume per side)
      hornGeometry(0.128, 0.030).rotateX(-0.30).rotateZ(-0.42).translate(0.092, 0.092, 0.004),
      hornGeometry(0.092, 0.022).rotateX(-0.38).rotateZ(-0.56).translate(0.106, 0.076, -0.014),
      hornGeometry(0.128, 0.030).rotateX(-0.30).rotateZ(0.42).translate(-0.092, 0.092, 0.004),
      hornGeometry(0.092, 0.022).rotateX(-0.38).rotateZ(0.56).translate(-0.106, 0.076, -0.014),
    ];

    // Crisp heart-shaped pale facial discs + clean nose bridge
    const skullCream = [
      ell(0.066, 0.064, 0.030, 20, 14).translate(0.056, 0.004, 0.108),
      ell(0.066, 0.064, 0.030, 20, 14).translate(-0.056, 0.004, 0.108),
      ell(0.028, 0.058, 0.028, 14, 10).translate(0, -0.010, 0.122),
      ell(0.048, 0.028, 0.024, 14, 10).translate(0, -0.064, 0.104),
    ];

    addMerged(head, skullPlume, plume);
    addMerged(head, skullDark,  dark);
    addMerged(head, skullCream, cream);

    // Clean hooked raptor beak (upper + lower mandible)
    addMerged(head, [
      hornGeometry(0.080, 0.031).rotateX(2.02).translate(0, -0.016, 0.138),
      hornGeometry(0.042, 0.018).rotateX(1.52).translate(0, -0.036, 0.128),
    ], beak);

    // Clean, large, unmistakable glowing amber eyes (framed cleanly by dark orbital rings)
    for (const sx of [-1, 1]) {
      const ring = new THREE.Mesh(ell(0.034, 0.034, 0.018, 16, 12), dark);
      ring.position.set(sx * 0.054, 0.018, 0.122);
      head.add(ring);

      const iris = new THREE.Mesh(ell(0.026, 0.027, 0.020, 18, 14), eye);
      iris.position.set(sx * 0.054, 0.018, 0.129);
      head.add(iris);
    }

    // ================================================================ 3. ROOT-ANCHORED CAMBERED WINGS
    this._wings = [];
    for (const s of [1, -1]) {
      const shoulder = new THREE.Group();
      shoulder.rotation.order = 'YXZ';
      shoulder.position.set(s * 0.115, 0.072, 0.015);
      body.add(shoulder);

      // Inner wing airfoil + muscular leading-edge spar
      const inPlume = [
        ell(0.205, 0.036, 0.125, 24, 14).translate(s * 0.185, 0.008, 0.005),
        limbGeometry({ length: 0.37, r0: 0.040, r1: 0.024, radial: 12, rings: 8 })
          .rotateZ(-s * Math.PI / 2).translate(s * 0.18, 0.016, 0.076),
      ];
      const inDark = [];
      const inCream = [
        ell(0.195, 0.024, 0.105, 18, 10).translate(s * 0.18, -0.014, 0.005),
      ];

      // 7 dense, root-anchored secondary flight feathers trailing smoothly along -Z
      for (let i = 0; i < 7; i++) {
        const u = i / 6;
        const x = s * (0.045 + u * 0.295);
        const len = 0.255 + Math.sin(u * Math.PI) * 0.045;
        const yaw = s * (0.04 + u * 0.10);
        // main overlapping vane anchored at z = 0.01
        inPlume.push(
          trailingBlade(len, 0.044, 0.015)
            .rotateY(yaw)
            .translate(x, -0.002 - u * 0.003, 0.01)
        );
        // crisp dark trailing edge band
        inDark.push(
          trailingBlade(len * 0.34, 0.038, 0.014)
            .rotateY(yaw)
            .translate(x + Math.sin(yaw) * (-len * 0.66), -0.003 - u * 0.003, 0.01 - Math.cos(yaw) * (len * 0.66))
        );
        // upper covert shingle sealing the leading edge
        inDark.push(
          trailingBlade(0.115, 0.042, 0.017)
            .rotateY(yaw * 0.8)
            .translate(x, 0.022, 0.048)
        );
      }

      addMerged(shoulder, inPlume, plume);
      addMerged(shoulder, inDark,  dark);
      addMerged(shoulder, inCream, cream);

      // Outer wing (wrist -> wingtip): 8 root-anchored graduated primaries (zero gaps, zero poking stubs)
      const wrist = new THREE.Group();
      wrist.rotation.order = 'YXZ';
      wrist.position.set(s * 0.365, 0.006, 0.012);
      shoulder.add(wrist);

      const outPlume = [
        ell(0.135, 0.026, 0.088, 18, 10).translate(s * 0.095, 0.006, 0.004),
      ];
      const outDark = [];
      const outCream = [
        ell(0.125, 0.018, 0.074, 16, 10).translate(s * 0.09, -0.009, 0.0),
      ];

      for (let i = 0; i < 8; i++) {
        const u = i / 7; // 0 = leading edge primary .. 7 = innermost primary
        const len = i === 0 ? 0.42 : (0.46 - Math.abs(i - 1.8) * 0.036);
        // Fan backward cleanly from the wrist joint (root at x = 0)
        const sweep = s * (0.04 + u * 0.78);
        const zRoot = 0.052 - u * 0.082;
        const yRoot = 0.004 - u * 0.004;
        const width = i < 3 ? 0.032 : 0.040; // slotted outer owl primaries

        // inner creamy-buff blade anchored cleanly at the wrist
        (i % 2 === 0 ? outCream : outPlume).push(
          primaryBlade(s, len * 0.78, width, 0.014)
            .rotateY(sweep)
            .translate(0, yRoot, zRoot)
        );
        // dark-tipped outer wingtip extending cleanly along the exact same sweep vector
        const tipDist = len * 0.62;
        const tipX = s * Math.cos(Math.abs(sweep)) * tipDist;
        const tipZ = zRoot - Math.sin(Math.abs(sweep)) * tipDist;
        outDark.push(
          primaryBlade(s, len * 0.42, width * 0.86, 0.013)
            .rotateY(sweep)
            .translate(tipX, yRoot + 0.001, tipZ)
        );
      }

      // Clean primary covert fan over the wrist joint
      for (let i = 0; i < 5; i++) {
        const u = i / 4;
        const sweep = s * (0.04 + u * 0.48);
        outDark.push(
          primaryBlade(s, 0.165 - u * 0.02, 0.034, 0.016)
            .rotateY(sweep)
            .translate(0, 0.018, 0.048 - u * 0.068)
        );
      }

      addMerged(wrist, outPlume, plume);
      addMerged(wrist, outDark,  dark);
      addMerged(wrist, outCream, cream);

      this._wings.push({ side: s, shoulder, wrist });
    }

    // ================================================================ 4. 7-FEATHER BARRED FAN TAIL
    const tail = new THREE.Group();
    tail.rotation.order = 'YXZ';
    tail.position.set(0, -0.115, -0.148);
    this._tail = tail;
    body.add(tail);

    addMerged(tail, [
      ell(0.095, 0.028, 0.095, 16, 10).translate(0, 0.016, -0.052),
    ], plume);
    addMerged(tail, [
      ell(0.082, 0.024, 0.082, 14, 8).translate(0, -0.014, -0.048),
    ], cream);

    this._tailFeathers = [];
    for (let i = 0; i < 7; i++) {
      const k = i - 3; // -3 .. +3
      const f = new THREE.Group();
      const len = 0.27 - Math.abs(k) * 0.014;
      f.rotation.y = k * 0.12;
      addMerged(f, [
        trailingBlade(len, 0.036, 0.012),
      ], i % 2 === 0 ? plume : cream);
      addMerged(f, [
        trailingBlade(0.048, 0.034, 0.013).translate(0, 0.002, -len * 0.72),
      ], dark);
      tail.add(f);
      this._tailFeathers.push(f);
    }

    // ================================================================ 5. FEATHERED LEGS & 4-TOE TALONS
    this._legs = [];
    for (const s of [1, -1]) {
      const leg = new THREE.Group();
      leg.rotation.order = 'YXZ';
      leg.position.set(s * 0.072, -0.145, 0.022);
      body.add(leg);

      // Plush feathered owl thighs & tarsi
      addMerged(leg, [
        ell(0.052, 0.068, 0.054, 14, 10).translate(0, -0.032, 0.004),
        ell(0.036, 0.054, 0.038, 12, 8).translate(0, -0.092, 0.008),
      ], cream);

      // Clean 4-toe raptor talons
      const claws = [
        limbGeometry({ length: 0.046, r0: 0.020, r1: 0.015, radial: 8, rings: 4 }).translate(0, -0.125, 0.012),
        ell(0.028, 0.018, 0.032, 10, 8).translate(0, -0.144, 0.016),
      ];
      for (const a of [-0.46, 0.0, 0.50]) {
        const ang = s * a;
        claws.push(
          hornGeometry(0.064, 0.011)
            .rotateX(Math.PI * 0.58)
            .rotateY(ang)
            .translate(Math.sin(ang) * 0.026, -0.154, 0.036 + Math.cos(ang) * 0.024)
        );
      }
      claws.push(
        hornGeometry(0.054, 0.011).rotateX(-Math.PI * 0.56).translate(0, -0.152, -0.018)
      );
      addMerged(leg, claws, talon);

      // Hidden wax-sealed letter scroll (toggled via setCarryingLetter)
      if (s === 1) {
        const letter = new THREE.Group();
        letter.position.set(0, -0.165, 0.028);
        letter.rotation.set(0.15, 0.28, 0.12);
        addMerged(letter, [
          limbGeometry({ length: 0.135, r0: 0.017, r1: 0.017, radial: 10, rings: 4 }).rotateZ(Math.PI * 0.5),
        ], cream);
        addMerged(letter, [
          ell(0.016, 0.016, 0.012, 10, 6).translate(0, 0.002, 0.016),
        ], wax);
        letter.visible = this._carryingLetter;
        leg.add(letter);
        this._letterMesh = letter;
      }

      this._legs.push({ side: s, leg });
    }
  }

  _resetPose() {
    this.state = 'follow';
    this.stateT = 0;
    this.stopped = 0;
    this._bank = 0;
    this._pitch = 0.26;
    this._speed = 0;
    this._legK = 0;
    this._tailSpread = 0.14;
    this._headYaw = 0;
    this._headPitch = 0;
    this._headRoll = 0;
    this._wingZ = 0.14;
    this._wingY = 0.12;
    this._wingX = 0;
    this._outerZ = 0;
    this._outerY = 0;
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
    this._delivery = null;
    this.setCarryingLetter(false);
    if (this.enabled) this._resetPose();
  }

  /**
   * Dispatch the owl to carry a wax-sealed scroll to a live target position.
   * Flies across the world, flares + sheds 2 feathers on arrival, hovers 2.5 s,
   * drops the scroll, and flies back to the sender.
   */
  startDelivery({ targetFn, returnFn = null, message = '', onArrive = null, onReturned = null, speed = 22 } = {}) {
    if (!this.enabled || typeof targetFn !== 'function') return false;
    this._hasPerch = false;
    this._perchCollider = null;
    this.stopped = 0;
    this.deliverMessage(message);
    this.setCarryingLetter(true);
    this._delivery = {
      targetFn,
      returnFn,
      onArrive,
      onReturned,
      speed: Number.isFinite(speed) && speed > 4 ? speed : 22,
      arrived: false,
      hoverT: 0,
      maxFlight: 20, // safety cap so an owl never flies forever if target disconnects
    };
    this.state = 'deliver';
    this.stateT = 0;
    this._shedFeathers(2);
    this.game.events?.emit?.('owl:deliverStart', { x: this.position.x, z: this.position.z });
    return true;
  }

  // ------------------------------------------------------------------ future letter hooks
  /** Future hook: the owl carries a rolled parchment letter with a crimson wax seal in its talon. */
  setCarryingLetter(on = true) {
    this._carryingLetter = !!on;
    if (this._letterMesh) this._letterMesh.visible = this._carryingLetter;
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
    } else if (this.state === 'deliver') {
      const D = this._delivery;
      if (!D || this.stateT > D.maxFlight) {
        this.setCarryingLetter(false);
        this.state = 'return';
        this.stateT = 0;
      }
    } else if (this.state === 'return') {
      if (!this._delivery || this.stateT > 20) {
        const cb = this._delivery?.onReturned;
        this._delivery = null;
        this.state = 'follow';
        this.stateT = 0;
        this.stopped = 0;
        if (cb) cb();
      }
    }

    // ---- target position
    let targetX, targetY, targetZ;
    const orbit = t * 0.55;
    if (this.state === 'deliver' && this._delivery) {
      const D = this._delivery;
      const dest = D.targetFn?.() ?? pp;
      const hoverSide = Math.sin(t * 2.2) * 0.45;
      targetX = dest.x + 1.0 + hoverSide;
      targetZ = dest.z - 0.8 + Math.cos(t * 1.9) * 0.4;
      const distXZ = Math.hypot(dest.x - this.position.x, dest.z - this.position.z);
      targetY = D.arrived
        ? 2.25 + Math.sin(t * 4.2) * 0.14
        : clamp(OWL.followAlt + Math.min(2.6, distXZ * 0.06), 2.8, 6.0);
    } else if (this.state === 'return' && this._delivery) {
      const home = this._delivery.returnFn?.() ?? pp;
      targetX = home.x + 1.4;
      targetZ = home.z - 1.1;
      const distXZ = Math.hypot(home.x - this.position.x, home.z - this.position.z);
      targetY = clamp(OWL.followAlt + Math.min(2.2, distXZ * 0.05), OWL.followAlt, 5.6);
    } else if (this.state === 'perch' && this._hasPerch) {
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
      const r = OWL.side + Math.min(1.4, pSpd * 0.13);
      targetX = pp.x + Math.cos(orbit) * r - pvx * 0.16;
      targetZ = pp.z + Math.sin(orbit) * r - pvz * 0.16;
      targetY = OWL.followAlt + (riding ? 1.3 : 0.25) + Math.sin(orbit * 1.7) * 0.42 + Math.min(0.9, pSpd * 0.06);
    }
    this._target.set(targetX, targetY, targetZ);

    const prevX = this.position.x, prevYPos = this.position.y, prevZ = this.position.z;
    if (this.state === 'perch' && this._hasPerch) {
      this.position.x = damp(this.position.x, targetX, 9, dt);
      this.position.y = damp(this.position.y, targetY, 9, dt);
      this.position.z = damp(this.position.z, targetZ, 9, dt);
      this._speed = damp(this._speed, 0, 8, dt);
    } else if ((this.state === 'deliver' || this.state === 'return') && this._delivery) {
      const D = this._delivery;
      const dx = targetX - this.position.x;
      const dy = targetY - this.position.y;
      const dz = targetZ - this.position.z;
      const dist = Math.hypot(dx, dy, dz);
      if (this.state === 'deliver' && D.arrived) {
        this.position.x = damp(this.position.x, targetX, 5.5, dt);
        this.position.y = damp(this.position.y, targetY, 5.5, dt);
        this.position.z = damp(this.position.z, targetZ, 5.5, dt);
        this._speed = damp(this._speed, 0.8, 5, dt);
        D.hoverT += dt;
        if (D.hoverT >= 2.5) {
          this.setCarryingLetter(false);
          this.state = 'return';
          this.stateT = 0;
        }
      } else {
        const step = Math.min(dist, D.speed * dt);
        if (dist > 0.001) {
          this.position.x += (dx / dist) * step;
          this.position.y += (dy / dist) * step;
          this.position.z += (dz / dist) * step;
        }
        this._speed = damp(this._speed, step / dt, 8, dt);
        if (this.state === 'deliver' && dist < 1.8) {
          D.arrived = true;
          D.hoverT = 0;
          this._shedFeathers(2);
          this.game.events?.emit?.('owl:deliverArrive', { x: this.position.x, z: this.position.z });
          if (typeof D.onArrive === 'function') D.onArrive();
        } else if (this.state === 'return' && dist < 2.2) {
          const cb = D.onReturned;
          this._delivery = null;
          this.state = 'follow';
          this.stateT = 0;
          this.stopped = 0;
          if (typeof cb === 'function') cb();
        }
      }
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

    // ---- heading, banking & restrained sleek body pitch
    const vx = this.position.x - prevX;
    const vy = (this.position.y - prevYPos) / dt;
    const vz = this.position.z - prevZ;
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
    const bankTarget = clamp(-yawRate * 0.42, -0.62, 0.62) * (this.state === 'perch' ? 0 : clamp(this._speed / 4, 0.2, 1));
    this._bank = damp(this._bank, bankTarget, 5.5, dt);

    const climbBias = clamp(-vy * 0.06, -0.16, 0.16);
    const pitchTarget = this.state === 'perch' ? 0.05
      : this.state === 'shoulder' ? 0.14
      : this.state === 'swoop' ? lerp(0.36, 0.08, smoothstep(0.25, 0.9, this.stateT))
      : this.state === 'startle' ? 0.18
      : clamp(0.26 + this._speed * 0.022 + climbBias, 0.18, 0.42);
    this._pitch = damp(this._pitch, pitchTarget, 5.0, dt);

    this.group.position.set(this.position.x, this.position.y, this.position.z);
    this.group.rotation.y = this.yaw;

    // ---- level-airfoil wingbeat & flush perched wing fold
    this._flapT += dt;
    if (this.state === 'perch') {
      this._power = false;
    } else if (this.state === 'swoop') {
      this._power = true; this._flapDur = 0.36;
    } else if (this.state === 'startle') {
      this._power = true; this._flapDur = 0.22;
    } else if (this.state === 'shoulder') {
      this._power = true; this._flapDur = 0.44;
    } else if (this.state === 'deliver' || this.state === 'return') {
      this._power = true; this._flapDur = this._delivery?.arrived ? 0.30 : 0.26;
    } else {
      if (this._flapT > this._flapDur) {
        this._flapT = 0;
        if (this._power) { this._power = false; this._glideT = rr(0.95, 1.65); this._flapDur = this._glideT; }
        else { this._power = true; this._flapDur = rr(0.52, 0.72); }
      }
    }
    const f = this._flapDur > 0 ? clamp(this._flapT / this._flapDur, 0, 1) : 0;
    let wingZ, wingY, wingX, outerZ, outerY, bodyBob = 0;

    if (this.state === 'perch') {
      // Neatly folded down & swept flush along the flanks
      wingZ = -1.16 + Math.sin(t * 1.2) * 0.012;
      wingY = 0.78;
      wingX = 0.12;
      outerZ = 0.18;
      outerY = 0.34;
      bodyBob = Math.sin(t * 1.8) * 0.005;
    } else if (this.state === 'swoop' || (this.state === 'deliver' && this._delivery?.arrived)) {
      const flare = smoothstep(0.25, 1, f);
      wingZ = lerp(0.22, -0.32, flare) + Math.sin(f * Math.PI) * 0.44;
      wingY = lerp(0.14, -0.10, flare);
      wingX = -this._pitch - 0.24 * flare;
      outerZ = lerp(-0.14, 0.24, flare);
      outerY = 0.06;
      bodyBob = Math.sin(t * 7.2) * 0.02;
    } else if (this._power) {
      // Deep, graceful silent-owl downstroke + flexed wrist recovery
      const down = Math.sin(f * Math.PI);
      const upPhase = f > 0.52 ? Math.sin(((f - 0.52) / 0.48) * Math.PI) : 0;
      wingZ = 0.56 - down * 1.20;
      wingY = 0.12 + upPhase * 0.12;
      // Counter-pitch against body lean so wings slice horizontally through the air
      wingX = -this._pitch * 0.85 + 0.18 * down - 0.12 * upPhase;
      outerZ = f < 0.52 ? -0.22 * Math.sin((f / 0.52) * Math.PI) : 0.30 * upPhase;
      outerY = 0.05 + upPhase * 0.14;
      bodyBob = -down * 0.032;
    } else {
      // Smooth wide soaring glide
      wingZ = 0.12 + Math.sin(t * 1.65) * 0.03;
      wingY = 0.12 + clamp(this._speed * 0.012, 0, 0.10);
      wingX = -this._pitch * 0.85 + Math.sin(t * 1.9) * 0.018;
      outerZ = -0.06 + Math.sin(t * 2.1 + 0.8) * 0.02;
      outerY = 0.04;
      bodyBob = Math.sin(t * 1.45) * 0.016;
    }

    this._wingZ  = damp(this._wingZ,  wingZ,  16, dt);
    this._wingY  = damp(this._wingY,  wingY,  12, dt);
    this._wingX  = damp(this._wingX,  wingX,  14, dt);
    this._outerZ = damp(this._outerZ, outerZ, 15, dt);
    this._outerY = damp(this._outerY, outerY, 12, dt);

    for (const w of this._wings) {
      w.shoulder.rotation.z = w.side * this._wingZ;
      w.shoulder.rotation.y = w.side * this._wingY;
      w.shoulder.rotation.x = this._wingX;
      w.wrist.rotation.z    = w.side * this._outerZ;
      w.wrist.rotation.y    = w.side * this._outerY;
    }

    // ---- 7-feather barred tail fan & feathered talons
    const spreadTarget = this.state === 'swoop' ? 0.46
      : this.state === 'perch' ? 0.06
      : clamp(0.14 + Math.abs(yawRate) * 0.20 + (this._power ? 0.06 : 0), 0.14, 0.38);
    this._tailSpread = damp(this._tailSpread, spreadTarget, 6.5, dt);
    if (this._tail) {
      this._tail.rotation.x = this.state === 'perch' ? -0.92
        : this.state === 'swoop' ? -0.78
        : -this._pitch + 0.04 + Math.sin(t * 2.2) * 0.025;
      this._tail.rotation.z = this._bank * 0.42;
      for (let i = 0; i < this._tailFeathers.length; i++) {
        const k = i - 3;
        this._tailFeathers[i].rotation.y = k * (0.09 + this._tailSpread * 0.36);
        this._tailFeathers[i].rotation.x = Math.abs(k) * this._tailSpread * 0.07 + Math.sin(t * 3.0 + i) * 0.015;
      }
    }

    const legTarget = (this.state === 'swoop' && this.stateT > 0.32) || this.state === 'perch' ? 1 : 0;
    this._legK = damp(this._legK, legTarget, 7.5, dt);
    for (const L of this._legs) {
      const tuckedX = 0.72;
      const perchX = this.state === 'swoop' ? -0.45 : -this._pitch;
      L.leg.rotation.x = lerp(tuckedX, perchX, this._legK) + (this.state === 'perch' ? 0 : Math.sin(t * 2.2 + L.side) * 0.02);
      L.leg.rotation.z = L.side * lerp(0.14, 0.04, this._legK);
    }

    // ---- body orientation & breathing
    const breath = 1 + Math.sin(t * 2.0) * (this.state === 'perch' ? 0.012 : 0.006);
    this._bodyGroup.position.y = bodyBob + Math.sin(t * 1.6) * 0.004;
    this._bodyGroup.rotation.x = this._pitch + Math.sin(t * 2.3) * 0.01;
    this._bodyGroup.rotation.z = this._bank;
    this._bodyGroup.scale.set(breath, 1, breath);

    // ---- stabilized owl head tracking & curious perched tilts
    if (this._head) {
      this._lookT -= dt;
      if (this._lookT <= 0) {
        this._lookT = this.state === 'perch' ? rr(1.3, 3.2) : rr(1.8, 3.8);
        this._lookYaw = rr(-0.78, 0.78);
        this._lookPitch = rr(-0.16, 0.18);
        this._lookRoll = this.state === 'perch' && rnd() < 0.5 ? rr(-0.24, 0.24) : 0;
      }
      const dx = pp.x - this.position.x, dz = pp.z - this.position.z;
      const bearing = wrapAngle(Math.atan2(dx, dz) - this.yaw);
      const lookYaw = this.state === 'startle'
        ? clamp(bearing, -1.2, 1.2) * 0.4 + this._lookYaw * 0.3
        : clamp(bearing, -1.3, 1.3) * 0.84 + this._lookYaw * 0.30;
      const dy = (riding ? 2.15 : 1.35) - this.position.y;
      const gazeDown = clamp(Math.atan2(-dy, Math.max(1.2, Math.hypot(dx, dz))), -0.42, 0.62);
      const lookPitch = gazeDown * 0.78 + this._lookPitch * 0.22 - this._pitch * 0.85;

      const headLam = this.state === 'perch' ? 8.5 : 5.0;
      this._headYaw   = damp(this._headYaw,   lookYaw,   headLam, dt);
      this._headPitch = damp(this._headPitch, lookPitch, 5.0, dt);
      this._headRoll  = damp(this._headRoll,  this._lookRoll - this._bank * 0.5, 5.5, dt);
      this._head.rotation.y = this._headYaw + Math.sin(t * 1.3) * 0.018;
      this._head.rotation.x = this._headPitch + (this.state === 'perch' ? Math.sin(t * 1.8) * 0.014 : 0);
      this._head.rotation.z = this._headRoll;
    }

    // ---- glowing amber eyes
    if (this.eyeMat) {
      const glow = 0.18 + Math.sin(t * 2.2) * 0.03 + (this.state === 'startle' ? 0.36 : this.state === 'perch' ? 0.12 : 0);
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
      this.state = 'shoulder';
      this.stateT = 0;
      this._hasPerch = false;
    }
  }
}
