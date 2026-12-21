// Self-hosted AVADRA multiplayer WebSocket server (Node.js + ws).
// Usage: node server/index.js   (PORT=8080 by default, HOST=0.0.0.0)
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  RoomManager,
  VALID_CLASSES,
  sanitizeName,
  sanitizeText,
  finNum,
} from './rooms.js';

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '0.0.0.0';
const MAX_PAYLOAD = 16 * 1024;
const HEARTBEAT_MS = 25000;
const OWL_CHAT_DISTANCE = Number(process.env.OWL_CHAT_DISTANCE) || 28;
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? new Set(process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean))
  : null;

const rooms = new RoomManager();
const sockets = new Map(); // playerId -> ws

const VALID_ANIMS = new Set([
  'idle', 'walk', 'run', 'sprint', 'roll', 'attack', 'heavy', 'charge',
  'cast', 'block', 'hit', 'knockdown', 'getup', 'dead', 'ride', 'fly',
  'heal', 'flurry', 'plunge',
]);

function send(ws, msg) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // Socket closed mid-write.
  }
}

function broadcast(room, msg, excludeId = null) {
  const payload = JSON.stringify(msg);
  for (const id of room.members.keys()) {
    if (id === excludeId) continue;
    const peer = sockets.get(id);
    if (peer && peer.readyState === WebSocket.OPEN) {
      try {
        peer.send(payload);
      } catch {
        // Ignore dead socket; heartbeat prunes it.
      }
    }
  }
}

function createRateLimiter() {
  const buckets = new Map();
  return (key, limit, windowMs) => {
    const now = Date.now();
    let b = buckets.get(key);
    if (!b || now - b.start >= windowMs) {
      b = { start: now, count: 0 };
      buckets.set(key, b);
    }
    b.count += 1;
    return b.count <= limit;
  };
}

