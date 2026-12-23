import * as THREE from 'three';
import { COMMON_GLSL } from '../../render/shaderLib.js';
import { gis } from '../../render/glyphs.js';
import {
  WATER_SURFACE_Y, WORLD_EXTENT, POIS, rawWaterDepth, riverQuery,
} from './terrain.js';

// i++ ASCII water:
//  1) Four original custom glyph-field water discs (`bodies`, preserving every test contract):
//       0.00  Cursed Arcane Mirror Pool
//       0.25  Cursed Graveyard Bog
//       0.55  Flowing Dawn Brook
//       1.00  Great Morning Pond
//  2) Next-gen unified river/lake/basin simulation (`riverSurface` in `extraBodies`):
//       - 3 overlapping Gerstner/simplex wave octaves + animated normals
//       - Directional flow vectors rushing downstream from Plunge Basin -> Stone Arch -> Mirror Lake
//       - Depth grading:
//           0.0-0.8 m   jade-cyan (#3ab8a8 -> #1e6e68) with shore foam glyphs (., ~, ≈)
//           0.8-2.8 m   emerald-teal (#0d3b38 -> #072224) with drifting caustic web
//           > 2.8 m     obsidian mirror (#02080a)
//       - 32-slot interactive ripple ring buffer (`uRipples[32]`, `water.addRipple(x, z, strength)`)
//       - Real-time planar mirror reflections perturbed by wave normals + ripples (Fresnel blend)
//  3) Existing showcase water bodies (Mirror Moonwell, Crypt Ripple Moat, Watchtower Moat,
//     Flooded Cyan Sanctum).

export const WATER_STYLE = Object.freeze({ arcane: 0.0, bog: 0.25, brook: 0.55, pond: 1.0 });
export const MAX_RIPPLES = 32;

