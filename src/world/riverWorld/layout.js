// `i++` — THE LONG PILGRIMAGE: master layout (the single source of coordinates).
//
// A ~500 m open-world pilgrimage (playable bound 245 m radius, grass/ground extent 540 x 540 m)
// in four acts, south-west to north-east:
//   Act I   The Howling Hollow & Sunken Arcane Basin   (SW)  storm bonfire, midnight rain, mirror pool
//   Act II  Ruined Cloister, Weeping Monolith, Lantern Graveyard & Cursed Bog (mid-south + spurs)
//   Act III The Twin Shadow Gates & Living Gorge       (centre) monumental gateway arches, Dawn Brook
//   Act IV  Whispering Amber Woods & Sunlit Autumn Sanctuary (NE) autumn oaks, birches, Great Morning Pond
//
// Trail lengths: mainPath ~755 m, westSpur ~96 m, eastSpur ~363 m (approx. 1.2 km of carved trail).

// ---------- the routes (each vertex is a point the carved trail passes through) ----------
// Main pilgrimage trail: bonfire -> Howling Hollow meander -> Arcane Mirror Pool -> Ruined Cloister
// -> lawn loop east -> Twin Shadow Gates (indices 36, 38) -> gorge -> Dawn Brook (index 43)
// -> Whispering Amber Woods -> Sanctuary Arch (index 53) -> Great Morning Pond shore (index 54).
const MAIN_PATH = [
  // Act I — The Howling Hollow (winding storm hollow) and the Sunken Arcane Basin
  // the trail begins 5.8 m north-east of the bonfire so the bonfire collider never blocks it
  [-163, 155], [-152, 172], [-134, 170], [-120, 158], [-116, 142], [-128, 132],
  [-144, 136], [-158, 128], [-166, 116], [-154, 106], [-140, 108], [-128, 104],
  [-118, 108], [-112, 98], [-98, 98], [-84, 94], [-76, 82], [-66, 78],
  [-56, 84], [-50, 72], [-38, 68], [-28, 76], [-22, 64], [-18, 66],
  // Act II — Ruined Cloister (north side of the trail) and the east lawn loop
  [0, 64], [16, 58], [30, 50], [42, 38], [50, 28], [58, 14],
  [48, 2], [34, 6], [22, 6], [10, 0], [0, -10], [-10, -20],
  // Act III — Twin Shadow Gates, the gorge and the Dawn Brook crossing
  [-22, -36], [-24, -50], [-14, -62], [-10, -76], [2, -84], [16, -86],
  [28, -96], [40, -106],
  // Act IV — Whispering Amber Woods, sanctuary arch and the pond shore
  [50, -116], [56, -128], [66, -134], [76, -128], [80, -116], [88, -110],
  [94, -118], [96, -130], [98, -138], [108, -140], [122, -142],
];

// West Secret Spur: the Arcane Basin -> the Weeping Monolith.
const WEST_SPUR = [
  [-112, 98], [-124, 90], [-136, 80], [-148, 68], [-160, 56], [-172, 50], [-184, 46], [-189, 42],
];

// East Secret Spur: the lawn loop -> Lantern Graveyard & Cursed Bog -> scenic eastern ridge loop
// north to the sanctuary's east shore.
const EAST_SPUR = [
  [16, 58], [34, 54], [50, 64], [68, 74], [86, 82], [104, 86], [120, 84], [136, 76],
  [150, 66], [164, 54], [178, 40], [190, 22], [196, 2], [194, -20], [186, -44], [176, -68],
  [164, -90], [152, -110], [146, -122],
];

// A lantern stands `d` metres to the side of a trail vertex (perp to the local trail direction).
// `d` > 0 is the left-hand side walking the list; a negative `d` the right. 3.0 - 3.2 m keeps the
// 4.5 m walkable corridor of every trail completely free of colliders.
function off(path, i, d, tone) {
  const p = path[i];
  const a = path[Math.max(0, i - 1)];
  const b = path[Math.min(path.length - 1, i + 1)];
  // tangent = bisector of the incoming and outgoing unit directions (follows bends)
  let tx = 0, tz = 0;
  if (i > 0) { const l = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1; tx += (p[0] - a[0]) / l; tz += (p[1] - a[1]) / l; }
  if (i < path.length - 1) { const l = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1; tx += (b[0] - p[0]) / l; tz += (b[1] - p[1]) / l; }
  const bl = Math.hypot(tx, tz) || 1;
  tx /= bl; tz /= bl;
  // on a bend the perpendicular distance to each straight run is s * cos(half bend): widen s
  // so the lantern stays at least |d| metres clear of both runs (3.0 - 3.2 m keeps the trail corridor free)
  let c = 1;
  if (i > 0 && i < path.length - 1) {
    const l = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    c = Math.max(0.45, Math.abs(tx * ((b[0] - p[0]) / l) + tz * ((b[1] - p[1]) / l)));
  }
  const s = d / c;
  return [Math.round((p[0] - tz * s) * 10) / 10, Math.round((p[1] + tx * s) * 10) / 10, tone];
}

