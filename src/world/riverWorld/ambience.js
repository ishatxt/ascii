import * as THREE from 'three';
import { MAX_PL } from '../../render/shaderLib.js';
import { TAU } from '../../core/math.js';
import {
  RIVER_LAYOUT, SKY_STORM, SKY_TWILIGHT, SKY_MORNING,
  lerp3, lerpScalar3, smooth01, distToAnyPath,
} from './layout.js';
import { createPilgrimageLife } from './life.js';

// i++ dynamic multi-stage weather, lighting and sky controller.
//
// Sky: one continuous 3-stage interpolation driven by the distance from the Great Morning Pond:
//   Midnight Storm (deep indigo, cold blue moon, tight fog) ->
//   Silver-Violet Twilight Mist (wide pale fog, even silver light) ->
//   Crisp Golden Morning (warm low sun, open airy horizon fog).
// Each frame it writes U.uAmbient, U.uMoonColor, U.uMoonDir, U.uFogColor, U.uFogNear, U.uFogFar,
// U.uBiomeTint (warm grass/soil) and keeps game.scene.background in sync with U.uFogColor.
//
// Weather: heavy slanting rain, low creeping mist, drifting cyan-violet arcane spores, spirit wisps,
// double-flash lightning (with grass gusts and a burst of silhouette birds), wind-whipped twilight
// mist, bog mist, brook spray, drifting autumn leaves, golden sun-motes and pollen, god-rays,
// butterflies and dawn fireflies, sunlit pond mist and storm-edge frost. Every effect fades out as
// the storm clears.
//
// Lights: the world has 29 lanterns + 10 glowing landmarks. A fixed pool of LIGHT_POOL lights
// (MAX_PL - 3, so bonfire + bolt + pool stays under MAX_PL = 8) is streamed each frame to the
// highest-scoring sources around U.uFocus, fading smoothly when a slot changes source.

const LIGHT_POOL = Math.max(2, MAX_PL - 3);

const LANTERN_COLOR = {
  storm: [0.28, 0.78, 1.15],
  twilight: [0.62, 0.70, 0.92],
  morning: [1.15, 0.82, 0.36],
  bog: [0.18, 0.90, 0.66],
};

