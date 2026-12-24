import * as THREE from 'three';
import { CONFIG } from '../src/core/config.js';
import { clamp, damp, wrapAngle } from '../src/core/math.js';
import { createSharedUniforms } from '../src/render/shaderLib.js';
import { createGlyphAtlas, loadFonts } from '../src/render/glyphs.js';
import { Pipeline, markCaster } from '../src/render/pipeline.js';
import { LightPool } from '../src/render/lights.js';
import { GlyphParticles } from '../src/render/particles.js';
import { FireField } from '../src/render/fireField.js';
import { batchRigid } from '../src/render/rigidBatch.js';
import { buildDrake } from '../src/entities/dragon/model.js';
import { Rig, createPose, resetPose } from '../src/entities/dragon/rig/anim.js';
import { DragonFx } from '../src/entities/dragon/fx.js';
import { SCALE as DRAGON_SCALE } from '../src/entities/dragon/tuning.js';

// Standalone 3D ASCII Dragon Showcase.
// Reuses the exact game drake model, Rig IK, DragonFx flame-breath fire field,
// and ASCII Pipeline against a pure #000000 backdrop with zero game UI.

const HEAT_RISE = { curve: 0.85, on: 14, fade: 5, front: 1, belly: 0.4, low: 0.8 };
const IDLE_TO_AUTO_S = 8.0;
const AUTO_BREATH_PERIOD = 8.0;
const AUTO_BREATH_LEAD = 3.2; // first cinematic burst shortly after opening
const AUTO_BREATH_DUR = 2.5;
const TAP_BREATH_MIN_S = 0.95;
const BREATH_RANGE = 24;
const BREATH_HALF_ANGLE = 0.24;
const BASE_ALT = 3.2;
const MIN_CAM_DIST = 14;
const MAX_CAM_DIST = 54;
const DEFAULT_CAM_DIST = 28;
const DEFAULT_CAM_AZ = 0.72; // heroic 3/4 front-right angle
const DEFAULT_CAM_EL = 0.24;
const FRAME_MAX = 0.05;

const EMBER_HOT = [3.8, 1.9, 0.45];
const EMBER_END = [1.0, 0.12, 0.02];
const WIND_COL = [0.65, 0.72, 0.88];
const WIND_END = [0.16, 0.2, 0.3];

const CONTROL_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyQ', 'KeyE', 'Space', 'KeyF', 'Enter',
]);

