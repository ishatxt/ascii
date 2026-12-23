// High-level Multiplayer coordinator for AVADRA.
// Completely inert in Solo mode: ZERO sockets opened, ZERO timers running.
import { CONFIG } from '../core/config.js';
import { MpClient, getDefaultServerUrl } from './client.js';
import { RemotePlayers } from './remotePlayers.js';
import { OwlChat } from './owlChat.js';
import { levelUrl } from '../levels/index.js';
import {
  VALID_CLASSES,
  loadSavedClass,
  loadSavedName,
  sanitizeProfileName,
  saveProfileClass,
  saveProfileName,
} from './profile.js';

export class Multiplayer {
  constructor(game) {
    this.game = game;
    this.client = new MpClient();
    this.remotes = new RemotePlayers(game);
    this.owlChat = new OwlChat(this);
    this.active = false; // true once inside a live multiplayer match
    this.room = null; // serialized server room snapshot
    this.youId = null;
    this.publicRooms = [];
    this.lastError = null;
    this.playerName = loadSavedName();
    this.charClass = loadSavedClass(game.heroLook);
    if (game.player) game.player.name = this.playerName;
    this.players = new Map(); // id -> full roster member (includes self)
    this.localHp = 100;
    this.localMaxHp = 100;
    this.localAlive = true;
    this.localShieldT = 0;
    this.respawnTimer = 0;
    this._stateAcc = 0;
    this._clockAcc = 0;
    this._pendingLightning = null;
    this._sessionRoomPassword = '';
    this._profileListeners = new Set();
    this._bindEvents();
  }

  onProfileChange(fn) {
    if (typeof fn !== 'function') return () => {};
    this._profileListeners.add(fn);
    return () => this._profileListeners.delete(fn);
  }

  _emitProfile() {
    const snap = { name: this.playerName, charClass: this.charClass };
    for (const fn of this._profileListeners) {
      try { fn(snap); } catch { /* ignore */ }
    }
  }

  get inRoom() {
    return Boolean(this.room);
  }

  get isHost() {
    return Boolean(this.room && this.youId && this.room.hostId === this.youId);
  }

  get isPvp() {
    return Boolean(this.active && this.room?.mode === 'pvp');
  }

  get sendInterval() {
    const hz = CONFIG.multiplayer?.sendHz ?? 20;
    return 1 / Math.max(5, Math.min(30, hz));
  }

  getPvpTargets() {
    if (!this.isPvp) return [];
    return this.remotes.getPvpTargets();
  }

  setPlayerName(name, { syncServer = true } = {}) {
    const cleaned = sanitizeProfileName(name, this.playerName || 'Wanderer');
    this.playerName = cleaned;
    saveProfileName(cleaned);
    if (this.game.player) this.game.player.name = cleaned;
    const self = this.players.get(this.youId);
    if (self) self.name = cleaned;
    if (syncServer && this.client.connected) this.client.send({ type: 'set_name', name: cleaned });
    this._emitProfile();
    return cleaned;
  }

  setClass(cls, { syncServer = true } = {}) {
    const k = String(cls ?? '').toLowerCase();
    if (!VALID_CLASSES.has(k)) return null;
    this.charClass = k;
    saveProfileClass(k);
    const self = this.players.get(this.youId);
    if (self) self.charClass = k;
    // Live-swap local hero look if supported.
    if (typeof this.game.pickHeroLook === 'function' && this.game.heroLook !== k) {
      try { this.game.pickHeroLook(k); } catch { /* ignore */ }
    }
    if (syncServer && this.client.connected) this.client.send({ type: 'set_class', charClass: k });
    this._emitProfile();
    return k;
  }

  connect() {
    return this.client.connect();
  }

  requestPublicRooms() {
    if (!this.client.connected) {
      this.client.connect();
      return false;
    }
    return this.client.send({ type: 'list_rooms' });
  }