function handleMessage(session, raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.type !== 'string') return;
  const { ws, allow } = session;
  const type = raw.type;

  if (type === 'ping') {
    if (!allow('ping', 10, 5000)) return;
    if (typeof raw.rtt === 'number' && Number.isFinite(raw.rtt)) {
      const room = rooms.getRoomOf(session.id);
      const m = room?.members.get(session.id);
      if (m) m.ping = Math.round(finNum(raw.rtt, 0, 0, 9999));
    }
    send(ws, { type: 'pong', t: finNum(raw.t, Date.now(), 0, 1e15) });
    return;
  }

  if (type === 'list_rooms') {
    if (!allow('list', 10, 3000)) return;
    send(ws, { type: 'room_list', rooms: rooms.listPublicRooms() });
    return;
  }

  if (type === 'set_name') {
    if (!allow('meta', 12, 5000)) return;
    session.name = sanitizeName(raw.name, session.name);
    const room = rooms.getRoomOf(session.id);
    const m = room?.members.get(session.id);
    if (m) {
      m.name = session.name;
      broadcast(room, { type: 'player_updated', player: rooms.serializeMember(m) });
    }
    return;
  }

  if (type === 'set_class') {
    if (!allow('meta', 16, 5000)) return;
    if (!VALID_CLASSES.has(raw.charClass)) return;
    session.charClass = raw.charClass;
    const room = rooms.getRoomOf(session.id);
    const m = room?.members.get(session.id);
    if (m) {
      m.charClass = session.charClass;
      broadcast(room, { type: 'player_updated', player: rooms.serializeMember(m) });
    }
    return;
  }

  if (type === 'create_room') {
    if (!allow('room', 6, 10000)) return;
    if (raw.name) session.name = sanitizeName(raw.name, session.name);
    if (VALID_CLASSES.has(raw.charClass)) session.charClass = raw.charClass;
    const { room } = rooms.createRoom(session, {
      level: raw.level,
      mode: raw.mode,
      maxPlayers: raw.maxPlayers,
      isPublic: raw.isPublic,
      password: raw.password,
    });
    send(ws, {
      type: 'room_joined',
      youId: session.id,
      owlChatDistance: OWL_CHAT_DISTANCE,
      room: rooms.serializeRoom(room),
    });
    return;
  }

  if (type === 'join_room') {
    if (!allow('room', 10, 10000)) return;
    if (raw.name) session.name = sanitizeName(raw.name, session.name);
    if (VALID_CLASSES.has(raw.charClass)) session.charClass = raw.charClass;
    const res = rooms.joinRoom(session, raw.code, raw.password);
    if (res.error) {
      send(ws, { type: 'room_error', error: res.error });
      return;
    }
    send(ws, {
      type: 'room_joined',
      youId: session.id,
      owlChatDistance: OWL_CHAT_DISTANCE,
      room: rooms.serializeRoom(res.room),
    });
    if (!res.already) {
      broadcast(
        res.room,
        { type: 'player_joined', player: rooms.serializeMember(res.member) },
        session.id,
      );
    }
    return;
  }

  if (type === 'leave_room') {
    leaveCurrentRoom(session.id);
    send(ws, { type: 'room_left' });
    return;
  }

  const room = rooms.getRoomOf(session.id);
  if (!room) return;
  const member = room.members.get(session.id);
  if (!member) return;

  if (type === 'set_ready') {
    if (!allow('meta', 16, 5000)) return;
    member.ready = Boolean(raw.ready);
    broadcast(room, { type: 'player_updated', player: rooms.serializeMember(member) });
    return;
  }

  if (type === 'start_match') {
    if (room.hostId !== session.id) return;
    room.started = true;
    broadcast(room, { type: 'match_started', room: rooms.serializeRoom(room) });
    return;
  }

  if (type === 'state') {
    if (!allow('state', 40, 1000)) return;
    member.x = finNum(raw.x, member.x, -4000, 4000);
    member.y = finNum(raw.y, member.y, -100, 400);
    member.z = finNum(raw.z, member.z, -4000, 4000);
    member.yaw = finNum(raw.yaw, member.yaw, -100, 100);
    member.vx = finNum(raw.vx, 0, -120, 120);
    member.vz = finNum(raw.vz, 0, -120, 120);
    member.anim = VALID_ANIMS.has(raw.anim) ? raw.anim : 'idle';
    if (VALID_CLASSES.has(raw.charClass)) member.charClass = raw.charClass;
    member.mounted = Boolean(raw.mounted);
    member.horseYaw = finNum(raw.horseYaw, member.yaw, -100, 100);
    member.horseSpeed = finNum(raw.horseSpeed, 0, 0, 60);
    // In co-op mode clients report their own HP vs NPCs; in PvP server HP is authoritative.
    if (room.mode === 'coop') {
      member.maxHp = Math.round(finNum(raw.maxHp, 100, 20, 500));
      member.hp = Math.round(finNum(raw.hp, member.hp, 0, member.maxHp));
      member.alive = member.hp > 0;
    }
    broadcast(room, {
      type: 'state',
      id: member.id,
      x: member.x,
      y: member.y,
      z: member.z,
      yaw: member.yaw,
      vx: member.vx,
      vz: member.vz,
      anim: member.anim,
      charClass: member.charClass,
      hp: member.hp,
      maxHp: member.maxHp,
      alive: member.alive,
      mounted: member.mounted,
      horseYaw: member.horseYaw,
      horseSpeed: member.horseSpeed,
    }, member.id);
    return;
  }

  if (type === 'world_clock') {
    if (room.hostId !== session.id) return;
    if (!allow('clock', 4, 1000)) return;
    const phase = ((finNum(raw.phase, 0.04, -10, 10) % 1) + 1) % 1;
    const lightning = raw.lightning && Number.isFinite(raw.lightning.x) && Number.isFinite(raw.lightning.z)
      ? { x: finNum(raw.lightning.x, 0, -4000, 4000), z: finNum(raw.lightning.z, 0, -4000, 4000) }
      : null;
    room.worldClock = { phase, updatedAt: Date.now() };
    broadcast(room, { type: 'world_clock', phase, lightning }, member.id);
    return;
  }

  if (type === 'spell_cast') {
    if (!allow('combat', 25, 1000)) return;
    const spellId = sanitizeText(raw.spellId, 24);
    if (!spellId) return;
    broadcast(room, {
      type: 'spell_cast',
      id: member.id,
      spellId,
      ox: finNum(raw.ox, member.x, -4000, 4000),
      oy: finNum(raw.oy, 1.2, -10, 200),
      oz: finNum(raw.oz, member.z, -4000, 4000),
      dx: finNum(raw.dx, Math.sin(member.yaw), -2, 2),
      dz: finNum(raw.dz, Math.cos(member.yaw), -2, 2),
      tx: finNum(raw.tx, member.x, -4000, 4000),
      tz: finNum(raw.tz, member.z, -4000, 4000),
      yaw: finNum(raw.yaw, member.yaw, -100, 100),
    }, member.id);
    return;
  }

  if (type === 'melee_swing') {
    if (!allow('combat', 20, 1000)) return;
    broadcast(room, {
      type: 'melee_swing',
      id: member.id,
      kind: sanitizeText(raw.kind, 16) || 'light',
      combo: Math.round(finNum(raw.combo, 1, 1, 8)),
      yaw: finNum(raw.yaw, member.yaw, -100, 100),
      charge: finNum(raw.charge, 0, 0, 1),
    }, member.id);
    return;
  }

  if (type === 'pvp_hit') {
    if (!allow('hit', 18, 1000)) return;
    if (typeof raw.targetId !== 'string') return;
    const res = rooms.applyPvpHit(room, member.id, raw.targetId, raw.damage, raw.spell, raw.point);
    if (!res) return;
    if (res.blocked) {
      send(ws, { type: 'pvp_blocked', targetId: res.targetId, reason: res.reason });
      return;
    }
    broadcast(room, { type: 'pvp_damage', ...res });
    if (res.killed) {
      broadcast(room, {
        type: 'pvp_kill',
        attackerId: res.attackerId,
        attackerName: res.attackerName,
        attackerKills: res.attackerKills,
        targetId: res.targetId,
        targetName: res.targetName,
        targetDeaths: res.targetDeaths,
        spell: res.spell,
        respawnMs: res.respawnMs,
      });
    }
    return;
  }

  if (type === 'chat_msg') {
    if (!allow('chat', 6, 2000)) return;
    const text = sanitizeText(raw.text, 180);
    if (!text) return;
    const toId = typeof raw.toId === 'string' && room.members.has(raw.toId) && raw.toId !== member.id
      ? raw.toId
      : null;

    if (toId) {
      const target = room.members.get(toId);
      const dist = Math.hypot(member.x - target.x, member.z - target.z);
      if (dist >= OWL_CHAT_DISTANCE) {
        const msgId = room.nextMsgId++;
        room.owlPending.set(msgId, { fromId: member.id, toId, dist, text, createdAt: Date.now() });
        broadcast(room, {
          type: 'owl_dispatch',
          msgId,
          fromId: member.id,
          fromName: member.name,
          toId,
          toName: target.name,
          dist: Math.round(dist),
          text,
          ts: Date.now(),
        });
      } else {
        const payload = {
          type: 'chat_msg',
          fromId: member.id,
          fromName: member.name,
          toId,
          toName: target.name,
          dist: Math.round(dist),
          text,
          proximity: true,
          ts: Date.now(),
        };
        send(ws, payload);
        send(sockets.get(toId), payload);
      }
      return;
    }

    // Broadcast chat: deliver nearby instantly; dispatch Owl Post to far peers.
    const nearPeers = [];
    const farPeers = [];
    for (const peer of room.members.values()) {
      if (peer.id === member.id) continue;
      const dist = Math.hypot(member.x - peer.x, member.z - peer.z);
      if (dist >= OWL_CHAT_DISTANCE) farPeers.push({ peer, dist });
      else nearPeers.push({ peer, dist });
    }

    if (nearPeers.length > 0 || farPeers.length === 0) {
      const payload = {
        type: 'chat_msg',
        fromId: member.id,
        fromName: member.name,
        text,
        proximity: true,
        ts: Date.now(),
      };
      send(ws, payload);
      for (const { peer } of nearPeers) send(sockets.get(peer.id), payload);
    }

    for (const { peer, dist } of farPeers) {
      const msgId = room.nextMsgId++;
      room.owlPending.set(msgId, { fromId: member.id, toId: peer.id, dist, text, createdAt: Date.now() });
      broadcast(room, {
        type: 'owl_dispatch',
        msgId,
        fromId: member.id,
        fromName: member.name,
        toId: peer.id,
        toName: peer.name,
        dist: Math.round(dist),
        text,
        ts: Date.now(),
      });
    }
    return;
  }

  if (type === 'owl_delivered') {
    const msgId = Number(raw.msgId);
    if (!Number.isInteger(msgId)) return;
    const entry = room.owlPending.get(msgId);
    if (!entry) return;
    if (entry.fromId !== member.id && entry.toId !== member.id) return;
    room.owlPending.delete(msgId);
    broadcast(room, {
      type: 'owl_delivered',
      msgId,
      fromId: entry.fromId,
      fromName: room.members.get(entry.fromId)?.name ?? 'Wanderer',
      toId: entry.toId,
      toName: room.members.get(entry.toId)?.name ?? 'Wanderer',
      dist: Math.round(entry.dist),
      text: entry.text,
      ts: Date.now(),
    });
  }
}

