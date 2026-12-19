// Multiplayer transport boundary (ADR-142).
//
// All gameplay code talks to this adapter, never to a network library. Today the adapter joins a
// serverless Trystero room (WebRTC P2P, loaded on demand from esm.run, so static hosting needs no
// backend); a WebSocket / PartyServer transport can replace it later by implementing the same
// methods. The import and room join happen ONLY when connect() is called: Solo mode never imports
// the network library and has zero network overhead.

const DEFAULT_IMPORT_URL = 'https://esm.run/trystero';
const STATE_ACTION = '__avadra_state';
const ROOM_ACTION = '__avadra_room';

/** Build a short ephemeral id (one per tab; never stored in localStorage). */
export function ephemeralId() {
  try {
    const a = new Uint32Array(2);
    globalThis.crypto?.getRandomValues?.(a);
    return [...a].map((n) => (n >>> 0).toString(36)).join('');
  } catch {
    return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  }
}

export class Transport {
  /**
   * @param {object} [opts]
   * @param {string} [opts.appId] Trystero app namespace
   * @param {string} [opts.importUrl] module URL (default https://esm.run/trystero)
   * @param {Function} [opts.importer] test seam: async () => ({ joinRoom })
   * @param {object} [opts.factory] test seam: transport implementation factory
   */
  constructor(opts = {}) {
    this.appId = opts.appId ?? 'avadra-ascii-lobby-v1';
    this.importUrl = opts.importUrl ?? DEFAULT_IMPORT_URL;
    this.importer = typeof opts.importer === 'function' ? opts.importer : null;
    this.selfId = opts.selfId ?? ephemeralId();
    this.roomId = null;
    this.password = null;
    this.maxUsers = 8;
    this.connected = false;
    this._room = null;
    this._impl = null;
    this._send = null;
    this._actions = new Map(); // name → Set<fn>
    this._state = null;
    this._roomState = null;
    this._userHandlers = new Set();
    this._roomHandlers = new Set();
    this._joinHandlers = new Set();
    this._leaveHandlers = new Set();
    this._errorHandlers = new Set();
    this._peers = new Set();
    this._joinedAt = 0;
  }

  onAction(name, fn) {
    if (!this._actions.has(name)) this._actions.set(name, new Set());
    this._actions.get(name).add(fn);
    return () => this._actions.get(name)?.delete(fn);
  }

