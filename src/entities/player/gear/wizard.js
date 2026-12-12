import * as THREE from 'three';
import { ellipsoidGeometry, limbGeometry, planarGUV } from '../../../render/glyphGeometry.js';
import { DIM as HERO_DIM } from '../heroDims.js';
import {
  gridGeometry, shellGeometry, skirtSheet, tatterStrip, arcPlate, strapGeometry, boxGeometry, kiteGeometry, sheetEdge, starGeometry,
  mergeGeometries, sub, partGeometry, foldLines, ribbonCrease, spike, bandGeometry, place, sheetOffset, lerp, orient, ring, limb, wedge,
  gripFist, looseHand,
} from '../heroGeo.js';

// FULL-DRESSED KNIGHT (Ultra-Max ASCII & Physics Edition):
// - Sculpted knight cuirass, layered breastplate ribs, reinforced gorget, double belts, baldric & back crest
// - Multi-lame knight pauldrons & couters (heavy layered right pauldron + reinforced left spaulder)
// - Full knight vambraces, gauntlets, thigh cuisses, poleyn knee guards, kite greaves & sabatons
// - High-density pleated tassets/coat tails & spring-driven cape streamers with deep ASCII shading
// - Grand Knight's Longsword with detailed crossguard, pommel assembly & star gem anchor

/** Coat skirt / knight tassets & tails (anim.js spring contract preserved). */
export const COAT_PANELS = [
  { az: 0.95, w: [0.134, 0.179, 0.238], len: [0.281, 0.281], strips: [0.068, 0.136], fork: [0, 0], out: 0.004, flare: 0.13, edge: -1, skew: 1, slant: 0.06 },
  { az: -0.95, w: [0.134, 0.179, 0.238], len: [0.281, 0.281], strips: [0.136, 0.068], fork: [0, 0], out: 0.004, flare: 0.13, edge: 1, skew: -1, slant: 0.06 },
  { az: 1.7, w: [0.146, 0.19, 0.289], len: [0.298, 0.298], strips: [0.119], fork: [1], out: 0, flare: 0.55 },
  { az: -1.7, w: [0.146, 0.19, 0.289], len: [0.298, 0.298], strips: [0.119], fork: [1], out: 0, flare: 0.55 },
  { az: 2.5, w: [0.157, 0.23, 0.357], len: [0.306, 0.306], strips: [0.153, 0.111, 0.068], fork: [0, 1, 0], out: 0.008, flare: 0.3, edge: 1, skew: -1.35, slant: 0.068 },
  { az: -2.5, w: [0.157, 0.23, 0.357], len: [0.306, 0.306], strips: [0.068, 0.111, 0.153], fork: [0, 1, 0], out: 0.008, flare: 0.3, edge: -1, skew: 1.35, slant: 0.068 },
];

/** Knight cape sheets driven by the two-segment streamer springs in anim.js. */
export const CAPE_SHEETS = [
  { at: [-0.225, 0.17, -0.062], ry: Math.PI + 0.95, w: [0.18, 0.4], len: [0.44, 0.5], out: 0.8, cup: 0.05, seed: 11 },
  { at: [-0.135, 0.18, -0.102], ry: Math.PI + 0.45, w: [0.2, 0.42], len: [0.48, 0.52], out: 0.5, cup: 0.06, seed: 23 },
  { at: [-0.03, 0.185, -0.119], ry: Math.PI + 0.05, w: [0.2, 0.36], len: [0.46, 0.46], out: 0.24, cup: 0.06, seed: 37 },
  { at: [0.06, 0.185, -0.113], ry: Math.PI - 0.35, w: [0.16, 0.24], len: [0.36, 0.34], out: 0.2, cup: 0.05, seed: 41 },
];

// Dense geometry helpers for crisp multi-glyph ASCII shading
const ellHigh = (rx, ry, rz, wSegs = 20, hSegs = 12) =>
  ellipsoidGeometry(rx, ry, rz, { widthSegs: wSegs, heightSegs: hSegs });

