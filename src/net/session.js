// Multiplayer room/session layer (ADR-142).
//
// Owns the room code, roster, host authority, late-join world sync, snapshot cadence and the
// host-authoritative world clock. Solo never calls connect(): the transport is idle and update()
// is a no-op.

import { Transport, ephemeralId } from './transport.js';
import {
  SNAPSHOT_HZ, HOST_SYNC_HZ, LOBBY_CLASSES, MODES, EMOTES, MAX_PLAYERS,
  createSnapshot, encodeSnapshot, decodeSnapshot, sanitizeEvent, sanitizeWorldSync,
  sanitizeUser, sanitizeRoomState,
} from './protocol.js';
import { levelUrl } from '../levels/index.js';

export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no O/0/I/1
export const PUBLIC_ROOM = 'AVADRA-OPEN-1';
export const ROOM_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
export const DEFAULT_NAME = 'Wanderer';
export const LOBBY_LEVELS = Object.freeze([
  { id: 'i++', name: 'i++ Pilgrimage' },
  { id: 'field', name: 'Verdant Field' },
  { id: 'cinderwood', name: 'Cinderwood Hollow' },
  { id: 'ashfall', name: 'Ashfall Courtyard' },
  { id: 'starless', name: 'Obsidian Throne' },
]);

export function makeRoomCode(rnd = Math.random) {
  let s = '';
  for (let i = 0; i < 4; i++) {
    const n = Math.floor(Math.max(0, Math.min(0.999999, Number(rnd()) || 0)) * ROOM_ALPHABET.length);
    s += ROOM_ALPHABET[n % ROOM_ALPHABET.length];
  }
  return s;
}

export function normalizeRoomCode(raw) {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === PUBLIC_ROOM) return PUBLIC_ROOM;
  if (ROOM_RE.test(s)) return s;
  // forgiving paste: strip separators and look for a valid 4-letter code
  const compact = s.replace(/[^A-Z0-9]/g, '');
  return compact.length === 4 && ROOM_RE.test(compact) ? compact : '';
}

export function roomFromSearch(search) {
  try {
    const q = new URLSearchParams(search ?? '');
    return normalizeRoomCode(q.get('room'));
  } catch {
    return '';
  }
}

export function inviteUrl(code, levelId, href) {
  const u = new URL(href ?? globalThis.location?.href ?? 'http://localhost/');
  if (code) u.searchParams.set('room', String(code).toUpperCase());
  if (levelId && levelId !== 'field') u.searchParams.set('level', levelId);
  u.searchParams.delete('lab');
  return u.toString();
}

const resumeKey = (code) => `avadra.mp.resume.${code}`;

export class MultiplayerSession {
  constructor(game, opts = {}) {
    this.game = game;
    this.transport = opts.transport ?? new Transport(opts.transportOptions ?? {});
    this.selfId = this.transport.selfId ?? ephemeralId();
    this.roomCode = null;
    this.roomId = null;
    this.isHost = false;
    this.hostId = null;
    this.connected = false;
    this.status = 'idle'; // idle | connecting | lobby | playing | error
    this.error = null;
    this.mode = 'coop';
    this.levelId = game.level?.id ?? 'i++';
    this.maxUsers = 4;
    this.locked = false; // room has a password
    this.started = false;
    this.roomPassword = '';
    this.profile = {
      name: opts.name ?? DEFAULT_NAME,
      charClass: opts.charClass && LOBBY_CLASSES.includes(opts.charClass) ? opts.charClass : 'wizard',
      ready: false,
    };
    this.roster = new Map(); // peerId → { id, name, charClass, ready, host, connected, duelWins, duelLosses }
    this.peers = new Set();
    this.snapshots = new Map(); // peerId → snapshot
    this.world = {
      levelId: this.levelId, mode: 'coop', seed: game.CONFIG?.seed ?? 1337,
      dayTime: 0.04, lightningFlash: 0, started: false,
    };
    this.ping = 0;
    this._t = 0;
    this._snapAcc = 0;
    this._syncAcc = 0;
    this._bossAcc = 0;
    this._userAcc = 0;
    this._lastFlash = 0;
    this._pendingHint = '';
    this._handlers = new Map();
    this._hostFallbackT = 0;
    this._joinResolve = null;
    this._joinError = null;
    this._suppressResume = !!opts.suppressResume;
    this._bindTransport();
    this._resetRoster();
  }

