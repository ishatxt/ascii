import * as THREE from 'three';
import { MAX_PL } from '../../render/shaderLib.js';
import { TAU } from '../../core/math.js';
import { mulberry32 } from '../../core/rng.js';
import { RIVER_LAYOUT, smooth01 } from './layout.js';
import { createPilgrimageLife } from './life.js';
import { SkeletonPatrol } from '../../entities/enemies/skeletonPatrol.js';

// i++ continuous day-night clock, sky, weather and light controller.
//
// DAY-NIGHT CYCLE SPEED: change DAY_NIGHT.seconds below (480 s = 8 minutes for a full
// Morning -> Afternoon -> Evening -> Night -> Morning loop). DAY_NIGHT.start is the phase the map
// begins at (0.04 = fresh morning; 0.25 = afternoon, 0.55 = golden-hour evening, 0.75 = night).
// Every sky value (ambient, moon colour/direction, fog colour/near/far, biome tint) is sampled
// smoothly from the cyclic keyframes and written into the shared uniforms each frame;
// game.scene.background always tracks U.uFogColor.
//
// The stormy-ruin / autumn-sanctuary biome identity stays: the ruins ("ruinK", far from the
// Great Morning Pond) keep rain, arcane spores, bog mist and lightning at night; the sanctuary
// ("pondK") keeps autumn leaves, pond mist, koi, god-rays, butterflies and fireflies.
//
// Weather: rain, low mist, arcane spores, spirit wisps, double-flash lightning (with grass gusts
// and a burst of silhouette birds), twilight mist, bog mist, brook spray, autumn leaves, morning
// mist and sunlit pond mist. All emission is pooled, seeded (own PRNG) and capped for mobile FPS.
//
// Lights: a fixed pool of LIGHT_POOL lights (MAX_PL - 3, so bonfire + bolt + pool stays under
// MAX_PL = 8) is streamed each frame to the highest-scoring sources around U.uFocus. Lanterns and
// rune pools glow strongest at dusk and night and stay faint during the day.

export const DAY_NIGHT = Object.freeze({
  seconds: 480,
  start: 0.04,
});

/** Player-facing phase name for a 0..1 time of day. */
export function phaseName(phase) {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.25) return 'morning';
  if (p < 0.55) return 'afternoon';
  if (p < 0.75) return 'evening';
  return 'night';
}

// Cyclic sky keyframes. t is the time of day 0..1 (the last key wraps to the first at t = 1).
// Morning: crisp cool-gold low sun, light fog. Afternoon: bright warm high sun, farthest fog.
// Evening: deep amber-rose golden hour, warm orange-violet horizon fog. Night: indigo midnight,
// cool moonlight, tight fog.
const SKY_KEYS = [
  { t: 0.00, moonColor: [0.98, 0.70, 0.48], moonDir: [0.62, 0.30, -0.58], ambient: [0.075, 0.082, 0.086], fogColor: [0.105, 0.135, 0.155], fogNear: 30, fogFar: 86, tint: 0.55 }, // dawn
  { t: 0.10, moonColor: [1.10, 0.86, 0.54], moonDir: [0.68, 0.50, -0.54], ambient: [0.135, 0.144, 0.124], fogColor: [0.155, 0.195, 0.215], fogNear: 38, fogFar: 112, tint: 1.00 }, // fresh morning
  { t: 0.22, moonColor: [1.16, 0.98, 0.70], moonDir: [0.58, 0.66, -0.46], ambient: [0.150, 0.158, 0.142], fogColor: [0.168, 0.210, 0.226], fogNear: 40, fogFar: 120, tint: 1.00 }, // late morning
  { t: 0.36, moonColor: [1.24, 1.12, 0.88], moonDir: [0.42, 0.86, -0.30], ambient: [0.170, 0.176, 0.160], fogColor: [0.182, 0.232, 0.246], fogNear: 44, fogFar: 132, tint: 1.00 }, // bright afternoon
  { t: 0.52, moonColor: [1.20, 1.02, 0.78], moonDir: [0.58, 0.76, -0.40], ambient: [0.150, 0.152, 0.136], fogColor: [0.172, 0.208, 0.214], fogNear: 39, fogFar: 116, tint: 0.95 }, // late afternoon
  { t: 0.64, moonColor: [1.26, 0.66, 0.34], moonDir: [0.80, 0.24, -0.56], ambient: [0.100, 0.078, 0.074], fogColor: [0.235, 0.135, 0.118], fogNear: 33, fogFar: 94, tint: 0.78 }, // golden evening
  { t: 0.73, moonColor: [0.86, 0.44, 0.44], moonDir: [0.70, 0.16, -0.66], ambient: [0.055, 0.045, 0.062], fogColor: [0.118, 0.078, 0.112], fogNear: 26, fogFar: 78, tint: 0.50 }, // dusk
  { t: 0.84, moonColor: [0.36, 0.48, 0.85], moonDir: [-0.30, 0.66, -0.68], ambient: [0.020, 0.028, 0.058], fogColor: [0.010, 0.018, 0.040], fogNear: 19, fogFar: 58, tint: 0.20 }, // night
  { t: 0.95, moonColor: [0.30, 0.40, 0.78], moonDir: [-0.35, 0.62, -0.70], ambient: [0.013, 0.020, 0.045], fogColor: [0.006, 0.012, 0.028], fogNear: 16, fogFar: 50, tint: 0.12 }, // deep night
];

