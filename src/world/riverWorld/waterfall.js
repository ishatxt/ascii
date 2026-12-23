import * as THREE from 'three';
import { COMMON_GLSL } from '../../render/shaderLib.js';
import { gis } from '../../render/glyphs.js';
import { mulberry32, range, fbm2 } from '../../core/rng.js';
import { TAU } from '../../core/math.js';
import { prep, lumpy, carve } from '../forest.js';
import { POIS, WATER_SURFACE_Y, inHiddenGrotto, terrainY } from './terrain.js';

// Twin-Tier Grand Waterfall (45 m mossy cliff drop), 2 smaller jungle cascades, churning foam/mist,
// glistening darkened cave vault, walkable/rideable Secret Hidden Grotto, and the glowing Cascade
// Rune Shrine granting the "Veil of the Cascade  DMG +20% · SPD +12%" combat buff.

const CASCADE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vW;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CASCADE_FRAG = /* glsl */ `
  ${COMMON_GLSL}
  uniform vec4 uFallG;   // vertical rushing curtain glyphs: | ¦ : ║
  uniform vec4 uFoamG;   // churning foam / mist glyphs: ░ ▒ ▓ ≈
  uniform float uSpeed;
  uniform float uOpacity;
  uniform float uTint;   // 0 cyan-jade grand fall, 1 mossy emerald cascade
  varying vec2 vUv;
  varying vec3 vW;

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
    // Vertical falling curtain coordinates scrolling rapidly downward
    float t = uTime * uSpeed;
    vec2 fp = vec2(vUv.x * 26.0, vUv.y * 22.0 + t * 8.5);
    vec2 cell = floor(fp);
    vec2 f = fract(fp);
    float h = hash12(cell);
    float var = floor(fract(h * 13.7) * 4.0);

    // Multi-stream curtain breakup so players glimpse the secret grotto cave mouth shimmering behind
    float stream = 0.55 + 0.45 * sin(vUv.x * 19.0 + vnoise(vec2(vUv.x * 6.0, t * 1.4)) * 2.5);
    float sheet = vnoise(vec2(vUv.x * 9.0, vUv.y * 5.0 + t * 4.2));
    float edgeFade = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
    float topFoam = smoothstep(0.82, 0.99, vUv.y);
    float botFoam = 1.0 - smoothstep(0.0, 0.22, vUv.y);
    float foamK = clamp(topFoam * 0.9 + botFoam * 1.15 + smoothstep(0.68, 0.94, sheet) * 0.45, 0.0, 1.0);

    float idx = foamK > 0.52 ? g4(uFoamG, var) : g4(uFallG, var);
    float m = glyphGrad(idx, f, dFdx(fp), dFdy(fp));
    float alpha = m * edgeFade * (0.45 + 0.55 * stream) * uOpacity;
    if (alpha < 0.08) discard;

    vec3 deepCyan = mix(vec3(0.06, 0.34, 0.42), vec3(0.05, 0.28, 0.26), uTint);
    vec3 brightFoam = mix(vec3(0.76, 0.95, 0.98), vec3(0.64, 0.88, 0.82), uTint);
    vec3 baseCol = mix(deepCyan, brightFoam, clamp(foamK * 0.82 + sheet * 0.32, 0.0, 1.0));
    vec3 L = ambientAt(vec3(0.0, 0.5, 0.8)) * 1.4 + uMoonColor * 0.85 + vec3(0.18, 0.36, 0.40);
    vec3 col = baseCol * L * (0.75 + 0.55 * foamK);
    col = applyFog(col, vW);
    gl_FragColor = vec4(col, 0.0);
  }
`;

const SHRINE_VERT = /* glsl */ `
  varying vec3 vW;
  varying vec3 vN;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SHRINE_FRAG = /* glsl */ `
  ${COMMON_GLSL}
  varying vec3 vW;
  varying vec3 vN;
  void main() {
    float pulse = 0.72 + 0.28 * sin(uTime * 2.8 + vW.y * 2.4);
    float rim = 1.0 - max(dot(normalize(vN), normalize(uCamPos - vW)), 0.0);
    vec3 col = mix(vec3(0.12, 0.78, 0.92), vec3(0.56, 1.0, 0.94), rim) * (1.25 + 0.85 * pulse);
    col = applyFog(col, vW);
    gl_FragColor = vec4(col, 0.0);
  }