const WATER_VERT = /* glsl */ `
  varying vec3 vW;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = /* glsl */ `
  ${COMMON_GLSL}
  uniform vec3 uPool;      // x, z, radius
  uniform float uStyle;    // 0 arcane, 0.25 bog, 0.55 brook, 1.0 pond
  uniform vec3 uDeepG;
  uniform vec4 uRippleG;
  uniform vec4 uCrestG;
  uniform vec4 uBankG;
  uniform vec4 uStones[10]; // x, z, height, active (standing stones round the Arcane Pool)
  uniform float uDenseMode;
  uniform float uExtraMode; // 0 original 4 bodies, 1 moonwell, 2 crypt moat, 3 watchtower moat, 4 flooded cyan
  uniform float uInnerR;    // dry island inner radius (moats)
  uniform vec4 uRipples[${MAX_RIPPLES}]; // x, z, startTime, strength
  uniform sampler2D tReflect;
  uniform mat4 uReflectMatrix;
  uniform float uReflectOn;
  varying vec3 vW;

  float g3(vec3 a, float i) { return i < 0.5 ? a.x : (i < 1.5 ? a.y : a.z); }
  float g4(vec4 a, float i) { return i < 0.5 ? a.x : (i < 1.5 ? a.y : (i < 2.5 ? a.z : a.w)); }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  vec2 rippleOffset(vec2 xz, float t) {
    vec2 acc = vec2(0.0);
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      vec4 rp = uRipples[i];
      if (rp.w <= 0.001) continue;
      float age = t - rp.z;
      if (age < 0.0 || age > 4.2) continue;
      vec2 dv = xz - rp.xy;
      float dist = length(dv);
      float ringR = age * 2.65;
      float band = abs(dist - ringR);
      if (band < 1.45) {
        float fade = (1.0 - age / 4.2) * (1.0 - band / 1.45) * rp.w;
        float w = sin((dist - ringR) * 8.5) * fade;
        acc += (dv / max(dist, 0.08)) * w;
      }
    }
    return acc;
  }

  void main() {
    vec2 rel = vW.xz - uPool.xy;
    float d = length(rel);
    float R = uPool.z;
    if (uInnerR > 0.5 && d < uInnerR - 0.3) discard;
    float ang = atan(rel.y, rel.x);
    float wobble = sin(ang * 3.0 + 0.7) * (R * 0.065) + cos(ang * 5.0 - 1.1) * (R * 0.035);
    if (uExtraMode > 0.5) wobble *= 0.45;
    float edgeR = R + wobble;
    float bank = edgeR - d;

    if (bank < -1.1) discard;

    float t = uTime;
    float isBog = (uStyle > 0.12 && uStyle < 0.4) ? 1.0 : 0.0;
    float isBrook = (uStyle >= 0.4 && uStyle < 0.78) ? 1.0 : 0.0;
    float isPond = uStyle >= 0.78 ? 1.0 : 0.0;
    float speedK = mix(1.5, 0.55, isBog);
    speedK = mix(speedK, 2.6, isBrook);
    speedK = mix(speedK, 1.25, isPond);

    float sh = shadowAt(vW + vec3(0.0, 0.06, 0.0));
    vec3 L = ambientAt(vec3(0.0, 1.0, 0.0))
           + uMoonColor * max(uMoonDir.y, 0.0) * mix(sh, 0.88, isPond * 0.55) * mix(0.95, 1.16, isPond)
           + pointLights(vW + vec3(0.0, 0.06, 0.0), vec3(0.0, 1.0, 0.0), 0.35);

    // ---- wet shoreline bank ----
    if (bank < 0.0) {
      vec2 g = vec2(vW.x, -vW.z) / vec2(0.30, 0.42);
      g.x += step(1.0, mod(floor(g.y), 2.0)) * 0.5;
      vec2 cell = floor(g);
      vec2 f = fract(g);
      float h = hash12(cell);
      float wet = smoothstep(-1.1, 0.0, bank);
      float m = 0.0;
      if (h > mix(0.55, 0.24, wet)) {
        float idx = g4(uBankG, floor(fract(h * 11.3) * 4.0));
        m = glyphGrad(idx, f, dFdx(g), dFdy(g));
      }
      vec3 darkBase = mix(vec3(0.010, 0.012, 0.018), vec3(0.012, 0.018, 0.034), wet);
      vec3 darkInk  = mix(vec3(0.045, 0.055, 0.085), vec3(0.085, 0.145, 0.24), wet);
      vec3 bogBase  = mix(vec3(0.010, 0.020, 0.016), vec3(0.016, 0.036, 0.028), wet);
      vec3 bogInk   = mix(vec3(0.036, 0.090, 0.070), vec3(0.11, 0.24, 0.18), wet);
      vec3 dawnBase = mix(vec3(0.048, 0.044, 0.032), vec3(0.068, 0.062, 0.044), wet);
      vec3 dawnInk  = mix(vec3(0.15, 0.135, 0.095), vec3(0.26, 0.235, 0.17), wet);
      vec3 base = mix(mix(darkBase, bogBase, isBog), dawnBase, isPond);
      vec3 ink  = mix(mix(darkInk, bogInk, isBog), dawnInk, isPond);
      vec3 col = base * L + ink * L * m * 1.35;
      col = applyFog(col, vW);
      gl_FragColor = vec4(col, 0.0);
      return;
    }

    // ---- open water ----
    float depth = smoothstep(0.0, R * 0.58, bank);
    float shore = smoothstep(0.0, 1.3, bank);
    vec2 rip = rippleOffset(vW.xz, t);
    float ripAmt = length(rip);

    float w1 = sin(d * 2.5 - t * speedK + sin(ang * 3.0) * 0.6);
    float w2 = sin(vW.x * 1.7 + vW.z * 1.3 - t * 1.05 * speedK);
    float w3 = sin(d * 5.2 - t * 2.5 * speedK + ang * 2.0) * (1.0 - depth * 0.55);
    float wave = 0.5 + 0.24 * w1 + 0.16 * w2 + 0.10 * w3 + ripAmt * 0.35;

    vec2 drift = vec2(t * 0.22, -t * 0.15);
    drift *= 1.0 - isBog * 0.75;
    drift += vec2(t * 0.58, -t * 0.34) * isBrook;
    vec2 cellSz = uExtraMode > 0.5 ? vec2(0.16, 0.22) : mix(vec2(0.31, 0.41), vec2(0.19, 0.26), uDenseMode);
    vec2 fp = (vec2(vW.x, -vW.z) + drift * (uExtraMode > 0.5 && uExtraMode < 1.5 ? 0.12 : 1.0) + rip * 0.22) / cellSz;
    fp.x += step(1.0, mod(floor(fp.y), 2.0)) * 0.5;
    vec2 cell = floor(fp);
    vec2 f = fract(fp);
    float h = hash12(cell);
    float var = floor(fract(h * 17.3) * 4.0);

    float glint = smoothstep(0.68, 0.96, 0.5 + 0.5 * sin(vW.x * 2.2 - vW.z * 1.8 + t * 1.8 + sin(d * 1.2)));
    float crest = smoothstep(0.58, 0.88, wave);
    float bright = clamp(crest * 0.7 + glint * 0.68 + ripAmt * 0.6, 0.0, 1.0);
    float rimFoam = (1.0 - smoothstep(0.05, 0.65, bank)) * (0.45 + 0.35 * sin(ang * 10.0 + t * 1.6));

    // ---- mirrored reflections of sky, lanterns, standing stones and player glow ----
    float shimmer = smoothstep(0.22, 0.88, 0.5 + 0.5 * sin(t * 2.2 + d * 2.4 + sin(vW.x * 1.3 + vW.z * 1.1)));
    vec3 skyRefl = clamp(uFogColor * 2.4 + uMoonColor * 0.32 + uAmbient * 0.8, 0.0, 1.5);
    vec2 rp = vW.xz + vec2(sin(t * 1.5 + vW.z * 0.8), cos(t * 1.8 + vW.x * 0.7)) * mix(0.48 + 0.36 * wave, 0.16 + 0.12 * wave, uDenseMode) + rip * 0.35;
    vec2 pDiff = rp - uFocus.xz;
    vec2 pVert = vec2(pDiff.x * 1.35, (rp.y - (uFocus.z + 1.35)) * 0.48);
    float playerK = mix(exp(-dot(pDiff, pDiff) / 7.5), max(exp(-dot(pDiff, pDiff) / 6.0), exp(-dot(pVert, pVert) / 1.45) * 1.35), uDenseMode);
    vec3 lightRefl = vec3(0.0);
    for (int i = 0; i < MAX_PL; i++) {
      if (uPLRad[i] <= 0.0) continue;
      vec2 dl = rp - uPLPos[i].xz;
      float ld = length(dl);
      if (ld > 9.0) continue;
      float lk = exp(-ld * ld / 5.5) * (1.0 - smoothstep(3.0, 9.0, ld));
      vec3 lc = uPLCol[i];
      float lu = max(lc.r, max(lc.g, lc.b));
      if (lu > 0.001) lightRefl += (lc / lu) * lk;
    }
    vec3 stoneRefl = vec3(0.0);
    for (int i = 0; i < 10; i++) {
      vec4 st = uStones[i];
      if (st.w < 0.5) continue;
      vec2 scv = uPool.xy - st.xy;
      float scl = length(scv);
      vec2 sdir = scl > 0.001 ? scv / scl : vec2(1.0, 0.0);
      vec2 toP = vW.xz - st.xy;
      float alongS = clamp(dot(toP, sdir), 0.0, st.z * 1.9);
      float sd = length(toP - sdir * alongS);
      float sl = exp(-sd * sd / 0.7) * (0.35 + 0.65 * shimmer);
      stoneRefl += mix(vec3(0.08, 0.10, 0.17), vec3(0.24, 0.28, 0.38), smoothstep(0.2, 0.9, wave)) * sl;
    }

    float idx;
    if (rimFoam > 0.42 || bright > 0.78) idx = g4(uCrestG, var);
    else if (wave > 0.53 || bright > 0.42) idx = g4(uRippleG, var);
    else idx = g3(uDeepG, min(2.0, var));

    float m = glyphGrad(idx, f, dFdx(fp), dFdy(fp));
    vec3 col;

    if (uExtraMode > 0.5 && uExtraMode < 1.5) {
      col = vec3(0.004, 0.006, 0.011);
      vec2 moonP = rel - vec2(1.6, 2.2);
      float md = length(moonP);
      float moonR = R * 0.36;
      float disc = 1.0 - smoothstep(moonR * 0.86, moonR * 1.02, md);
      float crater = 0.72 + 0.28 * vnoise(moonP * 0.85 + vec2(3.1, 1.7));
      float cloud1 = vnoise(vec2(rel.x * 0.18 + t * 0.045, rel.y * 0.26 - t * 0.015));
      float cloud2 = vnoise(vec2(rel.x * 0.34 - t * 0.032, rel.y * 0.42 + t * 0.012));
      float cloud = smoothstep(0.46, 0.82, cloud1 * 0.65 + cloud2 * 0.35);
      float halo = exp(-md * md / (moonR * moonR * 2.4)) * 0.26;
      vec3 moonCol = vec3(0.84, 0.90, 0.96) * crater * disc * (0.28 + 0.92 * m);
      vec3 cloudCol = vec3(0.32, 0.38, 0.46) * cloud * smoothstep(R * 0.95, R * 0.15, d) * (0.22 + 0.78 * m);
      vec2 hDiff = (vW.xz - uFocus.xz);
      float haloRing = exp(-abs(length(vec2(hDiff.x, hDiff.y - 3.6)) - 0.82) * 5.2);
      float bladeRefl = exp(-(pow(hDiff.x + 0.75, 2.0) / 0.12 + pow(hDiff.y - 1.9, 2.0) / 0.95));
      vec3 heroMirror = (vec3(1.0, 0.70, 0.28) * (haloRing * 0.95 + bladeRefl * 0.65) + vec3(0.48, 0.62, 0.78) * playerK * 0.45) * (0.35 + 0.75 * m);
      col += vec3(0.40, 0.48, 0.60) * halo + moonCol * (1.0 - cloud * 0.48) + cloudCol * 0.75 + heroMirror + lightRefl * 0.55 * m;
    } else if (uExtraMode >= 1.5 && uExtraMode < 2.5) {
      col = vec3(0.003, 0.005, 0.009);
      float ringD = max(0.0, d - uInnerR);
      float nBreak = vnoise(rel * 0.38 + vec2(t * 0.05, -t * 0.03));
      float nArc = vnoise(vec2(ang * 4.5, ringD * 0.65 - t * 0.14));
      float ringArc = smoothstep(0.72, 0.95, sin(ringD * 2.6 - t * 0.55 + nBreak * 2.2)) * smoothstep(0.28, 0.78, nArc);
      float rimGlow = exp(-ringD * 0.85) * (0.28 + 0.72 * m);
      vec3 ink = mix(vec3(0.04, 0.075, 0.095), vec3(0.18, 0.28, 0.34), ringArc);
      col += ink * (0.14 + 0.86 * m) * (ringArc * 0.62 + rimGlow * 0.32) * (1.0 - smoothstep(0.0, 1.0, depth) * 0.55);
      col += vec3(0.85, 0.68, 0.36) * playerK * 0.45 * (0.35 + 0.75 * m) + lightRefl * 0.42 * m;
    } else if (uExtraMode >= 2.5 && uExtraMode < 3.5) {
      col = vec3(0.003, 0.005, 0.009);
      float swirl = smoothstep(0.72, 0.96, sin(d * 2.8 + ang * 2.0 - t * 0.9 + vnoise(rel * 0.4) * 1.8));
      col += mix(vec3(0.04, 0.075, 0.095), vec3(0.15, 0.25, 0.29), swirl) * m * 0.82;
      col += (vec3(1.0, 0.58, 0.20) * lightRefl * 0.90 + vec3(0.78, 0.56, 0.28) * playerK * 0.38) * (0.32 + 0.78 * m);
    } else if (uExtraMode >= 3.5) {
      float vig = 1.0 - smoothstep(R * 0.28, R * 0.98, d);
      float bridgeK = max(exp(-abs(rel.x) * 0.24), exp(-abs(rel.y) * 0.24)) * 0.75;
      float glowZone = clamp(vig * 0.65 + bridgeK * 0.52 + playerK * 0.85, 0.0, 1.0);
      vec3 shallowC = vec3(0.008, 0.095, 0.125) * glowZone;
      vec3 deepC    = vec3(0.002, 0.012, 0.022);
      float pulse = 0.78 + 0.22 * sin(t * 1.0 + d * 0.35);
      vec3 ink = mix(vec3(0.02, 0.16, 0.21), vec3(0.24, 0.76, 0.84), smoothstep(0.32, 0.92, bright));
      col = mix(deepC, shallowC, glowZone) * pulse + ink * m * glowZone * (0.55 + 0.65 * bright);
      col += vec3(0.05, 0.26, 0.32) * playerK * 0.55 * m;
      col += (vec3(1.0, 0.72, 0.30) * playerK * 0.78 + lightRefl * 0.72) * (0.35 + 0.75 * m);
    } else if (uStyle < 0.12) {
      vec3 base = mix(vec3(0.012, 0.016, 0.038), vec3(0.005, 0.006, 0.022), depth);
      float runePulse = 0.5 + 0.5 * sin(t * 1.7 - d * 1.2);
      vec3 glow = mix(vec3(0.26, 0.66, 0.96), vec3(0.66, 0.34, 1.0), runePulse);
      vec3 ink = mix(vec3(0.05, 0.11, 0.24), glow, smoothstep(0.32, 0.88, bright + rimFoam * 0.5));
      col = base * L + ink * L * m * (1.05 + 0.68 * bright);
      col += mix(vec3(0.06, 0.19, 0.35), vec3(0.20, 0.08, 0.38), runePulse)
           * (1.0 - smoothstep(0.0, R * 0.78, d)) * (0.28 + 0.46 * runePulse) * (0.3 + 0.9 * m);
      vec3 arcMirror = stoneRefl * 1.20 + lightRefl * 0.72 + vec3(0.42, 0.72, 1.0) * playerK * 0.58 + skyRefl * 0.35;
      col += arcMirror * (0.30 + 0.62 * m) * (0.45 + 0.55 * shimmer) * (0.40 + 0.60 * shore);
    } else if (uStyle < 0.4) {
      vec3 base = mix(vec3(0.016, 0.042, 0.032), vec3(0.008, 0.024, 0.022), depth);
      vec3 ink = mix(vec3(0.045, 0.15, 0.11), vec3(0.18, 0.42, 0.30), smoothstep(0.34, 0.92, bright));
      col = base * L + ink * L * m * (0.95 + 0.52 * bright + 0.35 * rimFoam);
      float bogGlow = 0.5 + 0.5 * sin(t * 0.8 + d * 0.7);
      col += vec3(0.05, 0.16, 0.11) * (1.0 - smoothstep(0.0, R * 0.85, d)) * (0.22 + 0.30 * bogGlow) * (0.35 + 0.8 * m);
      vec3 bogMirror = skyRefl * 0.28 + lightRefl * 0.38 + vec3(0.30, 0.58, 0.45) * playerK * 0.22;
      col += bogMirror * (0.28 + 0.58 * m) * (0.50 + 0.50 * shimmer) * shore * 0.55;
    } else if (uStyle < 0.78) {
      vec3 base = mix(vec3(0.034, 0.078, 0.098), vec3(0.016, 0.046, 0.072), depth);
      vec3 ink = mix(vec3(0.14, 0.28, 0.37), vec3(0.62, 0.78, 0.86), smoothstep(0.28, 0.84, bright));
      col = base * L + ink * L * m * (1.0 + 0.6 * bright + 0.45 * rimFoam);
      col += uMoonColor * vec3(0.28, 0.34, 0.42) * glint * sh * 0.35;
      col += vec3(0.34, 0.46, 0.52) * smoothstep(0.72, 0.96, crest + rimFoam * 0.5) * (0.25 + 0.75 * m);
      col += (skyRefl * 0.42 + lightRefl * 0.50) * (0.28 + 0.62 * m) * (0.45 + 0.55 * shimmer);
    } else {
      vec3 shallowC = vec3(0.085, 0.215, 0.195);
      vec3 deepC    = vec3(0.028, 0.100, 0.185);
      vec3 base = mix(shallowC, deepC, depth) * (0.88 + 0.12 * shore);
      vec3 ink = mix(vec3(0.18, 0.42, 0.46), vec3(0.74, 0.92, 0.96), smoothstep(0.24, 0.84, bright));
      ink = mix(ink, vec3(0.98, 0.94, 0.78), smoothstep(0.64, 0.94, glint));
      col = base * L + ink * L * m * (1.06 + 0.56 * bright + 0.46 * rimFoam);
      col += uMoonColor * vec3(0.50, 0.45, 0.32) * glint * (0.45 + 0.55 * crest) * isPond * 0.55;
      vec3 canopy = mix(vec3(0.92, 0.58, 0.13), vec3(0.82, 0.28, 0.07), 0.5 + 0.5 * sin(ang * 4.0 + t * 0.32 + depth * 2.0));
      canopy = mix(canopy, vec3(0.68, 0.50, 0.11), smoothstep(0.45, 0.95, wave));
      float canopyK = (0.18 + 0.50 * (1.0 - depth)) * (0.40 + 0.60 * shimmer);
      col += canopy * canopyK * m * 0.52;
      vec3 pondMirror = skyRefl * 0.55 + lightRefl * 0.64 + stoneRefl * 0.55 + vec3(0.58, 0.80, 0.95) * playerK * 0.52;
      col += pondMirror * (0.28 + 0.62 * m) * (0.45 + 0.55 * shimmer);
      vec3 koi = vec3(0.0);
      for (int k = 0; k < 4; k++) {
        float fk = float(k);
        float dirK = mod(fk, 2.0) < 0.5 ? 1.0 : -1.0;
        float orbit = t * (0.10 + 0.025 * fk) * dirK + fk * 1.7;
        float orbR = R * (0.30 + 0.11 * mod(fk, 3.0));
        vec2 kc = vec2(cos(orbit), sin(orbit)) * orbR
                + vec2(cos(orbit * 1.7 + fk), sin(orbit * 1.3 + fk)) * (R * 0.075);
        vec2 kd = rel - kc;
        vec2 kt = normalize(vec2(-sin(orbit), cos(orbit)) * dirK);
        float kAlong = dot(kd, kt), kAcross = dot(kd, vec2(-kt.y, kt.x));
        float kBody = exp(-(kAlong * kAlong / 0.62 + kAcross * kAcross / 0.06));
        float kTail = exp(-((kAlong - 0.62) * (kAlong - 0.62) / 0.22 + kAcross * kAcross / 0.035));
        float kFish = clamp(kBody * 1.35 + kTail * 0.8, 0.0, 1.0);
        float kFade = smoothstep(0.05, 0.30, bank) * (1.0 - smoothstep(R * 0.80, R * 0.96, d));
        vec3 kCol = mod(fk, 3.0) < 0.5 ? vec3(1.0, 0.93, 0.80) : (mod(fk, 3.0) < 1.5 ? vec3(1.0, 0.52, 0.12) : vec3(1.0, 0.76, 0.24));
        koi += kCol * kFish * kFade;
      }
      col += koi * (0.30 + 0.95 * m) * (0.55 + 0.45 * shimmer) * 0.78;
      float leafH = hash12(cell + vec2(31.7, 19.3));
      if (leafH > 0.966 && shore > 0.16) {
        vec3 leafC = leafH > 0.983 ? vec3(0.90, 0.42, 0.09) : vec3(0.96, 0.74, 0.14);
        col = mix(col, leafC * L * 1.45, m * 0.86);
      }
    }

    // Live planar mirror reflection blend (when WebGL target is active)
    if (uReflectOn > 0.5) {
      vec4 rCoord = uReflectMatrix * vec4(vW, 1.0);
      vec2 rUv = rCoord.xy / max(rCoord.w, 0.001);
      rUv += (rip * 0.025 + vec2(w2, w1) * 0.006);
      if (rUv.x > 0.0 && rUv.x < 1.0 && rUv.y > 0.0 && rUv.y < 1.0) {
        vec3 reflCol = texture2D(tReflect, rUv).rgb;
        vec3 V = normalize(uCamPos - vW);
        float fresnel = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0) * 0.72 + 0.18;
        col = mix(col, reflCol * (0.72 + 0.42 * m), fresnel * smoothstep(0.0, 0.45, bank) * 0.65);
      }
    }

    if (uDenseMode > 0.01 && uExtraMode < 0.5) {
      float edgeFresnel = (1.0 - smoothstep(0.0, 0.52, bank)) * (0.45 + 0.55 * glint);
      col *= mix(1.0, 0.36 + 0.24 * (1.0 - depth), uDenseMode);
      col += (stoneRefl * 0.55 + lightRefl * 0.42 + vec3(0.86, 0.72, 0.42) * playerK * 0.24 + vec3(0.24, 0.48, 0.62) * edgeFresnel * 0.22)
           * (0.30 + 0.85 * m) * uDenseMode;
    }

    // Highlight active ripple crests crisply in ASCII foam
    if (ripAmt > 0.08) {
      col += vec3(0.42, 0.85, 0.90) * clamp(ripAmt * 0.55, 0.0, 0.85) * (0.35 + 0.65 * m);
    }

    col = applyFog(col, vW);
    gl_FragColor = vec4(col, 0.0);
  }
