import { clamp } from '../../core/math.js';
import { RIVER_LAYOUT, distToPolyline, smooth01 } from './layout.js';

// Pure analytical 680x680 heightfield, river canyon, waterfall cliffs, switchbacks, hidden grotto,
// water depth, shallow-wading vs deep-barrier classification, and biome queries for `i++`
// (Duskmere Vale). Zero Three.js dependencies so unit tests and Node sims run it directly.

export const WORLD_EXTENT = RIVER_LAYOUT.extent; // 680 m (-340 .. +340)
export const WORLD_HALF = WORLD_EXTENT * 0.5;
export const WATER_SURFACE_Y = 0.04;
export const DEEP_WATER_DEPTH = 2.8;

// Exact landmark coordinates reported for navigation & verification.
export const POIS = Object.freeze({
  sanctuary: Object.freeze({ x: RIVER_LAYOUT.bonfire.x, z: RIVER_LAYOUT.bonfire.z, name: 'Sanctuary Clearing' }),
  moonwell: Object.freeze({ x: RIVER_LAYOUT.moonwell.x, z: RIVER_LAYOUT.moonwell.z, name: 'Mirror Moonwell' }),
  emeraldJungle: Object.freeze({ x: -124, z: 22, name: 'Emerald Jungle & Fern Hollows' }),
  grandWaterfall: Object.freeze({ x: -108, z: -108, name: 'Twin-Tier Grand Waterfall' }),
  plungeBasin: Object.freeze({ x: -96, z: -96, r: 22, name: 'Waterfall Plunge Basin' }),
  upperSpring: Object.freeze({ x: -136, z: -136, r: 16, y: 45, name: 'Upper Mountain Spring' }),
  midLedgePool: Object.freeze({ x: -119, z: -119, r: 11, y: 23, name: 'Waterfall Mid-Tier Ledge' }),
  hiddenGrotto: Object.freeze({ x: -115, z: -115, r: 11.5, name: 'Hidden Grotto' }),
  grottoShrine: Object.freeze({ x: -121, z: -121, name: 'Cascade Rune Shrine' }),
  stoneArch: Object.freeze({ x: -24, z: -101, span: 28, clearH: 10.5, name: 'Natural Mossy Stone Arch' }),
  mountainOverlook: Object.freeze({ x: -162, z: -168, y: 46, name: 'Mountain Overlook' }),
  mirrorLake: Object.freeze({ x: 140, z: -142, r: 30, name: 'Mirror Lake & Willow Shore' }),
  dragonPeak: Object.freeze({ x: RIVER_LAYOUT.dragonRoost.x, z: RIVER_LAYOUT.dragonRoost.z, r: 34, y: 12, name: "Dragon's Peak" }),
  westCascade: Object.freeze({ x: -158, z: -14, topY: 14, poolX: -148, poolZ: -16, poolR: 9.5 }),
  eastCascade: Object.freeze({ x: 56, z: -148, topY: 11, poolX: 54, poolZ: -134, poolR: 8.5 }),
});

// Winding river centerline flowing downhill: Plunge Basin -> under Natural Stone Arch -> Dawn Brook -> Mirror Lake.
export const RIVER_PATH = Object.freeze([
  [-96, -96],
  [-74, -92],
  [-50, -96],
  [-24, -101], // Natural Mossy Stone Arch spans here
  [8, -105],
  [40, -106],  // Dawn Brook stepping-stone crossing
  [74, -116],
  [106, -128],
  [140, -142], // Mirror Lake (greatMorningPond)
]);

// Rideable mountain switchback from Cypress Ridge trail up to the Mountain Overlook & Upper Spring rim.
export const SWITCHBACK_TRAIL = Object.freeze([
  [-185, -112],
  [-214, -126],
  [-222, -154],
  [-198, -172],
  [-176, -158],
  [-162, -168],
  [-146, -158],
  [-136, -138],
]);

// Smooth deterministic hash & value noise (no external deps).
function hash2(ix, iz) {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function vnoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x, z, oct = 4) {
  let v = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < oct; i++) {
    v += vnoise(x * freq, z * freq) * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

/** Ridged multi-fractal noise (0..1) for jagged alpine crests and rock strata. */
export function ridgedFbm(x, z, oct = 5) {
  let sum = 0, amp = 0.55, freq = 1, weight = 1;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(vnoise(x * freq, z * freq) * 2 - 1);
    n = n * n * weight;
    weight = clamp(n * 1.9, 0, 1);
    sum += n * amp;
    freq *= 2.07;
    amp *= 0.5;
  }
  return clamp(sum * 0.85, 0, 1);
}