`;

function createCascadeCurtain(U, width, height, { speed = 1.0, opacity = 1.0, tint = 0.0 } = {}) {
  const geo = new THREE.PlaneGeometry(width, height, 18, 12);
  // Subtle forward bow so water arcs naturally away from the cliff face
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = p.getY(i) / height + 0.5; // 0 bottom .. 1 top
    const bow = Math.sin(v * Math.PI * 0.85) * Math.min(3.4, height * 0.14) + (1 - v) * 2.2;
    p.setZ(i, bow);
  }
  geo.computeVertexNormals();
  const fallG = gis('|¦:║');
  const foamG = gis('░▒▓≈');
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uMoonDir: U.uMoonDir, uMoonColor: U.uMoonColor, uAmbient: U.uAmbient,
      uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar, uFocus: U.uFocus,
      uCamPos: U.uCamPos, uPLPos: U.uPLPos, uPLCol: U.uPLCol, uPLRad: U.uPLRad,
      uShadowMap: U.uShadowMap, uShadowMatrix: U.uShadowMatrix, uShadowTexel: U.uShadowTexel,
      uGlyphAtlas: U.uGlyphAtlas, uScorch: U.uScorch, uScorchBounds: U.uScorchBounds,
      uFallG: { value: new THREE.Vector4(fallG[0], fallG[1], fallG[2], fallG[3]) },
      uFoamG: { value: new THREE.Vector4(foamG[0], foamG[1], foamG[2], foamG[3]) },
      uSpeed: { value: speed },
      uOpacity: { value: opacity },
      uTint: { value: tint },
    },
    vertexShader: CASCADE_VERT,
    fragmentShader: CASCADE_FRAG,
    blending: THREE.NoBlending,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geo, mat);
}

export function createWaterfallsAndGrotto(U, colliders, { stoneMaterial, water } = {}) {
  const group = new THREE.Group();
  group.name = 'pilgrimageWaterfalls';
  const rng = mulberry32(0x7a7e1fa1);
  const disposables = [];
  const track = (m) => {
    if (m?.geometry) disposables.push(m.geometry);
    if (m?.material) disposables.push(m.material);
    return m;
  };

  // --- 1. Twin-Tier Grand Waterfall facing SE (from upper spring 45m -> mid ledge 23m -> plunge basin 0m) ---
  const wfYaw = Math.PI * 0.25; // normal points (+1, 0, +1) SE
  // Upper tier (45 m -> 23 m)
  const upperFall = track(createCascadeCurtain(U, 15.5, 22.5, { speed: 1.05, opacity: 1.0, tint: 0.0 }));
  upperFall.position.set(-125.5, 34.0, -125.5);
  upperFall.rotation.y = wfYaw;
  upperFall.name = 'grandWaterfallUpper';
  group.add(upperFall);

  // Lower main wide curtain (23 m -> 0 m) — slightly split center to frame the walkable grotto gap!
  const lowerFallL = track(createCascadeCurtain(U, 9.5, 23.8, { speed: 1.25, opacity: 0.96, tint: 0.0 }));
  lowerFallL.position.set(-112.5, 11.9, -104.5);
  lowerFallL.rotation.y = wfYaw;
  lowerFallL.name = 'grandWaterfallLowerLeft';
  group.add(lowerFallL);

  const lowerFallR = track(createCascadeCurtain(U, 9.5, 23.8, { speed: 1.18, opacity: 0.96, tint: 0.0 }));
  lowerFallR.position.set(-104.5, 11.9, -112.5);
  lowerFallR.rotation.y = wfYaw;
  lowerFallR.name = 'grandWaterfallLowerRight';
  group.add(lowerFallR);

  // Thin shimmering veil directly across the cave entrance so walking in feels magical
  const veil = track(createCascadeCurtain(U, 7.6, 22.0, { speed: 1.35, opacity: 0.52, tint: 0.0 }));
  veil.position.set(-107.6, 11.0, -107.6);
  veil.rotation.y = wfYaw;
  veil.name = 'grandWaterfallVeil';
  group.add(veil);

  // Plunge mist / churning foam rings seated on the plunge basin water
  const foamRingGeo = new THREE.RingGeometry(2.0, 9.8, 28);
  foamRingGeo.rotateX(-Math.PI / 2);
  const foamMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar, uFocus: U.uFocus,
      uGlyphAtlas: U.uGlyphAtlas,
      uFoamG: { value: new THREE.Vector4(...gis('≈~░▒')) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      void main() { vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }
    `,
    fragmentShader: /* glsl */ `
      ${COMMON_GLSL}
      uniform vec4 uFoamG; varying vec2 vUv; varying vec3 vW;
      void main() {
        vec2 gp = vec2(vW.x, -vW.z) / 0.34;
        float r = length(vW.xz - vec2(${POIS.grandWaterfall.x.toFixed(1)}, ${POIS.grandWaterfall.z.toFixed(1)}));
        float wave = 0.5 + 0.5 * sin(r * 2.1 - uTime * 3.8);
        float m = glyphGrad(uFoamG.x, fract(gp), dFdx(gp), dFdy(gp));
        float k = smoothstep(0.25, 0.92, wave) * (1.0 - smoothstep(4.5, 11.5, r)) * m;
        if (k < 0.14) discard;
        vec3 col = mix(vec3(0.24, 0.68, 0.72), vec3(0.84, 0.96, 0.98), wave);
        gl_FragColor = vec4(applyFog(col, vW), 0.0);
      }
    `,
    blending: THREE.NoBlending,
  });
  const foamRing = track(new THREE.Mesh(foamRingGeo, foamMat));
  foamRing.position.set(-104.5, WATER_SURFACE_Y + 0.06, -104.5);
  group.add(foamRing);

  // --- 2. Two smaller secondary jungle cascades ---
  const wc = POIS.westCascade;
  const westFall = track(createCascadeCurtain(U, 6.4, wc.topY + 0.6, { speed: 1.08, opacity: 0.95, tint: 0.6 }));
  westFall.position.set(wc.x + 2.2, wc.topY * 0.5, wc.z);
  westFall.rotation.y = Math.PI * 0.48;
  westFall.name = 'westJungleCascade';
  group.add(westFall);

  const ec = POIS.eastCascade;
  const eastFall = track(createCascadeCurtain(U, 5.8, ec.topY + 0.6, { speed: 1.02, opacity: 0.95, tint: 0.45 }));
  eastFall.position.set(ec.x, ec.topY * 0.5, ec.z + 2.4);
  eastFall.rotation.y = 0.08;
  eastFall.name = 'eastRavineCascade';
  group.add(eastFall);

  // --- 3. Secret Cave / Hidden Grotto vault enclosing (-115, -115) behind the waterfall ---
  const grotto = POIS.hiddenGrotto;
  const vaultGeos = [];
  // Semi-spherical rock canopy arching OVER the walkable floor so the cave looks carved deep inside the cliff
  for (let i = 0; i < 16; i++) {
    const a = -0.35 + (i / 15) * (Math.PI * 1.48); // leave SE mouth wide open behind the veil!
    const rad = grotto.r + range(rng, 0.5, 2.5);
    const rx = grotto.x - Math.cos(a) * rad * 0.95;
    const rz = grotto.z - Math.sin(a) * rad * 0.95;
    const b = prep(new THREE.BoxGeometry(7.2, 13.5, 6.0, 2, 3, 2));
    lumpy(b, 0.85, 0.72, rng() * 99);
    b.rotateY(-a);
    b.translate(rx, 6.2, rz);
    carve(b, {
      col: (px, py, pz) => {
        const n = 0.45 + 0.42 * fbm2(px * 0.5, pz * 0.5 + py * 0.6, 2);
        return [0.025 * n, 0.048 * n, 0.058 * n];
      },
      moss: (px, py, pz, nx, ny) => (ny > 0.3 ? 0.75 : 0.16),
      ao: 0.42,
    });
    vaultGeos.push(b);
  }
  // Overhead rock ceiling slab tying grotto into the 23 m mid-tier cliff ledge
  const roof = prep(new THREE.CylinderGeometry(grotto.r + 3.2, grotto.r + 4.8, 9.0, 12, 2));
  lumpy(roof, 0.9, 0.65, rng() * 99);
  roof.translate(grotto.x - 1.5, 16.5, grotto.z - 1.5);
  carve(roof, {
    col: () => [0.022, 0.036, 0.044],
    moss: (px, py, pz, nx, ny) => (ny > 0.4 ? 0.85 : 0.18),
    ao: 0.38,
  });
  vaultGeos.push(roof);

  // Merge cave vault with shared stone material (or fallback)
  if (stoneMaterial) {
    for (const g of vaultGeos) {
      const m = new THREE.Mesh(g, stoneMaterial);
      disposables.push(g);
      group.add(m);
    }
  }

  // --- 4. Glowing Cascade Rune Shrine + crystals inside the Hidden Grotto ---
  const shrine = POIS.grottoShrine;
  const sy = terrainY(shrine.x, shrine.z);
  const shrineMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar,
      uFocus: U.uFocus, uCamPos: U.uCamPos,
    },
    vertexShader: SHRINE_VERT,
    fragmentShader: SHRINE_FRAG,
    blending: THREE.NoBlending,
  });
  disposables.push(shrineMat);

  const plinthGeo = new THREE.CylinderGeometry(1.1, 1.55, 1.0, 7);
  const plinth = new THREE.Mesh(plinthGeo, stoneMaterial ?? shrineMat);
  plinth.position.set(shrine.x, sy + 0.5, shrine.z);
  disposables.push(plinthGeo);
  group.add(plinth);
  if (colliders) colliders.add(shrine.x, shrine.z, 1.25, 'stone');

  const crystalGeo = new THREE.OctahedronGeometry(0.72, 0);
  crystalGeo.scale(0.65, 1.95, 0.65);
  const crystal = new THREE.Mesh(crystalGeo, shrineMat);
  crystal.position.set(shrine.x, sy + 2.65, shrine.z);
  crystal.name = 'grottoRuneShrine';
  disposables.push(crystalGeo);
  group.add(crystal);

  // Surrounding bioluminescent crystal shards in the grotto
  const shardGeo = new THREE.ConeGeometry(0.24, 1.35, 5);
  disposables.push(shardGeo);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.25;
    const rad = 3.2 + (i % 3) * 2.1;
    const sx = grotto.x + Math.cos(a) * rad;
    const sz = grotto.z + Math.sin(a) * rad;
    const sh = new THREE.Mesh(shardGeo, shrineMat);
    sh.position.set(sx, terrainY(sx, sz) + 0.52, sz);
    sh.rotation.set(range(rng, -0.25, 0.25), rng() * TAU, range(rng, -0.25, 0.25));
    sh.scale.setScalar(range(rng, 0.7, 1.45));
    group.add(sh);
  }

  // Point light illuminating the secret grotto shrine
  const shrineLight = {
    x: shrine.x, y: sy + 2.8, z: shrine.z,
    color: [0.18, 0.92, 1.15], intensity: 3.4, radius: 18, flicker: 0.14,
  };

  let mistAcc = 0;
  let dropAcc = 0;
  let t = 0;
  const BUFF_LABEL = 'Veil of the Cascade  DMG +20% · SPD +12%';

  return {
    group,
    light: shrineLight,
    buffLabel: BUFF_LABEL,
    update(dt, game) {
      if (!(dt > 0) || !Number.isFinite(dt)) return;
      t += dt;
      // Rotate & bob the glowing shrine crystal
      crystal.rotation.y += dt * 0.75;
      crystal.position.y = sy + 2.65 + Math.sin(t * 2.2) * 0.22;

      const fxA = game?.fx?.add;
      const fxB = game?.fx?.alpha;
      const focus = game?.U?.uFocus?.value;
      const wf = POIS.grandWaterfall;

      // Waterfall plunge mist + splash droplets + live ripple triggers
      if (focus && fxA && fxB) {
        const dWf = Math.hypot(focus.x - wf.x, focus.z - wf.z);
        if (dWf < 115) {
          mistAcc = Math.min(mistAcc + dt * (dWf < 55 ? 10 : 4.5), 4);
          while (mistAcc >= 1) {
            mistAcc -= 1;
            const spread = (Math.random() - 0.5) * 17.0;
            fxA.spawn({
              x: -105.0 + spread * 0.7,
              y: WATER_SURFACE_Y + 0.6 + Math.random() * 2.8,
              z: -105.0 - spread * 0.7,
              vx: 0.9 + (Math.random() - 0.5) * 1.4,
              vy: 0.8 + Math.random() * 1.1,
              vz: 0.9 + (Math.random() - 0.5) * 1.4,
              life: 3.6 + Math.random() * 2.0,
              size: 2.2 + Math.random() * 1.8, sizeEnd: 4.8,
              glyph: '~░▒',
              color: [0.36, 0.72, 0.78],
              alpha: 0.16, alphaEnd: 0,
            });
          }
          dropAcc = Math.min(dropAcc + dt * 5.0, 3);
          while (dropAcc >= 1) {
            dropAcc -= 1;
            const rx = -103.5 + (Math.random() - 0.5) * 13.0;
            const rz = -103.5 + (Math.random() - 0.5) * 13.0;
            water?.addRipple?.(rx, rz, 0.85);
            fxA.spawn({
              x: rx, y: WATER_SURFACE_Y + 0.2, z: rz,
              vx: (Math.random() - 0.5) * 2.6, vy: 1.8 + Math.random() * 2.2, vz: (Math.random() - 0.5) * 2.6,
              life: 0.65, size: 0.15, sizeEnd: 0.04, glyph: "·°*'",
              color: [0.76, 0.96, 1.0], alpha: 0.78, alphaEnd: 0,
            });
          }
        }
        // Subtle glowing cyan rune motes inside the Hidden Grotto
        if (inHiddenGrotto(focus.x, focus.z) && Math.random() < dt * 16) {
          fxA.spawn({
            x: shrine.x + (Math.random() - 0.5) * 6.5,
            y: sy + 0.8 + Math.random() * 3.8,
            z: shrine.z + (Math.random() - 0.5) * 6.5,
            vx: (Math.random() - 0.5) * 0.4, vy: 0.4 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 0.4,
            life: 2.0 + Math.random(), size: 0.14, sizeEnd: 0.05, glyph: '*·°+',
            color: [0.22, 0.96, 1.15], alpha: 0.86, alphaEnd: 0,
          });
        }
      }

      // Grant Hidden Grotto Rune Shrine combat buff when hero enters/touches the shrine
      const p = game?.player;
      if (p?.position && p.alive !== false) {
        const dShrine = Math.hypot(p.position.x - shrine.x, p.position.z - shrine.z);
        if (dShrine < 5.5) {
          if (!(p._cascadeBuff > 2)) {
            game.hud?.log?.('Cascade Rune Shrine attuned: Veil of the Cascade (DMG +20%, SPD +12%)', 'system');
          }
          p._cascadeBuff = 90.0;
        } else if (p._cascadeBuff > 0) {
          p._cascadeBuff = Math.max(0, p._cascadeBuff - dt);
        }
        if (p._cascadeBuff > 0) {
          p.damageMul = 1.20;
          p.speedBuffMul = 1.12;
          if (!game.activeBuff || game.activeBuff === BUFF_LABEL) {
            game.activeBuff = BUFF_LABEL;
          }
        } else {
          if (p.damageMul === 1.20) p.damageMul = 1.0;
          if (p.speedBuffMul === 1.12) p.speedBuffMul = 1.0;
          if (game.activeBuff === BUFF_LABEL) game.activeBuff = null;
        }
      }
    },
    dispose() {
      for (const d of disposables) d?.dispose?.();
      disposables.length = 0;
    },
  };
}
