import * as THREE from 'three';
import { COMMON_GLSL } from '../../render/shaderLib.js';
import { gis } from '../../render/glyphs.js';
import { mulberry32, range, fbm2 } from '../../core/rng.js';
import { TAU } from '../../core/math.js';
import { prep, lumpy, carve, STONE } from '../forest.js';
import {
  WORLD_EXTENT, POIS, WATER_SURFACE_Y, SWITCHBACK_TRAIL,
  terrainY, rawWaterDepth, riverQuery,
} from './terrain.js';

// Sculpted 680x680 mountain/canyon terrain mesh + Natural Mossy Stone Arch + switchback retaining
// walls and stone steps for `i++` (Duskmere Vale).

const TERRAIN_VERT = /* glsl */ `
  attribute float aDepth;
  attribute float aWet;
  varying vec3 vW;
  varying vec3 vN;
  varying float vDepth;
  varying float vWet;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vDepth = aDepth;
    vWet = aWet;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const TERRAIN_FRAG = /* glsl */ `
  ${COMMON_GLSL}
  uniform vec4 uStrataG; // rock strata / cliff glyphs: = - # :
  uniform vec4 uGrassG;  // valley floor glyphs: . , ' :
  uniform vec4 uSnowG;   // mist/snow ridge glyphs: * · ° .
  uniform float uDenseMode;
  uniform float uBiomeTint;
  varying vec3 vW;
  varying vec3 vN;
  varying float vDepth;
  varying float vWet;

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
    vec3 N = normalize(vN);
    float slope = 1.0 - clamp(N.y, 0.0, 1.0);
    float cliffK = smoothstep(0.14, 0.42, slope);
    float highK = smoothstep(40.0, 74.0, vW.y + (vnoise(vW.xz * 0.04) - 0.5) * 14.0);
    float underwater = smoothstep(0.0, 0.35, vDepth);

    // Fine staggered micro-glyph coordinates (triplanar-ish on cliffs so vertical faces never stretch)
    vec2 cellSz = mix(vec2(0.32, 0.44), vec2(0.19, 0.27), uDenseMode);
    vec2 flatUv = vec2(vW.x, -vW.z) / cellSz;
    vec2 cliffUv = vec2(vW.x + vW.z, vW.y * 1.15) / (cellSz * vec2(1.3, 0.92));
    vec2 gp = mix(flatUv, cliffUv, cliffK);
    gp.x += step(1.0, mod(floor(gp.y), 2.0)) * 0.5;
    vec2 cell = floor(gp);
    vec2 f = fract(gp);
    float h = hash12(cell);
    float var = floor(fract(h * 19.7) * 4.0);

    // Horizontal rock-strata banding (#161d21 -> #4b5a61 in linear approximation)
    float band = 0.5 + 0.5 * sin(vW.y * 0.85 + vnoise(vec2(vW.x * 0.06, vW.z * 0.06)) * 5.2);
    float ridgeVar = vnoise(vW.xz * 0.08 + vec2(vW.y * 0.12));
    vec3 rockDark = vec3(0.008, 0.013, 0.017); // #161d21-ish linear
    vec3 rockMid  = vec3(0.036, 0.048, 0.058);
    vec3 rockHigh = vec3(0.072, 0.098, 0.114); // #4b5a61-ish linear
    vec3 rockCol  = mix(rockDark, mix(rockMid, rockHigh, band), 0.35 + 0.65 * ridgeVar);
    vec3 mossCol  = vec3(0.012, 0.046, 0.028) * (0.65 + 0.7 * vnoise(vW.xz * 0.11));
    // Lower cliff moss drape
    float lowerMoss = (1.0 - smoothstep(2.0, 22.0, vW.y)) * smoothstep(0.08, 0.52, N.y + vnoise(vW.xz * 0.15) * 0.35);
    rockCol = mix(rockCol, mossCol * 1.4, lowerMoss * 0.62);

    // Valley floor emerald-slate grass / damp earth
    float n1 = vnoise(vW.xz * 0.055);
    float n2 = vnoise(vW.xz * 0.22);
    vec3 grassBase = mix(vec3(0.008, 0.024, 0.016), vec3(0.018, 0.052, 0.030), n1 * 0.7 + n2 * 0.3);
    vec3 grassInk  = mix(vec3(0.024, 0.085, 0.046), vec3(0.052, 0.145, 0.078), n2);
    // Classic warm tint subtly eases toward olive
    grassBase = mix(grassBase, vec3(0.024, 0.032, 0.018), uBiomeTint * (1.0 - uDenseMode) * 0.45);
    grassInk  = mix(grassInk, vec3(0.078, 0.092, 0.042), uBiomeTint * (1.0 - uDenseMode) * 0.45);

    // Riverbed sand / slate pebble shading under shallow water
    vec3 bedCol = mix(vec3(0.018, 0.068, 0.060), vec3(0.004, 0.016, 0.022), smoothstep(0.2, 2.8, vDepth));

    // Snow & mist-dusted high peaks
    vec3 snowCol = vec3(0.18, 0.22, 0.26);
    float snowMask = highK * smoothstep(0.22, 0.78, N.y + 0.15);

    // Select micro-glyph from surface type
    float idx = g4(uGrassG, var);
    if (cliffK > 0.35) idx = g4(uStrataG, var);
    if (snowMask > 0.45) idx = g4(uSnowG, var);
    float m = glyphGrad(idx, f, dFdx(gp), dFdy(gp));

    vec3 base = mix(grassBase, rockCol, cliffK);
    vec3 ink  = mix(grassInk, rockHigh * 1.45, cliffK);
    base = mix(base, bedCol, underwater);
    ink  = mix(ink, vec3(0.05, 0.16, 0.15), underwater);
    base = mix(base, snowCol * 0.65, snowMask);
    ink  = mix(ink, snowCol * 1.55, snowMask);

    // Glistening wet rock darkening near the Grand Waterfall & plunge edges
    float wetK = clamp(vWet, 0.0, 1.0);
    base *= mix(1.0, 0.42, wetK);
    ink  *= mix(1.0, 1.25, wetK);

    // Scorch marks
    vec2 sc = scorchAt(vW.xz);
    base = mix(base, vec3(0.009, 0.007, 0.006), sc.x * 0.85);
    ink  = mix(ink, vec3(0.022, 0.018, 0.016), sc.x * 0.7);

    // Lighting: crisp directional shadows + moonlight + local torches/lanterns
    float sh = shadowAt(vW + N * 0.14);
    float ndl = max(dot(N, normalize(uMoonDir)), 0.0);
    vec3 L = ambientAt(N) * mix(1.15, 0.95, uDenseMode)
           + uMoonColor * ndl * sh * mix(0.95, 1.28, uDenseMode)
           + pointLights(vW + N * 0.25, N, 0.95);

    // Cavity darkening in steep crevices & high relief contrast
    float cavity = mix(1.0, 0.52 + 0.48 * smoothstep(-0.2, 0.7, N.y), cliffK * uDenseMode);
    vec3 col = (base * (0.72 + 0.28 * (1.0 - m)) + ink * m * mix(0.65, 1.05, smoothstep(0.18, 0.72, h))) * L * cavity;

    // Wet specular glint from moon / waterfall mist sheen
    if (wetK > 0.05) {
      vec3 V = normalize(uCamPos - vW);
      vec3 H = normalize(normalize(uMoonDir) + V);
      float spec = pow(max(dot(N, H), 0.0), 28.0) * wetK * sh;
      col += (uMoonColor * 0.45 + vec3(0.12, 0.28, 0.34) * 0.22) * spec * (0.35 + 0.65 * m);
    }

    // Glowing embers on fresh scorch
    col += vec3(1.0, 0.34, 0.05) * sc.y * sc.y * (0.4 + 0.6 * m) * 1.1;

    col = applyFog(col, vW);
    gl_FragColor = vec4(col, 0.0);
  }