function leaveCurrentRoom(playerId) {
  const res = rooms.leaveRoom(playerId);
  if (!res || res.deleted) return;
  broadcast(res.room, {
    type: 'player_left',
    id: playerId,
    name: res.removed?.name ?? 'Wanderer',
    newHostId: res.newHostId,
  });
}

export function getMultiplayerStats() {
  return { rooms: rooms.rooms.size, clients: sockets.size };
}

export function attachMultiplayerServer(server, { path: wsPath = undefined } = {}) {
  const wss = new WebSocketServer({
    server,
    path: wsPath,
    maxPayload: MAX_PAYLOAD,
    verifyClient: ALLOWED_ORIGINS
      ? ({ origin }) => !origin || ALLOWED_ORIGINS.has(origin)
      : undefined,
  });

  wss.on('connection', (ws) => {
    const id = crypto.randomBytes(6).toString('hex');
    const session = {
      id,
      ws,
      name: `Wanderer-${id.slice(0, 3).toUpperCase()}`,
      charClass: 'wizard',
      alive: true,
      allow: createRateLimiter(),
    };
    sockets.set(id, ws);
    send(ws, { type: 'welcome', id, owlChatDistance: OWL_CHAT_DISTANCE });

    ws.on('pong', () => {
      session.alive = true;
      ws._avadraPongPending = false;
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      let parsed;
      try {
        parsed = JSON.parse(data.toString('utf8'));
      } catch {
        return;
      }
      handleMessage(session, parsed);
    });

    ws.on('close', () => {
      sockets.delete(id);
      leaveCurrentRoom(id);
    });

    ws.on('error', () => {
      sockets.delete(id);
      leaveCurrentRoom(id);
    });
  });

  // Heartbeat ping/pong to prune dead sockets.
  const heartbeat = setInterval(() => {
    for (const [id, ws] of sockets) {
      if (ws.readyState !== WebSocket.OPEN) {
        sockets.delete(id);
        leaveCurrentRoom(id);
        continue;
      }
      if (ws._avadraPongPending) {
        ws.terminate();
        sockets.delete(id);
        leaveCurrentRoom(id);
        continue;
      }
      ws._avadraPongPending = true;
      ws.ping();
    }
  }, HEARTBEAT_MS);

  // Authoritative respawn ticker (10 Hz).
  const respawnTimer = setInterval(() => {
    const list = rooms.collectRespawns(Date.now());
    for (const { room, member, shieldMs } of list) {
      broadcast(room, {
        type: 'pvp_respawn',
        id: member.id,
        hp: member.hp,
        maxHp: member.maxHp,
        shieldMs,
      });
    }
  }, 100);

  function close(cb) {
    clearInterval(heartbeat);
    clearInterval(respawnTimer);
    for (const ws of sockets.values()) {
      try { ws.close(1001, 'Server shutting down'); } catch { /* ignore */ }
    }
    wss.close(cb);
  }

  return { wss, close };
}

const isMain = process.argv[1]
  ? import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
  : false;

if (isMain) {
  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, ...getMultiplayerStats() }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('AVADRA Multiplayer Server\n');
  });

  const mp = attachMultiplayerServer(server);

  function shutdown() {
    mp.close(() => {
      server.close(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 1500).unref();
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.listen(PORT, HOST, () => {
    console.log(`[avadra-mp] WebSocket server listening on ws://${HOST}:${PORT} (owl threshold: ${OWL_CHAT_DISTANCE}m)`);
  });
}
