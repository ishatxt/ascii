// Clean WebSocket client for self-hosted AVADRA multiplayer.
// Zero network activity until connect() is called (Solo mode never calls it).
import { CONFIG } from '../core/config.js';

const STORAGE_SERVER_KEY = 'avadra_mp_server';
const QUEUEABLE_TYPES = new Set(['list_rooms', 'create_room', 'join_room', 'set_name', 'set_class']);

/** Validate that a server URL uses ws:// or wss:// only. */
export function normalizeServerUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') return null;
    return parsed.href.replace(/\/$/, '');
  } catch {
    return null;
  }
}

/** True if url is insecure ws:// while the page itself is served over https:. */
export function isMixedContentWs(url, loc = globalThis.location) {
  if (!url || !loc || loc.protocol !== 'https:') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'ws:';
  } catch {
    return false;
  }
}

/** Default WebSocket endpoint: same-origin /ws over HTTP/HTTPS, else CONFIG fallback. */
export function getDefaultServerUrl(loc = globalThis.location) {
  try {
    if (loc && (loc.protocol === 'http:' || loc.protocol === 'https:') && loc.host) {
      const wsProto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${loc.host}/ws`;
    }
  } catch { /* ignore */ }
  return normalizeServerUrl(CONFIG.multiplayer?.serverUrl) ?? 'ws://localhost:8080';
}

/** Resolve server URL: ?server= param > safe saved localStorage > same-origin /ws > CONFIG fallback. */
export function resolveServerUrl(loc = globalThis.location, storage = globalThis.localStorage) {
  try {
    const params = new URLSearchParams(loc?.search ?? '');
    const qp = normalizeServerUrl(params.get('server') ?? '');
    if (qp && !isMixedContentWs(qp, loc)) return qp;
  } catch { /* ignore */ }
  try {
    const saved = normalizeServerUrl(storage?.getItem(STORAGE_SERVER_KEY) ?? '');
    if (saved && !isMixedContentWs(saved, loc)) return saved;
  } catch { /* ignore */ }
  return getDefaultServerUrl(loc);
}

export function saveServerUrl(raw, storage = globalThis.localStorage) {
  const valid = normalizeServerUrl(raw);
  if (!valid) return null;
  try {
    storage?.setItem(STORAGE_SERVER_KEY, valid);
  } catch { /* ignore */ }
  return valid;
}

export function clearSavedServerUrl(storage = globalThis.localStorage) {
  try {
    storage?.removeItem(STORAGE_SERVER_KEY);
  } catch { /* ignore */ }
}

export class MpClient {
  constructor() {
    this.url = resolveServerUrl();
    this.ws = null;
    this.connected = false;
    this.connecting = false;
    this.id = null;
    this.rtt = 0;
    this.status = 'idle'; // idle | connecting | open | reconnecting | closed | error
    this.error = null;
    this._listeners = new Map();
    this._wantOpen = false;
    this._reconnectTimer = null;
    this._reconnectAttempt = 0;
    this._pingTimer = null;
    this._pendingQueue = [];
  }

  on(type, fn) {
    let set = this._listeners.get(type);
    if (!set) {
      set = new Set();
      this._listeners.set(type, set);
    }
    set.add(fn);
    return () => set.delete(fn);
  }

  _emit(type, data) {
    const set = this._listeners.get(type);
    if (set) {
      for (const fn of set) {
        try { fn(data); } catch (err) { console.error('[mp-client] listener failed', type, err); }
      }
    }
    const any = this._listeners.get('*');
    if (any) {
      for (const fn of any) {
        try { fn(type, data); } catch (err) { console.error('[mp-client] wildcard listener failed', err); }
      }
    }
  }

  setServerUrl(raw) {
    const valid = normalizeServerUrl(raw);
    if (!valid) return false;
    if (isMixedContentWs(valid)) {
      this.error = 'Use wss:// on HTTPS pages.';
      this._emit('status', { status: this.status, error: this.error });
      return false;
    }
    saveServerUrl(valid);
    this.url = valid;
    if (this._wantOpen) {
      this.disconnect();
      this.connect(valid);
    }
    return true;
  }

  resetServerUrl() {
    clearSavedServerUrl();
    const def = getDefaultServerUrl();
    this.url = def;
    this.error = null;
    if (this._wantOpen) {
      this.disconnect();
      this.connect(def);
    } else {
      this._emit('status', { status: this.status, url: this.url });
    }
    return def;
  }

  connect(overrideUrl = null) {
    const target = overrideUrl ? normalizeServerUrl(overrideUrl) : this.url;
    if (!target) {
      this.status = 'error';
      this.error = 'Use ws:// or wss:// server URL.';
      this._emit('status', { status: this.status, error: this.error });
      return false;
    }
    if (isMixedContentWs(target)) {
      this.status = 'error';
      this.error = 'Use wss:// on HTTPS pages.';
      this._emit('status', { status: this.status, error: this.error });
      return false;
    }
    this.url = target;
    this._wantOpen = true;
    clearTimeout(this._reconnectTimer);
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return true;
    }
    this.connecting = true;
    this.status = this._reconnectAttempt > 0 ? 'reconnecting' : 'connecting';
    this.error = null;
    this._emit('status', { status: this.status, url: this.url });

    let ws;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.connecting = false;
      this.status = 'error';
      this.error = 'Could not reach server.';
      this._emit('status', { status: this.status, error: this.error });
      return false;
    }

    this.ws = ws;
    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this.connecting = false;
      this.connected = true;
      this._reconnectAttempt = 0;
      this.status = 'open';
      this.error = null;
      this._startPing();
      this._emit('status', { status: 'open', url: this.url });
      this._emit('open', { url: this.url });
      this._flushQueue();
    });

    ws.addEventListener('message', (ev) => {
      if (this.ws !== ws || typeof ev.data !== 'string') return;
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'welcome') {
        this.id = msg.id;
      } else if (msg.type === 'pong') {
        const sent = Number(msg.t);
        if (Number.isFinite(sent)) this.rtt = Math.max(0, Math.round(Date.now() - sent));
      }
      this._emit(msg.type, msg);
    });

    ws.addEventListener('error', () => {
      if (this.ws !== ws) return;
      this.error = 'Connection interrupted.';
    });

    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this._stopPing();
      this.ws = null;
      this.connecting = false;
      this.connected = false;
      if (this._wantOpen) {
        this.status = 'reconnecting';
        this._emit('status', { status: 'reconnecting', error: this.error });
        const delay = Math.min(6000, 900 * Math.pow(1.45, this._reconnectAttempt++));
        this._reconnectTimer = setTimeout(() => {
          if (this._wantOpen) this.connect();
        }, delay);
      } else {
        this.status = 'closed';
        this._emit('status', { status: 'closed' });
      }
      this._emit('close', {});
    });

    return true;
  }

  disconnect() {
    this._wantOpen = false;
    this._pendingQueue.length = 0;
    clearTimeout(this._reconnectTimer);
    this._reconnectTimer = null;
    this._stopPing();
    const ws = this.ws;
    this.ws = null;
    this.connected = false;
    this.connecting = false;
    this.status = 'closed';
    if (ws) {
      try { ws.close(1000, 'Client disconnected'); } catch { /* ignore */ }
    }
    this._emit('status', { status: 'closed' });
  }

  send(msg) {
    if (!msg || typeof msg.type !== 'string') return false;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (this._wantOpen && QUEUEABLE_TYPES.has(msg.type)) {
        // Deduplicate queued room actions/meta updates so only the latest intent fires on open.
        if (msg.type === 'create_room' || msg.type === 'join_room') {
          this._pendingQueue = this._pendingQueue.filter(
            (m) => m.type !== 'create_room' && m.type !== 'join_room',
          );
        } else {
          this._pendingQueue = this._pendingQueue.filter((m) => m.type !== msg.type);
        }
        this._pendingQueue.push(msg);
        return true;
      }
      return false;
    }
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  _flushQueue() {
    if (!this._pendingQueue.length || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const queued = this._pendingQueue.splice(0);
    for (const msg of queued) {
      try {
        this.ws.send(JSON.stringify(msg));
      } catch {
        break;
      }
    }
  }

  _startPing() {
    this._stopPing();
    this._pingTimer = setInterval(() => {
      this.send({ type: 'ping', t: Date.now(), rtt: this.rtt });
    }, 3000);
  }

  _stopPing() {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
  }
}