/** Closest point info along a polyline: { d, t, tx, tz } where t is 0..1 along total length. */
export function riverQuery(x, z) {
  let bestD2 = Infinity;
  let bestTx = 1, bestTz = 0;
  let bestT = 0;
  let accLen = 0;
  let totalLen = 0;
  for (let i = 0; i < RIVER_PATH.length - 1; i++) {
    const [ax, az] = RIVER_PATH[i], [bx, bz] = RIVER_PATH[i + 1];
    totalLen += Math.hypot(bx - ax, bz - az);
  }
  for (let i = 0; i < RIVER_PATH.length - 1; i++) {
    const [ax, az] = RIVER_PATH[i], [bx, bz] = RIVER_PATH[i + 1];
    const abx = bx - ax, abz = bz - az;
    const segLen = Math.hypot(abx, abz) || 1;
    const u = clamp(((x - ax) * abx + (z - az) * abz) / (segLen * segLen), 0, 1);
    const px = ax + abx * u, pz = az + abz * u;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestTx = abx / segLen;
      bestTz = abz / segLen;
      bestT = (accLen + u * segLen) / (totalLen || 1);
    }
    accLen += segLen;
  }
  return { d: Math.sqrt(bestD2), t: bestT, tx: bestTx, tz: bestTz };
}

/** River half-width at normalized position t along RIVER_PATH. */
export function riverHalfWidth(t) {
  const base = 7.6 + Math.sin(t * Math.PI * 3.0) * 1.4;
  const mouth = smooth01((t - 0.72) / 0.28) * 12.0;
  return base + mouth;
}