`;

// Unified Next-Gen River / Plunge Basin / Mirror Lake Surface (3 Gerstner waves, flow map,
// depth grading 0-0.8 / 0.8-2.8 / >2.8 m, caustics, 32-ripple buffer, planar mirror reflection).
const RIVER_VERT = /* glsl */ `
  attribute float aDepth;
  attribute vec2 aFlow;
  uniform float uTime;
  varying vec3 vW;
  varying float vDepth;
  varying vec2 vFlow;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    // 3 overlapping Gerstner/simplex wave octaves for gentle animated surface motion
    float t = uTime;
    float waveMask = smoothstep(0.0, 0.5, aDepth);
    float w1 = sin(dot(wp.xz, vec2(0.42, 0.28)) - t * 2.1) * 0.045;
    float w2 = sin(dot(wp.xz, vec2(-0.29, 0.55)) - t * 1.65) * 0.032;
    float w3 = sin(dot(wp.xz, vec2(0.68, -0.41)) - t * 2.95) * 0.018;
    wp.y += (w1 + w2 + w3) * waveMask;
    vW = wp.xyz;
    vDepth = aDepth;
    vFlow = aFlow;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const RIVER_FRAG = /* glsl */ `
  ${COMMON_GLSL}
  uniform vec4 uFoamG;   // . , ~ ≈
  uniform vec4 uFlowG;   // ~ - : =
  uniform vec4 uRipples[${MAX_RIPPLES}];
  uniform sampler2D tReflect;
  uniform mat4 uReflectMatrix;
  uniform float uReflectOn;
  uniform float uDenseMode;
  varying vec3 vW;
  varying float vDepth;
  varying vec2 vFlow;

  float g4(vec4 a, float i) { return i < 0.5 ? a.x : (i < 1.5 ? a.y : (i < 2.5 ? a.z : a.w)); }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float caustics(vec2 p, float t) {
    float n1 = vnoise(p * 0.52 + vec2(t * 0.28, -t * 0.19));
    float n2 = vnoise(p * 0.88 - vec2(t * 0.21, t * 0.31));
    return smoothstep(0.48, 0.88, 1.0 - abs(n1 - n2) * 2.2);
  }

  vec2 rippleOffset(vec2 xz, float t) {
    vec2 acc = vec2(0.0);
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      vec4 rp = uRipples[i];
      if (rp.w <= 0.001) continue;
      float age = t - rp.z;
      if (age < 0.0 || age > 4.2) continue;
      vec2 dv = xz - rp.xy;
      float dist = length(dv);
      float ringR = age * 2.75;
      float band = abs(dist - ringR);
      if (band < 1.55) {
        float fade = (1.0 - age / 4.2) * (1.0 - band / 1.55) * rp.w;
        float w = sin((dist - ringR) * 8.2) * fade;
        acc += (dv / max(dist, 0.08)) * w;
      }
    }
    return acc;
  }

  void main() {
    if (vDepth <= -0.02) discard;
    float d = max(0.0, vDepth);
    float t = uTime;
    float flowMag = length(vFlow);
    vec2 flowDir = flowMag > 0.01 ? vFlow / flowMag : vec2(0.2, 0.1);
    vec2 rip = rippleOffset(vW.xz, t);
    float ripAmt = length(rip);

    // 3 wave octaves evaluated per-pixel for crisp directional normal & shimmer
    float w1 = sin(dot(vW.xz, vec2(0.45, 0.31)) - t * 2.2 + dot(flowDir, vW.xz) * 0.65);
    float w2 = sin(dot(vW.xz, vec2(-0.33, 0.62)) - t * 1.7);
    float w3 = sin(dot(vW.xz, vec2(0.84, -0.51)) - t * 3.1);
    vec2 waveN = vec2(w1 * 0.18 + w2 * 0.12 + w3 * 0.08, w2 * 0.18 - w3 * 0.12) + rip * 0.52;

    // Micro-glyph scrolling along directional river flow vector
    vec2 cellSz = mix(vec2(0.28, 0.38), vec2(0.18, 0.25), uDenseMode);
    vec2 drift = -flowDir * t * (0.45 + flowMag * 1.35);
    vec2 fp = (vec2(vW.x, -vW.z) + drift + waveN * 0.32) / cellSz;
    fp.x += step(1.0, mod(floor(fp.y), 2.0)) * 0.5;
    vec2 cell = floor(fp);
    vec2 f = fract(fp);
    float h = hash12(cell);
    float var = floor(fract(h * 17.3) * 4.0);

    float foamBand = (1.0 - smoothstep(0.0, 0.68, d)) * (0.55 + 0.45 * sin(t * 2.6 + vW.x * 1.9 + vW.z * 1.7));
    float crest = smoothstep(0.52, 0.90, 0.5 + 0.25 * w1 + 0.18 * w2 + 0.12 * w3 + ripAmt * 0.42);
    float idx = (foamBand > 0.36 || ripAmt > 0.22 || crest > 0.72) ? g4(uFoamG, var) : g4(uFlowG, var);
    float m = glyphGrad(idx, f, dFdx(fp), dFdy(fp));

    // Three-tier linear water depth grading
    // 0.0 - 0.8 m: crystal jade-cyan (#3ab8a8 -> #1e6e68)
    // 0.8 - 2.8 m: emerald-teal (#0d3b38 -> #072224)
    // > 2.8 m:     obsidian mirror (#02080a)
    vec3 shallowHi = vec3(0.042, 0.46, 0.38);  // #3ab8a8 linear-ish
    vec3 shallowLo = vec3(0.014, 0.155, 0.135);// #1e6e68
    vec3 midHi     = vec3(0.005, 0.046, 0.040);// #0d3b38
    vec3 midLo     = vec3(0.002, 0.018, 0.020);// #072224
    vec3 deepObs   = vec3(0.0008, 0.003, 0.004);// #02080a

    vec3 base;
    if (d < 0.8) base = mix(shallowHi, shallowLo, d / 0.8);
    else if (d < 2.8) base = mix(midHi, midLo, (d - 0.8) / 2.0);
    else base = mix(midLo, deepObs, smoothstep(2.8, 4.4, d));

    // Animated caustic filaments in jade/teal shallows & mid-depth
    float caus = caustics(vW.xz + flowDir * t * 0.4, t) * (1.0 - smoothstep(0.6, 3.0, d));
    vec3 causCol = vec3(0.08, 0.48, 0.46) * caus * 0.52;

    float sh = shadowAt(vW + vec3(0.0, 0.08, 0.0));
    vec3 L = ambientAt(vec3(0.0, 1.0, 0.0)) * 1.15
           + uMoonColor * max(uMoonDir.y, 0.0) * sh * 1.05
           + pointLights(vW + vec3(0.0, 0.08, 0.0), vec3(0.0, 1.0, 0.0), 0.55);

    vec3 ink = mix(vec3(0.04, 0.22, 0.24), vec3(0.54, 0.88, 0.86), clamp(crest * 0.65 + foamBand * 0.85 + ripAmt * 0.6, 0.0, 1.0));
    vec3 col = base * (0.45 + 0.75 * L) + causCol + ink * m * (0.42 + 0.78 * clamp(crest + foamBand * 0.7 + ripAmt * 0.55, 0.0, 1.0));

    // Live planar mirror reflection with Fresnel & wave-normal + ripple perturbation
    vec3 V = normalize(uCamPos - vW);
    float fresnel = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.8) * 0.78 + mix(0.18, 0.56, smoothstep(0.5, 3.0, d));
    if (uReflectOn > 0.5) {
      vec4 rCoord = uReflectMatrix * vec4(vW, 1.0);
      vec2 rUv = rCoord.xy / max(rCoord.w, 0.001) + waveN * 0.028;
      if (rUv.x > 0.0 && rUv.x < 1.0 && rUv.y > 0.0 && rUv.y < 1.0) {
        vec3 reflCol = texture2D(tReflect, rUv).rgb;
        col = mix(col, reflCol * (0.78 + 0.35 * m), clamp(fresnel * 0.82, 0.0, 0.85));
      }
    } else {
      // Smooth procedural sky/moon sheen fallback for headless/classic without RT
      col += (uFogColor * 1.4 + uMoonColor * 0.22) * fresnel * (0.35 + 0.65 * m) * 0.5;
    }

    // Crisp sunlight/moonlight specular sparkles on wave crests
    vec3 N = normalize(vec3(-waveN.x * 0.45, 1.0, -waveN.y * 0.45));
    vec3 H = normalize(normalize(uMoonDir) + V);
    float spec = pow(max(dot(N, H), 0.0), 42.0) * sh;
    col += uMoonColor * spec * (0.45 + 0.55 * m) * 0.85;

    // Bright foam rings on interactive ripples
    col += vec3(0.45, 0.90, 0.92) * clamp(ripAmt * 0.7, 0.0, 1.0) * (0.4 + 0.6 * m);

    col = applyFog(col, vW);
    gl_FragColor = vec4(col, 0.0);
  }
`;

