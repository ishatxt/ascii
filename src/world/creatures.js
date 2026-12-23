import * as THREE from 'three';
import { COMMON_GLSL } from '../render/shaderLib.js';
import { mulberry32, range } from '../core/rng.js';
import { TAU } from '../core/math.js';
import {
  POIS, WATER_SURFACE_Y, terrainY, rawWaterDepth,
} from './riverWorld/terrain.js';

// Living wildlife ecosystem for `i++` (Duskmere Vale), built with GPU InstancedMesh + distance culling:
//   - Soaring mountain hawks / ravens circling peaks & Grand Waterfall
//   - Startled perched crows bursting upward when player/horse nears
//   - Roaming herds of woodland stags/deer (graze / drink / gently flee)
//   - Emerald jungle serpents slithering across mossy jungle floors
//   - Darting foxes / rabbits along clearings & switchback trails
//   - Schooling river fish / koi swimming beneath translucent shallow water (flee wading)
//   - Pond frogs leaping into water and calling water.addRipple(x, z, strength)

const CREATURE_VERT = /* glsl */ `
  varying vec3 vW;
  varying vec3 vN;
  varying vec3 vC;
  void main() {
    #ifdef USE_INSTANCING_COLOR
      vC = instanceColor;
    #else
      vC = vec3(0.75, 0.72, 0.62);
    #endif
    vec4 wp = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      wp = instanceMatrix * wp;
      n = mat3(instanceMatrix) * n;
    #endif
    wp = modelMatrix * wp;
    vW = wp.xyz;
    vN = normalize(mat3(modelMatrix) * n);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CREATURE_FRAG = /* glsl */ `
  ${COMMON_GLSL}
  varying vec3 vW;
  varying vec3 vN;
  varying vec3 vC;
  void main() {
    vec3 N = normalize(vN);
    float ndl = max(dot(N, normalize(uMoonDir)) * 0.55 + 0.45, 0.0);
    vec3 L = ambientAt(N) * 1.35 + uMoonColor * ndl * 0.95 + pointLights(vW, N, 0.8);
    vec3 col = applyFog(vC * L, vW);
    gl_FragColor = vec4(col, 0.0);
  }
