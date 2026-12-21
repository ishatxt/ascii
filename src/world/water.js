import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COMMON_GLSL } from '../render/shaderLib.js';
import { createPropArtMaterial } from '../render/materials.js';
import { gis } from '../render/glyphs.js';
import { markCaster } from '../render/pipeline.js';
import { mulberry32, range } from '../core/rng.js';
import { TAU } from '../core/math.js';

// The living water of the map `i++` (riverWorld.js): a river that rises in a pool under a rock
// cleft in the north-west wall, runs south through the western clearing and slips into the tree
// line. Existing maps never build it. The water is drawn
// in the same small fine glyphs as the rest of AVADRA: a dark, cool body of water with brighter
// letters only where the flow catches the moon, animated in a pre-integrated flow coordinate so
// wide, slow reaches and narrow, quick runs join without seams (STYLE.md, "The fire field" /
// "The house style"; ADR-136). The river adds no colliders; the rock cleft and the larger new
// stones do. Everything animated is a shader phase or a pooled particle.

export const WATER_LAYOUT = {
  fall: { x: -13.8, z: -26.55, top: 7.0, bottom: 0.075, width: 3.55 },
  pool: { x: -13.8, z: -25.35, r: 3.05 },
  // centreline control points, north (the pool) to south (the tree line)
  path: [
    [-13.8, -26.35], [-13.72, -24.4], [-13.5, -22.0], [-13.62, -18.5], [-12.5, -15.0],
    [-11.0, -11.5], [-10.2, -8.0], [-9.8, -4.5], [-10.0, -1.0], [-12.0, 1.5],
    [-15.0, 3.2], [-17.5, 5.5], [-19.8, 8.5], [-21.5, 12.0], [-22.3, 15.5],
    [-22.2, 19.0],
  ],
  rocks: [
    // x, z, radius, partially submerged river stones that make the foam and wakes
    [-13.15, -23.0, 0.42], [-12.05, -17.2, 0.55], [-11.35, -13.3, 0.42],
    [-9.65, -6.7, 0.5], [-11.25, -0.35, 0.45], [-16.9, 4.15, 0.52], [-20.7, 10.2, 0.46],
    [-22.5, 16.7, 0.38],
  ],
};

const FLOW_RATE = 1.25;   // flow-coordinate metres per second at speedFactor 1
const DEPTH = 0.055;

// Glyph palettes, all verified against the world atlas by gis(). Deep letters are sparse and dim,
// ripples are tildes and dashes, crests are the little sparks, foam is small round/star marks.
const G = {
  deep: gis(".:'"),
  mid: gis(":-~'"),
  ripple: gis("~-_·"),
  crest: gis("*°+~"),
  foam: gis("*°o·"),
  fall: gis("|/\\'"),
  fallBright: gis("*°|'"),
  fallDark: gis(".:|'"),
  bank: gis(".,':-"),
};

function v3(ids) {
  return new THREE.Vector3(ids[0] ?? 0, ids[1] ?? ids[0] ?? 0, ids[2] ?? ids[0] ?? 0);
}
function v4(ids) {
  return new THREE.Vector4(ids[0] ?? 0, ids[1] ?? ids[0] ?? 0, ids[2] ?? ids[0] ?? 0, ids[3] ?? ids[0] ?? 0);
}

// ---------- curve helpers ----------
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}

function samplePath(points, step) {
  const raw = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(2, Math.ceil(segLen / (step * 0.5)));
    for (let k = 0; k < n; k++) raw.push(catmull(p0, p1, p2, p3, k / n));
  }
  raw.push(points[points.length - 1]);
  // resample by arc length so rows are evenly spaced
  const out = [];
  let acc = 0, next = 0;
  for (let i = 0; i < raw.length - 1; i++) {
    const a = raw[i], b = raw[i + 1];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (next <= acc + d) {
      const t = d > 1e-6 ? (next - acc) / d : 0;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      next += step;
    }
    acc += d;
  }
  out.push(raw[raw.length - 1].slice());
  return out;
}

