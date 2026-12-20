import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, dampAngle, lerp, smoothstep, wrapAngle } from '../core/math.js';
import { createSurfaceGlyphMaterial, FLAG } from '../render/materials.js';
import { markCaster } from '../render/pipeline.js';
import { ellipsoidGeometry, limbGeometry, hornGeometry } from '../render/glyphGeometry.js';

// The wizard's owl companion: a high-density, fully articulated 3D ASCII owl rendered through
// the surface-glyph material (`FLAG.ART`). Features layered shingled plumage, 9-material natural
// barring, heart-framed facial discs, blinking amber eyes with obsidian pupils, dynamic ear tufts,
// 19-feather cambered wings with slotted owl primaries and braking alulas, a 9-feather barred fan
// tail, feathered tarsi with 4-toe zygodactyl talons, and a toggleable wax-sealed letter scroll.

export const OWL = Object.freeze({
  scale: 1.0,
  followAlt: 3.1,   // m: cruise height over the hero
  side: 1.9,        // m: lateral orbit around the hero
  perchWait: 3.0,   // s the player must stand still before the swoop
  perchRange: 17,   // m: how far it looks for a standing stone / lantern to land on
  wakeRange: 5.5,   // m: the player this far from the perch calls it back
  startleTime: 1.35 // s of the startled climb
});

const LIT = { key: [-0.5, 0.92, 1.0], envSat: 0.22 };
const PLUME = { ...LIT, light: [0.95, 0.72, 0.46, 0.03], strokes: 'axis', strokeEdge: 0.44, ink: [0.31, 0.21, 0.135] };
const UMBER = { ...LIT, light: [0.82, 0.62, 0.42, 0.02], strokes: 'axis', strokeEdge: 0.48, ink: [0.145, 0.10, 0.07] };
const BUFF  = { ...LIT, light: [1.0,  0.79, 0.52, 0.03], strokes: 'axis', strokeEdge: 0.42, ink: [0.56, 0.42, 0.27] };
const CREAM = { ...LIT, light: [1.04, 0.86, 0.62, 0.03], strokes: 'axis', strokeEdge: 0.38, ink: [0.84, 0.77, 0.64] };
const BEAK  = { ...LIT, light: [0.92, 0.72, 0.44, 0.03], strokes: 'axis', strokeEdge: 0.46, ink: [0.18, 0.15, 0.11] };
const EYE   = { ...LIT, light: [1.75, 1.18, 0.32, 0.14], strokes: 'none', ink: [1.6, 0.98, 0.16] };
const PUPIL = { ...LIT, light: [0.5,  0.42, 0.35, 0.01], strokes: 'none', ink: [0.04, 0.035, 0.04] };
const TALON = { ...LIT, light: [0.9,  0.7,  0.44, 0.02], strokes: 'axis', strokeEdge: 0.46, ink: [0.16, 0.14, 0.12] };
const WAX   = { ...LIT, light: [1.15, 0.65, 0.45, 0.04], strokes: 'none', ink: [0.76, 0.15, 0.12] };

let seed = 0x4f776c31;
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const rr = (a, b) => a + (b - a) * rnd();

const ell = (rx, ry, rz, w = 14, h = 10) => ellipsoidGeometry(rx, ry, rz, { widthSegs: w, heightSegs: h });

