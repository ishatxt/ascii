// Centralized reactive Dev Gate & Feature-Flag Store for AVADRA.
// Strictly separates the sturdy Normal (Public) Game from the password-protected Dev Vault.
// Only the SHA-256 digest of the Dev passphrase is stored in source or localStorage.

const HASH_KEY = 'avadra.devHash.v1';
const SESSION_KEY = 'avadra.devSession.v1';
// SHA-256 hex digest of the default Dev Vault passphrase (never stored in plaintext).
const DEFAULT_HASH = 'ee29f095bb10b1cbe966b58625fdc2a43ea87297170ac08370571c49ee5dffc0';

// Pure-JS SHA-256 fallback for environments without crypto.subtle (e.g., plain HTTP or minimal mocks).
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x, n) {
  return (x >>> n) | (x << (32 - n));
}

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  return new Uint8Array(out);
}

function sha256Js(str) {
  const bytes = utf8Bytes(String(str));
  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 4, bitLen >>> 0, false);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000) >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let o = 0; o < padLen; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(o + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, '0')).join('');
}

export async function hashPassphrase(input) {
  const s = String(input ?? '');
  try {
    const subtle = globalThis.crypto?.subtle;
    if (subtle?.digest) {
      const bytes = utf8Bytes(s);
      const digest = await subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fall back to pure-JS SHA-256 below.
  }
  return sha256Js(s);
}

function getStorage(name) {
  try {
    return globalThis[name] ?? null;
  } catch {
    return null;
  }
}

let _memoryHash = null;

function readStoredHash() {
  const ls = getStorage('localStorage');
  const raw = ls?.getItem?.(HASH_KEY);
  if (/^[0-9a-f]{64}$/.test(raw || '')) return raw;
  return _memoryHash || DEFAULT_HASH;
}

function readSessionUnlock() {
  const ss = getStorage('sessionStorage');
  return ss?.getItem?.(SESSION_KEY) === '1';
}

function writeSessionUnlock(on) {
  const ss = getStorage('sessionStorage');
  if (!ss) return;
  try {
    if (on) ss.setItem(SESSION_KEY, '1');
    else ss.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage quota errors in sandboxed contexts.
  }
}

const listeners = new Set();

function makeDefaultFlags() {
  return {
    enableCraft: false,
    enableBreathingStyles: false,
    enableOwl: false,
    enableDragonMount: true,
    enableHorseMount: false,
    dragonScale: 1.0,
    godMode: false,
    speedMul: 1.0,
    freeCam: false,
    debugStats: false,
    bossAiPaused: false,
    eclipseOverride: false,
    fogNear: null,
    fogFar: null,
  };
}

export const devState = {
  devUnlocked: readSessionUnlock(),
  ...makeDefaultFlags(),
  failedAttempts: 0,
  lockoutUntil: 0,
};

function notify(key) {
  for (const fn of listeners) {
    try { fn(devState, key); } catch { /* keep listeners isolated */ }
  }
}

export function subscribeDevState(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setDevFlag(key, value) {
  if (!(key in devState)) return;
  if (key === 'devUnlocked') return; // Only unlock/lock via verified helpers.
  if (key === 'dragonScale') value = Math.max(0.7, Math.min(2.0, Number(value) || 1.0));
  if (key === 'speedMul') value = Math.max(0.5, Math.min(3.0, Number(value) || 1.0));
  if (devState[key] === value) return;
  devState[key] = value;
  notify(key);
}

export function getLockoutRemainingMs(now = Date.now()) {
  return Math.max(0, devState.lockoutUntil - now);
}

export async function verifyDevPassphrase(passphrase) {
  const now = Date.now();
  const waitMs = getLockoutRemainingMs(now);
  if (waitMs > 0) return { ok: false, reason: 'lockout', waitMs };
  const clean = String(passphrase ?? '');
  if (!clean) return { ok: false, reason: 'empty', waitMs: 0 };

  const hash = await hashPassphrase(clean);
  if (hash === readStoredHash()) {
    devState.failedAttempts = 0;
    devState.lockoutUntil = 0;
    devState.devUnlocked = true;
    writeSessionUnlock(true);
    notify('devUnlocked');
    return { ok: true, reason: 'ok', waitMs: 0 };
  }

  devState.failedAttempts += 1;
  let penalty = 0;
  if (devState.failedAttempts >= 5) penalty = 5000;
  else if (devState.failedAttempts >= 3) penalty = 2000;
  if (penalty > 0) devState.lockoutUntil = now + penalty;
  return { ok: false, reason: 'invalid', waitMs: penalty };
}

export async function changeDevPassphrase(nextPassphrase) {
  if (!devState.devUnlocked) return { ok: false, reason: 'locked' };
  const clean = String(nextPassphrase ?? '').trim();
  if (clean.length < 4) return { ok: false, reason: 'tooShort' };
  const hash = await hashPassphrase(clean);
  _memoryHash = hash;
  try {
    getStorage('localStorage')?.setItem?.(HASH_KEY, hash);
  } catch {
    // Still active in memory for this session.
  }
  return { ok: true, reason: 'ok' };
}

export function lockDevMode() {
  const defaults = makeDefaultFlags();
  Object.assign(devState, defaults);
  devState.devUnlocked = false;
  writeSessionUnlock(false);
  notify('lock');
}

export function resetDevFlagsForTests() {
  Object.assign(devState, makeDefaultFlags());
  devState.devUnlocked = false;
  devState.failedAttempts = 0;
  devState.lockoutUntil = 0;
  _memoryHash = null;
  writeSessionUnlock(false);
  notify('reset');
}

/** True only when both Dev Mode is unlocked and the named experimental flag is toggled on. */
export function isDevFeatureOn(flagName) {
  return devState.devUnlocked && Boolean(devState[flagName]);
}

/** Rideable Dragon is the default public mount on every map (scale slider stays inside Dev Vault). */
export function isDragonMountOn() {
  return Boolean(devState.enableDragonMount);
}

/** Effective dragon scale: locked to sleek 1.0x in Normal Mode, customizable (0.7x-2.0x) in Dev Vault. */
export function effectiveDragonScale() {
  return devState.devUnlocked ? Math.max(0.7, Math.min(2.0, Number(devState.dragonScale) || 1.0)) : 1.0;
}