// Trail lantern posts: [x, z, tone] ('storm' cyan, 'twilight' pale violet, 'morning' warm gold).
const LANTERNS = [
  off(MAIN_PATH, 2, 3.2, 'storm'), off(MAIN_PATH, 5, -3.2, 'storm'), off(MAIN_PATH, 10, 3.2, 'storm'),
  off(MAIN_PATH, 14, 3.2, 'storm'), off(MAIN_PATH, 17, -3.2, 'storm'), off(MAIN_PATH, 20, 3.2, 'storm'),
  off(MAIN_PATH, 24, -3.2, 'storm'), off(MAIN_PATH, 29, 3.2, 'twilight'), off(MAIN_PATH, 34, -3.2, 'storm'),
  off(MAIN_PATH, 40, 3.2, 'twilight'), off(MAIN_PATH, 42, -3.2, 'twilight'), off(MAIN_PATH, 45, 3.2, 'twilight'),
  off(MAIN_PATH, 49, -3.2, 'twilight'), off(MAIN_PATH, 52, 3.2, 'morning'),
  off(WEST_SPUR, 2, 3.0, 'storm'), off(WEST_SPUR, 5, -3.0, 'storm'),
  off(EAST_SPUR, 2, 3.1, 'storm'), off(EAST_SPUR, 5, 3.1, 'storm'), off(EAST_SPUR, 8, -3.1, 'twilight'),
  off(EAST_SPUR, 11, 3.1, 'twilight'), off(EAST_SPUR, 14, -3.1, 'twilight'), off(EAST_SPUR, 16, 3.1, 'twilight'),
  off(EAST_SPUR, 18, -3.1, 'morning'),
];

// Key indices into MAIN_PATH (so builders and audits never repeat magic numbers).
// Eerie teal bog lanterns ringing the Cursed Bog, 3.8 m out from its bank. Any that would land
// on a trail are skipped so the 4.5 m walkable corridor stays clear.
const BOG_LANTERNS = (() => {
  const out = [];
  const cx = 118, cz = 74, rad = 6.5 + 3.8;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.42;
    const x = Math.round((cx + Math.cos(a) * rad) * 10) / 10;
    const z = Math.round((cz + Math.sin(a) * rad) * 10) / 10;
    if (distToAnyPath(x, z) > 4.6) out.push([x, z, 'bog']);
  }
  return Object.freeze(out);
})();

export const PATH_INDEX = Object.freeze({
  bonfire: 0,
  poolPass: 14,
  cloister: 23,
  eastJunction: 25,
  shadowGate1: 36,
  shadowGate2: 38,
  dawnBrook: 43,
  sanctuaryArch: 53,
  pondShore: 54,
});

export const RIVER_LAYOUT = Object.freeze({
  // world size: a ~500 m playable diameter (245 m radius), 540 m grass/ground square
  extent: 540,
  bound: 245,
  arenaRadius: 250,
  worldRadius: 240, // outermost object / tree placement radius

  // Act I — The Howling Hollow & Sunken Arcane Basin (south-west)
  bonfire: { x: -168, z: 158 },
  spawn: { x: -166.4, z: 161.4 },
  horse: { x: -156, z: 148 },
  cursedPool: { x: -106, z: 86, r: 8.6, stones: 10 },

  // Act II — Ruined Cloister, Weeping Monolith and Lantern Graveyard & Cursed Bog
  ruinedAltar: { x: -18, z: 52 },
  cloister: { x: -18, z: 52, r: 13.5 },
  weepingMonolith: { x: -194, z: 36, ring: 9.2, h: 10.8 },
  graveyardBog: { x: 118, z: 74, r: 6.5 },

  // Act III — The Twin Shadow Gates & Living Gorge
  shadowGate: { x: -22, z: -36, yawSpan: 8.8, h: 7.6 },
  shadowGate2: { x: -14, z: -62, yawSpan: 8.8, h: 7.2 },
  dawnBrook: { x: 40, z: -106, r: 7.2 },

  // Act IV — Whispering Amber Woods & Sunlit Autumn Sanctuary (north-east)
  morningPond: { x: 140, z: -142, r: 17 },
  sanctuaryArch: { x: 108, z: -140 },
  pondShore: { x: 122, z: -142 },
  pavilion: { x: 159, z: -163, ring: 5.8 },
  sanctuaryObelisk: { x: 164, z: -153 },

  mainPath: MAIN_PATH,
  westSpur: WEST_SPUR,
  eastSpur: EAST_SPUR,
  lanterns: LANTERNS,
  bogLanterns: BOG_LANTERNS,
});