  _dispatchAction(name, data, from) {
    const set = this._actions.get(name);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(data, from);
      } catch (err) {
        this._emitError(err);
      }
    }
  }

  onUserState(fn) { this._userHandlers.add(fn); return () => this._userHandlers.delete(fn); }
  onRoomState(fn) { this._roomHandlers.add(fn); return () => this._roomHandlers.delete(fn); }
  onPeerJoin(fn) { this._joinHandlers.add(fn); return () => this._joinHandlers.delete(fn); }
  onPeerLeave(fn) { this._leaveHandlers.add(fn); return () => this._leaveHandlers.delete(fn); }
  onError(fn) { this._errorHandlers.add(fn); return () => this._errorHandlers.delete(fn); }

  _emitError(err) {
    const e = err instanceof Error ? err : new Error(String(err));
    for (const fn of this._errorHandlers) {
      try { fn(e); } catch { /* handler failure must not break the frame */ }
    }
  }

  /** Peer ids currently in the room (excluding self). */
  getPeers() {
    return [...this._peers];
  }

  /** Connect to `roomId` with the serverless transport. Resolves when the room is joined. */
  async connect({ roomId, password = '', maxUsers = 8, appId = null } = {}, factoryOpts = null) {
    if (!roomId) throw new Error('a room code is required');
    if (this.connected) await this.disconnect();
    this.roomId = String(roomId).toUpperCase();
    this.password = password ? String(password) : null;
    this.maxUsers = Math.max(2, Math.min(8, Number(maxUsers) || 8));
    this._joinedAt = Date.now();

    let impl = factoryOpts ?? this._impl;
    if (!impl) {
      if (typeof this.importer === 'function') impl = await this.importer();
      else {
        // Loaded only here, on the multiplayer path. Solo never reaches this line.
        impl = await import(/* @vite-ignore */ this.importUrl);
      }
    }
    const joinRoom = impl?.joinRoom ?? impl?.default?.joinRoom ?? impl?.default;
    if (typeof joinRoom !== 'function') throw new Error('Trystero joinRoom is not available');
    const config = { appId: appId ?? this.appId };
    if (this.password) config.password = this.password;
    // Trystero accepts extra relay options but ignores unknown ones; maxUsers is enforced by the
    // session roster too (P2P rooms have no server-side capacity check).
    let room;
    try {
      room = joinRoom(config, this.roomId);
    } catch (err) {
      this._emitError(err);
      throw err;
    }
    if (!room) throw new Error('could not open the portal');
    this._room = room;
    this._impl = impl;
    if (room.selfId) this.selfId = String(room.selfId);
    this.connected = true;

    // One multiplexed reliable action carries every message; state actions are reserved internally.
    const pair = room.makeAction ? room.makeAction('a') : null;
    if (Array.isArray(pair)) this._send = pair[0];
    const receive = Array.isArray(pair) ? pair[1] : null;
    if (typeof receive === 'function') {
      receive((msg, peerId) => this._receive(msg, String(peerId ?? '')));
    }

    room.onPeerJoin?.((peerId) => {
      const id = String(peerId);
      this._peers.add(id);
      // Existing peers push their user state to every newcomer; the session (host) decides
      // whether to send room state, so a full room can reject before leaking its room state.
      if (this._state != null) this._sendEnvelope({ t: STATE_ACTION, d: this._state }, id);
      for (const fn of this._joinHandlers) {
        try { fn(id); } catch (err) { this._emitError(err); }
      }
    });
    room.onPeerLeave?.((peerId) => {
      const id = String(peerId);
      this._peers.delete(id);
      for (const fn of this._leaveHandlers) {
        try { fn(id); } catch (err) { this._emitError(err); }
      }
    });
    const existing = typeof room.getPeers === 'function' ? Object.keys(room.getPeers() ?? {}) : [];
    for (const id of existing) this._peers.add(String(id));
    return this;
  }

  _receive(msg, from) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === STATE_ACTION) {
      for (const fn of this._userHandlers) {
        try { fn(msg.d, from); } catch (err) { this._emitError(err); }
      }
      return;
    }
    if (msg.t === ROOM_ACTION) {
      // Only the host keeps room state to push to newcomers; a client must never echo it.
      for (const fn of this._roomHandlers) {
        try { fn(msg.d, from); } catch (err) { this._emitError(err); }
      }
      return;
    }
    if (msg.t === 'a') this._dispatchAction(msg.a, msg.d, from);
  }

  _sendEnvelope(env, peerId = null) {
    if (!this.connected || !this._send) return false;
    try {
      if (peerId) this._send(env, peerId);
      else this._send(env);
      return true;
    } catch (err) {
      this._emitError(err);
      return false;
    }
  }

  /** Send a reliable one-off action (string name + JSON-safe payload), optionally to one peer. */
  sendAction(name, data, peerId = null) {
    return this._sendEnvelope({ t: 'a', a: String(name), d: data }, peerId);
  }

  /** Broadcast this tab's user state (name, class, ready, transform metadata, ...). */
  setUserState(state, peerId = null) {
    this._state = state;
    return this._sendEnvelope({ t: STATE_ACTION, d: state }, peerId);
  }

  /** Broadcast host-owned room state (settings, roster, started, world clock...). */
  setRoomState(state, peerId = null) {
    this._roomState = state;
    return this._sendEnvelope({ t: ROOM_ACTION, d: state }, peerId);
  }

  async disconnect() {
    if (!this.connected && !this._room) return;
    this.connected = false;
    this._peers.clear();
    const room = this._room;
    this._room = null;
    this._send = null;
    this._state = null;
    this._roomState = null;
    try { room?.leave?.(); } catch (err) { this._emitError(err); }
  }
}