`;

export function createTerrainMesh(U, { segments = 210 } = {}) {
  const geo = new THREE.PlaneGeometry(WORLD_EXTENT, WORLD_EXTENT, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const count = pos.count;
  const depths = new Float32Array(count);
  const wets = new Float32Array(count);
  const wf = POIS.grandWaterfall;
  const pb = POIS.plungeBasin;
  const wc = POIS.westCascade;
  const ec = POIS.eastCascade;

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = terrainY(x, z);
    pos.setY(i, y);
    const wd = Math.max(0, rawWaterDepth(x, z));
    depths[i] = wd;

    // Wet darkened rock mask around waterfalls, riverbanks, and damp cliff edges
    const dWf = Math.hypot(x - wf.x, z - wf.z);
    const dPb = Math.hypot(x - pb.x, z - pb.z);
    const dWc = Math.hypot(x - wc.x, z - wc.z);
    const dEc = Math.hypot(x - ec.x, z - ec.z);
    const rq = riverQuery(x, z);
    let wet = 0;
    if (dWf < 30) wet = Math.max(wet, 1 - dWf / 30);
    if (dPb < pb.r + 7) wet = Math.max(wet, (1 - Math.max(0, dPb - pb.r + 2) / 9) * 0.9);
    if (dWc < 16) wet = Math.max(wet, (1 - dWc / 16) * 0.85);
    if (dEc < 14) wet = Math.max(wet, (1 - dEc / 14) * 0.8);
    if (rq.d < 13 && y < 3.5) wet = Math.max(wet, (1 - rq.d / 13) * 0.55);
    if (wd > 0) wet = Math.max(wet, 0.85);
    wets[i] = Math.min(1, wet);
  }
  geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));
  geo.setAttribute('aWet', new THREE.BufferAttribute(wets, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const strataG = gis('=-#:');
  const grassG = gis(".,':");
  const snowG = gis('*·°.');

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uMoonDir: U.uMoonDir, uMoonColor: U.uMoonColor, uAmbient: U.uAmbient,
      uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar, uFocus: U.uFocus,
      uCamPos: U.uCamPos, uPLPos: U.uPLPos, uPLCol: U.uPLCol, uPLRad: U.uPLRad,
      uShadowMap: U.uShadowMap, uShadowMatrix: U.uShadowMatrix, uShadowTexel: U.uShadowTexel,
      uGlyphAtlas: U.uGlyphAtlas, uScorch: U.uScorch, uScorchBounds: U.uScorchBounds,
      uStrataG: { value: new THREE.Vector4(strataG[0], strataG[1], strataG[2], strataG[3]) },
      uGrassG: { value: new THREE.Vector4(grassG[0], grassG[1], grassG[2], grassG[3]) },
      uSnowG: { value: new THREE.Vector4(snowG[0], snowG[1], snowG[2], snowG[3]) },
      uDenseMode: U.uDenseMode ?? { value: 1.0 },
      uBiomeTint: U.uBiomeTint ?? { value: 0.0 },
    },
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG,
    blending: THREE.NoBlending,
    side: THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'pilgrimageTerrain';
  mesh.receiveShadow = true;
  return { mesh, material: mat, geometry: geo };
}

/**
 * Natural Mossy Stone Arch spanning the winding river canyon at POIS.stoneArch (-24, -101).
 * Wide rideable underside clearance (~10.5 m tall, ~28 m span). Adds pillar colliders on both banks.
 */
export function buildNaturalStoneArch(rng, colliders) {
  const parts = [];
  const arch = POIS.stoneArch;
  const rq = riverQuery(arch.x, arch.z);
  // Span perpendicular to river flow vector
  const yaw = Math.atan2(rq.tx, rq.tz);
  const segs = 13;
  const halfSpan = arch.span * 0.5;

  for (let i = 0; i < segs; i++) {
    const t = i / (segs - 1); // 0..1 across arch
    const ang = t * Math.PI;
    const lx = Math.cos(ang) * halfSpan;
    const ly = Math.sin(ang) * arch.clearH;
    const thick = 2.6 + (1 - Math.sin(ang)) * 2.1 + range(rng, -0.25, 0.35);
    const depth = 4.6 + (1 - Math.sin(ang)) * 1.8 + range(rng, -0.3, 0.4);
    const g = prep(new THREE.BoxGeometry(thick * 1.28, thick * 1.15, depth, 2, 2, 2));
    lumpy(g, 0.55, 0.9, rng() * 99 + i * 7);
    g.rotateZ(ang - Math.PI * 0.5);
    g.translate(lx, ly + 0.3, range(rng, -0.35, 0.35));
    g.rotateY(yaw);
    g.translate(arch.x, WATER_SURFACE_Y - 0.8, arch.z);
    carve(g, {
      col: (px, py, pz) => {
        const n = 0.58 + 0.48 * fbm2(px * 0.6, pz * 0.6 + py * 0.8, 2);
        return [STONE[0] * n * 0.85, STONE[1] * n * 0.92, STONE[2] * n * 0.96];
      },
      moss: (px, py, pz, nx, ny) => (ny > 0.32 ? 0.88 : py < 3.0 ? 0.62 : 0.24),
      ao: (px, py) => 0.48 + 0.52 * Math.min(1, py / 7.5),
    });
    parts.push(g);
  }

  // Register outer abutment colliders far off the river banks so walking/riding under stays wide open
  if (colliders) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    colliders.add(arch.x + c * halfSpan, arch.z - s * halfSpan, 2.2, 'boulder');
    colliders.add(arch.x - c * halfSpan, arch.z + s * halfSpan, 2.2, 'boulder');
  }

  return parts;
}

/**
 * Low mossy retaining walls, cobbled steps & overlook parapet flanking SWITCHBACK_TRAIL.
 */
export function buildSwitchbackMasonry(rng, colliders) {
  const parts = [];
  const pts = SWITCHBACK_TRAIL;

  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const tx = (bx - ax) / len, tz = (bz - az) / len;
    const nx = -tz, nz = tx;
    const yaw = Math.atan2(tx, tz);
    const steps = Math.max(2, Math.floor(len / 4.2));
    for (let k = 0; k < steps; k++) {
      const u = (k + 0.5) / steps;
      const sx = ax + (bx - ax) * u;
      const sz = az + (bz - az) * u;
      const sy = terrainY(sx, sz);

      // Broad cobbled stone step flush to terrain
      const step = prep(new THREE.BoxGeometry(4.2, 0.36, 1.35, 1, 1, 1));
      lumpy(step, 0.06, 2.1, rng() * 60);
      step.rotateY(yaw);
      step.translate(sx, sy + 0.04, sz);
      carve(step, {
        col: (px, py, pz) => {
          const n = 0.68 + 0.38 * fbm2(px * 1.4, pz * 1.4, 2);
          return [0.16 * n, 0.175 * n, 0.185 * n];
        },
        moss: 0.42,
        ao: 0.85,
      });
      parts.push(step);

      // Retaining stone curb on downhill outer side every ~8 m
      if (k % 2 === 0) {
        const yL = terrainY(sx + nx * 4.5, sz + nz * 4.5);
        const yR = terrainY(sx - nx * 4.5, sz - nz * 4.5);
        const side = yL < yR ? 1 : -1;
        const wx = sx + nx * side * 3.8;
        const wz = sz + nz * side * 3.8;
        const wy = terrainY(wx, wz);
        const curb = prep(new THREE.BoxGeometry(0.95, 1.5, 2.4, 1, 2, 1));
        lumpy(curb, 0.14, 1.6, rng() * 88);
        curb.rotateY(yaw);
        curb.translate(wx, wy + 0.35, wz);
        carve(curb, {
          col: () => [0.12, 0.14, 0.16],
          moss: (px, py, pz, cnx, cny) => (cny > 0.4 ? 0.72 : 0.25),
          ao: 0.72,
        });
        parts.push(curb);
      }
    }
  }

  // Scenic overlook stone parapet + standing beacon pillars at Mountain Overlook (-162, -168)
  const ov = POIS.mountainOverlook;
  const oy = terrainY(ov.x, ov.z);
  for (let i = 0; i < 6; i++) {
    const a = -0.3 + (i / 5) * 1.55; // facing SE toward Grand Waterfall & valley!
    const px = ov.x + Math.cos(a) * 8.2;
    const pz = ov.z + Math.sin(a) * 8.2;
    const post = prep(new THREE.BoxGeometry(1.1, i === 0 || i === 5 ? 2.4 : 0.9, 1.1, 1, 2, 1));
    lumpy(post, 0.08, 1.9, rng() * 55);
    post.rotateY(-a);
    post.translate(px, oy + (i === 0 || i === 5 ? 1.1 : 0.4), pz);
    carve(post, {
      col: () => [0.17, 0.19, 0.22],
      moss: 0.55,
      ao: 0.8,
    });
    parts.push(post);
    if (colliders && (i === 0 || i === 5)) colliders.add(px, pz, 0.6, 'stone');
  }

  // Occasional mossy cliff boulders perched on the overlook lip
  for (let i = 0; i < 4; i++) {
    const a = i * (TAU / 4) + 0.4;
    const bx = ov.x + Math.cos(a) * 11.5;
    const bz = ov.z + Math.sin(a) * 11.5;
    const b = prep(new THREE.IcosahedronGeometry(range(rng, 0.9, 1.4), 1));
    lumpy(b, 0.3, 1.5, rng() * 70);
    b.scale(1.2, 0.72, 1.0);
    b.translate(bx, terrainY(bx, bz) + 0.25, bz);
    carve(b, {
      col: () => [0.11, 0.13, 0.15],
      moss: (px, py, pz, cnx, cny) => (cny > 0.35 ? 0.78 : 0.2),
      ao: 0.7,
    });
    parts.push(b);
  }

  return parts;
}