const lerp = (a, b, k) => a + (b - a) * k;

function makeSkyOut() {
  return {
    moonColor: [0, 0, 0], moonDir: [0, 0, 0], ambient: [0, 0, 0], fogColor: [0, 0, 0],
    fogNear: 0, fogFar: 0, tint: 0,
  };
}

/** Smooth cyclic sample of the sky keyframes into `out` (no allocation). */
function sampleSky(phase, out) {
  const n = SKY_KEYS.length;
  let i = n - 1;
  for (let k = 0; k < n - 1; k++) {
    if (phase >= SKY_KEYS[k].t && phase < SKY_KEYS[k + 1].t) {
      i = k;
      break;
    }
  }
  const a = SKY_KEYS[i], b = SKY_KEYS[(i + 1) % n];
  const at = a.t;
  const bt = i === n - 1 ? b.t + 1 : b.t;
  const u = smooth01((phase - at) / Math.max(1e-6, bt - at));
  for (let c = 0; c < 3; c++) {
    out.moonColor[c] = lerp(a.moonColor[c], b.moonColor[c], u);
    out.moonDir[c] = lerp(a.moonDir[c], b.moonDir[c], u);
    out.ambient[c] = lerp(a.ambient[c], b.ambient[c], u);
    out.fogColor[c] = lerp(a.fogColor[c], b.fogColor[c], u);
  }
  out.fogNear = lerp(a.fogNear, b.fogNear, u);
  out.fogFar = lerp(a.fogFar, b.fogFar, u);
  out.tint = lerp(a.tint, b.tint, u);
  return out;
}

function phaseWeights(p, out) {
  out.morningK = smooth01(p / 0.04) * (1 - smooth01((p - 0.22) / 0.04));
  out.afternoonK = smooth01((p - 0.24) / 0.04) * (1 - smooth01((p - 0.51) / 0.04));
  out.eveningK = smooth01((p - 0.55) / 0.04) * (1 - smooth01((p - 0.73) / 0.04));
  out.nightK = smooth01((p - 0.74) / 0.05) * (1 - smooth01((p - 0.97) / 0.03));
  out.wrapP = p;
}

const LIGHT_POOL = Math.max(2, MAX_PL - 3);

const LANTERN_COLOR = {
  storm: [0.28, 0.78, 1.15],
  twilight: [0.62, 0.70, 0.92],
  morning: [1.15, 0.82, 0.36],
  bog: [0.18, 0.90, 0.66],
};

