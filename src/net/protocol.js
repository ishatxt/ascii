// Compact wire protocol for the multiplayer session (ADR-142).
//
// Snapshots travel at 15–20 Hz as fixed arrays (short keys, low bandwidth). Reliable one-off events
// carry only the fields a remote client needs to replay the action. Every decoder validates and
// clamps values so bad packets can never inject NaN or freeze a frame.

export const SNAPSHOT_HZ = 18;
export const HOST_SYNC_HZ = 1.5;
export const MAX_CHAT = 120;
export const MAX_PLAYERS = 8;

export const SNAPSHOT_FIELDS = Object.freeze([
  'x', 'y', 'z', 'yaw', 'vx', 'vz', 'anim', 'charClass',
  'hp', 'maxHp', 'mounted', 'horseYaw', 'horseSpeed', 'owlX', 'owlY', 'owlZ',
]);

export const EVENT_KINDS = Object.freeze([
  'spellCast', 'meleeSwing', 'hitConfirm', 'emote', 'chat', 'respawn', 'bossState', 'bossHit',
]);

export const LOBBY_CLASSES = Object.freeze(['wizard', 'witch', 'knight', 'grim']);
export const MODES = Object.freeze(['coop', 'duel', 'raid']);
export const EMOTES = Object.freeze([
  { id: 'bow', label: 'Bow', glyph: 'v' },
  { id: 'wand', label: 'Raise Wand', glyph: '^' },
  { id: 'duel', label: 'Challenge Duel', glyph: '!' },
  { id: 'follow', label: 'Follow Me', glyph: '>' },
]);

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clampNum = (v, lo, hi, d = 0) => Math.max(lo, Math.min(hi, num(v, d)));
const bool = (v) => (v === true || v === 1 ? 1 : 0);
const cleanString = (v, max = 64) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

/** Build a plain snapshot object from a player + horse + owl (all optional/guarded). */
export function createSnapshot(game, player, extra = {}) {
  const p = player?.position ?? { x: 0, y: 0, z: 0 };
  const vel = player?.groundVel ?? player?.vel ?? { x: 0, z: 0 };
  const horse = player?.horse;
  const owl = game?.owl?.position;
  const mounted = !!(player?.state === 'ride' || horse?.mode === 'ridden' || horse?.mode === 'mount');
  return {
    x: num(p.x), y: num(p.y), z: num(p.z), yaw: num(player?.yaw),
    vx: num(vel.x), vz: num(vel.z),
    anim: cleanString(player?.state ?? 'idle', 20),
    charClass: LOBBY_CLASSES.includes(player?.look) ? player.look : (extra.charClass ?? 'wizard'),
    hp: num(player?.hp), maxHp: num(player?.maxHp),
    mounted,
    horseYaw: num(horse?.yaw), horseSpeed: num(horse?.speed ?? (mounted ? horse?.speed : 0)),
    owlX: num(owl?.x), owlY: num(owl?.y), owlZ: num(owl?.z),
  };
}

/** Fixed-array encoding for the wire (keeps snapshots tiny and stable). */
export function encodeSnapshot(s) {
  const o = sanitizeSnapshot(s);
  return [o.x, o.y, o.z, o.yaw, o.vx, o.vz, o.anim, o.charClass, o.hp, o.maxHp, o.mounted,
    o.horseYaw, o.horseSpeed, o.owlX, o.owlY, o.owlZ];
}

export function decodeSnapshot(a) {
  if (!Array.isArray(a) || a.length < SNAPSHOT_FIELDS.length) return null;
  const s = {};
  SNAPSHOT_FIELDS.forEach((k, i) => { s[k] = a[i]; });
  return sanitizeSnapshot(s);
}

export function sanitizeSnapshot(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    x: clampNum(s.x, -1e4, 1e4),
    y: clampNum(s.y, -1e3, 1e3),
    z: clampNum(s.z, -1e4, 1e4),
    yaw: clampNum(s.yaw, -1e4, 1e4),
    vx: clampNum(s.vx, -200, 200),
    vz: clampNum(s.vz, -200, 200),
    anim: cleanString(s.anim ?? 'idle', 20),
    charClass: LOBBY_CLASSES.includes(s.charClass) ? s.charClass : 'wizard',
    hp: clampNum(s.hp, 0, 1e5),
    maxHp: clampNum(s.maxHp, 1, 1e5, 1),
    mounted: !!s.mounted,
    horseYaw: clampNum(s.horseYaw, -1e4, 1e4),
    horseSpeed: clampNum(s.horseSpeed, -100, 100),
    owlX: clampNum(s.owlX, -1e4, 1e4),
    owlY: clampNum(s.owlY, -1e3, 1e3),
    owlZ: clampNum(s.owlZ, -1e4, 1e4),
  };
}

