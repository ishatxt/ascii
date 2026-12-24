import * as THREE from 'three';
import { CONFIG } from './core/config.js';
import { Input } from './core/input.js';
import { Events } from './core/events.js';
import { CameraRig, fovFor } from './core/cameraRig.js';
import { clamp, damp } from './core/math.js';
import { runFrame, FRAME_MAX } from './core/timestep.js';
import { createSharedUniforms } from './render/shaderLib.js';
import { createGlyphAtlas, loadFonts } from './render/glyphs.js';
import { Pipeline } from './render/pipeline.js';
import { LightPool } from './render/lights.js';
import { GlyphParticles } from './render/particles.js';
import { FireField } from './render/fireField.js';
import { ShedDigits } from './render/shedDigits.js';
import { World } from './world/world.js';
import { Player } from './entities/player/player.js';
import { Spellbook } from './entities/player/spells.js';
import { OwlCompanion } from './entities/owl.js';
import { Teleport } from './entities/player/teleport.js';
import { DEFAULT_LEVEL, LEVELS, levelFromSearch, applyLevel, levelUrl, withStage } from './levels/index.js';
import { devState } from './core/devState.js';
import { HERO_LOOKS, LOOK_IDS, heroLookFromSearch, heroLookUrl } from './entities/player/gear/looks.js';
import { Hud } from './ui/hud.js';
import { LoadingScreen } from './ui/loading.js';
import { TouchControls } from './ui/touch.js';
import { GamepadControls } from './ui/gamepad.js';
import { AudioEngine } from './audio/audio.js';
import { GameFlow } from './game/flow.js';
import { Lab } from './dev/lab.js';
import { Pilot } from './dev/pilot.js';
import { Multiplayer } from './net/multiplayer.js';

// Boot + main loop. Builds the shared `game` context every module receives (see ARCHITECTURE.md).

/** `?quality=potato|low|mid|medium|high|ultra|max` (or 0..5): falls back to saved localStorage choice. */
function qualityFromSearch(search) {
  let raw = null;
  try {
    raw = new URLSearchParams(search ?? '').get('quality');
  } catch {
    raw = null;
  }
  const parse = (val) => {
    if (val == null || val === '') return null;
    const k = String(val).trim().toLowerCase();
    if (k === 'medium') return 2;
    const i = ['potato', 'low', 'mid', 'high', 'ultra', 'max'].indexOf(k);
    if (i >= 0) return i;
    const n = Number(k);
    return Number.isInteger(n) && n >= 0 && n < CONFIG.quality.length ? n : null;
  };
  const fromUrl = parse(raw);
  if (fromUrl !== null) return fromUrl;
  try {
    const fromStore = parse(globalThis.localStorage?.getItem('avadra.quality'));
    if (fromStore !== null) return fromStore;
  } catch { /* ignore */ }
  return CONFIG.defaultQuality;
}

/** `?fpsBoost=1|0` or saved localStorage preference. */
function fpsBoostFromSearch(search) {
  try {
    const raw = new URLSearchParams(search ?? '').get('fpsBoost');
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
  } catch { /* ignore */ }
  try {
    return globalThis.localStorage?.getItem('avadra.fpsBoost') === '1';
  } catch { /* ignore */ }
  return false;
}

/** `?render=classic|dense` overrides saved localStorage preference (default: 'dense'). */
function renderPresetFromSearch(search) {
  try {
    const raw = new URLSearchParams(search ?? '').get('render');
    if (raw != null) {
      const k = String(raw).trim().toLowerCase();
      if (k === 'classic' || k === 'dense') return k;
    }
  } catch { /* ignore */ }
  try {
    const saved = globalThis.localStorage?.getItem('avadra.renderPreset');
    if (saved === 'classic' || saved === 'dense') return saved;
  } catch { /* ignore */ }
  return CONFIG.defaultRenderPreset === 'classic' ? 'classic' : 'dense';
}