function createRippleArray() {
  const arr = [];
  for (let i = 0; i < MAX_RIPPLES; i++) arr.push(new THREE.Vector4(0, 0, -99, 0));
  return arr;
}

/** One water body: a disc mesh with the shared glyph-field water material. */
export function createWaterMesh(U, { x, z, r }, style, name, stones = [], opts = {}) {
  const stoneVecs = [];
  for (let i = 0; i < 10; i++) {
    const s = stones[i];
    stoneVecs.push(s ? new THREE.Vector4(s.x, s.z, s.h ?? 4.5, 1) : new THREE.Vector4(0, 0, 0, 0));
  }
  const geo = new THREE.CircleGeometry(r + 2.2, 72);
  geo.rotateX(-Math.PI / 2);
  geo.translate(x, opts.y ?? 0.045, z);

  const deep = gis(".:'");
  const ripple = gis('~-_·');
  const crest = gis('*°+o');
  const bank = gis(".,':");

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uMoonDir: U.uMoonDir, uMoonColor: U.uMoonColor, uAmbient: U.uAmbient,
      uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar, uFocus: U.uFocus,
      uCamPos: U.uCamPos, uPLPos: U.uPLPos, uPLCol: U.uPLCol, uPLRad: U.uPLRad,
      uShadowMap: U.uShadowMap, uShadowMatrix: U.uShadowMatrix, uShadowTexel: U.uShadowTexel,
      uGlyphAtlas: U.uGlyphAtlas, uScorch: U.uScorch, uScorchBounds: U.uScorchBounds,
      uPool: { value: new THREE.Vector3(x, z, r) },
      uStyle: { value: style },
      uDeepG: { value: new THREE.Vector3(deep[0], deep[1], deep[2]) },
      uRippleG: { value: new THREE.Vector4(ripple[0], ripple[1], ripple[2], ripple[3]) },
      uCrestG: { value: new THREE.Vector4(crest[0], crest[1], crest[2], crest[3]) },
      uBankG: { value: new THREE.Vector4(bank[0], bank[1], bank[2], bank[3]) },
      uStones: { value: stoneVecs },
      uDenseMode: U.uDenseMode ?? { value: 1.0 },
      uExtraMode: { value: opts.extraMode ?? 0.0 },
      uInnerR: { value: opts.innerR ?? 0.0 },
      uRipples: { value: opts.sharedRipples ?? createRippleArray() },
      tReflect: { value: opts.reflectFallback ?? null },
      uReflectMatrix: { value: opts.reflectMatrix ?? new THREE.Matrix4() },
      uReflectOn: opts.reflectOn ?? { value: 0.0 },
    },
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    blending: THREE.NoBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  return mesh;
}

