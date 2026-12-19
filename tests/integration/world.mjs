// The world's destruction, headless (ADR-107; ARCHITECTURE.md → "Destruction"): the REAL Colliders,
// Scorch, GroundFire, Scars and Destructibles on the REAL sets (the forest, the courtyard), wired
// like src/world/world.js; the hero and the boss are small stand-ins that record what lands on them.
// usage: node world.mjs <repoRoot> [scenario]
//   scenario: sets | floor | colossus | chip | fell | cover | fire | throw | reset | grid | body | wreck | spread | wear | wall | reach | landmarks | budget | placed | water | all
// (body / budget run the REAL Dragon on the REAL forest: its body against the world, ARCHITECTURE.md
// "Destruction" → "The wyrm's body")
import { pathToFileURL } from 'node:url';
import v8 from 'node:v8';
import vm from 'node:vm';
import './shim.mjs';

const ROOT = process.argv[2];
const SCEN = process.argv[3] || 'all';
const imp = (p) => import(pathToFileURL(`${ROOT}/${p}`).href);
const THREE = await import(pathToFileURL(`${ROOT}/node_modules/three/build/three.module.js`).href);
const { CONFIG } = await imp('src/core/config.js');
const { Events } = await imp('src/core/events.js');
const { createSharedUniforms, MAX_PL } = await imp('src/render/shaderLib.js');
const { LightPool } = await imp('src/render/lights.js');
const { GlyphParticles } = await imp('src/render/particles.js');
const { FireField } = await imp('src/render/fireField.js');
const { rigidBones } = await imp('src/render/rigidBatch.js');
const { Colliders } = await imp('src/world/colliders.js');
const { Scorch } = await imp('src/world/scorch.js');
const { GroundFire } = await imp('src/world/fire.js');
const { Scars } = await imp('src/world/scars.js');
const { Destructibles, STATE } = await imp('src/world/destructibles.js');
const { BREAK, BLOW, FIRE, SCAR } = await imp('src/world/breakTuning.js');
const { createForest } = await imp('src/world/forest.js');
const { createRiverWorld } = await imp('src/world/riverWorld.js');
const { getLevel, levelFromSearch, LEVELS } = await imp('src/levels/index.js');
const { ELDER_COLLIDERS } = await imp('src/world/landmarks.js');
const ELDER_N = ELDER_COLLIDERS.length;
const { createCourtyard } = await imp('src/world/courtyard.js');
const { createThroneHall } = await imp('src/world/throneHall.js');
const { TELL, RESULT } = await imp('src/combat/rules.js');
const { Dragon } = await imp('src/entities/dragon/dragon.js');
const { TUNING: WYRM } = await imp('src/entities/dragon/tuning.js');
const { QUALITY } = await imp('src/world/breakTuning.js');
const { setLook } = await imp('src/entities/enemies/duelist/lookSwitch.js');
v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');

const errors = [];
console.error = (...a) => { errors.push(a.map((x) => (x?.stack ? x.stack.split('\n').slice(0, 3).join(' | ') : String(x))).join(' ')); };
console.warn = (...a) => { errors.push('WARN ' + a.map(String).join(' ')); };
const out = (...a) => process.stdout.write(a.join(' ') + '\n');
let fails = 0;
const assert = (c, m) => { if (!c) { fails++; out('FAIL', m); } else out('ok  ', m); };

/** A world like world.js builds it, on a real set, with stand-in fighters. */
function build(makeSet = createForest, density = () => 1) {
  const U = createSharedUniforms();
  const events = new Events();
  const log = [];
  const emit = events.emit.bind(events);
  events.emit = (n, d) => { log.push({ n, ...(d ?? {}) }); emit(n, d); };
  const mk = (opts) => {
    const p = new GlyphParticles(U, opts);
    const spawn = p.spawn.bind(p);
    p.spawn = (o) => {
      for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'life', 'size']) if (o[k] !== undefined && !Number.isFinite(o[k])) throw new Error(`NaN particle ${k}`);
      return spawn(o);
    };
    return p;
  };
  const game = {
    THREE, CONFIG, U, events, time: 0, dt: 1 / 60, fxDt: 1 / 60, state: 'boss', scene: new THREE.Scene(),
    lights: new LightPool(U), fx: { alpha: mk({ max: 3000, additive: false }), add: mk({ max: 7000, additive: true }), fire: new FireField(U, { max: 6000 }) },
    shakes: 0, shake(a) { if (!Number.isFinite(a)) throw new Error('NaN shake'); this.shakes++; },
  };
  const colliders = new Colliders();
  const set = makeSet(U, colliders);
  const world = {
    colliders, forest: set, gusts: 0, gust(x, z, s, r) { if (![x, z, s, r].every(Number.isFinite)) throw new Error('NaN gust'); this.gusts++; },
    resolve: (pos, r, b, soft) => colliders.resolve(pos, r, b, soft), setPusher() {}, clearPushers() {},
  };
  world.scorch = new Scorch(U, game);
  world.fire = new GroundFire(game, world, density);
  world.scars = new Scars(game, set.scarInk);
  world.destructibles = new Destructibles(game, world, set);
  game.world = world;
  // the fighters: where they stand, what lands on them
  const hits = [];
  game.player = {
    position: new THREE.Vector3(0, 0, 8), radius: 0.45, alive: true, state: 'idle', invulnerable: false,
    isInvulnerable() { return this.invulnerable; },
    takeHit(h) { hits.push({ who: 'hero', ...h, from: { ...h.from } }); return RESULT.HIT; },
  };
  game.boss = game.dragon = {
    position: new THREE.Vector3(0, 0, -8), bodyCircles: [], T: { radius: 0.6 }, isTargetable: () => true,
    takeHit(h) { hits.push({ who: 'boss', ...h }); return h.damage; },
  };
  const step = (sec, dt = 1 / 60) => {
    for (let t = 0; t < sec - 1e-9; t += dt) {
      game.time += dt;
      world.destructibles.update(dt);
      world.fire.update(dt);
      world.scars.update(dt, game.time);
      world.scorch.update(dt);
      game.fx.alpha.update(dt, game.time);
      game.fx.add.update(dt, game.time);
      game.fx.fire.update(dt);
    }
  };
  return { game, world, set, D: world.destructibles, colliders, hits, log, step, U, emitRaw: emit };
}

/**
 * The REAL wyrm on the REAL forest (its body against the world: dragon.js _wreck). AI off (it faces the
 * hero and does nothing of its own). place(x, z, yaw) puts it there; air(f) holds its body f() m up
 * (the pose a flight would set, after its brain's frame); run(sec, each) steps it and the world.
 */
function wyrm() {
  const W = build();
  const { game, world } = W;
  Object.assign(game, { hitstop() {}, punch() {}, kick() {}, settings: { quality: 2 } });
  const d = new Dragon(game);
  game.boss = game.dragon = d;
  d.debug.startFight();
  d.debug.setAI(false);
  W.d = d;
  const frame = (each) => {
    game.time += 1 / 60;
    d.update(1 / 60);
    if (each) each();
    world.destructibles.update(1 / 60);
    world.fire.update(1 / 60);
    world.scars.update(1 / 60, game.time);
    world.scorch.update(1 / 60);
    game.fx.alpha.update(1 / 60, game.time);
    game.fx.add.update(1 / 60, game.time);
    game.fx.fire.update(1 / 60);
  };
  W.place = (x, z, yaw) => {
    d.position.set(x, 0, z);
    d.yaw = yaw;
    // (held there while its body settles after the teleport: TUNING.world.body.settle)
    const n = Math.ceil((WYRM.world.body.settle + 0.1) * 60);
    for (let i = 0; i < n; i++) frame(() => { d.position.set(x, 0, z); d.yaw = yaw; });
  };
  let air = null;
  const up = d.brain.update.bind(d.brain);
  d.brain.update = (dt) => {
    up(dt);
    if (!air) return;
    const a = air();
    d.pose.alt = a;
    d.pose.flap = a > 0.5 ? 0.9 : 0;
    d.pose.flapHz = 2;
  };
  W.air = (f) => (air = f);
  W.run = (sec, each) => {
    for (let t = 0; t < sec - 1e-9; t += 1 / 60) frame(each);
  };
  return W;
}