async function boot() {
  const loader = new LoadingScreen();
  loader.show('Awakening the Sanctum...', 0.12);
  await loadFonts();
  loader.setProgress(0.28, 'Attuning the Glyph Atlas...');
  // the level (`?level=ash`; levels/index.js): its world overrides land in CONFIG.world before any
  // module reads them
  // (`?stage=lab`: the same boss on the training room, the lab stage)
  const rawLevel = levelFromSearch(location.search);
  const gatedLevel = rawLevel.id === 'i++' && !devState.devUnlocked ? DEFAULT_LEVEL : rawLevel;
  const level = withStage(gatedLevel, location.search);
  applyLevel(level);
  // the hero's look (`?heroLook=knight`; gear/looks.js): the wizard by default, the knight, grim,
  // vampire and witch one parameter away
  const heroLook = heroLookFromSearch(location.search);

  const canvas = document.getElementById('game');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // final pass gamma-encodes itself
  renderer.setClearColor(0x000000, 1);

  const U = createSharedUniforms();
  U.uGlyphAtlas.value = createGlyphAtlas(renderer).texture;

  const scene = new THREE.Scene();
  const fxScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, CONFIG.camera.near, CONFIG.camera.far);
  const pipeline = new Pipeline(renderer, scene, fxScene, camera, U);

  const game = {
    THREE,
    CONFIG,
    level,
    // Public Realm Select excludes experimental Dev realms (`i++`); Dev Vault uses `allLevels`.
    levels: LEVELS.filter((L) => L.id !== 'i++').map((L) => ({ id: L.id, name: L.name })),
    allLevels: LEVELS.map((L) => ({ id: L.id, name: L.name })),
    pickLevel(id) {
      loader.show('Traversing the Mist...', 0.25);
      setTimeout(() => location.assign(levelUrl(id, location.href)), 90);
    },
    heroLook,
    // the outfit options (gear/looks.js; `?heroLook=`, kept by pickLevel): the Lab's OUTFIT row; live
    // (the rig is rebuilt)
    heroLooks: LOOK_IDS.map((id) => ({ id, name: HERO_LOOKS[id].name })),
    pickHeroLook(id) {
      this.player.setLook(id);
      this.heroLook = this.player.look;
      try {
        history.replaceState(history.state, '', heroLookUrl(this.heroLook, location.href));
      } catch {
        /* no history */
      }
    },
    renderer,
    scene,
    fxScene,
    camera,
    pipeline,
    U,
    events: new Events(),
    input: new Input(canvas),
    cameraRig: new CameraRig(camera),
    lights: new LightPool(U),
    fx: {
      alpha: new GlyphParticles(U, { max: 3000, additive: false }),
      add: new GlyphParticles(U, { max: 7000, additive: true }),
      // fire, void fire, sparks and smoke as one body of heat printed in small digits (ADR-113)
      fire: new FireField(U, { max: 6000 }),
    },
    time: 0,
    realTime: 0,
    timeScale: 1,
    debugTimeScale: 1, // Lab-only multiplier on game time
    hitstopTimer: 0,
    hitstopScale: 1,
    mouseGround: new THREE.Vector3(),
    state: 'title',
    settings: {
      quality: qualityFromSearch(location.search),
      fpsBoost: fpsBoostFromSearch(location.search),
      showFps: false,
      renderPreset: renderPresetFromSearch(location.search),
    },
    setQuality(index, { save = true } = {}) {
      const n = CONFIG.quality.length;
      if (!n) return this.settings.quality;
      const q = Math.max(0, Math.min(n - 1, Math.round(Number(index) || 0)));
      this.settings.quality = q;
      if (save) {
        try {
          globalThis.localStorage?.setItem('avadra.quality', CONFIG.quality[q].name.toLowerCase());
        } catch { /* ignore */ }
      }
      this.applyQuality?.();
      this.hud?.pauseUi?.refresh?.();
      this.hud?.accountUi?._syncView?.();
      return q;
    },
    setFpsBoost(on, { save = true } = {}) {
      const next = Boolean(on);
      this.settings.fpsBoost = next;
      if (save) {
        try {
          globalThis.localStorage?.setItem('avadra.fpsBoost', next ? '1' : '0');
        } catch { /* ignore */ }
      }
      this.applyQuality?.();
      this.hud?.pauseUi?.refresh?.();
      this.hud?.accountUi?._syncView?.();
      return next;
    },
    toggleFpsBoost() {
      return this.setFpsBoost(!this.settings.fpsBoost);
    },
    setRenderPreset(mode) {
      const m = mode === 'classic' ? 'classic' : 'dense';
      this.settings.renderPreset = m;
      this.pipeline?.setRenderPreset?.(m);
      this.hud?.setRenderPreset?.(m);
      try {
        globalThis.localStorage?.setItem('avadra.renderPreset', m);
      } catch { /* ignore */ }
      try {
        const u = new URL(location.href);
        u.searchParams.set('render', m);
        history.replaceState(history.state, '', u.toString());
      } catch { /* ignore */ }
      return m;
    },
    toggleRenderPreset() {
      return this.setRenderPreset(this.settings.renderPreset === 'dense' ? 'classic' : 'dense');
    },
    /** Freeze-frame on impacts: time runs at `scale` for `seconds` of real time. The fighters hold
     *  the impact's pose; sparks and lights run on at CONFIG.render.fxLive of real time (fxDt). */
    hitstop(seconds, scale = 0.04) {
      this.hitstopTimer = Math.max(this.hitstopTimer, seconds);
      this.hitstopScale = Math.min(this.hitstopScale, scale);
    },
    shake(amount) {
      this.cameraRig.addTrauma(amount);
    },
    /** A zoom punch: the camera jumps `m` metres closer and springs back (a blade's clash). */
    punch(m) {
      this.cameraRig.punch(m);
    },
    /** A directional kick: the picture is thrown `m` metres along world direction (x, y, z) as seen
     *  on screen and springs back (a landed cut). */
    kick(x, y, z, m) {
      this.cameraRig.kick(x, y, z, m);
    },
  };
  pipeline.registerParticles(game.fx.alpha);
  pipeline.registerParticles(game.fx.add);
  pipeline.registerFire(game.fx.fire);
  game.fx.shed = new ShedDigits(game); // a struck or dissolving body sheds its letters (shedDigits.js)

  loader.setProgress(0.48, 'Weaving the Grass & Moonwell...');
  game.world = new World(game);
  pipeline.captureBaseSky();
  pipeline.setRenderPreset(game.settings.renderPreset);
  game.audio = new AudioEngine(game);
  loader.setProgress(0.68, 'Summoning Your Owl...');
  game.player = new Player(game);
  // the wizard's five spells, their cooldowns, effects and the field's test targets (spells.js)
  game.spells = new Spellbook(game, game.player);
  // the wizard's owl companion (src/entities/owl.js): soars beside the hero, perches at rest
  game.owl = new OwlCompanion(game);
  // the teleport's four charges and their validation (teleport.js); the HUD draws them
  game.teleport = new Teleport(game, game.player);
  pipeline.setSeenThrough(game.player.object3d); // he prints through what covers him (ADR-106)
  // the boss slot (ARCHITECTURE.md → Levels): the wyrm or the level's own boss; game.boss is the same
  loader.setProgress(0.84, 'Kindling the Ancient Flame...');
  game.dragon = level.createBoss(game);
  game.boss = game.dragon;
  game.mp = new Multiplayer(game); // inert in Solo mode: zero sockets until lobby opened
  game.loading = loader;
  game.hud = new Hud(game);
  game.gamepad = new GamepadControls(game); // inert until a pad is connected and used
  game.touch = new TouchControls(game); // inert on desktop; may pick the touch quality preset
  game.flow = new GameFlow(game);
  loader.setProgress(0.94, 'Preparing the Realm...');
  // Invite link support: ?room=XXXX opens Join flow automatically (never runs in Solo).
  try {
    const q = new URLSearchParams(location.search);
    const roomCode = (q.get('room') ?? '').trim().toUpperCase();
    if (roomCode.length === 4) {
      game.mp._pendingJoinCode = roomCode;
      game.hud.lobbyUi.openLobby('join', roomCode);
    }
  } catch { /* ignore */ }
  // F1 (the Lab) hands the level's duelist over to the keys (dev/pilot.js: the Ash Disciple's own
  // body and gait); built before the Lab so `?lab` opens with him already in hand
  game.pilot = new Pilot(game);
  game.lab = new Lab(game);

  const applyQuality = () => {
    const q = CONFIG.quality[game.settings.quality] ?? CONFIG.quality[CONFIG.defaultQuality];
    const boost = Boolean(game.settings.fpsBoost);
    const grass = boost ? Math.min(q.grass, 18000) : q.grass;
    const shadow = boost ? 512 : (q.shadow ?? CONFIG.render.shadowSize);
    const budget = boost ? 0.3 : (q.qualityBudget ?? 1);
    game.world.setGrassQuality?.(grass);
    game.world.setQuality?.(budget);
    pipeline.setShadowSize(shadow);
    pipeline.setPerformanceMode?.({
      shadows: !boost && q.shadows !== false,
      bloom: !boost && q.bloom !== false,
      reflections: !boost && q.reflections !== false,
      fpsBoost: boost,
    });
    const nativeDpr = devicePixelRatio || 1;
    const dprCap = boost ? Math.min(q.dpr, 0.75) : q.dpr;
    const dpr = Math.min(dprCap, nativeDpr, CONFIG.render.maxPixelRatio);
    pipeline.setSize(innerWidth, innerHeight, dpr);
    // an upscaled canvas (POTATO/LOW or FPS Boost: sub-1x render) stays crisp: pixel letters blur under smooth upscale
    game.renderer.domElement.style.imageRendering = dpr < nativeDpr - 0.01 ? 'pixelated' : '';
    camera.aspect = innerWidth / innerHeight;
    camera.fov = fovFor(camera.aspect); // a window held upright opens the view (CONFIG.camera.portraitMaxFov)
    camera.updateProjectionMatrix();
  };
  game.applyQuality = applyQuality;
  applyQuality();
  addEventListener('resize', applyQuality);

  game.cameraRig.snap(game.player.position);

  // --- per-frame helpers
  const ray = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ndc = new THREE.Vector2();
  const focus = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  const lock = new THREE.Vector3();

  const updateMouseGround = () => {
    ndc.set(game.input.mouse.ndcX, game.input.mouse.ndcY);
    ray.setFromCamera(ndc, camera);
    // (a landed cut's kick translates the camera and its look point: aim from the camera without it,
    // so the facing does not wobble with the picture; cameraRig.kickOff)
    const ko = game.cameraRig.kickOff;
    if (ko && !game.viewOverride) ray.ray.origin.sub(ko);
    if (ray.ray.intersectPlane(groundPlane, tmp)) game.mouseGround.copy(tmp);
  };

  const updateCameraFocus = (dt) => {
    // (piloting the boss: the camera follows him, not the hidden hero)
    const pil = game.pilot?.active ? game.pilot.target : null;
    const p = pil?.position ?? game.player.position;
    focus.copy(p);
    const d = game.dragon;
    let zoomOut = 0;
    if (!pil && game.player.lockOn && d && d.isTargetable?.()) {
      d.lockPoint(lock);
      focus.x = p.x + (lock.x - p.x) * 0.38;
      focus.z = p.z + (lock.z - p.z) * 0.38;
      zoomOut = clamp(Math.hypot(lock.x - p.x, lock.z - p.z) * 0.35 - 2, 0, 12);
    } else if (!pil) {
      // gentle look-ahead toward the mouse
      const mx = clamp(game.mouseGround.x - p.x, -8, 8);
      const mz = clamp(game.mouseGround.z - p.z, -8, 8);
      focus.x += mx * 0.18;
      focus.z += mz * 0.18;
    }
    if (game.flow.cameraOverride) {
      const o = game.flow.cameraOverride;
      focus.lerp(o.focus, o.weight);
      zoomOut = Math.max(zoomOut, o.zoom ?? 0);
    }
    // duel framing (after the flow's boss framing, which only ever pulls out): within a duelist's
    // reach the camera eases in (its TUNING.camera: `zoom` m at the desktop distance, scaled for the
    // phone's closer camera; gone `fade` m past `within`)
    const DC = d?.T?.camera;
    if (!pil && DC && game.state === 'boss' && d.isTargetable?.() && game.player.alive !== false) {
      const dist = Math.hypot(d.position.x - p.x, d.position.z - p.z);
      const k = 1 - clamp((dist - DC.within) / Math.max(0.5, DC.fade ?? 4), 0, 1);
      zoomOut += DC.zoom * k * (game.cameraRig.defaultDistance / CONFIG.camera.distance);
    }
    const dm = game.player?.dragonMount;
    if (dm?.active && dm.airborne) {
      const baseD = game.cameraRig.defaultDistance || CONFIG.camera.distance;
      zoomOut = Math.max(zoomOut, baseD * 0.25);
    } else if (game.player?.state !== 'ride' && game.cameraRig?.rideFeel > 0) {
      game.cameraRig.setRideFeel(0);
    }
    game.cameraRig.extraZoom = damp(game.cameraRig.extraZoom, zoomOut, 2.5, dt);
    game.cameraRig.update(dt, focus);
  };

  // View override (Lab model viewer; ARCHITECTURE.md → Lab → Model viewer):
  //   game.viewOverride = { pos, target, focus? } | null   (Vector3-likes, world metres)
  // applied AFTER the rig update: the camera sits at `pos` looking at `target`, and the fog centre,
  // light selection and shadow box follow `focus` (default `target`) instead of the player. The rig
  // keeps running underneath, so clearing the override snaps back to the game camera. A missing,
  // non-finite or degenerate override is ignored for that frame: it can never throw or feed NaN.
  const viewFocus = new THREE.Vector3();
  const applyViewOverride = () => {
    const o = game.viewOverride;
    if (!o) return null;
    const p = o.pos, t = o.target, f = o.focus ?? t;
    if (!p || !t || !f) return null;
    const dx = p.x - t.x, dy = p.y - t.y, dz = p.z - t.z;
    if (!Number.isFinite(dx + dy + dz + f.x + f.z) || dx * dx + dy * dy + dz * dz < 1e-6) return null;
    camera.position.set(p.x, p.y, p.z);
    camera.lookAt(t.x, t.y, t.z);
    camera.updateMatrixWorld();
    return viewFocus.set(f.x, Number.isFinite(f.y) ? f.y : 0, f.z);
  };

  const updateSharedUniforms = (focusOverride) => {
    U.uTime.value = game.time;
    U.uCamPos.value.copy(camera.position);
    U.uFocus.value.copy(focusOverride ?? game.player.position);
    const m = camera.matrixWorld.elements;
    U.uCamRight.value.set(m[0], m[1], m[2]).normalize();
    U.uCamUp.value.set(m[4], m[5], m[6]).normalize();
    U.uBladeUp.value.set(0, 1, 0).lerp(U.uCamUp.value, 0.55).normalize();
    // player screen position + view depth for canopy fade
    tmp.copy(game.pilot?.active && game.pilot.target ? game.pilot.target.position : game.player.position);
    tmp.y += 1.0;
    camera.getWorldDirection(camFwd);
    const depth = tmp.clone().sub(camera.position).dot(camFwd);
    tmp.project(camera);
    U.uPlayerScreen.value.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, depth, 0);
    // ... and the boss's root (the wyrm's letter grid travels with it)
    const bp = game.dragon?.position;
    if (bp && Number.isFinite(bp.x + bp.y + bp.z)) {
      tmp.copy(bp);
      const bd = tmp.clone().sub(camera.position).dot(camFwd);
      tmp.project(camera);
      if (Number.isFinite(tmp.x + tmp.y)) U.uBossScreen.value.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, bd, 1);
    } else U.uBossScreen.value.w = 0;
  };

  // --- loop
  let last = performance.now();
  let fpsAcc = 0, fpsFrames = 0;
  game.fps = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    const realDt = Math.min(FRAME_MAX, (now - last) / 1000);
    last = now;
    fpsAcc += realDt;
    fpsFrames++;
    if (fpsAcc > 0.5) {
      game.fps = Math.round(fpsFrames / fpsAcc);
      fpsAcc = 0;
      fpsFrames = 0;
    }
    tick(realDt);
  };

  // A failing module must not freeze the whole frame: log its first few errors and carry on.
  const errorCounts = new Map();
  const safe = (name, fn) => {
    try {
      fn();
    } catch (err) {
      const n = (errorCounts.get(name) ?? 0) + 1;
      errorCounts.set(name, n);
      if (n <= 3) console.error(`[${name}] update failed`, err);
    }
  };

  // One simulation step of `stepDt` real seconds: the clocks, then everything that plays the game
  // (the Lab, the flow, the fighters, the world, the lights and particles). A frame runs one or more
  // of them (core/timestep.js), then presents once.
  let lightsAt = null; // where the light pool looked last frame (the view override's focus, if any)
  const simulate = (stepDt) => {
    let scale = game.timeScale;
    let fxScale = scale;
    if (game.hitstopTimer > 0) {
      game.hitstopTimer -= stepDt;
      scale *= game.hitstopScale;
      // a freeze-frame holds the fighters, not the sparks: particles and lights run on (never
      // slower than the game, never while the game itself stands still: a pause)
      fxScale = Math.max(scale, fxScale * CONFIG.render.fxLive);
      if (game.hitstopTimer <= 0) game.hitstopScale = 1;
    }
    const dbg = game.debugTimeScale ?? 1;
    const dt = stepDt * scale * dbg;
    const fxDt = stepDt * fxScale * dbg;
    game.realTime += stepDt;
    game.time += dt;
    game.dt = dt;
    game.fxDt = fxDt;
    game.realDt = stepDt;

    safe('lab', () => game.lab.update(stepDt));
    safe('flow', () => game.flow.update(dt, stepDt));
    // (piloting the boss: the hero steps out — hidden, and his keys are the boss's)
    if (!game.pilot?.active) safe('player', () => game.player.update(dt));
    safe('teleport', () => game.teleport.update(dt));
    safe('spells', () => game.spells.update(dt));
    safe('owl', () => game.owl.update(dt));
    safe('mp', () => game.mp?.update(dt));
    if (!(devState.devUnlocked && devState.bossAiPaused)) {
      safe('dragon', () => game.dragon?.update?.(dt)); // no boss on a testing ground (the Grass Field)
    }
    safe('pilot', () => game.pilot?.update(dt)); // the Lab's keys on the boss, after his own update
    safe('world', () => game.world.update(dt));
    game.lights.update(fxDt, lightsAt ?? game.player.position);
    game.fx.alpha.update(fxDt, game.time);
    game.fx.add.update(fxDt, game.time);
    game.fx.fire.update(fxDt);
    game.fx.shed.update(fxDt);
  };

  const steps = { n: 1, dt: 0 };
  const endEdges = () => game.input.endFrame();
  /** A frame of `realDt` s: the devices, its simulation steps, the camera, the HUD, the picture.
   *  `one`: simulate it in a single step whatever its length (window.__tick: a dev aid's exact step). */
  const tick = (realDt, one = false) => {
    game.frameDt = realDt;

    if (game.input.wheel) game.cameraRig.zoom(game.input.wheel);
    updateMouseGround();
    safe('gamepad', () => game.gamepad.update(realDt)); // pad aim overrides mouseGround
    safe('touch', () => game.touch.update(realDt)); // touch aim overrides mouseGround

    // (the input's edges are cleared after the first step: core/timestep.js runFrame)
    runFrame(realDt, simulate, endEdges, steps, one);
    game.simSteps = steps.n;
    safe('lab', () => game.lab.postUpdate?.()); // hitbox overlay matches this frame

    // Terrain grounding bridge: simulate() keeps entity position.y as height-above-ground (lift),
    // while camera/shadows/reflections/rendering see true world elevation on i++ (0 on all other levels).
    const hFn = game.world?.heightAt;
    const pObj = game.player?.object3d;
    const dObj = game.dragon?.object3d;
    const oObj = game.owl?.group;
    const dmObj = game.player?.dragonMount?.enabled ? game.player.dragonMount.group : null;
    const pGY = hFn && pObj ? hFn(pObj.position.x, pObj.position.z) : 0;
    const dGY = hFn && dObj ? hFn(dObj.position.x, dObj.position.z) : 0;
    const oGY = hFn && oObj ? hFn(oObj.position.x, oObj.position.z) : 0;
    const dmGY = hFn && dmObj ? hFn(dmObj.position.x, dmObj.position.z) : 0;
    if (pObj && pGY) pObj.position.y += pGY;
    if (dObj && dGY) dObj.position.y += dGY;
    if (oObj && oGY) oObj.position.y += oGY;
    if (dmObj && dmGY) dmObj.position.y += dmGY;

    try {
      safe('camera', () => updateCameraFocus(realDt));
      let viewAt = null;
      safe('view', () => (viewAt = applyViewOverride()));
      lightsAt = viewAt;
      updateSharedUniforms(viewAt);
      if (devState.devUnlocked && Number.isFinite(devState.fogFar) && U?.uFogFar) {
        U.uFogFar.value = devState.fogFar;
      }
      safe('hud', () => game.hud.update(realDt));
      safe('audio', () => game.audio.update(realDt));

      pipeline.updateShadowCamera(viewAt ?? game.cameraRig.focus);
      pipeline.render();
      safe('lab', () => game.lab.postRender?.()); // the model viewer's sheet reads the frame back
      if (inspect.rect) inspect.draw();
    } finally {
      if (pObj && pGY) pObj.position.y -= pGY;
      if (dObj && dGY) dObj.position.y -= dGY;
      if (oObj && oGY) oObj.position.y -= oGY;
      if (dmObj && dmGY) dmObj.position.y -= dmGY;
    }
  };
  addEventListener('pagehide', () => {
    game.player?.dragonMount?.dispose?.();
    game.world?.dispose?.();
    pipeline.dispose?.();
  });
  requestAnimationFrame(frame);
  loader.hideAfterFrames(2);

  // Dev aid: advance the simulation manually (works even when rAF is throttled), e.g.
  // window.__tick(1 / 60, 120) runs two seconds of game time. Each frame is ONE step of dt (a film
  // strip's exact step); `asFrame`: each is a rendered frame of dt, cut into steps as the real loop
  // cuts it (window.__tick(1 / 30, 30, true): a second at 30 fps, two steps a frame).
  window.__tick = (dt = 1 / 60, frames = 1, asFrame = false) => {
    for (let i = 0; i < frames; i++) tick(Math.min(asFrame ? FRAME_MAX : 0.05, dt), !asFrame);
    return { state: game.state, time: +game.time.toFixed(2), steps: game.simSteps };
  };

  // Dev aid: window.__telemetry() prints and returns this level's stored move table (what each boss
  // move did to the hero, every attempt added up; game/telemetry.js), the deadliest move first.
  // __telemetry('all') returns every level's raw totals; __telemetry('clear') forgets them.
  window.__telemetry = (cmd) => {
    const M = game.flow.moves;
    if (cmd === 'clear') {
      M.clear();
      return 'cleared';
    }
    if (cmd === 'all') return M.totals();
    const rows = M.table(M.level, (id) => game.flow.moveLabel(id));
    console.table?.(rows);
    return rows;
  };

  // Dev aid: window.__inspect(x, y, w, h) magnifies a device-pixel region of the live frame
  // into a full-window overlay (nearest-neighbour); window.__inspect() hides it.
  const inspect = {
    rect: null,
    canvas: null,
    draw() {
      const [x, y, w, h] = this.rect;
      const c = this.canvas;
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(renderer.domElement, x, y, w, h, 0, 0, w, h);
    },
  };
  window.__inspect = (x, y, w, h) => {
    if (x === undefined) {
      inspect.rect = null;
      inspect.canvas?.remove();
      inspect.canvas = null;
      return 'off';
    }
    if (!inspect.canvas) {
      inspect.canvas = document.createElement('canvas');
      inspect.canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:contain;image-rendering:pixelated;z-index:50;background:#000;pointer-events:none';
      document.body.appendChild(inspect.canvas);
    }
    inspect.rect = [x, y, w, h];
    return [renderer.domElement.width, renderer.domElement.height];
  };
  window.__game = game; // handy for debugging in the console
}

boot().catch((err) => {
  console.error(err);
  const el = document.createElement('pre');
  el.style.cssText = 'position:fixed;inset:0;margin:0;padding:24px;color:#f88;background:#000;font:14px monospace;white-space:pre-wrap;z-index:99';
  el.textContent = `AVADRA failed to start:\n\n${err?.stack || err}`;
  document.body.appendChild(el);
});