`;

function makeCreatureMat(U) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uMoonDir: U.uMoonDir, uMoonColor: U.uMoonColor, uAmbient: U.uAmbient,
      uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar, uFocus: U.uFocus,
      uCamPos: U.uCamPos, uPLPos: U.uPLPos, uPLCol: U.uPLCol, uPLRad: U.uPLRad,
      uShadowMap: U.uShadowMap, uShadowMatrix: U.uShadowMatrix, uShadowTexel: U.uShadowTexel,
      uScorch: U.uScorch, uScorchBounds: U.uScorchBounds,
    },
    vertexShader: CREATURE_VERT,
    fragmentShader: CREATURE_FRAG,
    blending: THREE.NoBlending,
    side: THREE.DoubleSide,
  });
}

function makeBirdGeo() {
  const g = new THREE.BufferGeometry();
  const verts = new Float32Array([
    0, 0, 0.35, -0.78, 0.14, -0.18, 0, 0, -0.25,
    0, 0, 0.35, 0, 0, -0.25, 0.78, 0.14, -0.18,
  ]);
  g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  g.computeVertexNormals();
  return g;
}

function makeFishGeo() {
  const g = new THREE.ConeGeometry(0.11, 0.52, 5);
  g.rotateX(Math.PI / 2);
  g.scale(0.65, 1.0, 1.0);
  return g;
}

function makeStagGeo() {
  const g = new THREE.BoxGeometry(0.46, 0.52, 1.05);
  g.translate(0, 0.72, 0);
  return g;
}

function makeSmallGeo() {
  const g = new THREE.SphereGeometry(0.18, 6, 5);
  g.scale(1.0, 0.78, 1.35);
  g.translate(0, 0.14, 0);
  return g;
}

export function createWildlife(U, { water } = {}) {
  const group = new THREE.Group();
  group.name = 'pilgrimageWildlife';
  const rng = mulberry32(0xc4ea701e);
  const mat = makeCreatureMat(U);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const disposables = [mat];

  // --- 1. Soaring mountain hawks / ravens ---
  const hawks = [];
  for (let i = 0; i < 16; i++) {
    const aroundWf = i < 8;
    const cx = aroundWf ? POIS.grandWaterfall.x : POIS.mountainOverlook.x + range(rng, -50, 90);
    const cz = aroundWf ? POIS.grandWaterfall.z : POIS.mountainOverlook.z + range(rng, -20, 120);
    hawks.push({
      cx, cz, r: range(rng, 22, 52), y: (aroundWf ? 32 : 54) + range(rng, 4, 24),
      a: rng() * TAU, sp: range(rng, 0.18, 0.32) * (i % 2 ? 1 : -1), ph: rng() * TAU,
    });
  }
  const hawkGeo = makeBirdGeo();
  const hawkIM = new THREE.InstancedMesh(hawkGeo, mat, hawks.length);
  hawkIM.frustumCulled = false;
  color.setRGB(0.08, 0.09, 0.11);
  for (let i = 0; i < hawks.length; i++) hawkIM.setColorAt(i, color);
  group.add(hawkIM);
  disposables.push(hawkGeo);

  // --- 2. Startled perched crows ---
  const crows = [];
  for (let i = 0; i < 20; i++) {
    const x = range(rng, -190, 150), z = range(rng, -160, 150);
    const y = terrainY(x, z);
    crows.push({ x, y, z, hx: x, hy: y, hz: z, state: 'perched', vx: 0, vy: 0, vz: 0, t: 0 });
  }
  const crowGeo = makeBirdGeo();
  const crowIM = new THREE.InstancedMesh(crowGeo, mat, crows.length);
  crowIM.frustumCulled = false;
  color.setRGB(0.05, 0.06, 0.08);
  for (let i = 0; i < crows.length; i++) crowIM.setColorAt(i, color);
  group.add(crowIM);
  disposables.push(crowGeo);

  // --- 3. Roaming woodland stags / deer (5 herds, 22 total) ---
  const stags = [];
  const herdCenters = [
    [-112, 48], [-48, 8], [88, -110], [164, -104], [-146, 118],
  ];
  for (const [hx, hz] of herdCenters) {
    const n = 4 + Math.floor(rng() * 2);
    for (let k = 0; k < n; k++) {
      const x = hx + range(rng, -10, 10);
      const z = hz + range(rng, -10, 10);
      stags.push({ x, z, hx, hz, yaw: rng() * TAU, a: rng() * TAU, fleeing: 0 });
    }
  }
  const stagGeo = makeStagGeo();
  const stagIM = new THREE.InstancedMesh(stagGeo, mat, stags.length);
  stagIM.frustumCulled = false;
  for (let i = 0; i < stags.length; i++) {
    color.setRGB(range(rng, 0.28, 0.42), range(rng, 0.19, 0.28), range(rng, 0.11, 0.16));
    stagIM.setColorAt(i, color);
  }
  group.add(stagIM);
  disposables.push(stagGeo);

  // --- 4. Schooling river fish / koi beneath translucent water ---
  const fish = [];
  for (let i = 0; i < 42; i++) {
    const inLake = i < 26;
    const cx = inLake ? POIS.mirrorLake.x : POIS.plungeBasin.x;
    const cz = inLake ? POIS.mirrorLake.z : POIS.plungeBasin.z;
    const maxR = inLake ? POIS.mirrorLake.r - 4 : POIS.plungeBasin.r - 5;
    const a = rng() * TAU;
    const r = range(rng, 4, maxR);
    fish.push({
      x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, cx, cz, r, a,
      sp: range(rng, 0.35, 0.65) * (i % 2 ? 1 : -1), ph: rng() * TAU,
      fleeX: 0, fleeZ: 0,
    });
  }
  const fishGeo = makeFishGeo();
  const fishIM = new THREE.InstancedMesh(fishGeo, mat, fish.length);
  fishIM.frustumCulled = false;
  for (let i = 0; i < fish.length; i++) {
    if (i % 3 === 0) color.setRGB(0.95, 0.48, 0.12);
    else if (i % 3 === 1) color.setRGB(0.98, 0.88, 0.62);
    else color.setRGB(0.45, 0.82, 0.78);
    fishIM.setColorAt(i, color);
  }
  group.add(fishIM);
  disposables.push(fishGeo);

  // --- 5. Pond frogs (leap into water & call water.addRipple!), jungle serpents, foxes/rabbits ---
  const critters = [];
  // Frogs around Mirror Lake & Plunge Basin rim
  for (let i = 0; i < 16; i++) {
    const ml = i < 10 ? POIS.mirrorLake : POIS.plungeBasin;
    const a = (i / 10) * TAU + rng() * 0.4;
    const x = ml.x + Math.cos(a) * (ml.r - 0.5);
    const z = ml.z + Math.sin(a) * (ml.r - 0.5);
    critters.push({ kind: 'frog', x, z, hx: x, hz: z, yaw: -a, hopT: rng() * 4, y: 0, hopping: false });
  }
  // Emerald jungle serpents & foxes/rabbits
  for (let i = 0; i < 14; i++) {
    const x = POIS.emeraldJungle.x + range(rng, -68, 68);
    const z = POIS.emeraldJungle.z + range(rng, -68, 68);
    critters.push({
      kind: i < 7 ? 'serpent' : 'fox',
      x, z, hx: x, hz: z, yaw: rng() * TAU, hopT: rng() * 5, y: 0, hopping: false,
    });
  }
  const critGeo = makeSmallGeo();
  const critIM = new THREE.InstancedMesh(critGeo, mat, critters.length);
  critIM.frustumCulled = false;
  for (let i = 0; i < critters.length; i++) {
    const k = critters[i].kind;
    if (k === 'frog') color.setRGB(0.16, 0.52, 0.24);
    else if (k === 'serpent') color.setRGB(0.08, 0.46, 0.26);
    else color.setRGB(0.72, 0.34, 0.14);
    critIM.setColorAt(i, color);
  }
  group.add(critIM);
  disposables.push(critGeo);

  let t = 0;
  return {
    group,
    counts: { hawks: hawks.length, crows: crows.length, stags: stags.length, fish: fish.length, critters: critters.length },
    update(dt, game) {
      if (!(dt > 0) || !Number.isFinite(dt)) return;
      t += dt;
      const pp = game?.player?.position ?? null;

      // 1. Hawks soaring
      for (let i = 0; i < hawks.length; i++) {
        const h = hawks[i];
        h.a += dt * h.sp;
        const x = h.cx + Math.cos(h.a) * h.r;
        const z = h.cz + Math.sin(h.a) * h.r;
        const y = h.y + Math.sin(t * 0.7 + h.ph) * 2.4;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0.08, -h.a + (h.sp > 0 ? 0 : Math.PI), Math.sin(t * 3.8 + h.ph) * 0.28);
        dummy.scale.setScalar(1.45);
        dummy.updateMatrix();
        hawkIM.setMatrixAt(i, dummy.matrix);
      }
      hawkIM.instanceMatrix.needsUpdate = true;

      // 2. Crows perched until startled
      for (let i = 0; i < crows.length; i++) {
        const c = crows[i];
        const dist = pp ? Math.hypot(pp.x - c.x, pp.z - c.z) : 999;
        if (c.state === 'perched' && dist < 13) {
          c.state = 'fly';
          c.vx = (c.x - pp.x) / Math.max(dist, 0.5) * 6.5 + range(rng, -2, 2);
          c.vy = 6.2 + rng() * 3.0;
          c.vz = (c.z - pp.z) / Math.max(dist, 0.5) * 6.5 + range(rng, -2, 2);
          c.t = 0;
        }
        if (c.state === 'fly') {
          c.t += dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.z += c.vz * dt;
          if (c.t > 5.5) { c.state = 'perched'; c.x = c.hx; c.y = c.hy; c.z = c.hz; }
        }
        dummy.position.set(c.x, c.y + 0.15, c.z);
        dummy.rotation.set(0, Math.atan2(c.vx, c.vz), c.state === 'fly' ? Math.sin(t * 14 + i) * 0.55 : 0);
        dummy.scale.setScalar(c.state === 'fly' ? 0.92 : 0.68);
        dummy.updateMatrix();
        crowIM.setMatrixAt(i, dummy.matrix);
      }
      crowIM.instanceMatrix.needsUpdate = true;

      // 3. Woodland stags grazing / gently fleeing player
      for (let i = 0; i < stags.length; i++) {
        const s = stags[i];
        const dist = pp ? Math.hypot(pp.x - s.x, pp.z - s.z) : 999;
        if (dist < 16) {
          s.fleeing = 3.2;
          const dx = (s.x - pp.x) / Math.max(dist, 0.5);
          const dz = (s.z - pp.z) / Math.max(dist, 0.5);
          s.x += dx * 4.8 * dt;
          s.z += dz * 4.8 * dt;
          s.yaw = Math.atan2(dx, dz);
        } else {
          if (s.fleeing > 0) s.fleeing -= dt;
          s.a += dt * 0.14;
          const tx = s.hx + Math.cos(s.a) * 8.5;
          const tz = s.hz + Math.sin(s.a * 0.8) * 8.5;
          const pdx = tx - s.x, pdz = tz - s.z;
          const pd = Math.hypot(pdx, pdz) || 1;
          if (pd > 0.5 && rawWaterDepth(tx, tz) <= 0.25) {
            s.x += (pdx / pd) * 1.15 * dt;
            s.z += (pdz / pd) * 1.15 * dt;
            s.yaw = Math.atan2(pdx, pdz);
          }
        }
        const y = terrainY(s.x, s.z);
        dummy.position.set(s.x, y + (s.fleeing > 0 ? Math.abs(Math.sin(t * 10 + i)) * 0.32 : 0), s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.setScalar(1.0);
        dummy.updateMatrix();
        stagIM.setMatrixAt(i, dummy.matrix);
      }
      stagIM.instanceMatrix.needsUpdate = true;

      // 4. Schooling river fish / koi (flee wading player!)
      for (let i = 0; i < fish.length; i++) {
        const f = fish[i];
        f.a += dt * (f.sp / Math.max(3, f.r));
        let tx = f.cx + Math.cos(f.a) * f.r;
        let tz = f.cz + Math.sin(f.a) * f.r;
        if (pp && Math.hypot(pp.x - f.x, pp.z - f.z) < 7.5 && rawWaterDepth(pp.x, pp.z) > 0.05) {
          const dx = f.x - pp.x, dz = f.z - pp.z;
          const d = Math.hypot(dx, dz) || 1;
          f.fleeX = (dx / d) * 3.8;
          f.fleeZ = (dz / d) * 3.8;
        }
        f.fleeX *= Math.exp(-dt * 2.5);
        f.fleeZ *= Math.exp(-dt * 2.5);
        f.x += (tx - f.x) * Math.min(1, dt * 2.0) + f.fleeX * dt;
        f.z += (tz - f.z) * Math.min(1, dt * 2.0) + f.fleeZ * dt;
        const wd = rawWaterDepth(f.x, f.z);
        const vis = wd > 0.12 ? 1.0 : 0.0;
        dummy.position.set(f.x, WATER_SURFACE_Y - Math.min(0.32, wd * 0.45), f.z);
        dummy.rotation.set(0, f.a + (f.sp > 0 ? 0 : Math.PI) + Math.sin(t * 7 + f.ph) * 0.16, 0);
        dummy.scale.setScalar(vis * (0.8 + (i % 3) * 0.25));
        dummy.updateMatrix();
        fishIM.setMatrixAt(i, dummy.matrix);
      }
      fishIM.instanceMatrix.needsUpdate = true;

      // 5. Pond frogs (leap into water -> ripple ring!), emerald serpents & foxes
      for (let i = 0; i < critters.length; i++) {
        const c = critters[i];
        c.hopT -= dt;
        if (c.kind === 'frog') {
          const nearP = pp && Math.hypot(pp.x - c.x, pp.z - c.z) < 6.5;
          if (!c.hopping && (nearP || c.hopT <= 0)) {
            c.hopping = true;
            c.hopT = 0.65;
            water?.addRipple?.(c.x, c.z, 0.72);
          }
          if (c.hopping) {
            const p = 1 - Math.max(0, c.hopT / 0.65);
            c.y = Math.sin(p * Math.PI) * 0.85;
            if (c.hopT <= 0) {
              c.hopping = false;
              c.y = 0;
              c.hopT = 2.8 + rng() * 3.5;
              water?.addRipple?.(c.x, c.z, 0.92);
            }
          }
          dummy.position.set(c.x, Math.max(WATER_SURFACE_Y, terrainY(c.x, c.z)) + c.y, c.z);
          dummy.scale.setScalar(0.85);
        } else if (c.kind === 'serpent') {
          const a = t * 0.55 + i;
          c.x = c.hx + Math.sin(a) * 3.2;
          c.z = c.hz + Math.cos(a * 0.7) * 3.2;
          dummy.position.set(c.x, terrainY(c.x, c.z) + 0.08, c.z);
          dummy.rotation.set(0, Math.atan2(Math.cos(a), -Math.sin(a * 0.7)), 0);
          dummy.scale.set(0.45, 0.35, 2.2);
        } else {
          const a = t * 0.38 + i * 1.4;
          c.x = c.hx + Math.cos(a) * 6.5;
          c.z = c.hz + Math.sin(a) * 6.5;
          dummy.position.set(c.x, terrainY(c.x, c.z) + 0.14 + Math.abs(Math.sin(t * 7 + i)) * 0.08, c.z);
          dummy.rotation.set(0, -a, 0);
          dummy.scale.set(0.9, 0.9, 1.4);
        }
        dummy.updateMatrix();
        critIM.setMatrixAt(i, dummy.matrix);
      }
      critIM.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const d of disposables) d?.dispose?.();
      disposables.length = 0;
    },
  };
}