  on(name, fn) {
    if (!this._handlers.has(name)) this._handlers.set(name, new Set());
    this._handlers.get(name).add(fn);
    return () => this._handlers.get(name)?.delete(fn);
  }

  _emit(name, data) {
    const set = this._handlers.get(name);
    if (!set) return;
    for (const fn of set) {
      try { fn(data); } catch (err) { console.error(`[mp] ${name} handler failed`, err); }
    }
  }

  _setStatus(status, error = null) {
    this.status = status;
    this.error = error;
    this._emit('status', { status, error, hint: this._pendingHint });
  }

  get localId() {
    return this.selfId || this.transport?.selfId || 'local';
  }

  _resetRoster() {
    this.roster.clear();
    this._putSelf();
  }

  _putSelf() {
    const id = this.localId;
    this.roster.set(id, {
      id,
      name: this.profile.name,
      charClass: this.profile.charClass,
      ready: this.profile.ready,
      host: this.isHost,
      connected: true,
      duelWins: 0,
      duelLosses: 0,
    });
  }

  _rosterArray() {
    return [...this.roster.values()].map((r) => ({ ...r }));
  }

  _emitRoster() {
    this._emit('roster', this._rosterArray());
  }

  _bindTransport() {
    const tr = this.transport;
    tr.onAction('snap', (data, from) => {
      const s = decodeSnapshot(data);
      if (!s) return;
      this.snapshots.set(from, s);
      this._emit('snapshot', { id: from, snapshot: s });
    });
    tr.onAction('event', (data, from) => {
      if (!data || !data.k) return;
      const clean = sanitizeEvent(data.k, data.d);
      if (!clean) return;
      this._onRemoteEvent(data.k, clean, from);
    });
    tr.onAction('world', (data) => {
      if (this.isHost) return;
      const w = sanitizeWorldSync(data);
      if (w.levelId && this.levelId && w.levelId !== this.levelId) return;
      this._applyWorldSync(w);
    });
    tr.onAction('reject', (data) => {
      this._joinError = data?.reason === 'full' ? 'Room full' : 'Wrong password';
      this._pendingHint = this._joinError;
      this._setStatus('error', this._joinError);
      this._emit('reject', this._joinError);
    });
    tr.onAction('duelResult', (_data, from) => {
      if (this.mode !== 'duel') return;
      this._duelScore ??= { wins: 0, losses: 0 };
      this._duelScore.wins++;
      const rec = this.roster.get(this.localId);
      if (rec) rec.duelWins = this._duelScore.wins;
      if (this.connected) this.transport.setUserState(this._userState());
      this._emit('duel', {
        winnerId: this.localId, loserId: from, localLost: false,
        wins: this._duelScore.wins, losses: this._duelScore.losses,
      });
    });
    tr.onPeerJoin((peerId) => {
      this.peers.add(peerId);
      if (this.connected) {
        if (this.isHost) {
          const count = [...this.roster.values()].filter((r) => r.connected && r.id !== peerId).length;
          if (count >= this.maxUsers) {
            this.transport.sendAction('reject', { reason: 'full' }, peerId);
            this._emit('roster', this._rosterArray());
            return;
          }
        }
        // send own state and (host) room/world state so late joiners sync immediately
        this.transport.setUserState(this._userState(), peerId);
        if (this.isHost) this._broadcastRoom(peerId);
      }
      this._emit('peerJoin', peerId);
      this._emit('roster', this._rosterArray());
    });
    tr.onPeerLeave((peerId) => {
      this.peers.delete(peerId);
      this.snapshots.delete(peerId);
      const wasHost = peerId === this.hostId;
      this.roster.delete(peerId);
      this._emit('peerLeave', peerId);
      this._emit('roster', this._rosterArray());
      if (wasHost && this.connected) {
        this.hostId = null;
        if (this.isHost) {
          this._broadcastRoom();
        } else {
          // graceful host fallback: the lowest connected id takes over after a short grace
          this._hostFallbackT = 1.2;
          this._pendingHint = 'Host left. Choosing a new host…';
          this._setStatus(this.status);
        }
      }
    });
    tr.onUserState((data, from) => {
      const u = sanitizeUser(data);
      if (u.room && this.roomId && u.room !== this.roomId) return;
      const prev = this.roster.get(from) ?? {};
      const rec = { id: from, ...u, host: from === this.hostId || u.host, ...prev, ...u };
      rec.id = from;
      rec.host = from === this.hostId || !!u.host;
      rec.duelWins = Math.max(prev.duelWins ?? 0, u.duelWins ?? 0);
      rec.duelLosses = Math.max(prev.duelLosses ?? 0, u.duelLosses ?? 0);
      this.roster.set(from, rec);
      this._emit('roster', this._rosterArray());
      this._emit('userState', { id: from, user: rec });
    });
    tr.onRoomState((data, from) => {
      if (this.isHost) return; // host is authoritative
      const rs = sanitizeRoomState(data);
      if (rs.code && this.roomId && rs.code !== this.roomId) return;
      this._applyRoomState(rs, from);
    });
    tr.onError((err) => {
      this.error = err?.message ?? String(err);
      this._pendingHint = this.error;
      this._emit('error', err);
    });
  }