async function boot() {
  await loadFonts();

  const canvas = document.getElementById('dragon');
  const hintEl = document.getElementById('hint');
  const modeLabelEl = document.getElementById('modeLabel');

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0x000000, 1);

  const U = createSharedUniforms();
  U.uGlyphAtlas.value = createGlyphAtlas(renderer).texture;

  const scene = new THREE.Scene();
  const fxScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.4, 260);
  const pipeline = new Pipeline(renderer, scene, fxScene, camera, U);

  const game = {
    THREE,
    CONFIG,
    renderer,
    scene,
    fxScene,
    camera,
    pipeline,
    U,
    world: null,
    time: 0,
    lights: new LightPool(U),
    fx: {
      alpha: new GlyphParticles(U, { max: 2500, additive: false }),
      add: new GlyphParticles(U, { max: 5000, additive: true }),
      fire: new FireField(U, { max: 6000 }),
    },
  };

  pipeline.registerParticles(game.fx.alpha);
  pipeline.registerParticles(game.fx.add);
  pipeline.registerFire(game.fx.fire);

  // Studio pure-black lighting: crisp cool-silver rim + subtle ambient so obsidian ASCII scales pop
  const applyShowcaseLighting = () => {
    U.uFogColor.value.setRGB(0, 0, 0);
    U.uFogNear.value = 10000;
    U.uFogFar.value = 20000;
    U.uMoonDir.value.set(-0.55, 0.78, 0.45).normalize();
    U.uMoonColor.value.setRGB(0.68, 0.76, 0.96);
    U.uAmbient.value.setRGB(0.068, 0.076, 0.105);
    if (pipeline.finalMat?.uniforms?.uVignetteDark) {
      pipeline.finalMat.uniforms.uVignetteDark.value = 1.0;
    }
    if (pipeline.finalMat?.uniforms?.uExposure) {
      pipeline.finalMat.uniforms.uExposure.value = 1.28;
    }
    if (pipeline.finalMat?.uniforms?.uBloom) {
      pipeline.finalMat.uniforms.uBloom.value = 0.72;
    }
  };

  pipeline.captureBaseSky();
  pipeline.setRenderPreset('dense');
  applyShowcaseLighting();

  // Ambient subtle warm rim + cool back rim lights following the dragon
  const backRim = game.lights.add({
    x: -10, y: 12, z: -12,
    color: [0.58, 0.7, 1.0],
    intensity: 2.2,
    radius: 36,
    flicker: 0,
  });
  const warmUnder = game.lights.add({
    x: 4, y: -1, z: 5,
    color: [1.0, 0.48, 0.14],
    intensity: 0.75,
    radius: 22,
    flicker: 0.16,
  });

  // Real in-game dragon model, IK rig, and FX
  const scale = DRAGON_SCALE;
  const model = buildDrake(U, {
    name: 'showcaseDragon',
    scale,
    isolateUniforms: true,
  });
  const root = model.root;
  const position = root.position;
  const pose = createPose();

  const dragon = {
    game,
    model,
    position,
    yaw: 0.25,
    scale,
    breathScale: scale * 1.45,
    breathGroundY: -12,
    onStep() {},
    onFlap(amp) {
      if (!(amp > 0.22)) return;
      const sinY = Math.sin(dragon.yaw);
      const cosY = Math.cos(dragon.yaw);
      const cy = position.y + state.alt + 1.8 * scale;
      for (let side = -1; side <= 1; side += 2) {
        const wx = position.x + cosY * side * 6.5 * scale;
        const wz = position.z - sinY * side * 6.5 * scale;
        for (let i = 0; i < 4; i++) {
          game.fx.alpha.spawn({
            x: wx + (Math.random() - 0.5) * 1.8,
            y: cy + (Math.random() - 0.5) * 1.2,
            z: wz + (Math.random() - 0.5) * 1.8,
            vx: -sinY * (2.5 + Math.random() * 2.5),
            vy: -1.8 - Math.random() * 2.2,
            vz: -cosY * (2.5 + Math.random() * 2.5),
            life: 0.45 + Math.random() * 0.25,
            size: 0.24,
            sizeEnd: 0.05,
            color: WIND_COL,
            colorEnd: WIND_END,
            alpha: 0.45,
            alphaEnd: 0,
            glyph: '-=~',
            drag: 1.4,
            stretch: 0.06,
          });
        }
      }
    },
  };

  const rig = new Rig(model, dragon, { scale });
  dragon.rig = rig;
  const fx = new DragonFx(dragon);
  dragon.fx = fx;

  markCaster(root);
  batchRigid(U, root);
  scene.add(root);

  // Showcase flight & interaction state
  const state = {
    mode: 'auto', // 'auto' | 'manual'
    autoLocked: false, // R toggles auto on/off; when on, manual still takes over until idle
    time: 0,
    autoT: 0,
    idleTimer: 0,
    breathTimer: AUTO_BREATH_LEAD,
    autoBreathLeft: 0,
    tapBreathLeft: 0,
    breathing: false,
    // Transform & motion
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    alt: BASE_ALT,
    vAlt: 0,
    speed: 0,
    yaw: 0.25,
    yawRate: 0,
    pitch: 0,
    bank: 0,
    boostT: 0,
    // Material glow / rising throat heat
    glow: 0,
    throat: 0,
    throatPrev: 0,
    throatGlow: 0,
    heatS: 0,
    heatW: 0,
    heatPath: Array.from({ length: 16 }, () => new THREE.Vector3()),
    heatLen: new Float32Array(16),
    // Orbit camera offset relative to dragon focus
    camAz: DEFAULT_CAM_AZ,
    camAzTarget: DEFAULT_CAM_AZ,
    camEl: DEFAULT_CAM_EL,
    camElTarget: DEFAULT_CAM_EL,
    camDist: DEFAULT_CAM_DIST,
    camDistTarget: DEFAULT_CAM_DIST,
    camFocus: new THREE.Vector3(0, BASE_ALT + 1.8 * scale, 0),
    camPos: new THREE.Vector3(),
  };

  const keys = new Set();
  const tmp = new THREE.Vector3();
  const lookAtPt = new THREE.Vector3();
  const mouthW = new THREE.Vector3();
  const chestW = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  const bossProj = new THREE.Vector3();
  const breathLightKey = { current: 0 };

  const setHintState = () => {
    if (!hintEl || !modeLabelEl) return;
    hintEl.classList.toggle('manual', state.mode === 'manual');
    hintEl.classList.toggle('breathing', state.breathing);
    modeLabelEl.textContent = state.mode === 'auto' ? 'Auto' : 'Manual';
  };

  const resetPoseState = () => {
    state.x = 0;
    state.z = 0;
    state.vx = 0;
    state.vz = 0;
    state.alt = BASE_ALT;
    state.vAlt = 0;
    state.speed = 0;
    state.yaw = 0.25;
    state.yawRate = 0;
    state.pitch = 0;
    state.bank = 0;
    state.boostT = 0;
    state.autoT = 0;
    state.idleTimer = 0;
    state.camAzTarget = DEFAULT_CAM_AZ;
    state.camElTarget = DEFAULT_CAM_EL;
    state.camDistTarget = DEFAULT_CAM_DIST;
    position.set(0, 0, 0);
    root.rotation.y = state.yaw;
    dragon.yaw = state.yaw;
  };

  const startBreath = () => {
    if (state.breathing) return;
    state.breathing = true;
    fx.breathBegin();
    setHintState();
  };

  const stopBreath = () => {
    if (!state.breathing) return;
    state.breathing = false;
    fx.breathEnd();
    setHintState();
  };

  const triggerFlapBoost = () => {
    state.boostT = 0.72;
    state.vAlt += 2.6;
    const sinY = Math.sin(state.yaw);
    const cosY = Math.cos(state.yaw);
    const cy = position.y + state.alt + 1.8 * scale;
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2.0 + Math.random() * 5.0 * scale;
      game.fx.add.spawn({
        x: position.x + Math.cos(a) * r * 0.8,
        y: cy + (Math.random() - 0.5) * 2.0,
        z: position.z + Math.sin(a) * r * 0.8,
        vx: -sinY * (5 + Math.random() * 5),
        vy: -1.5 + Math.random() * 3.0,
        vz: -cosY * (5 + Math.random() * 5),
        life: 0.35 + Math.random() * 0.25,
        size: 0.16,
        sizeEnd: 0.04,
        color: EMBER_HOT,
        colorEnd: EMBER_END,
        alpha: 0.75,
        alphaEnd: 0,
        glyph: "*·+'",
        drag: 1.5,
      });
    }
  };

  // Snap rig initially so frame 1 is already a crisp flying drake silhouette
  const writePose = (wantHover, wantGlide) => {
    resetPose(pose);
    const boosting = state.boostT > 0;
    const spd = Math.hypot(state.vx, state.vz);
    pose.vel.set(state.vx, state.vAlt, state.vz);
    pose.speed = spd;
    pose.alt = state.alt;
    pose.altRate = 16;
    pose.airborne = 1;
    pose.pitch = state.pitch;
    pose.roll = state.bank;
    pose.bodyRate = 7;
    pose.spreadRate = 5.5;
    pose.spread[0] = pose.spread[1] = 1;
    pose.hover = wantHover;
    pose.glide = wantGlide;
    pose.dive = 0;
    pose.tailLift = 0;
    pose.tailWave = state.breathing ? 0.16 : 0.22;
    pose.flap = boosting ? 0.85 : state.breathing ? 0.54 : wantGlide > 0.4 ? 0.22 : 0.58;
    pose.flapHz = boosting ? 1.65 : state.breathing ? 1.12 : state.vAlt > 0.8 ? 1.28 : 0.92;
    pose.mantle = state.breathing ? 0.28 : 0;

    const fwdX = Math.sin(state.yaw);
    const fwdZ = Math.cos(state.yaw);
    const lookDist = 18 * scale;
    const lookPitchDrop = state.breathing ? clamp(state.pitch + 0.16, 0.08, 0.55) : state.pitch;
    // Gentle autonomous head sway when idle
    const headSway = state.mode === 'auto' && !state.breathing ? Math.sin(state.autoT * 0.72) * 3.8 : 0;
    const rightX = Math.cos(state.yaw);
    const rightZ = -Math.sin(state.yaw);
    lookAtPt.set(
      state.x + fwdX * lookDist + rightX * headSway,
      state.alt + 3.2 * scale - Math.sin(lookPitchDrop) * lookDist * 0.42 + (state.mode === 'auto' ? Math.sin(state.autoT * 0.48) * 1.4 : 0),
      state.z + fwdZ * lookDist + rightZ * headSway,
    );
    pose.look.copy(lookAtPt);
    pose.lookRate = state.breathing ? 14 : 6.5;
    pose.lookDown = state.breathing ? 0.55 : 0.28;
    pose.headExact = state.breathing;
    pose.jaw = state.breathing ? 0.94 : 0.08 + 0.04 * Math.sin(state.time * 1.4);
    pose.jawRate = state.breathing ? 14 : 7;
    pose.swell = state.breathing ? 0.92 : 0.06;
    pose.eyes = 1;
  };

  writePose(0.85, 0);
  rig.snap();
  rig.update(0, pose);
  setHintState();

  const riseHeat = (dt) => {
    const H = model.heat;
    const F = model.heatFrom;
    if (!H || !F || dt <= 0) return;
    const th = state.throat;
    const rising = th > state.throatPrev + 1e-5 || th > 0.5;
    state.throatPrev = th;
    if (rising) state.heatS = Math.min(1, state.heatS + dt * 5.0);
    state.heatW = damp(state.heatW, rising ? 1 : 0, rising ? HEAT_RISE.on : HEAT_RISE.fade, dt);
    if (!(state.heatW > 0.01)) {
      H.w = F.w = 0;
      state.heatS = 0;
      return;
    }
    const P = state.heatPath;
    const L = state.heatLen;
    const pt = rig.pt;
    const nk = rig.neck.p;
    let n = 0;
    P[n++].lerpVectors(pt.chestC, pt.hips, HEAT_RISE.belly).setY(pt.chestC.y - HEAT_RISE.low * scale);
    P[n++].copy(pt.chestC);
    for (let i = 0; i < nk.length && n < P.length - 1; i++) P[n++].copy(nk[i]);
    P[n++].copy(pt.mouth);
    L[0] = 0;
    for (let i = 1; i < n; i++) L[i] = L[i - 1] + P[i].distanceTo(P[i - 1]);
    const at = clamp(state.heatS, 0, 1) * L[n - 1];
    let k = 1;
    while (k < n - 1 && L[k] < at) k++;
    const seg = L[k] - L[k - 1];
    tmp.lerpVectors(P[k - 1], P[k], seg > 1e-6 ? (at - L[k - 1]) / seg : 0);
    if (Number.isFinite(tmp.x + tmp.y + tmp.z + P[0].x + P[0].y + P[0].z)) {
      H.set(tmp.x, tmp.y, tmp.z, state.heatW);
      F.set(P[0].x, P[0].y, P[0].z, state.heatW * Math.max(0.4, th) * HEAT_RISE.front);
    } else {
      H.w = F.w = 0;
    }
  };

  const applyMaterials = (dt) => {
    const m = model.mats;
    const G = model.glow;
    if (!m || !G) return;
    const wantGlow = state.breathing ? 0.72 : state.boostT > 0 ? 0.36 : 0.14;
    state.glow = damp(state.glow, wantGlow, 2.4, dt);
    state.throatGlow = damp(state.throatGlow, state.throat, 6.5, dt);

    const t = state.time;
    const ember = 0.84 + 0.16 * Math.sin(t * 1.7) * Math.sin(t * 0.63 + 1.1);
    const body = state.glow * (0.86 + 0.14 * Math.sin(t * 2.4));
    const throat = state.throatGlow;
    const eyes = rig.s?.eyes ?? 1;

    riseHeat(dt);

    for (const k in m) {
      const u = m[k].uniforms;
      if (!u) continue;
      const g = G[k];
      if (g) {
        const r = u.uGlowRise;
        const c = g[2] * throat;
        const v = g[0] * ember + g[1] * body + (r ? 0 : c);
        if (u.uGlow) u.uGlow.value = Number.isFinite(v) ? v : 0;
        if (r) r.value = Number.isFinite(c) ? c : 0;
      }
      if (u.uFlash) u.uFlash.value = 0;
      if (u.uDissolve) u.uDissolve.value = 0;
      if (u.uWarn?.value?.isVector4) u.uWarn.value.set(0, 0, 0, 0);
    }
    if (model.letGo) model.letGo.x = 0;
    if (m.eye?.uniforms) {
      m.eye.uniforms.uGlow.value = eyes * 1.15;
      m.eye.uniforms.uInkGlow.value = eyes * 1.45;
    }
  };

  // --- Input handling (seamless keyboard + mouse drag orbit + scroll zoom)
  const enterManual = () => {
    state.idleTimer = 0;
    if (state.mode !== 'manual') {
      state.mode = 'manual';
      state.autoBreathLeft = 0;
      setHintState();
    }
  };

  const onKeyDown = (e) => {
    if (e.code === 'KeyR' && !e.repeat) {
      e.preventDefault();
      resetPoseState();
      if (state.mode === 'manual') {
        state.mode = 'auto';
        state.autoLocked = false;
        state.breathTimer = AUTO_BREATH_LEAD * 0.7;
        state.autoBreathLeft = 0;
      } else {
        state.mode = 'manual';
        state.autoLocked = true;
      }
      setHintState();
      return;
    }

    if (!CONTROL_CODES.has(e.code)) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }

    enterManual();
    const fresh = !keys.has(e.code);
    keys.add(e.code);

    if (e.code === 'Space' && fresh) {
      triggerFlapBoost();
    }
    if ((e.code === 'KeyF' || e.code === 'Enter') && fresh) {
      state.tapBreathLeft = Math.max(state.tapBreathLeft, TAP_BREATH_MIN_S);
    }
  };

  const onKeyUp = (e) => {
    keys.delete(e.code);
  };

  const onBlur = () => {
    keys.clear();
  };

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  // Mouse drag orbit & wheel zoom
  let dragging = false;
  let lastPtrX = 0;
  let lastPtrY = 0;
  const onPointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragging = true;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
    canvas.classList.add('dragging');
    canvas.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastPtrX;
    const dy = e.clientY - lastPtrY;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
    state.camAzTarget -= dx * 0.0068;
    state.camElTarget = clamp(state.camElTarget + dy * 0.0052, -0.35, 1.05);
  };
  const onPointerUp = (e) => {
    if (!dragging) return;
    dragging = false;
    canvas.classList.remove('dragging');
    canvas.releasePointerCapture?.(e.pointerId);
  };
  const onWheel = (e) => {
    e.preventDefault();
    state.camDistTarget = clamp(state.camDistTarget + e.deltaY * 0.025, MIN_CAM_DIST, MAX_CAM_DIST);
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  // Resize handling
  const resize = () => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.render.maxPixelRatio || 2);
    pipeline.setSize(w, h, dpr);
    applyShowcaseLighting();
    camera.aspect = w / h;
    camera.fov = w / h < 0.85 ? 54 : 42;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  // Subtle ambient embers drifting up from below the dragon in pure black space
  let emberAcc = 0;
  const emitAmbientEmbers = (dt) => {
    emberAcc += dt * (state.breathing ? 28 : 8);
    while (emberAcc >= 1) {
      emberAcc -= 1;
      const a = Math.random() * Math.PI * 2;
      const r = 1.5 + Math.random() * (state.breathing ? 12 : 9);
      game.fx.add.spawn({
        x: state.x + Math.cos(a) * r,
        y: state.alt + (Math.random() - 0.5) * 6,
        z: state.z + Math.sin(a) * r,
        vx: (Math.random() - 0.5) * 0.8,
        vy: 0.7 + Math.random() * 1.6,
        vz: (Math.random() - 0.5) * 0.8,
        life: 1.4 + Math.random() * 1.6,
        size: 0.08 + Math.random() * 0.08,
        sizeEnd: 0.02,
        color: state.breathing ? EMBER_HOT : [1.8, 0.72, 0.2],
        colorEnd: EMBER_END,
        alpha: state.breathing ? 0.85 : 0.42,
        alphaEnd: 0,
        glyph: ".·'*",
        drag: 0.6,
      });
    }
  };

  // --- Simulation & render tick
  const tick = (dt) => {
    state.time += dt;
    game.time = state.time;
    state.boostT = Math.max(0, state.boostT - dt);
    state.tapBreathLeft = Math.max(0, state.tapBreathLeft - dt);

    const hasMoveKey =
      keys.has('KeyW') || keys.has('KeyS') || keys.has('ArrowUp') || keys.has('ArrowDown') ||
      keys.has('KeyA') || keys.has('KeyD') || keys.has('ArrowLeft') || keys.has('ArrowRight') ||
      keys.has('KeyQ') || keys.has('KeyE') || keys.has('Space');
    const holdBreath = keys.has('KeyF') || keys.has('Enter');
    const anyActive = hasMoveKey || holdBreath;

    if (state.mode === 'manual') {
      if (anyActive) {
        state.idleTimer = 0;
      } else {
        state.idleTimer += dt;
        if (!state.autoLocked && state.idleTimer >= IDLE_TO_AUTO_S) {
          state.mode = 'auto';
          state.breathTimer = 3.2;
          setHintState();
        }
      }
    }

    let wantHover = 0.85;
    let wantGlide = 0;
    let wantBreath = false;

    if (state.mode === 'auto') {
      state.autoT += dt;
      const t = state.autoT;
      // Smooth figure-8 banking flight centered gracefully in view
      const targetX = Math.sin(t * 0.34) * 5.2;
      const targetZ = Math.sin(t * 0.68) * 2.6;
      const targetAlt = BASE_ALT + Math.sin(t * 0.82) * 1.35 + Math.cos(t * 0.37) * 0.55;
      const prevX = state.x;
      const prevZ = state.z;
      const prevAlt = state.alt;
      state.x = damp(state.x, targetX, 2.2, dt);
      state.z = damp(state.z, targetZ, 2.2, dt);
      state.alt = damp(state.alt, targetAlt, 2.4, dt);
      state.vx = dt > 1e-4 ? (state.x - prevX) / dt : 0;
      state.vz = dt > 1e-4 ? (state.z - prevZ) / dt : 0;
      state.vAlt = dt > 1e-4 ? (state.alt - prevAlt) / dt : 0;

      // Turn gently while keeping the dragon largely facing the showcase camera (3/4 heroic view)
      const driftYaw = Math.sin(t * 0.34) * 0.58 + Math.cos(t * 0.68) * 0.22;
      const targetYaw = 0.22 + driftYaw;
      const dy = wrapAngle(targetYaw - state.yaw);
      state.yawRate = damp(state.yawRate, dy * 2.2, 4.0, dt);
      state.yaw = wrapAngle(state.yaw + state.yawRate * dt);
      state.bank = damp(state.bank, clamp(-state.yawRate * 0.42 - Math.cos(t * 0.34) * 0.16, -0.45, 0.45), 3.6, dt);
      state.pitch = damp(state.pitch, clamp(-state.vAlt * 0.08 + 0.04 * Math.sin(t * 0.9), -0.25, 0.25), 3.6, dt);
      state.speed = Math.hypot(state.vx, state.vz);
      wantHover = 0.72;
      wantGlide = clamp(state.speed * 0.1, 0, 0.48);

      // Periodic cinematic flame breath burst every ~8 seconds
      if (state.autoBreathLeft > 0) {
        state.autoBreathLeft -= dt;
        wantBreath = true;
      } else {
        state.breathTimer -= dt;
        if (state.breathTimer <= 0) {
          state.breathTimer = AUTO_BREATH_PERIOD;
          state.autoBreathLeft = AUTO_BREATH_DUR;
          wantBreath = true;
        }
      }
    } else {
      // Manual keyboard control
      const fwdIn = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const turnIn = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
      const liftIn = (keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0);
      const boostMul = state.boostT > 0 ? 1.55 : 1.0;

      const targetYawRate = turnIn * 1.65;
      state.yawRate = damp(state.yawRate, targetYawRate, 7.5, dt);
      state.yaw = wrapAngle(state.yaw + state.yawRate * dt);

      const moveSpeed = fwdIn * 9.5 * boostMul;
      const sinY = Math.sin(state.yaw);
      const cosY = Math.cos(state.yaw);
      state.vx = damp(state.vx, sinY * moveSpeed, 4.5, dt);
      state.vz = damp(state.vz, cosY * moveSpeed, 4.5, dt);
      state.x += state.vx * dt;
      state.z += state.vz * dt;

      // Soft leash so manual flight stays in a comfortable showcase arena
      const dist = Math.hypot(state.x, state.z);
      if (dist > 36) {
        const k = 36 / dist;
        state.x *= k;
        state.z *= k;
      }

      const targetVAlt = liftIn * 5.8 + (state.boostT > 0 ? 1.2 : 0);
      state.vAlt = damp(state.vAlt, targetVAlt, 4.2, dt);
      state.alt = clamp(state.alt + state.vAlt * dt, 0.9, 14.0);

      state.bank = damp(state.bank, clamp(turnIn * -0.46, -0.52, 0.52), 5.5, dt);
      state.pitch = damp(state.pitch, clamp(fwdIn * 0.22 - liftIn * 0.24, -0.42, 0.42), 5.0, dt);
      state.speed = Math.hypot(state.vx, state.vz);
      wantHover = state.speed < 2.5 ? 0.85 : 0.2;
      wantGlide = clamp(state.speed * 0.08, 0, 0.72);
      wantBreath = holdBreath || state.tapBreathLeft > 0;
    }

    // Flame breath state transitions
    if (wantBreath) {
      if (!state.breathing) startBreath();
      state.throat = 1.0;
    } else {
      state.throat = damp(state.throat, 0, 4.5, dt);
      if (state.breathing) stopBreath();
    }

    // Apply transform & solve IK rig
    position.set(state.x, 0, state.z);
    root.rotation.y = state.yaw;
    dragon.yaw = state.yaw;
    writePose(wantHover, wantGlide);
    rig.update(dt, pose);

    // Emit flame breath torrent + eye glints from actual mouth/eye bones
    if (state.breathing) {
      mouthW.copy(rig.pt.mouth);
      const aimPitch = clamp(state.pitch + 0.14, 0.02, 0.55);
      // Slight heroic sweep during autonomous breath
      const sweepYaw = state.mode === 'auto'
        ? state.yaw + Math.sin(state.autoT * 2.2) * 0.18
        : state.yaw;
      fx.breathBody(dt, mouthW, sweepYaw, aimPitch, BREATH_RANGE, BREATH_HALF_ANGLE, 1.0);
      fx._breathCommon(dt, mouthW, sweepYaw, aimPitch, Math.cos(sweepYaw), Math.sin(sweepYaw), BREATH_RANGE, BREATH_HALF_ANGLE);
      breathLightKey.current = damp(breathLightKey.current, 1, 8, dt);
    } else {
      breathLightKey.current = damp(breathLightKey.current, 0, 4, dt);
    }

    // Eye glints & FX light pruning
    if (rig.pt?.eyes) {
      fx.eyeGlints(dt, rig.pt.eyes, state.breathing ? 1.45 : Math.max(0.75, rig.s?.eyes ?? 1));
    }
    fx.update(dt);

    emitAmbientEmbers(dt);
    applyMaterials(dt);

    // Orbit camera anchored smoothly on the dragon's chest so it never leaves frame
    chestW.set(state.x, state.alt + 1.65 * scale, state.z);
    state.camFocus.lerp(chestW, 1 - Math.exp(-5.0 * dt));
    state.camAz = damp(state.camAz, state.camAzTarget, 8.0, dt);
    state.camEl = damp(state.camEl, state.camElTarget, 8.0, dt);
    state.camDist = damp(state.camDist, state.camDistTarget, 8.0, dt);

    const cosEl = Math.cos(state.camEl);
    state.camPos.set(
      state.camFocus.x + Math.sin(state.camAz) * cosEl * state.camDist,
      state.camFocus.y + Math.sin(state.camEl) * state.camDist,
      state.camFocus.z + Math.cos(state.camAz) * cosEl * state.camDist,
    );
    camera.position.copy(state.camPos);
    camera.lookAt(state.camFocus);
    camera.updateMatrixWorld();

    // Update lights relative to dragon
    backRim.set(
      state.x - Math.sin(state.yaw + 0.7) * 14,
      state.alt + 12,
      state.z - Math.cos(state.yaw + 0.7) * 14,
    );
    warmUnder.set(
      state.x + Math.sin(state.yaw) * 4,
      state.alt - 2.5,
      state.z + Math.cos(state.yaw) * 4,
    );
    warmUnder.intensity = 0.7 + breathLightKey.current * 4.6;
    warmUnder.radius = 22 + breathLightKey.current * 14;

    // Update shared render uniforms & boss ASCII grid anchor
    U.uTime.value = state.time;
    U.uCamPos.value.copy(camera.position);
    U.uFocus.value.copy(state.camFocus);
    const me = camera.matrixWorld.elements;
    U.uCamRight.value.set(me[0], me[1], me[2]).normalize();
    U.uCamUp.value.set(me[4], me[5], me[6]).normalize();
    U.uBladeUp.value.set(0, 1, 0).lerp(U.uCamUp.value, 0.55).normalize();
    camera.getWorldDirection(camFwd);
    bossProj.copy(state.camFocus);
    const bd = tmp.copy(bossProj).sub(camera.position).dot(camFwd);
    bossProj.project(camera);
    if (Number.isFinite(bossProj.x + bossProj.y)) {
      U.uBossScreen.value.set(bossProj.x * 0.5 + 0.5, bossProj.y * 0.5 + 0.5, bd, 1);
    }

    // Tick FX pools & render full ASCII pipeline
    game.lights.update(dt, state.camFocus);
    game.fx.alpha.update(dt, state.time);
    game.fx.add.update(dt, state.time);
    game.fx.fire.update(dt);
    pipeline.updateShadowCamera(state.camFocus);
    pipeline.render();
  };

  // Expose minimal debug hook for inspection / automated verification
  window.__dragonShowcase = {
    state,
    triggerBreath: (sec = 2.0) => {
      state.tapBreathLeft = Math.max(state.tapBreathLeft, sec);
      state.autoBreathLeft = Math.max(state.autoBreathLeft, sec);
    },
    setMode: (m) => {
      state.mode = m === 'manual' ? 'manual' : 'auto';
      state.autoLocked = state.mode === 'manual';
      setHintState();
    },
    reset: resetPoseState,
    camera,
    dragon,
  };

  let last = performance.now();
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.min(FRAME_MAX, Math.max(0.001, (now - last) / 1000));
    last = now;
    tick(dt);
  };
  requestAnimationFrame(loop);
}

boot().catch((err) => {
  console.error('[dragon-showcase] boot failed:', err);
});