// ---------------------------------------------------------------- optional head: knight helm
function buildHelm(ctx) {
  const { head, M, mesh } = ctx;
  if (!head || !mesh) return;
  const matHelm = M.armor ?? M.coat;
  const matTrim = M.bevel ?? M.trim ?? M.piping;
  const matDark = M.lining ?? M.shirt;

  // Sculpted knight bascinet/sallet dome + rear neck guard + brow ridge + visor slits
  const dome = sub(ellHigh(0.116, 0.128, 0.128, 28, 18).translate(0, 0.145, 0.005), 1);
  const neckGuard = sub(
    shellGeometry([
      { y: 0.095, rx: 0.124, rz: 0.128, cz: -0.01 },
      { y: 0.055, rx: 0.144, rz: 0.146, cz: -0.022 },
      { y: 0.015, rx: 0.162, rz: 0.162, cz: -0.034 },
    ], { sub: 4, cols: 36 }),
    0,
  );
  const brow = boxGeometry(0.195, 0.018, 0.032, 0, 0.155, 0.115);
  const visorFrame = boxGeometry(0.165, 0.038, 0.024, 0, 0.124, 0.116);
  const cheekL = boxGeometry(0.034, 0.088, 0.068, 0.098, 0.072, 0.068, 0, -0.25, 0.14);
  const cheekR = boxGeometry(0.034, 0.088, 0.068, -0.098, 0.072, 0.068, 0, 0.25, -0.14);
  const crestRidge = gridGeometry(1, 12, (u, t, o) => {
    const z = lerp(-0.14, 0.125, t);
    const y = 0.165 + 0.095 * Math.cos(t * Math.PI * 0.85) + (u - 0.5) * 0.008;
    o[0] = (u - 0.5) * 0.018;
    o[1] = y;
    o[2] = z;
    o[3] = o[0];
    o[4] = y;
  }, false);

  mesh(head, mergeGeometries([dome, neckGuard, cheekL, cheekR]), matHelm);
  mesh(head, mergeGeometries([brow, visorFrame, crestRidge]), matTrim);
  mesh(head, boxGeometry(0.132, 0.011, 0.028, 0, 0.124, 0.122), matDark);
  if (M.spike) {
    mesh(head, spike(0.055, 0.014, [0, 0.255, -0.01], [0, 0.45, -0.9], [0, 1, 0], 0.15, 6, 0.4), M.spike);
  }
}