/** Sanitize a reliable event; returns null for an unknown kind. */
export function sanitizeEvent(kind, data) {
  if (!EVENT_KINDS.includes(kind)) return null;
  const d = data && typeof data === 'object' ? data : {};
  switch (kind) {
    case 'spellCast':
      return {
        spellId: cleanString(d.spellId, 32),
        origin: [num(d.origin?.[0] ?? d.x), num(d.origin?.[1] ?? 1), num(d.origin?.[2] ?? d.z)],
        dir: [clampNum(d.dir?.[0] ?? d.dx, -1, 1), clampNum(d.dir?.[1] ?? d.dy, -1, 1), clampNum(d.dir?.[2] ?? d.dz, -1, 1)],
        yaw: clampNum(d.yaw, -1e4, 1e4),
        comboStep: clampNum(d.comboStep ?? d.combo, 0, 9),
      };
    case 'meleeSwing':
      return { kind: cleanString(d.kind ?? 'light', 20), combo: clampNum(d.combo, 0, 9), yaw: clampNum(d.yaw, -1e4, 1e4) };
    case 'hitConfirm':
      return {
        targetId: cleanString(d.targetId, 64),
        dmg: clampNum(d.dmg ?? d.damage, 0, 1e5),
        spellId: cleanString(d.spellId ?? d.spell, 32),
        knockback: clampNum(d.knockback, 0, 50),
      };
    case 'emote':
      return { emoteId: EMOTES.some((e) => e.id === d.emoteId) ? d.emoteId : 'bow' };
    case 'chat':
      return { text: cleanString(d.text, MAX_CHAT) };
    case 'respawn':
      return { x: clampNum(d.x, -1e4, 1e4), z: clampNum(d.z, -1e4, 1e4) };
    case 'bossState':
      return {
        state: cleanString(d.state ?? 'sleeping', 24),
        phase: clampNum(d.phase, 1, 9, 1),
        hp: clampNum(d.hp, 0, 1e6),
        maxHp: clampNum(d.maxHp, 1, 1e6, 1),
        x: clampNum(d.x, -1e4, 1e4),
        z: clampNum(d.z, -1e4, 1e4),
        yaw: clampNum(d.yaw, -1e4, 1e4),
        attack: cleanString(d.attack ?? '', 32),
      };
    case 'bossHit':
      return {
        targetId: cleanString(d.targetId, 64),
        dmg: clampNum(d.dmg ?? d.damage, 0, 1e5),
        spellId: cleanString(d.spellId ?? d.spell, 32),
        knockback: clampNum(d.knockback, 0, 50),
        part: cleanString(d.part ?? 'body', 20),
      };
    default:
      return null;
  }
}

export function sanitizeWorldSync(d) {
  const o = d && typeof d === 'object' ? d : {};
  return {
    levelId: cleanString(o.levelId ?? 'i++', 32),
    mode: MODES.includes(o.mode) ? o.mode : 'coop',
    seed: clampNum(o.seed, -1e9, 1e9, 1337),
    dayTime: ((num(o.dayTime) % 1) + 1) % 1,
    lightningFlash: clampNum(o.lightningFlash, 0, 4),
    started: !!o.started,
  };
}

/** Room/user roster record sanitizer (lobby presence). */
export function sanitizeUser(d) {
  const o = d && typeof d === 'object' ? d : {};
  return {
    name: cleanString(o.name ?? 'Wanderer', 20) || 'Wanderer',
    charClass: LOBBY_CLASSES.includes(o.charClass) ? o.charClass : 'wizard',
    ready: !!o.ready,
    host: !!o.host,
    room: cleanString(o.room ?? '', 24).toUpperCase(),
    connected: true,
    duelWins: clampNum(o.duelWins, 0, 1e5),
    duelLosses: clampNum(o.duelLosses, 0, 1e5),
  };
}

export function sanitizeRoomState(d) {
  const o = d && typeof d === 'object' ? d : {};
  return {
    code: cleanString(o.code ?? '', 24).toUpperCase(),
    levelId: cleanString(o.levelId ?? 'i++', 32),
    mode: MODES.includes(o.mode) ? o.mode : 'coop',
    maxUsers: clampNum(o.maxUsers, 2, MAX_PLAYERS, 4),
    password: !!o.password,
    started: !!o.started,
    hostId: cleanString(o.hostId ?? '', 64),
    world: o.world ? sanitizeWorldSync(o.world) : null,
  };
}

export const PROTOCOL = Object.freeze({
  SNAPSHOT_HZ, HOST_SYNC_HZ, MAX_CHAT, MAX_PLAYERS,
  SNAPSHOT_FIELDS, EVENT_KINDS, LOBBY_CLASSES, MODES, EMOTES,
});