/** Analytical basin depth below WATER_SURFACE_Y at (x, z); <= 0 means dry land. */
export function rawWaterDepth(x, z) {
  const L = RIVER_LAYOUT;
  let depth = -10;

  // 1. Plunge Basin at the foot of the Twin-Tier Grand Waterfall
  const pb = POIS.plungeBasin;
  const dPlunge = Math.hypot(x - pb.x, z - pb.z);
  if (dPlunge < pb.r + 2.5) {
    const k = smooth01((pb.r - dPlunge) / pb.r);
    // Keep the edge facing the hidden grotto shallow & walkable so players stroll behind the curtain!
    const grottoCorridor = Math.hypot(x - (-110), z - (-110)) < 12;
    const dMax = grottoCorridor ? 0.55 : 4.6;
    depth = Math.max(depth, Math.pow(k, 0.78) * dMax);
  }

  // 2. Winding river channel connecting Plunge Basin -> Natural Arch -> Dawn Brook -> Mirror Lake
  const rq = riverQuery(x, z);
  const rw = riverHalfWidth(rq.t);
  if (rq.d < rw + 1.5) {
    const bankK = smooth01((rw - rq.d) / rw);
    // Dawn Brook crossing keeps shallow stepping-stone ford (<= 0.55 m)
    const dDawn = Math.hypot(x - L.dawnBrook.x, z - L.dawnBrook.z);
    const fordCap = dDawn < 9.5 ? 0.55 : 2.35;
    depth = Math.max(depth, Math.pow(bankK, 0.72) * fordCap);
  }

  // 3. Expanded Mirror Lake around greatMorningPond (140, -142)
  const ml = POIS.mirrorLake;
  const dLake = Math.hypot(x - ml.x, z - ml.z);
  if (dLake < ml.r + 2.5) {
    const ang = Math.atan2(z - ml.z, x - ml.x);
    const wob = Math.sin(ang * 3 + 0.6) * 2.4 + Math.cos(ang * 5 - 1.0) * 1.4;
    const edge = ml.r + wob;
    if (dLake < edge) {
      const k = smooth01((edge - dLake) / edge);
      // Wide jade-cyan shallow rim (0..0.8), emerald-teal wading belt (0.8..2.8), obsidian mirror core (> 2.8)
      depth = Math.max(depth, Math.pow(k, 0.70) * 4.85);
    }
  }

  // 4. Mirror Moonwell (shallow reflective mirror pool in Sanctuary South)
  const mw = L.moonwell;
  const dMoon = Math.hypot(x - mw.x, z - mw.z);
  if (dMoon < mw.r) {
    const k = smooth01((mw.r - dMoon) / mw.r);
    depth = Math.max(depth, Math.pow(k, 0.8) * 1.9);
  }

  // 5. Cursed Arcane Pool (SW Jungle)
  const cp = L.cursedPool;
  const dPool = Math.hypot(x - cp.x, z - cp.z);
  if (dPool < cp.r + 0.5) {
    const k = smooth01((cp.r - dPool) / cp.r);
    depth = Math.max(depth, k * 2.15);
  }

  // 6. Graveyard Bog (SE)
  const bg = L.graveyardBog;
  const dBog = Math.hypot(x - bg.x, z - bg.z);
  if (dBog < bg.r + 0.5) {
    const k = smooth01((bg.r - dBog) / bg.r);
    depth = Math.max(depth, k * 1.35);
  }

  // 7. Crypt Isle Moat (dry island center + SE ford causeway)
  const ci = L.cryptIsle;
  const dCrypt = Math.hypot(x - ci.x, z - ci.z);
  if (dCrypt > ci.isleR && dCrypt < ci.moatR) {
    const causeway = x > ci.x + 2 && Math.abs(z - (ci.z + 8)) < 3.8;
    if (!causeway) {
      const mid = (ci.isleR + ci.moatR) * 0.5;
      const half = (ci.moatR - ci.isleR) * 0.5;
      const k = 1 - Math.abs(dCrypt - mid) / half;
      depth = Math.max(depth, k * 1.8);
    }
  }

  // 8. Watchtower Moat (dry plinth + east causeway)
  const wt = L.watchtower;
  const dTower = Math.hypot(x - wt.x, z - wt.z);
  if (dTower > wt.towerR + 1.5 && dTower < wt.moatR) {
    const causeway = x > wt.x && Math.abs(z - wt.z) < 3.6;
    if (!causeway) {
      const mid = (wt.towerR + 1.5 + wt.moatR) * 0.5;
      const half = (wt.moatR - (wt.towerR + 1.5)) * 0.5;
      const k = 1 - Math.abs(dTower - mid) / half;
      depth = Math.max(depth, k * 1.85);
    }
  }

  // 9. Flooded Subterranean Sanctum (dry cross-stairs walkways)
  const fs = L.floodedSanctum;
  const dSanct = Math.hypot(x - fs.x, z - fs.z);
  if (dSanct < fs.r) {
    const stairs = Math.abs(x - fs.x) < 3.9 || Math.abs(z - fs.z) < 3.9;
    if (!stairs) depth = Math.max(depth, 0.95);
  }

  // 10. Secondary cascade plunge pools
  const wc = POIS.westCascade;
  const dWc = Math.hypot(x - wc.poolX, z - wc.poolZ);
  if (dWc < wc.poolR) depth = Math.max(depth, smooth01((wc.poolR - dWc) / wc.poolR) * 1.65);

  const ec = POIS.eastCascade;
  const dEc = Math.hypot(x - ec.poolX, z - ec.poolZ);
  if (dEc < ec.poolR) depth = Math.max(depth, smooth01((ec.poolR - dEc) / ec.poolR) * 1.55);

  return depth;
}

/** True when (x, z) is underwater at the valley water plane. */
export function waterDepthAt(x, z) {
  return Math.max(0, rawWaterDepth(x, z));
}

/** True when depth exceeds the gentle shoreline barrier (2.8 m). */
export function isDeepBarrier(x, z) {
  return rawWaterDepth(x, z) > DEEP_WATER_DEPTH;
}

/** True inside the walkable Hidden Grotto chamber behind the Grand Waterfall curtain. */
export function inHiddenGrotto(x, z) {
  const g = POIS.hiddenGrotto;
  return Math.hypot(x - g.x, z - g.z) < g.r;
}

/** Flat-plateau blend weight helper: 1 inside r0, smooth falloff to 0 at r1. */
function plateau(x, z, cx, cz, r0, r1) {
  const d = Math.hypot(x - cx, z - cz);
  return 1 - smooth01((d - r0) / Math.max(1e-3, r1 - r0));
}

/**
 * Analytical terrain elevation (metres) for `i++` (Duskmere Vale).
 * Single source of truth used by the 680x680 ground mesh, water basins, trees/flora/landmarks,
 * grass roots, player, horse, skeletons, wildlife, and Dragon's Peak.
 */