  createRoom({ level = 'i++', mode = 'pvp', maxPlayers = 6, isPublic = true, password = '' } = {}) {
    this.lastError = null;
    this._sessionRoomPassword = String(password ?? '');
    if (!this.client.connected) this.client.connect();
    return this.client.send({
      type: 'create_room',
      name: this.playerName,
      charClass: this.charClass,
      level,
      mode,
      maxPlayers,
      isPublic,
      password: this._sessionRoomPassword,
    });
  }

  joinRoom(code, password = '') {
    this.lastError = null;
    const cleanCode = String(code ?? '').trim().toUpperCase();
    if (!cleanCode) return false;
    this._sessionRoomPassword = String(password ?? '');
    if (!this.client.connected) this.client.connect();
    return this.client.send({
      type: 'join_room',
      code: cleanCode,
      password: this._sessionRoomPassword,
      name: this.playerName,
      charClass: this.charClass,
    });
  }

  leaveRoom() {
    this._sessionRoomPassword = '';
    this.client.send({ type: 'leave_room' });
    this._clearSession();
  }

  setReady(ready) {
    return this.client.send({ type: 'set_ready', ready: Boolean(ready) });
  }

  startMatch() {
    if (!this.isHost || !this.room) return false;
    return this.client.send({ type: 'start_match' });
  }

  getInviteUrl() {
    if (!this.room) return location.href;
    const u = new URL(location.href);
    u.searchParams.set('room', this.room.code);
    u.searchParams.set('level', this.room.level);
    const defUrl = getDefaultServerUrl();
    if (this.client.url && this.client.url !== defUrl) {
      u.searchParams.set('server', this.client.url);
    } else {
      u.searchParams.delete('server');
    }
    return u.toString();
  }

  onLocalMeleeSwing(kind, combo, yaw, charge = 0) {
    if (!this.active) return;
    this.client.send({ type: 'melee_swing', kind, combo, yaw, charge });
  }

  onLocalSpellCast(spellId, payload = {}) {
    if (!this.active) return;
    this.client.send({ type: 'spell_cast', spellId, ...payload });
  }

  reportPvpHit(targetId, damage, spell = 'melee', point = null) {
    if (!this.isPvp || !targetId) return;
    this.client.send({
      type: 'pvp_hit',
      targetId,
      damage: Math.round(damage),
      spell,
      point: point ? { x: point.x, y: point.y ?? 1.1, z: point.z } : null,
    });
  }

  update(dt) {
    if (!this.active && !this.room) return;
    if (this.localShieldT > 0) this.localShieldT = Math.max(0, this.localShieldT - dt);
    if (this.respawnTimer > 0) this.respawnTimer = Math.max(0, this.respawnTimer - dt);

    if (this.active) {
      this.remotes.update(dt);
      this.owlChat.update(dt);

      // Throttled 15–20 Hz local state snapshot.
      this._stateAcc += dt;
      if (this._stateAcc >= this.sendInterval) {
        this._stateAcc = 0;
        this._sendLocalState();
      }

      // 1 Hz Host world clock sync (day–night cycle & storm lightning).
      if (this.isHost) {
        this._clockAcc += dt;
        if (this._clockAcc >= 1.0) {
          this._clockAcc = 0;
          const amb = this.game.world?.ambience;
          const phase = typeof amb?.phase === 'number' ? amb.phase : null;
          if (phase !== null) {
            this.client.send({
              type: 'world_clock',
              phase,
              lightning: this._pendingLightning,
            });
            this._pendingLightning = null;
          }
        }
      }

      // Keep local player HP shimmer subtle when spawn-shielded.
      if (this.localShieldT > 0 && this.game.player?.rig?.mats) {
        const g = 0.25 + 0.2 * Math.sin(performance.now() * 0.015);
        for (const m of this.game.player.rig.mats) {
          if (m?.uniforms?.uInkGlow) m.uniforms.uInkGlow.value = Math.max(m.uniforms.uInkGlow.value, g);
        }
      }
    }
  }