function addMerged(parent, geos, mat) {
  if (!geos.length) return null;
  const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos);
  const mesh = new THREE.Mesh(merged, mat);
  parent.add(mesh);
  return mesh;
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
    this._bodyPitch = 0.65;
    this._speed = 0;
    this._flapT = 0;
    this._flapDur = 0.62;
    this._glideT = 0;
    this._power = true;
    this._wingZ = 0.15;
    this._wingY = 0.14;
    this._wingX = 0.05;
    this._outerZ = 0;
    this._outerY = 0;
    this._alula = 0;
    this._legK = 0; // 0 tucked .. 1 extended
    this._tailSpread = 0.14;
    this._headYaw = 0;
    this._headPitch = 0;
    this._headRoll = 0;
    this._lookT = 0;
    this._lookYaw = 0;
    this._lookPitch = 0;
    this._lookRoll = 0;
    this._blinkT = 2.6;
    this._blinkAmt = 0;
    this._tuftTilt = 0;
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
    this._tufts = [];
    this._eyelids = [];
    this._wings = [];
    this._tail = null;
    this._tailFeathers = [];
    this._legs = [];
    this._letterMesh = null;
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
    const umber = mk(UMBER, 3.7);
    const buff  = mk(BUFF,  4.9);
    const cream = mk(CREAM, 6.1);
    const beak  = mk(BEAK,  8.3);
    const eye   = mk(EYE,  10.7);
    const pupil = mk(PUPIL, 12.1);
    const talon = mk(TALON, 13.7);
    const wax   = mk(WAX,  15.3);

    this.plumeMat = plume;
    this.eyeMat = eye;
    this._mats = [plume, umber, buff, cream, beak, eye, pupil, talon, wax];

    const body = new THREE.Group();
    body.rotation.order = 'YXZ';
    this._bodyGroup = body;
    this.group.add(body);

    // ================================================================ 1. TORSO & SHINGLED PLUMAGE
    const torsoPlume = [
      ell(0.152, 0.198, 0.158, 22, 16).translate(0, 0.0, -0.012),       // main core barrel
      ell(0.132, 0.155, 0.13, 18, 12).translate(0, 0.055, 0.052),       // chest keel
      ell(0.138, 0.12, 0.13, 18, 12).translate(0, 0.07, -0.048),        // broad upper mantle
      ell(0.116, 0.105, 0.125, 16, 10).translate(0, -0.13, -0.048),     // tapered rump
      ell(0.088, 0.068, 0.095, 14, 10).translate(0, -0.185, -0.085),    // undertail base
    ];
    const torsoUmber = [];
    const torsoBuff  = [];
    const torsoCream = [
      ell(0.108, 0.138, 0.064, 18, 12).translate(0, 0.015, 0.124),      // plush central breast
      ell(0.088, 0.108, 0.055, 16, 10).translate(0, -0.085, 0.104),     // soft lower belly
      ell(0.072, 0.055, 0.065, 12, 8).translate(0, -0.165, 0.035),      // vent fluff
    ];

    // Dense neck ruff collar (14 overlapping plumes bridging head & shoulders)
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const sx = Math.sin(a), cz = Math.cos(a);
      const front = cz > 0.2;
      const g = ell(0.042, 0.052, 0.026, 8, 6)
        .rotateX(front ? -0.35 : 0.35)
        .rotateY(a)
        .translate(sx * 0.112, 0.145 - Math.abs(sx) * 0.012, cz * 0.102 + 0.015);
      (front ? torsoCream : (i % 2 ? torsoBuff : torsoPlume)).push(g);
    }

    // Shingled dorsal mantle & scapulars (4 staggered rows across back & shoulders)
    const backRows = [
      { y: 0.105, z: -0.132, count: 5, span: 0.115, len: 0.068, w: 0.036, mat: 0 },
      { y: 0.038, z: -0.152, count: 6, span: 0.135, len: 0.076, w: 0.038, mat: 1 },
      { y: -0.035, z: -0.154, count: 5, span: 0.118, len: 0.082, w: 0.038, mat: 2 },
      { y: -0.105, z: -0.145, count: 4, span: 0.088, len: 0.078, w: 0.036, mat: 1 },
    ];
    for (const row of backRows) {
      for (let i = 0; i < row.count; i++) {
        const u = row.count > 1 ? (i / (row.count - 1)) * 2 - 1 : 0;
        const x = u * row.span;
        const curveZ = Math.abs(u) * 0.042;
        const f = ell(row.w, row.len, 0.018, 8, 6)
          .rotateX(0.24)
          .rotateY(-u * 0.58)
          .rotateZ(u * 0.16)
          .translate(x, row.y, row.z + curveZ);
        if (row.mat === 1 && i % 2 === 0) torsoUmber.push(f);
        else if (row.mat === 2 || (row.mat === 0 && i % 2 === 1)) torsoBuff.push(f);
        else torsoPlume.push(f);
      }
    }

    // Layered plush breast tufts + classic owl dark chevron/barring spots
    const breastRows = [
      { y: 0.085, z: 0.152, count: 5, span: 0.088 },
      { y: 0.025, z: 0.168, count: 6, span: 0.105 },
      { y: -0.038, z: 0.158, count: 5, span: 0.095 },
      { y: -0.098, z: 0.134, count: 4, span: 0.075 },
    ];
    for (let r = 0; r < breastRows.length; r++) {
      const row = breastRows[r];
      for (let i = 0; i < row.count; i++) {
        const u = row.count > 1 ? (i / (row.count - 1)) * 2 - 1 : 0;
        const x = u * row.span;
        const zOff = -Math.abs(u) * 0.045;
        // cream down tuft
        torsoCream.push(
          ell(0.034, 0.042, 0.018, 8, 6)
            .rotateX(-0.18)
            .rotateY(u * 0.55)
            .translate(x, row.y, row.z + zOff)
        );
        // umber horizontal/chevron barring fleck sitting just over the tuft
        if ((i + r) % 2 === 0 || Math.abs(u) > 0.65) {
          torsoUmber.push(
            ell(0.022, 0.012, 0.012, 8, 5)
              .rotateY(u * 0.55)
              .rotateZ(u * -0.18)
              .translate(x, row.y - 0.014, row.z + zOff + 0.013)
          );
        } else {
          torsoBuff.push(
            ell(0.024, 0.016, 0.012, 8, 5)
              .rotateY(u * 0.55)
              .translate(x, row.y - 0.01, row.z + zOff + 0.011)
          );
        }
      }
    }

    // Soft buff flank cushions bridging breast and back
    for (const sx of [-1, 1]) {
      torsoBuff.push(
        ell(0.055, 0.105, 0.088, 12, 8).translate(sx * 0.118, -0.025, 0.032),
        ell(0.046, 0.078, 0.072, 10, 8).translate(sx * 0.105, -0.105, 0.018)
      );
    }

    addMerged(body, torsoPlume, plume);
    addMerged(body, torsoUmber, umber);
    addMerged(body, torsoBuff,  buff);
    addMerged(body, torsoCream, cream);

    // ================================================================ 2. HEAD, FACIAL DISCS, EYES & TUFTS
    const head = new THREE.Group();
    head.rotation.order = 'YXZ';
    head.position.set(0, 0.205, 0.068);
    this._head = head;
    body.add(head);

    const skullPlume = [
      ell(0.132, 0.118, 0.122, 24, 16),                                 // plush rounded cranium
      ell(0.118, 0.086, 0.095, 18, 12).translate(0, -0.028, 0.055),     // cheek fullness
      ell(0.108, 0.072, 0.096, 16, 10).translate(0, 0.055, -0.038),     // crown/occiput
      ell(0.092, 0.068, 0.076, 14, 10).translate(0, -0.058, -0.045),    // nape fluff
    ];
    // Crown feather striations
    for (let i = -2; i <= 2; i++) {
      skullPlume.push(
        ell(0.026, 0.022, 0.062, 8, 6)
          .rotateX(0.28)
          .translate(i * 0.032, 0.106 - Math.abs(i) * 0.008, 0.012 - Math.abs(i) * 0.01)
      );
    }

    const skullUmber = [];
    const skullBuff  = [];
    const skullCream = [
      ell(0.068, 0.064, 0.028, 16, 10).translate(0.056, 0.004, 0.108),  // right facial disc
      ell(0.068, 0.064, 0.028, 16, 10).translate(-0.056, 0.004, 0.108), // left facial disc
      ell(0.028, 0.056, 0.028, 12, 8).translate(0, -0.008, 0.122),      // central nose-bridge fluff
      ell(0.044, 0.03, 0.024, 10, 8).translate(0, -0.062, 0.104),       // pale chin bib
    ];

    // Iconic dark-umber heart-shaped facial disc rim + arched V-brow ridges + feathered lores
    for (const sx of [-1, 1]) {
      // 9 feathered scallops tracing the outer facial rim per side
      for (let i = 0; i < 9; i++) {
        const a = -0.95 + (i / 8) * 3.15; // top-inner around outer cheek down to chin
        const rx = sx * (0.058 + Math.cos(a) * 0.068);
        const ry = 0.004 + Math.sin(a) * 0.068;
        const rz = 0.106 - Math.abs(Math.cos(a)) * 0.024;
        skullUmber.push(
          ell(0.022, 0.018, 0.018, 8, 6)
            .rotateZ(sx * a)
            .translate(rx, ry, rz)
        );
        // subtle buff inner halo feather
        skullBuff.push(
          ell(0.02, 0.016, 0.014, 7, 5)
            .translate(sx * (0.056 + Math.cos(a) * 0.055), 0.004 + Math.sin(a) * 0.055, rz + 0.006)
        );
      }
      // Expressive fierce V-brow ridge sweeping from nose bridge toward ear tuft
      skullUmber.push(
        ell(0.052, 0.016, 0.024, 12, 8)
          .rotateZ(sx * 0.42)
          .rotateY(-sx * 0.25)
          .translate(sx * 0.054, 0.052, 0.114),
        // recessed dark orbital ring framing the glowing amber iris
        ell(0.036, 0.036, 0.018, 14, 10).translate(sx * 0.053, 0.018, 0.118)
      );
      // Pale facial bristle tufts (lores) tucked beside the beak
      skullCream.push(
        ell(0.022, 0.028, 0.022, 10, 6)
          .rotateZ(-sx * 0.35)
          .translate(sx * 0.026, -0.02, 0.126)
      );
    }

    addMerged(head, skullPlume, plume);
    addMerged(head, skullUmber, umber);
    addMerged(head, skullBuff,  buff);
    addMerged(head, skullCream, cream);

    // Articulated 3-plume ear tufts (plumicorns) that perk up on perch & sweep back in flight
    this._tufts = [];
    for (const sx of [-1, 1]) {
      const tuft = new THREE.Group();
      tuft.position.set(sx * 0.088, 0.088, 0.025);
      head.add(tuft);
      addMerged(tuft, [
        hornGeometry(0.125, 0.028).rotateX(-0.32).rotateZ(-sx * 0.42).translate(sx * 0.012, 0.028, -0.012),
        hornGeometry(0.088, 0.020).rotateX(-0.42).rotateZ(-sx * 0.56).translate(sx * 0.026, 0.014, -0.024),
      ], umber);
      addMerged(tuft, [
        hornGeometry(0.105, 0.024).rotateX(-0.24).rotateZ(-sx * 0.30).translate(sx * 0.002, 0.024, -0.004),
      ], plume);
      addMerged(tuft, [
        hornGeometry(0.072, 0.018).rotateX(-0.18).rotateZ(-sx * 0.20).translate(-sx * 0.008, 0.016, 0.005),
      ], buff);
      this._tufts.push({ side: sx, group: tuft });
    }

    // Curved hooked raptor beak (upper hooked mandible + lower mandible + cere)
    const beakGeo = [
      hornGeometry(0.078, 0.030).rotateX(2.02).translate(0, -0.016, 0.138),   // hooked upper bill
      hornGeometry(0.042, 0.018).rotateX(1.52).translate(0, -0.036, 0.128),   // tucked lower bill
      ell(0.024, 0.018, 0.022, 10, 8).translate(0, -0.004, 0.132),            // cere bridge
    ];
    addMerged(head, beakGeo, beak);

    // Piercing layered eyes (luminous amber iris + deep obsidian pupil + animated blinking eyelids)
    this._eyelids = [];
    for (const sx of [-1, 1]) {
      const iris = new THREE.Mesh(ell(0.027, 0.028, 0.019, 16, 12), eye);
      iris.position.set(sx * 0.053, 0.018, 0.125);
      head.add(iris);

      const core = new THREE.Mesh(ell(0.015, 0.016, 0.013, 12, 10), pupil);
      core.position.set(sx * 0.053, 0.018, 0.136);
      head.add(core);

      // Upper eyelid hood (pivots downward during blink / focused swoop)
      const lid = new THREE.Group();
      lid.position.set(sx * 0.053, 0.018, 0.125);
      const lidMesh = new THREE.Mesh(
        ell(0.031, 0.016, 0.024, 12, 8).translate(0, 0.022, 0.003),
        plume
      );
      lid.add(lidMesh);
      head.add(lid);
      this._eyelids.push({ side: sx, group: lid, mesh: lidMesh });
    }

    // ================================================================ 3. HIGH-DENSITY 19-FEATHER WINGS
    this._wings = [];
    for (const s of [1, -1]) {
      const shoulder = new THREE.Group();
      shoulder.rotation.order = 'YXZ';
      shoulder.position.set(s * 0.112, 0.068, 0.012);
      body.add(shoulder);

      // Inner wing core: cambered airfoil, muscular leading patagium, and 2 covert tiers + 9 secondaries
      const inPlume = [
        ell(0.21, 0.034, 0.125, 18, 10).translate(s * 0.185, 0.006, 0.005),
        limbGeometry({ length: 0.36, r0: 0.038, r1: 0.022, radial: 10, rings: 6 })
          .rotateZ(-s * Math.PI / 2).translate(s * 0.175, 0.016, 0.072),
      ];
      const inUmber = [];
      const inBuff  = [
        // soft buff underwing lining
        ell(0.195, 0.022, 0.105, 14, 8).translate(s * 0.18, -0.016, 0.005),
      ];
      const inCream = [];

      // 9 overlapping secondary flight feathers trailing off the inner wing
      for (let i = 0; i < 9; i++) {
        const u = i / 8;
        const x = s * (0.045 + u * 0.30);
        const fLen = 0.205 + Math.sin(u * Math.PI) * 0.045;
        const zBack = -0.078 - fLen * 0.36;
        // main secondary vane
        const blade = ell(0.036, 0.013, fLen * 0.56, 8, 6)
          .rotateY(s * (0.06 + u * 0.12))
          .translate(x, -0.004 - u * 0.004, zBack);
        (i % 2 === 0 ? inPlume : inBuff).push(blade);
        // crisp barred dark tip on each secondary
        inUmber.push(
          ell(0.028, 0.012, 0.046, 7, 5)
            .rotateY(s * (0.06 + u * 0.12))
            .translate(x + s * 0.004, -0.005, zBack - fLen * 0.36)
        );
        // fine pale trailing edge highlight
        inCream.push(
          ell(0.022, 0.010, 0.024, 6, 4)
            .rotateY(s * (0.06 + u * 0.12))
            .translate(x + s * 0.005, -0.006, zBack - fLen * 0.51)
        );
      }

      // 2 dense shingled covert rows across the upper inner wing (16 coverts)
      for (let i = 0; i < 8; i++) {
        const u = i / 7;
        const x = s * (0.055 + u * 0.285);
        // median upper coverts
        inPlume.push(
          ell(0.036, 0.016, 0.064, 8, 5)
            .rotateY(s * (0.05 + u * 0.1))
            .translate(x, 0.024, 0.022)
        );
        // greater upper coverts (alternating buff & dark umber bars)
        (i % 2 ? inUmber : inBuff).push(
          ell(0.034, 0.015, 0.076, 8, 5)
            .rotateY(s * (0.06 + u * 0.11))
            .translate(x + s * 0.008, 0.016, -0.048)
        );
      }

      addMerged(shoulder, inPlume, plume);
      addMerged(shoulder, inUmber, umber);
      addMerged(shoulder, inBuff,  buff);
      addMerged(shoulder, inCream, cream);

      // Alula (3-feather thumb tuft at the leading wrist edge; flares during landing swoop)
      const alula = new THREE.Group();
      alula.position.set(s * 0.33, 0.022, 0.088);
      shoulder.add(alula);
      addMerged(alula, [
        ell(0.068, 0.012, 0.020, 8, 5).rotateY(-s * 0.22).translate(s * 0.052, 0.002, 0.01),
        ell(0.052, 0.011, 0.018, 8, 5).rotateY(-s * 0.35).translate(s * 0.038, 0.006, 0.024),
      ], umber);
      addMerged(alula, [
        ell(0.042, 0.010, 0.015, 7, 5).rotateY(-s * 0.14).translate(s * 0.030, 0.008, 0.004),
      ], cream);

      // Outer wing (wrist/hand): 10 graduated slotted primaries + 8 primary coverts + barred tips
      const wrist = new THREE.Group();
      wrist.rotation.order = 'YXZ';
      wrist.position.set(s * 0.355, 0.004, 0.0);
      shoulder.add(wrist);

      const outPlume = [
        ell(0.14, 0.024, 0.082, 14, 8).translate(s * 0.115, 0.004, 0.005), // hand fairing
      ];
      const outUmber = [];
      const outBuff  = [
        ell(0.13, 0.018, 0.072, 12, 8).translate(s * 0.11, -0.01, -0.005), // underhand cover
      ];
      const outCream = [];

      // 10 primary flight feathers (outer 4 separated into slotted silent-flight owl wingtips)
      for (let i = 0; i < 10; i++) {
        const u = i / 9; // 0 = outermost leading primary .. 1 = inner primary
        const len = i === 0 ? 0.39 : (0.43 - Math.abs(i - 2.2) * 0.028);
        const slotSpread = i < 4 ? (3 - i) * 0.022 : 0;
        const yawAngle = s * (0.03 + u * 0.62 - slotSpread * 0.5);
        const reach = len * 0.52 + 0.02;
        const zPos = 0.074 - u * 0.165;
        const yPos = 0.002 - u * 0.006;

        // cream/buff inner vane
        (i % 2 === 0 ? outCream : outBuff).push(
          ell(len * 0.54, 0.013, 0.033 - (i < 4 ? 0.005 : 0), 10, 6)
            .rotateY(yawAngle)
            .translate(s * reach, yPos, zPos)
        );
        // dark umber barred wingtip & leading comb
        outUmber.push(
          ell(len * 0.24, 0.012, 0.026, 8, 5)
            .rotateY(yawAngle)
            .translate(s * (reach + len * 0.34), yPos + 0.002, zPos - Math.sin(Math.abs(yawAngle)) * len * 0.34),
          ell(len * 0.14, 0.013, 0.028, 7, 5)
            .rotateY(yawAngle)
            .translate(s * (reach + len * 0.04), yPos + 0.003, zPos - Math.sin(Math.abs(yawAngle)) * len * 0.04)
        );
      }

      // 8 overlapping primary coverts sealing the wrist joint
      for (let i = 0; i < 8; i++) {
        const u = i / 7;
        const ang = s * (0.04 + u * 0.48);
        (i % 2 === 0 ? outPlume : outUmber).push(
          ell(0.115 - u * 0.018, 0.015, 0.030, 8, 5)
            .rotateY(ang)
            .translate(s * (0.095 - u * 0.015), 0.016 - u * 0.002, 0.062 - u * 0.115)
        );
      }

      addMerged(wrist, outPlume, plume);
      addMerged(wrist, outUmber, umber);
      addMerged(wrist, outBuff,  buff);
      addMerged(wrist, outCream, cream);

      this._wings.push({ side: s, shoulder, wrist, alula });
    }

    // ================================================================ 4. 9-FEATHER BARRED FAN TAIL
    const tail = new THREE.Group();
    tail.rotation.order = 'YXZ';
    tail.position.set(0, -0.115, -0.148);
    this._tail = tail;
    body.add(tail);

    // Upper & lower tail covert plumes at the root
    addMerged(tail, [
      ell(0.088, 0.026, 0.095, 12, 8).translate(0, 0.018, -0.055),
      ell(0.068, 0.022, 0.075, 10, 6).translate(0, 0.024, -0.095),
    ], plume);
    addMerged(tail, [
      ell(0.076, 0.024, 0.085, 12, 8).translate(0, -0.016, -0.052),
    ], cream);

    this._tailFeathers = [];
    for (let i = 0; i < 9; i++) {
      const k = i - 4; // -4 .. +4
      const f = new THREE.Group();
      const len = 0.24 - Math.abs(k) * 0.011;
      f.rotation.y = k * 0.11;
      // main rectrix vane
      addMerged(f, [
        ell(0.028, 0.011, len * 0.54, 8, 5).translate(0, 0, -len * 0.56),
      ], i % 2 === 0 ? plume : buff);
      // 2 transverse dark umber tail bands + pale cream terminal tip
      addMerged(f, [
        ell(0.026, 0.012, 0.026, 7, 4).translate(0, 0.002, -len * 0.44),
        ell(0.024, 0.012, 0.028, 7, 4).translate(0, 0.002, -len * 0.80),
      ], umber);
      addMerged(f, [
        ell(0.022, 0.010, 0.018, 6, 4).translate(0, 0.001, -len * 1.02),
      ], cream);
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

      // Plush feathered owl "trousers" (thigh & feathered tarsus)
      addMerged(leg, [
        ell(0.052, 0.068, 0.054, 12, 8).translate(0, -0.032, 0.004),
        ell(0.036, 0.056, 0.038, 10, 8).translate(0, -0.095, 0.008),
      ], cream);
      addMerged(leg, [
        ell(0.046, 0.044, 0.044, 10, 6).translate(s * 0.008, -0.022, -0.008),
        ell(0.032, 0.032, 0.032, 8, 6).translate(s * 0.004, -0.076, -0.006),
      ], buff);

      // Ankle pad + 4 zygodactyl toes (2 forward, 1 outer-side, 1 strong rear hallux)
      const claws = [
        limbGeometry({ length: 0.048, r0: 0.020, r1: 0.015, radial: 8, rings: 4 }).translate(0, -0.128, 0.012),
        ell(0.030, 0.018, 0.034, 10, 6).translate(0, -0.148, 0.016),
      ];
      // 3 front/outer curved talons
      for (const a of [-0.46, 0.0, 0.52]) {
        const ang = s * a;
        claws.push(
          hornGeometry(0.064, 0.011)
            .rotateX(Math.PI * 0.58)
            .rotateY(ang)
            .translate(Math.sin(ang) * 0.026, -0.158, 0.036 + Math.cos(ang) * 0.024)
        );
      }
      // rear hallux gripping claw
      claws.push(
        hornGeometry(0.056, 0.011)
          .rotateX(-Math.PI * 0.56)
          .translate(0, -0.156, -0.018)
      );
      addMerged(leg, claws, talon);

      // Optional rolled parchment letter + crimson wax seal tucked in the right talons
      if (s === 1) {
        const letter = new THREE.Group();
        letter.position.set(0, -0.168, 0.028);
        letter.rotation.set(0.15, 0.28, 0.12);
        addMerged(letter, [
          limbGeometry({ length: 0.135, r0: 0.017, r1: 0.017, radial: 10, rings: 4 }).rotateZ(Math.PI * 0.5),
          ell(0.012, 0.018, 0.018, 8, 6).translate(0.068, 0, 0),
          ell(0.012, 0.018, 0.018, 8, 6).translate(-0.068, 0, 0),
        ], cream);
        addMerged(letter, [
          ell(0.015, 0.015, 0.010, 10, 6).translate(0, 0.002, 0.016),
          ell(0.020, 0.006, 0.020, 8, 5),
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
    this._pitch = 0;
    this._bodyPitch = 0.68;
    this._speed = 0;
    this._legK = 0;
    this._tailSpread = 0.14;
    this._headYaw = 0;
    this._headPitch = 0;
    this._headRoll = 0;
    this._blinkT = 2.6;
    this._blinkAmt = 0;
    this._tuftTilt = 0;
    this._wingZ = 0.15;
    this._wingY = 0.14;
    this._wingX = 0.05;
    this._outerZ = 0;
    this._outerY = 0;
    this._alula = 0;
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
    }

    // ---- target position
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

    // ---- heading, banking & aerodynamic body pitch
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
    const bankTarget = clamp(-yawRate * 0.44, -0.68, 0.68) * (this.state === 'perch' ? 0 : clamp(this._speed / 4, 0.2, 1));
    this._bank = damp(this._bank, bankTarget, 5.5, dt);

    // Positive bodyPitch leans the owl forward into sleek horizontal soaring; low pitch stands upright
    const climbBias = clamp(-vy * 0.09, -0.26, 0.26);
    const bodyPitchTarget = this.state === 'perch' ? 0.08
      : this.state === 'shoulder' ? 0.22
      : this.state === 'swoop' ? lerp(0.82, 0.18, smoothstep(0.25, 0.9, this.stateT))
      : this.state === 'startle' ? 0.42
      : clamp(0.62 + this._speed * 0.045 + climbBias, 0.44, 1.02);
    this._bodyPitch = damp(this._bodyPitch, bodyPitchTarget, 5.2, dt);
    this._pitch = this._bodyPitch;

    this.group.position.set(this.position.x, this.position.y, this.position.z);
    this.group.rotation.y = this.yaw;

    // ---- wingbeat & true folded-perch kinematics
    this._flapT += dt;
    if (this.state === 'perch') {
      this._power = false;
    } else if (this.state === 'swoop') {
      this._power = true; this._flapDur = 0.34;
    } else if (this.state === 'startle') {
      this._power = true; this._flapDur = 0.22;
    } else if (this.state === 'shoulder') {
      this._power = true; this._flapDur = 0.44;
    } else {
      if (this._flapT > this._flapDur) {
        this._flapT = 0;
        if (this._power) { this._power = false; this._glideT = rr(0.9, 1.65); this._flapDur = this._glideT; }
        else { this._power = true; this._flapDur = rr(0.52, 0.72); }
      }
    }
    const f = this._flapDur > 0 ? clamp(this._flapT / this._flapDur, 0, 1) : 0;
    let wingZ, wingY, wingX, outerZ, outerY, alulaTarget = 0, bodyBob = 0;

    if (this.state === 'perch') {
      // Neatly folded wings hugging the flanks & crossing slightly over the rump
      wingZ = -1.12 + Math.sin(t * 1.3) * 0.012;
      wingY = 0.68;
      wingX = 0.26;
      outerZ = 0.22;
      outerY = 0.24;
      bodyBob = Math.sin(t * 1.9) * 0.005 + Math.sin(t * 0.75) * 0.003;
    } else if (this.state === 'swoop') {
      // Braking air-flare: wide cupped wings & flared alula
      const flare = smoothstep(0.25, 1, f);
      wingZ = lerp(0.28, -0.35, flare) + Math.sin(f * Math.PI) * 0.48;
      wingY = lerp(0.18, -0.14, flare);
      wingX = lerp(0.1, -0.32, flare);
      outerZ = lerp(-0.18, 0.26, flare);
      outerY = lerp(0.08, -0.12, flare);
      alulaTarget = 0.42;
      bodyBob = Math.sin(t * 7.5) * 0.022;
    } else if (this._power) {
      // Realistic silent-owl power stroke: sweeping downstroke + flexed wrist recovery upstroke
      const down = Math.sin(f * Math.PI);
      const upPhase = f > 0.52 ? Math.sin(((f - 0.52) / 0.48) * Math.PI) : 0;
      wingZ = 0.62 - down * 1.30;
      wingY = 0.14 + upPhase * 0.14;
      wingX = 0.24 * down - 0.16 * upPhase;
      outerZ = f < 0.52 ? -0.26 * Math.sin((f / 0.52) * Math.PI) : 0.34 * upPhase;
      outerY = 0.08 + upPhase * 0.18;
      alulaTarget = this.state === 'startle' ? 0.36 : 0.14 * down;
      bodyBob = -down * 0.036;
    } else {
      // Calm soaring glide: subtle gull-wing dihedral & feather-tip micro-trim
      wingZ = 0.14 + Math.sin(t * 1.65) * 0.032;
      wingY = 0.16 + clamp(this._speed * 0.015, 0, 0.12);
      wingX = 0.04 + Math.sin(t * 1.9) * 0.02;
      outerZ = -0.07 + Math.sin(t * 2.1 + 0.8) * 0.024;
      outerY = 0.06;
      alulaTarget = 0.04;
      bodyBob = Math.sin(t * 1.45) * 0.018;
    }

    this._wingZ  = damp(this._wingZ,  wingZ,  18, dt);
    this._wingY  = damp(this._wingY,  wingY,  12, dt);
    this._wingX  = damp(this._wingX,  wingX,  14, dt);
    this._outerZ = damp(this._outerZ, outerZ, 16, dt);
    this._outerY = damp(this._outerY, outerY, 12, dt);
    this._alula  = damp(this._alula,  alulaTarget, 10, dt);

    for (const w of this._wings) {
      w.shoulder.rotation.z = w.side * this._wingZ;
      w.shoulder.rotation.y = w.side * this._wingY;
      w.shoulder.rotation.x = this._wingX;
      w.wrist.rotation.z    = w.side * this._outerZ;
      w.wrist.rotation.y    = w.side * this._outerY;
      w.alula.rotation.z    = w.side * (this._alula * 0.55);
      w.alula.rotation.y    = -w.side * (this._alula * 0.45);
    }

    // ---- 9-feather barred tail fan & feathered talons
    const spreadTarget = this.state === 'swoop' ? 0.52
      : this.state === 'perch' ? 0.06
      : clamp(0.16 + Math.abs(yawRate) * 0.22 + (this._power ? 0.08 : 0), 0.14, 0.42);
    this._tailSpread = damp(this._tailSpread, spreadTarget, 6.5, dt);
    if (this._tail) {
      // Counter-rotate against bodyPitch so the tail trails cleanly behind in flight & hangs neatly perched
      const tailRotX = this.state === 'perch' ? -1.04
        : this.state === 'swoop' ? -0.92
        : -this._bodyPitch + 0.05 + Math.sin(t * 2.3) * 0.03;
      this._tail.rotation.x = tailRotX;
      this._tail.rotation.z = this._bank * 0.45;
      for (let i = 0; i < this._tailFeathers.length; i++) {
        const k = i - 4;
        this._tailFeathers[i].rotation.y = k * (0.075 + this._tailSpread * 0.34);
        this._tailFeathers[i].rotation.x = Math.abs(k) * this._tailSpread * 0.08 + Math.sin(t * 3.1 + i) * 0.018;
      }
    }

    const legTarget = (this.state === 'swoop' && this.stateT > 0.3) || this.state === 'perch' ? 1 : 0;
    this._legK = damp(this._legK, legTarget, 7.5, dt);
    for (const L of this._legs) {
      const tuckedX = 0.72; // streamlined back under the tail in flight
      const perchX = this.state === 'swoop' ? -0.52 : -this._bodyPitch;
      L.leg.rotation.x = lerp(tuckedX, perchX, this._legK) + (this.state === 'perch' ? 0 : Math.sin(t * 2.2 + L.side) * 0.025);
      L.leg.rotation.z = L.side * lerp(0.14, 0.04, this._legK);
    }

    // ---- body orientation & subtle breathing
    const breath = 1 + Math.sin(t * 2.1) * (this.state === 'perch' ? 0.014 : 0.008);
    this._bodyGroup.position.y = bodyBob + Math.sin(t * 1.6) * 0.004;
    this._bodyGroup.rotation.x = this._bodyPitch + Math.sin(t * 2.4) * 0.012;
    this._bodyGroup.rotation.z = this._bank;
    this._bodyGroup.scale.set(breath, 1, breath);

    // ---- stabilized owl head tracking, curious perched tilts, ear tufts & blinking
    if (this._head) {
      this._lookT -= dt;
      if (this._lookT <= 0) {
        this._lookT = this.state === 'perch' ? rr(1.2, 3.2) : rr(1.8, 4.0);
        this._lookYaw = rr(-0.82, 0.82);
        this._lookPitch = rr(-0.18, 0.22);
        this._lookRoll = this.state === 'perch' && rnd() < 0.55 ? rr(-0.28, 0.28) : 0;
      }
      const dx = pp.x - this.position.x, dz = pp.z - this.position.z;
      const bearing = wrapAngle(Math.atan2(dx, dz) - this.yaw);
      const lookYaw = this.state === 'startle'
        ? clamp(bearing, -1.25, 1.25) * 0.4 + this._lookYaw * 0.3
        : clamp(bearing, -1.35, 1.35) * 0.84 + this._lookYaw * 0.32;
      const dy = (riding ? 2.15 : 1.35) - this.position.y;
      // Positive X looks downward toward hero; counter-pitch bodyPitch to keep gaze horizon-locked
      const gazeDown = clamp(Math.atan2(-dy, Math.max(1.2, Math.hypot(dx, dz))), -0.45, 0.65);
      const lookPitch = gazeDown * 0.78 + this._lookPitch * 0.24 - this._bodyPitch * 0.86;

      // Crisp owl head snaps on perch, smooth tracking in flight
      const headLam = this.state === 'perch' ? 9.5 : 5.0;
      this._headYaw   = damp(this._headYaw,   lookYaw,   headLam, dt);
      this._headPitch = damp(this._headPitch, lookPitch, 5.2, dt);
      this._headRoll  = damp(this._headRoll,  this._lookRoll - this._bank * 0.55, 6.0, dt);
      this._head.rotation.y = this._headYaw + Math.sin(t * 1.3) * 0.018;
      this._head.rotation.x = this._headPitch + (this.state === 'perch' ? Math.sin(t * 1.8) * 0.015 : 0);
      this._head.rotation.z = this._headRoll;

      // Dynamic ear tufts: perked upright when perched/watching, sleekly laid back in flight/startle
      const tuftTarget = this.state === 'perch' ? -0.14
        : this.state === 'startle' ? 0.52
        : clamp(0.18 + this._speed * 0.035, 0.14, 0.44);
      this._tuftTilt = damp(this._tuftTilt, tuftTarget, 7.5, dt);
      for (const tf of this._tufts) {
        tf.group.rotation.x = -this._tuftTilt;
        tf.group.rotation.z = -tf.side * (this._tuftTilt * 0.22);
      }

      // Natural periodic owl blinking + focused squint on swoop
      this._blinkT -= dt;
      if (this._blinkT <= 0) {
        this._blinkT = rnd() < 0.2 ? rr(0.32, 0.48) : rr(2.6, 6.2); // occasional double-blink
        this._blinkAmt = 1.0;
      }
      this._blinkAmt = damp(this._blinkAmt, 0, 14, dt);
      const squint = this.state === 'swoop' ? 0.26 : this.state === 'startle' ? 0.0 : 0.06;
      const lidClose = clamp(squint + this._blinkAmt * 0.94, 0, 1);
      for (const lid of this._eyelids) {
        lid.group.rotation.x = lerp(-0.18, 0.95, lidClose);
        lid.mesh.scale.y = lerp(0.75, 1.55, lidClose);
      }
    }

    // ---- glowing amber eyes (subtle pulse; brighten on startle or perched watchfulness)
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