export function createPilgrimageAmbience(opts = {}) {
  const life = createPilgrimageLife({ treeSpots: opts.treeSpots ?? [], poolStones: opts.poolStones ?? [] });
  const last = { dawn: 0, stormK: 1, morningK: 0, twilightK: 0, dPond: 0 };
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
  ];
  for (const [lx, lz, tone] of L.lanterns) {
    sources.push({ x: lx, y: 2.3, z: lz, color: LANTERN_COLOR[tone] ?? LANTERN_COLOR.storm, intensity: 1.0, radius: 8.5 });
  }
  for (const [lx, lz, tone] of L.bogLanterns) {
    sources.push({ x: lx, y: 2.3, z: lz, color: LANTERN_COLOR[tone] ?? LANTERN_COLOR.bog, intensity: 1.0, radius: 8.5 });
  }

  // Spirit wisps anchored at the mystical dark-side landmarks.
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
  let curDawn = 0;
  let rainAcc = 0;
  let stormMistAcc = 0;
  let sporeAcc = 0;
  let bogMistAcc = 0;
  let brookSprayAcc = 0;
  let leafAcc = 0;
  let moteAcc = 0;
  let pondMistAcc = 0;
  let twilightMistAcc = 0;

  let lightningTimer = 3.6;
  let flash = 0;
  let doubleStrike = false;
  let boltLight = null;

  // Light streamer slots (filled in setup) + reusable ranking buffers ([0] highest score).
  const slots = [];
  const pickSrc = new Array(LIGHT_POOL).fill(null);
  const pickScore = new Array(LIGHT_POOL).fill(-1);

  const applySky = (game, dawn, bolt) => {
    const U = game.U;
    if (!U) return;

    const amb = lerp3(SKY_STORM.ambient, SKY_TWILIGHT.ambient, SKY_MORNING.ambient, dawn);
    U.uAmbient?.value?.setRGB(amb[0] + bolt * 0.28, amb[1] + bolt * 0.36, amb[2] + bolt * 0.56);

    const moon = lerp3(SKY_STORM.moonColor, SKY_TWILIGHT.moonColor, SKY_MORNING.moonColor, dawn);
    U.uMoonColor?.value?.setRGB(moon[0] + bolt * 0.95, moon[1] + bolt * 1.15, moon[2] + bolt * 1.65);

    const fog = lerp3(SKY_STORM.fogColor, SKY_TWILIGHT.fogColor, SKY_MORNING.fogColor, dawn);
    U.uFogColor?.value?.setRGB(fog[0] + bolt * 0.036, fog[1] + bolt * 0.050, fog[2] + bolt * 0.085);

    if (U.uFogNear) U.uFogNear.value = lerpScalar3(SKY_STORM.fogNear, SKY_TWILIGHT.fogNear, SKY_MORNING.fogNear, dawn);
    if (U.uFogFar) U.uFogFar.value = lerpScalar3(SKY_STORM.fogFar, SKY_TWILIGHT.fogFar, SKY_MORNING.fogFar, dawn);

    if (U.uMoonDir?.value?.set) {
      const dir = lerp3(SKY_STORM.moonDir, SKY_TWILIGHT.moonDir, SKY_MORNING.moonDir, dawn);
      U.uMoonDir.value.set(dir[0], dir[1], dir[2]).normalize();
    }

    // warm grass + soil as the golden morning arrives (0 in the storm and twilight: other maps never set it)
    if (U.uBiomeTint) U.uBiomeTint.value = smooth01((dawn - 0.40) / 0.5);

    if (game.scene?.background?.isColor && U.uFogColor?.value) {
      game.scene.background.copy(U.uFogColor.value);
    }
  };

  return {
    life,
    last,
    setup(game) {
      life.setup(game);
      const addLight = (o) => game.lights?.add?.(o);
      // the sky colour is the fog colour: make sure the scene background is a real Color from frame one
      if (game.scene && game.U?.uFogColor?.value) {
        if (!game.scene.background?.isColor) game.scene.background = new THREE.Color();
        game.scene.background.copy(game.U.uFogColor.value);
      }

      // fixed streaming pool (MAX_PL - 3 slots) + one reserved lightning-bolt light
      boltLight = addLight({ x: 0, y: 14, z: 0, color: [0.55, 0.80, 1.55], intensity: 0, radius: 48, flicker: 0 }) ?? null;
      for (let i = 0; i < LIGHT_POOL; i++) {
        const light = game.lights?.add?.({
          x: 0, y: 2, z: 0, color: [1, 1, 1], intensity: 0, radius: 1, flicker: 0.14,
        });
        if (light) slots.push({ light, src: null, k: 0 });
      }
    },

    setVisible(on) {
      life.setVisible(on);
    },

    update(dt, game) {
      if (!(dt >= 0) || !Number.isFinite(dt)) dt = 0;
      t += dt;
      const focus = game.U?.uFocus?.value;
      const fxA = game.fx?.add;
      const fxB = game.fx?.alpha;
      if (!focus || !fxA || !fxB) return;

      // Distance from the Great Morning Pond drives the continuous 3-stage progression:
      // far = full midnight storm; after the Twin Shadow Gates, the gorge and Dawn Brook the
      // storm fades to silver-violet twilight; near the pond = full golden autumn morning.
      const dPond = Math.hypot(focus.x - MP.x, focus.z - MP.z);
      const targetDawn = 1 - smooth01((dPond - 48) / 150);
      curDawn += (targetDawn - curDawn) * (1 - Math.exp(-dt * 1.25));
      const stormK = 1 - smooth01(curDawn / 0.35);
      const morningK = smooth01((curDawn - 0.45) / 0.55);
      const twilightK = smooth01(curDawn / 0.24) * (1 - smooth01((curDawn - 0.40) / 0.42));
      last.dawn = curDawn; last.stormK = stormK; last.morningK = morningK; last.twilightK = twilightK; last.dPond = dPond;

      // ---- double-flash lightning + grass gusts ----
      if (stormK > 0.25) {
        lightningTimer -= dt;
        if (lightningTimer <= 0) {
          flash = 1.0;
          doubleStrike = Math.random() < 0.6;
          lightningTimer = 4.6 + Math.random() * 7.2;
          if (boltLight) {
            boltLight.x = focus.x + (Math.random() - 0.5) * 26;
            boltLight.z = focus.z + (Math.random() - 0.5) * 22;
          }
          // the flash startles a flock out of the nearby trees
          life.burstAt(boltLight?.x ?? focus.x, boltLight?.z ?? focus.z, 1);
          game.world?.gust?.(focus.x, focus.z, 1.25 * stormK, 26);
        }
      }
      if (flash > 0) {
        flash = Math.max(0, flash - dt * 4.2);
        if (doubleStrike && flash < 0.30 && flash > 0.04) {
          flash = 0.9;
          doubleStrike = false;
          life.burstAt(focus.x, focus.z, 0.6);
          game.world?.gust?.(focus.x, focus.z, 0.85 * stormK, 20);
        }
      }
      const effectiveBolt = flash * stormK;
      if (boltLight) boltLight.intensity = effectiveBolt * 4.6;

      applySky(game, curDawn, effectiveBolt);

      // ---- dynamic point-light streaming around the focus ----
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
          const score = (s.intensity * s.radius) / (1 + Math.max(0, dist - s.radius) * 0.45);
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
          light.intensity = want.intensity * sl.k;
        }
      }

      // ---------- ACT I / II / III: dark magical midnight storm ----------
      if (stormK > 0.04) {
        // heavy slanting ASCII rain
        rainAcc += dt * 80 * stormK;
        while (rainAcc >= 1) {
          rainAcc -= 1;
          fxA.spawn({
            x: focus.x + (Math.random() - 0.5) * 42,
            y: 5.5 + Math.random() * 5.0,
            z: focus.z + (Math.random() - 0.5) * 34,
            vx: -2.3, vy: -14.5 - Math.random() * 3.4, vz: 0.65,
            life: 0.54, size: 0.18, glyph: "|/\\'",
            color: [
              (0.30 + effectiveBolt * 0.85) * stormK,
              (0.48 + effectiveBolt * 0.95) * stormK,
              (0.78 + effectiveBolt * 1.15) * stormK,
            ],
            alpha: 0.50 * stormK, alphaEnd: 0.08,
          });
        }

        // low creeping mist
        stormMistAcc += dt * 5.0 * stormK;
        while (stormMistAcc >= 1) {
          stormMistAcc -= 1;
          fxB.spawn({
            x: focus.x + (Math.random() - 0.5) * 42,
            y: 0.3 + Math.random() * 0.95,
            z: focus.z + (Math.random() - 0.5) * 34,
            vx: 0.38, vy: 0.02, vz: 0.24,
            life: 7.2 + Math.random() * 3.5,
            size: 3.0 + Math.random() * 2.5, sizeEnd: 5.0,
            glyph: '~-', color: [0.13, 0.19, 0.33],
            alpha: 0.08 * stormK, alphaEnd: 0,
          });
        }

        // drifting cyan-violet arcane spores
        sporeAcc += dt * 8.0 * stormK;
        while (sporeAcc >= 1) {
          sporeAcc -= 1;
          const violet = Math.random() < 0.45;
          fxA.spawn({
            x: focus.x + (Math.random() - 0.5) * 38,
            y: 0.3 + Math.random() * 2.6,
            z: focus.z + (Math.random() - 0.5) * 30,
            vx: (Math.random() - 0.5) * 0.35, vy: 0.35 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.35,
            life: 2.8 + Math.random() * 2.2, size: 0.14, sizeEnd: 0.05, glyph: '·°*+',
            color: violet ? [0.58, 0.32, 1.4] : [0.22, 0.98, 1.5],
            alpha: 0.85 * stormK, alphaEnd: 0, flicker: 0.4,
          });
        }

        // hovering spirit wisps at the pool, the monolith, the bog and the gates
        for (const w of wisps) {
          if (Math.hypot(w.x - focus.x, w.z - focus.z) > 46) continue;
          const pulse = (0.65 + 0.35 * Math.sin(t * 2.3 + w.phase)) * Math.max(stormK, 0.4);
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

      // ---------- cursed bog: murky teal-green mist rising off the water ----------
      const dBog = Math.hypot(focus.x - BG.x, focus.z - BG.z);
      if (dBog < 52 && stormK > 0.12) {
        bogMistAcc += dt * 2.8 * stormK;
        while (bogMistAcc >= 1) {
          bogMistAcc -= 1;
          const a = Math.random() * TAU;
          const rr = Math.random() * (BG.r + 2.5);
          fxB.spawn({
            x: BG.x + Math.cos(a) * rr,
            y: 0.25 + Math.random() * 0.9,
            z: BG.z + Math.sin(a) * rr,
            vx: 0.22, vy: 0.06, vz: 0.16,
            life: 6.5 + Math.random() * 3.2,
            size: 2.4 + Math.random() * 2.0, sizeEnd: 4.2,
            glyph: '~-', color: [0.10, 0.30, 0.24],
            alpha: 0.075 * stormK, alphaEnd: 0,
          });
        }
      }

      // ---------- Twilight transition: wind-whipped silver-violet mist ----------
      if (twilightK > 0.04) {
        twilightMistAcc += dt * 4.0 * twilightK;
        while (twilightMistAcc >= 1) {
          twilightMistAcc -= 1;
          fxB.spawn({
            x: focus.x + (Math.random() - 0.5) * 44,
            y: 0.35 + Math.random() * 2.3,
            z: focus.z + (Math.random() - 0.5) * 36,
            vx: 2.7 + Math.random() * 1.9, vy: 0.06, vz: -0.45 + Math.random() * 0.9,
            life: 3.8 + Math.random() * 2.4,
            size: 1.9 + Math.random() * 1.9, sizeEnd: 3.8,
            glyph: '~-', color: [0.44 * twilightK, 0.44 * twilightK, 0.58 * twilightK],
            alpha: 0.075 * twilightK, alphaEnd: 0,
          });
        }
      }

      // ---------- Dawn Brook: flowing spray and cool mist ----------
      const dBrook = Math.hypot(focus.x - DB.x, focus.z - DB.z);
      if (dBrook < 44) {
        brookSprayAcc += dt * 5.0;
        while (brookSprayAcc >= 1) {
          brookSprayAcc -= 1;
          const a = Math.random() * TAU;
          const rr = Math.random() * (DB.r * 0.85);
          const bx = DB.x + Math.cos(a) * rr, bz = DB.z + Math.sin(a) * rr;
          fxA.spawn({
            x: bx, y: 0.15 + Math.random() * 0.3, z: bz,
            vx: 0.55 + (Math.random() - 0.5) * 0.6, vy: 0.55 + Math.random() * 0.7, vz: -0.35 + (Math.random() - 0.5) * 0.6,
            life: 0.7 + Math.random() * 0.6, size: 0.13, sizeEnd: 0.05, glyph: ".'·",
            color: [0.52 + morningK * 0.4, 0.72 + morningK * 0.22, 0.86 - morningK * 0.3],
            alpha: 0.72, alphaEnd: 0,
          });
          if (Math.random() < 0.35) {
            fxB.spawn({
              x: bx, y: 0.35 + Math.random() * 0.4, z: bz,
              vx: 0.35, vy: 0.22, vz: -0.22,
              life: 2.4 + Math.random() * 1.4, size: 1.5 + Math.random() * 1.1, sizeEnd: 2.8,
              glyph: '~-', color: [0.48, 0.62, 0.66],
              alpha: 0.07, alphaEnd: 0,
            });
          }
        }
      }

      // ---------- ACT IV: calm fresh sunlit autumn morning ----------
      if (morningK > 0.04) {
        // drifting autumn leaves
        leafAcc += dt * 22 * morningK;
        while (leafAcc >= 1) {
          leafAcc -= 1;
          const pick = Math.random();
          const col = pick < 0.38
            ? [0.96, 0.74, 0.14]
            : pick < 0.74
              ? [0.94, 0.42, 0.08]
              : [0.84, 0.18, 0.10];
          fxB.spawn({
            x: focus.x + (Math.random() - 0.5) * 40,
            y: 4.5 + Math.random() * 5.2,
            z: focus.z + (Math.random() - 0.5) * 34,
            vx: 0.45 + Math.random() * 0.55,
            vy: -0.56 - Math.random() * 0.32,
            vz: (Math.random() - 0.5) * 0.35,
            life: 6.8 + Math.random() * 3.2,
            size: 0.24 + Math.random() * 0.11,
            glyph: ",`'~*",
            color: col, colorEnd: [col[0] * 0.55, col[1] * 0.55, col[2] * 0.55],
            alpha: 0.94 * morningK, alphaEnd: 0,
            spin: (Math.random() - 0.5) * 3.8, drag: 0.22,
          });
        }

        // floating golden sun-motes
        moteAcc += dt * 12 * morningK;
        while (moteAcc >= 1) {
          moteAcc -= 1;
          fxA.spawn({
            x: focus.x + (Math.random() - 0.5) * 36,
            y: 0.35 + Math.random() * 3.2,
            z: focus.z + (Math.random() - 0.5) * 30,
            vx: 0.16 + (Math.random() - 0.5) * 0.24,
            vy: 0.12 + Math.random() * 0.2,
            vz: (Math.random() - 0.5) * 0.24,
            life: 3.8 + Math.random() * 2.6, size: 0.13, sizeEnd: 0.05, glyph: '·°*',
            color: [1.38 * morningK, 1.18 * morningK, 0.66 * morningK],
            alpha: 0.80 * morningK, alphaEnd: 0, flicker: 0.28,
          });
        }

        // delicate sunlit mist curling off the Great Morning Pond
        if (dPond < 56) {
          pondMistAcc += dt * 2.8 * morningK;
          while (pondMistAcc >= 1) {
            pondMistAcc -= 1;
            const a = Math.random() * TAU;
            const rr = Math.random() * (MP.r * 0.85);
            fxB.spawn({
              x: MP.x + Math.cos(a) * rr,
              y: 0.20 + Math.random() * 0.5,
              z: MP.z + Math.sin(a) * rr,
              vx: 0.18, vy: 0.08, vz: -0.10,
              life: 6.2 + Math.random() * 3.0,
              size: 2.6 + Math.random() * 2.2, sizeEnd: 4.5,
              glyph: '~-', color: [0.62, 0.70, 0.72],
              alpha: 0.055 * morningK, alphaEnd: 0,
            });
          }
        }
      }

      // living world layer: god-rays, butterflies/fireflies, birds, footprints, horse trail,
      // blue-ash ward rings and the screen-edge frost mask (all i++ only)
      life.update(dt, game, { stormK, morningK, twilightK, dPond });
    },
  };
}