  _userState() {
    return {
      name: this.profile.name,
      charClass: this.profile.charClass,
      ready: this.profile.ready,
      host: this.isHost,
      room: this.roomId ?? '',
      duelWins: this._duelScore?.wins ?? 0,
      duelLosses: this._duelScore?.losses ?? 0,
    };
  }

  async _connect(roomId, { password = '', asHost = false, maxUsers = null } = {}) {
    this.roomId = String(roomId).toUpperCase();
    this.roomCode = this.roomId;
    this.roomPassword = password ? String(password) : '';
    this.maxUsers = Math.max(2, Math.min(MAX_PLAYERS, Number(maxUsers ?? this.maxUsers) || 4));
    this.isHost = !!asHost;
    this.hostId = asHost ? this.localId : null;
    this.connected = false;
    this.started = false;
    this.snapshots.clear();
    this.peers.clear();
    this._joinError = null;
    this._resetRoster();
    this._pendingHint = 'Summoning portal…';
    this._setStatus('connecting');
    this._emit('roster', this._rosterArray());
    try {
      await this.transport.connect({ roomId: this.roomId, password: this.roomPassword, maxUsers: this.maxUsers });
    } catch (err) {
      this.connected = false;
      const msg = /password/i.test(String(err?.message)) ? 'Wrong password' : 'The portal would not open';
      this._pendingHint = msg;
      this._setStatus('error', msg);
      throw new Error(msg);
    }
    // transport may assign its own random peer id; keep the session's roster keyed by it
    const id = this.transport.selfId ?? this.localId;
    if (id !== this.selfId) {
      this.selfId = id;
      if (this.isHost) this.hostId = id;
      this._resetRoster();
    } else this._putSelf();
    this.connected = true;
    this.peers = new Set(this.transport.getPeers?.() ?? []);
    for (const pid of this.peers) {
      if (!this.roster.has(pid)) this.roster.set(pid, { id: pid, name: 'Wanderer', charClass: 'wizard', ready: false, host: false, connected: true, duelWins: 0, duelLosses: 0 });
    }
    this.transport.setUserState(this._userState());
    if (this.isHost) {
      this._broadcastRoom();
      this.transport.setRoomState(this._roomState());
    }
    this._pendingHint = asHost ? 'Realm opened. Share the room code.' : 'Connected.';
    this._setStatus('lobby');
    this._emit('connected', { roomCode: this.roomCode, isHost: this.isHost });
    this._emit('roster', this._rosterArray());
    if (this.isHost) this._emitRoom();
    return this;
  }

