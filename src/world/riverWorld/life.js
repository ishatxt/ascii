import * as THREE from 'three';
import { mulberry32 } from '../../core/rng.js';
import { TAU } from '../../core/math.js';
import { RIVER_LAYOUT, inWater, smooth01 } from './layout.js';

// i++ living world (built only by riverWorld/ambience.js; no other map creates it):
//   - slanting translucent ASCII god-rays (/ | \\) tinted by the day-night phase
//   - butterflies and golden pollen in the morning and afternoon, changing into glowing
//     fireflies among the pond and trees in the evening and at night
//   - a small pooled flock of silhouette birds (^ v) startled from the nearest trees by
//     night lightning or a heavy spell
//   - wet footprints when the hero steps out of a water pool, and flattened-grass trails behind
//     the walking hero and the ridden horse (opt-in uTrailTex / uTrailBounds on the grass shader)
//   - a fading blue-ash ember ring where Spell #1 (Protective Circle) erupts, with lingering blue
//     embers and an optional flinch reaction on enemies caught near the ring
// Everything is pooled: fixed-size bird/firefly pools, short-lived glyph particles from the
// shared pools, and one 96 x 96 trail texture. No per-frame allocations.

const HEAVY_SPELLS = new Set(['destruct', 'grim', 'avada']); // casts that startle the bird flock
const MAX_BIRDS = 24;
const MAX_BUTTERFLIES = 18;
const MAX_FIREFLIES = 26;
const TRAIL_N = 96;
const TRAIL_SIZE = 64; // metres covered by the local trail map
const WARD_R = 3.2; // matches the Protective Circle's blue-fire ring radius (spells.js)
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
  let offs = [];

  // ---- birds ----
  const birds = Array.from({ length: MAX_BIRDS }, () => ({
    alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, seed: 0, size: 0.35,
  }));
  let lastBurstT = -10;

  // ---- butterflies anchored round the Great Morning Pond and its meadow ----
  const butterflies = [];
  for (let i = 0; i < MAX_BUTTERFLIES; i++) {
    const a = rng() * TAU;
    const rr = MP.r + 1.6 + rng() * 13;
    butterflies.push({
      hx: MP.x + Math.cos(a) * rr,
      hz: MP.z + Math.sin(a) * rr,
      hy: 0.65 + rng() * 1.15,
      phase: rng() * TAU,
      speed: 0.55 + rng() * 0.65,
      glyph: pick('*°v^x', rng),
      size: 0.16 + rng() * 0.07,
      col: rng() < 0.55 ? [1.55, 1.15, 0.26] : rng() < 0.5 ? [1.45, 0.72, 0.18] : [1.35, 1.25, 0.62],
    });
  }

  // ---- fireflies that drift around the current focus at dusk and night ----
  const fireflies = [];
  for (let i = 0; i < MAX_FIREFLIES; i++) {
    fireflies.push({
      a: rng() * TAU,
      r: 5 + rng() * 21,
      y: 0.45 + rng() * 2.0,
      speed: 0.35 + rng() * 0.55,
      phase: rng() * TAU,
      size: 0.12 + rng() * 0.09,
      glyph: rng() < 0.72 ? '·' : '*',
      tw: 0.8 + rng() * 1.2,
    });
  }

  const counters = {
    birdBursts: 0, birdsSpawned: 0, godRays: 0, shaftGlyphs: 0,
    butterflies: 0, pollen: 0, fireflies: 0,
    footprints: 0, wardRings: 0, wardMarks: 0, enemyReacts: 0, enemyEmbers: 0,
    trailStamps: 0,
  };
  let rayAcc = 0;
  let pollenAcc = 0;
  let wetT = 0;
  let wasWet = false;
  let walkAcc = 0;
  let footDist = 0;
  let footSide = 1;
  let prevPx = NaN;
  let prevPz = NaN;

  // ---- grass-trail map (opt-in uTrailTex / uTrailBounds on the grass shader) ----
  const trailGrid = new Float32Array(TRAIL_N * TRAIL_N);
  let trailTex = null;
  let trailInit = false;
  let trailAny = false;
  let trailDirty = false;
  let trailUploadT = 0;
  let trailOriginX = 0;
  let trailOriginZ = 0;

  function trailRecenter(x, z) {
    trailOriginX = x - TRAIL_SIZE / 2;
    trailOriginZ = z - TRAIL_SIZE / 2;
    trailGrid.fill(0);
    trailAny = false;
    trailDirty = true;
    trailUploadT = 1;
    U?.uTrailBounds?.value?.set(trailOriginX, trailOriginZ, TRAIL_SIZE, visible ? 1 : 0);
  }

  function stampTrail(x, z, amount = 1, width = 1.15) {
    if (!trailTex || !Number.isFinite(x + z)) return;
    if (!trailInit || x < trailOriginX + 2 || z < trailOriginZ + 2 || x > trailOriginX + TRAIL_SIZE - 2 || z > trailOriginZ + TRAIL_SIZE - 2) {
      trailInit = true;
      trailRecenter(x, z);
    }
    const fx = ((x - trailOriginX) / TRAIL_SIZE) * TRAIL_N;
    const fz = ((z - trailOriginZ) / TRAIL_SIZE) * TRAIL_N;
    const rad = Math.max(1, (width / TRAIL_SIZE) * TRAIL_N);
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
    if (!trailTex || (!trailAny && !trailDirty)) return;
    if (trailAny) {
      const decay = Math.exp(-dt * 0.075); // flattened grass slowly springs back over ~25 s
      let maxV = 0;
      for (let i = 0; i < trailGrid.length; i++) {
        const v = trailGrid[i] * decay;
        trailGrid[i] = v < 0.006 ? 0 : v;
        if (trailGrid[i] > maxV) maxV = trailGrid[i];
      }
      if (maxV <= 0) {
        trailAny = false;
        trailDirty = true;
      }
    }
    trailUploadT += dt;
    if (!trailDirty && trailUploadT < 0.10) return;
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
    if (!visible || !Number.isFinite(x + z)) return 0;
    if (t - lastBurstT < 0.45) return 0;
    lastBurstT = t;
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

  function updateBirds(dt, fxA) {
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
      fxA.spawn({
        x: b.x, y: b.y, z: b.z,
        life: dt * 1.7 + 0.012, size: b.size, sizeEnd: b.size * 0.9,
        glyph: flap, color: [0.17, 0.21, 0.28], alpha: 0.90 * alpha, alphaEnd: 0.72 * alpha * 0.9,
      });
    }
  }

  // ---- blue-ash ember ring on Spell #1 (Protective Circle) ----
  function flinchEnemy(ref) {
    if (!ref) return false;
    try {
      if (typeof ref.brain?.startReact === 'function') {
        ref.brain.startReact('flinch');
        return true;
      }
      if (typeof ref.flinch === 'number') {
        ref.flinch = Math.min(1.2, ref.flinch + 0.25);
        return true;
      }
      if (typeof ref.hitT === 'number') {
        ref.hitT = Math.max(ref.hitT, 0.45);
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  function enemyList() {
    const out = [];
    const g = gameRef;
    if (!g) return out;
    const targets = g.spells?.targets;
    if (Array.isArray(targets)) {
      for (const q of targets) {
        if (!q || q.dead || !Number.isFinite(q.x + q.z)) continue;
        out.push({ x: q.x, z: q.z, ref: q });
      }
    }
    const boss = g.boss ?? g.dragon;
    if (boss && (boss.isTargetable?.() ?? true)) {
      const bp = boss.position;
      if (bp && Number.isFinite(bp.x + bp.z)) out.push({ x: bp.x, z: bp.z, ref: boss });
    }
    const list = g.enemies;
    if (Array.isArray(list)) {
      for (const e of list) {
        if (!e || e.dead) continue;
        const ex = e.position?.x ?? e.x, ez = e.position?.z ?? e.z;
        if (Number.isFinite(ex + ez)) out.push({ x: ex, z: ez, ref: e });
      }
    }
    return out;
  }

  function spawnWardRing(pos) {
    if (!visible || !pos || !Number.isFinite(pos.x + pos.z) || !gameRef) return;
    const fxB = gameRef.fx?.alpha, fxA = gameRef.fx?.add;
    if (!fxB && !fxA) return;
    const R = WARD_R;
    let marks = 0;
    // blue-ember ring on the ground
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU + (rng() - 0.5) * 0.18;
      const rr = R + (rng() - 0.5) * 0.26;
      const glow = i % 3 === 0;
      fxB?.spawn({
        x: pos.x + Math.cos(a) * rr, y: 0.075 + rng() * 0.015, z: pos.z + Math.sin(a) * rr,
        life: 15 + rng() * 7, size: 0.15 + rng() * 0.10, sizeEnd: 0.11,
        glyph: pick('*·°+.,', rng),
        color: glow ? [0.42, 0.80, 1.25] : [0.23, 0.33, 0.46],
        colorEnd: glow ? [0.10, 0.22, 0.40] : [0.10, 0.12, 0.16],
        alpha: 0.72, alphaEnd: 0, flicker: glow ? 0.30 : 0.06,
      });
      marks++;
      if (glow && fxA) {
        fxA.spawn({
          x: pos.x + Math.cos(a) * rr, y: 0.10, z: pos.z + Math.sin(a) * rr,
          life: 9 + rng() * 6, size: 0.16 + rng() * 0.06, sizeEnd: 0.09,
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
        life: 11 + rng() * 7, size: 0.11 + rng() * 0.07, sizeEnd: 0.08,
        glyph: ".,'`", color: [0.18, 0.27, 0.38], colorEnd: [0.08, 0.09, 0.12],
        alpha: 0.5, alphaEnd: 0, flicker: 0.05,
      });
      marks++;
    }
    counters.wardRings++;
    counters.wardMarks += marks;

    // enemies near or inside the blue-fire ring: lingering blue embers + a flinch where supported
    for (const e of enemyList()) {
      if (Math.hypot(e.x - pos.x, e.z - pos.z) > R + 1.0) continue;
      let embers = 0;
      for (let i = 0; i < 12; i++) {
        const a = rng() * TAU;
        const rr = 0.25 + rng() * 0.55;
        fxA?.spawn({
          x: e.x + Math.cos(a) * rr, y: 0.45 + rng() * 1.35, z: e.z + Math.sin(a) * rr,
          vx: (rng() - 0.5) * 0.22, vy: 0.12 + rng() * 0.28, vz: (rng() - 0.5) * 0.22,
          life: 1.8 + rng() * 1.8, size: 0.14 + rng() * 0.08, sizeEnd: 0.06,
          glyph: pick('*°·+', rng),
          color: i % 3 === 0 ? [0.95, 1.45, 2.5] : [0.32, 0.68, 1.35],
          colorEnd: [0.08, 0.20, 0.42], alpha: 0.85, alphaEnd: 0, flicker: 0.36, drag: 0.6,
        });
        embers++;
      }
      counters.enemyEmbers += embers;
      if (flinchEnemy(e.ref)) counters.enemyReacts++;
    }
  }

  // ---- footprints + grass trail ----
  function spawnWetFootprint(pp, yaw) {
    const fxB = gameRef?.fx?.alpha;
    if (!fxB) return;
    const side = footSide;
    footSide = -footSide;
    const ox = pp.x + Math.cos(yaw) * 0.16 * side - Math.sin(yaw) * 0.10;
    const oz = pp.z - Math.sin(yaw) * 0.16 * side - Math.cos(yaw) * 0.10;
    fxB.spawn({
      x: ox, y: 0.085, z: oz,
      life: 7.2, size: 0.15, sizeEnd: 0.10, glyph: pick(".,'", rng),
      color: [0.43, 0.60, 0.76], colorEnd: [0.18, 0.24, 0.30],
      alpha: 0.62, alphaEnd: 0, flicker: 0.05,
    });
    counters.footprints++;
  }

  function updatePlayerTrail(dt, game) {
    const pl = game.player;
    const pp = pl?.position;
    if (!pp || !Number.isFinite(pp.x + pp.z)) return;
    const st = pl.state;
    const riding = st === 'ride' || pl.mounted === true || pl.horse?.mode === 'ridden';
    const flying = st === 'fly' || pl.flight?.active === true;

    const moved = Number.isFinite(prevPx) ? Math.hypot(pp.x - prevPx, pp.z - prevPz) : 0;
    const dx = Number.isFinite(prevPx) ? pp.x - prevPx : 0;
    const dz = Number.isFinite(prevPz) ? pp.z - prevPz : 0;
    const teleported = moved > 12;

    if (!teleported) {
      if (!flying && riding && trailTex && moved > 0.22) {
        const steps = Math.min(10, Math.ceil(moved / 0.45));
        for (let k = 1; k <= steps; k++) {
          const u = k / steps;
          stampTrail(prevPx + dx * u, prevPz + dz * u, 1, 1.15);
        }
      } else if (!flying && !riding) {
        walkAcc += moved;
        if (trailTex && walkAcc >= 0.30 && moved > 0.01) {
          walkAcc = 0;
          stampTrail(pp.x, pp.z, 0.55, 0.62);
        }
        // wet footprints: after stepping out of a pool, a fading trail of damp steps on dry ground
        const wetNow = inWater(pp.x, pp.z, -0.25);
        if (wetNow) {
          wasWet = true;
        } else if (wasWet) {
          wasWet = false;
          wetT = 7.0;
          footDist = 0;
          footSide = 1;
        }
        if (wetT > 0) {
          wetT = Math.max(0, wetT - dt);
          footDist += moved;
          if (footDist >= 0.58 && moved > 0.005) {
            footDist = 0;
            const yaw = Number.isFinite(pl.yaw) ? pl.yaw : Math.atan2(dx, dz);
            spawnWetFootprint(pp, yaw);
          }
        }
      }
    } else {
      walkAcc = 0;
      footDist = 0;
      wasWet = false;
      wetT = 0;
    }
    prevPx = pp.x;
    prevPz = pp.z;
  }

  // ---- god-rays / butterflies / pollen / fireflies ----
  function emitGodRays(dt, game, state, fxA) {
    const morningK = state.morningK ?? 0;
    const afternoonK = state.afternoonK ?? 0;
    const eveningK = state.eveningK ?? 0;
    const nightK = state.nightK ?? 0;
    const strength = morningK * 0.95 + afternoonK * 0.58 + eveningK * 1.05 + nightK * 0.36;
    if (strength < 0.04) return;
    const focus = game.U.uFocus.value;
    const dPond = state.dPond ?? Math.hypot(focus.x - MP.x, focus.z - MP.z);
    rayAcc += dt * 2.1 * strength * qualityK(game);
    rayAcc = Math.min(rayAcc, 4);
    const col = [
      1.05 * morningK + 1.12 * afternoonK + 1.42 * eveningK + 0.52 * nightK,
      0.90 * morningK + 1.02 * afternoonK + 0.66 * eveningK + 0.66 * nightK,
      0.55 * morningK + 0.78 * afternoonK + 0.24 * eveningK + 0.92 * nightK,
    ];
    const low = Math.max(morningK, eveningK) + 0.4 * nightK;
    const sx = -(0.20 + 0.26 * low - 0.08 * afternoonK);
    const sz = 0.07 + 0.08 * low;
    while (rayAcc >= 1) {
      rayAcc -= 1;
      counters.godRays++;
      let ax, az;
      if (dPond < 90) {
        const a = rng() * TAU;
        const rr = MP.r * 0.25 + rng() * MP.r * 1.35;
        ax = MP.x + Math.cos(a) * rr;
        az = MP.z + Math.sin(a) * rr;
      } else {
        ax = focus.x + (rng() - 0.5) * 36;
        az = focus.z + (rng() - 0.5) * 30;
      }
      const gy = 4.2 + rng() * 4.2;
      const n = 4 + Math.floor(rng() * 3);
      for (let k = 0; k < n; k++) {
        const d = k * 0.92 + rng() * 0.32;
        fxA.spawn({
          x: ax + sx * d, y: gy - d * 0.86, z: az + sz * d,
          vx: -0.08 - rng() * 0.07, vy: -0.12 - rng() * 0.06, vz: 0.03,
          life: 4.6 + rng() * 2.2, size: 0.34 + rng() * 0.22, sizeEnd: 0.26,
          glyph: pick('/\\|', rng),
          color: [col[0] * strength, col[1] * strength, col[2] * strength],
          alpha: (0.10 + rng() * 0.05) * strength, alphaEnd: 0, flicker: 0.16,
        });
        counters.shaftGlyphs++;
      }
    }
  }

  function emitButterfliesAndPollen(dt, game, state, focus, fxA) {
    const morningK = state.morningK ?? 0;
    const afternoonK = state.afternoonK ?? 0;
    const dayK = morningK + 0.85 * afternoonK;
    const dPond = state.dPond ?? Math.hypot(focus.x - MP.x, focus.z - MP.z);
    const flyK = dayK * smooth01((70 - dPond) / 26);
    if (flyK > 0.03) {
      for (const f of butterflies) {
        const a = f.phase + t * f.speed;
        const x = f.hx + Math.cos(a) * (1.1 + 0.5 * Math.sin(a * 0.7 + f.phase));
        const z = f.hz + Math.sin(a * 0.83 + 0.6) * (1.1 + 0.4 * Math.cos(a * 1.1));
        const y = f.hy + Math.sin(t * 2.2 + f.phase) * 0.34;
        const pulse = 0.72 + 0.28 * Math.sin(t * 12.0 + f.phase);
        fxA.spawn({
          x, y, z, life: dt * 1.55 + 0.002, size: f.size, sizeEnd: f.size,
          glyph: f.glyph,
          color: [f.col[0] * flyK * pulse, f.col[1] * flyK * pulse, f.col[2] * flyK * pulse],
          alpha: 0.88 * flyK * pulse, alphaEnd: 0.55 * flyK * pulse, flicker: 0.18,
        });
        counters.butterflies++;
      }
    }

    // golden pollen drifting through the morning and afternoon meadow
    const pollenK = morningK + 0.8 * afternoonK;
    if (pollenK > 0.04) {
      pollenAcc += dt * 8.0 * pollenK * qualityK(game);
      pollenAcc = Math.min(pollenAcc, 6);
      const pr = 1.20 * morningK + 1.25 * afternoonK;
      const pg = 1.00 * morningK + 1.12 * afternoonK;
      const pb = 0.42 * morningK + 0.62 * afternoonK;
      while (pollenAcc >= 1) {
        pollenAcc -= 1;
        fxA.spawn({
          x: focus.x + (rng() - 0.5) * 34,
          y: 0.45 + rng() * 3.3,
          z: focus.z + (rng() - 0.5) * 30,
          vx: 0.18 + rng() * 0.32, vy: 0.08 + rng() * 0.22, vz: -0.10 + rng() * 0.22,
          life: 4.0 + rng() * 2.8, size: 0.10 + rng() * 0.05, sizeEnd: 0.04,
          glyph: pick('·°*', rng), color: [pr, pg, pb],
          alpha: 0.60 * pollenK, alphaEnd: 0, flicker: 0.30,
        });
        counters.pollen++;
      }
    }
  }

  function emitFireflies(dt, game, state, focus, fxA) {
    const eveningK = state.eveningK ?? 0;
    const nightK = state.nightK ?? 0;
    const fireflyK = eveningK * 0.85 + nightK;
    if (fireflyK < 0.04) return;
    for (const f of fireflies) {
      const a = f.a + t * f.speed;
      const x = focus.x + Math.cos(a) * f.r + Math.sin(t * 0.7 + f.phase) * 0.9;
      const z = focus.z + Math.sin(a * 0.83 + f.phase) * f.r * 0.84 + Math.cos(t * 0.6 + f.phase) * 0.9;
      const y = f.y + Math.sin(t * 1.35 + f.phase) * 0.35;
      const pulse = Math.max(0, Math.sin(t * f.tw + f.phase)) ** 2;
      if (pulse < 0.06) continue;
      fxA.spawn({
        x, y, z, life: dt * 1.6 + 0.002, size: f.size, sizeEnd: f.size * 0.85,
        glyph: f.glyph,
        color: [1.45 * fireflyK * pulse, 1.70 * fireflyK * pulse, 0.52 * fireflyK * pulse],
        alpha: 0.90 * fireflyK * pulse, alphaEnd: 0.62 * fireflyK * pulse, flicker: 0.22,
      });
      counters.fireflies++;
    }
  }

  function qualityK(game) {
    const q = game?.settings?.quality;
    return q === 0 ? 0.5 : q === 1 ? 0.75 : 1;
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
      offs.push(ev.on('player:spell', (d) => {
        if (!d || !HEAVY_SPELLS.has(d.spell)) return;
        const p = game.player?.position;
        if (p && Number.isFinite(p.x + p.z)) burstBirds(p.x, p.z, 1);
      }));
      offs.push(ev.on('player:ward', (d) => {
        if (!d || !d.on) return;
        spawnWardRing(game.player?.position);
      }));
    }
  }

  function setVisible(on) {
    visible = !!on;
    if (!visible) {
      if (U?.uTrailBounds?.value) U.uTrailBounds.value.w = 0;
    } else if (U?.uTrailBounds?.value) {
      U.uTrailBounds.value.w = trailInit ? 1 : 0;
    }
  }

  function update(dt, game, state = {}) {
    if (!(dt >= 0) || !Number.isFinite(dt)) dt = 0;
    t += dt;
    if (game) {
      gameRef = game;
      U = game.U ?? U;
    }
    if (!visible || !gameRef) return;
    const fxA = gameRef.fx?.add;
    const fxB = gameRef.fx?.alpha;
    if (!fxA || !fxB) return;
    const sdt = Math.min(dt, 0.1);
    uploadTrail(sdt);
    updateBirds(sdt, fxA);
    if (dt <= 0) return;
    updatePlayerTrail(sdt, gameRef);
    const focus = gameRef.U?.uFocus?.value;
    if (!focus) return;
    emitGodRays(sdt, gameRef, state, fxA);
    emitButterfliesAndPollen(sdt, gameRef, state, focus, fxA);
    emitFireflies(sdt, gameRef, state, focus, fxA);
  }

  function stats() {
    let maxTrail = 0;
    for (let i = 0; i < trailGrid.length; i++) if (trailGrid[i] > maxTrail) maxTrail = trailGrid[i];
    return {
      ...counters,
      wet: wetT,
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
    _treeSpots: treeSpots,
    _poolStones: poolStones,
    get offsets() { return offs; },
  };
}