// ---------------------------------------------------------------- chest: full knight cuirass & harness
function buildCoat({ spine, chest, M, BODY, REST, mesh }) {
  const ySp = (h) => h - REST.spine;
  const yCh = (h) => h - REST.chest;

  const SHELL = BODY.shell;
  const shellAt = (h) => {
    let k = 0;
    while (k < SHELL.length - 2 && SHELL[k + 1].y < h) k++;
    const A = SHELL[k], B = SHELL[k + 1], u = Math.min(1, Math.max(0, (h - A.y) / (B.y - A.y)));
    return {
      rx: lerp(A.rx, B.rx, u),
      rz: lerp(A.rz, B.rz, u),
      cz: lerp(A.cz ?? 0, B.cz ?? 0, u),
      gap: lerp(A.gap, B.gap, u),
    };
  };
  const shellZ = (h, x, s = 1) => {
    const R = shellAt(h);
    return s * Math.sqrt(Math.max(0, 1 - (x / R.rx) ** 2)) * R.rz + R.cz;
  };

  // High-density knight cuirass shell + sculpted pectoral plastron plates
  const coatShell = foldLines(
    shellGeometry(SHELL.map((r) => ({ ...r, y: ySp(r.y) })), { sub: 5, cols: 44 }),
    (x, y, z) => 0.35 * Math.sin(x * 26 + y * 10),
  );
  mesh(spine, coatShell, M.coat);

  // Armored chest plastron layers & waist fauld lames for dense ASCII armor definition
  const armorPlates = [];
  for (const s of [-1, 1]) {
    armorPlates.push(
      sub(ellHigh(0.088, 0.072, 0.048, 20, 14).translate(s * 0.072, ySp(1.385), shellZ(1.385, s * 0.072, 1) + 0.008), 1),
    );
  }
  for (const [h, rxOff, rzOff, thick] of [
    [1.26, 0.012, 0.012, 0.022],
    [1.225, 0.015, 0.015, 0.02],
  ]) {
    const R = shellAt(h);
    armorPlates.push(
      sub(bandGeometry(R.rx + rxOff, R.rz + rzOff, thick, 40).translate(0, ySp(h), R.cz), 1),
    );
  }
  mesh(spine, mergeGeometries(armorPlates), M.armor ?? M.coat);

  // Inner mail / gambeson shirt under the open front
  const SHIRT = [1.17, 1.24, 1.31, 1.38, 1.44, 1.5].map((h) => {
    const R = shellAt(h);
    return { h, rx: R.rx * 0.93, rz: R.rz - 0.008, cz: R.cz };
  });
  mesh(spine, shellGeometry(SHIRT.map((r) => ({ y: ySp(r.h), rx: r.rx, rz: r.rz, cz: r.cz })), { span: 1.0, cols: 16, sub: 4 }), M.shirt);

  const W1 = [shellAt(1.21).rx + 0.012, shellAt(1.21).rz + 0.012];
  const W2 = [shellAt(1.15).rx + 0.016, shellAt(1.15).rz + 0.015];
  const BALD = { h: 1.335, slope: -1.0, w: 0.034, proud: 0.008 };
  const baldAt = (a) => {
    const sa = Math.sin(a);
    let lo = 1.1, hi = 1.505;
    for (let it = 0; it < 28; it++) {
      const m = (lo + hi) * 0.5;
      if (m - (BALD.h + BALD.slope * sa * shellAt(m).rx) > 0) hi = m;
      else lo = m;
    }
    return (lo + hi) * 0.5;
  };

  // Studs, buckles, and knightly hardware
  {
    const bt = [];
    for (let i = 0; i < 4; i++) {
      const h = 1.25 + i * 0.058;
      let k = 0;
      while (k < SHIRT.length - 2 && SHIRT[k + 1].h < h) k++;
      const A = SHIRT[k], B = SHIRT[k + 1], u = Math.min(1, Math.max(0, (h - A.h) / (B.h - A.h)));
      bt.push(ellHigh(0.007, 0.007, 0.005, 10, 8).translate(0, ySp(h), lerp(A.rz + A.cz, B.rz + B.cz, u) + 0.006));
    }
    bt.push(boxGeometry(0.048, 0.04, 0.016, 0.02, ySp(1.21), W1[1] + 0.004));
    bt.push(boxGeometry(0.044, 0.036, 0.016, -0.036, ySp(1.152), W2[1] + 0.003, 0, 0, 0.14));
    for (const [x, h] of [[0.075, 1.21], [-0.068, 1.21], [0.1, 1.21], [-0.096, 1.21], [0.124, 1.21], [-0.122, 1.21]]) {
      bt.push(ellHigh(0.0075, 0.0075, 0.0065, 10, 8).translate(x, ySp(h), Math.sqrt(Math.max(0, 1 - (x / W1[0]) ** 2)) * W1[1] + 0.003));
    }
    for (const a of [-0.3, Math.PI + 0.42]) {
      const h = baldAt(a), R = shellAt(h), x = Math.sin(a) * (R.rx + BALD.proud + 0.004), z = Math.cos(a) * (R.rz + BALD.proud + 0.004) + R.cz;
      bt.push(boxGeometry(0.034, 0.034, 0.012, x, ySp(h), z, 0, a, Math.cos(a) > 0 ? -0.78 : 0.78));
    }
    mesh(spine, mergeGeometries(bt), M.trim);
  }

  // Twin leather waist belts & high-resolution baldric
  mesh(spine, bandGeometry(W1[0], W1[1], 0.046, 48), M.leather, 0, ySp(1.21), 0.0);
  mesh(spine, bandGeometry(W2[0], W2[1], 0.038, 48), M.leather, 0, ySp(1.15), 0.0).rotation.z = 0.14;
  mesh(spine, gridGeometry(64, 2, (s, t, o) => {
    const a = s * Math.PI * 2;
    const h = baldAt(a) + (t - 0.5) * BALD.w;
    const R = shellAt(h);
    o[0] = Math.sin(a) * (R.rx + BALD.proud);
    o[1] = ySp(h);
    o[2] = Math.cos(a) * (R.rz + BALD.proud) + R.cz;
    o[3] = (a - Math.PI) * 0.12;
    o[4] = o[1];
  }, true), M.leather);

  // Lapels, front piping, back yoke, seam piping & four-point star emblem
  {
    const lp = [partGeometry('lapel')], pp = [partGeometry('lapel.edge')];
    for (const s of [1, -1]) {
      pp.push(gridGeometry(2, 12, (u, t, o) => {
        const h = lerp(1.24, 1.13, t);
        const R = shellAt(h);
        const x = s * (R.gap + 0.004 + u * 0.008);
        o[0] = x;
        o[1] = ySp(h);
        o[2] = Math.sqrt(Math.max(0, 1 - (x / R.rx) ** 2)) * R.rz + R.cz + 0.0045;
        o[3] = x;
        o[4] = o[1];
      }, s < 0));
    }
    const YK = { x: 0.15, low: 1.36, high: 1.452, top: 1.474 };
    const yokeLow = (x) => YK.low + (YK.high - YK.low) * Math.pow(Math.min(1, Math.abs(x) / YK.x), 0.8);
    const backPt = (x, h, off, o) => {
      const R = shellAt(h);
      const xx = Math.max(-R.rx * 0.985, Math.min(R.rx * 0.985, x));
      o[0] = xx;
      o[1] = ySp(h);
      o[2] = -Math.sqrt(Math.max(0, 1 - (xx / R.rx) ** 2)) * R.rz + R.cz - off;
      o[3] = xx;
      o[4] = o[1];
    };
    const yoke = sub(gridGeometry(24, 6, (s, t, o) => {
      const x = (s - 0.5) * 2 * YK.x;
      backPt(x, lerp(yokeLow(x), YK.top, t), 0.003, o);
    }, true), 1);
    mesh(spine, yoke, M.coat);
    pp.push(gridGeometry(36, 2, (s, t, o) => {
      const x = (s - 0.5) * 2 * YK.x;
      backPt(x, yokeLow(x) + (t - 0.5) * 0.007, 0.005, o);
    }, true));
    pp.push(gridGeometry(2, 8, (s, t, o) => backPt((s - 0.5) * 0.007, lerp(YK.low - 0.03, 1.236, t), 0.0045, o), false));

    {
      const hS = YK.low + 0.006, zS = shellZ(hS, 0, -1) - 0.0055;
      const tips = [[0, 0.048], [0.032, 0], [0, -0.054], [-0.032, 0]];
      const pos = [];
      for (let k = 0; k < 4; k++) {
        const A = tips[k], B = tips[(k + 1) % 4];
        const mx = (A[0] + B[0]) * 0.17, my = (A[1] + B[1]) * 0.17;
        pos.push(0, 0, 0, mx, my, 0, A[0], A[1], 0);
        pos.push(0, 0, 0, B[0], B[1], 0, mx, my, 0);
      }
      const star = new THREE.BufferGeometry();
      star.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
      star.rotateY(Math.PI).translate(0, ySp(hS), zS);
      star.computeVertexNormals();
      planarGUV(star, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
      lp.push(star);
    }
    mesh(spine, mergeGeometries(lp), M.facing);
    mesh(spine, mergeGeometries(pp), M.piping);
  }

  // Tall knight gorget / standing collar with piped rim and inner mail/shirt collar
  {
    const cg = partGeometry('collar');
    mesh(chest, cg, M.collar);
    mesh(chest, cg, M.collarIn);
    mesh(chest, partGeometry('collar.rim'), M.piping);
    mesh(chest, bandGeometry(0.054, 0.052, 0.032, 24), M.shirt, 0, yCh(1.515), 0.008);
  }
}

// ---------------------------------------------------------------- shoulders: layered knight pauldrons
function buildPauldron({ pauldron, arms, M, BODY, mesh }) {
  // Primary sculpted knight pauldron (cap, silver bevel, top spikes)
  mesh(pauldron, partGeometry('pauldron.plate'), M.armor);
  mesh(pauldron, partGeometry('pauldron.bevel'), M.bevel);
  mesh(pauldron, partGeometry('pauldron.spike'), M.spike);

  // Right arm lower lames + beveled rims + rear-downward blade wedges
  const upperR = arms.R.upper, [ua0] = BODY.upperArm;
  const o = ua0 - 0.062;
  mesh(upperR, mergeGeometries([
    sub(arcPlate(-0.045, -0.125, 0.1 + o, 0.096 + o, -Math.PI / 2, 2.1, 12), 0),
    sub(arcPlate(-0.11, -0.185, 0.094 + o, 0.088 + o, -Math.PI / 2, 2.0, 12), 1),
    sub(arcPlate(-0.172, -0.228, 0.086 + o, 0.081 + o, -Math.PI / 2, 1.85, 12), 0),
  ]), M.armor);
  mesh(upperR, mergeGeometries([
    arcPlate(-0.113, -0.126, 0.0975 + o, 0.0975 + o, -Math.PI / 2, 2.1, 14),
    arcPlate(-0.173, -0.186, 0.0895 + o, 0.0895 + o, -Math.PI / 2, 2.0, 14),
    arcPlate(-0.218, -0.229, 0.082 + o, 0.082 + o, -Math.PI / 2, 1.85, 14),
  ]), M.bevel);
  mesh(upperR, mergeGeometries([
    wedge(0.09, 0.022, [-0.095 - o, -0.11, -0.03], [-0.6, -0.6, -0.5], [0, -1, 0], 0.15),
    wedge(0.075, 0.018, [-0.088 - o, -0.17, -0.03], [-0.6, -0.65, -0.45], [0, -1, 0], 0.15),
  ]), M.spike);

  // Left arm matching knight spaulder lame for full-dressed silhouette balance
  if (arms?.L?.upper) {
    const upperL = arms.L.upper;
    mesh(upperL, sub(arcPlate(-0.025, -0.095, ua0 + 0.026, ua0 + 0.022, Math.PI / 2, 1.75, 12), 1), M.armor);
    mesh(upperL, arcPlate(-0.086, -0.096, ua0 + 0.023, ua0 + 0.023, Math.PI / 2, 1.75, 14), M.bevel);
  }
}

// ---------------------------------------------------------------- arms: armored gauntlets & bracers
function buildArms({ arms, sword, M, DIM, BODY, mesh }) {
  const [ua0, ua1] = BODY.upperArm, [fa0, fa1] = BODY.foreArm, HK = BODY.hand;

  // Articulated closed sword-hand gauntlet on the sword joint
  {
    const F = gripFist(HK * 1.08);
    mesh(sword, mergeGeometries([F.fingers, F.thumb]), M.armor);
    mesh(sword, F.ridge, M.bevel);
  }

  for (const side of [-1, 1]) {
    const R = side < 0;
    const out = side;
    const { upper, fore } = arms[R ? 'R' : 'L'];

    mesh(upper, mergeGeometries([
      sub(limb({ length: DIM.upperArm, r0: ua0, r1: ua1, bulge: 0.004, radial: 16, rings: 8 }), 1),
      sub(ellHigh(BODY.deltoid[0], BODY.deltoid[1], BODY.deltoid[2], 18, 12).translate(out * 0.008, -0.02, 0), 1),
    ]), M.coat);
    mesh(fore, sub(limb({ length: 0.09, r0: ua1, r1: ua1 - 0.003, radial: 16, rings: 5 }), 1), M.coat);

    if (R) {
      const v = fa0 - 0.06;
      mesh(fore, mergeGeometries([
        limb({ length: 0.085, r0: 0.06 + v, r1: 0.056 + v, radial: 16, rings: 4, capSegs: 2 }).translate(0, -0.035, 0),
        sub(limb({ length: 0.08, r0: 0.057 + v, r1: 0.053 + v, radial: 16, rings: 4, capSegs: 2 }).translate(0, -0.105, 0), 1),
        limb({ length: 0.075, r0: 0.054 + v, r1: 0.05 + v, radial: 16, rings: 4, capSegs: 2 }).translate(0, -0.17, 0),
        sub(ellHigh(0.046 * HK, 0.05 * HK, 0.05 * HK, 16, 10).translate(0, -DIM.foreArm + 0.022, 0.004), 1),
      ]), M.armor);
      mesh(fore, mergeGeometries([
        bandGeometry(0.0605 + v, 0.0605 + v, 0.01, 22).translate(0, -0.113, 0),
        bandGeometry(0.0575 + v, 0.0575 + v, 0.01, 22).translate(0, -0.178, 0),
      ]), M.bevel);
      mesh(fore, mergeGeometries([
        bandGeometry(0.054 + v, 0.054 + v, 0.016, 22).translate(0, -0.247, 0),
        ellHigh(0.031, 0.012, 0.04, 14, 6).translate(0, -DIM.foreArm + 0.02, 0.036),
      ]), M.trim);
      mesh(fore, mergeGeometries([
        wedge(0.07, 0.022, [out * (0.045 + v), -0.04, -0.025], [out * 0.35, 1, -0.55], [0, 0, -1], 0.12),
        wedge(0.05, 0.015, [out * (0.05 + v), -0.21, 0], [out, 0.25, 0], [0, 1, 0], 0.1),
      ]), M.spike);
    } else {
      // Left knight bracer + armored cuff + articulated fingerless glove with skin tips
      mesh(fore, limb({ length: 0.18, r0: fa0, r1: fa1, radial: 16, rings: 6 }), M.pants, 0, -0.05, 0);
      mesh(fore, mergeGeometries([
        bandGeometry(fa1 + 0.002, fa1 + 0.002, 0.025, 22).translate(0, -0.236, 0),
        bandGeometry(fa0 + 0.001, fa0 + 0.001, 0.012, 20).translate(0, -0.125, 0),
      ]), M.trim);
      mesh(fore, wedge(0.05, 0.018, [out * (fa0 - 0.015), -0.05, -0.02], [out * 0.3, 1, -0.5], [0, 0, -1], 0.12), M.spike);
      const H = looseHand(DIM.foreArm - 0.03, side, HK);
      mesh(fore, mergeGeometries([H.palm, H.fingers, H.thumb]), M.pants);
      mesh(fore, H.tips, M.skin);
    }
  }
}

// ---------------------------------------------------------------- legs: full knight greaves & sabatons
function buildLegs({ pelvis, legs, M, DIM, BODY, REST, mesh }) {
  const yPe = (h) => h - REST.pelvis;

  {
    const [hx, hy, hz] = BODY.hips.r;
    mesh(pelvis, orient.up(ellHigh(hx, hz, hy, 24, 14)), M.pants, ...BODY.hips.c);
  }
  {
    const h1 = mesh(pelvis, bandGeometry(BODY.hips.r[0] * 1.14, BODY.hips.r[2] * 1.18, 0.03, 40), M.leather, 0.01, yPe(1.04), 0.004);
    h1.rotation.z = 0.55;
    mesh(pelvis, strapGeometry([0, yPe(1.13), 0.11], [0, yPe(0.93), 0.104], 0.026, 0.008, [1, 0, 0]), M.leather);
    mesh(pelvis, mergeGeometries([
      boxGeometry(0.032, 0.026, 0.014, 0, yPe(1.07), 0.117),
      kiteGeometry(0.015, 0.022, 0.007, { yPos: 0.4 }).translate(0, yPe(0.915), 0.106),
      boxGeometry(0.046, 0.038, 0.016, -0.086, yPe(1.0), 0.094, 0, -0.5, -0.5),
    ]), M.trim);
  }

  const [th0, th1, thB] = BODY.thigh, [sh0, sh1, shB] = BODY.shin;
  const rAt = (r0, r1, bulge, t) => lerp(r0, r1, t) + bulge * Math.sin(Math.PI * t);

  for (const side of [-1, 1]) {
    const { thigh, shin, foot } = legs[side < 0 ? 'R' : 'L'];
    mesh(thigh, limb({ length: DIM.thigh, r0: th0, r1: th1, bulge: thB, radial: 16, rings: 8 }), M.pants);
    const ks = (y) => rAt(th0, th1, thB, (-y) / DIM.thigh) + 0.004;
    mesh(thigh, mergeGeometries([
      bandGeometry(ks(-DIM.thigh + 0.085), ks(-DIM.thigh + 0.085), 0.015, 20).translate(0, -DIM.thigh + 0.085, 0),
      bandGeometry(ks(-DIM.thigh + 0.035), ks(-DIM.thigh + 0.035), 0.015, 20).translate(0, -DIM.thigh + 0.035, 0),
    ]), M.leather);

    if (side < 0) {
      mesh(thigh, strapGeometry([-(th0 - 0.006), 0.04, 0.04], [-(th0 - 0.002), -0.06, 0.03], 0.022, 0.008, [0, 0, 1]), M.leather);
      mesh(thigh, ring(0.016, 0.016, 0.005, 16).rotateX(Math.PI / 2).translate(-(th0 - 0.002), -0.065, 0.025), M.trim);
    }

    // Knight greave shell + calf lames + beveled ridges
    mesh(shin, limb({ length: DIM.shin - 0.02, r0: sh0, r1: sh1, bulge: shB, radial: 18, rings: 10 }), M.armor, 0, -0.02, 0);
    const b = sh0 - 0.058;
    mesh(shin, mergeGeometries([
      sub(arcPlate(-0.045, -0.09, 0.067 + b, 0.065 + b, 0, 1.4, 12), 1),
      sub(arcPlate(-0.33, -0.375, 0.054 + b * 0.9, 0.052 + b * 0.9, 0, 1.5, 12), 1),
      sub(arcPlate(-0.13, -0.19, sh0 + 0.016, sh0 + 0.012, Math.PI, 1.35, 14), 1),
      arcPlate(-0.2, -0.26, sh0 + 0.011, sh1 + 0.012, Math.PI, 1.3, 14),
    ]), M.armor);
    mesh(shin, mergeGeometries([
      arcPlate(-0.183, -0.192, sh0 + 0.0165, sh0 + 0.0165, Math.PI, 1.35, 16),
      arcPlate(-0.252, -0.261, sh1 + 0.0125, sh1 + 0.0125, Math.PI, 1.3, 16),
    ]), M.bevel);

    // Faceted kite greave with central ridge and bevels
    {
      const T = [0, -0.06, 0.069 + b], Rt = [0.058 + b, -0.16, 0.058 + b], B = [0, -0.355, 0.051 + b * 0.9], Lf = [-0.058 - b, -0.16, 0.058 + b], C = [0, -0.16, 0.08 + b * 1.3];
      const kg = new THREE.BufferGeometry();
      kg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...T, ...C, ...Rt, ...T, ...Lf, ...C, ...C, ...Lf, ...B, ...C, ...B, ...Rt]), 3));
      kg.computeVertexNormals();
      planarGUV(kg, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
      mesh(shin, kg, M.armor);
      mesh(shin, mergeGeometries([
        arcPlate(-0.083, -0.092, 0.0675 + b, 0.0675 + b, 0, 1.4, 12),
        arcPlate(-0.366, -0.375, 0.0535 + b * 0.9, 0.0535 + b * 0.9, 0, 1.5, 12),
      ]), M.bevel);
    }

    // Kite poleyn knee guard + side wings + spike
    {
      const lean = -side * 0.26;
      const T = [0, 0.085, 0.082 + b], Rt = [0.05, 0.004, 0.072 + b], B = [0, -0.05, 0.08 + b], Lf = [-0.05, 0.004, 0.072 + b], C = [0, 0.012, 0.094 + b];
      const kp = new THREE.BufferGeometry();
      kp.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...T, ...C, ...Rt, ...T, ...Lf, ...C, ...C, ...Lf, ...B, ...C, ...B, ...Rt]), 3));
      kp.computeVertexNormals();
      planarGUV(kp, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
      const wings = [];
      for (const s of [-1, 1]) wings.push(place(kiteGeometry(0.012, 0.03, 0.03), s * (0.05 + b), -0.006, 0.03 + b * 0.5, 0, s * 0.6, 0));
      mesh(shin, mergeGeometries([kp, ...wings]).rotateZ(lean), M.armor);
      mesh(shin, wedge(0.038, 0.013, [0, 0.075, 0.083 + b], [0, 1, 0.12], [0, 0, 1], 0.05).rotateZ(lean), M.spike);
    }

    // Armored knight sabaton foot, instep lames, heel & sole welt
    const F = BODY.foot;
    mesh(foot, mergeGeometries([
      ellHigh(F.r[0], F.r[1], F.r[2], 18, 12).translate(...F.c),
      sub(place(ellHigh(0.046, 0.024, 0.041, 14, 8), 0, F.c[1] + F.r[1] - 0.015, 0.064, -0.35), 1),
      place(ellHigh(0.042, 0.021, 0.037, 14, 8), 0, F.c[1] + F.r[1] - 0.03, 0.11, -0.25),
      sub(boxGeometry(0.064, 0.034, 0.054, 0, -0.053, -0.062), 1),
    ]), M.armor);
    mesh(foot, ellHigh(F.r[0] + 0.006, 0.007, F.r[2] + 0.007, 22, 6), M.welt, 0, -0.062, F.c[2]);
  }
}