  _roomState() {
    return {
      code: this.roomCode,
      levelId: this.levelId,
      mode: this.mode,
      maxUsers: this.maxUsers,
      password: !!this.roomPassword,
      started: this.started,
      hostId: this.hostId ?? this.localId,
      world: sanitizeWorldSync({ ...this.world, levelId: this.levelId, mode: this.mode, started: this.started }),
    };
  }

  _broadcastRoom(peerId = null) {
    const rs = this._roomState();
    if (peerId) this.transport.setRoomState(rs, peerId);
    else this.transport.setRoomState(rs);
  }

  _emitRoom() {
    this._emit('room', {
      code: this.roomCode, levelId: this.levelId, mode: this.mode, maxUsers: this.maxUsers,
      locked: !!this.roomPassword, started: this.started, hostId: this.hostId,
      world: { ...this.world },
    });
  }

  _applyRoomState(rs, from) {
    this.hostId = rs.hostId || from || this.hostId;
    this.levelId = rs.levelId || this.levelId;
    this.mode = rs.mode || this.mode;
    this.maxUsers = rs.maxUsers || this.maxUsers;
    this.locked = !!rs.password;
    const wasStarted = this.started;
    this.started = !!rs.started;
    if (rs.world) {
      this.world = sanitizeWorldSync(rs.world);
      this.levelId = this.world.levelId || this.levelId;
      this.mode = this.world.mode || this.mode;
    }
    if (this.hostId) this._markHost(this.hostId);
    this._emitRoom();
    this._emit('roster', this._rosterArray());
    if (rs.world) this._applyWorldSync(this.world);
    if (this.started && !wasStarted) this._enterRealm();
    else if (this.status === 'lobby' || this.status === 'connecting') {
      this._pendingHint = '';
      this._setStatus('lobby');
    }
  }

  _markHost(id) {
    for (const [pid, rec] of this.roster) rec.host = pid === id;
    this.roster.set(id, { ...(this.roster.get(id) ?? { id, name: 'Host', charClass: 'wizard', ready: true, connected: true, duelWins: 0, duelLosses: 0 }), host: true });
  }

  _applyWorldSync(w) {
    const g = this.game;
    if (!w) return;
    const amb = g.world?.atmosphere?.ambience;
    if (amb && typeof amb.setTimeOfDay === 'function' && Number.isFinite(w.dayTime)) {
      // only nudge when visibly off, so the client's own smooth cycle keeps running between packets
      const now = amb.timeOfDay ?? 0;
      const diff = Math.abs(((now - w.dayTime + 1.5) % 1) - 0.5);
      if (diff > 0.01) amb.setTimeOfDay(w.dayTime);
    }
    if (w.lightningFlash > this._lastFlash + 0.2) {
      g.world?.gust?.(g.player?.position?.x ?? 0, g.player?.position?.z ?? 0, 1.2, 26);
      g.owl?.startle?.();
    }
    this._lastFlash = w.lightningFlash;
    this.world = w;
    this._emit('world', w);
  }

  // ---------------------------------------------------------------- public lobby API
  async createRealm({ levelId = 'i++', mode = 'coop', maxUsers = 4, password = '', code = null } = {}) {
    const chosen = LOBBY_LEVELS.some((l) => l.id === levelId) ? levelId : 'i++';
    this.levelId = chosen;
    this.mode = MODES.includes(mode) ? mode : 'coop';
    this.maxUsers = Math.max(2, Math.min(MAX_PLAYERS, Number(maxUsers) || 4));
    const room = normalizeRoomCode(code || makeRoomCode());
    if (!room || room === PUBLIC_ROOM) throw new Error('Could not make a room code');
    await this._connect(room, { password, asHost: true, maxUsers: this.maxUsers });
    this._saveResume({ role: 'host', code: room, password: password || '', levelId: chosen, mode: this.mode, maxUsers: this.maxUsers });
    return room;
  }

