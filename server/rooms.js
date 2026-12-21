// Room, player, password hashing, and authoritative PvP state for AVADRA multiplayer.
import crypto from 'node:crypto';

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // skips O/0/I/1
export const VALID_LEVELS = new Set(['i++', 'field', 'cinderwood', 'ashfall', 'starless']);
export const VALID_MODES = new Set(['pvp', 'coop']);
export const VALID_CLASSES = new Set(['wizard', 'witch', 'knight', 'grim']);

export const DEFAULT_MAX_HP = 100;
export const RESPAWN_MS = 3000;
export const SPAWN_SHIELD_MS = 1800;

const SPELL_DMG_CAP = Object.freeze({
  melee: 48,
  light: 32,
  heavy: 50,
  cleave: 58,
  slam: 55,
  thrust: 55,
  wandBolt: 26,
  wandShards: 22,
  wandPulse: 34,
  wandWave: 46,
  bolt: 38,
  destruct: 62,
  ward: 18,
  grim: 42,
  avada: 85,
  lumos: 12,
});

export function sanitizeName(raw, fallback = 'Wanderer') {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\x00-\x1f\x7f<>]/g, '').trim().slice(0, 18);
  return cleaned || fallback;
}

export function sanitizeText(raw, maxLen = 180) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, maxLen);
}