// ---------------------------------------------------------------- waist: spring-driven coat / tasset skirt
function buildSkirt({ pelvis, M, DIM, mesh, joint }) {
  const coat = [];
  COAT_PANELS.forEach((P, i) => {
    const sa = Math.sin(P.az), ca = Math.cos(P.az);
    const R0 = 1 / Math.hypot(sa / DIM.coatR, ca / (DIM.coatR * 0.69)) + P.out * 0.5;
    const anchor = joint(pelvis, sa * R0, DIM.coatY, ca * R0);
    anchor.rotation.y = P.az;
    const s0 = joint(anchor);
    const sk = P.skew ?? 0, w0 = P.w[0];
    const nF = Math.max(1, Math.round(P.w[2] / 0.09)) + 0.5, fph = i * 2.1 + 0.7;
    const L0 = P.len[0], L1 = P.len[1];
    const wAt = (d) => (d < L0 ? lerp(P.w[0], P.w[1], d / L0) : lerp(P.w[1], P.w[2], Math.min(1, (d - L0) / L1)));
    const pleat = (d0) => (x, y, z, u, gy) => {
      const d = d0 - gy, w = wAt(d);
      const s = (u - sheetOffset(w, w0, sk)) / w + 0.5;
      const ph = Math.PI * 2 * nF * (s + 0.05 * Math.sin(d * 9 + i * 1.9)) + fph + Math.PI;
      return 0.5 + 0.68 * (Math.sin(ph) + 0.35 * Math.sin(ph * 2.3 + 1.7)) - 0.9 * Math.max(0, 1 - d / 0.16);
    };
    const g0 = foldLines(skirtSheet(P.len[0], P.w[0], P.w[1], R0, 0.25, 0, 11 + i, [0.003, 0.015, nF, fph], 0, 1, sk, w0), pleat(0));
    mesh(s0, g0, M.coat);
    mesh(s0, g0, M.lining);
    const s1 = joint(s0, 0, -P.len[0], 0);
    const R1 = R0 + 0.25 * P.len[0];
    const fold = [0.015, 0.032, nF, fph];
    const sl = P.slant ?? 0;
    const g1 = foldLines(skirtSheet(P.len[1], P.w[1], P.w[2], R1, 0.25, 0.022, 31 + i, fold, 0, 0.45, sk, w0, sl), pleat(L0));
    mesh(s1, g1, M.coat);
    mesh(s1, g1, M.lining);
    const g2 = foldLines(skirtSheet(P.len[1], P.w[1], P.w[2], R1, 0.25, 0.022, 31 + i, fold, 0.45, 1, sk, w0, sl), pleat(L0));
    mesh(s1, g2, M.hem);
    mesh(s1, g2, M.lining);
    if (P.edge) {
      mesh(s0, sheetEdge(P.len[0], P.w[0], P.w[1], R0, P.edge, 1, 0.25, sk, w0), M.piping);
      mesh(s1, sheetEdge(P.len[1], P.w[1], P.w[2], R1, P.edge, 0.5, 0.25, sk, w0), M.piping);
    }
    const strips = [];
    const n = P.strips.length;
    const R2 = R1 + 0.25 * P.len[1];
    const wr = P.w[2] / Math.max(1, n);
    for (let k = 0; k < n; k++) {
      const sk01 = (k + 0.5) / n;
      const u = (sk01 - 0.5) * P.w[2] + sheetOffset(P.w[2], w0, sk);
      const a = u / R2;
      const sj = joint(s1, Math.sin(a) * R2, -P.len[1] - sl * (sk < 0 ? 1 - sk01 : sk01), (Math.cos(a) - 1) * R2);
      sj.rotation.y = a;
      const sw = Math.max(0.05, wr * 1.25);
      mesh(sj, foldLines(tatterStrip(P.strips[k], sw, { fork: !!P.fork[k], curl: 0.25, seed: 1000 + i * 31 + k * 7 }), ribbonCrease(sw, i * 3.1 + k * 1.7)), M.hem);
      strips.push({ joint: sj, len: P.strips[k], rest: a, phase: (i * 1.7 + k * 2.3) % (Math.PI * 2) });
    }
    coat.push({ anchor, segs: [s0, s1], def: P, strips, len: [P.len[0], P.len[1] + sl + (n ? Math.max(...P.strips) * 0.8 : 0)], r0: R0 });
  });
  return { coat };
}