export const RIVER_WORLD = Object.freeze({
  arenaRadius: RIVER_LAYOUT.arenaRadius,
  playerBound: RIVER_LAYOUT.bound,
  dragonBound: RIVER_LAYOUT.bound,
  bonfire: { x: RIVER_LAYOUT.bonfire.x, z: RIVER_LAYOUT.bonfire.z },
  horseSpawn: { x: RIVER_LAYOUT.horse.x, z: RIVER_LAYOUT.horse.z },
  playerSpawn: { x: RIVER_LAYOUT.spawn.x, z: RIVER_LAYOUT.spawn.z },
  dragonSleep: { x: -104, z: 112, yaw: 0 },
  bossTriggerZ: -1000,
  wakeRadius: 0,
});

// 3-stage sky ramp (section start values): Midnight Storm -> Silver-Violet Twilight Mist -> Crisp Golden Morning.
export const SKY_STORM = Object.freeze({
  moonColor: [0.22, 0.34, 0.68],
  moonDir: [-0.35, 0.62, -0.70],
  ambient: [0.013, 0.021, 0.045],
  fogColor: [0.005, 0.010, 0.022],
  fogNear: 15,
  fogFar: 48,
});

export const SKY_TWILIGHT = Object.freeze({
  moonColor: [0.58, 0.56, 0.72],
  moonDir: [0.18, 0.58, -0.64],
  ambient: [0.056, 0.062, 0.088],
  fogColor: [0.046, 0.052, 0.078],
  fogNear: 25,
  fogFar: 74,
});

export const SKY_MORNING = Object.freeze({
  moonColor: [1.10, 0.86, 0.54],
  moonDir: [0.68, 0.50, -0.54],
  ambient: [0.135, 0.144, 0.124],
  fogColor: [0.155, 0.195, 0.215],
  fogNear: 38,
  fogFar: 112,
});

// ---------- small math & path helpers shared by the world modules ----------
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth01 = (t) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

export function lerp3(a, b, c, t) {
  if (t <= 0.5) {
    const k = t * 2;
    return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  }
  const k = (t - 0.5) * 2;
  return [lerp(b[0], c[0], k), lerp(b[1], c[1], k), lerp(b[2], c[2], k)];
}

export function lerpScalar3(a, b, c, t) {
  return t <= 0.5 ? lerp(a, b, t * 2) : lerp(b, c, (t - 0.5) * 2);
}

/** Points every `step` metres along a polyline (the last vertex included). */
export function samplePolyline(pts, step = 2.4) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}

export function distToPolyline(x, z, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const abx = bx - ax, abz = bz - az;
    const len2 = abx * abx + abz * abz || 1e-6;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / len2));
    const dx = x - (ax + abx * t), dz = z - (az + abz * t);
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** Distance from (x, z) to the nearest of the three pilgrimage trails. */
export function distToAnyPath(x, z) {
  return Math.min(
    distToPolyline(x, z, MAIN_PATH),
    distToPolyline(x, z, WEST_SPUR),
    distToPolyline(x, z, EAST_SPUR),
  );
}

/** Length of a polyline in metres. */
export function polylineLength(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return s;
}

/**
 * Yaw for a gateway arch standing across a trail at vertex `i`: its two posts (local x = ±half)
 * end up on either side of the trail so the walker passes through along local z.
 */
export function yawAcrossPath(path, i) {
  const a = path[Math.max(0, i - 1)];
  const b = path[Math.min(path.length - 1, i + 1)];
  const dx = b[0] - a[0], dz = b[1] - a[1];
  return Math.atan2(-dx, -dz);
}

/** True when (x, z) is inside any of the four water bodies (with `pad` extra metres). */
export function inWater(x, z, pad = 0) {
  const L = RIVER_LAYOUT;
  return (
    Math.hypot(x - L.cursedPool.x, z - L.cursedPool.z) < L.cursedPool.r + pad ||
    Math.hypot(x - L.graveyardBog.x, z - L.graveyardBog.z) < L.graveyardBog.r + pad ||
    Math.hypot(x - L.dawnBrook.x, z - L.dawnBrook.z) < L.dawnBrook.r + pad ||
    Math.hypot(x - L.morningPond.x, z - L.morningPond.z) < L.morningPond.r + pad
  );
}