export function terrainY(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  const L = RIVER_LAYOUT;

  // Base gentle rolling dark-fantasy valley floor
  const undul = (fbm(x * 0.0085 + 3.7, z * 0.0085 - 2.1, 3) - 0.45) * 4.8;
  const micro = (fbm(x * 0.032 - 1.3, z * 0.032 + 4.4, 2) - 0.5) * 0.85;
  let y = Math.max(-0.15, undul + micro);

  // Towering ridged multi-fractal mountains framing the North & West rim (60–110 m peaks)
  const r = Math.hypot(x, z);
  const rimK = smooth01((r - 175) / 115);
  // Stronger alpine amphitheater along North (z < 0) and West (x < 0)
  const nwBias = smooth01((-(x * 0.55 + z * 0.82) + 85) / 210);
  const southGentle = 0.28 + 0.72 * nwBias;
  const ridge = ridgedFbm(x * 0.0068 + 11.4, z * 0.0068 - 7.8, 5);
  const secondary = fbm(x * 0.015 + 2.0, z * 0.015 + 5.1, 3);
  let mtn = rimK * rimK * (34 + ridge * 76 + secondary * 18) * southGentle;

  // Dramatic NW Grand Waterfall amphitheater cliff rising ~45 m behind (-108, -108)
  const diag = -(x + z) * 0.7071; // increases going NW
  const cross = (x - z) * 0.7071; // perpendicular to NW-SE waterfall axis
  const cliffFace = smooth01((diag - 146) / 18); // steep rise from diag=146 (-103,-103) to diag=164 (-116,-116)
  const cliffWidth = 1 - smooth01((Math.abs(cross) - 24) / 38);
  const upperShelf = cliffFace * cliffWidth * 45.5;
  // Mid-tier ledge around diag = 160..176 (~23 m) for Twin-Tier cascade silhouette
  const midLedge = plateau(x, z, -119, -119, 8.5, 14.5);
  const upperBasin = plateau(x, z, -136, -136, 10, 20);
  mtn = Math.max(mtn, upperShelf);

  // Add subtle highland slopes near the North-East Dragon's Peak
  const peakBlend = plateau(x, z, POIS.dragonPeak.x, POIS.dragonPeak.z, 30, 62);

  // Combine valley floor + mountains
  y += mtn;

  // Carve terraced shelf behind the waterfall for the upper spring & mid-tier look
  if (upperBasin > 0.001) {
    y = y * (1 - upperBasin) + POIS.upperSpring.y * upperBasin;
  } else if (midLedge > 0.001 && diag > 162 && diag < 176) {
    y = y * (1 - midLedge * 0.55) + POIS.midLedgePool.y * midLedge * 0.55;
  }

  // West & East smaller jungle cascades (carved shelf drops)
  const wcShelf = plateau(x, z, POIS.westCascade.x - 10, POIS.westCascade.z, 8, 22);
  y = Math.max(y, wcShelf * POIS.westCascade.topY);
  const ecShelf = plateau(x, z, POIS.eastCascade.x, POIS.eastCascade.z - 12, 8, 22);
  y = Math.max(y, ecShelf * POIS.eastCascade.topY);

  // Mountain Overlook scenic flat terrace (46 m) at (-162, -168)
  const overK = plateau(x, z, POIS.mountainOverlook.x, POIS.mountainOverlook.z, 9.5, 22);
  if (overK > 0.001) y = y * (1 - overK) + POIS.mountainOverlook.y * overK;

  // Dragon's Peak elevated battle plateau (12 m) overlooking Mirror Lake
  if (peakBlend > 0.001) {
    y = y * (1 - peakBlend) + POIS.dragonPeak.y * peakBlend;
  }

  // Rideable cobbled switchback trail ramping gently from Cypress Ridge (y~2) -> Mountain Overlook (y~46) -> Upper Spring (y~45)
  const swDist = distToPolyline(x, z, SWITCHBACK_TRAIL);
  if (swDist < 12) {
    // Compute normalized progress along SWITCHBACK_TRAIL for smooth monotonic grade
    let bestT = 0, bestD2 = Infinity, acc = 0, total = 0;
    for (let i = 0; i < SWITCHBACK_TRAIL.length - 1; i++) {
      total += Math.hypot(SWITCHBACK_TRAIL[i + 1][0] - SWITCHBACK_TRAIL[i][0], SWITCHBACK_TRAIL[i + 1][1] - SWITCHBACK_TRAIL[i][1]);
    }
    for (let i = 0; i < SWITCHBACK_TRAIL.length - 1; i++) {
      const [ax, az] = SWITCHBACK_TRAIL[i], [bx, bz] = SWITCHBACK_TRAIL[i + 1];
      const seg = Math.hypot(bx - ax, bz - az) || 1;
      const u = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (seg * seg), 0, 1);
      const px = ax + (bx - ax) * u, pz = az + (bz - az) * u;
      const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d2 < bestD2) { bestD2 = d2; bestT = (acc + u * seg) / (total || 1); }
      acc += seg;
    }
    const targetY = 2 + smooth01(bestT / 0.72) * 44;
    const blend = 1 - smooth01((swDist - 4.2) / 7.8);
    y = y * (1 - blend) + targetY * blend;
  }

  // Flatten blended Duskmere Vale landmarks cleanly so masonry/arches/props sit flush
  const flats = [
    [L.bonfire.x, L.bonfire.z, 18, 34, 0],
    [L.horse.x, L.horse.z, 10, 22, 0],
    [L.cursedPool.x, L.cursedPool.z, L.cursedPool.r + 8, L.cursedPool.r + 22, 0],
    [L.ruinedAltar.x, L.ruinedAltar.z, 19, 32, 0],
    [L.weepingMonolith.x, L.weepingMonolith.z, 13, 24, 1.2],
    [L.graveyardBog.x, L.graveyardBog.z, 18, 32, 0],
    [L.shadowGate.x, L.shadowGate.z, 14, 24, 0.4],
    [L.shadowGate2.x, L.shadowGate2.z, 14, 24, 0.3],
    [L.dawnBrook.x, L.dawnBrook.z, 14, 28, 0],
    [POIS.mirrorLake.x, POIS.mirrorLake.z, POIS.mirrorLake.r + 2, POIS.mirrorLake.r + 14, 0],
    [L.pavilion.x, L.pavilion.z, 10, 18, 0.1],
    [L.sanctuaryArch.x, L.sanctuaryArch.z, 10, 18, 0.1],
    [L.moonwell.x, L.moonwell.z, L.moonwell.r + 10, L.moonwell.r + 26, 0],
    [L.cryptIsle.x, L.cryptIsle.z, L.cryptIsle.moatR + 8, L.cryptIsle.moatR + 22, 0],
    [L.watchtower.x, L.watchtower.z, L.watchtower.moatR + 8, L.watchtower.moatR + 22, 0],
    [L.floodedSanctum.x, L.floodedSanctum.z, L.floodedSanctum.r + 8, L.floodedSanctum.r + 22, 0],
  ];
  for (const [fx, fz, r0, r1, fy] of flats) {
    const k = plateau(x, z, fx, fz, r0, r1);
    if (k > 0.001) y = y * (1 - k) + fy * k;
  }

  // Smooth trail beds along existing flat pilgrimage routes so galloping stays silky
  const flatPaths = [L.mainPath, L.westSpur, L.eastSpur, L.moonwellTrail, L.cryptTrail, L.towerTrail];
  for (const pts of flatPaths) {
    const d = distToPolyline(x, z, pts);
    if (d < 9.5) {
      const k = 1 - smooth01((d - 3.6) / 5.9);
      y *= 1 - k * 0.85;
    }
  }

  // Smooth ramp along NORTH_TRAIL ascending to Dragon's Peak
  const northD = distToPolyline(x, z, L.northTrail);
  if (northD < 11) {
    const rampK = smooth01((x - 10) / 145);
    const k = 1 - smooth01((northD - 4.0) / 7.0);
    y = y * (1 - k) + (rampK * POIS.dragonPeak.y) * k;
  }

  // Carve the walkable Hidden Grotto entrance & floor BEHIND the Grand Waterfall curtain!
  // Keeps player/horse floor smoothly near y = 0.2 inside (-115, -115) while the rock vault mesh
  // encloses the cave overhead so the waterfall cliff still towers visually to 45 m!
  const gK = plateau(x, z, POIS.hiddenGrotto.x, POIS.hiddenGrotto.z, POIS.hiddenGrotto.r - 2.5, POIS.hiddenGrotto.r + 5.5);
  if (gK > 0.001) {
    y = y * (1 - gK) + 0.18 * gK;
  }
  // Open approach lane directly through the plunge curtain
  const approachK = plateau(x, z, -109, -109, 6.5, 11.5);
  if (approachK > 0.001) y = y * (1 - approachK) + 0.08 * approachK;

  // Carve sunken river / lake / plunge basin beds below WATER_SURFACE_Y
  const wd = rawWaterDepth(x, z);
  if (wd > 0) {
    y = Math.min(y, WATER_SURFACE_Y - wd);
  } else if (y < 6.0) {
    // Gentle bank ramp right outside water edges (no vertical spikes on low shores, preserves sheer cliffs)
    const shore = smooth01((-wd) / 4.0);
    y = Math.max(WATER_SURFACE_Y + 0.04, y * (0.25 + 0.75 * shore));
  }

  return y;
}

