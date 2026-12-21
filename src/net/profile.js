// Shared player profile helpers (username & class) persisted in localStorage.
// Pure validation/sanitization functions are exported for unit tests.

export const STORAGE_NAME_KEY = 'avadra_mp_name';
export const STORAGE_CLASS_KEY = 'avadra_mp_class';
export const DEFAULT_NAME = 'Wanderer';
export const NAME_MIN = 2;
export const NAME_MAX = 18;

export const PROFILE_CLASSES = Object.freeze([
  { id: 'wizard', name: 'Wizard', tag: 'WND', desc: 'Wand bolts, wards & arcane blasts' },
  { id: 'witch', name: 'Witch', tag: 'STF', desc: 'Starlight staff & sweeping waves' },
  { id: 'knight', name: 'Knight', tag: 'SWD', desc: 'Greatsword combos & heavy cleaves' },
  { id: 'grim', name: 'Grim', tag: 'SCY', desc: 'Reaper scythe & wide harvests' },
]);

export const VALID_CLASSES = new Set(PROFILE_CLASSES.map((c) => c.id));
export const CLASS_TAG = Object.fromEntries(PROFILE_CLASSES.map((c) => [c.id, c.tag]));

const NAME_PREFIXES = ['Ash', 'Cinder', 'Ember', 'Moon', 'Pale', 'Iron', 'Star', 'Dusk', 'Grim', 'Rime', 'Soot', 'Hollow'];
const NAME_SUFFIXES = ['walker', 'blade', 'wraith', 'scribe', 'keeper', 'warden', 'knight', 'spark', 'moth', 'crow', 'vane', 'born'];

/** Strip control chars, angle brackets, and collapse internal whitespace. */
export function sanitizeProfileName(raw, fallback = DEFAULT_NAME) {
  const cleaned = String(raw ?? '')
    .replace(/[\x00-\x1f\x7f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX);
  return cleaned || fallback;
}

/** Validate a user-typed username for the Account panel. */
export function validateProfileName(raw) {
  const trimmed = String(raw ?? '')
    .replace(/[\x00-\x1f\x7f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!trimmed) return { ok: false, name: '', error: 'Enter a username.' };
  if (trimmed.length < NAME_MIN) {
    return { ok: false, name: trimmed, error: `Username must be at least ${NAME_MIN} characters.` };
  }
  if (trimmed.length > NAME_MAX) {
    return { ok: false, name: trimmed.slice(0, NAME_MAX), error: `Username must be ${NAME_MAX} characters or fewer.` };
  }
  return { ok: true, name: trimmed, error: '' };
}

export function generateRandomName(rng = Math.random) {
  const p = NAME_PREFIXES[Math.floor(rng() * NAME_PREFIXES.length) % NAME_PREFIXES.length];
  const s = NAME_SUFFIXES[Math.floor(rng() * NAME_SUFFIXES.length) % NAME_SUFFIXES.length];
  return `${p}${s}`.slice(0, NAME_MAX);
}

export function loadSavedName(storage = globalThis.localStorage) {
  try {
    const v = sanitizeProfileName(storage?.getItem(STORAGE_NAME_KEY) ?? '', '');
    if (v.length >= NAME_MIN) return v;
  } catch { /* ignore */ }
  return DEFAULT_NAME;
}

export function saveProfileName(name, storage = globalThis.localStorage) {
  const v = sanitizeProfileName(name, DEFAULT_NAME);
  try { storage?.setItem(STORAGE_NAME_KEY, v); } catch { /* ignore */ }
  return v;
}

export function loadSavedClass(fallback = 'wizard', storage = globalThis.localStorage) {
  try {
    const v = String(storage?.getItem(STORAGE_CLASS_KEY) ?? '').trim().toLowerCase();
    if (VALID_CLASSES.has(v)) return v;
  } catch { /* ignore */ }
  return VALID_CLASSES.has(fallback) ? fallback : 'wizard';
}

export const STORAGE_NAMETAG_KEY = 'avadra_show_nametag';

export function loadShowNameTag(storage = globalThis.localStorage) {
  try {
    const v = storage?.getItem(STORAGE_NAMETAG_KEY);
    if (v === '0' || v === 'false') return false;
  } catch { /* ignore */ }
  return true;
}

export function saveShowNameTag(show, storage = globalThis.localStorage) {
  const on = Boolean(show);
  try { storage?.setItem(STORAGE_NAMETAG_KEY, on ? '1' : '0'); } catch { /* ignore */ }
  return on;
}

export function saveProfileClass(cls, storage = globalThis.localStorage) {
  const k = String(cls ?? '').trim().toLowerCase();
  if (!VALID_CLASSES.has(k)) return null;
  try { storage?.setItem(STORAGE_CLASS_KEY, k); } catch { /* ignore */ }
  return k;
}