/** Build the unified river / plunge basin / Mirror Lake / cascade pool surface mesh. */
function createRiverSurface(U, sharedRipples, reflectFallback, reflectMatrix, reflectOn) {
  // High-res sheet covering northern/western river canyon + Mirror Lake ([-190..200], [-195..-10])
  const width = 380, depth = 195;
  const segX = 110, segZ = 60;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(6, WATER_SURFACE_Y, -98);

  const pos = geo.attributes.position;
  const depths = new Float32Array(pos.count);
  const flows = new Float32Array(pos.count * 2);
  const ml = POIS.mirrorLake;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const d = rawWaterDepth(x, z);
    depths[i] = d;
    if (d > -0.2) {
      const rq = riverQuery(x, z);
      const dLake = Math.hypot(x - ml.x, z - ml.z);
      if (dLake < ml.r + 3) {
        // Gentle circular swirl in Mirror Lake
        const ang = Math.atan2(z - ml.z, x - ml.x);
        flows[i * 2] = -Math.sin(ang) * 0.12;
        flows[i * 2 + 1] = Math.cos(ang) * 0.12;
      } else {
        // Rushing downstream vector in canyon river & plunge basin
        flows[i * 2] = rq.tx * 0.85;
        flows[i * 2 + 1] = rq.tz * 0.85;
      }
    }
  }
  geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));
  geo.setAttribute('aFlow', new THREE.BufferAttribute(flows, 2));
  geo.computeBoundingSphere();

  const foamG = gis('.,~≈');
  const flowG = gis('~-:=');
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uMoonDir: U.uMoonDir, uMoonColor: U.uMoonColor, uAmbient: U.uAmbient,
      uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar, uFocus: U.uFocus,
      uCamPos: U.uCamPos, uPLPos: U.uPLPos, uPLCol: U.uPLCol, uPLRad: U.uPLRad,
      uShadowMap: U.uShadowMap, uShadowMatrix: U.uShadowMatrix, uShadowTexel: U.uShadowTexel,
      uGlyphAtlas: U.uGlyphAtlas, uScorch: U.uScorch, uScorchBounds: U.uScorchBounds,
      uFoamG: { value: new THREE.Vector4(foamG[0], foamG[1], foamG[2], foamG[3]) },
      uFlowG: { value: new THREE.Vector4(flowG[0], flowG[1], flowG[2], flowG[3]) },
      uRipples: { value: sharedRipples },
      tReflect: { value: reflectFallback },
      uReflectMatrix: { value: reflectMatrix },
      uReflectOn: reflectOn,
      uDenseMode: U.uDenseMode ?? { value: 1.0 },
    },
    vertexShader: RIVER_VERT,
    fragmentShader: RIVER_FRAG,
    blending: THREE.NoBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'riverMirrorSurface';
  return mesh;
}