/** Finite-difference surface normal for grounding slope checks, strata shading, and wildlife. */
export function terrainNormal(x, z, out = [0, 1, 0]) {
  const e = 1.0;
  const hL = terrainY(x - e, z);
  const hR = terrainY(x + e, z);
  const hD = terrainY(x, z - e);
  const hU = terrainY(x, z + e);
  const nx = hL - hR;
  const ny = 2 * e;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  out[0] = nx / len;
  out[1] = ny / len;
  out[2] = nz / len;
  return out;
}

/** Gentle shoreline push-back out of deep water (> 2.8 m) so wading stops softly without trapping. */
export function resolveDeepWater(pos, radius = 0.5) {
  const d = rawWaterDepth(pos.x, pos.z);
  if (d <= DEEP_WATER_DEPTH) return false;
  // Compute outward gradient of rawWaterDepth (pointing toward shallower water / shore)
  const e = 1.25;
  const gx = rawWaterDepth(pos.x + e, pos.z) - rawWaterDepth(pos.x - e, pos.z);
  const gz = rawWaterDepth(pos.x, pos.z + e) - rawWaterDepth(pos.x, pos.z - e);
  const gl = Math.hypot(gx, gz) || 1;
  const push = Math.min(1.6, (d - DEEP_WATER_DEPTH) * 1.35 + radius * 0.12);
  pos.x -= (gx / gl) * push;
  pos.z -= (gz / gl) * push;
  return true;
}

