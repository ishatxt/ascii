import * as THREE from 'three';
import { mulberry32 } from '../../core/rng.js';
import { TAU } from '../../core/math.js';
import { RIVER_LAYOUT, inWater, smooth01 } from './layout.js';

// i++ living world (only built by riverWorld.js; no other map creates it):
//   - slanting golden god-rays over the Morning Sanctuary and Whispering Amber Woods
//   - golden butterflies and dawn fireflies around the Great Morning Pond and its flowers
//   - a small flock of silhouette birds that bursts from nearby trees on lightning or a heavy spell
//   - wet footprints leaving the water and flattened grass trails behind the ridden horse
//   - a persistent glowing blue-ash ring where the Protective Circle (ward) erupts
//   - the screen-edge frost / rain-mist mask written into the final pass (uFrost; 0 elsewhere)
// Everything is pooled: fixed-size bird and butterfly pools, one-frame re-emitted glyphs, and a
// tiny 96 x 96 trail texture for the grass shader. No per-frame allocations.

const HEAVY_SPELLS = new Set(['ward', 'grim', 'bolt', 'avada']);
const MAX_BIRDS = 24;
const TRAIL_N = 96;
const TRAIL_SIZE = 64; // metres covered by the local horse-trail map

const pick = (s, r) => s[Math.floor(r() * s.length)];