// ---------------------------------------------------------------- back: spring-driven knight cape
function buildCape({ chest, M, mesh, joint }) {
  const streamers = [];
  CAPE_SHEETS.forEach((d, i) => {
    const base = joint(chest, ...d.at);
    base.rotation.y = d.ry;
    const s0 = joint(base);
    const g0 = partGeometry(`cape.${i}.a`);
    mesh(s0, g0, M.coat);
    mesh(s0, g0, M.lining);
    const s1 = joint(s0, 0, -d.len[0], 0);
    const g1 = partGeometry(`cape.${i}.b`);
    mesh(s1, g1, M.coat);
    mesh(s1, g1, M.lining);
    mesh(s1, partGeometry(`cape.${i}.c`), M.hem);
    streamers.push({ segs: [s0, s1], len: d.len, out: d.out });
  });
  return { streamers };
}

// ---------------------------------------------------------------- weapon: knight's longsword
export const SWORD_DIMS = {
  gripBack: HERO_DIM.gripBack, guard: HERO_DIM.guard, gem: HERO_DIM.gem, forte: HERO_DIM.forte,
  steelTip: HERO_DIM.steelTip, drawnTip: HERO_DIM.drawnTip, bladeBase: HERO_DIM.bladeBase, bladeTip: HERO_DIM.bladeTip,
};