  async joinRealm({ code, password = '', name = null, charClass = null } = {}) {
    const room = normalizeRoomCode(code);
    if (!room) {
      this._pendingHint = 'Enter a 4-letter room code';
      this._setStatus('error', this._pendingHint);
      throw new Error('bad room code');
    }
    if (name) this.setName(name);
    if (charClass) this.setClass(charClass);
    await this._connect(room, { password, asHost: false });
    this._saveResume({ role: 'client', code: room, password: password || '' });
    // Wait for the host's room state (late-join sync). P2P needs a beat for peers to meet.
    this._pendingHint = 'Waiting for the host…';
    this._emit('status', { status: 'connecting', error: null, hint: this._pendingHint });
    const ok = await this._waitForHostState(room);
    if (!ok) {
      const msg = this._joinError || this._pendingHint || 'No host answered';
      this.connected = false;
      try { await this.transport.disconnect(); } catch { /* already closed */ }
      this.roomCode = null;
      this.roomId = null;
      this.isHost = false;
      this.hostId = null;
      this.status = 'error';
      this._joinError = null;
      throw new Error(msg);
    }
    return room;
  }

  async joinPublic({ name = null, charClass = null } = {}) {
    if (name) this.setName(name);
    if (charClass) this.setClass(charClass);
    await this._connect(PUBLIC_ROOM, { asHost: false, maxUsers: 8 });
    this._pendingHint = 'Public realm joined.';
    this._emit('status', { status: 'lobby', error: null, hint: this._pendingHint });
    // If nobody published room state yet, this tab opens the public realm.
    setTimeout(() => {
      if (!this.connected || this.isHost || this.roomCode !== PUBLIC_ROOM) return;
      if (!this.hostId && !this._joinError) this._becomeHostFallback();
    }, 700);
    return PUBLIC_ROOM;
  }