export function createPilgrimageLife({ treeSpots = [], poolStones = [], layout = RIVER_LAYOUT } = {}) {
  const L = layout;
  const MP = L.morningPond;
  const rng = mulberry32(0x1a7f3c21);

  let t = 0;
  let visible = true;
  let ready = false;
  let gameRef = null;
  let U = null;
  const offs = [];

  // ---- pools and counters ----
  const birds = Array.from({ length: MAX_BIRDS }, () => ({
    alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, seed: 0, size: 0.35,
  }));
  const flies = [];
  for (let i = 0; i < 30; i++) {
    const a = rng() * TAU;
    const rr = MP.r + 1.6 + rng() * (i < 18 ? 13 : 5);
    const butterfly = i < 18;
    flies.push({
      butterfly,
      hx: MP.x + Math.cos(a) * rr,
      hz: MP.z + Math.sin(a) * rr,
      hy: butterfly ? 0.65 + rng() * 1.15 : 0.45 + rng() * 1.6,
      phase: rng() * TAU,
      speed: 0.55 + rng() * 0.65,
      glyph: butterfly ? '*°v^x' : '·',
      size: butterfly ? 0.16 + rng() * 0.07 : 0.12 + rng() * 0.05,
      col: butterfly
        ? (rng() < 0.55 ? [1.55, 1.15, 0.26] : rng() < 0.5 ? [1.45, 0.72, 0.18] : [1.35, 1.25, 0.62])
        : (rng() < 0.5 ? [1.05, 1.42, 0.48] : [1.35, 1.15, 0.36]),
    });
  }

  const counters = {
    birdBursts: 0, birdsSpawned: 0, godRays: 0, shaftGlyphs: 0, butterflies: 0, pollen: 0,
    footprints: 0, wardRings: 0, wardMarks: 0, trailStamps: 0,
  };
  let rayAcc = 0;
  let pollenAcc = 0;
  let frost = 0;
  let wet = 0;
  let footDist = 0;
  let footSide = 1;
  let prevPx = NaN;
  let prevPz = NaN;

  // ---- horse trail map (grass shader opt-in) ----
  const trailGrid = new Float32Array(TRAIL_N * TRAIL_N);
  let trailTex = null;
  let trailInit = false;
  let trailAny = false;
  let trailDirty = false;
  let trailUploadT = 0;
  let trailOriginX = 0;
  let trailOriginZ = 0;
  let trailLastX = NaN;
  let trailLastZ = NaN;

  function trailRecenter(x, z) {
    trailOriginX = x - TRAIL_SIZE / 2;
    trailOriginZ = z - TRAIL_SIZE / 2;
    trailGrid.fill(0);
    trailAny = false;
    trailDirty = true;
    trailUploadT = 1;
    U?.uTrailBounds?.value?.set(trailOriginX, trailOriginZ, TRAIL_SIZE, visible ? 1 : 0);
  }

  function stampTrail(x, z, amount = 1) {
    if (!trailTex || !U || !Number.isFinite(x + z)) return;
    if (!trailInit || x < trailOriginX + 2 || z < trailOriginZ + 2 || x > trailOriginX + TRAIL_SIZE - 2 || z > trailOriginZ + TRAIL_SIZE - 2) {
      trailInit = true;
      trailRecenter(x, z);
    }
    const fx = ((x - trailOriginX) / TRAIL_SIZE) * TRAIL_N;
    const fz = ((z - trailOriginZ) / TRAIL_SIZE) * TRAIL_N;
    const rad = 1.15 / TRAIL_SIZE * TRAIL_N; // ~1.15 m half-width flattened swath
    const i0 = Math.max(0, Math.floor(fx - rad)), i1 = Math.min(TRAIL_N - 1, Math.ceil(fx + rad));
    const j0 = Math.max(0, Math.floor(fz - rad)), j1 = Math.min(TRAIL_N - 1, Math.ceil(fz + rad));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const dd = Math.hypot(i + 0.5 - fx, j + 0.5 - fz);
        if (dd > rad) continue;
        const k = 1 - dd / rad;
        const idx = j * TRAIL_N + i;
        const v = amount * (0.42 + 0.58 * k);
        if (v > trailGrid[idx]) trailGrid[idx] = v;
      }
    }
    trailAny = true;
    trailDirty = true;
    counters.trailStamps++;
  }

  function uploadTrail(dt) {
    if (!trailTex || !trailAny) return;
    const decay = Math.exp(-dt * 0.08); // flattened grass slowly springs back over ~20 s
    let maxV = 0;
    for (let i = 0; i < trailGrid.length; i++) {
      const v = trailGrid[i] * decay;
      trailGrid[i] = v < 0.006 ? 0 : v;
      if (trailGrid[i] > maxV) maxV = trailGrid[i];
    }
    if (maxV <= 0) trailAny = false;
    trailUploadT += dt;
    if (!trailDirty && !trailAny) return;
    if (trailUploadT < 0.10) return;
    trailUploadT = 0;
    const data = trailTex.image.data;
    for (let i = 0; i < trailGrid.length; i++) {
      const b = Math.min(255, Math.round(trailGrid[i] * 255));
      data[i * 4] = b; data[i * 4 + 1] = b; data[i * 4 + 2] = b; data[i * 4 + 3] = 255;
    }
    trailTex.needsUpdate = true;
    trailDirty = false;
  }

  // ---- birds ----
  function spawnBird(x, y, z, vx, vy, vz) {
    const b = birds.find((q) => !q.alive);
    if (!b) return false;
    b.alive = true;
    b.x = x; b.y = y; b.z = z;
    b.vx = vx; b.vy = vy; b.vz = vz;
    b.age = 0;
    b.life = 2.5 + rng() * 1.9;
    b.seed = rng() * TAU;
    b.size = 0.30 + rng() * 0.10;
    counters.birdsSpawned++;
    return true;
  }

  function burstBirds(x, z, strength = 1) {
    if (!visible || !Number.isFinite(x + z) || !gameRef) return 0;
    const near = [];
    for (const s of treeSpots) {
      if (!s || !Number.isFinite(s.x + s.z)) continue;
      const d2 = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z);
      if (d2 < 46 * 46) near.push({ s, d2 });
    }
    near.sort((a, b) => a.d2 - b.d2);
    const trees = near.slice(0, 3);
    let n = 0;
    if (!trees.length) {
      for (let i = 0; i < 10; i++) {
        const a = rng() * TAU;
        const rr = 2 + rng() * 5;
        const ox = x + Math.cos(a) * rr, oz = z + Math.sin(a) * rr;
        if (spawnBird(ox, 4.2 + rng() * 2.2, oz, Math.cos(a) * (2.0 + rng() * 2.2), 2.4 + rng() * 1.6, Math.sin(a) * (1.6 + rng() * 1.8) - 1.2)) n++;
      }
    } else {
      for (const { s } of trees) {
        const baseA = Math.atan2(s.z - z, s.x - x) + (rng() - 0.5) * 1.9;
        const count = 5 + Math.floor(rng() * 3);
        for (let i = 0; i < count; i++) {
          const a = baseA + (rng() - 0.5) * 1.1;
          const ox = s.x + (rng() - 0.5) * 1.6;
          const oz = s.z + (rng() - 0.5) * 1.6;
          const oy = 3.2 + rng() * 2.9;
          const sp = (2.1 + rng() * 2.4) * (0.8 + 0.3 * strength);
          if (spawnBird(ox, oy, oz, Math.cos(a) * sp, 2.3 + rng() * 1.9, Math.sin(a) * sp - 1.0)) n++;
        }
      }
    }
    counters.birdBursts++;
    return n;
  }

  // ---- ward blue-ash ring ----
  function spawnWardRing(pos) {
    if (!visible || !pos || !Number.isFinite(pos.x + pos.z) || !gameRef) return;
    const fxB = gameRef.fx?.alpha, fxA = gameRef.fx?.add;
    if (!fxB && !fxA) return;
    const R = 3.2; // matches the ward ring radius; cosmetic only
    const count = 48;
    let marks = 0;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + (rng() - 0.5) * 0.18;
      const rr = R + (rng() - 0.5) * 0.26;
      const glow = i % 3 === 0;
      fxB?.spawn({
        x: pos.x + Math.cos(a) * rr, y: 0.075 + rng() * 0.015, z: pos.z + Math.sin(a) * rr,
        life: 16 + rng() * 8, size: 0.15 + rng() * 0.10, sizeEnd: 0.11,
        glyph: pick('*·°+.,', rng),
        color: glow ? [0.42, 0.80, 1.25] : [0.23, 0.33, 0.46],
        colorEnd: glow ? [0.10, 0.22, 0.40] : [0.10, 0.12, 0.16],
        alpha: 0.72, alphaEnd: 0, flicker: glow ? 0.30 : 0.06,
      });
      marks++;
      if (glow && fxA) {
        fxA.spawn({
          x: pos.x + Math.cos(a) * rr, y: 0.10, z: pos.z + Math.sin(a) * rr,
          life: 10 + rng() * 6, size: 0.16 + rng() * 0.06, sizeEnd: 0.09,
          glyph: pick('*°+', rng), color: [0.24, 0.62, 1.02], colorEnd: [0.08, 0.20, 0.36],
          alpha: 0.55, alphaEnd: 0, flicker: 0.34,
        });
        marks++;
      }
    }
    // scattered blue-ash dust inside the ring
    for (let i = 0; i < 16; i++) {
      const a = rng() * TAU, rr = Math.sqrt(rng()) * (R - 0.5);
      fxB?.spawn({
        x: pos.x + Math.cos(a) * rr, y: 0.065, z: pos.z + Math.sin(a) * rr,
        life: 12 + rng() * 7, size: 0.11 + rng() * 0.07, sizeEnd: 0.08,
        glyph: ".,'`", color: [0.18, 0.27, 0.38], colorEnd: [0.08, 0.09, 0.12],
        alpha: 0.5, alphaEnd: 0, flicker: 0.05,
      });
      marks++;
    }
    counters.wardRings++;
    counters.wardMarks += marks;
  }

  function setup(game) {
    if (ready || !game) return;
    ready = true;
    gameRef = game;
    U = game.U ?? null;
    if (U) {
      trailTex = new THREE.DataTexture(new Uint8Array(TRAIL_N * TRAIL_N * 4), TRAIL_N, TRAIL_N, THREE.RGBAFormat);
      trailTex.magFilter = THREE.LinearFilter;
      trailTex.minFilter = THREE.LinearFilter;
      trailTex.generateMipmaps = false;
      trailTex.needsUpdate = true;
      if (U.uTrailTex) U.uTrailTex.value = trailTex;
      U.uTrailBounds?.value?.set(0, 0, 0, 0);
    }
    const ev = game.events;
    if (ev?.on) {
      offs.push(ev.on('player:cast', (d) => {
        if (!d || !HEAVY_SPELLS.has(d.spell)) return;
        const p = game.player?.position;
        if (p && Number.isFinite(p.x + p.z)) burstBirds(p.x, p.z, 1);
      }));
      offs.push(ev.on('player:ward', (d) => {
        if (!d || !d.on) return;
        spawnWardRing(game.player?.position);
      }));
    }
    const u = game.pipeline?.finalMat?.uniforms?.uFrost;
    if (u) u.value = 0;
  }

  function setVisible(on) {
    visible = !!on;
    if (!visible) {
      frost = 0;
      const u = gameRef?.pipeline?.finalMat?.uniforms?.uFrost;
      if (u) u.value = 0;
      if (U?.uTrailBounds?.value) U.uTrailBounds.value.w = 0;
    } else if (U?.uTrailBounds?.value) {
      U.uTrailBounds.value.w = trailInit ? 1 : 0;
    }
  }

  function update(dt, game, state = {}) {
    if (!(dt >= 0) || !Number.isFinite(dt)) dt = 0;
    t += dt;
    gameRef = game ?? gameRef;
    if (!gameRef) return;
    const focus = gameRef.U?.uFocus?.value;
    const fxB = gameRef.fx?.alpha;
    const fxA = gameRef.fx?.add;
    if (!visible) return;
    const { stormK = 0, morningK = 0, twilightK = 0, dPond = 999 } = state;

    // ---- screen-edge frost mask (final pass; melts out with the storm) ----
    const targetFrost = smooth01((stormK - 0.22) / 0.68) * (1 - smooth01((118 - dPond) / 42));
    if (dt > 0) frost += (targetFrost - frost) * (1 - Math.exp(-dt * 2.2));
    if (!(frost >= 0)) frost = 0;
    const frostU = gameRef.pipeline?.finalMat?.uniforms?.uFrost;
    if (frostU) frostU.value = frost;

    // ---- horse flattened-grass trail ----
    const horse = gameRef.player?.horse;
    const riding = gameRef.player?.state === 'ride' || horse?.mode === 'ridden';
    const hp = horse?.position;
    if (trailTex && riding && hp && Number.isFinite(hp.x + hp.z) && (horse.speed ?? 0) > 0.9) {
      if (!Number.isFinite(trailLastX)) {
        trailLastX = hp.x; trailLastZ = hp.z;
        stampTrail(hp.x, hp.z, 1);
      } else {
        const dx = hp.x - trailLastX, dz = hp.z - trailLastZ;
        const d = Math.hypot(dx, dz);
        if (d > 0.22 && d < 12) {
          const steps = Math.ceil(d / 0.45);
          for (let k = 1; k <= steps; k++) stampTrail(trailLastX + (dx * k) / steps, trailLastZ + (dz * k) / steps, 1);
          trailLastX = hp.x; trailLastZ = hp.z;
        } else if (d >= 12) {
          trailLastX = hp.x; trailLastZ = hp.z;
        }
      }
    } else {
      trailLastX = NaN; trailLastZ = NaN;
    }
    if (dt > 0) uploadTrail(dt);

    // ---- wet footprints leaving the water ----
    const player = gameRef.player;
    const pp = player?.position;
    if (pp && Number.isFinite(pp.x + pp.z)) {
      const inside = inWater(pp.x, pp.z, 0.35);
      if (inside) wet = 4.5;
      else wet = Math.max(0, wet - dt);
      const moved = Number.isFinite(prevPx) ? Math.hypot(pp.x - prevPx, pp.z - prevPz) : 0;
      const walking = moved > 0.0005 && moved < 1.5 && !riding;
      if (walking && wet > 0 && !inside) {
        footDist += moved;
        if (footDist >= 0.58) {
          footDist = 0;
          footSide = -footSide;
          const yaw = Number.isFinite(player.yaw) ? player.yaw : 0;
          const ox = pp.x + Math.cos(yaw) * 0.15 * footSide;
          const oz = pp.z - Math.sin(yaw) * 0.15 * footSide;
          fxB?.spawn({
            x: ox, y: 0.085, z: oz,
            life: 7.2, size: 0.15, sizeEnd: 0.10, glyph: ".,'",
            color: [0.43, 0.60, 0.76], colorEnd: [0.18, 0.24, 0.30],
            alpha: 0.62, alphaEnd: 0, flicker: 0.05,
          });
          counters.footprints++;
        }
      } else {
        footDist = 0;
      }
      prevPx = pp.x; prevPz = pp.z;
    }

    if (dt <= 0 || !fxA || !fxB || !focus) return;

    // ---- silhouette bird flock (lightning / heavy cast bursts) ----
    for (const b of birds) {
      if (!b.alive) continue;
      b.age += dt;
      if (b.age >= b.life) {
        b.alive = false;
        continue;
      }
      const drag = Math.exp(-dt * 0.34);
      b.x += (b.vx + Math.sin(t * 3.2 + b.seed) * 0.35) * dt;
      b.y += (b.vy + Math.sin(t * 13.5 + b.seed) * 0.45) * dt;
      b.z += (b.vz + Math.cos(t * 2.8 + b.seed) * 0.35) * dt;
      b.vx *= drag; b.vz *= drag;
      b.vy = b.vy * Math.exp(-dt * 0.16) + 0.12 * dt;
      const k = b.age / b.life;
      const alpha = smooth01(k / 0.07) * (1 - smooth01((k - 0.72) / 0.28));
      const flap = Math.sin(t * 14.5 + b.seed) > 0 ? '^' : 'v';
      fxB.spawn({
        x: b.x, y: b.y, z: b.z,
        life: dt * 1.7 + 0.012, size: b.size, sizeEnd: b.size * 0.9,
        glyph: flap, color: [0.16, 0.20, 0.27], alpha: 0.90 * alpha, alphaEnd: 0.72 * alpha * 0.9,
      });
    }

    // ---- golden god-rays through the amber woods and over Morning Pond ----
    if (morningK > 0.04 && dPond < 112) {
      const nearK = smooth01((112 - dPond) / 62) * morningK;
      rayAcc += dt * 2.2 * nearK;
      while (rayAcc >= 1) {
        rayAcc -= 1;
        counters.godRays++;
        let ax, az;
        if (dPond < 74) {
          const a = rng() * TAU;
          const rr = MP.r * 0.25 + rng() * MP.r * 1.35;
          ax = MP.x + Math.cos(a) * rr;
          az = MP.z + Math.sin(a) * rr;
        } else {
          ax = focus.x + (rng() - 0.5) * 34;
          az = focus.z + (rng() - 0.5) * 28;
        }
        const gy = 4.7 + rng() * 4.4;
        const n = 4 + Math.floor(rng() * 3);
        const sx = -0.30 - rng() * 0.16, sz = 0.12 + rng() * 0.14;
        const col = rng() < 0.5 ? [1.05, 0.88, 0.48] : [0.95, 0.78, 0.40];
        for (let k = 0; k < n; k++) {
          const d = k * 0.92 + rng() * 0.32;
          fxA.spawn({
            x: ax + sx * d, y: gy - d * 0.82, z: az + sz * d,
            vx: -0.10 - rng() * 0.08, vy: -0.14 - rng() * 0.06, vz: 0.04,
            life: 4.6 + rng() * 2.2, size: 0.38 + rng() * 0.24, sizeEnd: 0.28,
            glyph: '/\\|',
            color: [col[0] * morningK, col[1] * morningK, col[2] * morningK],
            alpha: (0.10 + rng() * 0.06) * morningK, alphaEnd: 0, flicker: 0.16,
          });
          counters.shaftGlyphs++;
        }
      }
    }

    // ---- golden butterflies and dawn fireflies around the autumn pond and flowers ----
    const dFocusPond = Math.hypot(focus.x - MP.x, focus.z - MP.z);
    const flyK = morningK * smooth01((68 - dFocusPond) / 26);
    if (flyK > 0.03) {
      for (const f of flies) {
        const a = f.phase + t * f.speed;
        const x = f.hx + Math.cos(a) * (1.1 + 0.5 * Math.sin(a * 0.7 + f.phase));
        const z = f.hz + Math.sin(a * 0.83 + 0.6) * (1.1 + 0.4 * Math.cos(a * 1.1));
        const y = f.hy + Math.sin(t * (f.butterfly ? 2.2 : 1.35) + f.phase) * (f.butterfly ? 0.34 : 0.22);
        const pulse = f.butterfly
          ? 0.72 + 0.28 * Math.sin(t * 12.0 + f.phase)
          : Math.max(0, Math.sin(t * 1.8 + f.phase)) ** 2;
        if (pulse < 0.08) continue;
        fxA.spawn({
          x, y, z, life: dt * 1.55 + 0.002, size: f.size, sizeEnd: f.size,
          glyph: f.glyph,
          color: [f.col[0] * flyK * pulse, f.col[1] * flyK * pulse, f.col[2] * flyK * pulse],
          alpha: 0.88 * flyK * pulse, alphaEnd: 0.55 * flyK * pulse, flicker: 0.18,
        });
        counters.butterflies++;
      }
    }

    // ---- warm golden pollen drifting through the meadow and amber woods ----
    if (morningK > 0.04) {
      pollenAcc += dt * 9 * morningK;
      while (pollenAcc >= 1) {
        pollenAcc -= 1;
        fxA.spawn({
          x: focus.x + (rng() - 0.5) * 35,
          y: 0.45 + rng() * 3.4,
          z: focus.z + (rng() - 0.5) * 31,
          vx: 0.20 + rng() * 0.34, vy: 0.08 + rng() * 0.22, vz: -0.10 + rng() * 0.22,
          life: 4.0 + rng() * 2.8, size: 0.10 + rng() * 0.05, sizeEnd: 0.04,
          glyph: '·°*', color: [1.25 * morningK, 1.02 * morningK, 0.40 * morningK],
          alpha: 0.60 * morningK, alphaEnd: 0, flicker: 0.30,
        });
        counters.pollen++;
      }
    }

    // twilight wind-whipped mist is emitted by the ambience itself (it owns the sky ramp);
    // the unused `twilightK` stays available for callers that want to drive extra cues.
    void twilightK;
  }

  function stats() {
    let maxTrail = 0;
    for (let i = 0; i < trailGrid.length; i++) if (trailGrid[i] > maxTrail) maxTrail = trailGrid[i];
    return {
      ...counters,
      frost,
      wet,
      trailStrength: maxTrail,
      activeBirds: birds.reduce((n, b) => n + (b.alive ? 1 : 0), 0),
      trailReady: !!trailTex,
    };
  }

  return {
    setup,
    update,
    setVisible,
    burstAt: burstBirds,
    spawnWardRing,
    stats,
    get frost() { return frost; },
    _treeSpots: treeSpots,
    _poolStones: poolStones,
  };
}