const S = {
  // ---------------------------------------------------------------- the sets list their breakables
  sets() {
    for (const [name, make, kinds] of [['forest', createForest, ['tree', 'deadTree', 'stone', 'boulder', 'flagstone', 'bone']], ['courtyard', createCourtyard, ['pillar', 'lantern']], ['throne', createThroneHall, ['shard', 'slab', 'hover']]]) {
      const { D, set, colliders, U } = build(make);
      const L = D.list;
      // (Cinderwood: 664 since every tree of the wall and the landmarks break, 2026-11-16; 183 on 2026-11-15,
      // 80 before. The duelists' arenas break everything but their landmarks since 2026-11-16: the
      // courtyard 78 → 456 (293 of them its floor's slabs), the crater 36 → 222 (105 of its floor's plates))
      const [lo, hi] = { forest: [20, 760], courtyard: [380, 520], throne: [180, 280] }[name];
      assert(L.length >= lo && L.length <= hi, `${name}: ${L.length} breakables (${lo}..${hi})`);
      for (const k of kinds) assert(L.some((b) => b.kind === k), `${name}: has a breakable ${k}`);
      if (name === 'forest') {
        // every tree of the forest breaks, out to its edge (2026-11-16: it was those within 42 m): the tree
        // mesh holds nothing but the trees' and the Cinder Tree's runs
        const trees = L.filter((b) => b.kind === 'tree' || b.kind === 'deadTree');
        const treeMesh = set.group.getObjectByName('trees');
        const inRuns = L.filter((b) => b.ranged && b.body.mesh === treeMesh).reduce((a, b) => a + b.body.count, 0);
        assert(trees.length >= 500 && Math.max(...trees.map((b) => Math.hypot(b.x, b.z))) > 72 && inRuns === treeMesh.geometry.attributes.position.count, `forest: every tree breaks (${trees.length}; the farthest ${Math.max(...trees.map((b) => Math.hypot(b.x, b.z))).toFixed(1)} m), all ${inRuns} vertices of the tree mesh are pieces'`);
        assert(trees.every((b) => b.ranged && b.body.parts >= 2 && b.order.length >= 1) && trees.filter((b) => b.wall).length >= 440, `forest: a tree is a range piece in parts that wears down; ${trees.filter((b) => b.wall).length} of them are the wall's (beyond ${BREAK.wall.from} m)`);
        assert(L.every((b) => b.mat !== 'wood' || b.def.soft === false || b.colliders.every((c) => c.soft === true)), 'forest: the trunks of breakable wood are soft colliders (the wyrm ploughs through them; not the Cinder Tree\'s)');
      }
      assert(L.every((b) => Number.isFinite(b.x + b.z + b.r + b.h) && b.r > 0 && b.h > 0 && b.hp > 0), `${name}: every breakable has a footprint, a height and structure`);
      assert(L.every((b) => b.colliders.every((c) => colliders.circles.includes(c))), `${name}: their colliders are the world's own circles`);
      // (a floor slab or flagstone, a 'range' piece, is no scene node until a boss lifts it: 2026-11-16, the scene graph's per-frame cost)
      assert(L.every((b) => (b.def.look === 'range' ? !b.node.parent : b.node.parent === D.pieces) && b.body.geometry.attributes.position.count > 0), `${name}: each has its own node and body (a floor slab's node joins the pieces' tree only when lifted)`);
      // nothing standing costs the scene graph a frame: the pieces are a tree outside the scene (the
      // batch reads their matrices), only the batch's draw meshes hang in it
      let inScene = 0, auto = 0;
      D.root.traverse(() => inScene++);
      D.pieces.traverse((o) => { if (o !== D.pieces && o.matrixAutoUpdate) auto++; });
      assert(!D.pieces.parent && inScene <= 4 && auto === 0, `${name}: the breakables put ${inScene} node(s) in the scene (the batch's meshes); their own tree is outside it and none of its nodes auto-updates (${auto})`);
      assert(D.root.parent === set.group, `${name}: the breakables hang under the set's group (the Lab hides them with it)`);
      // nothing breakable is lost from the spatial grid: every piece sits in exactly one cell
      const seen = new Int32Array(L.length);
      for (const i of D._g.items) seen[i]++;
      assert(seen.every((k) => k === 1), `${name}: every one of the ${L.length} pieces is in the grid once`);
      const bones = rigidBones(U);
      // (the pieces, their stumps and the wreckage pools, BREAK.wreck: 88 bones; with the hero ~140 and a
      // boss ~180 the 1023 slots keep ~200 spare. Cinderwood measured 368 on 2026-11-15, 144 before; its
      // trees and landmarks are range pieces since 2026-11-16 and take none: 140)
      // (2026-11-16, the arenas break: the courtyard 401 (its far trees and stumps, the colossi, the big
      // blocks' pool), the crater 257; a floor slab is no bone: it is a run of its set's paving mesh)
      assert(D.batch.meshes.length >= 1 && D.batch.meshes.length <= 2 && bones.count <= 460, `${name}: drawn in ${D.batch.meshes.length} batch(es), ${bones.count} bones (<= 460 of 1023)`);
      // a body's geometry sits round its own base: the node carries the place (a rigid piece's)
      const b = L.find((o) => o.topples && !o.ranged);
      b.body.geometry.computeBoundingBox();
      const bb = b.body.geometry.boundingBox;
      assert(Math.abs((bb.min.x + bb.max.x) / 2) < 3 && Math.abs((bb.min.z + bb.max.z) / 2) < 3 && bb.min.y > -0.6, `${name}: a body's geometry is laid out round its base`);
      out(`     ${name}: ${L.length} breakables: ` + [...new Set(L.map((o) => o.kind))].map((k) => `${k} ${L.filter((o) => o.kind === k).length}`).join(', ') + `; ${colliders.circles.length} colliders`);
    }
  },

  // ---------------------------------------------------------------- the duelists' floors break (world/floor.js, BREAK.floor)
  floor() {
    const C = build(createCourtyard);
    const { D, log, game, step } = C;
    const F = D.floor, FL = BREAK.floor;
    const crackMesh = C.set.group.getObjectByName('pavingCracked'), brokenMesh = C.set.group.getObjectByName('pavingBroken');
    assert(F.length >= 250 && F.every((b) => b.def.look === 'range' && b.kind === 'flagstone' && b.lift === FL.lift && !b.colliders.length && !b.cover && !b.topples && b.crack && b.stub), `the courtyard's paving, steps and path: ${F.length} slabs, each a range piece with a cracked and a broken look, lift ${FL.lift}, no collider, no cover`);
    assert(crackMesh && brokenMesh && !crackMesh.visible && !brokenMesh.visible && !crackMesh.layers.isEnabled(1), 'whole, the floor draws as it did: the cracked and the broken meshes are hidden (no draw call) and cast no shadow');
    // a cut cracks the slab under it
    const s = F.reduce((a, b) => (Math.hypot(b.x, b.z - 2) < Math.hypot(a.x, a.z - 2) ? b : a));
    const pos = s.body.geometry.attributes.position;
    D.strike(s.x, s.z, 1.3, 0.3, { kind: BLOW.CUT, by: 'boss', src: D.swing() });
    assert(s.state === STATE.INTACT && s.cracked && !s.body.visible && s.crack.visible && crackMesh.visible && pos.array[s.body.start * 3 + 1] < -1, `a duelist's cut (0.3) on it: it holds (${s.hp.toFixed(2)} of ${s.hpMax}) and shows cracked (its slab folds away, its pieces show)`);
    // a heavy blow breaks the slab under it and cracks its neighbours, in one sound and no shake
    const s2 = F.reduce((a, b) => (Math.hypot(b.x - 6, b.z + 4) < Math.hypot(a.x - 6, a.z + 4) ? b : a));
    const n0 = log.length, sh = game.shakes;
    const hit = D.strike(s2.x, s2.z, 1.3, 0.9, { kind: BLOW.BLUNT, by: 'boss', src: D.swing() }); // (a red overhead: 24 x 1.25 / 40 = 0.75 .. 0.94)
    const near = F.filter((b) => b !== s2 && Math.hypot(b.x - s2.x, b.z - s2.z) < 1.3 + b.r);
    const ev = log.slice(n0).filter((x) => x.n === 'world:impact');
    assert(s2.state === STATE.BROKEN && s2.stub.visible && brokenMesh.visible && near.some((b) => b.cracked) && near.filter((b) => b.state === STATE.BROKEN).length <= 2, `a heavy red blow (0.9 blunt, r 1.3) breaks the slab under it and cracks ${near.filter((b) => b.cracked).length} of its ${near.length} neighbours (${near.filter((b) => b.state === STATE.BROKEN).length} broken)`);
    assert(hit >= 3 && ev.length === 1 && game.shakes === sh, `it struck ${hit} slabs: one world:impact for them all (${ev.length}), no camera shake of their own`);
    // a blade's edge above the floor passes over it; one drawn along it bites less
    const s3 = F.reduce((a, b) => (Math.hypot(b.x + 6, b.z + 6) < Math.hypot(a.x + 6, a.z + 6) ? b : a));
    assert(D.strike(s3.x, s3.z, 0.5, 0.5, { y: 1, src: D.swing() }) === 0, 'a blow at waist height over a slab misses it');
    const h3 = s3.hp;
    D.sweep(s3.x - 1, s3.z, s3.x + 1, s3.z, 0.3, 0.5, { kind: BLOW.BLUNT, y: 0, src: D.swing() });
    assert(near0(h3 - s3.hp, 0.5 * FL.sweep), `an edge drawn along it takes ${FL.sweep} of the blow (${(h3 - s3.hp).toFixed(2)})`);
    // where a terrain move finds floor to tear up: the grid, nearest first; the Void's and the wyrm's picks never see it
    const out = [];
    const n = D.floorNear(0, 0, 4, out, { max: 6 });
    const scan = F.filter((b) => b.state === STATE.INTACT && Math.hypot(b.x, b.z) <= 4).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, 6);
    assert(n === scan.length && out.every((b, i) => b === scan[i]), `floorNear(0, 0, 4) gives the ${n} intact slabs nearest the point, as a full scan does`);
    D.floorNear(0, 0, 4, out, { whole: true });
    assert(out.every((b) => !b.cracked) && D.nearest(0, 0, { maxDist: 30, lift: 2 })?.floor !== true && D.nearest(0, 0, { maxDist: 30 })?.floor !== true && D.nearest(0, 0, { maxDist: 30, lift: 3 })?.floor === true, '`whole` leaves the cracked out; nearest() gives floor only to a caller that asks for lift 3 (or its kind)');
    // a slab torn out: its hole shows, a block of prop art in the hands, shards where it lands
    const t = out[0];
    // (wreckage.js KIND.SHARDS: 5 since the merge with ADR-120, whose bone heaps took 3, which its REACH check reads)
    const w0 = D.wreck.live.filter((x) => x.kind === 5).length;
    assert(D.take(t) && t.state === STATE.HELD && !t.body.visible && t.stub.visible && t.held?.visible && t.held.parent === t.pivot, 'take(): a slab torn out of the floor leaves its hole; a block of prop art is what he holds');
    D.carry(t, t.x, 2, t.z);
    D.throwTo(t, t.x + 6, t.z, { time: 0.5 });
    step(1);
    assert(t.state === STATE.GONE && !t.held && D.wreck.live.filter((x) => x.kind === 5).length === w0 + 1, 'thrown, it lands as flat shards (wreckage); its block goes back to the pool');
    // the reset: every slab whole again, the meshes of remains hidden
    D.reset();
    assert(F.every((b) => b.state === STATE.INTACT && b.body.visible && !b.cracked && !b.crack.visible && !b.stub.visible) && !crackMesh.visible && !brokenMesh.visible && D._carry.every((m) => !m.visible), 'the reset: every slab whole, nothing cracked, the meshes of remains hidden again');
    // the other look builds the same pieces
    setLook('floor', 'b');
    const B2 = build(createCourtyard);
    setLook('floor', null);
    assert(B2.D.floor.length === F.length && B2.set.group.getObjectByName('pavingBroken'), `?floor=b: the same ${B2.D.floor.length} slabs, broken into tilted shards`);
    // the crater: its plates
    const T = build(createThroneHall);
    const TF = T.D.floor;
    assert(TF.length >= 90 && TF.some((b) => b.kind === 'plate' && b.hpMax === FL.plate) && TF.some((b) => b.kind === 'flagstone' && b.hpMax === FL.hp), `the crater: ${TF.length} plates (${TF.filter((b) => b.kind === 'plate').length} big ones 'plate', hp ${FL.plate}; the rest 'flagstone', hp ${FL.hp})`);
    // Cinderwood's flagstone shards: hidden until one is smashed (a draw call less, nothing else changes)
    const Fo = build();
    assert(!Fo.set.group.getObjectByName('flagstoneShards').visible, "Cinderwood's flagstone shards are hidden until one is smashed");
  },

  // ---------------------------------------------------------------- a colossus comes down in two stages
  colossus() {
    const C = build(createCourtyard);
    const { D, log, game, hits, step, colliders } = C;
    const tops = D.list.filter((b) => b.kind === 'colossus' && b.base), legs = D.list.filter((b) => b.kind === 'colossus' && b.top);
    const CO = BREAK.colossus;
    assert(tops.length === 2 && legs.length === 2 && legs.every((l) => l.top?.base === l && l.cover && !l.topples && l.colliders.length >= 1) && tops.every((t) => t.topples && t.y0 > 4 && !t.colliders.length && t.hpMax === CO.top), `two colossi, each an upper half (stands ${tops[0]?.y0.toFixed(1)} m up, ${tops[0]?.h.toFixed(1)} m tall, structure ${CO.top}) on its legs (cover, its plinth's collider)`);
    const head = D.list.find((b) => b.kind === 'boulder' && Math.hypot(b.x - 15.6, b.z - 7.8) < 4);
    assert(head && head.lift === 1 && head.colliders.length === 1, 'the fallen head of the broken one is a boulder');
    const top = tops[0], leg = top.base;
    // blows on the legs wear the upper half down
    const hp0 = top.hp, lhp0 = leg.hp;
    D.strike(leg.x + 1.6, leg.z, 0.5, 0.6, { kind: BLOW.BLUNT, by: 'player', src: D.swing() });
    assert(top.hp < hp0 && leg.hp === lhp0, `a blow at its feet takes from the upper half (${hp0.toFixed(1)} → ${top.hp.toFixed(1)}); the legs take nothing while it stands`);
    // it falls: the world's falling rule, from its cut, out past the plinth
    const dx = 1, dz = 0, mid = CO.off + top.h * 0.5;
    game.player.position.set(top.x + dx * mid, 0, top.z + 0.3);
    game.boss.position.set(top.x - 20, 0, top.z);
    const n0 = log.length;
    D.topple(top, dx, dz, 'boss');
    step(1 / 60);
    const tell = log.slice(n0).find((x) => x.n === 'combat:tell');
    assert(tell && tell.source === 'world' && tell.tell === TELL.RED && near0(tell.impactIn, CO.fall - 1 / 60, 0.05) && Math.hypot(tell.x - (top.x + dx * (CO.off + top.h * 0.55)), tell.z - top.z) < 0.5, `it tells red (the world's falling piece), ${tell?.impactIn?.toFixed(2)} s before it lands, at the middle of its strip`);
    D.strike(leg.x + 1.6, leg.z, 0.5, 9, { kind: BLOW.BLUNT, by: 'player', src: D.swing() });
    assert(leg.state === STATE.INTACT && leg.hp === lhp0, 'while it falls the legs take nothing');
    let tFlash = -1;
    for (let i = 0; i < 200 && top.state === STATE.FALLING; i++) {
      step(1 / 60);
      if (tFlash < 0 && log.slice(n0).some((x) => x.n === 'combat:flash')) tFlash = game.time;
    }
    const h = hits.find((x) => x.who === 'hero');
    assert(top.state === STATE.BROKEN && game.time - tFlash >= 0.25 && game.time - tFlash <= 0.36 && h && h.tell === TELL.RED && h.blockable === false && h.damage <= BREAK.topple.damage * 1.3 + 1e-6, `it lands ${CO.fall} s on (its flash ${(game.time - tFlash).toFixed(2)} s before); the hero under it takes one red blow of ${h?.damage?.toFixed(1)}`);
    // (wreckage.js KIND.BLOCK: 4 since the merge with ADR-120, whose bone heaps took 3, which its REACH check reads)
    const blocks = D.wreck.live.filter((x) => x.kind === 4);
    assert(blocks.length >= CO.blocks - 1 && blocks.every((b) => b.x > top.x + CO.off - 1 && b.x < top.x + CO.off + top.h + 1.5), `it lies as ${blocks.length} big blocks along where it fell (wreckage, no collider)`);
    assert(leg.state === STATE.INTACT && D.coverAt(leg.x - 4, leg.z, leg.x + 4, leg.z, 0.2) === leg, 'its legs stand: cover');
    // then the legs
    const c0 = colliders.circles.length;
    D.strike(leg.x + 1.6, leg.z, 0.6, 9, { kind: BLOW.BLUNT, by: 'boss', src: D.swing() });
    assert(leg.state === STATE.BROKEN && leg.stub.visible && colliders.circles.includes(leg.stubCollider) && D.wreck.live.filter((x) => x.kind === 4).length > blocks.length, `the legs break in their turn: the plinth is left (its own collider), more blocks round it (${colliders.circles.length - c0 + leg.colliders.length} circle(s) changed)`);
    // the hero fells the other one onto the boss
    const t2 = tops[1];
    game.boss.position.set(t2.x + (CO.off + t2.h * 0.5), 0, t2.z);
    D.topple(t2, 1, 0, 'player');
    step(2);
    const bh = hits.find((x) => x.who === 'boss');
    assert(bh && bh.damage >= BREAK.topple.bossDamage * 0.6, `felled by the hero onto the boss: ${bh?.damage?.toFixed(0)} damage`);
    D.reset();
    assert(tops.every((t) => t.state === STATE.INTACT && t.body.visible && t.node.position.y === t.y0 && t.pivot.position.lengthSq() === 0) && legs.every((l) => l.state === STATE.INTACT && !l.stub.visible), 'the reset: both stand whole again');
  },

  // ---------------------------------------------------------------- a blow chips; a hard one breaks
  chip() {
    const { D, world, log, game, step } = build();
    const s = D.list.find((b) => b.kind === 'stone' && b.topples);
    const hp0 = s.hp;
    const src = D.swing();
    const n1 = D.strike(s.x, s.z + s.r, 0.4, 0.3, { kind: BLOW.CUT, by: 'player', src });
    assert(n1 === 1 && s.state === STATE.INTACT && near(s.hp, hp0 - 0.3 * BREAK.mats.stone.take.cut, 1e-6), `a cut of 0.3 on a standing stone takes ${(0.3 * BREAK.mats.stone.take.cut).toFixed(3)} of its ${hp0.toFixed(2)} (it holds)`);
    assert(log.some((e) => e.n === 'world:impact' && e.kind === 'chip' && e.mat === 'stone' && e.by === 'player' && e.id === s.id), `world:impact { kind: 'chip', mat: 'stone', by: 'player' }`);
    assert(world.scars.count >= 1 && game.fx.alpha.count > 0, `it leaves a nick (${world.scars.count} mark(s)) and throws chips (${game.fx.alpha.count} glyphs)`);
    assert(D.strike(s.x, s.z + s.r, 0.4, 0.3, { kind: BLOW.CUT, by: 'player', src }) === 0 && near(s.hp, hp0 - 0.3 * BREAK.mats.stone.take.cut, 1e-6), 'the same swing strikes a piece once');
    const hp1 = s.hp;
    step(0.3);
    const light = (BREAK.scratch * 0.8) / BREAK.mats.stone.take.cut;
    D.strike(s.x, s.z + s.r, 0.4, light, { kind: BLOW.CUT, by: 'player', src: D.swing() });
    assert(s.hp === hp1, `a light touch on stone (${(light * BREAK.mats.stone.take.cut).toFixed(3)} < the scratch ${BREAK.scratch}) only marks it`);
    assert(D.strike(0, 0, 0.4, 5, { src: D.swing() }) === 0 && D.strike(NaN, 0, 1, 1) === 0 && D.sweep(0, 0, Infinity, 0, 1, 1) === 0, 'a blow on empty ground strikes nothing; a non-finite one is ignored');
    // height: a blow that passes over a low piece misses it
    const low = D.list.find((b) => b.kind === 'boulder' && b.h < 1.1);
    assert(D.strike(low.x, low.z, 0.3, 1, { y: low.h + 0.8, src: D.swing() }) === 0 && D.strike(low.x, low.z, 0.3, 0.2, { y: 0.5, src: D.swing() }) === 1, 'a blow above a low boulder passes over it; one at its height lands');
    // `only`: the wyrm's body goes through wood, not stone
    const t = D.list.find((b) => b.kind === 'deadTree');
    assert(D.strike(s.x, s.z, 1, 9, { only: 'wood', src: D.swing() }) === 0 && D.strike(t.x, t.z, 1, 0.2, { only: 'wood', src: D.swing() }) === 1, '`only: wood` leaves stone alone');
    // a short piece shatters where it stands; bronze only rings
    const C = build(createCourtyard);
    const lan = C.D.list.find((b) => b.kind === 'lantern');
    C.D.strike(lan.x, lan.z, 0.5, 9, { kind: BLOW.BLUNT, by: 'boss', src: C.D.swing() });
    assert(lan.state === STATE.BROKEN && !lan.body.visible && lan.stub.visible && C.log.some((e) => e.n === 'world:impact' && e.kind === 'break'), 'a lantern struck hard shatters where it stands: its base is left');
    assert(lan.colliders.every((c) => !C.colliders.circles.includes(c)) && C.colliders.circles.includes(lan.stubCollider), 'its collider is gone; the base has a smaller one');
    const bell = C.D.list.find((b) => b.kind === 'bell');
    C.D.strike(bell.x, bell.z, 1, 50, { src: C.D.swing() });
    assert(bell.state === STATE.INTACT && C.log.some((e) => e.n === 'world:impact' && e.kind === 'chip' && e.mat === 'metal'), 'the bronze bell only rings (world:impact chip, metal)');
  },

  // ---------------------------------------------------------------- a tall piece falls; what is under it is hit
  fell() {
    const { D, world, log, game, hits, colliders, step } = build();
    // (one inside the clearing: a tree of the wall falls away from the arena, the `wall` scenario)
    const t = D.list.find((b) => b.kind === 'deadTree' && !b.wall);
    const dx = 0.6, dz = 0.8;
    // the hero stands where it will land
    game.player.position.set(t.x + dx * t.h * 0.6, 0, t.z + dz * t.h * 0.6);
    game.boss.position.set(t.x - 20, 0, t.z);
    D.strike(t.x - dx * 0.3, t.z - dz * 0.3, 0.5, 9, { kind: BLOW.BLUNT, by: 'boss', dx, dz, src: D.swing() });
    assert(t.state === STATE.FALLING && t.colliders.every((c) => !colliders.circles.includes(c)), 'a dead tree struck hard starts to fall; its collider is gone at once');
    step(1 / 60);
    const tell = log.find((e) => e.n === 'combat:tell');
    assert(tell && tell.source === 'world' && tell.tell === TELL.RED && tell.hazard === true && tell.impactIn >= 0.5, `a boss-felled piece tells red: combat:tell, source 'world', impact in ${tell?.impactIn?.toFixed(2)} s (>= 0.5)`);
    let tFlash = -1, tLand = -1;
    for (let i = 0; i < 200 && t.state === STATE.FALLING; i++) {
      step(1 / 60);
      if (tFlash < 0 && log.some((e) => e.n === 'combat:flash')) tFlash = game.time;
    }
    tLand = game.time;
    assert(t.state === STATE.BROKEN && tFlash > 0 && tLand - tFlash >= 0.25 && tLand - tFlash <= 0.36, `its flash comes ${(tLand - tFlash).toFixed(2)} s before it lands (0.25 .. 0.36)`);
    const h = hits.find((x) => x.who === 'hero');
    assert(hits.length === 1 && h && h.tell === TELL.RED && h.blockable === false && h.parryable === false && h.knockdown === true && h.kind === 'crush', 'the hero under it takes one red, unblockable blow that knocks him down');
    assert(h && h.damage >= BREAK.topple.damage * 0.6 - 1e-6 && h.damage <= BREAK.topple.damage * 1.3 + 1e-6, `... of ${h?.damage?.toFixed(1)} (${(BREAK.topple.damage * 0.6).toFixed(1)} .. ${(BREAK.topple.damage * 1.3).toFixed(1)})`);
    assert(!t.body.visible && t.stub.visible && colliders.circles.includes(t.stubCollider), 'its crown comes apart where it lands; the stump stands, with a collider');
    assert(D.wreck.live.some((e) => e.kind === 0 && Math.hypot(e.x - t.x, e.z - t.z) < 1), 'its trunk lies where it fell (wreckage)');
    assert(log.some((e) => e.n === 'world:impact' && e.kind === 'topple') && log.some((e) => e.n === 'world:impact' && e.kind === 'crash'), 'world:impact topple, then crash');
    assert(world.scars.count > 4 && game.shakes > 0 && world.gusts > 0, `the ground is cracked and littered (${world.scars.count} marks), the camera shakes, the grass is blown`);
    // out from under it: nothing
    const t2 = D.list.find((b) => b.kind === 'deadTree' && b.state === STATE.INTACT && !b.wall);
    game.player.position.set(t2.x - 8, 0, t2.z);
    D.topple(t2, 1, 0, 'boss');
    step(2);
    assert(t2.state === STATE.BROKEN && hits.length === 1, 'a hero out from under it is not hit');
    // the hero fells one onto the boss: the boss is hit, the hero never
    const t3 = D.list.find((b) => b.kind === 'deadTree' && b.state === STATE.INTACT && !b.wall);
    game.boss.position.set(t3.x + t3.h * 0.6, 0, t3.z);
    game.player.position.set(t3.x + t3.h * 0.5, 0, t3.z + 0.3);
    D.strike(t3.x - 0.3, t3.z, 0.5, 9, { kind: BLOW.BLUNT, by: 'player', dx: 1, dz: 0, src: D.swing() });
    const before = log.filter((e) => e.n === 'combat:tell').length;
    step(2);
    const bh = hits.find((x) => x.who === 'boss');
    assert(bh && bh.exact === true && bh.heavy === true && bh.damage >= BREAK.topple.bossDamage * 0.6 && bh.posture >= BREAK.topple.bossPosture * 0.6, `a piece the hero fells onto the boss deals ${bh?.damage?.toFixed(0)} damage and ${bh?.posture?.toFixed(0)} posture (exact, heavy)`);
    assert(hits.filter((x) => x.who === 'hero').length === 1 && log.filter((e) => e.n === 'combat:tell').length === before, 'the hero is never hit by what he felled, and it tells nothing');
    // a piece that falls on another breaks or chips it
    const C = build(createCourtyard);
    const P = C.D.list.filter((b) => b.kind === 'pillar' && b.topples);
    let pair = null;
    for (const a of P) for (const b of C.D.list) if (a !== b && b.state === STATE.INTACT && !pair) { const d = Math.hypot(a.x - b.x, a.z - b.z); if (d > 1.5 && d < a.h - 0.3) pair = [a, b]; }
    if (pair) {
      const [a, b] = pair, l = Math.hypot(b.x - a.x, b.z - a.z), hp = b.hp;
      C.D.topple(a, (b.x - a.x) / l, (b.z - a.z) / l, 'world');
      C.step(2.5);
      assert(b.hp < hp || b.state !== STATE.INTACT, `a pillar that falls on a ${b.kind} strikes it`);
    } else out('     (no pillar with a neighbour in its fall: domino check skipped)');
  },

  // ---------------------------------------------------------------- cover stops projectiles until it breaks
  cover() {
    const { D, game, log, step } = build();
    const s = D.list.find((b) => b.kind === 'stone' && b.cover);
    const ax = s.x, az = s.z + 6, bx = s.x, bz = s.z - 6;
    assert(D.coverAt(ax, az, bx, bz, 0.2) === s && near(D.coverT, 0.5, 0.2), `a standing stone between two points is cover (found ${(D.coverT * 12).toFixed(1)} m along a 12 m line)`);
    assert(D.coverAt(ax + 4, az, bx + 4, bz, 0.2) !== s, 'a line 4 m to its side is clear of it');
    const low = D.list.find((b) => b.kind === 'boulder' && b.h < BREAK.cover.minH);
    assert(low && D.coverAt(low.x, low.z + 3, low.x, low.z - 3, 0.2) !== low, `a boulder ${low?.h.toFixed(1)} m high is no cover (< ${BREAK.cover.minH} m)`);
    // bullets: each stopped one takes its share; the stone gives way in the end
    let stopped = 0;
    const hp0 = s.hp;
    for (let i = 0; i < 400 && s.state === STATE.INTACT; i++) {
      if (D.stop(ax, s.z + 2, bx, s.z - 2, 0.3, BREAK.cover.bullet, { kind: BLOW.BLAST, by: 'boss', y: 1 }) === s) stopped++;
      step(0.2);
    }
    const per = BREAK.cover.bullet * BREAK.mats.stone.take.blast;
    assert(s.state !== STATE.INTACT && stopped >= Math.floor(hp0 / per) && stopped <= Math.ceil(hp0 / per) + 1, `a standing stone of ${hp0.toFixed(2)} stops ${stopped} bullets (${per.toFixed(3)} each), then falls`);
    step(3);
    assert(D.coverAt(ax, az, bx, bz, 0.2) !== s && D.stop(ax, az, bx, bz, 0.3, 1) !== s, 'once it is down it covers nothing');
    assert(log.filter((e) => e.n === 'world:impact' && e.kind === 'chip').length >= stopped - 1, 'every stopped bullet chips it (world:impact chip)');
    // two bullets in the same instant: the second is stopped too (it does not chip again)
    const s2 = D.list.find((b) => b.kind === 'stone' && b.cover && b.state === STATE.INTACT);
    const a1 = D.stop(s2.x, s2.z + 2, s2.x, s2.z - 2, 0.3, 0.12), hpA = s2.hp, a2 = D.stop(s2.x, s2.z + 2, s2.x, s2.z - 2, 0.3, 0.12);
    assert(a1 === s2 && a2 === s2 && s2.hp === hpA, 'two bullets in one frame are both stopped; the piece is chipped once');
  },

  // ---------------------------------------------------------------- fire burns where it lands, hurts, and leaves ash
  fire() {
    const { D, world, game, hits, log, step } = build(createForest, (x, z) => (Math.hypot(x - 40, z) < 6 ? 0 : 1));
    const F = world.fire;
    const lit = F.ignite(0, 0, 3, 1);
    assert(lit >= 50 && lit <= 90 && F.count === lit && F.burning(0, 0) > 3, `fire on a 3 m disc of full grass lights ${lit} cells (50..90), ${F.burning(0, 0).toFixed(1)} s to burn`);
    assert(log.some((e) => e.n === 'world:fire' && e.cells === lit), 'world:fire { x, z, radius, cells }');
    assert(F.ignite(0, 0, 3, 1) === 0, 'what burns does not catch again');
    assert(F.ignite(40, 0, 3, 1) === 0, 'bare ground (no grass) does not burn');
    game.player.position.set(0, 0, 0);
    step(FIRE.grace - 0.1);
    assert(hits.length === 0, `no burn in the first ${FIRE.grace} s (a roll through the blast ends outside)`);
    step(2.0);
    const n = hits.length, h = hits[0];
    assert(n >= 3 && n <= 5 && h.kind === 'fire' && h.tell === TELL.NORMAL && h.blockable === true && h.parryable === false && h.damage === FIRE.damage && h.perfect === false && h.plunge === false, `standing in it burns: ${n} ticks of ${FIRE.damage} in 2 s (blockable, never a perfect dodge)`);
    game.player.state = 'roll';
    step(1.0);
    assert(hits.length === n, 'never while he rolls');
    game.player.state = 'idle';
    game.player.position.set(12, 0, 12);
    step(4);
    assert(F.count === 0 && F.burning(0, 0) === 0 && world.scorch.burnAt(0, 0) > 0.95, `it burns out (${world.scorch.burnAt(0, 0).toFixed(2)} char) ...`);
    assert(F.ignite(0, 0, 3, 1) === 0, '... and ash does not burn again');
    assert(hits.length === n, 'out of the fire: no more ticks');
    // wood catches; stone does not
    const t = D.list.find((b) => b.kind === 'deadTree');
    const s = D.list.find((b) => b.kind === 'stone');
    assert(D.ignite(s.x, s.z, 2, 1) === 0 && D.ignite(t.x, t.z, 1, 1) === 1 && t.burn > 5, `a dead tree catches (${t.burn.toFixed(1)} s); a stone does not`);
    assert(log.some((e) => e.n === 'world:impact' && e.kind === 'burn' && e.id === t.id), "world:impact { kind: 'burn' }");
    game.player.position.set(t.x + t.r + 0.6, 0, t.z);
    const n2 = hits.length;
    step(1.5);
    assert(hits.length > n2 && hits[hits.length - 1].kind === 'fire', 'the hero beside a burning tree is burned');
    game.player.position.set(t.x + 9, 0, t.z);
    step(BREAK.burn.time * 1.2);
    assert(t.state === STATE.BROKEN && t.burnt && !t.body.visible && t.stub.visible && log.some((e) => e.n === 'world:impact' && e.kind === 'burnout'), 'it burns through: a stump is left (world:impact burnout)');
    assert(D.ignite(t.x, t.z, 1, 1) === 0, 'what burned through does not catch again');
    // world.ignite's two halves, as world.js wires them
    const lights = game.lights;
    assert(lights && Number.isFinite(game.fx.fire.count), 'flames are heat in the fire field, the blaze has a light');
  },

  // ---------------------------------------------------------------- a boss lifts a piece and throws it
  throw() {
    const { D, world, game, log, colliders, step } = build();
    const b = D.nearest(0, 0, { lift: 1 });
    assert(b && b.lift === 1 && (b.mat === 'wood' || b.kind === 'boulder'), `nearest liftable piece to the centre: a ${b?.kind} ${Math.hypot(b.x, b.z).toFixed(1)} m out`);
    const st = D.list.find((o) => o.kind === 'stone' && o.lift === 2);
    assert(D.nearest(st.x, st.z, { lift: 1, maxDist: 0.5 }) === null && D.nearest(st.x, st.z, { lift: 2, maxDist: 0.5 }) === st, 'a standing stone is only for the Void (lift 2)');
    const fallen = D.list.find((o) => o.lift === 0);
    assert(D.take(fallen) === false, 'a piece nobody can lift is not taken');
    assert(D.take(b) === true && b.state === STATE.HELD && b.colliders.every((c) => !colliders.circles.includes(c)), 'taken: it is held, its collider is gone');
    D.carry(b, b.x + 1, 3, b.z + 1, 0.6, 0.4);
    step(0.1);
    assert(near(b.pivot.position.y, 3, 1e-6) && Math.abs(b.pivot.quaternion.w) < 0.999, 'carry() puts it where the boss holds it, leaning');
    // thrown at another piece: it lands there, bursts, and the blast strikes what stands near
    const target = D.list.filter((o) => o !== b && o.state === STATE.INTACT && o.kind === 'boulder').sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
    const hp = target.hp;
    let landed = null;
    assert(D.throwTo(b, target.x + 0.5, target.z, { time: 0.7, power: 1.4, radius: 2.2, onLand: (o, x, z, r) => (landed = { o, x, z, r }) }) && b.state === STATE.FLYING, 'thrown: it flies');
    let top = 0;
    for (let i = 0; i < 80 && b.state === STATE.FLYING; i++) { step(1 / 60); top = Math.max(top, b.pivot.position.y); }
    assert(b.state === STATE.GONE && !b.body.visible && top > 3.2, `it arcs (top ${top.toFixed(1)} m) and comes apart where it lands`);
    assert(landed && landed.o === b && near(landed.x, target.x + 0.5, 1e-6) && landed.r === 2.2, 'onLand(piece, x, z, radius) is called once, at the target');
    assert(target.hp < hp || target.state !== STATE.INTACT, 'its blast strikes the piece it landed by');
    assert(log.some((e) => e.n === 'world:impact' && e.kind === 'throw') && log.some((e) => e.n === 'world:impact' && e.kind === 'crash' && e.by === 'boss'), 'world:impact throw, then crash');
    assert(world.scars.count > 5, `the landing is cracked and littered (${world.scars.count} marks)`);
    // let go: it drops and bursts
    const c = D.nearest(0, 0, { lift: 1 });
    D.take(c);
    D.carry(c, c.x, 4, c.z);
    assert(D.drop(c) && c.state === STATE.FLYING, 'drop(): a held piece falls');
    step(1.2);
    assert(c.state === STATE.GONE, '... and bursts');
    assert(D.throwTo(c, 0, 0) === false && D.take(c) === false, 'a piece that is gone cannot be thrown or taken');
  },

  // ---------------------------------------------------------------- the fight's reset: everything stands again
  reset() {
    const { D, world, game, colliders, step } = build();
    const n0 = colliders.circles.length, ids = new Set(colliders.circles);
    const trees = D.list.filter((b) => b.kind === 'deadTree');
    D.topple(trees[0], 1, 0, 'boss');
    D.ignite(trees[1].x, trees[1].z, 1, 1);
    D.take(trees[2]);
    const st = D.list.find((b) => b.kind === 'stone' && b.topples);
    D.strike(st.x, st.z, 1, 99, { src: D.swing() });
    const fl = D.list.find((b) => b.kind === 'flagstone');
    const pos = fl.body.geometry.attributes.position, home = pos.array.slice(fl.body.start * 3, (fl.body.start + fl.body.count) * 3);
    D.strike(fl.x, fl.z, 0.5, 5, { src: D.swing() });
    assert(fl.state === STATE.BROKEN && !fl.body.visible && fl.stub.visible && pos.array[fl.body.start * 3 + 1] < -1, 'a flagstone smashed: its slab folds away, its shards show');
    world.fire.ignite(0, 0, 4, 1);
    world.scars.ground(3, 3, 1.5);
    step(1.5);
    D.topple(D.list.find((b) => b.kind === 'tree'), 0, 1, 'player'); // (still falling at the reset)
    step(0.2);
    assert(D.standing < D.list.length - 3 && world.fire.count > 0 && world.scars.count > 0 && D.active.length > 0, `before: ${D.list.length - D.standing} pieces down, ${world.fire.count} cells alight, ${world.scars.count} marks`);
    // (world.restore(), as world.js wires it)
    world.fire.reset();
    world.scars.reset();
    D.reset();
    assert(D.standing === D.list.length && D.list.every((b) => b.hp === b.hpMax && b.body.visible && (!b.stub || !b.stub.visible) && b.burn === 0 && !b.burnt), 'every piece stands again, whole and unburnt');
    assert(D.list.every((b) => b.pivot.position.lengthSq() === 0 && b.pivot.quaternion.x === 0 && b.pivot.quaternion.z === 0 && b.pivot.quaternion.w === 1), '... upright, where it stood');
    assert(home.every((v, i) => pos.array[fl.body.start * 3 + i] === v) && !fl.stub.visible, '... the flagstone whole again, vertex for vertex');
    assert(colliders.circles.length === n0 && colliders.circles.every((c) => ids.has(c)), `the colliders are the same ${n0} circles (no stump's left behind)`);
    assert(world.fire.count === 0 && world.fire.burning(0, 0) === 0 && world.scars.count === 0 && D.active.length === 0, 'no fire, no marks, nothing in motion');
    assert(D.wreckage === 0 && D.wreck.live.length === 0 && D.wreck.pools.every((p) => p.every((e) => !e.on && !e.mesh.visible)) && D.burning === 0, 'no wreckage lies, nothing burns');
    step(1);
    assert(D.standing === D.list.length, 'and it stays so');
    // a second fight breaks things as the first did
    D.strike(st.x, st.z, 1, 99, { src: D.swing() });
    step(3);
    assert(st.state === STATE.BROKEN && st.stub.visible, 'a reset piece breaks again like the first time');
  },

  // ---------------------------------------------------------------- the spatial grid answers like a full scan, and cheaper
  grid() {
    const { D } = build();
    const L = D.list;
    let rs = 7;
    const r01 = () => (rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0) / 4294967296;
    const segD = (px, pz, ax, az, bx, bz) => {
      const abx = bx - ax, abz = bz - az, l2 = abx * abx + abz * abz;
      const t = l2 > 1e-9 ? Math.min(1, Math.max(0, ((px - ax) * abx + (pz - az) * abz) / l2)) : 0;
      return [Math.hypot(ax + abx * t - px, az + abz * t - pz), t];
    };
    let bad = 0;
    for (let i = 0; i < 3000; i++) {
      const ax = (r01() - 0.5) * 90, az = (r01() - 0.5) * 90, a = r01() * 6.283, len = r01() * 14, r = r01() * 1.5;
      const bx = ax + Math.cos(a) * len, bz = az + Math.sin(a) * len;
      // coverAt vs a full scan
      let best = null, bt = 2;
      for (const b of L) {
        if (b.state !== STATE.INTACT || !b.cover) continue;
        const [d, t] = segD(b.x, b.z, ax, az, bx, bz);
        if (d <= b.r + r && t < bt) { bt = t; best = b; }
      }
      const got = D.coverAt(ax, az, bx, bz, r);
      if (got !== best && !(got && best && Math.abs(D.coverT - bt) < 1e-9)) bad++; // (a tie: either is the first)
      // nearest within a reach vs a full scan
      const md = 2 + r01() * 20;
      let nb = null, nd = md;
      for (const b of L) {
        if (b.state !== STATE.INTACT || b.hpMax === Infinity || !(b.lift > 0 && b.lift <= 1)) continue;
        const d = Math.hypot(b.x - ax, b.z - az);
        if (d < nd) { nd = d; nb = b; }
      }
      if (D.nearest(ax, az, { maxDist: md, lift: 1 }) !== nb) bad++;
    }
    assert(bad === 0, `coverAt and nearest on the grid agree with a full scan of ${L.length} pieces (3000 random queries each: ${bad} differ)`);
    // cost: a bullet's step (coverAt) over the grid vs over every piece
    const t0 = performance.now();
    for (let i = 0; i < 20000; i++) D.coverAt(-3 + (i % 7), 4, 2, -6 + (i % 5), 0.3);
    const tGrid = performance.now() - t0;
    const t1 = performance.now();
    for (let i = 0; i < 20000; i++) {
      for (const b of L) if (b.state === STATE.INTACT && b.cover) segD(b.x, b.z, -3 + (i % 7), 4, 2, -6 + (i % 5));
    }
    const tScan = performance.now() - t1;
    assert(tGrid < tScan, `20000 bullet steps: ${tGrid.toFixed(1)} ms on the grid vs ${tScan.toFixed(1)} ms scanning all ${L.length} pieces`);
  },

  // ---------------------------------------------------------------- the wyrm's body wrecks what it meets (no named attack)
  body() {
    // walking: a tree in its way goes down ahead of it; it ploughs through (its trunk does not turn it)
    {
      const W = wyrm();
      const { D, d, game, log, step, colliders } = W;
      const t = D.list.find((b) => b.kind === 'deadTree' && Math.hypot(b.x, b.z) < 20);
      const c0 = colliders.version;
      W.place(t.x, t.z + 9, Math.PI); // 9 m south of it, facing north (fwd = (sin yaw, cos yaw))
      game.player.position.set(t.x, 0, t.z - 22); // (with its AI off it faces the hero: ahead, past the tree)
      const z0 = d.position.z;
      let actions = 0;
      W.run(4.5, () => { d.moveForward(WYRM.walkSpeed[0], 1 / 60); if (d.brain.action) actions++; });
      const felled = log.find((e) => e.n === 'world:impact' && e.id === t.id && (e.kind === 'topple' || e.kind === 'break'));
      assert(t.state !== STATE.INTACT && felled && felled.by === 'boss' && actions === 0, `walking at ${WYRM.walkSpeed[0]} m/s (no attack running) it fells the dead tree in its way (world:impact ${felled?.kind}, by boss)`);
      assert(d.position.z < t.z - 1 && colliders.version > c0, `it walks on through where the tree stood (root ${(t.z - d.position.z).toFixed(1)} m past it): the trunk did not turn it`);
      step(3);
      assert(D.wreckage >= 1 && D.wreck.live.some((e) => e.kind === 0 && Math.hypot(e.x - t.x, e.z - t.z) < 1.5), `its trunk lies where it fell (${D.wreckage} piece(s) of wreckage)`);
    }
    // turning: the tail sweeps what stands behind it
    {
      const W = wyrm();
      const { D, d, game, log } = W;
      const t = D.list.find((b) => b.kind === 'deadTree' && Math.hypot(b.x, b.z) < 22);
      // the root 7 m south of the tree, facing east: the tail lies west; the hero to the north-east turns it
      // round, and the tail swings through the tree
      W.place(t.x, t.z + 7.5, Math.PI / 2);
      game.player.position.set(t.x + 14, 0, t.z - 12);
      const hp = t.hp;
      W.run(2.5);
      // (tuning pass, 2026-11-15: a limb, a wing or the tail only BRUSHES what it passes (BREAK.brush):
      // a turn shakes the pieces round it and breaks only the small ones; it no longer fells the tree
      // behind it, which with the stones a walk felled left a sixth of the clearing after a fight)
      const hit = log.filter((e) => e.n === 'world:impact' && e.by === 'boss');
      const big = new Set(hit.filter((e) => e.kind === 'topple' || e.kind === 'break').map((e) => e.id));
      const felledBig = [...big].map((id) => D.list[id]).filter((b) => b && b.hpMax >= 1.2);
      assert(hit.length > 0 && t.state === STATE.INTACT && !felledBig.length, `turning in place (${(WYRM.turnSpeed[0] * 180 / Math.PI * 0.8).toFixed(0)} deg/s), its body brushes what stands round it (${hit.length} blow(s): ${[...new Set(hit.map((e) => e.kind))].join(', ')}) and fells nothing big (${felledBig.map((b) => b.kind).join(', ') || 'none'}; the tree behind it stands)`);
    }
    // landing: a heavy landing breaks what stands round it; flying low: it shears the crowns it passes
    {
      const W = wyrm();
      const { D, d, game } = W;
      const near = D.list.filter((b) => b.state === STATE.INTACT && b.mat === 'wood' && b.kind === 'deadTree');
      const t = near[2];
      W.place(t.x + 4, t.z, 0);
      game.player.position.set(t.x + 4, 0, t.z + 20);
      let alt = 7;
      W.air(() => alt);
      W.run(1.2);
      const before = D.standing, logsBefore = W.log.length;
      alt = 0;
      W.run(1.2);
      const hits = W.log.slice(logsBefore).filter((e) => e.n === 'world:impact' && e.by === 'boss');
      assert(hits.length > 0 && D.standing < before, `a landing from ${7} m strikes what stands round it: ${hits.length} blow(s), ${before - D.standing} piece(s) down`);
    }
    {
      const W = wyrm();
      const { D, d, game } = W;
      // a rim stand: the wood farthest out on the east side, flown through 4 m up at 12 m/s
      const rim = D.list.filter((b) => b.mat === 'wood' && Math.abs(b.x - 33) < 9 && b.z > -18 && b.z < 16);
      const hp0 = rim.reduce((s, b) => s + b.hp, 0);
      W.place(33, -18, 0);
      game.player.position.set(33, 0, 30);
      W.air(() => 4);
      W.run(0.6, () => { d.position.set(33, 0, -18); d.yaw = 0; });
      const logN = W.log.length;
      // fly south along x = 33, through the stand (placed each frame: a flight's path, not its bound)
      let z = -18;
      W.run(2.8, () => { z += 12 / 60; d.position.set(33, 0, z); d.yaw = 0; });
      const struck = new Set(W.log.slice(logN).filter((e) => e.n === 'world:impact' && e.by === 'boss').map((e) => e.id));
      const hp1 = rim.reduce((s, b) => s + b.hp, 0);
      assert(struck.size >= 2 && hp1 < hp0, `flying low (4 m up, 12 m/s) through a stand on the rim it shears ${struck.size} trees`);
    }
    // what a move of its own is about to take is spared; a reserved piece too
    {
      const W = wyrm();
      const { D, d, game } = W;
      const t = D.list.find((b) => b.kind === 'deadTree' && Math.hypot(b.x, b.z) < 20);
      D.reserve(t, 10);
      W.place(t.x, t.z + 9, Math.PI);
      game.player.position.set(t.x, 0, t.z - 22);
      W.run(4.5, () => d.moveForward(WYRM.walkSpeed[0], 1 / 60));
      assert(t.state === STATE.INTACT && t.hp === t.hpMax, 'a reserved piece (destructibles.reserve: a move is about to take it) is left alone by its body');
    }
  },

  // ---------------------------------------------------------------- wreckage stays, stops nothing, sinks at the cap
  wreck() {
    const { D, world, game, colliders, step } = build();
    const t = D.list.find((b) => b.kind === 'deadTree' && !b.wall);
    const n0 = colliders.circles.length;
    const ml = 0.6 * t.h * BREAK.wreck.trunk[1];
    const coverBefore = D.coverAt(t.x + ml, t.z - 4, t.x + ml, t.z + 4, 0.2);
    D.topple(t, 1, 0, 'boss');
    step(2);
    const e = D.wreck.live.find((w) => w.kind === 0);
    assert(e && e.on && e.mesh.visible && t.stub.visible && Math.abs(e.x - t.x) < 1 && e.dx > 0.99, `a felled tree's trunk lies along its fall (${e?.len.toFixed(1)} m, from its stump)`);
    assert(colliders.circles.length === n0, `its wreckage adds no collider (${n0 - t.colliders.length + 1} circles: the stump's only)`);
    const mx = e.x + e.dx * e.len * 0.6, mz = e.z + e.dz * e.len * 0.6;
    const pos = new THREE.Vector3(mx, 0, mz);
    colliders.resolve(pos, 0.45);
    assert(Math.hypot(pos.x - mx, pos.z - mz) < 1e-6, 'the hero stands on the trunk: nothing pushes him off it');
    assert(D.coverAt(t.x + ml, t.z - 4, t.x + ml, t.z + 4, 0.2) === coverBefore && D.wreck.live.every((w) => !D.list.includes(w)), 'a bullet across the trunk meets what it met before the tree fell (the trunk is no cover)');
    step(30);
    assert(e.on && e.mesh.visible && D.wreck.live.includes(e), 'it is still there 30 s later');
    // a boulder broken leaves a pile; a thrown piece leaves its remains where it lands
    const bo = D.list.find((b) => b.kind === 'boulder' && b.state === STATE.INTACT);
    const w0 = D.wreckage;
    D.strike(bo.x, bo.z, 1, 9, { src: D.swing() });
    assert(D.wreckage === w0 + 1 && D.wreck.live.some((w) => w.kind === 2 && Math.hypot(w.x - bo.x, w.z - bo.z) < 0.5), 'a broken boulder leaves a rubble pile');
    const p = D.nearest(0, 0, { lift: 1, mat: 'wood' });
    D.take(p);
    D.throwTo(p, 2, 3, { time: 0.6 });
    step(1);
    assert(D.wreck.live.some((w) => w.kind === 0 && Math.hypot(w.x + w.dx * w.len * 0.3 - 2, w.z + w.dz * w.len * 0.3 - 3) < 2), 'a thrown tree leaves its trunk where it lands');
    // the cap: past its share the oldest sinks into the ground (never more than the pool)
    const cap = D.wreck._cap(0);
    let fell = 0;
    for (const b of D.list) {
      if (b.mat !== 'wood' || b.state !== STATE.INTACT || !b.topples) continue;
      D.topple(b, 0, 1, 'world');
      if (++fell >= cap + 12) break;
      step(0.15);
    }
    step(4);
    const logs = D.wreck.live.filter((w) => w.kind === 0).length;
    assert(logs <= cap && logs >= cap - 4, `felling ${fell} trees leaves ${logs} trunks lying (the cap ${cap}: the oldest sank)`);
    // the quality factor shrinks the cap
    D.setQuality(QUALITY.LOW);
    step(4);
    const lowCap = D.wreck._cap(0);
    assert(lowCap < cap && D.wreck.live.filter((w) => w.kind === 0).length <= lowCap, `LOW quality: at most ${lowCap} trunks (HIGH ${cap})`);
    // burnt wood: a tree that burned through leaves a black log that smoulders
    D.setQuality(1);
    const bt = D.list.find((b) => b.mat === 'wood' && b.state === STATE.INTACT && b.h > 3);
    D.ignite(bt.x, bt.z, 0.5, 1);
    step(BREAK.burn.time * 1.3);
    assert(bt.burnt && D.wreck.live.some((w) => w.kind === 1 && w.smoulder > 0 && Math.hypot(w.x - bt.x, w.z - bt.z) < 1.5), 'a tree that burned through leaves a black log by its stump, smouldering');
  },

  // ---------------------------------------------------------------- fire spreads from tree to tree, and stops at its cap
  spread() {
    const { D, world, game, log, step } = build();
    game.player.position.set(0, 0, 0);
    // the tree with the most neighbours in reach
    const S = BREAK.spread;
    const wood = D.list.filter((b) => b.mat === 'wood' && b.burns);
    const nb = (b) => wood.filter((o) => o !== b && Math.hypot(o.x - b.x, o.z - b.z) <= S.reach + b.r + o.r + o.leafy * 1.5).length;
    const t = wood.reduce((a, b) => (nb(b) > nb(a) ? b : a));
    D.ignite(t.x, t.z, 0.3, 1);
    let peak = 0, firstSpread = -1;
    for (let i = 0; i < 60 * 20; i++) {
      step(1 / 60);
      peak = Math.max(peak, D.burning);
      if (firstSpread < 0 && log.filter((e) => e.n === 'world:impact' && e.kind === 'burn').length > 1) firstSpread = i / 60;
    }
    const burns = log.filter((e) => e.n === 'world:impact' && e.kind === 'burn').length;
    const cap = Math.max(3, Math.round(S.maxBurning * D.q));
    assert(firstSpread >= S.after && burns >= 2, `a tree with ${nb(t)} neighbours in reach lights one ${firstSpread.toFixed(1)} s after it caught (>= ${S.after} s); ${burns} pieces burned in 20 s`);
    assert(peak <= cap, `never more than ${cap} things alight at once (peak ${peak})`);
    step(40);
    const burned = D.list.filter((b) => b.burnt).length;
    assert(D.burning === 0 && D.list.every((b) => b.gen <= S.gens + (b.wall ? BREAK.wall.gens : 0)), `the blaze burns out: fire passes on at most ${S.gens} times from where it landed (+${BREAK.wall.gens} in the wall) (${burned} trees burned in all, nothing alight 60 s on)`);
    // the light of burning wood is a local glow, one for a cluster (BREAK.burn.glow)
    {
      const Lb = build();
      const added = [];
      const add = Lb.game.lights.add.bind(Lb.game.lights);
      Lb.game.lights.add = (o) => { added.push(o); return add(o); };
      const stand = Lb.D.list.filter((b) => b.mat === 'wood' && Math.hypot(b.x - t.x, b.z - t.z) < 7).slice(0, 5);
      for (const b of stand) Lb.D.ignite(b.x, b.z, 0.2, 1);
      const G = BREAK.burn.glow;
      assert(stand.length >= 3 && added.length <= 2 && added.every((o) => o.radius <= 6 && o.intensity <= G.intensity), `${stand.length} trees alight within 7 m share ${added.length} light(s) of ${added.map((o) => o.radius.toFixed(1)).join(', ')} m (<= 6 m; it was ~16 m each)`);
    }
    // the cap: everything lit at once, nothing spreads past it
    const W = build();
    W.D.setQuality(QUALITY.LOW);
    const capLow = Math.max(3, Math.round(S.maxBurning * W.D.q));
    const many = W.D.list.filter((b) => b.mat === 'wood' && b.burns).slice(0, capLow + 6);
    for (const b of many.slice(0, capLow)) W.D.ignite(b.x, b.z, 0.2, 1);
    const lit0 = W.D.burning;
    let over = 0;
    for (let i = 0; i < 60 * 10; i++) { W.step(1 / 60); if (W.D.burning > Math.max(lit0, capLow)) over++; }
    assert(over === 0, `at LOW quality the fires never pass ${capLow} by spreading (lit ${lit0} at once)`);
    // logs catch from a burning neighbour and in burning grass
    const B = build();
    const tr = B.D.list.find((b) => b.kind === 'deadTree');
    B.D.topple(tr, 1, 0, 'world');
    B.step(2);
    const lg = B.D.wreck.live.find((w) => w.kind === 0);
    const n = B.D.ignite(lg.x + lg.dx, lg.z + lg.dz, 0.5, 1);
    assert(n >= 1 && lg.burn > 0 && B.D.burning >= 1, 'fire landing on a fallen trunk lights it');
    B.game.player.position.set(lg.x + lg.dx * 1.5, 0, lg.z + lg.dz * 1.5 + 0.3);
    const h0 = B.hits.length;
    B.step(2);
    assert(B.hits.length > h0 && B.hits[B.hits.length - 1].kind === 'fire', 'the hero beside a burning trunk is burned');
    B.game.player.position.set(40, 0, 40);
    B.step(BREAK.wreck.burn * 1.4);
    assert(lg.on === false && B.D.wreck.live.some((w) => w.kind === 1), 'it burns through and lies black');
  },

  // ---------------------------------------------------------------- a tree wears down in stages (2026-11-16)
  wear() {
    const { D, log, step, game } = build();
    game.player.position.set(0, 0, 0);
    const A = BREAK.wear.at;
    // an oak, a pine and a dead tree of the wall, struck again and again with a tail's power along the way out
    const pick = (fn) => D.list.filter((b) => b.wall && b.state === STATE.INTACT && fn(b)).sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z))[0];
    const trees = [pick((b) => b.kind === 'tree' && b.body.parts > 5), pick((b) => b.kind === 'tree' && b.cut[0] === 2 && b.body.parts === 5), pick((b) => b.kind === 'deadTree')];
    for (const t of trees) {
      const R = Math.hypot(t.x, t.z), ox = t.x / R, oz = t.z / R;
      const pos = t.body.geometry.attributes.position.array, s = t.body.start * 3;
      const stages = [];
      let blows = 0;
      for (; blows < 12 && t.state === STATE.INTACT; blows++) {
        D.strike(t.x - ox * 0.6, t.z - oz * 0.6, 0.8, 1, { kind: BLOW.BLUNT, by: 'boss', dx: ox, dz: oz, y: 1.5, src: D.swing() });
        if (t.state === STATE.INTACT) stages.push(t.wear);
        step(0.8);
      }
      // (a small tree may skip a stage under one blow: it still shows the first hit, and never goes back)
      const ordered = stages.length >= 1 && stages[0] >= 1 && stages.every((v, i) => i === 0 || v >= stages[i - 1]);
      const wearEv = log.filter((e) => e.n === 'world:impact' && e.kind === 'wear' && e.id === t.id).map((e) => e.power);
      assert(ordered && wearEv.length >= 1 && wearEv.every((p, i) => i === 0 || p > wearEv[i - 1]), `${t.kind} (${t.body.parts} parts, hp ${t.hpMax.toFixed(2)}) at ${R.toFixed(0)} m: stages ${stages.join(' > ')} in ${blows} blows of 1.0, then it falls (world:impact wear ${wearEv.join(', ')})`);
      assert(blows >= 2 && blows <= 6, `... it takes ${blows} blows of a tail's power (2 .. 6: a fight's worth, a hit shows at once)`);
      // dropped parts lie folded under the ground; what stays is where it stood
      let folded = 0;
      for (let p = 0, v0 = 0; p < t.body.parts; p++) {
        const v1 = t.body.ends[p];
        if (!t.body.shown[p]) folded += pos[s + v0 * 3 + 1] < -2 ? 1 : 0;
        v0 = v1;
      }
      assert(folded === t.dropped && t.dropped >= Math.min(t.order.length, t.cut[1] ?? 1), `... ${t.dropped} of its ${t.order.length} crown parts dropped before it fell, their vertices folded away`);
      step(2.5);
      assert(t.state === STATE.BROKEN && !t.body.visible && t.stub.visible, '... it lies felled, its stump stands');
    }
    // a burning tree loses its crown as it burns
    const b = pick((o) => o.kind === 'tree' && o.body.parts > 5);
    D.ignite(b.x, b.z, 0.3, 1);
    const life = b.burnLife;
    step(life * 0.5);
    const mid = b.dropped;
    step(life * 0.6);
    assert(mid >= 1 && mid < b.order.length && b.burnt && b.state === STATE.BROKEN, `a burning oak drops its crown as it burns (${mid} of ${b.order.length} parts gone halfway), then burns to its stump`);
    // inside the clearing trees wear down too, with the toughness they had
    const inner = D.list.find((o) => o.kind === 'deadTree' && !o.wall && o.state === STATE.INTACT);
    const hp = inner.hpMax;
    D.strike(inner.x, inner.z, 0.6, hp * (1 - A[0]) + 0.05, { kind: BLOW.BLUNT, by: 'boss', src: D.swing() });
    assert(inner.state === STATE.INTACT && inner.wear >= 1 && inner.dropped >= 1, `a dead tree inside the clearing (hp ${hp.toFixed(2)}: unchanged) wears down too (stage ${inner.wear})`);
  },

  // ---------------------------------------------------------------- the wyrm's reach into the wall (2026-11-16, the tuning pass)
  // destructibles.wind: a front of wind wears the wall's trees, in the order it reaches them, never past
  // BREAK.wind.floor (wind alone fells nothing), nothing inside the clearing. destructibles.carryFire:
  // fire carried along a ray lights the first tree of the wall, on the wall's own budget (the clearing's
  // is untouched). A broken bone leaves a heap of bone (wreckage.js). reset() forgets all of it.
  reach() {
    const { D, log, step, game, world } = build();
    game.player.position.set(0, 0, 0);
    const wall = D.list.filter((b) => b.wall && b.order.length > 0);
    const inner = D.list.filter((b) => !b.wall);
    const hp0 = new Map(inner.map((b) => [b, b.hp]));
    const L0 = log.length;
    const n = D.wind(-10, 0, 1.4, 50, {});
    step(0.3);
    const early = log.slice(L0).filter((e) => e.n === 'world:impact' && e.kind === 'wear').length;
    step(2.5);
    const worn = wall.filter((b) => b.wear > 0);
    const wearEv = log.slice(L0).filter((e) => e.n === 'world:impact' && e.kind === 'wear');
    const near = worn.filter((b) => Math.hypot(b.x + 10, b.z) < 30).length, far = worn.filter((b) => Math.hypot(b.x + 10, b.z) > 42).length;
    assert(n > 50 && worn.length > 20 && wearEv.length === worn.length && early < wearEv.length, `a front of wind (1.4 from (-10, 0), 50 m) reached ${n} trees of the wall, wore ${worn.length} (world:impact 'wear' ${wearEv.length}; ${early} in its first 0.3 s: it rolls out at ${BREAK.wind.speed} m/s)`);
    assert(near > far, `... more of them near it than far (${near} within 30 m, ${far} past 42 m)`);
    assert(wall.every((b) => b.state === STATE.INTACT && b.hp >= BREAK.wind.floor * b.hpMax - 1e-9) && inner.every((b) => b.hp === hp0.get(b)), `... none felled, none below ${BREAK.wind.floor} of its structure; the clearing's pieces untouched`);
    // again at once: within rehit nothing more
    const h1 = wall.map((b) => b.hp);
    D.wind(-10, 0, 1.4, 50, {});
    step(0.2);
    assert(wall.every((b, i) => b.hp === h1[i] || Math.hypot(b.x + 10, b.z) > 0.2 * BREAK.wind.speed), `... a second front within ${BREAK.wind.rehit} s takes nothing more from the trees it reached`);
    // fire carried along a ray: the first tree of the wall catches, on the wall's budget
    D.reset();
    const lit0 = D._litTokens;
    const b = D.carryFire(0, 0, 1, 0.05, 60, 1);
    assert(b && b.wall && b.burn > 0 && D._wallBurning === 1 && D._litTokens === lit0 && Math.hypot(b.x, b.z) > BREAK.wall.from, `carryFire along +x lit the wall's first tree in its way (${b ? Math.hypot(b.x, b.z).toFixed(1) : '-'} m; the clearing's budget untouched)`);
    let lit = 1;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283;
      const c = D.carryFire(0, 0, Math.cos(a), Math.sin(a), 60, 1);
      if (c && c.burn > 0 && c !== b) lit++;
    }
    assert(lit <= BREAK.wall.fire.bank + 1 && D._wallBurning <= BREAK.wall.fire.maxBurning, `... at once twelve more lit ${lit - 1} (its bank ${BREAK.wall.fire.bank}); ${D._wallBurning} alight in the wall (<= ${BREAK.wall.fire.maxBurning})`);
    const counted = () => D.list.filter((o) => o.wall && o.burn > 0).length;
    step(BREAK.burn.time * 0.5);
    const mid = [D._wallBurning, counted()];
    step(60);
    assert(mid[0] === mid[1] && D._wallBurning === 0 && counted() === 0, `... the wall's count of fires matches what burns (${mid[0]} = ${mid[1]}), and when they have burned out (spread included) it is 0`);
    // a broken bone leaves a heap
    const rib = D.list.find((o) => o.kind === 'elderRib');
    const heaps0 = D.wreck.pools[3].filter((e) => e.on).length;
    if (rib) D.strike(rib.x, rib.z, rib.r + 0.5, 50, { kind: BLOW.BLUNT, by: 'boss', src: D.swing() });
    step(2);
    const heaps = D.wreck.pools[3].filter((e) => e.on).length;
    assert(rib && rib.state !== STATE.INTACT && heaps > heaps0, `a broken ${rib?.kind ?? 'bone'} leaves a heap of bone (heaps lying: ${heaps0} -> ${heaps}; the strike broke its neighbours too)`);
    // the bone heaps keep to their share like every other pool: break every bone piece, drop the
    // quality, and the heaps over the lower cap sink (update() walks all four pools)
    for (const b of D.list) if (b.mat === 'bone' && b.state === STATE.INTACT) D.strike(b.x, b.z, b.r + 0.3, 50, { kind: BLOW.BLUNT, by: 'boss', src: D.swing() });
    step(2);
    const bonePool = D.wreck.pools[3];
    const lying = () => bonePool.filter((e) => e.on && !(e.sink > 0)).length;
    const full = lying();
    D.setQuality(0.3);
    const cap = D.wreck._cap(3);
    step(8);
    const after = lying();
    assert(full > cap && after <= cap, `bone heaps over a lowered cap sink: ${full} lying at full quality, ${after} after the quality drops (its cap ${cap})`);
    D.setQuality(1);
    D.reset();
    assert(D._wq.n === 0 && D._wallBurning === 0 && D.list.every((b) => b.state === STATE.INTACT && b.wear === 0) && D.wreck.pools[3].every((e) => !e.on), 'reset(): no front waiting, nothing alight, the wall and the bones whole again');
  },

  // ---------------------------------------------------------------- the wall falls away from the arena; it is restored whole
  wall() {
    const { D, log, step, game, hits, colliders } = build();
    const treeMesh = D.list.find((b) => b.kind === 'tree').body.mesh;
    const home = treeMesh.geometry.attributes.position.array.slice();
    const n0 = colliders.circles.length;
    // a far tree (60 m) felled by a blow from the arena's side: falls outward, tells nothing, leaves its log
    const far = D.list.filter((b) => b.wall && b.kind === 'tree' && Math.hypot(b.x, b.z) > 58)[0];
    const tells0 = log.filter((e) => e.n === 'combat:tell').length;
    const R = Math.hypot(far.x, far.z), ox = far.x / R, oz = far.z / R;
    D.strike(far.x, far.z, 0.6, 20, { kind: BLOW.BLUNT, by: 'boss', dx: -ox, dz: -oz, src: D.swing() });
    assert(far.state === STATE.FALLING && far.dx * ox + far.dz * oz >= BREAK.wall.out - 1e-6, `a wall tree at ${R.toFixed(0)} m struck toward the arena falls OUT of it (its way · out = ${(far.dx * ox + far.dz * oz).toFixed(2)} >= ${BREAK.wall.out})`);
    step(2.5);
    assert(far.state === STATE.BROKEN && far.quiet && log.filter((e) => e.n === 'combat:tell').length === tells0 && D.wreck.live.some((e) => e.kind === 0 && Math.hypot(e.x - far.x, e.z - far.z) < 1.5), 'it cannot reach the hero\'s ground: no tell, no strip; its trunk lies where it fell');
    // the rim: a tree whose fall can reach the bound still tells red; most fall outward
    const rim = D.list.filter((b) => b.wall && b.kind !== 'cinderBough' && (b.kind === 'tree' || b.kind === 'deadTree') && Math.hypot(b.x, b.z) < 34);
    let out = 0;
    for (const b of rim) {
      const r = Math.hypot(b.x, b.z);
      D.strike(b.x, b.z, 0.5, 20, { kind: BLOW.BLUNT, by: 'boss', dx: -b.x / r + 0.3, dz: -b.z / r, src: D.swing() });
      if (b.dx * b.x + b.dz * b.z > 0) out++;
    }
    step(3);
    assert(rim.length >= 6 && out === rim.length, `the wall's first row (${rim.length} trees within 34 m), all struck inward: every one falls out of the arena`);
    // a burning stand, a worn tree: then the reset puts every vertex of the tree mesh back
    const w = D.list.find((b) => b.wall && b.kind === 'tree' && b.state === STATE.INTACT && Math.hypot(b.x, b.z) > 45);
    D.strike(w.x, w.z, 0.5, w.hpMax * 0.6, { kind: BLOW.BLUNT, by: 'boss', src: D.swing() });
    D.ignite(w.x + 6, w.z, 2, 1);
    D.take(D.list.find((b) => b.wall && b.kind === 'tree' && b.state === STATE.INTACT));
    step(1);
    D.reset();
    const pos = treeMesh.geometry.attributes.position.array;
    let diff = 0;
    for (let i = 0; i < pos.length; i++) if (pos[i] !== home[i]) diff++;
    assert(diff === 0 && colliders.circles.length === n0 && D.list.every((b) => b.wear === 0 && b.lean === 0 && (!b.stub || !b.stub.visible)), `world.restore(): every one of the tree mesh's ${pos.length / 3} vertices is back where it was (${diff} differ), the stumps are folded away, the colliders the same ${n0}`);
    // fairness: a boss blow inside the clearing still fells a tree there with its red tell (unchanged)
    assert(hits.length === 0, 'none of it touched the hero at the centre');
  },

  // ---------------------------------------------------------------- the Elder Wyrm's skeleton, the Cinder Tree, the nest break in pieces
  landmarks() {
    const { D, set, colliders, log, step } = build();
    const kinds = (re) => D.list.filter((b) => re.test(b.kind));
    const elder = kinds(/^elder/), ribs = kinds(/^elderRib$/), cinder = kinds(/^cinder/), nest = kinds(/^nest/);
    assert(elder.length >= 30 && ribs.length === 18 && elder.every((b) => b.mat === 'bone' && b.ranged && b.digits), `the Elder Wyrm's skeleton is ${elder.length} bone pieces (${ribs.length} ribs, ${kinds(/^elderSpine$/).length} runs of the spine, the skull, the jaw, the horns, the tail ...)`);
    assert(elder.reduce((a, b) => a + b.colliders.length, 0) === ELDER_N, `its ${ELDER_N} colliders are shared out among its pieces`);
    assert(cinder.length === 6 && kinds(/^cinderBough$/).length === 5 && nest.length === 15, `the Cinder Tree: ${cinder.length} pieces (5 boughs, the trunk); the nest: ${nest.length} (14 ribs, the skull)`);
    const bf = set.bonfire;
    assert(!D.list.some((b) => Math.hypot(b.x - bf.x, b.z - bf.z) < 2), 'the bonfire is no piece: it stays');
    // a rib comes apart over a few tail blows, not one
    const rib = ribs.find((b) => b.colliders.length > 0) ?? ribs[0];
    let n = 0;
    while (rib.state === STATE.INTACT && n < 12) {
      D.strike(rib.x, rib.z, 0.8, 1, { kind: BLOW.BLUNT, by: 'boss', src: D.swing() });
      n++;
      step(0.3);
    }
    assert(n >= 2 && n <= 5 && rib.state === STATE.BROKEN && !rib.body.visible && rib.colliders.every((c) => !colliders.circles.includes(c)), `a rib of the elder wyrm breaks under ${n} tail blows (2 .. 5); its range folds away, its colliders go`);
    assert(log.some((e) => e.n === 'world:impact' && e.kind === 'break' && e.mat === 'bone' && e.id === rib.id), "world:impact { kind: 'break', mat: 'bone' }");
    // the Cinder Tree's trunk holds while its boughs stand
    const trunk = cinder.find((b) => b.kind === 'cinderTrunk');
    D.strike(trunk.x, trunk.z, 1, 3, { kind: BLOW.BLUNT, by: 'boss', src: D.swing() });
    const took = trunk.hpMax - trunk.hp;
    assert(Math.abs(took - 3 * BREAK.mats.wood.take.blunt * BREAK.guarded) < 1e-6, `with its boughs standing its trunk takes ${BREAK.guarded} of a blow (${took.toFixed(2)} of 3 x ${BREAK.mats.wood.take.blunt})`);
    for (const b of cinder) if (b !== trunk) D.strike(b.x, b.z, 0.5, 20, { kind: BLOW.BLUNT, by: 'boss', src: D.swing() });
    D.strike(trunk.x, trunk.z, 1, 20, { kind: BLOW.BLUNT, by: 'boss', src: D.swing() });
    step(0.5);
    assert(cinder.every((b) => b.state === STATE.BROKEN) && trunk.stub.visible && colliders.circles.includes(trunk.stubCollider), 'its boughs gone, the trunk breaks to its charred stump (with a collider)');
    // bough fire: a bough catches like wood
    D.reset();
    const bough = cinder.find((b) => b.kind === 'cinderBough');
    assert(D.ignite(bough.x, bough.z, 1, 1) >= 1 && bough.burn > 0, 'a bough of the Cinder Tree catches fire');
    const skull = nest.find((b) => b.kind === 'nestSkull');
    D.strike(skull.x, skull.z, 1, 20, { kind: BLOW.BLAST, by: 'boss', src: D.swing() });
    assert(skull.state === STATE.BROKEN, "the nest's great skull breaks");
  },

  // ---------------------------------------------------------------- counts, bones, debris by quality, and a rampage's cost
  budget() {
    const W = wyrm();
    const { D, d, game, world, U, step } = W;
    const bones = rigidBones(U).count;
    const by = {};
    for (const b of D.list) by[b.kind] = (by[b.kind] ?? 0) + 1;
    out(`     forest: ${D.list.length} pieces (${Object.entries(by).map(([k, n]) => `${k} ${n}`).join(', ')}); wreckage pools ${D.wreck.pools.map((p) => p.length).join(' / ')}`);
    // (664 since every tree of the wall and the landmarks break, 2026-11-16; 183 on 2026-11-15, 80 before)
    assert(D.list.length >= 600 && D.list.length <= 760, `${D.list.length} breakables in Cinderwood (600..760)`);
    assert(bones <= 1023 - 60, `${bones} bones in all with the wyrm (${D.batch.bones} the world's), under the 1023 slots with room for the hero (~140)`);
    // debris by quality: one boulder's break
    const one = (q) => {
      const B = build();
      B.D.setQuality(q);
      const b = B.D.list.find((o) => o.kind === 'boulder');
      const a0 = B.game.fx.alpha.count + B.game.fx.add.count;
      B.D.strike(b.x, b.z, 1, 9, { src: B.D.swing() });
      return B.game.fx.alpha.count + B.game.fx.add.count - a0;
    };
    const hi = one(QUALITY.HIGH), lo = one(QUALITY.LOW);
    assert(lo <= hi * 0.6 && lo > 0, `LOW quality throws ${lo} debris glyphs for a boulder's break (HIGH ${hi})`);
    // a 60 s rampage: the wyrm runs circles through the clearing, turning, while meteors land and the wood burns
    gc();
    let worst = 0, sum = 0, frames = 0, peakFx = 0, peakFire = 0, peakBurn = 0;
    const frameMs = new Float64Array(60 * 60);
    let a = 0;
    const R = 19;
    W.place(R, 0, Math.PI);
    game.player.position.set(0, 0, 0);
    for (let i = 0; i < 60 * 60; i++) {
      a += (8 / R) / 60;
      const ux = Math.cos(a) * R, uz = Math.sin(a) * R;
      d.position.set(ux, 0, uz);
      d.yaw = Math.atan2(-Math.sin(a), Math.cos(a)) + Math.sin(i / 90) * 0.6; // (tangent, swinging)
      game.time += 1 / 60;
      d.update(1 / 60);
      if (i % 50 === 0) {
        const mx = Math.cos(a + 1) * 14, mz = Math.sin(a + 1) * 14;
        // a meteor lands (world.impact + ignite, as world.js wires them)
        D.strike(mx, mz, 3, 1.5, { kind: BLOW.BLAST, by: 'boss', src: D.swing() });
        world.scars.ground(mx, mz, 1.5);
        world.fire.ignite(mx, mz, 1.6, 0.7);
        D.ignite(mx, mz, 1.6, 0.7);
      }
      const t0 = performance.now();
      D.update(1 / 60);
      const ms = performance.now() - t0;
      world.fire.update(1 / 60);
      world.scars.update(1 / 60, game.time);
      world.scorch.update(1 / 60);
      game.fx.alpha.update(1 / 60, game.time);
      game.fx.add.update(1 / 60, game.time);
      game.fx.fire.update(1 / 60);
      worst = Math.max(worst, ms);
      frameMs[frames] = ms;
      sum += ms;
      frames++;
      peakFx = Math.max(peakFx, game.fx.alpha.count + game.fx.add.count);
      peakFire = Math.max(peakFire, game.fx.fire.count);
      peakBurn = Math.max(peakBurn, D.burning);
    }
    const down = D.list.length - D.standing;
    out(`     rampage 60 s: ${down} pieces down, ${D.wreckage} wreckage, ${world.scars.count} marks; destructibles.update avg ${(sum / frames).toFixed(3)} ms, worst ${worst.toFixed(2)} ms; peak glyphs ${peakFx}, fire blobs ${peakFire}, alight ${peakBurn}`);
    assert(down >= 20, `the rampage wrecks the clearing (${down} pieces down)`);
    // (the budget of a frame is read on the 99.9th percentile, the 4th slowest of the 3600 frames, and the
    // single slowest frame gets a ceiling of its own: one frame's wall-clock time is the machine's as much
    // as the code's. Measured 2026-11-16, alone and with four suites beside it: avg 0.010 - 0.012 ms,
    // p99.9 0.37 - 0.71 ms, the slowest frame 1.1 - 1.8 ms, every time frame 83 (the first trees to fall:
    // their code's first run), on this build and on `main` alike; CI, its four suites on one shared
    // runner, put that one frame at 4.06 ms against the old `worst < 4`. A hitch of the code's own (a
    // whole mesh rebuilt in a frame) costs tens of ms and still fails the ceiling; many slow frames fail
    // the percentile.)
    const p999 = Float64Array.from(frameMs.subarray(0, frames)).sort()[Math.floor(frames * 0.999) - 1];
    assert(sum / frames < 0.5 && p999 < 1.5 && worst < 8, `destructibles.update: avg ${(sum / frames).toFixed(3)} ms, 99.9th percentile ${p999.toFixed(2)} ms, worst ${worst.toFixed(2)} ms a frame (budget: avg < 0.5, p99.9 < 1.5, worst < 8 in node)`);
    assert(peakBurn <= Math.max(3, Math.round(BREAK.spread.maxBurning)) + 6, `fires alight at the peak: ${peakBurn}`);
    // allocation in the hot paths this owns: a steady frame (the body sweeping, wood burning, logs
    // smouldering, hot ground, the marks) creates no object, array or closure. Measured as heap growth
    // over 2000 frames after a GC, against the same loop without the hot paths. What is left is V8
    // boxing doubles passed to calls (the burning wood's touch / burnCircle, the grid's cells: ~0.7 KB a
    // frame, measured 2026-11-15; the body's 23 sweeps go through sweepRec, which took 2.6 KB down to it),
    // not objects this code makes.
    const B = wyrm();
    // (three trees inside the clearing: in the wall's dense stands the fire spreads and trees burn through
    // and smoulder in the measure, events, not a steady frame; the wall's cost is the rampage's above)
    const tr = B.D.list.filter((b) => b.mat === 'wood' && b.state === STATE.INTACT && Math.hypot(b.x, b.z) < 30).slice(0, 3);
    for (const b of tr) B.D.ignite(b.x, b.z, 0.2, 40); // (burning for the whole measure; the fire field takes the flames)
    B.D.topple(B.D.list.find((b) => b.kind === 'deadTree' && b.state === STATE.INTACT), 1, 0, 'world');
    B.step(3);
    B.world.scorch.burnCircle(0, 0, 4, 0.2, 1);
    B.place(0, 6, 0);
    B.game.events.emit = B.emitRaw; // (the test's own event log allocates: off for the measure)
    B.world.scars.cap = 60; // (so the marks' records are all made before the measure, and recycled in it)
    const loop = (frames, hot) => {
      for (let i = 0; i < frames; i++) {
        B.game.time += 1 / 60;
        const step = i % 200 < 100 ? 0.07 : -0.07;
        for (const h of B.d._hurtPool) h.x += step; // its hurt spheres move as a walk would (the rig is not this module's)
        if (hot) {
          B.d._wreck(1 / 60);
          B.D.update(1 / 60);
          B.world.scorch.update(1 / 60);
          B.world.scars.update(1 / 60, B.game.time);
        }
      }
    };
    loop(3000, true); // warm (JIT, pools, the marks' records)
    loop(3000, false);
    gc();
    let h0 = process.memoryUsage().heapUsed;
    loop(2000, false);
    const base = process.memoryUsage().heapUsed - h0;
    gc();
    h0 = process.memoryUsage().heapUsed;
    loop(2000, true);
    const grew = process.memoryUsage().heapUsed - h0 - base;
    assert(grew / 2000 < 2048, `2000 frames of the body sweeping, wood burning, logs smouldering: ${(grew / 2000).toFixed(0)} bytes a frame over the bare loop (< 2 KB: no object, array or closure a frame; the rest is V8 boxing call arguments)`);
  },
  // ---------------------------------------------------------------- a piece draws where it is (its matrices are placed, not auto-updated)
  // (last: it draws on the destructibles' cosmetic stream, which the scenarios after it would see)
  placed() {
    // (2026-11-16: the pieces are a tree outside the scene, their nodes do not auto-update; destructibles
    // `_place` puts a piece's world matrices right when it moves. The batch draws each body from its
    // matrixWorld: here every body's must equal what three would compute from the transforms, in every
    // state a piece can be in)
    const C = build(createCourtyard);
    const { D, step } = C;
    const m = new THREE.Matrix4();
    const wrong = () => {
      let bad = 0;
      for (const b of D.list) {
        if (b.def.look === 'range' && !b.node.parent) continue;
        for (const o of [b.body, b.stub, b.held]) {
          if (!o?.isMesh || !o.visible) continue;
          // what three would make of it: the chain's local matrices, freshly composed
          m.identity();
          for (let n = o; n && n !== D.pieces; n = n.parent) {
            const L = new THREE.Matrix4().compose(n.position, n.quaternion, n.scale);
            m.premultiply(L);
          }
          const a = o.matrixWorld.elements, e2 = m.elements;
          if (e2.some((v, i) => Math.abs(v - a[i]) > 1e-4)) bad++;
        }
      }
      return bad;
    };
    assert(wrong() === 0, 'built: every body draws where it stands');
    const pil = D.list.filter((b) => b.kind === 'pillar' && b.topples && b.state === STATE.INTACT);
    D.strike(pil[0].x, pil[0].z, 0.3, 0.2, { kind: BLOW.CUT, dx: 1, dz: 0, src: D.swing() });
    step(4 / 60);
    assert(pil[0].shake > 0 && wrong() === 0, 'shaken: mid-shudder it draws where its pivot is');
    D.topple(pil[1], 1, 0, 'world');
    step(0.4);
    assert(pil[1].state === STATE.FALLING && wrong() === 0, 'toppling: mid-fall it draws where it is going over');
    const top = D.list.find((b) => b.kind === 'colossus' && b.base);
    D.topple(top, 1, 0, 'world');
    step(0.7);
    assert(top.state === STATE.FALLING && wrong() === 0, 'a colossus coming off its cut: drawn where it is');
    const bo = D.list.find((b) => b.kind === 'boulder' && b.lift > 0 && b.state === STATE.INTACT);
    D.take(bo);
    D.carry(bo, bo.x + 1, 2.5, bo.z, 0.6, 1.2);
    const fl = D.floor.find((b) => b.state === STATE.INTACT);
    D.take(fl);
    D.carry(fl, fl.x, 1.8, fl.z, 0.3, 0.5);
    assert(wrong() === 0, 'carried: a boulder and a slab in a boss\'s hands are drawn there');
    D.throwTo(bo, bo.x + 6, bo.z, { time: 0.8 });
    step(0.3);
    assert(bo.state === STATE.FLYING && wrong() === 0, 'thrown: drawn in the air where it flies');
    step(3);
    D.reset();
    assert(wrong() === 0 && D.list.every((b) => b.pivot.position.lengthSq() === 0), 'restored: every piece drawn where it stood');
    const w = D.wreck.pools.flat().every((e) => e.mesh.matrixWorld.equals(e.mesh.matrix));
    assert(w, 'the wreckage\'s meshes are placed as they lie down (their world matrix is their own)');

    // (2026-11-16, the merge with ADR-120: Cinderwood's trees and landmarks are 'range' pieces POSED by
    // rewriting their vertices (destructibles RangeBody.pose), never nodes. In each state ADR-120 added
    // (a stage reached, the lean, a tree falling, carried, thrown, its crown burning down, the reset)
    // every shown vertex must be its home turned by the pivot (and the lean) about the base, no tree may
    // join the pieces' tree, nothing may join the scene, and the rigid pieces beside it still draw where
    // they are)
    const F = build();
    const FD = F.D;
    const qL = new THREE.Quaternion(), ax = new THREE.Vector3(), v = new THREE.Vector3(), qq = new THREE.Quaternion();
    const off = (b) => {
      const body = b.body, a = body.geometry.attributes.position.array, s = body.start * 3, H = body.home;
      qq.copy(b.pivot.quaternion);
      if (b.lean > 1e-4) qq.multiply(qL.setFromAxisAngle(ax.set(b.ldz, 0, -b.ldx), b.lean));
      const p = b.pivot.position;
      let worst = 0;
      for (let part = 0, v0 = 0; part < body.ends.length; part++) {
        const v1 = body.ends[part];
        if (body.visible && body.shown[part]) {
          for (let k = v0; k < v1; k += 5) {
            v.set(H[k * 3] - b.x, H[k * 3 + 1], H[k * 3 + 2] - b.z).applyQuaternion(qq);
            worst = Math.max(worst, Math.abs(v.x + b.x + p.x - a[s + k * 3]), Math.abs(v.y + p.y - a[s + k * 3 + 1]), Math.abs(v.z + b.z + p.z - a[s + k * 3 + 2]));
          }
        }
        v0 = v1;
      }
      return worst;
    };
    const scene = () => {
      let inScene = 0, auto = 0, ranged = 0;
      FD.root.traverse(() => inScene++);
      FD.pieces.traverse((o) => { if (o !== FD.pieces && o.matrixAutoUpdate) auto++; });
      for (const b of FD.list) if (b.ranged && b.node.parent) ranged++;
      return inScene <= 4 && auto === 0 && ranged === 0;
    };
    const fwrong = () => {
      let bad = 0;
      for (const b of FD.list) {
        if (b.ranged) continue;
        for (const o of [b.body, b.stub]) {
          if (!o?.isMesh || !o.visible) continue;
          m.identity();
          for (let n = o; n && n !== FD.pieces; n = n.parent) m.premultiply(new THREE.Matrix4().compose(n.position, n.quaternion, n.scale));
          if (m.elements.some((x, i) => Math.abs(x - o.matrixWorld.elements[i]) > 1e-4)) bad++;
        }
      }
      return bad;
    };
    const TOL = 2e-3; // (float32 vertices 70 m out)
    const trees = FD.list.filter((b) => b.kind === 'tree' && !b.wall && b.state === STATE.INTACT && b.order.length > 1 && b.topples && b.lift > 0).sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z));
    const [t1, t2, t3, t4] = trees;
    // a stage and the lean (its last stage: it creaks over along the blow)
    t1.hp = t1.hpMax * (BREAK.wear.at[2] - 0.02);
    FD._wearTo(t1, 1, 0, 'boss');
    FD._wake(t1);
    F.step(BREAK.wear.leanTime * 0.5);
    assert(t1.wear === 3 && t1.lean > 0.02 && t1.dropped >= 1 && off(t1) < TOL && scene(), `a tree at its last stage: ${t1.dropped} parts dropped, leaning ${t1.lean.toFixed(2)} rad, its vertices where its pose puts them (off ${off(t1).toExponential(1)} m); no node of it anywhere`);
    // a rigid piece shuddering beside it, and a tree falling
    const st = FD.list.find((b) => !b.ranged && b.topples && b.state === STATE.INTACT && b.mat === 'stone');
    FD.strike(st.x, st.z, 0.3, 0.2, { kind: BLOW.CUT, dx: 1, dz: 0, src: FD.swing() });
    FD.topple(t2, 0, 1, 'world');
    F.step(4 / 60);
    assert(st.shake > 0 && fwrong() === 0 && scene(), 'a stone of the circle mid-shudder draws where its pivot is, while a tree goes over beside it');
    F.step(0.3);
    assert(t2.state === STATE.FALLING && off(t2) < TOL && scene(), `a tree mid-fall is posed where it is going over (off ${off(t2).toExponential(1)} m)`);
    // a tree in the wyrm's jaws, then thrown
    FD.take(t3);
    FD.carry(t3, t3.x + 1, 2, t3.z, 0.5, 1);
    const carried = off(t3);
    FD.throwTo(t3, t3.x + 8, t3.z, { time: 0.8 });
    F.step(0.3);
    assert(carried < TOL && t3.state === STATE.FLYING && off(t3) < TOL && scene(), `a tree carried, then thrown: posed where it is held (off ${carried.toExponential(1)} m) and where it flies (${off(t3).toExponential(1)} m)`);
    // a crown burning down
    FD.ignite(t4.x, t4.z, 0.3, 1);
    F.step(t4.burnLife * 0.5);
    assert(t4.burn > 0 && t4.dropped >= 1 && off(t4) < TOL && scene(), `a burning tree drops its crown part by part (${t4.dropped} gone), what is left where it stands`);
    F.step(4);
    FD.reset();
    const back = [t1, t2, t3, t4].every((b) => b.body.visible && b.body.shown.every((x) => x === 1) && off(b) < 1e-6);
    assert(back && fwrong() === 0 && scene(), 'restored: the trees stand whole where they stood, every rigid piece drawn where it stood, nothing joined the scene');
  },

  water() {
    // The `i++` map (world/riverWorld.js + world/riverWorld/*): a ~500 m four-act open world with four
    // custom ASCII water bodies (arcane pool, graveyard bog, dawn brook, morning pond), a 3-stage
    // storm -> twilight -> morning sky, streamed point lights under MAX_PL and pooled weather that
    // expires. None of it touches Cinderwood or any other existing map.
    const F = build(createRiverWorld);
    const w = F.set.water;
    const game = F.game;
    const plain = createForest(createSharedUniforms(), new Colliders());
    assert(getLevel('i++')?.id === 'i++' && getLevel('i')?.id === 'i++' && levelFromSearch('?level=i++')?.id === 'i++' && levelFromSearch('?level=i%2B%2B')?.id === 'i++' && levelFromSearch('?level=river')?.id === 'i++', '?level=i++ / i / i%2B%2B / river pick the separate i++ map');
    assert(LEVELS.some((L) => L.id === 'i++') && F.set.worldId === 'i++' && !plain.water, 'i++ has its own set with water; the existing Cinderwood set is unchanged and has none');
    assert(!!w && w.group.parent === F.set.group, 'the water lives in the set\'s own group (hidden with the world)');

    // the four water bodies: sizes, styles and ASCII pass-through material
    const bodies = w.bodies ?? [];
    const byName = Object.fromEntries(bodies.map((b) => [b.mesh.name, b]));
    assert(bodies.length === 4 && byName.cursedArcanePool && byName.graveyardBogPool && byName.dawnBrookPool && byName.greatMorningPond, 'four custom water bodies are built: arcane pool, graveyard bog, dawn brook, morning pond');
    const pond = byName.greatMorningPond;
    assert(pond && pond.r >= 16 && pond.r <= 18, `the Great Morning Pond has a 16-18 m radius (${pond?.r} m)`);
    assert(bodies.every((b) => b.material.blending === THREE.NoBlending && b.material.fragmentShader.includes('uStyle')), 'every water body uses the custom glyph-field shader with NO blending (ASCII pass-through)');
    assert(bodies.every((b) => [0.0, 0.25, 0.55, 1.0].includes(b.style) && b.material.uniforms.uStyle.value === b.style), 'each body has its own style: arcane 0, bog 0.25, brook 0.55, pond 1.0');
    let geoBad = 0;
    for (const b of bodies) {
      const p = b.mesh.geometry.attributes.position;
      for (let i = 0; i < p.array.length; i += 13) if (!Number.isFinite(p.array[i])) geoBad++;
    }
    assert(geoBad === 0 && pond && pond.mesh.geometry.attributes.position.count > 60, 'water geometry is finite and smooth (high-segment discs)');
    assert(bodies.every((b) => b.material.uniforms.uStones?.value?.length === 10), 'every water body carries the 10-slot standing-stone reflection uniform');
    assert(byName.cursedArcanePool.material.uniforms.uStones.value.some((v) => v.w === 1), 'the Arcane Pool receives its standing-stone reflection anchors');
    assert(bodies.every((b) => /skyRefl/.test(b.material.fragmentShader) && /lightRefl/.test(b.material.fragmentShader) && /playerK/.test(b.material.fragmentShader)), 'water shaders mirror the current sky, nearby lanterns and the player glow');
    assert(/stoneRefl/.test(byName.cursedArcanePool.material.fragmentShader) && /koi/.test(pond.material.fragmentShader), 'the Arcane Pool reflects standing stones and the Morning Pond has drifting koi glints');
    assert(typeof w.grassFactor === 'function' && w.grassFactor(0, 0) === 1 && w.grassHeight(0, 0) === 1, 'water keeps 1:1 grass factors so world.js grass wrapping is a no-op (the set owns its density)');
    assert(F.set.grass.replace === true && F.set.grass.density(pond.x + 1, pond.z) === 0, 'grass is bare in the Morning Pond');
    assert(F.set.grass.density(pond.x, pond.z + pond.r + 9) > 0.5, 'the Morning Sanctuary meadow around the pond is lush');

    assert(w.update(0, game) === undefined && w.update(NaN, game) === undefined, 'water update tolerates 0 and NaN dt');
    w.setQuality(0.3); w.setQuality(1);

    // continuous day-night ambience: the whole map shares one looping time-of-day clock
    const a = F.set.ambience;
    assert(!!a && typeof a.setup === 'function' && typeof a.update === 'function' && typeof a.setTimeOfDay === 'function', 'i++ has its own continuous day-night ambience controller');
    a.setup(game);
    const life = a.life;
    assert(life && typeof life.stats === 'function' && life.stats().trailReady, 'i++ builds its pooled living-world module (god-rays, wildlife, birds, trail, ward ring)');
    assert(F.U.uTrailTex?.value?.isTexture && F.U.uTrailBounds?.value?.w === 0, 'the grass-trail shader hook starts disabled until the hero walks');
    const focus = F.U.uFocus.value;
    const DT = 1 / 60;
    let bad = 0;
    const step = (n) => {
      for (let i = 0; i < n; i++) {
        game.time += DT;
        a.update(DT, game);
        game.lights.update(DT, focus);
        game.fx.alpha.update(DT, game.time);
        game.fx.add.update(DT, game.time);
        const vals = [F.U.uAmbient.value.r, F.U.uMoonColor.value.r, F.U.uMoonDir.value.x, F.U.uFogColor.value.r, F.U.uFogNear.value, F.U.uFogFar.value, F.U.uBiomeTint.value];
        if (!vals.every(Number.isFinite)) bad++;
        if (!game.scene.background?.isColor || !game.scene.background.equals(F.U.uFogColor.value)) bad++;
        if (game.lights.lights.length > MAX_PL) bad++;
      }
    };
    const sumLight = () => game.lights.lights.reduce((n, l) => n + (Number.isFinite(l.current) ? l.current : 0), 0);
    const bf = F.world.bonfire ?? F.set.bonfire;
    const g0 = F.world.gusts ?? 0;

    // ---- Morning (0.10): fresh crisp light, cool-gold low sun, pond mist, god-rays, butterflies, pollen ----
    a.setTimeOfDay(0.10);
    focus.set(pond.x, 0, pond.z - pond.r - 1);
    game.player.position.set(focus.x, 0, focus.z);
    game.player.state = 'idle';
    game.player.yaw = 0;
    step(7 * 60);
    const sMorn = life.stats();
    const morning = {
      amb: F.U.uAmbient.value.r, fogFar: F.U.uFogFar.value, fogNear: F.U.uFogNear.value,
      fr: F.U.uFogColor.value.r, fb: F.U.uFogColor.value.b, moonY: F.U.uMoonDir.value.y,
      tint: F.U.uBiomeTint.value, light: sumLight(), add: game.fx.add.count, alpha: game.fx.alpha.count,
    };
    assert(bad === 0, 'ambience simulation: every sky uniform is finite, scene.background tracks U.uFogColor, lights never exceed MAX_PL');
    assert(a.last.phaseName === 'morning' && a.last.morningK > 0.8, `the clock reaches morning (phase ${a.last.phase.toFixed(2)})`);
    assert(morning.tint > 0.95 && morning.fogFar > 100 && morning.fogNear > 30 && morning.amb > 0.1, `morning is fresh and open: biome tint ${morning.tint.toFixed(2)}, fog ${morning.fogNear.toFixed(0)}-${morning.fogFar.toFixed(0)} m, ambient ${morning.amb.toFixed(2)}`);
    assert(sMorn.godRays > 0 && sMorn.shaftGlyphs > 0 && sMorn.butterflies > 0 && sMorn.pollen > 0, `morning emits god-rays (${sMorn.godRays}), butterflies (${sMorn.butterflies}) and pollen (${sMorn.pollen})`);
    assert(morning.add > 15 && morning.alpha > 10 && morning.add < 1200 && morning.alpha < 1200, `weather is pooled and bounded (${morning.add} additive, ${morning.alpha} alpha alive)`);
    assert(game.lights.lights.length + 1 <= MAX_PL, `streamed light pool + bonfire light stays under MAX_PL (${game.lights.lights.length + 1} <= ${MAX_PL})`);
    const lit = game.lights.lights.filter((l) => l.current > 0.001);
    assert(lit.length >= 1 && lit.length <= 5 && lit.every((l) => [l.x, l.y, l.z, l.current].every(Number.isFinite)), `the light streamer lights the closest landmarks/lanterns around the focus (${lit.length} of 5 slots on)`);

    // ---- Afternoon (0.38): bright warm daylight, high sun, farthest visibility ----
    a.setTimeOfDay(0.38);
    step(5 * 60);
    const sAft = life.stats();
    const afternoon = { amb: F.U.uAmbient.value.r, fogFar: F.U.uFogFar.value, moonY: F.U.uMoonDir.value.y, tint: F.U.uBiomeTint.value };
    assert(a.last.phaseName === 'afternoon' && a.last.afternoonK > 0.8, 'the clock reaches afternoon');
    assert(afternoon.amb > morning.amb && afternoon.fogFar > morning.fogFar && afternoon.moonY > morning.moonY && afternoon.tint > 0.9, `afternoon is brighter, higher-sun and farther-seeing (fog ${afternoon.fogFar.toFixed(0)} m, sun height ${afternoon.moonY.toFixed(2)})`);
    assert(sAft.butterflies > sMorn.butterflies && sAft.pollen > sMorn.pollen, 'afternoon keeps butterflies and pollen alive');

    // ---- Evening (0.64): amber-rose golden hour, fireflies start, lanterns wake up ----
    const firefly0 = life.stats().fireflies;
    a.setTimeOfDay(0.64);
    step(7 * 60);
    const sEve = life.stats();
    const evening = {
      amb: F.U.uAmbient.value.r, fogFar: F.U.uFogFar.value,
      fr: F.U.uFogColor.value.r, fb: F.U.uFogColor.value.b, light: sumLight(),
    };
    assert(a.last.phaseName === 'evening' && a.last.eveningK > 0.8, 'the clock reaches evening');
    assert(evening.fr > evening.fb * 1.4 && evening.amb < afternoon.amb && evening.fogFar < afternoon.fogFar && evening.fogFar < 100, `evening is a warm amber-rose golden hour (fog r ${evening.fr.toFixed(2)} > b ${evening.fb.toFixed(2)}, visibility ${evening.fogFar.toFixed(0)} m)`);
    assert(sEve.fireflies > firefly0 && sEve.godRays > sMorn.godRays, 'evening brings fireflies and warm amber god-rays');
    assert(evening.light > morning.light * 2 && a.last.glowK > 1.1, `lanterns and rune pools glow stronger at dusk (${evening.light.toFixed(1)} vs morning ${morning.light.toFixed(1)})`);

    // ---- Night (0.86): first at the pond (lantern/rune glow strongest), then the stormy ruins ----
    a.setTimeOfDay(0.86);
    focus.set(pond.x, 0, pond.z - pond.r - 1);
    step(6 * 60);
    const nightPondLight = sumLight();
    assert(nightPondLight > morning.light * 2, `lanterns and rune pools glow strongest at night around the pond (${nightPondLight.toFixed(1)} vs morning ${morning.light.toFixed(1)})`);
    focus.set(bf.x + 2, 0, bf.z + 2);
    game.player.position.set(focus.x, 0, focus.z);
    step(16 * 60);
    const sNight = life.stats();
    const night = {
      amb: F.U.uAmbient.value.r, fogFar: F.U.uFogFar.value, fr: F.U.uFogColor.value.r, fb: F.U.uFogColor.value.b,
      tint: F.U.uBiomeTint.value, light: sumLight(), add: game.fx.add.count, alpha: game.fx.alpha.count,
    };
    assert(bad === 0, 'night simulation stays finite: sky uniforms, scene background and light pool');
    assert(a.last.phaseName === 'night' && a.last.nightK > 0.8, 'the clock reaches night');
    assert(night.amb < morning.amb * 0.5 && night.fogFar < 60 && night.fogFar < morning.fogFar && night.tint < 0.35 && night.fb > night.fr, `night is deep indigo with tight fog (ambient ${night.amb.toFixed(3)}, visibility ${night.fogFar.toFixed(0)} m)`);
    assert((F.world.gusts ?? 0) > g0, 'night lightning fires grass gusts');
    assert(sNight.birdBursts > 0 && sNight.birdsSpawned > 0, 'night lightning startles a flock of silhouette birds out of the trees');
    assert(night.add > 15 && night.alpha > 10 && night.add < 1200 && night.alpha < 1200, `night weather is pooled and bounded (${night.add} additive, ${night.alpha} alpha alive)`);
    assert(night.light > morning.light && a.last.glowK > 1.1, `night lanterns stay lit on the ruins side (${night.light.toFixed(1)} vs morning ${morning.light.toFixed(1)})`);
    assert(sNight.fireflies > sEve.fireflies && sNight.godRays > sEve.godRays, 'fireflies keep drifting at night under faint silver god-rays');

    // ---- continuity: the clock wraps smoothly from deep night back into morning ----
    const w0 = a.sample(0.999), w1 = a.sample(0.001);
    const wrapDelta = Math.max(
      Math.abs(w0.ambient[0] - w1.ambient[0]), Math.abs(w0.fogColor[0] - w1.fogColor[0]),
      Math.abs(w0.fogNear - w1.fogNear), Math.abs(w0.tint - w1.tint),
    );
    assert(wrapDelta < 0.05, `the day-night clock wraps smoothly from night back to morning (delta ${wrapDelta.toFixed(4)})`);
    assert(['morning', 'afternoon', 'evening', 'night'].every((n, i) => a.sample([0.1, 0.38, 0.64, 0.88][i]).phaseName === n), 'the clock covers morning, afternoon, evening and night');
    const phases = [0.1, 0.38, 0.64, 0.88].map((p) => a.sample(p));
    assert(phases[1].fogFar > phases[0].fogFar && phases[3].fogFar < phases[0].fogFar && phases[0].ambient[0] > phases[3].ambient[0], 'afternoon has the widest visibility and night the tightest, darkest sky');
    a.update(NaN, game); a.update(0, game);

    // ---- life: wet footprints leaving the pond and the grass-bend trail ----
    a.setTimeOfDay(0.16);
    focus.set(pond.x, 0, pond.z);
    game.player.position.set(pond.x, 0, pond.z);
    step(4);
    const preWalk = life.stats();
    for (let i = 0; i < 110; i++) {
      game.player.position.z += 0.25;
      focus.copy(game.player.position);
      step(1);
    }
    const postWalk = life.stats();
    assert(postWalk.footprints > preWalk.footprints && postWalk.wet > 0, `stepping out of a water pool leaves wet footprints (${postWalk.footprints - preWalk.footprints})`);
    assert(postWalk.trailStamps > preWalk.trailStamps && postWalk.trailStrength > 0 && F.U.uTrailBounds.value.w === 1 && F.U.uTrailBounds.value.z === 64, 'walking bends and flattens a grass trail map and enables the opt-in grass bounds');
    assert(F.U.uTrailTex.value?.image?.width === 96 && postWalk.trailReady, 'the grass trail uses the pooled 96 x 96 texture');
    a.setVisible(false);
    assert(F.U.uTrailBounds.value.w === 0, 'hiding the world disables the grass trail hook');
    a.setVisible(true);
    assert(F.U.uTrailBounds.value.w === 1, 'showing the world restores the grass trail hook');

    // ---- life: blue-ash ward ring, enemy embers/flinch, heavy-spell bird burst ----
    const beforeWard = life.stats();
    let reacted = '';
    const wp = game.player.position;
    game.spells = { targets: [{ x: wp.x + 1.2, z: wp.z, dead: false, brain: { startReact(k) { reacted = k; } } }] };
    game.events.emit('player:ward', { on: true, duration: 8 });
    const afterWard = life.stats();
    assert(afterWard.wardRings === beforeWard.wardRings + 1 && afterWard.wardMarks > beforeWard.wardMarks, 'Spell #1 stamps a fading blue-ash ember ring wherever it erupts');
    assert(afterWard.enemyReacts === beforeWard.enemyReacts + 1 && reacted === 'flinch' && afterWard.enemyEmbers > beforeWard.enemyEmbers, 'enemies near the blue-fire ring take lingering blue embers and a flinch reaction');
    game.events.emit('player:ward', { on: false, duration: 0 });
    assert(life.stats().wardRings === afterWard.wardRings, 'the end of the ward does not stamp another ring');
    game.spells = undefined;
    step(5 * 60); // let earlier lightning birds land before the heavy-spell burst
    const beforeBirds = life.stats();
    game.events.emit('player:spell', { spell: 'destruct', name: 'Destructive Spell' });
    const afterBirds = life.stats();
    assert(afterBirds.birdBursts > beforeBirds.birdBursts && afterBirds.birdsSpawned > beforeBirds.birdsSpawned && afterBirds.activeBirds > 0, 'a heavy spell startles the silhouette bird flock from nearby trees');

    // emission stops -> every particle expires back to its pool
    let t = game.time;
    for (let i = 0; i < 1600; i++) {
      t += DT;
      game.fx.alpha.update(DT, t);
      game.fx.add.update(DT, t);
    }
    assert(game.fx.alpha.count === 0 && game.fx.add.count === 0, 'every raindrop, leaf, god-ray, bird, ember and mist wisp expires back to the pool');
  },

};
const near = (a, b, eps) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
function near0(a, b, eps = 1e-6) {
  return near(a, b, eps);
}

const names = SCEN === 'all' ? Object.keys(S) : [SCEN];
for (const n of names) {
  if (!S[n]) { out(`unknown scenario ${n}`); process.exit(2); }
  out(`\n== WORLD ${n.toUpperCase()}`);
  try {
    S[n]();
  } catch (err) {
    fails++;
    out('FAIL', `${n} threw: ${err?.stack ?? err}`);
  }
}
if (errors.length) { fails++; out('FAIL console errors:\n  ' + errors.slice(0, 8).join('\n  ')); }
out(fails ? `\n${fails} FAILED` : '\nall world checks passed');
process.exit(fails ? 1 : 0);