  _sendLocalState() {
    const pl = this.game.player;
    if (!pl) return;
    const dm = pl.dragonMount;
    const dmActive = pl.state === 'dragonRide' && Boolean(dm?.active);
    const horseMounted = pl.state === 'ride' && Boolean(pl.horse);
    this.client.send({
      type: 'state',
      x: pl.position.x,
      y: pl.position.y,
      z: pl.position.z,
      yaw: pl.yaw,
      vx: pl.groundVel?.x ?? 0,
      vz: pl.groundVel?.z ?? 0,
      anim: pl.state,
      charClass: this.charClass,
      stanceId: pl.stanceId ?? 'flame',
      castForm: pl.castForm ?? 0,
      hp: Math.round(this.isPvp ? this.localHp : (pl.hp ?? 100)),
      maxHp: Math.round(this.isPvp ? this.localMaxHp : (pl.maxHp ?? 100)),
      mounted: horseMounted || dmActive,
      mountType: dmActive ? 'dragon' : horseMounted ? 'horse' : null,
      mountAlt: dmActive ? (dm.alt ?? 0) : 0,
      mountPitch: dmActive ? (dm.pitch ?? 0) : 0,
      mountBank: dmActive ? (dm.bank ?? 0) : 0,
      mountScale: dmActive ? (dm.scale ?? 1) : 1,
      wingPhase: dmActive ? (dm.wingPhase ?? 0) : 0,
      breathing: dmActive ? Boolean(dm.breathing) : false,
      horseYaw: dmActive ? (dm.yaw ?? pl.yaw) : horseMounted ? (pl.horse.yaw ?? pl.yaw) : pl.yaw,
      horseSpeed: dmActive ? (dm.speed ?? 0) : horseMounted ? (pl.horse.speed ?? 0) : 0,
    });
  }

  _enterLiveRealm() {
    const targetLevel = this.room?.level;
    const currentLevel = this.game.level?.id;
    // If room's realm differs from loaded level, navigate once while preserving ?room= & ?server=.
    if (targetLevel && currentLevel && targetLevel !== currentLevel) {
      const next = new URL(levelUrl(targetLevel, location.href));
      next.searchParams.set('room', this.room.code);
      next.searchParams.set('autostart', '1');
      const defUrl = getDefaultServerUrl();
      if (this.client.url && this.client.url !== defUrl) {
        next.searchParams.set('server', this.client.url);
      } else {
        next.searchParams.delete('server');
      }
      location.assign(next.toString());
      return;
    }

    this.active = true;
    this.localHp = 100;
    this.localMaxHp = 100;
    this.localAlive = true;
    this.localShieldT = 1.5;
    this.respawnTimer = 0;

    // Ensure local hero wears chosen class.
    if (typeof this.game.pickHeroLook === 'function' && this.game.heroLook !== this.charClass) {
      try { this.game.pickHeroLook(this.charClass); } catch { /* ignore */ }
    }

    // Spawn remote players already in room.
    this.remotes.syncRoster([...this.players.values()], this.youId);

    // Sync world clock from room snapshot if available.
    if (this.room?.worldClock?.phase != null && !this.isHost) {
      this.game.world?.ambience?.setTimeOfDay?.(this.room.worldClock.phase);
    }

    // Start gameplay directly without triggering Solo boss flow if on title.
    this.game.hud?.lobbyUi?.closeLobby?.();
    this.game.hud?.lobbyUi?.setInMatch?.(true);
    this.game.flow?.startMultiplayer?.();
    this.game.hud?.log?.(`Entered realm ${this.room.code} (${this.room.mode.toUpperCase()}).`, 'system');
  }

  _clearSession() {
    this.active = false;
    this.room = null;
    this.players.clear();
    this.remotes.clear();
    this.owlChat.reset();
    this.localShieldT = 0;
    this.respawnTimer = 0;
    this.game.hud?.lobbyUi?.setInMatch?.(false);
    this.game.hud?.lobbyUi?.render?.();
  }