function smooth01(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

// ---------- shaders ----------
const SURFACE_VERT = /* glsl */ `
  attribute vec4 aFlow; // x flow-time coordinate, y lateral metres, z depth 0..1, w signed distance to bank
  varying vec3 vW;
  varying vec4 vFlow;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    vFlow = aFlow;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SURFACE_FRAG = /* glsl */ `
  ${COMMON_GLSL}
  uniform vec3 uDeepG;
  uniform vec4 uMidG;
  uniform vec4 uRippleG;
  uniform vec4 uCrestG;
  uniform vec4 uFoamG;
  uniform vec4 uBankG;
  uniform vec4 uRocks[6]; // x, z, radius, (unused)
  uniform vec3 uFall;     // x, z, landing radius
  uniform float uFlowRate;
  uniform float uDenseMode;
  varying vec3 vW;
  varying vec4 vFlow;

  float g3(vec3 a, float i) { return i < 0.5 ? a.x : (i < 1.5 ? a.y : a.z); }
  float g4(vec4 a, float i) { return i < 0.5 ? a.x : (i < 1.5 ? a.y : (i < 2.5 ? a.z : a.w)); }

  void main() {
    float t = uTime;
    float bank = vFlow.w;
    vec2 wxz = vW.xz;

    // ---------- the wet bank strip: dark, damp earth and pebbles that blends the water into the clearing
    if (bank < 0.0) {
      vec2 g = vec2(wxz.x, -wxz.y) / vec2(0.30, 0.42);
      g.x += step(1.0, mod(floor(g.y), 2.0)) * 0.5;
      vec2 cell = floor(g);
      vec2 f = fract(g);
      float h = hash12(cell);
      float wet = smoothstep(-0.55, 0.0, bank);
      float sh = shadowAt(vW + vec3(0.0, 0.05, 0.0));
      vec3 L = ambientAt(vec3(0.0, 1.0, 0.0)) + uMoonColor * uMoonDir.y * sh * 0.85
             + pointLights(vW + vec3(0.0, 0.05, 0.0), vec3(0.0, 1.0, 0.0), 0.2);
      float m = 0.0;
      if (h > mix(0.5, 0.28, wet)) {
        float idx = g4(uBankG, floor(fract(h * 11.3) * 4.0));
        m = glyphGrad(idx, f, dFdx(g), dFdy(g));
      }
      vec3 base = mix(vec3(0.010, 0.013, 0.012), vec3(0.007, 0.014, 0.016), wet);
      vec3 ink = mix(vec3(0.045, 0.058, 0.048), vec3(0.070, 0.115, 0.130), wet);
      vec3 col = base * L + ink * L * m * 1.35;
      // a thin wet sheen right at the water line
      col += vec3(0.035, 0.060, 0.075) * L * wet * wet;
      col = applyFog(col, vW);
      gl_FragColor = vec4(col, 0.0);
      return;
    }

    // ---------- water
    float depth = clamp(vFlow.z, 0.0, 1.0);
    float v = vFlow.y;
    float u = vFlow.x;
    float shore = smoothstep(0.0, 0.8, bank);
    float deepK = smoothstep(0.12, 0.82, depth);
    float ph = u - t * uFlowRate; // advected flow coordinate: the same phase everywhere along the river

    // gentle surface waves, plus ring waves spreading from the stones
    float w1 = sin(ph * 2.15 + sin(v * 1.15) * 0.8 + v * 0.75);
    float w2 = sin(ph * 4.65 - v * 1.6 + 1.2);
    float w3 = sin(ph * 7.9 + v * 2.9 + 2.1);
    float wave = 0.5 + 0.27 * w1 + 0.15 * w2 + 0.055 * w3;
    float rockFoam = 0.0;
    float rockWave = 0.0;
    for (int i = 0; i < 6; i++) {
      vec4 rk = uRocks[i];
      if (rk.z <= 0.0) continue;
      vec2 d2 = wxz - rk.xy;
      float d = length(d2);
      if (d < rk.z * 3.2) {
        float rr = rk.z;
        float ang = atan(d2.y, d2.x);
        float env = exp(-max(d - rr * 0.85, 0.0) * 1.35);
        rockWave += sin(d * 10.0 - t * 5.5 + ang * 1.5) * env * 0.19;
        float ring = (1.0 - smoothstep(rr * 1.15, rr * 2.15, d)) * smoothstep(rr * 0.58, rr * 0.96, d);
        ring *= 0.62 + 0.38 * sin(ang * 5.0 + t * 2.2 + rr * 9.0);
        rockFoam = max(rockFoam, ring);
      }
    }
    wave += rockWave;

    // the waterfall landing: churn, radial ripple rings and a steady cap of foam
    vec2 fd = wxz - uFall.xy;
    float fallD = length(fd);
    float fallNear = 1.0 - smoothstep(uFall.z * 0.25, uFall.z * 2.1, fallD);
    float fallAng = atan(fd.y, fd.x);
    wave += sin(fallD * 12.0 - t * 7.0 + fallAng * 2.0) * fallNear * 0.26;
    float fallFoam = fallNear * (0.56 + 0.44 * sin(fallD * 9.0 - t * 6.2 + fallAng * 3.0));
    fallFoam = clamp(fallFoam, 0.0, 1.0);

    // only a thin lace of foam on the shallow edges
    float bankFoam = (1.0 - smoothstep(0.05, 0.62, bank)) * (0.28 + 0.2 * sin(ph * 3.1 + v * 4.2));
    float foam = clamp(rockFoam + fallFoam * 1.15 + bankFoam, 0.0, 1.0);

    // flow-aligned glyph lattice: cells travel downstream with the water and hold their letter
    vec2 csz = mix(vec2(0.30, 0.39), vec2(0.19, 0.26), uDenseMode);
    vec2 fp = vec2(ph, v) / csz;
    fp.x += step(1.0, mod(floor(fp.y), 2.0)) * 0.5;
    vec2 cell = floor(fp);
    vec2 f = fract(fp);
    float h = hash12(cell);
    float var = floor(fract(h * 17.3) * 4.0);

    float glint = smoothstep(0.72, 0.97, 0.5 + 0.5 * sin(ph * 3.5 + v * 2.55 + 0.4 + sin(ph * 1.25 - v * 1.8)));
    float crest = smoothstep(0.58, 0.86, wave);
    float bright = clamp(crest * 0.72 + glint * 0.55, 0.0, 1.0);

    float idx;
    if (foam > 0.30) idx = g4(uFoamG, min(3.0, floor(clamp(foam + (h - 0.5) * 0.28, 0.0, 0.999) * 4.0)));
    else if (bright > 0.74) idx = g4(uCrestG, var);
    else if (wave > 0.54 || bright > 0.40) idx = g4(uRippleG, var);
    else if (bright > 0.13) idx = g4(uMidG, var);
    else idx = g3(uDeepG, min(2.0, var));

    float m = glyphGrad(idx, f, dFdx(fp), dFdy(fp));

    float sh = shadowAt(vW + vec3(0.0, 0.06, 0.0));
    vec3 L = ambientAt(vec3(0.0, 1.0, 0.0)) + uMoonColor * uMoonDir.y * sh * 0.95
           + pointLights(vW + vec3(0.0, 0.06, 0.0), vec3(0.0, 1.0, 0.0), 0.35);

    // depth: dark blue-green in Classic; near-black glassy obsidian-slate in Dense JS mode
    vec3 baseClassic = mix(vec3(0.017, 0.030, 0.033), vec3(0.0045, 0.011, 0.020), deepK);
    vec3 baseDense = mix(vec3(0.0045, 0.0095, 0.0145), vec3(0.0012, 0.0032, 0.0070), deepK);
    vec3 base = mix(baseClassic, baseDense, uDenseMode);
    base *= 0.78 + 0.22 * shore;
    vec3 cool = mix(vec3(0.080, 0.135, 0.175), vec3(0.065, 0.145, 0.195), uDenseMode);
    vec3 deepInk = mix(vec3(0.045, 0.075, 0.105), vec3(0.018, 0.042, 0.064), uDenseMode);
    vec3 crestInk = mix(vec3(0.29, 0.43, 0.55), vec3(0.32, 0.52, 0.66), uDenseMode);
    vec3 foamInk = mix(vec3(0.66, 0.80, 0.89), vec3(0.76, 0.90, 0.97), uDenseMode);
    vec3 ink = mix(deepInk, cool, smoothstep(0.05, 0.45, bright));
    ink = mix(ink, crestInk, smoothstep(0.55, 0.85, bright));
    ink = mix(ink, foamInk, smoothstep(0.35, 0.78, foam));
    // the deep centre stays darker and quieter; highlights sit on the crests and foam only
    ink *= mix(1.0, 0.56, deepK * (1.0 - 0.65 * crest) * (1.0 - 0.75 * foam));

    float churn = 1.0 + 1.25 * fallNear;
    vec3 col = base * L;
    col += ink * L * m * (0.92 + 0.42 * glint + 0.5 * foam) * churn;
    // moon sheen on the moving surface (kept understated: no blown-out blue)
    float sheen = (0.35 + 0.65 * glint) * (0.65 + 0.35 * crest);
    col += uMoonColor * vec3(0.30, 0.42, 0.52) * sheen * sh * (0.16 + 0.38 * shore) * (1.0 - 0.4 * deepK);
    // Dense JS: inverted mirror glint for the hero and nearby warm point lights + crisp edge glint
    if (uDenseMode > 0.01) {
      float rip = sin(t * 2.2 + vW.z * 6.5 + vW.x * 2.1) * 0.08 * (0.5 + wave);
      vec2 refP = vW.xz + vec2(rip, rip * 0.6);
      vec2 pd = vec2(refP.x - uFocus.x, (refP.y - (uFocus.z + 1.3)) * 0.52);
      float heroRefl = exp(-dot(pd, pd) / 1.35) * (0.55 + 0.45 * smoothstep(0.25, 0.9, wave));
      vec3 lightRefl = vec3(0.0);
      for (int i = 0; i < MAX_PL; i++) {
        if (uPLRad[i] <= 0.0) continue;
        vec2 dl = vec2(refP.x - uPLPos[i].x, (refP.y - (uPLPos[i].z + 1.1)) * 0.62);
        float ld2 = dot(dl, dl);
        if (ld2 > 22.0) continue;
        vec3 lc = uPLCol[i];
        float lu = max(lc.r, max(lc.g, lc.b));
        if (lu > 0.001) lightRefl += (lc / lu) * exp(-ld2 / 3.4);
      }
      float edgeFresnel = (1.0 - smoothstep(0.0, 0.38, bank)) * (0.45 + 0.55 * glint);
      col += (vec3(0.95, 0.62, 0.28) * heroRefl * 0.26 + lightRefl * 0.24 + vec3(0.20, 0.44, 0.56) * edgeFresnel * 0.22) * (0.35 + 0.85 * m) * uDenseMode;
    }
    // the waterfall's cool bounce light on the pool
    col += vec3(0.20, 0.30, 0.38) * fallNear * (0.055 + 0.11 * m) * (0.65 + 0.35 * sh);

    col = applyFog(col, vW);
    gl_FragColor = vec4(col, 0.0);
  }
`;

const FALL_VERT = /* glsl */ `
  attribute vec4 aFall; // x distance down the sheet (m), y lateral metres, z normalised drop 0..1, w seed
  varying vec3 vW;
  varying vec4 vFall;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    vFall = aFall;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FALL_FRAG = /* glsl */ `
  ${COMMON_GLSL}
  uniform vec4 uFallG;
  uniform vec4 uFallBrightG;
  uniform vec4 uFallDarkG;
  uniform vec4 uFoamG;
  uniform float uFallSpeed;
  varying vec3 vW;
  varying vec4 vFall;

  float g4(vec4 a, float i) { return i < 0.5 ? a.x : (i < 1.5 ? a.y : (i < 2.5 ? a.z : a.w)); }

  void main() {
    float t = uTime;
    float down = vFall.x;
    float lat = vFall.y;
    float s = vFall.z;
    float seed = vFall.w;
    float fu = down - t * uFallSpeed + seed * 3.7;

    // three layers of falling water: a main sheet, a faster bright inner veil and a slower outer
    // curtain. Their phases are all in the same downward coordinate and never reset.
    float a = sin((down - t * (uFallSpeed + 2.2)) * 4.0 + lat * 8.2 + seed * 5.1);
    float b = sin((down - t * (uFallSpeed - 1.3)) * 6.8 - lat * 15.5 + 1.4 + seed);
    float c = sin((down - t * (uFallSpeed + 4.4)) * 2.9 + lat * 21.0 + seed * 2.3);
    float layer = 0.5 + 0.23 * a + 0.16 * b + 0.075 * c;

    // vertical curtains: thin dark seams and bright ribbons down the fall
    float ribbon = 0.5 + 0.5 * sin(lat * 7.5 + seed * 4.0 + sin(down * 0.7 + t * 1.2) * 0.55);
    ribbon = smoothstep(0.35, 0.85, ribbon);
    float lum = clamp(layer * (0.72 + 0.42 * ribbon), 0.0, 1.0);

    // the lip catches the light; the foot dissolves into pool foam and spray
    float lip = 1.0 - smoothstep(0.0, 0.10, s);
    float foot = smoothstep(0.78, 1.0, s);
    float edge = smoothstep(0.80, 1.0, abs(lat) / max(0.25, 1.1 + 0.35 * s));
    lum = clamp(lum + lip * 0.16 + foot * 0.24 + edge * 0.08, 0.0, 1.0);
    float foam = clamp(foot * (0.55 + 0.45 * sin(lat * 13.0 + down * 4.5 - t * 6.0 + seed * 3.0)), 0.0, 1.0);
    if (lip > 0.25) foam = max(foam, lip * 0.45);

    vec2 csz = vec2(0.22, 0.46);
    vec2 fp = vec2(fu, lat) / csz;
    fp.x += step(1.0, mod(floor(fp.y + seed * 3.0), 2.0)) * 0.5;
    vec2 cell = floor(fp);
    vec2 f = fract(fp);
    float h = hash12(cell + vec2(seed * 13.1, 4.2));
    float var = floor(fract(h * 13.7) * 4.0);

    float idx;
    if (foam > 0.42) idx = g4(uFoamG, var);
    else if (lum > 0.62) idx = g4(uFallBrightG, var);
    else if (lum > 0.32) idx = g4(uFallG, var);
    else idx = g4(uFallDarkG, var);
    float m = glyphGrad(idx, f, dFdx(fp), dFdy(fp));

    float sh = shadowAt(vW + vec3(0.0, 0.05, 0.1));
    vec3 L = ambientAt(vec3(0.0, 0.35, 0.94)) + uMoonColor * max(dot(vec3(0.0, 0.3, 0.95), uMoonDir), 0.0) * sh
           + pointLights(vW, vec3(0.0, 0.2, 1.0), 0.5);

    vec3 base = mix(vec3(0.010, 0.022, 0.032), vec3(0.020, 0.038, 0.050), lum);
    vec3 ink = mix(vec3(0.09, 0.16, 0.21), vec3(0.38, 0.55, 0.68), smoothstep(0.18, 0.72, lum));
    ink = mix(ink, vec3(0.80, 0.91, 0.97), smoothstep(0.36, 0.80, foam));
    vec3 col = base * L * (0.7 + 0.5 * lum);
    col += ink * L * m * (0.95 + 0.65 * lum + 0.5 * foam);
    // soft cool glow around the falling water and the landing mist
    col += vec3(0.18, 0.28, 0.37) * (0.035 + 0.055 * lum + 0.06 * foot);
    col = applyFog(col, vW);
    gl_FragColor = vec4(col, 0.0);
  }
`;

function waterShared(U) {
  return {
    uTime: U.uTime, uMoonDir: U.uMoonDir, uMoonColor: U.uMoonColor, uAmbient: U.uAmbient,
    uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar, uFocus: U.uFocus,
    uCamPos: U.uCamPos, uPLPos: U.uPLPos, uPLCol: U.uPLCol, uPLRad: U.uPLRad,
    uShadowMap: U.uShadowMap, uShadowMatrix: U.uShadowMatrix, uShadowTexel: U.uShadowTexel,
    uGlyphAtlas: U.uGlyphAtlas, uScorch: U.uScorch, uScorchBounds: U.uScorchBounds,
    uDenseMode: U.uDenseMode ?? { value: 1.0 },
  };
}

function makeSurfaceMaterial(U, { rocks, fall, flowRate = FLOW_RATE, seed = 0 }) {
  const fallR = fall.r ?? 1.49;
  const rockVecs = [];
  for (let i = 0; i < 6; i++) {
    const r = rocks[i];
    rockVecs.push(r ? new THREE.Vector4(r[0], r[1], r[2], seed) : new THREE.Vector4(1e4, 1e4, -1e4, 0));
  }
  return new THREE.ShaderMaterial({
    uniforms: {
      ...waterShared(U),
      uDeepG: { value: v3(G.deep) },
      uMidG: { value: v4(G.mid) },
      uRippleG: { value: v4(G.ripple) },
      uCrestG: { value: v4(G.crest) },
      uFoamG: { value: v4(G.foam) },
      uBankG: { value: v4(G.bank) },
      uRocks: { value: rockVecs },
      uFall: { value: new THREE.Vector3(fall.x, fall.z, fallR) },
      uFlowRate: { value: flowRate },
    },
    vertexShader: SURFACE_VERT,
    fragmentShader: SURFACE_FRAG,
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

// ---------- geometry ----------
function computeAdaptiveRows(center, obstacles, step) {
  const dense = samplePath(center, step);
  const rows = [];
  let s = 0;
  let prev = null;
  let flow = 0;
  for (let i = 0; i < dense.length; i++) {
    const p = dense[i];
    if (prev) s += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    // tangent from neighbours
    const a = dense[Math.max(0, i - 1)], b = dense[Math.min(dense.length - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1];
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    // nearest obstacle clearance (only obstacles near this point matter)
    let clear = 99;
    if (obstacles) {
      for (let k = 0; k < obstacles.length; k++) {
        const o = obstacles[k];
        const dx = p[0] - o.x, dz = p[1] - o.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 400) clear = Math.min(clear, Math.sqrt(d2) - o.r);
      }
    }
    // the wide pool at the foot of the fall, then a river that widens and narrows with the room
    let half;
    if (s < 2.4) {
      const k = smooth01(s / 2.4);
      half = WATER_LAYOUT.pool.r * (1 - 0.26 * k);
    } else {
      const room = Math.max(1.15, Math.min(2.55, clear - 0.82));
      const wob = Math.sin(s * 0.42 + 0.6) * 0.13 + Math.sin(s * 0.19 + 2.0) * 0.12;
      half = Math.max(1.15, Math.min(room, room + wob));
      // smooth the join with the pool mouth
      const join = smooth01((s - 2.4) / 2.2);
      half = (WATER_LAYOUT.pool.r * 0.74) * (1 - join) + half * join;
    }
    // narrow runs carry faster water; wide reaches slow down
    const speedFactor = Math.max(0.58, Math.min(1.25, 1.2 - (half - 1.15) * 0.28));
    if (prev) flow += Math.hypot(p[0] - prev[0], p[1] - prev[1]) / speedFactor;
    prev = p;
    rows.push({ x: p[0], z: p[1], tx, tz, nx: -tz, nz: tx, half, depth: Math.min(1, 0.35 + half * 0.24), s, flow, speedFactor });
  }
  return rows;
}

function buildSurfaceGeometry(rows, bankMargin = 0.55, cols = 9) {
  const positions = [];
  const flowAttr = [];
  const indices = [];
  const nAcross = cols + 1;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const halfAll = r.half + bankMargin;
    for (let j = 0; j < nAcross; j++) {
      const lat = (-1 + (2 * j) / cols) * halfAll;
      const x = r.x + r.nx * lat;
      const z = r.z + r.nz * lat;
      positions.push(x, DEPTH, z);
      const inside = Math.abs(lat) <= r.half;
      const distBank = r.half - Math.abs(lat);
      const frac = Math.min(1, Math.abs(lat) / Math.max(0.01, r.half));
      const dNorm = inside ? Math.pow(1 - frac * frac, 0.72) * r.depth : 0;
      flowAttr.push(r.flow, lat, dNorm, distBank);
    }
  }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * nAcross + j, b = a + 1, c = a + nAcross, d = c + 1;
      // swapping the winding makes the surface face up (+y); the material is double-sided anyway
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flowAttr, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// one curved vertical sheet of falling water. `y0` is the lip, `y1` the landing height; the sheet
// bulges gently toward the clearing as it falls so it has depth from the game camera.
function buildFallSheet({ x, y0, y1, z, widthTop, widthBottom, height, seed = 0, rows = 18, cols = 10, bulge = 0.55, lean = 0.35 }) {
  const positions = [], attr = [], indices = [];
  const nAcross = cols + 1;
  for (let i = 0; i <= rows; i++) {
    const s = i / rows;
    const y = y0 + (y1 - y0) * s;
    const w = widthTop + (widthBottom - widthTop) * smooth01(s);
    const out = bulge * Math.sin(Math.min(1, s * 1.25) * Math.PI * 0.5);
    const sway = Math.sin(s * 3.0 + seed * 2.0) * 0.07;
    for (let j = 0; j <= cols; j++) {
      const latN = -1 + (2 * j) / cols;
      const lat = latN * w * 0.5;
      const edgeCurl = Math.abs(latN) * Math.abs(latN) * 0.16;
      positions.push(x + lat + sway * latN, y, z + lean * s + out - edgeCurl);
      attr.push(s * height, lat, s, seed);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * nAcross + j, b = a + 1, c = a + nAcross, d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aFall', new THREE.Float32BufferAttribute(attr, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Build the rock cleft and its wet/mossy stones through the prop-art path. Every piece gets the
// carved flat-facet attributes the prop art material expects (position, normal, aCol, aAO, aEdge).
function rockBlock({ x, y, z, sx, sy, sz, sides = 6, block = false, seed = 0, yaw = 0, moss = 0.5, wet = 0.6, sharp = 0.2 }) {
  let geo;
  if (block) {
    geo = new THREE.CylinderGeometry(0.78, 1.0, 1, sides, 2);
  } else {
    geo = new THREE.IcosahedronGeometry(1, 1);
  }
  geo = geo.index ? geo.toNonIndexed() : geo;
  geo.deleteAttribute('uv');
  const p = geo.attributes.position;
  // deform by a position-keyed hash so shared positions move together (watertight, flat facets)
  const rnd = mulberry32(0x51f15e + seed * 9173);
  const seen = new Map();
  const jx = [], jy = [], jz = [];
  const h = (key) => {
    let v = seen.get(key);
    if (v === undefined) {
      // deterministic per-vertex jitter is fine for flat-shaded rock facets
      v = [1 + (rnd() - 0.5) * sharp, 1 + (rnd() - 0.5) * sharp, 1 + (rnd() - 0.5) * sharp];
      seen.set(key, v);
    }
    return v;
  };
  for (let i = 0; i < p.count; i++) {
    let px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    const key = `${px.toFixed(3)},${py.toFixed(3)},${pz.toFixed(3)}`;
    const k = h(key);
    px *= k[0]; py *= k[1]; pz *= k[2];
    p.setXYZ(i, px * sx, py * sy, pz * sz);
  }
  const cy = Math.cos(yaw), syw = Math.sin(yaw);
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), pz = p.getZ(i);
    p.setXYZ(i, px * cy - pz * syw + x, p.getY(i) + y, px * syw + pz * cy + z);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  const n = p.count;
  const aCol = new Float32Array(n * 3);
  const aAO = new Float32Array(n);
  const aEdge = new Float32Array(n);
  const slate = [0.105, 0.122, 0.140];
  const mossC = [0.062, 0.095, 0.055];
  const wetC = [0.052, 0.070, 0.088];
  for (let i = 0; i < n; i++) {
    const wx = p.getX(i), wy = p.getY(i), wz = p.getZ(i);
    const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i);
    const low = 1 - smooth01((wy - 0.05) / 1.8); // lower rock is wetter
    const wetK = Math.max(low * wet, 0.18 * wet);
    const mossK = smooth01((ny - 0.28) / 0.55) * moss * (1 - low * 0.35);
    const c = [0, 0, 0];
    for (let c0 = 0; c0 < 3; c0++) {
      let v = slate[c0] * (1 - wetK * 0.45) + wetC[c0] * wetK * 0.62;
      v = v * (1 - mossK) + mossC[c0] * mossK;
      c[c0] = v;
    }
    aCol.set(c, i * 3);
    aAO[i] = 0.52 + 0.48 * smooth01((wy - 0.05) / 2.2) * (0.72 + 0.28 * smooth01((ny + 1) / 2));
    // wet edges and upward-facing caps catch the moon into the letter ramp
    aEdge[i] = Math.max(0, (0.22 + 0.36 * smooth01(ny) + 0.22 * low) * (0.55 + 0.45 * wet));
  }
  geo.setAttribute('aCol', new THREE.BufferAttribute(aCol, 3));
  geo.setAttribute('aAO', new THREE.BufferAttribute(aAO, 1));
  geo.setAttribute('aEdge', new THREE.BufferAttribute(aEdge, 1));
  geo.computeBoundingSphere();
  return geo;
}

function buildRocks(colliders) {
  const F = WATER_LAYOUT.fall;
  const geos = [];
  const add = (o) => geos.push(rockBlock(o));
  // the cleft: two tall shoulders flanking the fall, a back wall and a lip over the source
  add({ x: F.x - 2.28, y: 3.25, z: F.z - 1.65, sx: 1.42, sy: 3.55, sz: 1.7, sides: 7, block: true, seed: 11, yaw: 0.22, moss: 0.55, wet: 0.75, sharp: 0.42 });
  add({ x: F.x + 2.25, y: 3.05, z: F.z - 1.55, sx: 1.36, sy: 3.35, sz: 1.65, sides: 6, block: true, seed: 12, yaw: -0.18, moss: 0.55, wet: 0.75, sharp: 0.42 });
  add({ x: F.x - 2.55, y: 5.25, z: F.z - 1.15, sx: 1.25, sy: 1.45, sz: 1.35, sides: 6, block: true, seed: 13, yaw: 0.5, moss: 0.65, wet: 0.5, sharp: 0.34 });
  add({ x: F.x + 2.5, y: 5.05, z: F.z - 1.2, sx: 1.2, sy: 1.35, sz: 1.3, sides: 7, block: true, seed: 14, yaw: -0.45, moss: 0.65, wet: 0.5, sharp: 0.34 });
  add({ x: F.x, y: 3.45, z: F.z - 2.9, sx: 3.3, sy: 3.75, sz: 1.2, sides: 8, block: true, seed: 15, yaw: 0.08, moss: 0.5, wet: 0.45, sharp: 0.36 });
  add({ x: F.x - 1.75, y: 6.55, z: F.z - 2.0, sx: 1.45, sy: 0.95, sz: 1.25, sides: 6, block: true, seed: 16, yaw: 0.3, moss: 0.7, wet: 0.45, sharp: 0.3 });
  add({ x: F.x + 1.75, y: 6.45, z: F.z - 2.05, sx: 1.4, sy: 0.9, sz: 1.2, sides: 6, block: true, seed: 17, yaw: -0.3, moss: 0.7, wet: 0.45, sharp: 0.3 });
  // base boulders and wet stepping rocks around the pool
  add({ x: F.x - 3.15, y: 0.55, z: F.z + 0.55, sx: 0.95, sy: 0.85, sz: 0.9, seed: 21, yaw: 0.7, moss: 0.8, wet: 0.9, sharp: 0.34 });
  add({ x: F.x + 3.05, y: 0.5, z: F.z + 0.35, sx: 0.9, sy: 0.8, sz: 0.85, seed: 22, yaw: -0.5, moss: 0.8, wet: 0.9, sharp: 0.34 });
  add({ x: F.x - 2.35, y: 0.38, z: F.z + 1.65, sx: 0.68, sy: 0.6, sz: 0.62, seed: 23, yaw: 0.4, moss: 0.7, wet: 0.95, sharp: 0.3 });
  add({ x: F.x + 2.25, y: 0.34, z: F.z + 1.85, sx: 0.62, sy: 0.55, sz: 0.58, seed: 24, yaw: -0.7, moss: 0.65, wet: 0.95, sharp: 0.3 });
  add({ x: F.x - 1.3, y: 0.3, z: F.z + 2.35, sx: 0.52, sy: 0.46, sz: 0.48, seed: 25, yaw: 0.2, moss: 0.6, wet: 0.95, sharp: 0.26 });
  add({ x: F.x + 1.45, y: 0.28, z: F.z + 2.55, sx: 0.48, sy: 0.44, sz: 0.44, seed: 26, yaw: 0.9, moss: 0.6, wet: 0.95, sharp: 0.26 });
  // a few mossy stones on the banks (small, no collision)
  const bankRocks = [
    [-15.9, -21.4, 0.48], [-11.95, -20.6, 0.36], [-14.1, -15.8, 0.42], [-8.8, -9.2, 0.38],
    [-11.95, -5.2, 0.34], [-13.9, 1.8, 0.45], [-19.1, 7.2, 0.4], [-23.3, 13.8, 0.42],
    [-20.8, 19.9, 0.36], [-10.7, 4.9, 0.33],
  ];
  bankRocks.forEach(([x, z, r], i) => {
    add({ x, y: r * 0.5, z, sx: r * 1.25, sy: r * 0.85, sz: r * 1.05, seed: 31 + i, yaw: i * 1.7, moss: 0.85, wet: 0.75, sharp: 0.36 });
  });
  // small wet pebbles along the banks (very low, no collision; they break up the bank line)
  const rng = mulberry32(0x7742);
  const rows = WATER_LAYOUT.path;
  for (let i = 0; i < 26; i++) {
    const k = Math.floor(rng() * (rows.length - 1));
    const a = rows[k], b = rows[k + 1];
    const t = rng();
    const x = a[0] + (b[0] - a[0]) * t + (rng() - 0.5) * 3.6;
    const z = a[1] + (b[1] - a[1]) * t + (rng() - 0.5) * 3.6;
    const r = range(rng, 0.09, 0.2);
    // keep pebbles out of the main pool centre and away from the cliff footprint
    if (Math.hypot(x - WATER_LAYOUT.pool.x, z - WATER_LAYOUT.pool.z) < 2.5) continue;
    if (x > F.x - 3.1 && x < F.x + 3.1 && z < F.z - 0.1) continue;
    add({ x: x + (x < WATER_LAYOUT.pool.x ? -1.8 : 1.8), y: r * 0.5, z, sx: r * 1.1, sy: r * 0.7, sz: r, seed: 101 + i, yaw: rng() * TAU, moss: 0.7, wet: 0.9, sharp: 0.3 });
  }
  // partially submerged river stones (also the foam wakes in the surface shader)
  WATER_LAYOUT.rocks.forEach(([x, z, r], i) => {
    add({ x, y: r * 0.38, z, sx: r * 1.35, sy: r * 0.85, sz: r * 1.05, seed: 61 + i, yaw: i * 1.3, moss: 0.8, wet: 0.95, sharp: 0.36 });
  });
  const geo = mergeGeometries(geos);
  geo.computeBoundingSphere();

  // colliders for the cleft shoulders/back and the bigger new boulders, so the player walks around
  // them and never through the waterfall. The pool and river stay fully walkable.
  if (colliders?.add) {
    colliders.add(F.x - 2.28, F.z - 1.55, 1.7, 'waterfallRock');
    colliders.add(F.x + 2.25, F.z - 1.45, 1.65, 'waterfallRock');
    colliders.add(F.x, F.z - 2.85, 2.35, 'waterfallRock');
    colliders.add(F.x - 3.15, F.z + 0.55, 0.85, 'mossRock');
    colliders.add(F.x + 3.05, F.z + 0.35, 0.8, 'mossRock');
    colliders.add(-15.9, -21.4, 0.42, 'mossRock');
    colliders.add(-13.9, 1.8, 0.4, 'mossRock');
    colliders.add(-19.1, 7.2, 0.36, 'mossRock');
    colliders.add(-23.3, 13.8, 0.38, 'mossRock');
  }
  return { geo, collidersAdded: 9 };
}

// ---------- the water object ----------
export function createWater(U, colliders, opts = {}) {
  const group = new THREE.Group();
  group.name = 'water';
  const F = WATER_LAYOUT.fall;

  // obstacles for the adaptive width: colliders + the set's tree/boulder spots (passed by forest.js)
  const obstacles = [];
  if (colliders?.circles) for (const c of colliders.circles) obstacles.push({ x: c.x, z: c.z, r: c.r + 0.35 });
  if (Array.isArray(opts.obstacles)) for (const o of opts.obstacles) obstacles.push(o);

  const rows = computeAdaptiveRows(WATER_LAYOUT.path, obstacles, 0.5);

  // river + bank strip
  const surfaceGeo = buildSurfaceGeometry(rows, 0.55, 9);
  // the shader takes six foam wakes; the eight stones in the layout are all drawn, the six
  // largest get the shader wake (uRocks is filled below from the biggest six)
  const foamRocks = WATER_LAYOUT.rocks.slice().sort((a, b) => b[2] - a[2]).slice(0, 6);
  const surfaceMat = makeSurfaceMaterial(U, {
    rocks: foamRocks,
    fall: { x: F.x, z: F.z + 0.95, r: F.width * 0.42 },
  });
  const surface = new THREE.Mesh(surfaceGeo, surfaceMat);
  surface.name = 'riverSurface';
  surface.renderOrder = 1;
  surface.frustumCulled = true;
  group.add(surface);

  // waterfall: main sheet + two little side trickles, all one draw call and one material
  const fallGeos = [];
  fallGeos.push(buildFallSheet({
    x: F.x, y0: F.top, y1: F.bottom, z: F.z - 0.12, widthTop: F.width * 0.82, widthBottom: F.width * 1.05,
    height: F.top - F.bottom, seed: 0.0, rows: 20, cols: 12, bulge: 0.62, lean: 0.42,
  }));
  // a narrow bright veil slightly in front of the main sheet
  fallGeos.push(buildFallSheet({
    x: F.x - 0.55, y0: F.top - 0.12, y1: F.bottom + 0.02, z: F.z + 0.02, widthTop: F.width * 0.22, widthBottom: F.width * 0.3,
    height: F.top - F.bottom, seed: 0.37, rows: 16, cols: 4, bulge: 0.52, lean: 0.34,
  }));
  // two small side trickles spilling off the shoulders
  fallGeos.push(buildFallSheet({
    x: F.x - 2.62, y0: 4.6, y1: 0.2, z: F.z - 0.25, widthTop: 0.25, widthBottom: 0.42,
    height: 4.4, seed: 0.61, rows: 12, cols: 3, bulge: 0.34, lean: 0.16,
  }));
  fallGeos.push(buildFallSheet({
    x: F.x + 2.48, y0: 4.05, y1: 0.18, z: F.z - 0.18, widthTop: 0.18, widthBottom: 0.34,
    height: 3.9, seed: 0.83, rows: 11, cols: 3, bulge: 0.28, lean: 0.14,
  }));
  const fallGeo = mergeGeometries(fallGeos);
  const fallMat = new THREE.ShaderMaterial({
    uniforms: {
      ...waterShared(U),
      uFallG: { value: v4(G.fall) },
      uFallBrightG: { value: v4(G.fallBright) },
      uFallDarkG: { value: v4(G.fallDark) },
      uFoamG: { value: v4(G.foam) },
      uFallSpeed: { value: 5.1 },
    },
    vertexShader: FALL_VERT,
    fragmentShader: FALL_FRAG,
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const fall = new THREE.Mesh(fallGeo, fallMat);
  fall.name = 'waterfall';
  fall.renderOrder = 2;
  group.add(fall);

  // the little stream feeding the fall along the cliff top, drawn with a second surface material
  // (same shader, its own flow coordinate and no rock/fall foam)
  const topRows = [];
  {
    const x = F.x, z0 = F.z - 4.2, z1 = F.z - 0.05, n = 10;
    let flow = 0;
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      const z = z0 + (z1 - z0) * s;
      flow += (4.15 / n) / 0.9;
      topRows.push({ x, z, tx: 0, tz: 1, nx: -1, nz: 0, half: 0.52 + 0.42 * Math.sin(s * Math.PI * 0.85), depth: 0.72, s: s * 4.2, flow, speedFactor: 1.1 });
    }
  }
  const topGeo = buildSurfaceGeometry(topRows, 0.28, 5);
  // lift it onto the cliff top
  const tp = topGeo.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setY(i, F.top + 0.035);
  topGeo.computeBoundingSphere();
  const topMat = makeSurfaceMaterial(U, {
    rocks: [],
    fall: { x: F.x - 100, z: F.z - 100, r: 0.01 },
    flowRate: 1.55,
    seed: 2,
  });
  const topStream = new THREE.Mesh(topGeo, topMat);
  topStream.name = 'waterfallSource';
  topStream.renderOrder = 1;
  group.add(topStream);

  // the cleft and its rocks (one prop-art mesh, shadows on)
  const { geo: rockGeo } = buildRocks(colliders);
  const rockMat = createPropArtMaterial(U, { fadeNearPlayer: true, gain: 1.0, key: 0.62, edge: 1.0 });
  const rocks = new THREE.Mesh(rockGeo, rockMat);
  rocks.name = 'waterfallCleft';
  markCaster(rocks);
  group.add(rocks);

  // bank grid: 0 = inside water (no grass), smoothly back to 1 on the bank; height factor shortens
  // the grass right at the water's edge. Query is O(1) for the grass builder.
  const grid = buildBankGrid(rows);
  const grassFactor = (x, z) => {
    const g = grid;
    if (x < g.x0 || z < g.z0 || x > g.x1 || z > g.z1) return 1;
    const ix = Math.min(g.nx - 1, Math.max(0, Math.floor((x - g.x0) / g.cell)));
    const iz = Math.min(g.nz - 1, Math.max(0, Math.floor((z - g.z0) / g.cell)));
    return g.factor[iz * g.nx + ix];
  };
  const grassHeight = (x, z) => {
    const g = grid;
    if (x < g.x0 || z < g.z0 || x > g.x1 || z > g.z1) return 1;
    const ix = Math.min(g.nx - 1, Math.max(0, Math.floor((x - g.x0) / g.cell)));
    const iz = Math.min(g.nz - 1, Math.max(0, Math.floor((z - g.z0) / g.cell)));
    return g.height[iz * g.nx + ix];
  };

  const rng = mulberry32(0xa7ad4a);
  const leafRows = rows.filter((_, i) => i % 4 === 0 && i > 4 && i < rows.length - 8);
  // reused particle descriptors (no per-spawn object)
  const _mist = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 2.8, size: 1.4, sizeEnd: 2.2,
    glyph: "·.'~", color: [0.18, 0.27, 0.35], colorEnd: [0.08, 0.12, 0.16],
    alpha: 0.10, alphaEnd: 0, gravity: 0, drag: 0.35, rot: 0, spin: 0.15, flicker: 0.08,
  };
  const _drop = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0.6, size: 0.2, sizeEnd: 0.08,
    glyph: "°'*·", color: [0.46, 0.63, 0.78], colorEnd: [0.20, 0.30, 0.42],
    alpha: 0.92, alphaEnd: 0, gravity: -5.5, drag: 0.25, rot: 0, spin: 0, flicker: 0.12, stretch: 0.35,
  };
  const _leaf = {
    x: 0, y: 0.085, z: 0, vx: 0, vy: 0, vz: 0, life: 3.4, size: 0.2, sizeEnd: 0.15,
    glyph: ",'~·", color: [0.18, 0.25, 0.12], colorEnd: [0.10, 0.13, 0.075],
    alpha: 0.9, alphaEnd: 0, gravity: 0, drag: 0.04, rot: 0, spin: 0.9, flicker: 0,
  };

  const water = {
    group,
    rows,
    surface,
    fall,
    topStream,
    rocks,
    material: surfaceMat,
    fallMaterial: fallMat,
    rockMaterial: rockMat,
    grassFactor,
    grassHeight,
    quality: 1,
    light: {
      x: F.x, y: 2.4, z: F.z + 2.2,
      color: [0.36, 0.53, 0.72], intensity: 1.25, radius: 15.5, flicker: 0.08,
    },
    smokeAcc: 0,
    dropAcc: 0,
    leafAcc: 0,
    t: 0,
    /** signed distance from the water's edge (positive outside, negative inside), for tests/debug */
    shore(x, z) {
      let best = 1e9;
      for (const r of rows) {
        const dx = x - r.x, dz = z - r.z;
        const lateral = Math.abs(dx * r.nx + dz * r.nz);
        const along = Math.abs(dx * r.tx + dz * r.tz);
        const d = Math.max(lateral - r.half, along - 0.26);
        if (d < best) best = d;
      }
      return best;
    },
    setQuality(k) {
      const q = Math.max(0.3, Math.min(1, Number.isFinite(k) ? k : 1));
      water.quality = q;
    },
    update(dt, game) {
      if (!Number.isFinite(dt) || dt <= 0 || dt > 0.5) dt = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0));
      if (dt <= 0) return;
      water.t += dt;
      const fxA = game?.fx?.alpha;
      const fxB = game?.fx?.add;
      if (!fxA && !fxB) return;
      const q = 0.45 + 0.55 * water.quality;
      const F = WATER_LAYOUT.fall;
      const baseZ = F.z + 0.35;

      // fine cool mist drifting out of the pool at the foot of the fall
      if (fxA) {
        water.smokeAcc += dt * 3.6 * q;
        while (water.smokeAcc >= 1) {
          water.smokeAcc -= 1;
          const m = _mist;
          m.x = F.x + (rng() - 0.5) * (F.width * 1.05);
          m.y = 0.35 + rng() * 1.05;
          m.z = baseZ + rng() * 1.2;
          m.vx = (rng() - 0.5) * 0.35 + 0.04;
          m.vy = 0.22 + rng() * 0.34;
          m.vz = 0.16 + rng() * 0.3;
          m.life = 2.0 + rng() * 2.2;
          m.size = 0.9 + rng() * 0.7;
          m.sizeEnd = 2.1 + rng() * 0.9;
          m.alpha = 0.055 + rng() * 0.055;
          m.rot = rng() * 0.8;
          fxA.spawn(m);
        }
      }
      // bright spray droplets kicked up where the fall meets the pool
      if (fxB) {
        water.dropAcc += dt * 5.5 * q;
        while (water.dropAcc >= 1) {
          water.dropAcc -= 1;
          const d = _drop;
          d.x = F.x + (rng() - 0.5) * (F.width * 0.95);
          d.y = 0.16 + rng() * 0.55;
          d.z = baseZ + rng() * 0.45;
          d.vx = (rng() - 0.5) * 1.6;
          d.vy = 1.15 + rng() * 1.5;
          d.vz = 0.25 + rng() * 1.05;
          d.life = 0.42 + rng() * 0.4;
          d.size = 0.13 + rng() * 0.1;
          d.sizeEnd = 0.05;
          d.alpha = 0.62 + rng() * 0.28;
          d.rot = rng() * 0.5;
          fxB.spawn(d);
        }
      }
      // a few leaves carried down the river, only when the player is not too far from the water
      if (fxA && leafRows.length) {
        water.leafAcc += dt * 0.55 * q;
        while (water.leafAcc >= 1) {
          water.leafAcc -= 1;
          const r = leafRows[Math.floor(rng() * leafRows.length)];
          const lat = (rng() - 0.5) * r.half * 1.3;
          const l = _leaf;
          l.x = r.x + r.nx * lat;
          l.y = 0.075 + rng() * 0.02;
          l.z = r.z + r.nz * lat;
          const sp = 0.62 + rng() * 0.5;
          l.vx = r.tx * sp;
          l.vz = r.tz * sp;
          l.life = 2.6 + rng() * 1.6;
          l.size = 0.16 + rng() * 0.07;
          l.sizeEnd = 0.12;
          l.rot = rng() * TAU;
          l.spin = (rng() - 0.5) * 1.6;
          fxA.spawn(l);
        }
      }
    },
  };

  return water;
}

// 0 inside the water, rising smoothly to 1 about 1.5 m outside the bank; height factor dips to
// ~0.55 just outside the bank so the grass frames the river instead of swallowing it.
function buildBankGrid(rows, cell = 0.5, margin = 2.4, bank = 0.55) {
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const r of rows) {
    minX = Math.min(minX, r.x - r.half); maxX = Math.max(maxX, r.x + r.half);
    minZ = Math.min(minZ, r.z - r.half); maxZ = Math.max(maxZ, r.z + r.half);
  }
  const x0 = minX - margin, x1 = maxX + margin, z0 = minZ - margin, z1 = maxZ + margin;
  const nx = Math.max(1, Math.ceil((x1 - x0) / cell));
  const nz = Math.max(1, Math.ceil((z1 - z0) / cell));
  const factor = new Float32Array(nx * nz).fill(1);
  const height = new Float32Array(nx * nz).fill(1);
  for (let iz = 0; iz < nz; iz++) {
    const z = z0 + (iz + 0.5) * cell;
    for (let ix = 0; ix < nx; ix++) {
      const x = x0 + (ix + 0.5) * cell;
      // signed distance to the nearest river edge (rows are 0.5 m apart)
      let signed = 1e9;
      for (const r of rows) {
        const dx = x - r.x, dz = z - r.z;
        const lateral = Math.abs(dx * r.nx + dz * r.nz);
        const along = Math.abs(dx * r.tx + dz * r.tz);
        const d = Math.max(lateral - r.half, along - 0.26);
        if (d < signed) signed = d;
      }
      const idx = iz * nx + ix;
      if (signed <= 0) {
        factor[idx] = 0;
        height[idx] = 0.5;
      } else {
        factor[idx] = smooth01(signed / 1.35);
        height[idx] = 0.58 + 0.42 * smooth01(signed / 1.7);
      }
    }
  }
  return { x0, z0, x1, z1, nx, nz, cell, factor, height };
}
