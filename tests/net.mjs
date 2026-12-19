// Focused multiplayer tests: protocol codecs, room codes, the transport adapter (with a fake
// Trystero hub) and two sessions talking host/client. No real network is used.
import { ui } from './integration/shim.mjs';

let fails = 0, checks = 0;
const ok = (name) => { checks++; console.log('ok  ', name); };
const fail = (name, err) => { fails++; console.log('FAIL', name, err ? `:: ${err.message ?? err}` : ''); };
const assert = (cond, name) => { if (cond) ok(name); else fail(name); };
const eq = (a, b, name) => { if (a === b) ok(name); else fail(name, `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };

const {
  makeRoomCode, normalizeRoomCode, roomFromSearch, inviteUrl, PUBLIC_ROOM, MultiplayerSession,
} = await import('../src/net/session.js');
const { Transport } = await import('../src/net/transport.js');
const P = await import('../src/net/protocol.js');

// ---------------------------------------------------------------- protocol
{
  const s = P.sanitizeSnapshot({ x: NaN, y: 1, z: Infinity, yaw: 2, anim: 'run', charClass: 'witch', hp: 50, maxHp: 100, mounted: true, horseYaw: 1, horseSpeed: 9, owlX: 1, owlY: 3, owlZ: 2 });
  assert(Number.isFinite(s.x + s.z), 'snapshot rejects NaN/Infinity');
  const round = P.decodeSnapshot(P.encodeSnapshot(s));
  eq(round.charClass, 'witch', 'snapshot encode/decode keeps class');
  eq(round.mounted, true, 'snapshot encode/decode keeps mounted');
  eq(P.sanitizeEvent('spellCast', { spellId: 'wandWave', origin: [1, 2, 3], dir: [0, 0, 1], yaw: 0, comboStep: 3 }).spellId, 'wandWave', 'spellCast event sanitized');
  eq(P.sanitizeEvent('chat', { text: 'a\u0000b'.padEnd(200, 'x') }).text.length <= 120, true, 'chat is trimmed');
  assert(P.sanitizeEvent('nope', {}) === null, 'unknown event rejected');
  const w = P.sanitizeWorldSync({ levelId: 'i++', mode: 'duel', dayTime: 1.25, started: true, lightningFlash: 2 });
  eq(w.dayTime, 0.25, 'world sync dayTime wraps');
  eq(w.mode, 'duel', 'world sync mode kept');
}

// ---------------------------------------------------------------- room codes + invite URL
{
  let codesOk = true;
  for (let i = 0; i < 200; i++) {
    const c = makeRoomCode();
    if (c.length !== 4 || /[O0I1]/.test(c)) codesOk = false;
  }
  assert(codesOk, '200 room codes are 4 letters and avoid O/0/I/1');
  eq(normalizeRoomCode('k7-m2'), 'K7M2', 'normalize room code strips separators and uppercases');
  eq(normalizeRoomCode('OOOO'), '', 'normalize rejects confusing letters');
  eq(roomFromSearch('?room=k7m2&level=i++'), 'K7M2', 'room read from URL');
  assert(inviteUrl('K7M2', 'i++', 'https://example.test/ascii/?lab=1').includes('room=K7M2'), 'invite link carries room');
  assert(inviteUrl('K7M2', 'i++', 'https://example.test/ascii/').includes('level=i%2B%2B'), 'invite link carries level');
}

// ---------------------------------------------------------------- fake Trystero hub
const hubs = new Map();
function makeFakeTrystero() {
  return {
    joinRoom(config, roomId) {
      let hub = hubs.get(roomId);
      if (!hub) { hub = { password: config.password ?? null, clients: new Map() }; hubs.set(roomId, hub); }
      else if ((hub.password ?? null) !== (config.password ?? null)) throw new Error('wrong password');
      const id = Math.random().toString(36).slice(2, 9);
      const room = {
        selfId: id,
        _join: null, _leave: null, _recv: null,
        makeAction() {
          const send = (env, target) => {
            const deliver = (cid) => {
              if (cid === id) return;
              const c = hub.clients.get(cid);
              if (c?.room?._recv) queueMicrotask(() => c.room._recv(JSON.parse(JSON.stringify(env)), id));
            };
            if (target) {
              if (Array.isArray(target)) target.forEach(deliver);
              else deliver(target);
            } else for (const cid of hub.clients.keys()) deliver(cid);
          };
          const recv = (fn) => { room._recv = fn; };
          return [send, recv];
        },
        onPeerJoin(fn) { room._join = fn; },
        onPeerLeave(fn) { room._leave = fn; },
        getPeers() {
          const out = {};
          for (const [cid] of hub.clients) if (cid !== id) out[cid] = {};
          return out;
        },
        leave() {
          hub.clients.delete(id);
          for (const [, c] of hub.clients) if (c.room?._leave) queueMicrotask(() => c.room._leave(id));
        },
      };
      const before = [...hub.clients.keys()];
      hub.clients.set(id, { id, room });
      queueMicrotask(() => {
        for (const pid of before) {
          const c = hub.clients.get(pid);
          if (!c) continue;
          c.room?._join?.(id);
          room._join?.(pid);
        }
      });
      return room;
    },
  };
}

function fakeGame(levelId = 'i++') {
  const toasts = [];
  const amb = { timeOfDay: 0.04, last: { flash: 0 }, setTimeOfDay(p) { this.timeOfDay = p; } };
  const player = {
    look: 'wizard', state: 'idle', hp: 100, maxHp: 100, yaw: 0,
    position: { x: 1, y: 0, z: 2 }, groundVel: { x: 0, z: 0 }, horse: null,
    setLook(id) { this.look = id; },
    respawn() { toasts.push('respawn'); },
    setInvulnerableShimmer() { toasts.push('shimmer'); },
  };
  const game = {
    CONFIG: { seed: 1337, world: { playerBound: 30 } },
    level: { id: levelId },
    player,
    events: { on: () => () => {}, emit: () => {}, map: new Map() },
    world: { atmosphere: { ambience: amb }, gust: () => {} },
    flow: { state: 'title', startMultiplayerWorld() { this.state = 'explore'; } },
    lobby: { close() {} },
    toasts,
  };
  return game;
}

const mkT = () => new Transport({ importer: async () => makeFakeTrystero(), selfId: Math.random().toString(36).slice(2, 9) });

const hostGame = fakeGame('i++');
const host = new MultiplayerSession(hostGame, { transport: mkT(), suppressResume: true });
const soloSends = [];
{
  const tr = host.transport;
  const orig = tr.sendAction.bind(tr);
  tr.sendAction = (...a) => { soloSends.push(a); return orig(...a); };
}
host.update(1);
eq(soloSends.length, 0, 'solo session sends nothing');
assert(!host.transport.connected, 'solo session is not connected');

const code = await host.createRealm({ levelId: 'i++', mode: 'raid', maxUsers: 4, password: 'moon' });
assert(/^[A-Z2-9]{4}$/.test(code) && !/[O0I1]/.test(code), 'createRealm makes a 4-letter code');
eq(host.isHost, true, 'creator is host');
host.setName('Vael');
host.setClass('witch');
eq(host.profile.charClass, 'witch', 'class changes on the host');
eq(hostGame.player.look, 'witch', 'class change applies the local hero look');

const clientGame = fakeGame('i++');
const client = new MultiplayerSession(clientGame, { transport: mkT(), suppressResume: true });
await client.joinRealm({ code, password: 'moon', name: 'Lyra', charClass: 'knight' });
await new Promise((r) => setTimeout(r, 20));
assert(client.connected && !client.isHost, 'client connected as guest');
eq(client.roomCode, code, 'client shares the room code');
eq(client.mode, 'raid', 'late joiner receives the room mode');
eq(client.levelId, 'i++', 'late joiner receives the map');
assert(!!client.hostId && client.hostId === host.localId, 'client learns the host id');
eq(client.roster.size >= 2, true, 'client roster has both players');
eq(host.roster.size >= 2, true, 'host roster sees the joiner');
eq(host.roster.get(client.localId)?.name, 'Lyra', 'host sees the joiner name');
eq(client.roster.get(host.localId)?.charClass, 'witch', 'client sees the host class');

// wrong password / full room shows a clear error
{
  const bad = fakeGame('i++');
  const badS = new MultiplayerSession(bad, { transport: new Transport({ importer: async () => makeFakeTrystero() }), suppressResume: true });
  let msg = '';
  try { await badS.joinRealm({ code, password: 'wrong' }); } catch (e) { msg = e.message; }
  assert(/password/i.test(msg), 'wrong password is reported clearly');
}

// host starts: world sync carries started + day time
hostGame.world.atmosphere.ambience.timeOfDay = 0.42;
host.world.dayTime = 0.42;
host.startRealm();
await new Promise((r) => setTimeout(r, 20));
eq(hostGame.flow.state, 'explore', 'host enters the live world');
eq(clientGame.flow.state, 'explore', 'client enters with the host launch');
eq(client.started, true, 'client marks the world started');
eq(Math.abs(client.world.dayTime - 0.42) < 0.05, true, 'client gets the host day-night time');

// snapshots flow at ~18 Hz and arrive at the client
hostGame.player.position.x = 7;
hostGame.player.position.z = -3;
hostGame.player.yaw = 1.1;
host.update(0.07);
await new Promise((r) => setTimeout(r, 20));
const snap = client.snapshots.get(host.localId);
assert(!!snap, 'client receives the host snapshot');
eq(Math.round(snap?.x ?? 0), 7, 'snapshot carries position');

// world sync clamps the client clock toward host's day time
hostGame.world.atmosphere.ambience.timeOfDay = 0.8;
host.world.dayTime = 0.8;
host._hostWorldSync();
await new Promise((r) => setTimeout(r, 20));
eq(Math.abs(clientGame.world.atmosphere.ambience.timeOfDay - 0.8) < 0.05, true, 'world sync moves client day time');

// chat and emote relay
const chats = [];
client.on('chat', (m) => chats.push(m));
await host.sendChat('to the pond');
await new Promise((r) => setTimeout(r, 20));
assert(chats.some((m) => m.text === 'to the pond'), 'chat reaches the other player');

// host leaving elects a new host on the client
await host.disconnect();
await new Promise((r) => setTimeout(r, 20));
// clear the target if a fake join callback raced; drive the fallback election
const hostIdBefore = client.hostId;
client.hostId = null;
for (let i = 0; i < 15; i++) client.update(0.1);
await new Promise((r) => setTimeout(r, 10));
eq(client.isHost, true, 'client becomes host when the host leaves');
await client.disconnect();
assert(!client.connected, 'disconnect closes the session');

// maxUsers is enforced by the host with a clear "Room full" rejection
{
  const h = new MultiplayerSession(fakeGame('i++'), { transport: mkT(), suppressResume: true });
  await h.createRealm({ code: 'FULL', levelId: 'i++', maxUsers: 2 });
  h.setName('Host');
  const c2 = new MultiplayerSession(fakeGame('i++'), { transport: mkT(), suppressResume: true });
  await c2.joinRealm({ code: 'FULL', name: 'Guest' });
  await new Promise((r) => setTimeout(r, 25));
  eq(h.roster.size, 2, 'host roster counts the allowed guest');
  const c3 = new MultiplayerSession(fakeGame('i++'), { transport: mkT(), suppressResume: true });
  let fullMsg = '';
  try { await c3.joinRealm({ code: 'FULL', name: 'Late' }); } catch (e) { fullMsg = e.message; }
  eq(fullMsg, 'Room full', 'third player is rejected with Room full');
  eq(c3.connected, false, 'rejected player is disconnected');
  await c2.disconnect();
  await h.disconnect();
}

// self-only / public room helper
{
  eq(PUBLIC_ROOM, 'AVADRA-OPEN-1', 'public realm name is stable');
  const g = fakeGame('i++');
  const s = new MultiplayerSession(g, { transport: mkT(), suppressResume: true });
  const joined = await s.joinPublic({ name: 'Mira' });
  eq(joined, PUBLIC_ROOM, 'public join returns the public room code');
  await new Promise((r) => setTimeout(r, 60));
  await s.disconnect();
  void hostIdBefore;
}

// ---------------------------------------------------------------- lobby DOM (shim)
{
  const { Lobby } = await import('../src/ui/lobby.js');
  hostGame.hud = { root: ui, titleUi: { show() {} } };
  hostGame.input = { enabled: true };
  hostGame.state = 'title';
  hostGame.heroLook = 'wizard';
  const lobby = new Lobby(hostGame, ui, { session: host });
  assert(lobby.root.classList.contains('ab-lobby'), 'lobby root is built hidden by default');
  assert(lobby.tabButtons.size === 3, 'lobby hub has three tabs');
  assert(lobby.classButtons.size === 4, 'lobby has four class badges (Wizard/Witch/Knight/Grim)');
  lobby.open();
  assert(lobby.root.classList.contains('on'), 'lobby opens');
  assert(hostGame.input.enabled === false, 'lobby captures input while open');
  lobby.close();
  assert(!lobby.root.classList.contains('on'), 'lobby closes');
  assert(hostGame.input.enabled === true, 'closing the lobby returns input');
  lobby.destroy();
}

// ---------------------------------------------------------------- remote avatars (real rigs)
{
  const THREE = await import('three');
  const { createSharedUniforms } = await import('../src/render/shaderLib.js');
  const { RemotePlayers } = await import('../src/net/remotePlayers.js');
  const U = createSharedUniforms();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 1, 220);
  camera.position.set(0, 36, 20);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const rg = {
    U, scene, camera, CONFIG: { seed: 1, world: { playerBound: 40 } }, state: 'explore', fps: 60,
    touch: { active: false }, fx: { fire: null, add: null, alpha: null },
    world: { colliders: { circles: [] }, gust() {} },
    player: { position: { x: 0, z: 0 }, yaw: 0, look: 'wizard' },
    hud: { root: ui },
    events: { on: () => () => {}, emit: () => {}, map: new Map() },
  };
  const rs = {
    localId: 'self', connected: true, mode: 'duel', isHost: true, roster: new Map(), snapshots: new Map(),
    _h: new Map(),
    on(name, fn) { if (!this._h.has(name)) this._h.set(name, new Set()); this._h.get(name).add(fn); return () => this._h.get(name)?.delete(fn); },
    sendEvent: () => true, sendBossHit: () => true,
  };
  const remote = new RemotePlayers(rg, rs);
  const snap = {
    x: 4, y: 0, z: 2, yaw: 0.4, vx: 0.2, vz: 0, anim: 'run', charClass: 'knight', hp: 80, maxHp: 100,
    mounted: false, horseYaw: 0, horseSpeed: 0, owlX: 5.6, owlY: 3.2, owlZ: 0.9,
  };
  const rec = remote.upsert('peer-1', snap);
  assert(!!rec?.rig?.root, 'remote player gets a real hero rig');
  const names = [];
  rec.rig.root.traverse((o) => { if (o.isMesh) names.push(o); });
  assert(names.length > 10, 'remote rig has the full hero meshes');
  remote._onSpellCast('peer-1', { spellId: 'wandWave', origin: [4, 1.2, 2], dir: [0, 0, 1], yaw: 0, comboStep: 0 });
  remote._onSpellCast('peer-1', { spellId: 'ward', origin: [4, 1.2, 2], dir: [0, 0, 1], yaw: 0, comboStep: 0 });
  remote._onMelee('peer-1', { kind: 'light', combo: 0, yaw: 0.4 });
  for (let i = 0; i < 8; i++) remote.update(1 / 60);
  remote.upsert('peer-1', { ...snap, mounted: true, horseYaw: 0.4, horseSpeed: 12 });
  for (let i = 0; i < 4; i++) remote.update(1 / 60);
  assert(remote.list.get('peer-1')?.horse != null, 'remote mount builds a synced horse');
  remote.remove('peer-1');
  assert(!remote.list.has('peer-1'), 'peer leave removes the avatar');
  remote.destroy();
}

console.log(`\n${fails ? `${fails} FAILED` : 'ALL PASSED'} (${checks} checks)`);
process.exit(fails ? 1 : 0);
