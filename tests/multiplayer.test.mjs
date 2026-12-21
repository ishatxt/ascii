import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import {
  DEFAULT_NAME,
  NAME_MAX,
  NAME_MIN,
  generateRandomName,
  loadSavedClass,
  loadSavedName,
  loadShowNameTag,
  sanitizeProfileName,
  saveProfileClass,
  saveProfileName,
  saveShowNameTag,
  validateProfileName,
} from '../src/net/profile.js';
import {
  getDefaultServerUrl,
  isMixedContentWs,
  normalizeServerUrl,
  resolveServerUrl,
} from '../src/net/client.js';
import { RoomManager } from '../server/rooms.js';
import { attachMultiplayerServer } from '../server/index.js';

function makeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test('profile name sanitization and validation', () => {
  assert.equal(sanitizeProfileName('  <b>Ash   Knight</b>  '), 'bAsh Knight/b');
  assert.equal(sanitizeProfileName('   '), DEFAULT_NAME);
  assert.equal(sanitizeProfileName('a'.repeat(30)).length, NAME_MAX);

  assert.equal(validateProfileName('').ok, false);
  assert.equal(validateProfileName('A').ok, false);
  assert.match(validateProfileName('A').error, new RegExp(String(NAME_MIN)));
  assert.equal(validateProfileName('Cinderblade').ok, true);
  assert.equal(validateProfileName('Cinderblade').name, 'Cinderblade');

  const rand = generateRandomName(() => 0);
  assert.equal(rand.length >= NAME_MIN && rand.length <= NAME_MAX, true);

  const storage = makeStorage();
  assert.equal(loadSavedName(storage), DEFAULT_NAME);
  saveProfileName('Moonwarden', storage);
  assert.equal(loadSavedName(storage), 'Moonwarden');
  assert.equal(loadSavedClass('knight', storage), 'knight');
  saveProfileClass('grim', storage);
  assert.equal(loadSavedClass('wizard', storage), 'grim');
  assert.equal(loadShowNameTag(storage), true);
  saveShowNameTag(false, storage);
  assert.equal(loadShowNameTag(storage), false);
});

test('server URL resolution handles same-origin /ws and mixed-content guards', () => {
  const httpsLoc = { protocol: 'https:', host: 'avadra.example.com', search: '' };
  assert.equal(getDefaultServerUrl(httpsLoc), 'wss://avadra.example.com/ws');
  assert.equal(isMixedContentWs('ws://localhost:8080', httpsLoc), true);
  assert.equal(isMixedContentWs('wss://avadra.example.com/ws', httpsLoc), false);

  // Ignores stale ws://localhost:8080 saved in localStorage when running on https:
  const stale = makeStorage({ avadra_mp_server: 'ws://localhost:8080' });
  assert.equal(resolveServerUrl(httpsLoc, stale), 'wss://avadra.example.com/ws');

  // Respects valid ?server= query override
  const withParam = { protocol: 'https:', host: 'avadra.example.com', search: '?server=wss://custom.example.com/mp/' };
  assert.equal(resolveServerUrl(withParam, stale), 'wss://custom.example.com/mp');
  assert.equal(normalizeServerUrl('http://invalid.example.com'), null);
});

test('RoomManager handles create, join, password, host handoff, and PvP combat', () => {
  const rm = new RoomManager();
  const { room } = rm.createRoom(
    { id: 'h1', name: 'HostOne', charClass: 'knight' },
    { level: 'cinderwood', mode: 'pvp', isPublic: true, password: 'secret' },
  );
  assert.equal(rm.listPublicRooms().length, 1);
  assert.equal(rm.joinRoom({ id: 'g1', name: 'Guest', charClass: 'wizard' }, room.code, 'wrong').error, 'Wrong password.');
  const joined = rm.joinRoom({ id: 'g1', name: 'Guest', charClass: 'wizard' }, room.code, 'secret');
  assert.equal(joined.error, undefined);

  room.started = true;
  const hit1 = rm.applyPvpHit(room, 'h1', 'g1', 50, 'cleave', { x: 0, y: 1, z: 6 });
  assert.equal(hit1.hp, 50);
  assert.equal(hit1.killed, false);
  const hit2 = rm.applyPvpHit(room, 'h1', 'g1', 60, 'cleave', { x: 0, y: 1, z: 6 });
  assert.equal(hit2.killed, true);
  assert.equal(hit2.attackerKills, 1);
  assert.equal(hit2.targetDeaths, 1);

  const left = rm.leaveRoom('h1');
  assert.equal(left.newHostId, 'g1');
});