/** Returns the dominant biome id among the 6 seamless wilderness biomes. */
export function biomeAt(x, z) {
  if (inHiddenGrotto(x, z)) return 'grotto';
  if (Math.hypot(x - POIS.grandWaterfall.x, z - POIS.grandWaterfall.z) < 48) return 'waterfall';
  if (Math.hypot(x - POIS.mirrorLake.x, z - POIS.mirrorLake.z) < POIS.mirrorLake.r + 10) return 'mirrorLake';
  if (Math.hypot(x - POIS.dragonPeak.x, z - POIS.dragonPeak.z) < 44) return 'dragonPeak';
  if (Math.hypot(x - POIS.mirrorLake.x, z - POIS.mirrorLake.z) < 72 || (x > 80 && z < -30)) return 'mirrorLake';
  const y = terrainY(x, z);
  if (y > 16 || Math.hypot(x - POIS.mountainOverlook.x, z - POIS.mountainOverlook.z) < 62) return 'mountain';
  if (z > 105 && x < 20) return 'sanctuary';
  return 'jungle';
}

/** Returns approximate human-readable biome label for UI/debug. */
export function biomeLabel(x, z) {
  const b = biomeAt(x, z);
  return {
    sanctuary: 'Sanctuary Clearing',
    jungle: 'Emerald Jungle',
    waterfall: 'Grand Waterfall Basin',
    grotto: 'Hidden Grotto',
    mountain: 'High Mountain Ridge',
    mirrorLake: 'Mirror Lake Shore',
    dragonPeak: "Dragon's Peak",
  }[b] ?? 'Duskmere Vale';
}

/** Bake a Float32Array (res x res) heightmap covering [-WORLD_HALF, +WORLD_HALF] for GPU grass/terrain. */
export function bakeHeightmap(res = 256) {
  const data = new Float32Array(res * res);
  for (let j = 0; j < res; j++) {
    const z = -WORLD_HALF + (j / (res - 1)) * WORLD_EXTENT;
    for (let i = 0; i < res; i++) {
      const x = -WORLD_HALF + (i / (res - 1)) * WORLD_EXTENT;
      data[j * res + i] = terrainY(x, z);
    }
  }
  return data;
}