  _bindEvents() {
    const c = this.client;

    c.on('open', () => {
      c.send({ type: 'set_name', name: this.playerName });
      c.send({ type: 'set_class', charClass: this.charClass });
      c.send({ type: 'list_rooms' });
      // Auto-join room from invite URL (?room=XXXX) or rejoin current room after reconnect.
      const pending = this._pendingJoinCode;
      if (pending) {
        this._pendingJoinCode = null;
        this.joinRoom(pending, this._sessionRoomPassword);
      } else if (this.room?.code) {
        c.send({
          type: 'join_room',
          code: this.room.code,
          password: this._sessionRoomPassword,
          name: this.playerName,
          charClass: this.charClass,
        });
      }
      this.game.hud?.lobbyUi?.render?.();
    });

    c.on('status', () => {
      this.game.hud?.lobbyUi?.render?.();
    });

    c.on('room_list', (msg) => {
      this.publicRooms = Array.isArray(msg.rooms) ? msg.rooms : [];
      this.game.hud?.lobbyUi?.render?.();
    });

    c.on('room_error', (msg) => {
      this.lastError = msg.error ?? 'Could not join realm.';
      this.game.hud?.lobbyUi?.render?.();
    });

    c.on('room_joined', (msg) => {
      this.lastError = null;
      this.youId = msg.youId;
      this.room = msg.room;
      this.owlChat.setThreshold(msg.owlChatDistance ?? CONFIG.multiplayer?.owlChatDistance ?? 28);
      this.players.clear();
      for (const p of msg.room?.players ?? []) this.players.set(p.id, p);
      if (msg.room?.started) {
        this._enterLiveRealm();
      } else {
        this.game.hud?.lobbyUi?.showStaging?.();
      }
    });

    c.on('room_left', () => {
      this._clearSession();
    });

    c.on('player_joined', (msg) => {
      const p = msg.player;
      if (!p) return;
      this.players.set(p.id, p);
      if (this.active) this.remotes.upsert(p);
      this.game.hud?.log?.(`${p.name} joined the realm.`, 'system');
      this.game.events?.emit?.('mp:join', p);
      this.game.hud?.lobbyUi?.render?.();
    });

    c.on('player_updated', (msg) => {
      const p = msg.player;
      if (!p) return;
      this.players.set(p.id, p);
      if (this.active && p.id !== this.youId) this.remotes.upsert(p);
      this.game.hud?.lobbyUi?.render?.();
    });

    c.on('player_left', (msg) => {
      const id = msg.id;
      this.players.delete(id);
      if (msg.newHostId && this.room) {
        this.room.hostId = msg.newHostId;
        const nh = this.players.get(msg.newHostId);
        if (nh) nh.isHost = true;
      }
      this.remotes.remove(id);
      this.game.hud?.log?.(`${msg.name ?? 'Wanderer'} left the realm.`, 'system');
      this.game.events?.emit?.('mp:leave', msg);
      this.game.hud?.lobbyUi?.render?.();
    });

    c.on('match_started', (msg) => {
      this.room = msg.room;
      this.players.clear();
      for (const p of msg.room?.players ?? []) this.players.set(p.id, p);
      this._enterLiveRealm();
    });

    c.on('state', (msg) => {
      const p = this.players.get(msg.id);
      if (p) {
        p.x = msg.x; p.y = msg.y; p.z = msg.z;
        p.hp = msg.hp; p.maxHp = msg.maxHp; p.alive = msg.alive;
        p.charClass = msg.charClass;
        if (typeof msg.stanceId === 'string') p.stanceId = msg.stanceId;
        if (typeof msg.castForm === 'number') p.castForm = msg.castForm;
      }
      if (this.active) this.remotes.applyState(msg);
    });

    c.on('world_clock', (msg) => {
      if (!this.active || this.isHost) return;
      if (typeof msg.phase === 'number') {
        this.game.world?.ambience?.setTimeOfDay?.(msg.phase);
      }
      if (msg.lightning) {
        this.game.world?.ambience?.triggerLightning?.(msg.lightning.x, msg.lightning.z, this.game);
      }
    });

    c.on('melee_swing', (msg) => {
      if (!this.active) return;
      this.remotes.triggerMelee(msg);
    });

    c.on('spell_cast', (msg) => {
      if (!this.active) return;
      this.remotes.triggerCast(msg);
      this.game.spells?.playRemoteSpell?.(msg);
    });

    c.on('pvp_damage', (msg) => {
      if (!this.active) return;
      const target = this.players.get(msg.targetId);
      if (target) {
        target.hp = msg.hp;
        target.maxHp = msg.maxHp;
        target.alive = !msg.killed;
      }
      if (msg.targetId === this.youId) {
        this.localHp = msg.hp;
        this.localMaxHp = msg.maxHp;
        this.localAlive = !msg.killed;
        const pl = this.game.player;
        if (pl) {
          pl.hp = Math.max(0, Math.round((msg.hp / Math.max(1, msg.maxHp)) * pl.maxHp));
          this.game.shake?.(msg.killed ? 0.65 : 0.25);
          if (msg.killed) pl.state = 'dead';
        }
        // Subtle ember spark burst on receiving damage.
        const pt = msg.point ?? pl?.position;
        if (pt) this.game.fx?.shed?.burst?.(pt.x, pt.y ?? 1.1, pt.z, 0, 1, 10);
      } else {
        this.remotes.triggerHurt(msg.targetId, msg.hp, msg.maxHp, msg.killed);
        const pt = msg.point;
        if (pt) this.game.fx?.shed?.burst?.(pt.x, pt.y ?? 1.1, pt.z, 0, 1, 10);
      }
      this.game.hud?.lobbyUi?.renderScoreboard?.();
    });

    c.on('pvp_kill', (msg) => {
      if (!this.active) return;
      const atk = this.players.get(msg.attackerId);
      const tgt = this.players.get(msg.targetId);
      if (atk && typeof msg.attackerKills === 'number') atk.kills = msg.attackerKills;
      if (tgt && typeof msg.targetDeaths === 'number') tgt.deaths = msg.targetDeaths;
      if (msg.targetId === this.youId) {
        this.localAlive = false;
        this.respawnTimer = (msg.respawnMs ?? 3000) / 1000;
      }
      this.game.hud?.log?.(`${msg.attackerName} defeated ${msg.targetName} (${msg.spell}).`, 'warn');
      this.game.events?.emit?.('mp:kill', msg);
      this.game.hud?.lobbyUi?.renderScoreboard?.();
    });

    c.on('pvp_respawn', (msg) => {
      if (!this.active) return;
      const p = this.players.get(msg.id);
      if (p) { p.alive = true; p.hp = msg.hp; p.maxHp = msg.maxHp; }
      if (msg.id === this.youId) {
        this.localAlive = true;
        this.localHp = msg.hp;
        this.localMaxHp = msg.maxHp;
        this.localShieldT = (msg.shieldMs ?? 1800) / 1000;
        this.respawnTimer = 0;
        const pl = this.game.player;
        if (pl) {
          const sp = CONFIG.world.playerSpawn;
          const off = (Math.random() - 0.5) * 14;
          pl.respawn(sp.x + off, sp.z + off * 0.5);
          pl.alive = true;
        }
        this.game.hud?.log?.('Returned to the realm.', 'system');
      } else {
        this.remotes.triggerRespawn(msg.id, msg.hp, msg.maxHp, msg.shieldMs);
      }
      this.game.hud?.lobbyUi?.renderScoreboard?.();
    });

    c.on('chat_msg', (msg) => {
      this.owlChat.handleProximityChat(msg);
    });

    c.on('owl_dispatch', (msg) => {
      this.owlChat.handleOwlDispatch(msg);
    });

    c.on('owl_delivered', (msg) => {
      this.owlChat.handleOwlDelivered(msg);
    });
  }
}