function buildSword({ sword, M, mesh, joint }) {
  const D = SWORD_DIMS;
  mesh(sword, partGeometry('blade.forte'), M.armor);
  mesh(sword, partGeometry('blade.core'), M.blade);
  mesh(sword, partGeometry('blade.edge'), M.bladeTip);
  mesh(sword, limbGeometry({ length: 0.16, r0: 0.017, r1: 0.018, radial: 14, rings: 8 }), M.leather, 0, 0, -D.gripBack);
  {
    const H = swordHilt(D, { rim: true, ring: true });
    mesh(sword, mergeGeometries(H.armor), M.armor);
    mesh(sword, mergeGeometries(H.trim), M.trim);
  }
  mesh(sword, starGeometry(0.024, 0.035, 0.009, 0.032, 0.006), M.gem, 0, 0, D.gem);
  const gem = joint(sword, 0, 0, D.gem);
  return { gem };
}

export function swordHilt(D, { swept = true, gem = D.gem, rim = false, ring: pommelRing = false } = {}) {
  const armor = [
    ellHigh(0.036, 0.022, 0.024, 18, 12).translate(0, 0, D.guard + 0.004),
    kiteGeometry(0.022, 0.014, 0.05, { zNeg: 1.5 }).translate(0, 0, -0.135),
    spike(0.042, 0.013, [0, 0, D.guard - 0.008], [0, 0, -1], [1, 0, 0], 0, 6, 0.6),
  ];
  for (const s of [-1, 1]) {
    if (swept) {
      armor.push(spike(0.125, 0.019, [s * 0.026, 0, D.guard], [s, 0, 0.32], [0, 0, 1], 0.55, 8, 0.6));
      armor.push(spike(0.034, 0.008, [s * 0.11, 0, D.guard + 0.048], [-s * 0.4, 0, 0.9], [0, 0, 1], 0.1, 6));
    }
    armor.push(spike(0.042, 0.011, [s * 0.04, 0, D.guard - 0.006], [s * 0.7, 0, -0.7], [0, 0, -1], 0.2, 6, 0.6));
  }
  const trim = [
    ring(0.021, 0.021, 0.009, 16).rotateX(Math.PI / 2).translate(0, 0, D.guard - 0.014),
    ring(0.021, 0.021, 0.009, 16).rotateX(Math.PI / 2).translate(0, 0, -D.gripBack),
    ring(0.02, 0.02, 0.008, 16).rotateX(Math.PI / 2).translate(0, 0, -0.095),
    starGeometry(0.039, 0.055, 0.014, 0.028).translate(0, 0, gem),
  ];
  if (rim) trim.push(kiteGeometry(0.025, 0.009, 0.053, { zNeg: 1.5 }).translate(0, 0, -0.135));
  if (pommelRing) trim.push(ring(0.013, 0.013, 0.005, 16).rotateY(Math.PI / 2).translate(0, 0, -0.2));
  return { armor, trim };
}

export const WANDERER_ITEMS = [
  { id: 'wanderer.helm', slot: 'head', name: 'Knight Bascinet Helm', hidesHair: true, build: buildHelm },
  { id: 'wanderer.coat', slot: 'chest', name: 'Knight Cuirass Greatcoat', build: buildCoat },
  { id: 'wanderer.pauldron', slot: 'shoulders', name: 'Layered Knight Pauldrons', build: buildPauldron },
  { id: 'wanderer.arms', slot: 'arms', name: 'Knight Vambraces & Gauntlets', build: buildArms },
  { id: 'wanderer.legs', slot: 'legs', name: 'Armoured Greaves & Sabatons', build: buildLegs },
  { id: 'wanderer.skirt', slot: 'waist', name: 'Tassets & Coat Tails', build: buildSkirt },
  { id: 'wanderer.cape', slot: 'back', name: 'Knight Mantle Cape', build: buildCape },
  { id: 'wanderer.sword', slot: 'weapon', name: 'Moonlit Longsword', dims: SWORD_DIMS, build: buildSword },
];