export function sanitizeCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export function finNum(v, fallback = 0, min = -1e5, max = 1e5) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < min ? min : v > max ? max : v;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password, salt, expectedHex) {
  if (!salt || !expectedHex) return false;
  const candidate = crypto.scryptSync(String(password ?? ''), salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function generateCode(existing) {
  for (let attempt = 0; attempt < 120; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(4);
    for (let i = 0; i < 4; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    if (!existing.has(code)) return code;
  }
  return crypto.randomBytes(2).toString('hex').toUpperCase();
}

export class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.playerRoom = new Map(); // playerId -> code
  }

  getRoom(code) {
    return this.rooms.get(sanitizeCode(code)) ?? null;
  }

  getRoomOf(playerId) {
    const code = this.playerRoom.get(playerId);
    return code ? (this.rooms.get(code) ?? null) : null;
  }

  createRoom(hostPlayer, opts = {}) {
    this.leaveRoom(hostPlayer.id);
    const code = generateCode(this.rooms);
    const level = VALID_LEVELS.has(opts.level) ? opts.level : 'i++';
    const mode = VALID_MODES.has(opts.mode) ? opts.mode : 'pvp';
    const maxPlayers = Math.max(2, Math.min(8, Math.floor(finNum(opts.maxPlayers, 6, 2, 8))));
    const isPublic = opts.isPublic !== false;
    const rawPass = typeof opts.password === 'string' ? opts.password.trim().slice(0, 32) : '';
    const auth = rawPass ? hashPassword(rawPass) : null;

    const p = this._makeMember(hostPlayer, true);
    const room = {
      code,
      level,
      mode,
      maxPlayers,
      isPublic,
      passSalt: auth?.salt ?? null,
      passHash: auth?.hash ?? null,
      hostId: p.id,
      started: false,
      createdAt: Date.now(),
      worldClock: { phase: 0.04, updatedAt: Date.now() },
      members: new Map([[p.id, p]]),
      nextMsgId: 1,
      owlPending: new Map(), // msgId -> { fromId, toId, dist, text, createdAt }
    };
    this.rooms.set(code, room);
    this.playerRoom.set(p.id, code);
    return { room, member: p };
  }

  joinRoom(player, codeRaw, password = '') {
    const code = sanitizeCode(codeRaw);
    const room = this.rooms.get(code);
    if (!room) return { error: 'Realm not found.' };
    if (room.members.has(player.id)) return { room, member: room.members.get(player.id), already: true };
    if (room.members.size >= room.maxPlayers) return { error: 'Realm is full.' };
    if (room.passHash && !verifyPassword(password, room.passSalt, room.passHash)) {
      return { error: 'Wrong password.' };
    }
    this.leaveRoom(player.id);
    const member = this._makeMember(player, false);
    if (room.started) {
      member.ready = true;
      member.shieldUntil = Date.now() + SPAWN_SHIELD_MS;
    }
    room.members.set(member.id, member);
    this.playerRoom.set(member.id, room.code);
    return { room, member };
  }

  leaveRoom(playerId) {
    const code = this.playerRoom.get(playerId);
    if (!code) return null;
    this.playerRoom.delete(playerId);
    const room = this.rooms.get(code);
    if (!room) return null;
    const removed = room.members.get(playerId) ?? null;
    room.members.delete(playerId);
    if (room.members.size === 0) {
      this.rooms.delete(code);
      return { room, removed, deleted: true, newHostId: null };
    }
    let newHostId = null;
    if (room.hostId === playerId) {
      const next = room.members.values().next().value;
      next.isHost = true;
      room.hostId = next.id;
      newHostId = next.id;
    }
    return { room, removed, deleted: false, newHostId };
  }

  listPublicRooms() {
    const list = [];
    for (const room of this.rooms.values()) {
      if (!room.isPublic) continue;
      const host = room.members.get(room.hostId);
      list.push({
        code: room.code,
        hostName: host?.name ?? 'Host',
        level: room.level,
        mode: room.mode,
        count: room.members.size,
        maxPlayers: room.maxPlayers,
        hasPassword: Boolean(room.passHash),
        started: room.started,
      });
    }
    list.sort((a, b) => Number(a.started) - Number(b.started) || b.count - a.count);
    return list;
  }

  applyPvpHit(room, attackerId, targetId, rawDamage, spell = 'melee', hitPoint = null) {
    if (!room || room.mode !== 'pvp' || !room.started) return null;
    if (attackerId === targetId) return null;
    const attacker = room.members.get(attackerId);
    const target = room.members.get(targetId);
    if (!attacker || !target) return null;
    if (!attacker.alive || !target.alive) return null;
    const now = Date.now();
    if (now < target.shieldUntil) return { blocked: true, reason: 'shield', targetId };

    const safeSpell = typeof spell === 'string' && Object.hasOwn(SPELL_DMG_CAP, spell) ? spell : 'melee';
    const cap = SPELL_DMG_CAP[safeSpell];
    const dmg = Math.round(finNum(rawDamage, 0, 1, cap));
    if (dmg <= 0) return null;

    // Sanity check approximate distance for melee swings (generous for latency).
    const dist = Math.hypot(attacker.x - target.x, attacker.z - target.z);
    if (safeSpell === 'melee' || safeSpell === 'light' || safeSpell === 'heavy') {
      if (dist > 14) return null;
    } else if (dist > 85) {
      return null;
    }

    target.hp = Math.max(0, target.hp - dmg);
    const killed = target.hp <= 0;
    const result = {
      attackerId,
      attackerName: attacker.name,
      targetId,
      targetName: target.name,
      damage: dmg,
      spell: safeSpell,
      hp: target.hp,
      maxHp: target.maxHp,
      killed,
      point: hitPoint && Number.isFinite(hitPoint.x) && Number.isFinite(hitPoint.z)
        ? {
            x: finNum(hitPoint.x, target.x),
            y: finNum(hitPoint.y, 1.1, 0, 20),
            z: finNum(hitPoint.z, target.z),
          }
        : { x: target.x, y: 1.1, z: target.z },
    };

    if (killed) {
      target.alive = false;
      target.respawnAt = now + RESPAWN_MS;
      target.deaths += 1;
      attacker.kills += 1;
      result.respawnMs = RESPAWN_MS;
      result.attackerKills = attacker.kills;
      result.targetDeaths = target.deaths;
    }
    return result;
  }

  collectRespawns(now = Date.now()) {
    const out = [];
    for (const room of this.rooms.values()) {
      for (const m of room.members.values()) {
        if (!m.alive && m.respawnAt > 0 && now >= m.respawnAt) {
          m.alive = true;
          m.hp = m.maxHp;
          m.respawnAt = 0;
          m.shieldUntil = now + SPAWN_SHIELD_MS;
          out.push({ room, member: m, shieldMs: SPAWN_SHIELD_MS });
        }
      }
      // Prune stale owl delivery records (safety cap).
      if (room.owlPending.size > 0) {
        for (const [id, entry] of room.owlPending) {
          if (now - entry.createdAt > 60000) room.owlPending.delete(id);
        }
      }
    }
    return out;
  }

  serializeMember(m) {
    return {
      id: m.id,
      name: m.name,
      charClass: m.charClass,
      ready: m.ready,
      isHost: m.isHost,
      hp: m.hp,
      maxHp: m.maxHp,
      alive: m.alive,
      kills: m.kills,
      deaths: m.deaths,
      ping: m.ping,
      shieldMs: Math.max(0, m.shieldUntil - Date.now()),
      x: m.x,
      y: m.y,
      z: m.z,
      yaw: m.yaw,
      vx: m.vx,
      vz: m.vz,
      anim: m.anim,
      mounted: m.mounted,
      horseYaw: m.horseYaw,
      horseSpeed: m.horseSpeed,
    };
  }

  serializeRoom(room) {
    return {
      code: room.code,
      level: room.level,
      mode: room.mode,
      maxPlayers: room.maxPlayers,
      isPublic: room.isPublic,
      hasPassword: Boolean(room.passHash),
      hostId: room.hostId,
      started: room.started,
      worldClock: room.worldClock,
      players: [...room.members.values()].map((m) => this.serializeMember(m)),
    };
  }

  _makeMember(player, isHost) {
    return {
      id: player.id,
      name: sanitizeName(player.name),
      charClass: VALID_CLASSES.has(player.charClass) ? player.charClass : 'wizard',
      ready: Boolean(isHost),
      isHost: Boolean(isHost),
      hp: DEFAULT_MAX_HP,
      maxHp: DEFAULT_MAX_HP,
      alive: true,
      kills: 0,
      deaths: 0,
      respawnAt: 0,
      shieldUntil: 0,
      ping: 0,
      x: 0,
      y: 0,
      z: 6,
      yaw: Math.PI,
      vx: 0,
      vz: 0,
      anim: 'idle',
      mounted: false,
      horseYaw: Math.PI,
      horseSpeed: 0,
    };
  }
}
