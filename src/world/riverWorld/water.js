import * as THREE from 'three';
import { COMMON_GLSL } from '../../render/shaderLib.js';
import { gis } from '../../render/glyphs.js';

// i++ ASCII water: four custom glyph-field water shaders in one material program, picked by
// `uStyle`:
//   0.00  Cursed Arcane Mirror Pool  — abyssal indigo, pulsing cyan-violet runes, wet dark shore
//   0.25  Cursed Graveyard Bog       — murky teal-green, slow ripples, sickly glow, wet green shore
//   0.55  Flowing Dawn Brook         — cool silver-teal twilight rapids (fast flow + bright crests)
//   1.00  Great Morning Pond         — crystal-clear turquoise/emerald shallows, deep azure core,
//                                      warm golden sun sparkles, tiny floating autumn leaves
// Every body is one disc mesh (ASCII glyphs, untagged alpha 0, NoBlending) drawn straight into the
// scene target like the ground and props; all four share one shader program.

export const WATER_STYLE = Object.freeze({ arcane: 0.0, bog: 0.25, brook: 0.55, pond: 1.0 });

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
    float isArcane = 1.0 - isBog - isBrook - isPond;
    float speedK = mix(1.5, 0.55, isBog);
    speedK = mix(speedK, 2.6, isBrook);
    speedK = mix(speedK, 1.25, isPond);

    float sh = shadowAt(vW + vec3(0.0, 0.06, 0.0));
    // the Morning Pond catches the warm sun even where the shadow map says shade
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

    float w1 = sin(d * 2.5 - t * speedK + sin(ang * 3.0) * 0.6);
    float w2 = sin(vW.x * 1.7 + vW.z * 1.3 - t * 1.05 * speedK);
    float w3 = sin(d * 5.2 - t * 2.5 * speedK + ang * 2.0) * (1.0 - depth * 0.55);
    float wave = 0.5 + 0.24 * w1 + 0.16 * w2 + 0.10 * w3;

    vec2 drift = vec2(t * 0.22, -t * 0.15);
    drift *= 1.0 - isBog * 0.75;                 // the bog barely moves
    drift += vec2(t * 0.58, -t * 0.34) * isBrook; // the brook runs east / south-east
    vec2 cellSz = uExtraMode > 0.5 ? vec2(0.16, 0.22) : mix(vec2(0.31, 0.41), vec2(0.19, 0.26), uDenseMode);
    vec2 fp = (vec2(vW.x, -vW.z) + drift * (uExtraMode > 0.5 && uExtraMode < 1.5 ? 0.12 : 1.0)) / cellSz;
    fp.x += step(1.0, mod(floor(fp.y), 2.0)) * 0.5;
    vec2 cell = floor(fp);
    vec2 f = fract(fp);
    float h = hash12(cell);
    float var = floor(fract(h * 17.3) * 4.0);

    float glint = smoothstep(0.68, 0.96, 0.5 + 0.5 * sin(vW.x * 2.2 - vW.z * 1.8 + t * 1.8 + sin(d * 1.2)));
    float crest = smoothstep(0.58, 0.88, wave);
    float bright = clamp(crest * 0.7 + glint * 0.68, 0.0, 1.0);
    float rimFoam = (1.0 - smoothstep(0.05, 0.65, bank)) * (0.45 + 0.35 * sin(ang * 10.0 + t * 1.6));

    // ---- mirrored reflections of the current sky, lanterns, standing stones and player glow ----
    float shimmer = smoothstep(0.22, 0.88, 0.5 + 0.5 * sin(t * 2.2 + d * 2.4 + sin(vW.x * 1.3 + vW.z * 1.1)));
    vec3 skyRefl = clamp(uFogColor * 2.4 + uMoonColor * 0.32 + uAmbient * 0.8, 0.0, 1.5);
    vec2 rp = vW.xz + vec2(sin(t * 1.5 + vW.z * 0.8), cos(t * 1.8 + vW.x * 0.7)) * mix(0.48 + 0.36 * wave, 0.16 + 0.12 * wave, uDenseMode);
    vec2 pDiff = rp - uFocus.xz;
    // Dense JS: elongated vertical inverted mirror silhouette beneath the rider/hero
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
      // Zone 2 — Mirror Moonwell: pitch-black glassy water reflecting hero crown/weapon AND a huge micro-ASCII Full Moon + drifting clouds!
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
      // Hero + fiery golden crown ring reflected cleanly upside-down near shore
      vec2 hDiff = (vW.xz - uFocus.xz);
      float haloRing = exp(-abs(length(vec2(hDiff.x, hDiff.y - 3.6)) - 0.82) * 5.2);
      float bladeRefl = exp(-(pow(hDiff.x + 0.75, 2.0) / 0.12 + pow(hDiff.y - 1.9, 2.0) / 0.95));
      vec3 heroMirror = (vec3(1.0, 0.70, 0.28) * (haloRing * 0.95 + bladeRefl * 0.65) + vec3(0.48, 0.62, 0.78) * playerK * 0.45) * (0.35 + 0.75 * m);
      col += vec3(0.40, 0.48, 0.60) * halo + moonCol * (1.0 - cloud * 0.48) + cloudCol * 0.75 + heroMirror + lightRefl * 0.55 * m;
    } else if (uExtraMode >= 1.5 && uExtraMode < 2.5) {
      // Zone 3 — Overgrown Crypt Isle Moat: pitch-black water with broken organic ASCII shimmer arcs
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
      // Zone 4 — Watchtower Abyssal Moat: deep obsidian swirling water around jagged boulders
      col = vec3(0.003, 0.005, 0.009);
      float swirl = smoothstep(0.72, 0.96, sin(d * 2.8 + ang * 2.0 - t * 0.9 + vnoise(rel * 0.4) * 1.8));
      col += mix(vec3(0.04, 0.075, 0.095), vec3(0.15, 0.25, 0.29), swirl) * m * 0.82;
      col += (vec3(1.0, 0.58, 0.20) * lightRefl * 0.90 + vec3(0.78, 0.56, 0.28) * playerK * 0.38) * (0.32 + 0.78 * m);
    } else if (uExtraMode >= 3.5) {
      // Zone 5 — Flooded Subterranean Sanctum: abyssal black cavern edges glowing luminous teal-cyan near pillars, bridge & hero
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
      // Cursed Arcane Mirror Pool: abyssal indigo with pulsing cyan-violet mystic runes
      vec3 base = mix(vec3(0.012, 0.016, 0.038), vec3(0.005, 0.006, 0.022), depth);
      float runePulse = 0.5 + 0.5 * sin(t * 1.7 - d * 1.2);
      vec3 glow = mix(vec3(0.26, 0.66, 0.96), vec3(0.66, 0.34, 1.0), runePulse);
      vec3 ink = mix(vec3(0.05, 0.11, 0.24), glow, smoothstep(0.32, 0.88, bright + rimFoam * 0.5));
      col = base * L + ink * L * m * (1.05 + 0.68 * bright);
      col += mix(vec3(0.06, 0.19, 0.35), vec3(0.20, 0.08, 0.38), runePulse)
           * (1.0 - smoothstep(0.0, R * 0.78, d)) * (0.28 + 0.46 * runePulse) * (0.3 + 0.9 * m);
      // shoreline mirror: standing stones, lanterns, the current sky and the caster's glow
      vec3 arcMirror = stoneRefl * 1.20 + lightRefl * 0.72 + vec3(0.42, 0.72, 1.0) * playerK * 0.58 + skyRefl * 0.35;
      col += arcMirror * (0.30 + 0.62 * m) * (0.45 + 0.55 * shimmer) * (0.40 + 0.60 * shore);
    } else if (uStyle < 0.4) {
      // Cursed Graveyard Bog: murky teal-green mist and slow ripples
      vec3 base = mix(vec3(0.016, 0.042, 0.032), vec3(0.008, 0.024, 0.022), depth);
      vec3 ink = mix(vec3(0.045, 0.15, 0.11), vec3(0.18, 0.42, 0.30), smoothstep(0.34, 0.92, bright));
      col = base * L + ink * L * m * (0.95 + 0.52 * bright + 0.35 * rimFoam);
      float bogGlow = 0.5 + 0.5 * sin(t * 0.8 + d * 0.7);
      col += vec3(0.05, 0.16, 0.11) * (1.0 - smoothstep(0.0, R * 0.85, d)) * (0.22 + 0.30 * bogGlow) * (0.35 + 0.8 * m);
      // dim green-gold mirror of the sky and nearby lanterns
      vec3 bogMirror = skyRefl * 0.28 + lightRefl * 0.38 + vec3(0.30, 0.58, 0.45) * playerK * 0.22;
      col += bogMirror * (0.28 + 0.58 * m) * (0.50 + 0.50 * shimmer) * shore * 0.55;
    } else if (uStyle < 0.78) {
      // Flowing Dawn Brook: cool silver-teal twilight rapids
      vec3 base = mix(vec3(0.034, 0.078, 0.098), vec3(0.016, 0.046, 0.072), depth);
      vec3 ink = mix(vec3(0.14, 0.28, 0.37), vec3(0.62, 0.78, 0.86), smoothstep(0.28, 0.84, bright));
      col = base * L + ink * L * m * (1.0 + 0.6 * bright + 0.45 * rimFoam);
      col += uMoonColor * vec3(0.28, 0.34, 0.42) * glint * sh * 0.35;
      // bright silver spray lines where the water runs fastest
      col += vec3(0.34, 0.46, 0.52) * smoothstep(0.72, 0.96, crest + rimFoam * 0.5) * (0.25 + 0.75 * m);
      // cool sky and lantern shimmer along the rapids
      col += (skyRefl * 0.42 + lightRefl * 0.50) * (0.28 + 0.62 * m) * (0.45 + 0.55 * shimmer);
    } else {
      // Great Morning Pond: crystal-clear turquoise/emerald shallows, deep azure core,
      // warm golden sun sparkles and tiny floating autumn leaves
      vec3 shallowC = vec3(0.085, 0.215, 0.195);
      vec3 deepC    = vec3(0.028, 0.100, 0.185);
      vec3 base = mix(shallowC, deepC, depth) * (0.88 + 0.12 * shore);
      vec3 ink = mix(vec3(0.18, 0.42, 0.46), vec3(0.74, 0.92, 0.96), smoothstep(0.24, 0.84, bright));
      ink = mix(ink, vec3(0.98, 0.94, 0.78), smoothstep(0.64, 0.94, glint));
      col = base * L + ink * L * m * (1.06 + 0.56 * bright + 0.46 * rimFoam);
      col += uMoonColor * vec3(0.50, 0.45, 0.32) * glint * (0.45 + 0.55 * crest) * isPond * 0.55;
      // autumn canopy mirror: amber, orange and lemon-gold bands breathing near the shore
      vec3 canopy = mix(vec3(0.92, 0.58, 0.13), vec3(0.82, 0.28, 0.07), 0.5 + 0.5 * sin(ang * 4.0 + t * 0.32 + depth * 2.0));
      canopy = mix(canopy, vec3(0.68, 0.50, 0.11), smoothstep(0.45, 0.95, wave));
      float canopyK = (0.18 + 0.50 * (1.0 - depth)) * (0.40 + 0.60 * shimmer);
      col += canopy * canopyK * m * 0.52;
      // mirrored sky, lanterns, standing stones and the hero's glow on the crystal surface
      vec3 pondMirror = skyRefl * 0.55 + lightRefl * 0.64 + stoneRefl * 0.55 + vec3(0.58, 0.80, 0.95) * playerK * 0.52;
      col += pondMirror * (0.28 + 0.62 * m) * (0.45 + 0.55 * shimmer);
      // subtle koi-like drifting glints under the surface: four slow, softly glowing fish shapes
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

    if (uDenseMode > 0.01 && uExtraMode < 0.5) {
      float edgeFresnel = (1.0 - smoothstep(0.0, 0.52, bank)) * (0.45 + 0.55 * glint);
      col *= mix(1.0, 0.36 + 0.24 * (1.0 - depth), uDenseMode);
      col += (stoneRefl * 0.55 + lightRefl * 0.42 + vec3(0.86, 0.72, 0.42) * playerK * 0.24 + vec3(0.24, 0.48, 0.62) * edgeFresnel * 0.22)
           * (0.30 + 0.85 * m) * uDenseMode;
    }

    col = applyFog(col, vW);
    gl_FragColor = vec4(col, 0.0);
  }