  _waitForHostState(room) {
    return new Promise((resolve) => {
      if (this.hostId || this.started) return resolve(true);
      let done = false;
      const finish = (ok, reason = '') => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        offRoom();
        offPeer();
        offReject();
        if (!ok) {
          const msg = this._joinError || reason || (this.peers.size === 0 ? 'Wrong password or room full' : 'No host answered');
          this._pendingHint = msg;
          this._setStatus('error', msg);
        }
        resolve(ok);
      };
      const offRoom = this.on('room', () => finish(true));
      const offPeer = this.on('peerJoin', () => {
        // the host's room state is pushed on join; keep waiting briefly for it
      });
      const offReject = this.on('reject', (msg) => finish(false, msg));
      const timer = setTimeout(() => finish(false), 8000);
      // if we are the only peer after the wait and the room is public, the caller handles it
      if (this.roomCode === PUBLIC_ROOM) finish(true);
      if (room === PUBLIC_ROOM) finish(true);
    });
  }

  autoJoinFromUrl(search = globalThis.location?.search ?? '') {
    const room = roomFromSearch(search);
    if (!room) return Promise.resolve(false);
    if (room === PUBLIC_ROOM) return this.joinPublic().then(() => true).catch(() => false);
    let resume = null;
    if (!this._suppressResume) {
      try { resume = JSON.parse(globalThis.sessionStorage?.getItem?.(resumeKey(room)) ?? 'null'); } catch { resume = null; }
    }
    const p = resume?.role === 'host'
      ? this.createRealm({ code: room, levelId: resume.levelId, mode: resume.mode, maxUsers: resume.maxUsers, password: resume.password })
      : this.joinRealm({ code: room, password: resume?.password ?? '' });
    return p.then(() => true).catch(() => false);
  }

  _saveResume(data) {
    if (this._suppressResume) return;
    try {
      const key = resumeKey(data.code);
      sessionStorage.setItem(key, JSON.stringify(data));
    } catch { /* private mode / tests */ }
  }

  setName(name) {
    const clean = String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 20);
    this.profile.name = clean || DEFAULT_NAME;
    this._putSelf();
    if (this.connected) this.transport.setUserState(this._userState());
    this._emitRoster();
  }

  setClass(charClass) {
    if (!LOBBY_CLASSES.includes(charClass)) return;
    this.profile.charClass = charClass;
    this._putSelf();
    if (this.connected) this.transport.setUserState(this._userState());
    if (this.game.player?.setLook) {
      try { this.game.player.setLook(charClass); this.game.heroLook = this.game.player.look; } catch { /* keep the current rig */ }
    }
    this._emitRoster();
  }

  setReady(ready) {
    this.profile.ready = !!ready;
    this._putSelf();
    if (this.connected) this.transport.setUserState(this._userState());
    this._emitRoster();
  }

  setRoomSettings(patch = {}) {
    if (!this.isHost || !this.connected) return false;
    if (patch.levelId && LOBBY_LEVELS.some((l) => l.id === patch.levelId)) this.levelId = patch.levelId;
    if (patch.mode && MODES.includes(patch.mode)) this.mode = patch.mode;
    if (Number.isFinite(Number(patch.maxUsers))) this.maxUsers = Math.max(2, Math.min(MAX_PLAYERS, Math.floor(Number(patch.maxUsers))));
    if (typeof patch.password === 'string') this.roomPassword = patch.password.trim().slice(0, 32);
    this._broadcastRoom();
    this._emitRoom();
    return true;
  }

  /** Host launches the realm. The world sync carries map/mode/clock; clients enter with it. */
  startRealm() {
    if (!this.isHost || !this.connected) return false;
    this.started = true;
    this.world = {
      ...sanitizeWorldSync({ ...this.world, levelId: this.levelId, mode: this.mode, started: true }),
      seed: this.game.CONFIG?.seed ?? 1337,
      dayTime: this.game.world?.atmosphere?.ambience?.timeOfDay ?? this.world.dayTime ?? 0.04,
    };
    this._broadcastRoom();
    this._emitRoom();
    this._enterRealm();
    return true;
  }

  _enterRealm() {
    const g = this.game;
    const wantLevel = this.world?.levelId ?? this.levelId;
    const haveLevel = g.level?.id;
    if (wantLevel && haveLevel && wantLevel !== haveLevel && typeof globalThis.location?.assign === 'function') {
      // each map is its own page load (levels/index.js): keep the room and rejoin on the target map
      this._saveResume({
        role: this.isHost ? 'host' : 'client', code: this.roomCode, password: this.roomPassword,
        levelId: wantLevel, mode: this.mode, maxUsers: this.maxUsers,
      });
      try {
        const u = new URL(levelUrl(wantLevel, location.href));
        u.searchParams.set('room', this.roomCode);
        location.assign(u.toString());
        return;
      } catch { /* fall through to in-place launch (headless) */ }
    }
    this._pendingHint = '';
    this.status = 'playing';
    this._setStatus('playing');
    if (g.flow?.startMultiplayerWorld) g.flow.startMultiplayerWorld();
    else if (g.flow?._startGame && g.flow.state === 'title') g.flow._startGame();
    (g.hud?.lobbyUi ?? g.lobby)?.close?.();
    this._applyWorldSync(this.world);
    this._emit('start', { levelId: wantLevel, mode: this.mode });
  }

  _becomeHostFallback() {
    if (!this.connected || this.isHost) return;
    this.isHost = true;
    this.hostId = this.localId;
    this._markHost(this.hostId);
    this._pendingHint = 'You are now the host.';
    this.transport.setUserState(this._userState());
    this._broadcastRoom();
    this._emit('hostChanged', { hostId: this.hostId, isHost: true });
    this._emitRoom();
    this._emitRoster();
    this._setStatus(this.status);
  }

  // ---------------------------------------------------------------- actions / sync
  sendEvent(kind, data, target = null) {
    if (!this.connected) return false;
    const clean = sanitizeEvent(kind, data);
    if (!clean) return false;
    return this.transport.sendAction('event', { k: kind, d: clean }, target);
  }

  sendChat(text) {
    const t = String(text ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120);
    if (!t) return false;
    this._emit('chat', { id: this.localId, name: this.profile.name, text: t, local: true });
    return this.sendEvent('chat', { text: t });
  }

  sendEmote(emoteId) {
    if (!EMOTES.some((e) => e.id === emoteId)) return false;
    this._emit('emote', { id: this.localId, name: this.profile.name, emoteId });
    return this.sendEvent('emote', { emoteId });
  }

  sendRespawn(x, z) {
    return this.sendEvent('respawn', { x, z });
  }

  _onRemoteEvent(kind, data, from) {
    if (kind === 'chat') {
      const rec = this.roster.get(from);
      this._emit('chat', { id: from, name: rec?.name ?? 'Wanderer', text: data.text });
      return;
    }
    if (kind === 'emote') {
      const rec = this.roster.get(from);
      this._emit('emote', { id: from, name: rec?.name ?? 'Wanderer', emoteId: data.emoteId });
      this._emit('event', { kind, data, from });
      return;
    }
    if (kind === 'bossHit') {
      if (this.isHost) this._hostApplyBossHit(data, from);
      return;
    }
    if (kind === 'hitConfirm') {
      if (data.targetId === this.localId) this._applyDuelHit(data, from);
      this._emit('event', { kind, data, from });
      return;
    }
    if (kind === 'bossState' && !this.isHost) {
      this._emit('bossState', data);
    }
    if (kind === 'spellCast' || kind === 'meleeSwing' || kind === 'respawn') this._emit('event', { kind, data, from });
  }

  _applyDuelHit(data, from) {
    if (this.mode !== 'duel') return;
    const g = this.game;
    const p = g.player;
    if (!p || typeof p.takeHit !== 'function' || p.alive === false) return;
    const attacker = this.snapshots.get(from);
    const res = p.takeHit({
      damage: data.dmg,
      kind: data.spellId || 'duel',
      from: attacker ? { x: attacker.x, z: attacker.z } : undefined,
      knockback: data.knockback || 0,
      parryable: false,
      blockable: true,
    });
    if (res === 'hit' && p.alive === false) this._recordDuelResult(from, true);
  }

  _recordDuelResult(winnerId, localLost) {
    const g = this.game;
    this._duelScore ??= { wins: 0, losses: 0 };
    if (localLost) this._duelScore.losses++;
    else this._duelScore.wins++;
    this.profile.scoreDirty = true;
    const rec = this.roster.get(this.localId);
    if (rec) {
      rec.duelWins = this._duelScore.wins;
      rec.duelLosses = this._duelScore.losses;
    }
    if (this.connected) this.transport.setUserState(this._userState());
    this._emit('duel', { winnerId, loserId: localLost ? this.localId : winnerId, localLost, wins: this._duelScore.wins, losses: this._duelScore.losses });
    // tell the attacker that their hit won the duel (so both sides count the result)
    if (localLost && winnerId && winnerId !== this.localId && this.connected) {
      this.transport.sendAction('duelResult', { loserId: this.localId }, winnerId);
    }
    if (!localLost) return;
    // respawn at the nearest bonfire after a short beat
    const bf = g.world?.bonfire ?? g.CONFIG?.world?.bonfire ?? { x: 0, z: 0 };
    setTimeout(() => {
      if (!this.connected || this.mode !== 'duel') return;
      if (g.player?.respawn) g.player.respawn(bf.x + 1, bf.z - 1);
      if (g.flow?.state === 'dead') g.flow._debugExplore?.();
      g.player?.setInvulnerableShimmer?.(1.6);
    }, 900);
  }

  _hostApplyBossHit(data, from) {
    const d = this.game.dragon;
    if (!d || typeof d.takeHit !== 'function') return;
    const pl = this.game.player;
    if (pl?.position) {
      try {
        d.takeHit({ damage: data.dmg, part: data.part || 'body', point: { x: pl.position.x, y: 1.2, z: pl.position.z }, heavy: (data.dmg || 0) >= 25, sourceId: from });
      } catch { /* boss may be in a state that refuses hits */ }
    }
  }

  /** Client sends a boss hit to the host (Host applies damage and broadcasts state). */
  sendBossHit(dmg, spellId = '', part = 'body') {
    if (!this.connected || this.isHost) return false;
    return this.sendEvent('bossHit', { targetId: this.hostId ?? 'host', dmg, spellId, part }, this.hostId);
  }

  _dayTime() {
    const amb = this.game.world?.atmosphere?.ambience;
    return Number.isFinite(amb?.timeOfDay) ? amb.timeOfDay : (this.world.dayTime ?? 0.04);
  }

  _hostWorldSync() {
    const amb = this.game.world?.atmosphere?.ambience;
    const flash = Math.max(0, Number(amb?.last?.flash) || 0);
    if (flash > this._lastFlash + 0.15) this._lastFlash = flash;
    this.world = sanitizeWorldSync({
      levelId: this.levelId,
      mode: this.mode,
      seed: this.game.CONFIG?.seed ?? 1337,
      dayTime: this._dayTime(),
      lightningFlash: this._lastFlash,
      started: this.started,
    });
    this.transport.sendAction('world', this.world);
    this._broadcastRoom();
  }

  _sendSnapshot() {
    const s = createSnapshot(this.game, this.game.player, { charClass: this.profile.charClass });
    // local profile class wins if player look differs during the staging screen
    s.charClass = this.profile.charClass;
    this.transport.sendAction('snap', encodeSnapshot(s));
  }

  _hostBossState() {
    const d = this.game.dragon;
    if (!d) return;
    const data = {
      state: d.state ?? 'sleeping', phase: d.phase ?? 1,
      hp: d.hp ?? 0, maxHp: d.maxHp ?? 1,
      x: d.position?.x ?? 0, z: d.position?.z ?? 0, yaw: d.yaw ?? 0,
      attack: d.brain?.action?.name ?? '',
    };
    this.sendEvent('bossState', data);
  }

  /** Per-frame tick. Solo: returns immediately with zero work. */
  update(dt = 0) {
    if (!this.connected) return;
    const d = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this._t += d;
    // host fallback election
    if (this._hostFallbackT > 0) {
      this._hostFallbackT -= d;
      if (this._hostFallbackT <= 0) {
        const ids = [this.localId, ...this.peers].sort();
        if (!this.hostId) {
          const next = ids[0];
          if (next === this.localId) this._becomeHostFallback();
          else {
            this.hostId = next;
            this._markHost(next);
            this._emit('hostChanged', { hostId: next, isHost: false });
            this._emitRoster();
          }
        }
      }
    }
    this._snapAcc += d;
    if (this._snapAcc >= 1 / SNAPSHOT_HZ) {
      this._snapAcc %= 1 / SNAPSHOT_HZ;
      this._sendSnapshot();
    }
    if (this.isHost) {
      this._syncAcc += d;
      if (this._syncAcc >= 1 / HOST_SYNC_HZ) {
        this._syncAcc %= 1 / HOST_SYNC_HZ;
        if (this.started) this._hostWorldSync();
      }
      if (this.started && this.game.dragon) {
        this._bossAcc += d;
        if (this._bossAcc >= 0.5) {
          this._bossAcc %= 0.5;
          this._hostBossState();
        }
      }
    } else if (this.started && this.world && this.world.levelId === this.levelId) {
      // client: keep the local day-night clock close to host (drift correction, 2 Hz)
      const amb = this.game.world?.atmosphere?.ambience;
      if (amb?.setTimeOfDay && Number.isFinite(this.world.dayTime)) {
        this._syncAcc += d;
        if (this._syncAcc >= 0.5) {
          this._syncAcc %= 0.5;
          const now = amb.timeOfDay ?? 0;
          const diff = ((now - this.world.dayTime + 1.5) % 1) - 0.5;
          if (Math.abs(diff) > 0.004) amb.setTimeOfDay(this.world.dayTime);
        }
      }
    }
  }

  async disconnect() {
    if (!this.connected && !this.roomCode) return;
    this.connected = false;
    this.started = false;
    this.peers.clear();
    this.snapshots.clear();
    try { await this.transport.disconnect(); } catch { /* already closed */ }
    this.roomCode = null;
    this.roomId = null;
    this.isHost = false;
    this.hostId = null;
    this.status = 'idle';
    this._pendingHint = '';
    this._emit('disconnected', {});
    this._emit('status', { status: 'idle', error: null, hint: '' });
  }
}

export { LOBBY_CLASSES, MODES, EMOTES };