export function createPilgrimageAmbience(opts = {}) {
  const life = createPilgrimageLife({ treeSpots: opts.treeSpots ?? [], poolStones: opts.poolStones ?? [] });
  const skeletons = new SkeletonPatrol(RIVER_LAYOUT.dragonRoost, 12);
  const last = {
    phase: DAY_NIGHT.start, phaseName: phaseName(DAY_NIGHT.start),
    morningK: 0, afternoonK: 0, eveningK: 0, nightK: 0, ruinK: 1, pondK: 0, dPond: 0,
    glowK: 1, flash: 0, wrapP: DAY_NIGHT.start,
  };
  const skyNow = makeSkyOut();
  const L = RIVER_LAYOUT;
  const CP = L.cursedPool;
  const WM = L.weepingMonolith;
  const RA = L.ruinedAltar;
  const BG = L.graveyardBog;
  const SG = L.shadowGate;
  const SG2 = L.shadowGate2;
  const DB = L.dawnBrook;
  const MP = L.morningPond;
  const PV = L.pavilion;

  // Own cosmetic PRNG so i++ weather does not consume the simulation's Math.random stream.
  const rnd = mulberry32(0x51a7c0de);

  // All light sources the streamer can assign (landmarks + every lantern post).
  const sources = [
    { x: CP.x, y: 1.6, z: CP.z, color: [0.22, 0.65, 1.25], intensity: 2.6, radius: 16 },
    { x: WM.x, y: 3.2, z: WM.z, color: [0.62, 0.28, 1.35], intensity: 2.8, radius: 18 },
    { x: RA.x, y: 1.9, z: RA.z, color: [0.32, 0.72, 1.05], intensity: 1.9, radius: 13 },
    { x: BG.x, y: 1.4, z: BG.z, color: [0.20, 0.95, 0.78], intensity: 2.2, radius: 15 },
    { x: SG.x, y: 2.4, z: SG.z, color: [0.55, 0.68, 1.15], intensity: 2.0, radius: 15 },
    { x: SG2.x, y: 2.4, z: SG2.z, color: [0.55, 0.68, 1.15], intensity: 1.6, radius: 13 },
    { x: DB.x, y: 1.8, z: DB.z, color: [0.78, 0.85, 0.80], intensity: 2.0, radius: 15 },
    { x: MP.x, y: 3.2, z: MP.z, color: [1.22, 0.95, 0.58], intensity: 3.2, radius: 28 },
    { x: PV.x, y: 3.0, z: PV.z, color: [1.10, 0.78, 0.34], intensity: 1.9, radius: 14 },
    { x: L.sanctuaryObelisk.x, y: 2.6, z: L.sanctuaryObelisk.z, color: [1.05, 0.80, 0.42], intensity: 1.4, radius: 11 },
    // Duskmere Vale 6-zone lighting
    { x: L.moonwell.x, y: 1.4, z: L.moonwell.z, color: [0.68, 0.80, 1.05], intensity: 2.2, radius: 22 },
    { x: L.cryptIsle.x, y: 2.0, z: L.cryptIsle.z, color: [0.35, 0.56, 0.68], intensity: 1.6, radius: 18 },
    { x: L.watchtower.x + L.watchtower.towerR + 2.6, y: 1.6, z: L.watchtower.z, color: [1.45, 0.76, 0.24], intensity: 3.6, radius: 20 },
    { x: L.floodedSanctum.x, y: 1.8, z: L.floodedSanctum.z, color: [0.18, 0.88, 0.96], intensity: 3.2, radius: 28 },
    { x: L.dragonRoost.x, y: 15.2, z: L.dragonRoost.z, color: [1.32, 0.62, 0.18], intensity: 2.6, radius: 26 },
    // Hidden Grotto Cascade Rune Shrine & Grand Waterfall basin glow
    { x: -121, y: 2.2, z: -121, color: [0.35, 1.38, 1.55], intensity: 3.4, radius: 20 },
    { x: -102, y: 2.8, z: -102, color: [0.45, 0.92, 1.15], intensity: 1.8, radius: 24 },
  ];
  for (const [lx, lz, tone] of L.lanterns) {
    sources.push({ x: lx, y: 2.3, z: lz, color: LANTERN_COLOR[tone] ?? LANTERN_COLOR.storm, intensity: 1.0, radius: 8.5 });
  }
  for (const [lx, lz, tone] of L.bogLanterns) {
    sources.push({ x: lx, y: 2.3, z: lz, color: LANTERN_COLOR[tone] ?? LANTERN_COLOR.bog, intensity: 1.0, radius: 8.5 });
  }

  // Spirit wisps anchored at the mystical landmarks; they wake in the evening and at night.
  const wisps = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    wisps.push({
      x: CP.x + Math.cos(a) * (CP.r + 2.6), z: CP.z + Math.sin(a) * (CP.r + 2.6),
      y: 0.95 + (i % 3) * 0.35, phase: i * 1.2, col: [0.3, 1.2, 1.8],
    });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    wisps.push({
      x: WM.x + Math.cos(a) * (WM.ring + 1.4), z: WM.z + Math.sin(a) * (WM.ring + 1.4),
      y: 1.5 + (i % 3) * 0.8, phase: i * 1.7 + 2, col: [0.75, 0.35, 1.85],
    });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    wisps.push({
      x: BG.x + Math.cos(a) * (BG.r + 2.6), z: BG.z + Math.sin(a) * (BG.r + 2.6),
      y: 0.85 + (i % 3) * 0.3, phase: i * 1.5 + 4, col: [0.25, 1.45, 1.1],
    });
  }
  for (let i = 0; i < 4; i++) {
    wisps.push({
      x: SG.x + (i - 1.5) * 3.2, z: SG.z + ((i % 2) * 2 - 1) * 2.2,
      y: 1.4 + (i % 2) * 0.5, phase: i * 2.1, col: [0.55, 0.95, 1.5],
    });
  }

  let t = 0;
  let rainAcc = 0;
  let stormMistAcc = 0;
  let sporeAcc = 0;
  let bogMistAcc = 0;
  let brookSprayAcc = 0;
  let leafAcc = 0;
  let morningMistAcc = 0;
  let pondMistAcc = 0;
  let twilightMistAcc = 0;

  let lightningTimer = 3.0;
  let flash = 0;
  let doubleStrike = false;
  let boltLight = null;

  // Light streamer slots (filled in setup) + reusable ranking buffers ([0] highest score).
  const slots = [];
  const pickSrc = new Array(LIGHT_POOL).fill(null);
  const pickScore = new Array(LIGHT_POOL).fill(-1);

  const currentPhase = () => {
    const p = (DAY_NIGHT.start + t / DAY_NIGHT.seconds) % 1;
    return p < 0 ? p + 1 : p;
  };

  const applySky = (game, sky, bolt) => {
    const U = game.U;
    if (!U) return;
    const amb = sky.ambient, moon = sky.moonColor, fog = sky.fogColor;
    const dense = game.settings?.renderPreset === 'dense';
    const aMul = dense ? 0.32 : 1;
    const mMul = dense ? 1.24 : 1;
    const fMul = dense ? 0.06 : 1;
    const fogR = fog[0] * fMul + (dense ? 0.002 : 0) + bolt * 0.036;
    const fogG = fog[1] * fMul + (dense ? 0.005 : 0) + bolt * 0.050;
    const fogB = fog[2] * fMul + (dense ? 0.008 : 0) + bolt * 0.085;
    U.uAmbient?.value?.setRGB(
      amb[0] * aMul * (dense ? 0.65 : 1) + bolt * 0.28,
      amb[1] * aMul * (dense ? 1.38 : 1) + bolt * 0.36,
      amb[2] * aMul * (dense ? 1.22 : 1) + bolt * 0.56,
    );
    U.uMoonColor?.value?.setRGB(
      moon[0] * mMul * (dense ? 0.64 : 1) + bolt * 0.95,
      moon[1] * mMul * (dense ? 1.02 : 1) + bolt * 1.15,
      moon[2] * mMul * (dense ? 1.20 : 1) + bolt * 1.65,
    );
    U.uFogColor?.value?.setRGB(fogR, fogG, fogB);
    if (U.uFogNear) U.uFogNear.value = dense ? Math.max(22, sky.fogNear * 0.85) : sky.fogNear;
    if (U.uFogFar) U.uFogFar.value = dense ? Math.max(58, sky.fogFar * 0.68) : sky.fogFar;
    if (U.uMoonDir?.value?.set) U.uMoonDir.value.set(sky.moonDir[0], sky.moonDir[1], sky.moonDir[2]).normalize();
    if (U.uBiomeTint) U.uBiomeTint.value = Math.max(0, Math.min(1, sky.tint));
    if (game.scene?.background?.isColor && U.uFogColor?.value) {
      game.scene.background.copy(U.uFogColor.value);
    }
  };

  return {
    life,
    skeletons,
    last,
    get phase() { return currentPhase(); },
    get timeOfDay() { return currentPhase(); },
    /** Tests / photo mode: jump the day-night clock to a given 0..1 time of day. */
    setTimeOfDay(p) {
      if (!Number.isFinite(p)) return;
      const w = ((p % 1) + 1) % 1;
      t = ((w - DAY_NIGHT.start + 1) % 1) * DAY_NIGHT.seconds;
    },
    /** Multiplayer sync: trigger a storm lightning strike at world XZ coordinates. */
    triggerLightning(bx, bz, game) {
      if (!Number.isFinite(bx) || !Number.isFinite(bz)) return;
      flash = 1.0;
      doubleStrike = true;
      lightningTimer = 6.0;
      if (boltLight) { boltLight.x = bx; boltLight.z = bz; }
      life.burstAt(bx, bz, 1);
      game?.world?.gust?.(bx, bz, 1.1, 26);
    },
    /** Phase weights and sky sample for a 0..1 time of day (tests / tuning). */
    sample(p) {
      const w = ((p % 1) + 1) % 1;
      const out = makeSkyOut();
      out.phase = w;
      out.phaseName = phaseName(w);
      phaseWeights(w, out);
      sampleSky(w, out);
      return out;
    },

    setup(game) {
      life.setup(game);
      skeletons.setup(game);
      const addLight = (o) => game.lights?.add?.(o);
      // the sky colour is the fog colour: make sure the scene background is a real Color from frame one
      if (game.scene && game.U?.uFogColor?.value) {
        if (!game.scene.background?.isColor) game.scene.background = new THREE.Color();
        game.scene.background.copy(game.U.uFogColor.value);
      }
      boltLight = addLight({ x: 0, y: 14, z: 0, color: [0.55, 0.80, 1.55], intensity: 0, radius: 48, flicker: 0 }) ?? null;
      for (let i = 0; i < LIGHT_POOL; i++) {
        const light = game.lights?.add?.({
          x: 0, y: 2, z: 0, color: [1, 1, 1], intensity: 0, radius: 1, flicker: 0.14,
        });
        if (light) slots.push({ light, src: null, k: 0 });
      }
      // start on the current time of day right away (the title screen shows the right light)
      const p0 = currentPhase();
      phaseWeights(p0, last);
      last.phase = p0;
      last.phaseName = phaseName(p0);
      applySky(game, sampleSky(p0, skyNow), 0);
    },

    setVisible(on) { life.setVisible(on); },

    update(dt, game) {
      if (!(dt >= 0) || !Number.isFinite(dt)) dt = 0;
      t += dt;
      const p = currentPhase();
      phaseWeights(p, last);
      last.phase = p;
      last.phaseName = phaseName(p);

      const focus = game.U?.uFocus?.value;
      const fxA = game.fx?.add;
      const fxB = game.fx?.alpha;
      if (focus) {
        const dPond = Math.hypot(focus.x - MP.x, focus.z - MP.z);
        last.dPond = dPond;
        last.ruinK = smooth01((dPond - 55) / 105);
        last.pondK = 1 - last.ruinK;
      }

      // ---- night lightning + wind gusts (startles the bird flock) ----
      if (dt > 0 && focus) {
        if (last.nightK > 0.35) {
          lightningTimer -= dt;
          if (lightningTimer <= 0) {
            flash = 1.0;
            doubleStrike = rnd() < 0.6;
            lightningTimer = 4.6 + rnd() * 7.4;
            const bx = focus.x + (rnd() - 0.5) * 26;
            const bz = focus.z + (rnd() - 0.5) * 22;
            if (boltLight) { boltLight.x = bx; boltLight.z = bz; }
            life.burstAt(bx, bz, 1);
            game.world?.gust?.(focus.x, focus.z, 1.25 * last.nightK, 26);
          }
        } else {
          lightningTimer = Math.max(lightningTimer, 1.5);
        }
        if (flash > 0) {
          flash = Math.max(0, flash - dt * 4.2);
          if (doubleStrike && flash < 0.30 && flash > 0.04) {
            flash = 0.9;
            doubleStrike = false;
            life.burstAt(focus.x, focus.z, 0.6);
            game.world?.gust?.(focus.x, focus.z, 0.85 * last.nightK, 20);
          }
        }
      }
      const effectiveBolt = flash * last.nightK;
      if (boltLight) boltLight.intensity = effectiveBolt * 4.6;
      last.flash = effectiveBolt;

      applySky(game, sampleSky(p, skyNow), effectiveBolt);

      if (dt <= 0 || !focus || !fxA || !fxB) {
        if (dt > 0) life.update(dt, game, last);
        return;
      }

      const q = game.settings?.quality;
      const qk = q === 0 ? 0.5 : q === 1 ? 0.75 : 1;
      const edt = Math.min(dt, 0.25) * qk;

      // ---- dynamic point-light streaming around the focus (lanterns strongest at dusk/night) ----
      const glowK = 0.30 + 0.92 * Math.max(last.eveningK, last.nightK);
      last.glowK = glowK;
      if (slots.length) {
        for (let j = 0; j < LIGHT_POOL; j++) {
          pickSrc[j] = null;
          pickScore[j] = -1;
        }
        for (let i = 0; i < sources.length; i++) {
          const s = sources[i];
          const dx = s.x - focus.x, dz = s.z - focus.z;
          const dist = Math.sqrt(dx * dx + dz * dz);
          if (dist > s.radius + 70) continue;
          const score = (s.intensity * glowK * s.radius) / (1 + Math.max(0, dist - s.radius) * 0.45);
          if (score <= pickScore[LIGHT_POOL - 1]) continue;
          let j = LIGHT_POOL - 1;
          while (j > 0 && pickScore[j - 1] < score) {
            pickScore[j] = pickScore[j - 1];
            pickSrc[j] = pickSrc[j - 1];
            j--;
          }
          pickScore[j] = score;
          pickSrc[j] = s;
        }
        for (let i = 0; i < slots.length; i++) {
          const sl = slots[i];
          const want = pickSrc[i] ?? null;
          if (sl.src !== want) {
            sl.src = want;
            sl.k = 0;
          }
          const light = sl.light;
          if (!want) {
            sl.k = Math.max(0, sl.k - dt * 3);
            light.intensity *= Math.max(0, 1 - dt * 6);
            if (light.intensity < 0.01) light.intensity = 0;
            continue;
          }
          sl.k += (1 - sl.k) * (1 - Math.exp(-dt * 4.5));
          if (sl.k < 0.01) sl.k = Math.min(1, sl.k + dt * 2.5);
          light.x = want.x;
          light.y = want.y;
          light.z = want.z;
          light.color[0] = want.color[0];
          light.color[1] = want.color[1];
          light.color[2] = want.color[2];
          light.radius = want.radius;
          light.intensity = want.intensity * glowK * sl.k;
        }
      }

      const ruinK = last.ruinK, pondK = last.pondK;
      const dayK = last.morningK + last.afternoonK;

      // ---------- stormy ruins at night/dusk: rain, low mist, arcane spores, wisps ----------
      const rainK = Math.min(1, last.nightK * ruinK * 0.92 + last.eveningK * ruinK * 0.16);
      if (rainK > 0.04) {
        rainAcc = Math.min(rainAcc + edt * 80 * rainK, 6);
        while (rainAcc >= 1) {
          rainAcc -= 1;
          fxA.spawn({
            x: focus.x + (rnd() - 0.5) * 42,
            y: 5.5 + rnd() * 5.0,
            z: focus.z + (rnd() - 0.5) * 34,
            vx: -2.3, vy: -14.5 - rnd() * 3.4, vz: 0.65,
            life: 0.54, size: 0.18, glyph: "|/\\'",
            color: [
              (0.30 + effectiveBolt * 0.85) * rainK,
              (0.48 + effectiveBolt * 0.95) * rainK,
              (0.78 + effectiveBolt * 1.15) * rainK,
            ],
            alpha: 0.50 * rainK, alphaEnd: 0.08,
          });
        }
      }
      const stormMistK = Math.min(1, last.nightK * ruinK + last.eveningK * ruinK * 0.35);
      if (stormMistK > 0.04) {
        stormMistAcc = Math.min(stormMistAcc + edt * 5.0 * stormMistK, 4);
        while (stormMistAcc >= 1) {
          stormMistAcc -= 1;
          fxB.spawn({
            x: focus.x + (rnd() - 0.5) * 42,
            y: 0.3 + rnd() * 0.95,
            z: focus.z + (rnd() - 0.5) * 34,
            vx: 0.38, vy: 0.02, vz: 0.24,
            life: 7.2 + rnd() * 3.5,
            size: 3.0 + rnd() * 2.5, sizeEnd: 5.0,
            glyph: '~-', color: [0.13, 0.19, 0.33],
            alpha: 0.08 * stormMistK, alphaEnd: 0,
          });
        }
      }
      const sporeK = Math.min(1, last.nightK * (0.55 + 0.45 * ruinK) + last.eveningK * ruinK * 0.35);
      if (sporeK > 0.04) {
        sporeAcc = Math.min(sporeAcc + edt * 8.0 * sporeK, 4);
        while (sporeAcc >= 1) {
          sporeAcc -= 1;
          const violet = rnd() < 0.45;
          fxA.spawn({
            x: focus.x + (rnd() - 0.5) * 38,
            y: 0.3 + rnd() * 2.6,
            z: focus.z + (rnd() - 0.5) * 30,
            vx: (rnd() - 0.5) * 0.35, vy: 0.35 + rnd() * 0.5, vz: (rnd() - 0.5) * 0.35,
            life: 2.8 + rnd() * 2.2, size: 0.14, sizeEnd: 0.05, glyph: '·°*+',
            color: violet ? [0.58, 0.32, 1.4] : [0.22, 0.98, 1.5],
            alpha: 0.85 * sporeK, alphaEnd: 0, flicker: 0.4,
          });
        }
      }
      const wispK = Math.min(1, last.nightK + last.eveningK * 0.35);
      if (wispK > 0.05) {
        for (const w of wisps) {
          if (Math.hypot(w.x - focus.x, w.z - focus.z) > 46) continue;
          const pulse = (0.65 + 0.35 * Math.sin(t * 2.3 + w.phase)) * Math.min(1, wispK + 0.15);
          fxA.spawn({
            x: w.x + Math.cos(t * 0.55 + w.phase) * 0.6,
            y: w.y + Math.sin(t * 1.45 + w.phase) * 0.3,
            z: w.z + Math.sin(t * 0.48 + w.phase) * 0.6,
            life: dt * 1.6 + 0.01, size: 0.26, glyph: '*°·',
            color: [w.col[0] * pulse, w.col[1] * pulse, w.col[2] * pulse],
            alpha: 0.92, alphaEnd: 0.5,
          });
        }
      }

      // ---------- cursed bog: murky teal-green mist rising off the water at dusk/night ----------
      const dBog = Math.hypot(focus.x - BG.x, focus.z - BG.z);
      const bogMistK = Math.min(1, last.nightK * 0.9 + last.eveningK * 0.35);
      if (dBog < 52 && bogMistK > 0.08) {
        bogMistAcc = Math.min(bogMistAcc + edt * 2.8 * bogMistK, 3);
        while (bogMistAcc >= 1) {
          bogMistAcc -= 1;
          const a = rnd() * TAU;
          const rr = rnd() * (BG.r + 2.5);
          fxB.spawn({
            x: BG.x + Math.cos(a) * rr,
            y: 0.25 + rnd() * 0.9,
            z: BG.z + Math.sin(a) * rr,
            vx: 0.22, vy: 0.06, vz: 0.16,
            life: 6.5 + rnd() * 3.2,
            size: 2.4 + rnd() * 2.0, sizeEnd: 4.2,
            glyph: '~-', color: [0.10, 0.30, 0.24],
            alpha: 0.075 * bogMistK, alphaEnd: 0,
          });
        }
      }

      // ---------- Dawn Brook: flowing spray and cool mist, all day and night ----------
      const dBrook = Math.hypot(focus.x - DB.x, focus.z - DB.z);
      if (dBrook < 44) {
        brookSprayAcc = Math.min(brookSprayAcc + edt * 5.0, 4);
        const warm = Math.min(1, last.morningK + last.afternoonK + last.eveningK * 0.6);
        while (brookSprayAcc >= 1) {
          brookSprayAcc -= 1;
          const a = rnd() * TAU;
          const rr = rnd() * (DB.r * 0.85);
          const bx = DB.x + Math.cos(a) * rr, bz = DB.z + Math.sin(a) * rr;
          fxA.spawn({
            x: bx, y: 0.15 + rnd() * 0.3, z: bz,
            vx: 0.55 + (rnd() - 0.5) * 0.6, vy: 0.55 + rnd() * 0.7, vz: -0.35 + (rnd() - 0.5) * 0.6,
            life: 0.7 + rnd() * 0.6, size: 0.13, sizeEnd: 0.05, glyph: ".·'",
            color: [0.52 + warm * 0.36, 0.70 + warm * 0.22, 0.86 - warm * 0.24],
            alpha: 0.72, alphaEnd: 0,
          });
          if (rnd() < 0.35) {
            fxB.spawn({
              x: bx, y: 0.35 + rnd() * 0.4, z: bz,
              vx: 0.35, vy: 0.22, vz: -0.22,
              life: 2.4 + rnd() * 1.4, size: 1.5 + rnd() * 1.1, sizeEnd: 2.8,
              glyph: '~-', color: [0.48, 0.62, 0.66],
              alpha: 0.07, alphaEnd: 0,
            });
          }
        }
      }

      // ---------- Morning: light airy mist around the player and rising off the ponds ----------
      if (last.morningK > 0.04) {
        morningMistAcc = Math.min(morningMistAcc + edt * 2.0 * last.morningK, 3);
        while (morningMistAcc >= 1) {
          morningMistAcc -= 1;
          fxB.spawn({
            x: focus.x + (rnd() - 0.5) * 40,
            y: 0.20 + rnd() * 0.95,
            z: focus.z + (rnd() - 0.5) * 32,
            vx: 0.16, vy: 0.05 + rnd() * 0.06, vz: 0.08,
            life: 6.0 + rnd() * 3.0,
            size: 2.2 + rnd() * 2.0, sizeEnd: 4.2,
            glyph: '~-', color: [0.58, 0.66, 0.70],
            alpha: 0.050 * last.morningK, alphaEnd: 0,
          });
        }
        if (last.dPond < 56) {
          pondMistAcc = Math.min(pondMistAcc + edt * 2.8 * last.morningK, 3);
          while (pondMistAcc >= 1) {
            pondMistAcc -= 1;
            const a = rnd() * TAU;
            const rr = rnd() * (MP.r * 0.85);
            fxB.spawn({
              x: MP.x + Math.cos(a) * rr,
              y: 0.20 + rnd() * 0.5,
              z: MP.z + Math.sin(a) * rr,
              vx: 0.18, vy: 0.08, vz: -0.10,
              life: 6.2 + rnd() * 3.0,
              size: 2.6 + rnd() * 2.2, sizeEnd: 4.5,
              glyph: '~-', color: [0.62, 0.70, 0.72],
              alpha: 0.055 * last.morningK, alphaEnd: 0,
            });
          }
        }
      }

      // ---------- Evening: warm orange-violet drifting dusk mist ----------
      if (last.eveningK > 0.04) {
        twilightMistAcc = Math.min(twilightMistAcc + edt * 3.4 * last.eveningK, 3);
        while (twilightMistAcc >= 1) {
          twilightMistAcc -= 1;
          fxB.spawn({
            x: focus.x + (rnd() - 0.5) * 44,
            y: 0.35 + rnd() * 2.3,
            z: focus.z + (rnd() - 0.5) * 36,
            vx: 1.9 + rnd() * 1.5, vy: 0.06, vz: -0.35 + rnd() * 0.7,
            life: 3.8 + rnd() * 2.4,
            size: 1.9 + rnd() * 1.9, sizeEnd: 3.8,
            glyph: '~-', color: [0.42, 0.30, 0.38],
            alpha: 0.070 * last.eveningK, alphaEnd: 0,
          });
        }
      }

      // ---------- Autumn leaves drifting down through the amber woods (day, dusk, a few at night) ----------
      const leafK = (last.morningK * 0.55 + last.afternoonK * 0.75 + last.eveningK * 0.60 + last.nightK * 0.20) * (0.30 + 0.70 * pondK);
      if (leafK > 0.03) {
        leafAcc = Math.min(leafAcc + edt * 22 * leafK, 6);
        const leafLit = Math.min(1, 0.45 + 0.55 * Math.min(1, dayK) + 0.30 * last.eveningK);
        while (leafAcc >= 1) {
          leafAcc -= 1;
          const pickK = rnd();
          const col = pickK < 0.38
            ? [0.96, 0.74, 0.14]
            : pickK < 0.74
              ? [0.94, 0.42, 0.08]
              : [0.84, 0.18, 0.10];
          fxB.spawn({
            x: focus.x + (rnd() - 0.5) * 40,
            y: 4.5 + rnd() * 5.2,
            z: focus.z + (rnd() - 0.5) * 34,
            vx: 0.45 + rnd() * 0.55,
            vy: -0.56 - rnd() * 0.32,
            vz: (rnd() - 0.5) * 0.35,
            life: 6.8 + rnd() * 3.2,
            size: 0.24 + rnd() * 0.11,
            glyph: ",`'~*",
            color: [col[0] * leafLit, col[1] * leafLit, col[2] * leafLit],
            colorEnd: [col[0] * 0.55 * leafLit, col[1] * 0.55 * leafLit, col[2] * 0.55 * leafLit],
            alpha: 0.94 * Math.min(1, leafK + 0.25), alphaEnd: 0,
            spin: (rnd() - 0.5) * 3.8, drag: 0.22,
          });
        }
      }

      // ---------- Duskmere Vale: Watchtower Hearth Brazier fire + "Warmth of the Undying Fire" buff ----------
      const wt = L.watchtower;
      const brX = wt.x + wt.towerR + 2.6, brZ = wt.z;
      const dBrazier = Math.hypot(focus.x - brX, focus.z - brZ);
      if (dBrazier < 56) {
        if (rnd() < edt * 18) {
          fxA.spawn({
            x: brX + (rnd() - 0.5) * 0.85,
            y: 0.95 + rnd() * 0.35,
            z: brZ + (rnd() - 0.5) * 0.85,
            vx: (rnd() - 0.5) * 0.35,
            vy: 1.4 + rnd() * 1.4,
            vz: (rnd() - 0.5) * 0.35,
            life: 0.75 + rnd() * 0.45,
            size: 0.22 + rnd() * 0.14,
            sizeEnd: 0.06,
            glyph: '^#*',
            color: [1.55, 0.82, 0.18],
            colorEnd: [0.95, 0.28, 0.05],
            alpha: 0.92,
            alphaEnd: 0,
            flicker: 0.35,
          });
        }
      }
      if (game.player) {
        const dPlayerB = Math.hypot((game.player.position?.x ?? 0) - brX, (game.player.position?.z ?? 0) - brZ);
        if (dPlayerB < 12.5) {
          game.player._brazierWarmth = 18.0; // lingers 18s after stepping away
        } else if (game.player._brazierWarmth > 0) {
          game.player._brazierWarmth = Math.max(0, game.player._brazierWarmth - dt);
        }
        if (game.player._brazierWarmth > 0 && game.player.alive !== false) {
          const maxHp = game.player.maxHp ?? 100;
          if (typeof game.player.hp === 'number' && game.player.hp < maxHp) {
            game.player.hp = Math.min(maxHp, game.player.hp + 4.0 * dt);
          }
          game.activeBuff = 'Warmth of the Undying Fire  HP +4';
        } else if (game.activeBuff === 'Warmth of the Undying Fire  HP +4') {
          game.activeBuff = null;
        }
      }

      // ---------- Duskmere Vale: Flooded Cyan Subterranean Mist ----------
      const fs = L.floodedSanctum;
      if (Math.hypot(focus.x - fs.x, focus.z - fs.z) < fs.r + 36 && rnd() < edt * 8.0) {
        const a = rnd() * TAU, rr = rnd() * fs.r * 0.85;
        fxB.spawn({
          x: fs.x + Math.cos(a) * rr,
          y: 0.3 + rnd() * 0.9,
          z: fs.z + Math.sin(a) * rr,
          vx: (rnd() - 0.5) * 0.3,
          vy: 0.14 + rnd() * 0.12,
          vz: (rnd() - 0.5) * 0.3,
          life: 4.5 + rnd() * 2.5,
          size: 2.2 + rnd() * 1.8,
          sizeEnd: 3.8,
          glyph: '~-',
          color: [0.18, 0.72, 0.84],
          alpha: 0.085,
          alphaEnd: 0,
        });
      }

      // ---------- Duskmere Vale: Subtle luminous fiery golden crown wisps on the hero ----------
      if (game.player?.position && game.settings?.renderPreset !== 'classic' && rnd() < edt * 22) {
        const pp = game.player.position;
        const a = rnd() * TAU;
        const crownY = (game.player.mounted ? 3.25 : 2.15) + (rnd() - 0.5) * 0.14;
        fxA.spawn({
          x: pp.x + Math.cos(a) * 0.28,
          y: crownY,
          z: pp.z + Math.sin(a) * 0.28,
          vx: (rnd() - 0.5) * 0.12,
          vy: 0.28 + rnd() * 0.25,
          vz: (rnd() - 0.5) * 0.12,
          life: 0.24 + rnd() * 0.16,
          size: 0.11 + rnd() * 0.06,
          sizeEnd: 0.04,
          glyph: '*^+',
          color: [1.55, 0.94, 0.24],
          colorEnd: [1.15, 0.42, 0.06],
          alpha: 0.82,
          alphaEnd: 0,
        });
      }

      life.update(dt, game, last);
      skeletons.update(dt, game);
    },
  };
}