/**
 * Builds the four original i++ water bodies (`bodies`, tested by world.mjs), the four showcase
 * water bodies, AND the unified next-gen river/lake/plunge-basin surface with 32 live ripples
 * and planar mirror reflections.
 */
export function createWater(U, LAYOUT, opts = {}) {
  const group = new THREE.Group();
  group.name = 'pilgrimageWater';
  const stones = Array.isArray(opts.poolStones) ? opts.poolStones : [];

  const sharedRipples = createRippleArray();
  const reflectFallback = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
  reflectFallback.needsUpdate = true;
  const reflectMatrix = new THREE.Matrix4();
  const reflectOn = { value: 0.0 };
  let rippleIdx = 0;

  const defs = [
    [LAYOUT.cursedPool, WATER_STYLE.arcane, 'cursedArcanePool'],
    [LAYOUT.graveyardBog, WATER_STYLE.bog, 'graveyardBogPool'],
    [LAYOUT.dawnBrook, WATER_STYLE.brook, 'dawnBrookPool'],
    [LAYOUT.morningPond, WATER_STYLE.pond, 'greatMorningPond'],
  ];
  const bodies = defs.map(([body, style, name]) => {
    const mesh = createWaterMesh(U, body, style, name, style === WATER_STYLE.arcane ? stones : [], {
      sharedRipples, reflectFallback, reflectMatrix, reflectOn,
      y: style === WATER_STYLE.pond || style === WATER_STYLE.brook ? WATER_SURFACE_Y + 0.025 : 0.045,
    });
    group.add(mesh);
    return { ...body, style, mesh, material: mesh.material };
  });

  const extraBodies = [];
  const addExtra = (spec, style, name, extraOpts) => {
    if (!spec) return;
    const mesh = createWaterMesh(U, spec, style, name, [], {
      ...extraOpts, sharedRipples, reflectFallback, reflectMatrix, reflectOn,
    });
    group.add(mesh);
    extraBodies.push({ ...spec, style, mesh, material: mesh.material });
  };
  addExtra(LAYOUT.moonwell, WATER_STYLE.arcane, 'mirrorMoonwell', { extraMode: 1.0 });
  addExtra(LAYOUT.cryptIsle, WATER_STYLE.arcane, 'cryptRippleMoat', { extraMode: 2.0, innerR: LAYOUT.cryptIsle?.isleR ?? 11.2 });
  addExtra(LAYOUT.watchtower, WATER_STYLE.arcane, 'watchtowerMoat', { extraMode: 3.0, innerR: (LAYOUT.watchtower?.towerR ?? 6.2) + 1.2 });
  addExtra(LAYOUT.floodedSanctum, WATER_STYLE.brook, 'floodedCyanPool', { extraMode: 4.0, y: 0.04 });

  // Unified sculpted river + plunge basin + expanded Mirror Lake
  const riverMesh = createRiverSurface(U, sharedRipples, reflectFallback, reflectMatrix, reflectOn);
  group.add(riverMesh);
  extraBodies.push({ mesh: riverMesh, material: riverMesh.material, name: 'riverMirrorSurface' });

  const allMats = [...bodies.map((b) => b.material), ...extraBodies.map((b) => b.material)];
  let lastT = 0;

  const addRipple = (x, z, strength = 1.0) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const tNow = U?.uTime?.value ?? lastT;
    sharedRipples[rippleIdx].set(x, z, tNow, Math.min(2.0, Math.max(0.1, strength)));
    rippleIdx = (rippleIdx + 1) % MAX_RIPPLES;
  };

  // Spatialized water ambience info consumed by src/audio/ambience.js
  const ambienceAt = (px, pz) => {
    const dWf = Math.hypot(px - POIS.grandWaterfall.x, pz - POIS.grandWaterfall.z);
    const dWc = Math.hypot(px - POIS.westCascade.x, pz - POIS.westCascade.z);
    const dEc = Math.hypot(px - POIS.eastCascade.x, pz - POIS.eastCascade.z);
    const waterfallGain = Math.max(
      Math.max(0, 1 - dWf / 78),
      Math.max(0, 1 - dWc / 36) * 0.5,
      Math.max(0, 1 - dEc / 34) * 0.45,
    );
    const rq = riverQuery(px, pz);
    const riverGain = Math.max(0, 1 - rq.d / 34);
    const dLake = Math.hypot(px - POIS.mirrorLake.x, pz - POIS.mirrorLake.z);
    const lakeGain = Math.max(0, 1 - dLake / 55);
    return {
      waterfall: waterfallGain * waterfallGain,
      waterfallPan: Math.max(-0.85, Math.min(0.85, (POIS.grandWaterfall.x - px) / 38)),
      river: Math.max(riverGain * 0.85, lakeGain * 0.3),
      inWater: rawWaterDepth(px, pz) > 0,
      depth: Math.max(0, rawWaterDepth(px, pz)),
    };
  };

  return {
    group,
    bodies,
    extraBodies,
    riverMesh,
    waterY: WATER_SURFACE_Y,
    addRipple,
    ambienceAt,
    get rippleCount() { return MAX_RIPPLES; },
    get ripples() { return sharedRipples; },
    getWorldExtent() { return WORLD_EXTENT; },
    /** Hook called by Pipeline._renderWaterReflection() each frame. */
    onReflectUpdate(tex, mat, on) {
      if (on && tex && mat) {
        reflectMatrix.copy(mat);
        reflectOn.value = 1.0;
        for (const m of allMats) {
          if (m.uniforms?.tReflect) m.uniforms.tReflect.value = tex;
        }
      } else {
        reflectOn.value = 0.0;
      }
    },
    // bank factor for the grass density: 1 everywhere (i++ owns its grass density function)
    grassFactor: () => 1,
    grassHeight: () => 1,
    update(dt, game) {
      if (Number.isFinite(dt) && dt > 0) lastT += dt;
      if (U?.uTime?.value !== undefined) lastT = U.uTime.value;
      // Gently emit occasional ambient ripples near player/lake
      if (game?.player?.position && Number.isFinite(dt) && dt > 0) {
        const pp = game.player.position;
        if (rawWaterDepth(pp.x, pp.z) > 0.05 && rawWaterDepth(pp.x, pp.z) <= 2.9) {
          const speed = Math.hypot(game.player.vel?.x ?? 0, game.player.vel?.z ?? 0);
          if (speed > 0.6 && Math.random() < dt * (game.player.mounted ? 9.5 : 6.0)) {
            addRipple(pp.x, pp.z, game.player.mounted ? 1.15 : 0.85);
            game.audio?.playSplash?.(game.player.mounted ? 0.95 : 0.65);
          }
        }
      }
    },
    setQuality() {},
    dispose() {
      for (const b of [...bodies, ...extraBodies]) {
        b.mesh?.geometry?.dispose?.();
        b.material?.dispose?.();
      }
      reflectFallback.dispose();
    },
  };
}