`;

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
    },
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    blending: THREE.NoBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  return mesh;
}

/**
 * Builds the four original i++ water bodies (`bodies`, tested by world.mjs) plus the four new
 * Duskmere Vale showcase water bodies (`extraBodies`: Mirror Moonwell, Crypt Ripple Moat,
 * Watchtower Abyssal Moat, Flooded Cyan Sanctum).
 */
export function createWater(U, LAYOUT, opts = {}) {
  const group = new THREE.Group();
  group.name = 'pilgrimageWater';
  const stones = Array.isArray(opts.poolStones) ? opts.poolStones : [];
  const defs = [
    [LAYOUT.cursedPool, WATER_STYLE.arcane, 'cursedArcanePool'],
    [LAYOUT.graveyardBog, WATER_STYLE.bog, 'graveyardBogPool'],
    [LAYOUT.dawnBrook, WATER_STYLE.brook, 'dawnBrookPool'],
    [LAYOUT.morningPond, WATER_STYLE.pond, 'greatMorningPond'],
  ];
  const bodies = defs.map(([body, style, name]) => {
    const mesh = createWaterMesh(U, body, style, name, style === WATER_STYLE.arcane ? stones : []);
    group.add(mesh);
    return { ...body, style, mesh, material: mesh.material };
  });

  const extraBodies = [];
  const addExtra = (spec, style, name, extraOpts) => {
    if (!spec) return;
    const mesh = createWaterMesh(U, spec, style, name, [], extraOpts);
    group.add(mesh);
    extraBodies.push({ ...spec, style, mesh, material: mesh.material });
  };
  addExtra(LAYOUT.moonwell, WATER_STYLE.arcane, 'mirrorMoonwell', { extraMode: 1.0 });
  addExtra(LAYOUT.cryptIsle, WATER_STYLE.arcane, 'cryptRippleMoat', { extraMode: 2.0, innerR: LAYOUT.cryptIsle?.isleR ?? 11.2 });
  addExtra(LAYOUT.watchtower, WATER_STYLE.arcane, 'watchtowerMoat', { extraMode: 3.0, innerR: (LAYOUT.watchtower?.towerR ?? 6.2) + 1.2 });
  addExtra(LAYOUT.floodedSanctum, WATER_STYLE.brook, 'floodedCyanPool', { extraMode: 4.0, y: 0.04 });

  return {
    group,
    bodies,
    extraBodies,
    // bank factor for the grass density: 1 everywhere (i++ owns its grass density function)
    grassFactor: () => 1,
    grassHeight: () => 1,
    update() {},
    setQuality() {},
  };
}