function connectWs(url) {
  const msgs = [];
  const waiters = [];
  const ws = new WebSocket(url);
  ws.on('message', (data) => {
    const parsed = JSON.parse(data.toString('utf8'));
    const idx = waiters.findIndex((w) => w.pred(parsed));
    if (idx >= 0) {
      const [w] = waiters.splice(idx, 1);
      clearTimeout(w.timer);
      w.resolve(parsed);
    } else {
      msgs.push(parsed);
    }
  });
  const waitFor = (pred, label = 'msg', ms = 3000) => {
    const hit = msgs.findIndex(pred);
    if (hit >= 0) return Promise.resolve(msgs.splice(hit, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${label}`)), ms);
      waiters.push({ pred, resolve, timer });
    });
  };
  const send = (obj) => ws.send(JSON.stringify(obj));
  const open = new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  return { ws, open, waitFor, send };
}

test('two real WebSocket clients can create, join, rename, start, sync state, fight, and chat', async () => {
  const server = http.createServer((req, res) => { res.writeHead(200); res.end('ok'); });
  const mp = attachMultiplayerServer(server, { path: '/ws' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  const a = connectWs(wsUrl);
  const b = connectWs(wsUrl);
  try {
    await Promise.all([a.open, b.open]);
    const wA = await a.waitFor((m) => m.type === 'welcome', 'welcome A');
    const wB = await b.waitFor((m) => m.type === 'welcome', 'welcome B');
    assert.ok(wA.id && wB.id && wA.id !== wB.id);

    a.send({ type: 'create_room', name: 'Ashwalker', charClass: 'knight', level: 'cinderwood', mode: 'pvp', isPublic: true });
    const created = await a.waitFor((m) => m.type === 'room_joined', 'room_joined A');
    const code = created.room.code;
    assert.equal(code.length, 4);

    b.send({ type: 'join_room', code, name: 'OldName', charClass: 'wizard' });
    const [joinedB, seenJoinA] = await Promise.all([
      b.waitFor((m) => m.type === 'room_joined', 'room_joined B'),
      a.waitFor((m) => m.type === 'player_joined' && m.player.id === wB.id, 'player_joined A'),
    ]);
    assert.equal(joinedB.room.players.length, 2);
    assert.equal(seenJoinA.player.name, 'OldName');

    // Live rename propagates to peers
    b.send({ type: 'set_name', name: 'Moonscribe' });
    const renamed = await a.waitFor((m) => m.type === 'player_updated' && m.player.id === wB.id, 'rename B');
    assert.equal(renamed.player.name, 'Moonscribe');

    // Start match and sync state
    a.send({ type: 'start_match' });
    await Promise.all([
      a.waitFor((m) => m.type === 'match_started', 'match_started A'),
      b.waitFor((m) => m.type === 'match_started', 'match_started B'),
    ]);

    a.send({ type: 'state', x: 2, y: 0, z: 4, yaw: 0.5, vx: 1, vz: 0, anim: 'run', charClass: 'knight' });
    const stB = await b.waitFor((m) => m.type === 'state' && m.id === wA.id, 'state A->B');
    assert.equal(stB.x, 2);
    assert.equal(stB.anim, 'run');

    // Nearby proximity chat delivers instantly
    a.send({ type: 'chat_msg', text: 'Ready to duel!' });
    const chatB = await b.waitFor((m) => m.type === 'chat_msg' && m.fromId === wA.id, 'chat A->B');
    assert.equal(chatB.text, 'Ready to duel!');

    // PvP hit broadcasts authoritative damage
    a.send({ type: 'pvp_hit', targetId: wB.id, damage: 25, spell: 'light', point: { x: 0, y: 1, z: 6 } });
    const dmg = await b.waitFor((m) => m.type === 'pvp_damage' && m.targetId === wB.id, 'pvp_damage');
    assert.equal(dmg.hp, 75);
  } finally {
    a.ws.close();
    b.ws.close();
    await new Promise((r) => mp.close(() => server.close(r)));
  }
});
