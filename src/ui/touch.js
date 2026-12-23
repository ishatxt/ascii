import { CONFIG } from '../core/config.js';
import { el } from './dom.js';
import { injectTouchStyle } from './touchStyle.js';
import { aimWithoutCursor } from './aim.js';
import { makeTouchIcon } from './svgArt.js';
import { getBreathingStyle } from '../entities/player/breathing.js';
import { isDevFeatureOn, isDragonMountOn } from '../core/devState.js';

// Touch controls for phones / tablets (contract: docs/ARCHITECTURE.md → Touch controls).
// A thin layer ON TOP of core/input.js: the left-thumb stick feeds input.setVirtualAxis(), the
// right-thumb buttons feed input.setVirtual(code, down) with the actions' virtual codes ('@attack',
// core/bindings.js: a keyboard remap never moves a touch button), so the player and flow keep
// reading the same actions and every edge (tap / hold / release) is the real device's:
//   stick → move (analog; pushed to the rim = @sprint)   ATTACK → @attack (tap light, hold the charged cleave)
//   BLOCK → @block (hold block, tap parry)   DODGE → @dodge   FLASK → @flask   LOCK → @lockOn   || → @pause
//   spell box → choose the spell   CAST → @spell1..@spell5 (the same actions as 1–5)
//   BROOM → @mount (V: mount / land)   UP / DOWN (while flying) → @dodge (Space, climb) / @sprint (Shift, sink)
// The hold map lets two controls share an action (e.g. DODGE and UP both press @dodge) without one
// finger's release dropping the other's hold.
// ATTACK, BLOCK and DODGE are one cluster of three tiles that all touch (the pad, CONFIG.touch.pad):
// a touch on or near it goes to the nearest tile, and a thumb that slides from one tile onto another
// releases the first and presses the second without lifting. The player moves and sizes the cluster
// in the pause menu (PAD POSITION / PAD SIZE, kept in localStorage).
// Aim: in a fight with the dragon targetable (and within CONFIG.touch.autoAimRange) game.mouseGround
// is put on its lock point (auto-aim); otherwise it sits CONFIG.touch.aimDistance m ahead of the hero
// along the last stick direction. Taps on the bare screen dismiss "press any key" screens (title,
// death) as a virtual click; the HUD prompt ("[@interact] Rest", "... Fight again") is tappable. Two fingers
// on the bare screen pinch-zoom through cameraRig.zoom. Held upright (portrait) the game plays on:
// the stick and the pad sit in the lower part of the screen and the camera opens (ADR-097).
// Inert (no DOM, no state) until activated: `pointer: coarse` at boot, ?touch in the URL, or the
// first touch. ?touch=0 keeps it off. Desktop mouse + keyboard play never sees it.

const PLAY = new Set(['explore', 'bossIntro', 'boss']);
const TAP_DISMISS = new Set(['title', 'dead']);
const RING = 12; // glyphs around the stick: an ASCII-drawn circle, arrows at the four cardinals
const RING_R = 62; // px
const TAU = Math.PI * 2;
const DOUBLE_TAP_MS = 350; // two touchends this close are a double tap (iOS zooms the page on one)
const CHARGE_CELLS = 6;
const SPRINT_OFF = 0.08; // hysteresis below sprintAt before the sprint drops

const BUTTONS = [
  { id: 'attack', code: '@attack', glyph: '†', label: 'ATTACK', tile: true },
  { id: 'heavy', code: '@heavy', glyph: '‡', label: 'HEAVY', sub: 'hold: charge', tile: true },
  { id: 'block', code: '@block', glyph: '[#]', label: 'BLOCK', sub: 'tap: parry', tile: true },
  { id: 'dodge', code: '@dodge', glyph: '»', label: 'DODGE', tile: true },
  { id: 'flask', code: '@flask', glyph: '◆', label: 'FLASK' },
  { id: 'lock', code: '@lockOn', glyph: '◎', label: 'LOCK' },
  { id: 'pause', code: '@pause', glyph: '||', label: '' },
  { id: 'cast', code: '@spell3', glyph: '✦', label: 'CAST', extra: true },
  { id: 'stance', code: '@stance', glyph: '◈', label: 'STANCE', extra: true },
  { id: 'broom', code: '@mount', glyph: '~', label: 'BROOM', extra: true },
  { id: 'dragon', code: '@dragonMount', glyph: 'W', label: 'DRGN', extra: true },
  { id: 'ascend', code: '@dodge', glyph: '▲', label: 'UP', flight: true, extra: true },
  { id: 'descend', code: '@sprint', glyph: '▼', label: 'DOWN', flight: true, extra: true },
  { id: 'dAscend', code: '@dodge', glyph: '▲', label: 'CLIMB', dragon: true, extra: true },
  { id: 'dDescend', code: '@dragonDown', glyph: '▼', label: 'DIVE', dragon: true, extra: true },
  { id: 'dBreath', code: '@dragonBreath', glyph: '✦', label: 'FLAME', dragon: true, extra: true },
  { id: 'dBoost', code: '@sprint', glyph: '»', label: 'BOOST', dragon: true, extra: true },
  { id: 'dLand', code: '@dragonLand', glyph: '↓', label: 'LAND', dragon: true, extra: true },
];

// The wizard's five spells: the display marks match the HUD's SP strip; the action is the player's
// existing spell1–spell5 action (core/bindings.js, player.js SPELL_ACTIONS), pressed virtually like a key.
const SPELL_UI = [
  { id: 'ward', action: 'spell1', mark: 'W', label: 'WARD' },
  { id: 'grim', action: 'spell2', mark: 'G', label: 'GRIM' },
  { id: 'bolt', action: 'spell3', mark: 'A', label: 'BOLT' },
  { id: 'lumos', action: 'spell4', mark: 'L', label: 'LUMOS' },
  { id: 'broom', action: 'spell5', mark: 'B', label: 'BROOM' },
];
const SPELL_BY_ID = Object.fromEntries(SPELL_UI.map((s) => [s.id, s]));

/** The stroke an ASCII artist draws a circle with at angle a (screen space, y down): its tangent. */
function ringGlyph(a) {
  const t = ((((Math.atan2(Math.cos(a), -Math.sin(a)) * 180) / Math.PI) % 180) + 180) % 180;
  return '-\\|/'[Math.round(t / 45) % 4];
}

function urlTouch() {
  try {
    const s = globalThis.location?.search;
    if (typeof s !== 'string') return null;
    const q = new URLSearchParams(s);
    if (!q.has('touch')) return null;
    const v = (q.get('touch') || '').toLowerCase();
    return !(v === '0' || v === 'false' || v === 'off');
  } catch {
    return null;
  }
}

function media(query) {
  try {
    return !!globalThis.matchMedia?.(query)?.matches;
  } catch {
    return false;
  }
}

const fin = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** A CSS custom property on an element (a plain style object where there is no CSSOM: headless). */
const setVar = (node, name, v) => {
  const s = node?.style;
  if (!s) return;
  if (typeof s.setProperty === 'function') s.setProperty(name, v);
  else s[name] = v;
};

export const PAD_POS = ['low', 'mid', 'high'];
export const PAD_SIZE = ['s', 'm', 'l'];
const PAD_KEY = 'avadra.touchPad';
const GUARD_STEPS = 25; // the BLOCK tile's guard gauge is written in this many steps

export class TouchControls {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.forced = urlTouch(); // true / false from ?touch, null = automatic
    this.phone = false; // active and the short screen side ≤ CONFIG.camera.mobileMaxSide
    this.portrait = false;
    this.autoAim = false; // this frame's aim is on the dragon
    this.ui = null;
    this.buttons = [];
    this.stick = { id: null, ox: 0, oy: 0, mag: 0, sprint: false, lit: -2, on: false };
    this.aim = { x: 0, z: -1, set: false };
    this.pinch = new Map(); // pointerId → { x, y } (bare-screen fingers during play)
    this.pinchD0 = 0;
    this.pinchZ0 = 0;
    this.lookId = null; // single open-canvas finger smoothly pans camera
    this.lookLastX = 0;
    this.lookLastY = 0;
    this.taps = new Map(); // pointerId → virtual code pressed by a bare-screen / prompt tap
    // preferences synced from RecordingPrefs
    this.stickMode = 'floating'; // 'floating' | 'fixed'
    this.haptics = true;
    this.controlOpacity = 1;
    this.ghostPulse = false;
    // mobile spells and broom: the chosen spell, the virtual holds shared by controls, and the UI state
    this.selectedSpell = 'bolt';
    this.holds = new Map(); // virtual code → Set(owner): touch buttons, the stick
    this.spellCells = [];
    this.extraGeo = null; // this layout's spell box and cast / broom / flight button rects (tests, debugging)
    this._castable = null;
    this._flying = null;
    this._castDim = null;
    this._castLabel = null;
    this._broomLabel = null;
    this._shown = null;
    this._w = -1;
    this._h = -1;
    this._qualitySet = false;
    this._v = game.THREE ? new game.THREE.Vector3() : { x: 0, y: 0, z: 0, copy() { return this; }, set() { return this; } };
    this._keys = { charge: -1, flask: -1, lock: null, guard: -1, low: null };
    // the pad: which tile each finger holds, where the cluster is, the player's placement
    this.padHeld = new Map(); // pointerId → button record
    this.padGeo = null; // { k, cx, cy, reach, stick, tiles: { id: [u0, v0, u1, v1] } } (px, client)
    this.padPos = 'mid';
    this.padSize = 'm';
    this._peek = false;
    this._loadPad();
    this._errors = 0;

    const on = (target, name, fn, opts) => target?.addEventListener?.(name, (e) => this._guard(name, fn, e), opts);
    if (typeof addEventListener === 'function') {
      on(globalThis, 'pointerdown', (e) => this._onDown(e));
      on(globalThis, 'pointermove', (e) => this._onMove(e));
      on(globalThis, 'pointerup', (e) => this._onUp(e));
      on(globalThis, 'pointercancel', (e) => this._onUp(e));
      on(globalThis, 'blur', () => this._releaseAll());
      // long-press menus / page pinch-zoom / scroll-bounce while the touch UI is on
      on(globalThis, 'contextmenu', (e) => this.active && e.preventDefault?.(), true);
    }
    on(globalThis.document, 'visibilitychange', () => {
      if (globalThis.document?.hidden) this._releaseAll();
    });
    on(globalThis.document, 'gesturestart', (e) => this.active && e.preventDefault?.());
    on(globalThis.document, 'gesturechange', (e) => this.active && e.preventDefault?.());
    // iOS Safari ignores user-scalable=no: two quick taps (mashing ATTACK, LOCK twice, DODGE twice)
    // zoomed the whole page in about 2x round the tap, and it stayed so (the pinch that would undo it
    // is blocked above). The controls and the canvas are driven by pointer events alone, so their
    // touchend default (the double-tap zoom, the synthetic click) is never needed. Anywhere else (the
    // menus) the second of two quick taps loses its default too, and a button gets its click by hand.
    on(
      globalThis.document,
      'touchend',
      (e) => {
        if (!this.active || e.cancelable === false) return;
        const t = e.target, now = Number(e.timeStamp) || 0, quick = now - this._lastTouchEnd < DOUBLE_TAP_MS;
        this._lastTouchEnd = now;
        if (t === this._canvas() || t?.closest?.('.tc-root')) {
          e.preventDefault?.();
          return;
        }
        if (!quick) return;
        e.preventDefault?.();
        const b = t?.closest?.('button, .ab-btn');
        if (b && typeof b.click === 'function') b.click();
      },
      { passive: false },
    );
    this._lastTouchEnd = -1e9;
    on(globalThis.document, 'dblclick', (e) => this.active && e.preventDefault?.());
    // ... and if the page is zoomed anyway (an older iOS, a gesture that got through), it is put back
    // at once: rewriting the viewport meta makes Safari lay the page out at initial-scale 1 again
    const vv = globalThis.visualViewport;
    if (vv?.addEventListener) on(vv, 'resize', () => this._unzoom());
    // ?camdebug: a one-line readout of the page zoom, the camera distance and the canvas size, for a
    // report from a phone (a screenshot shows which of them changed)
    this.camDebug = /[?&]camdebug\b/.test(String(globalThis.location?.search ?? ''));
    this._dbgEl = null;
    this._dbgT = 0;
    on(
      globalThis.document,
      'touchmove',
      (e) => {
        if (!this.active || e.target?.closest?.('.lab-root, .ab-pause-panel, .ab-news-list')) return; // scrollable panels
        if (e.cancelable !== false) e.preventDefault?.();
      },
      { passive: false },
    );

    if (this.forced ?? media('(pointer: coarse)')) this.setActive(true);
  }

  // ---------------------------------------------------------------- public
  /** Show / hide the touch UI (Lab button, tests, first touch). */
  setActive(on) {
    on = !!on;
    if (on === this.active) return;
    this.active = on;
    if (on) this._build();
    globalThis.document?.documentElement?.classList?.toggle('avadra-touch', on);
    this.game.hud?.root?.classList?.toggle('ab-touch', on);
    if (this.ui) this.ui.root.style.display = on ? '' : 'none';
    const s = this.game.settings;
    if (on && s && !this._qualitySet && s.quality === CONFIG.defaultQuality) {
      // touch devices start on the light preset (unless the player already picked one)
      s.quality = CONFIG.defaultQualityTouch;
      this._qualitySet = true;
      this._try(() => this.game.applyQuality?.(), 'applyQuality');
    } else if (!on && this._qualitySet && s?.quality === CONFIG.defaultQualityTouch) {
      s.quality = CONFIG.defaultQuality;
      this._qualitySet = false;
      this._try(() => this.game.applyQuality?.(), 'applyQuality');
    }
    if (!on) {
      this._releaseAll();
      this.portrait = false;
      this.phone = false;
      this.autoAim = false;
      this.game.cameraRig?.setMobile?.(false);
    }
    this._shown = null;
    this._layout(true);
    this.game.hud?.recording?.apply?.();
  }

  /** Sync visual/behavior preferences from RecordingPrefs (opacity, ghost pulse, stick mode, haptics). */
  applyPrefs(prefs) {
    if (!prefs) return;
    if (prefs.stickMode === 'fixed' || prefs.stickMode === 'floating') this.stickMode = prefs.stickMode;
    if (typeof prefs.haptics === 'boolean') this.haptics = prefs.haptics;
    if (typeof prefs.ghostPulse === 'boolean') this.ghostPulse = prefs.ghostPulse;
    if (typeof prefs.controlOpacity === 'number' && Number.isFinite(prefs.controlOpacity)) {
      this.controlOpacity = Math.max(0, Math.min(1, prefs.controlOpacity));
    }
    const root = this.ui?.root;
    if (root) {
      setVar(root, '--tc-opacity', this.controlOpacity.toFixed(2));
      root.classList.toggle('tc-ghost', this.controlOpacity <= 0.005);
      root.classList.toggle('tc-ghost-pulse', this.controlOpacity <= 0.005 && this.ghostPulse);
      root.classList.toggle('tc-fixed-stick', this.stickMode === 'fixed');
    }
  }

  /** Per frame (main.js, right after the mouse ray and before the Lab / flow / player). */
  update(realDt) {
    if (!this.active) return;
    const g = this.game;
    this._layout(false);
    if (this.camDebug) this._camDebug(realDt);
    const st = g.state;
    const play = PLAY.has(st);
    const live = play && !g.lab?.viewer?.active;
    if (live !== this._shown) {
      this._shown = live;
      this.ui?.root.classList.toggle('off', !live);
      if (!live) this._releaseControls();
    }
    // paused: the controls show through, inert, so PAD POSITION / PAD SIZE are seen as they change
    const peek = st === 'paused';
    if (peek !== this._peek) {
      this._peek = peek;
      this.ui?.root.classList.toggle('peek', peek);
    }
    if (play) this._aimUpdate();
    else this.autoAim = false;
    if (live) this._syncButtons();
  }

  /** The page was zoomed (visualViewport.scale > 1): rewrite the viewport meta, Safari lays it out
   *  at scale 1 again. Counted in `unzooms` (the ?camdebug readout shows it). */
  _unzoom() {
    const vv = globalThis.visualViewport, doc = globalThis.document;
    if (!this.active || !(fin(vv?.scale, 1) > 1.01)) return;
    const m = doc?.querySelector?.('meta[name="viewport"]');
    if (!m) return;
    const base = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no';
    this.unzooms = (this.unzooms ?? 0) + 1;
    m.setAttribute('content', `${base},minimum-scale=1`);
    globalThis.setTimeout?.(() => m.setAttribute('content', base), 60);
  }

  /** ?camdebug: page zoom · camera distance · canvas / window size, a few times a second. */
  _camDebug(dt) {
    this._dbgT -= fin(dt, 0.016);
    if (this._dbgT > 0) return;
    this._dbgT = 0.25;
    const doc = globalThis.document;
    if (!this._dbgEl && doc?.body) {
      this._dbgEl = el('div', 'tc-camdebug', null, doc.body);
      this._dbgEl.style.cssText = 'position:fixed;left:50%;top:2px;transform:translateX(-50%);z-index:99;font:10px monospace;color:#ff8a3d;background:rgba(0,0,0,.6);padding:1px 6px;pointer-events:none;white-space:nowrap';
    }
    if (!this._dbgEl) return;
    const g = this.game, r = g.cameraRig, vv = globalThis.visualViewport, c = this._canvas();
    const D = r && g.camera?.position?.distanceTo ? g.camera.position.distanceTo(r.focus) : NaN;
    this._dbgEl.textContent = `page x${fin(vv?.scale, 1).toFixed(2)} (fixed ${this.unzooms ?? 0}) · cam ${fin(D).toFixed(1)} m (base ${fin(r?.targetDistance).toFixed(0)}) · canvas ${c?.clientWidth}x${c?.clientHeight} / win ${globalThis.innerWidth}x${globalThis.innerHeight}`;
  }

  /** Step the cluster's placement ('pos': low / mid / high) or its size ('size': s / m / l); kept. */
  cyclePad(what) {
    if (what === 'size') this.padSize = PAD_SIZE[(PAD_SIZE.indexOf(this.padSize) + 1) % PAD_SIZE.length];
    else this.padPos = PAD_POS[(PAD_POS.indexOf(this.padPos) + 1) % PAD_POS.length];
    try {
      globalThis.localStorage?.setItem?.(PAD_KEY, JSON.stringify({ pos: this.padPos, size: this.padSize }));
    } catch {
      /* private mode: the choice lasts for this page */
    }
    this._padLayout();
    if (this.stick.id === null) this._restStick();
    this._extraLayout();
    return what === 'size' ? this.padSize : this.padPos;
  }

  /** The screen point (client px) at the middle of a pad tile ('attack' / 'block' / 'dodge'), or null. */
  padPoint(id) {
    const G = this.padGeo, r = G?.tiles?.[id];
    return r ? { x: G.cx - (r[0] + r[2]) / 2, y: G.cy - (r[1] + r[3]) / 2 } : null;
  }

  _loadPad() {
    try {
      const o = JSON.parse(globalThis.localStorage?.getItem?.(PAD_KEY) ?? 'null');
      if (PAD_POS.includes(o?.pos)) this.padPos = o.pos;
      if (PAD_SIZE.includes(o?.size)) this.padSize = o.size;
    } catch {
      /* no storage / a broken entry: the defaults */
    }
  }

  // ---------------------------------------------------------------- aim
  _aimUpdate() {
    const T = CONFIG.touch;
    this.autoAim = aimWithoutCursor(this.game, this.aim, T.autoAimRange, T.aimDistance, this._v);
  }

  // ---------------------------------------------------------------- layout / visibility
  _layout(force) {
    const w = fin(globalThis.innerWidth, 1), h = fin(globalThis.innerHeight, 1);
    if (!force && w === this._w && h === this._h) return;
    this._w = w;
    this._h = h;
    if (!this.active) return;
    this.phone = Math.min(w, h) <= CONFIG.camera.mobileMaxSide;
    const portrait = h > w;
    this.game.cameraRig?.setMobile?.(this.phone, portrait);
    if (portrait !== this.portrait) {
      // the phone was turned: every control is somewhere else now, so nothing stays held
      this.portrait = portrait;
      this._releaseAll();
    }
    this._padLayout();
    if (this.stick.id === null) this._restStick();
    this._extraLayout();
  }

  /**
   * Place the cluster (CONFIG.touch.pad, the player's position and size) and keep its geometry for
   * the hit test: tiles as [u0, v0, u1, v1], u = px left of the cluster's right edge, v = px above
   * its bottom edge; (cx, cy) = that corner on screen.
   */
  _padLayout() {
    const P = CONFIG.touch.pad, u = this.ui;
    const w = fin(globalThis.innerWidth, 1), h = fin(globalThis.innerHeight, 1);
    const tall = h > 560 ? fin(P.tall, 1) : 1;
    const k = fin(P.size[this.padSize], 1) * tall;
    const places = (h > w && P.posPortrait) || P.pos;
    const pos = places[this.padPos] ?? places.mid;
    const px = pos[0] * tall, py = pos[1] * tall, reach = P.reach * k;
    const tiles = {};
    let W = 0, H = 0;
    for (const id in P.tiles) {
      const t = P.tiles[id];
      tiles[id] = [t.x * k, t.y * k, (t.x + t.w) * k, (t.y + t.h) * k];
      W = Math.max(W, tiles[id][2]);
      H = Math.max(H, tiles[id][3]);
    }
    this.padGeo = { k, cx: w - px, cy: h - py, reach, stick: P.stick * k, tiles, box: { px, py, w: W, h: H } };
    if (!u?.pad) return;
    const px2 = (v) => `${v.toFixed(1)}px`;
    const S = u.pad.style;
    S.right = px2(px - reach);
    S.bottom = px2(py - reach);
    S.width = px2(W + reach * 2);
    S.height = px2(H + reach * 2);
    setVar(u.root, '--tc-k', k.toFixed(3));
    for (const id in tiles) {
      const r = tiles[id], s = this.btn?.[id]?.el.style;
      if (!s) continue;
      s.right = px2(reach + r[0]);
      s.bottom = px2(reach + r[1]);
      s.width = px2(r[2] - r[0]);
      s.height = px2(r[3] - r[1]);
    }
    const f = P.flask, fs = this.btn?.flask?.el.style;
    if (f && fs) {
      fs.right = px2(px + f.x * k);
      fs.bottom = px2(py + f.y * k);
      fs.width = px2(f.w * k);
      fs.height = px2(f.h * k);
    }
  }

  /** The cluster's corner on screen from the laid-out element (safe areas, a host that is not the
   *  whole window); the computed one stands where there is no layout to ask (headless). */
  _padOrigin() {
    const G = this.padGeo, r = this._try(() => this.ui?.pad?.getBoundingClientRect?.(), 'padRect');
    if (!G || !r || !(r.width > 0) || !Number.isFinite(r.right) || !Number.isFinite(r.bottom)) return;
    G.cx = r.right - G.reach;
    G.cy = r.bottom - G.reach;
  }

  /**
   * The tile a finger at screen (x, y) is on. A finger that already holds `cur` keeps it until it
   * has left that tile by `stick` px; then, and for a new touch, the nearest tile takes it (a slide
   * that wanders further than `reach` from every tile keeps the one it holds).
   */
  _padPick(x, y, cur) {
    const G = this.padGeo;
    if (!G || !Number.isFinite(x) || !Number.isFinite(y)) return cur;
    const u = G.cx - x, v = G.cy - y;
    let best = null, bd = Infinity;
    for (const id in G.tiles) {
      const r = G.tiles[id], rec = this.btn?.[id];
      if (!rec) continue;
      const d = Math.hypot(Math.max(r[0] - u, 0, u - r[2]), Math.max(r[1] - v, 0, v - r[3]));
      if (rec === cur && d <= G.stick) return cur;
      if (d < bd) {
        bd = d;
        best = rec;
      }
    }
    return cur && bd > G.reach ? cur : best;
  }

  // ---------------------------------------------------------------- DOM
  _build() {
    if (this.ui || typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    try {
      injectTouchStyle();
      const host = document.getElementById?.('ui') ?? document.body;
      if (!host) return;
      const root = el('div', 'tc-root off', null, host);
      root.addEventListener('contextmenu', (e) => e.preventDefault?.());

      // left thumb: capture zone + the floating ASCII stick
      const zone = el('div', 'tc-zone', null, root);
      const stick = el('div', 'tc-stick', null, root);
      el('div', 'tc-disc', null, stick);
      const ring = el('div', 'tc-ring', null, stick);
      const dots = [];
      for (let i = 0; i < RING; i++) {
        const a = (i / RING) * TAU;
        const card = (i * 4) % RING === 0 ? '>v<^'[(i * 4) / RING] : null;
        const d = el('span', card ? 'c' : '', card ?? ringGlyph(a), ring);
        d.style.left = `${(Math.cos(a) * RING_R).toFixed(1)}px`;
        d.style.top = `${(Math.sin(a) * RING_R).toFixed(1)}px`;
        dots.push(d);
      }
      el('div', 'tc-centre', '+', stick);
      const knob = el('div', 'tc-knob', '@', stick);
      const tag = el('div', 'tc-tag', 'MOVE', stick);

      // right thumb: the pad (one pointer surface under the three tiles) and the small buttons
      const pad = el('div', 'tc-pad', null, root);
      this.ui = { root, zone, stick, knob, tag, dots, pad };
      this._bindStick(zone);
      this.buttons = BUTTONS.map((def) => this._button(def.tile ? pad : root, def));
      this.btn = Object.fromEntries(this.buttons.map((b) => [b.def.id, b]));
      this._bindPad(pad);

      // safe-area probe + the spell selector box (bottom of the screen)
      this.ui.safe = el('div', 'tc-safe', null, root);
      const spellBox = el('div', 'tc-spells hidden', null, root);
      this.ui.spellBox = spellBox;
      this.spellCells = SPELL_UI.map((def) => this._spellButton(spellBox, def));
      for (const n of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
        spellBox.addEventListener(
          n,
          (e) => this._guard('spellBox', () => { e.preventDefault?.(); e.stopPropagation?.(); }, e),
          { passive: false },
        );
      }

      // the HUD prompt ("[@interact] Rest at bonfire") is a tap target on touch
      const prompt = this.game.hud?.promptEl;
      if (prompt?.addEventListener) {
        prompt.addEventListener('pointerdown', (e) => this._guard('prompt', () => this._promptDown(e), e));
        prompt.addEventListener('pointerup', (e) => this._guard('prompt', () => this._tapUp(e), e));
        prompt.addEventListener('pointercancel', (e) => this._guard('prompt', () => this._tapUp(e), e));
      }

      this._restStick();
    } catch (err) {
      this._report('build', err);
      this.ui?.root?.remove?.();
      this.ui = null;
    }
  }

  _button(root, def) {
    const cs = `tc-btn tc-${def.id}${def.tile ? ' tc-tile' : ''}${def.flight ? ' tc-flight' : ''}${def.dragon ? ' tc-dragon-btn' : ''}${def.extra ? ' tc-extra' : ''}`;
    const b = el(def.tile ? 'div' : 'button', cs, null, root);
    if (!def.tile) {
      b.type = 'button';
      b.tabIndex = -1;
    }
    const g = el('span', 'g', '', b);
    const svg = makeTouchIcon(def.id, 'tc-svg');
    if (svg) g.appendChild(svg);
    else g.textContent = def.glyph;
    el('span', 'tc-ripple', '', b);
    const t = def.label ? el('span', 't', def.label, b) : null;
    if (def.sub) el('span', 's', def.sub, b);
    const rec = { def, el: b, g, t, ids: new Set(), hold: null };
    if (def.tile) return rec; // the pad owns its tiles' pointers (_bindPad)
    const down = (e) => {
      e.preventDefault?.(); // no compatibility mouse events, no focus, no text selection
      e.stopPropagation?.(); // never reaches the canvas / camera / screen pinch
      if (!this._live() || rec.ids.has(e.pointerId)) return;
      if (def.id === 'cast' && this._castBlocked()) return; // in flight: spells are off, as on PC
      if (def.id === 'stance') {
        if (!isDevFeatureOn('enableBreathingStyles')) return;
        this.game.player?.cycleStance?.(1);
        b.classList.add('on');
        setTimeout(() => b.classList.remove('on'), 140);
        this._hapticPulse(12);
        return;
      }
      if (def.id === 'dragon') {
        if (!isDragonMountOn()) return;
        this.game.player?.dragonMount?.toggleMount?.();
        b.classList.add('on');
        setTimeout(() => b.classList.remove('on'), 140);
        this._hapticPulse(12);
        return;
      }
      if (def.id === 'dLand') {
        this.game.player?.dragonMount?.requestDismount?.();
        this._hapticPulse(10);
        return;
      }
      try {
        b.setPointerCapture?.(e.pointerId);
      } catch {
        /* synthetic pointer: capture is a nicety */
      }
      this._press(rec, e.pointerId, this._codeFor(rec));
    };
    const up = (e) => {
      e.stopPropagation?.();
      this._release(rec, e.pointerId);
    };
    b.addEventListener('pointerdown', (e) => this._guard(def.id, down, e));
    b.addEventListener('pointermove', (e) => this._guard(def.id, (ev) => ev.stopPropagation?.(), e));
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, (e) => this._guard(def.id, up, e));
    b.addEventListener('contextmenu', (e) => e.preventDefault?.());
    b.addEventListener('click', (e) => {
      e.preventDefault?.();
      e.stopPropagation?.();
    });
    return rec;
  }

  /** A spell button in the bottom selector box: tap selects it; it never feeds the stick or the canvas. */
  _spellButton(parent, def) {
    const b = el('button', 'tc-spell', null, parent);
    b.type = 'button';
    b.tabIndex = -1;
    const mark = el('span', 'm', def.mark, b);
    const name = el('span', 'n', def.label, b);
    const cdbar = el('span', 'cdbar', '', b);
    const rec = { def, el: b, mark, name, cdbar, txt: null, sel: false, cd: null, active: null, casting: null, cdv: null };
    const stop = (e) => {
      e.preventDefault?.();
      e.stopPropagation?.();
    };
    b.addEventListener('pointerdown', (e) => this._guard('spell', () => {
      stop(e);
      if (!this._live()) return;
      this.selectSpell(def.id);
    }, e));
    for (const n of ['pointermove', 'pointerup', 'pointercancel', 'click', 'contextmenu']) {
      b.addEventListener(n, (e) => this._guard('spell', () => stop(e), e));
    }
    return rec;
  }

  /** Choose the spell the CAST button will cast (also the highlighted cell in the spell box). */
  selectSpell(id) {
    if (!SPELL_BY_ID[id]) return false;
    if (this.selectedSpell === id) return true;
    this.selectedSpell = id;
    for (const c of this.spellCells) {
      const on = c.def.id === id;
      c.sel = on;
      c.el.classList.toggle('sel', on);
    }
    this._syncButtons();
    return true;
  }

  /** The virtual code a button presses: CAST reads the chosen spell's existing spell1–spell5 action. */
  _codeFor(rec) {
    if (rec.def.id === 'cast') {
      const s = SPELL_BY_ID[this.selectedSpell] ?? SPELL_BY_ID.bolt;
      return `@${s.action}`;
    }
    return rec.def.code;
  }

  /** CAST is inert in flight, as on PC (unless the Lab's castWhileFlying cheat is on). */
  _castBlocked() {
    const p = this.game.player;
    return p?.state === 'fly' && !p?.debug?.castWhileFlying;
  }

  /** Hold a virtual code for an owner (a touch button / the stick); the first owner presses it. */
  _holdCode(code, owner) {
    let s = this.holds.get(code);
    if (!s) this.holds.set(code, (s = new Set()));
    if (s.has(owner)) return;
    s.add(owner);
    if (s.size === 1) this.game.input?.setVirtual?.(code, true);
  }

  /** Release one owner's hold; the last owner up releases the virtual code (real release edge). */
  _unholdCode(code, owner) {
    const s = this.holds.get(code);
    if (!s?.delete(owner)) return;
    if (s.size) return;
    this.holds.delete(code);
    this.game.input?.setVirtual?.(code, false);
  }

  /** A finger takes a button: lit, and its action goes down with the first finger on it. */
  _press(rec, id, code = rec.def.code) {
    if (rec.ids.has(id)) return;
    rec.ids.add(id);
    if (rec.ids.size !== 1) return;
    rec.hold = code;
    rec.el.classList.add('on');
    this._triggerRipple(rec.el);
    this._hapticPulse();
    this._holdCode(code, rec);
  }

  _triggerRipple(node) {
    if (!node?.classList) return;
    node.classList.remove('rip');
    void node.offsetWidth;
    node.classList.add('rip');
  }

  _hapticPulse(ms = 10) {
    if (!this.haptics) return;
    try {
      globalThis.navigator?.vibrate?.(ms);
    } catch {
      /* unsupported */
    }
  }

  /** A finger leaves a button: its action goes up with the last finger off it. */
  _release(rec, id) {
    if (!rec.ids.delete(id) || rec.ids.size) return;
    rec.el.classList.remove('on');
    this._unholdCode(rec.hold, rec);
    rec.hold = null;
  }

  /** Force a button up (a state change hides it, pause, blur): no finger release needed. */
  _releaseButton(rec) {
    if (!rec) return;
    if (rec.ids) rec.ids.clear();
    rec.el?.classList?.remove('on');
    if (rec.hold) {
      const code = rec.hold;
      rec.hold = null;
      this._unholdCode(code, rec);
    }
    if (this.padHeld?.size) for (const [pid, r] of this.padHeld) if (r === rec) this.padHeld.delete(pid);
  }

  /** The pad: every touch on it holds the nearest tile, and follows the thumb from tile to tile. */
  _bindPad(pad) {
    const held = this.padHeld;
    pad.addEventListener('pointerdown', (e) =>
      this._guard('pad', () => {
        e.preventDefault?.();
        e.stopPropagation?.();
        if (!this._live() || held.has(e.pointerId)) return;
        try {
          pad.setPointerCapture?.(e.pointerId);
        } catch {
          /* synthetic pointer */
        }
        this._padOrigin();
        const rec = this._padPick(fin(e.clientX, NaN), fin(e.clientY, NaN), null);
        if (!rec) return;
        held.set(e.pointerId, rec);
        this._press(rec, e.pointerId);
      }, e),
    );
    pad.addEventListener('pointermove', (e) =>
      this._guard('pad', () => {
        e.stopPropagation?.();
        const cur = held.get(e.pointerId);
        if (!cur || !CONFIG.touch.pad.slide) return;
        const next = this._padPick(fin(e.clientX, NaN), fin(e.clientY, NaN), cur);
        if (!next || next === cur) return;
        this._release(cur, e.pointerId); // the old tile's release edge first, then the new one's press
        held.set(e.pointerId, next);
        this._press(next, e.pointerId);
      }, e),
    );
    const end = (e) => {
      e.stopPropagation?.();
      const cur = held.get(e.pointerId);
      if (!cur) return;
      held.delete(e.pointerId);
      this._release(cur, e.pointerId);
    };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(n, (e) => this._guard('pad', end, e));
    pad.addEventListener('contextmenu', (e) => e.preventDefault?.());
  }

  _bindStick(zone) {
    const S = this.stick;
    zone.addEventListener('pointerdown', (e) =>
      this._guard('stick', () => {
        e.preventDefault?.();
        if (!this._live() || S.id !== null) return;
        try {
          zone.setPointerCapture?.(e.pointerId);
        } catch {
          /* synthetic pointer */
        }
        S.id = e.pointerId;
        if (this.stickMode === 'floating') {
          // floating stick: centres under the thumb (kept fully on screen)
          const m = RING_R + 14;
          S.ox = Math.min(Math.max(fin(e.clientX), m), Math.max(m, fin(globalThis.innerWidth, 800) * 0.5));
          S.oy = Math.min(Math.max(fin(e.clientY), m), Math.max(m, fin(globalThis.innerHeight, 400) - m));
        } else {
          this._restStick();
        }
        this._hapticPulse(6);
        this._stickTo(fin(e.clientX, S.ox), fin(e.clientY, S.oy));
      }, e),
    );
    zone.addEventListener('pointermove', (e) =>
      this._guard('stick', () => {
        if (e.pointerId !== S.id) return;
        this._stickTo(fin(e.clientX, S.ox), fin(e.clientY, S.oy));
      }, e),
    );
    const end = (e) => {
      if (e.pointerId !== S.id) return;
      this._stickRelease();
    };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(n, (e) => this._guard('stick', end, e));
  }

  /** Stick at screen point (x, y): virtual axis, sprint, aim direction, knob + ring. */
  _stickTo(x, y) {
    const S = this.stick, T = CONFIG.touch, R = T.stickRadius;
    const dx = x - S.ox, dy = y - S.oy;
    const len = Math.hypot(dx, dy);
    const m = Math.min(1, len / R);
    S.mag = m;
    let ax = 0, ay = 0;
    if (m > T.deadZone && len > 0) {
      const k = Math.min(1, (m - T.deadZone) / Math.max(0.01, T.runAt - T.deadZone));
      ax = (dx / len) * k;
      ay = (-dy / len) * k; // screen down = south
      this.aim.x = dx / len; // world +X = screen right, world +Z = screen down
      this.aim.z = dy / len;
      this.aim.set = true;
    }
    const input = this.game.input;
    input?.setVirtualAxis?.(ax, ay);
    // while flying (broom or dragon), @sprint is DESCEND/BOOST explicitly: the stick's rim must not press it
    const flying = this.game.player?.state === 'fly' || this.game.player?.state === 'dragonRide';
    const sprint = !flying && (m >= T.sprintAt || (S.sprint && m >= T.sprintAt - SPRINT_OFF));
    if (sprint !== S.sprint) {
      S.sprint = sprint;
      if (sprint) this._holdCode('@sprint', 'stick');
      else this._unholdCode('@sprint', 'stick');
    }
    // visuals
    const u = this.ui;
    if (!u) return;
    const kl = Math.min(len, R), kx = len > 0 ? (dx / len) * kl : 0, ky = len > 0 ? (dy / len) * kl : 0;
    u.stick.style.transform = `translate3d(${S.ox.toFixed(1)}px, ${S.oy.toFixed(1)}px, 0)`;
    u.knob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
    this._stickClass(true, sprint);
    const lit = m > T.deadZone ? ((Math.round((Math.atan2(dy, dx) / TAU) * RING) % RING) + RING) % RING : -1;
    this._ring(lit);
  }

  _stickRelease() {
    const S = this.stick;
    S.id = null;
    S.mag = 0;
    const input = this.game.input;
    input?.setVirtualAxis?.(0, 0);
    if (S.sprint) {
      S.sprint = false;
      this._unholdCode('@sprint', 'stick');
    }
    this._restStick();
  }

  _restStick() {
    const u = this.ui, S = this.stick;
    if (!u) return;
    // at rest: the bottom left corner; held upright, level with the pad (the thumbs come up from below)
    const R = RING_R + 22, G = this.padGeo;
    const lift = this.portrait && G ? fin(globalThis.innerHeight, 400) - G.cy + 24 * G.k : 14;
    S.ox = R + (this.portrait ? 8 : 18);
    S.oy = Math.max(R, fin(globalThis.innerHeight, 400) - R - lift);
    u.stick.style.transform = `translate3d(${S.ox}px, ${S.oy}px, 0)`;
    u.knob.style.transform = 'translate3d(0px, 0px, 0)';
    this._stickClass(false, false);
    this._ring(-1);
  }

  _stickClass(on, sprint) {
    const S = this.stick, u = this.ui;
    if (!u || (S.on === on && S._sp === sprint)) return;
    S.on = on;
    S._sp = sprint;
    u.stick.classList.toggle('on', on);
    u.stick.classList.toggle('sprint', sprint);
    u.tag.textContent = sprint ? 'SPRINT' : 'MOVE';
  }

  _ring(lit) {
    const S = this.stick, u = this.ui;
    if (!u || S.lit === lit) return;
    S.lit = lit;
    for (let i = 0; i < RING; i++) {
      const d = lit < 0 ? RING : Math.min((i - lit + RING) % RING, (lit - i + RING) % RING);
      const c = u.dots[i];
      c.classList.toggle('l2', d === 0);
      c.classList.toggle('l1', d === 1);
    }
  }

  _syncButtons() {
    const p = this.game.player, B = this.btn, K = this._keys;
    if (!p || !B) return;
    // flight (broom or dragon): the rim is not sprint; dismounting with the stick still at the rim resumes sprint
    const flying = p.state === 'fly' || p.state === 'dragonRide';
    const S = this.stick, T = CONFIG.touch;
    if (flying) {
      if (S.sprint) {
        S.sprint = false;
        this._unholdCode('@sprint', 'stick');
        this._stickClass(S.id !== null, false);
      }
    } else if (S.id !== null) {
      const want = S.mag >= T.sprintAt || (S.sprint && S.mag >= T.sprintAt - SPRINT_OFF);
      if (want !== S.sprint) {
        S.sprint = want;
        if (want) this._holdCode('@sprint', 'stick');
        else this._unholdCode('@sprint', 'stick');
        this._stickClass(true, want);
      }
    }
    this._syncSpells(p);
    // HEAVY: ASCII charge meter while the cleave charges (the heavy button holds the charge, ADR-115)
    const charging = p.state === 'charge';
    const cells = charging ? Math.max(0, Math.min(CHARGE_CELLS, Math.round(fin(p.chargeK) * CHARGE_CELLS))) : -1;
    if (cells !== K.charge && B.heavy) {
      K.charge = cells;
      const a = B.heavy;
      a.el.classList.toggle('charge', charging);
      a.el.classList.toggle('full', cells === CHARGE_CELLS);
      if (a.t) a.t.textContent = charging ? `[${'#'.repeat(cells)}${'.'.repeat(CHARGE_CELLS - cells)}]` : 'HEAVY';
    }
    // FLASK: count, dim when empty
    const inf = !!p.debug?.infiniteFlasks;
    const n = inf ? 99 : Math.max(0, Math.round(fin(p.flasks)));
    if (n !== K.flask) {
      K.flask = n;
      const f = B.flask;
      if (f.t) f.t.textContent = inf ? 'FLASK ∞' : `FLASK ${n}`;
      f.el.classList.toggle('dim', n <= 0);
    }
    // BLOCK: the guard meter as a gauge along the tile's foot, warm when it runs low
    const gMax = Math.max(1, fin(p.maxGuard, 100));
    const gd = Math.max(0, Math.min(GUARD_STEPS, Math.round((fin(p.guard, gMax) / gMax) * GUARD_STEPS)));
    if (gd !== K.guard) {
      K.guard = gd;
      setVar(B.block.el, '--tc-gd', (gd / GUARD_STEPS).toFixed(2));
      const low = gd / GUARD_STEPS < 0.3;
      if (low !== K.low) {
        K.low = low;
        B.block.el.classList.toggle('low', low);
      }
    }
    // LAB launcher: re-fit the extra controls when the floating badge appears or moves
    const badge = this._labBadgeRect();
    const badgeKey = badge ? badge.map((v) => Math.round(v)).join(',') : '';
    if (badgeKey !== this._badgeKey) {
      this._badgeKey = badgeKey;
      if (this._w > 0) this._extraLayout();
    }
    // LOCK: lit while locked on
    const lock = !!p.lockOn;
    if (lock !== K.lock) {
      K.lock = lock;
      B.lock.el.classList.toggle('lit', lock);
    }
    // STANCE: hidden in Normal Mode (locked), synced to active Breathing Style when unlocked in Dev Vault
    if (B.stance) {
      const stanceOn = isDevFeatureOn('enableBreathingStyles');
      if (stanceOn !== this._stanceOn) {
        this._stanceOn = stanceOn;
        B.stance.el.style.display = stanceOn ? '' : 'none';
      }
      if (stanceOn) {
        const stInfo = getBreathingStyle(p.stanceId);
        if (stInfo.id !== K.stance) {
          K.stance = stInfo.id;
          setVar(B.stance.el, '--tc-stance', stInfo.hex);
          B.stance.g.textContent = '';
          const svg = makeTouchIcon(stInfo.icon, 'tc-svg');
          if (svg) B.stance.g.appendChild(svg);
          else B.stance.g.textContent = '◈';
          if (B.stance.t) B.stance.t.textContent = stInfo.id === 'flame' ? 'FLAME' : stInfo.short;
        }
      }
    }
    // DRGN on-foot summon/mount button (shown whenever dragon mount is enabled and not yet mounted)
    if (B.dragon) {
      const drgOn = isDragonMountOn();
      if (drgOn !== this._drgBtnOn) {
        this._drgBtnOn = drgOn;
        B.dragon.el.style.display = drgOn ? '' : 'none';
      }
    }
  }

  /** The spell box, CAST / BROOM / UP / DOWN labels and states, read from the same spell data the
   *  HUD uses (spells.js cd, ward.t, lumos.on, player.state / castId). */
  _syncSpells(p) {
    const sp = this.game.spells, u = this.ui, B = this.btn;
    if (!sp || !u) return;
    const w = p?.rig?.loadout?.weapon;
    const castable = !!sp.order && (w === 'wizard.wand' || w === 'wizard.staff');
    if (castable !== this._castable) {
      this._castable = castable;
      u.spellBox.classList.toggle('hidden', !castable);
      B.cast?.el.classList.toggle('hidden', !castable);
    }
    const flying = p?.state === 'fly';
    if (flying !== this._flying) {
      this._flying = flying;
      u.root.classList.toggle('fly', flying);
      // a hidden button must not keep its touch down: release CAST entering flight, UP / DOWN leaving it
      if (flying) {
        if (B.cast?.hold) this._releaseButton(B.cast);
      } else {
        for (const id of ['ascend', 'descend']) if (B[id]?.hold) this._releaseButton(B[id]);
      }
    }
    const dragonRide = p?.state === 'dragonRide';
    if (dragonRide !== this._dragonRide) {
      this._dragonRide = dragonRide;
      u.root.classList.toggle('dragon', dragonRide);
      // Safely release held buttons when swapping between ground pad and dragon flight arc
      if (dragonRide) {
        for (const id of ['attack', 'heavy', 'block', 'dodge', 'cast', 'broom', 'dragon', 'ascend', 'descend']) {
          if (B[id]?.hold) this._releaseButton(B[id]);
        }
        this.padHeld.clear();
      } else {
        for (const id of ['dAscend', 'dDescend', 'dBreath', 'dBoost', 'dLand']) {
          if (B[id]?.hold) this._releaseButton(B[id]);
        }
      }
    }
    const dim = flying && !p?.debug?.castWhileFlying;
    if (dim !== this._castDim) {
      this._castDim = dim;
      B.cast?.el.classList.toggle('dim', dim);
      u.spellBox.classList.toggle('dim', dim);
    }
    const sel = SPELL_BY_ID[this.selectedSpell] ?? SPELL_BY_ID.bolt;
    const castLabel = `CAST ${sel.mark}`;
    if (castLabel !== this._castLabel && B.cast?.t) {
      this._castLabel = castLabel;
      B.cast.t.textContent = castLabel;
    }
    const broomLabel = flying ? 'LAND' : 'BROOM';
    if (broomLabel !== this._broomLabel && B.broom?.t) {
      this._broomLabel = broomLabel;
      B.broom.t.textContent = broomLabel;
    }
    if (!castable) return;
    const cast = p.state === 'cast' ? p.castId : null;
    for (const c of this.spellCells) {
      const id = c.def.id;
      const def = sp.def?.(id);
      const raw = sp.cd?.[id];
      const cd = Math.max(0, Number.isFinite(raw) ? raw : 0);
      const maxCd = Math.max(0.001, Number.isFinite(def?.cooldown) ? def.cooldown : 1);
      const active = (id === 'ward' && sp.ward?.t > 0) || (id === 'lumos' && sp.lumos?.on);
      const isCast = cast === id;
      const txt = cd > 0 ? String(Math.ceil(cd)) : c.def.mark;
      if (txt !== c.txt) {
        c.txt = txt;
        c.mark.textContent = txt;
      }
      const cdOn = cd > 0, selOn = id === this.selectedSpell;
      if (cdOn !== c.cd) {
        c.cd = cdOn;
        c.el.classList.toggle('cd', cdOn);
      }
      if (active !== c.active) {
        c.active = active;
        c.el.classList.toggle('active', active);
      }
      if (isCast !== c.casting) {
        c.casting = isCast;
        c.el.classList.toggle('casting', isCast);
      }
      if (selOn !== c.sel) {
        c.sel = selOn;
        c.el.classList.toggle('sel', selOn);
      }
      const fr = cdOn ? Math.round(Math.max(0, Math.min(1, cd / maxCd)) * 20) / 20 : 0;
      if (fr !== c.cdv) {
        c.cdv = fr;
        setVar(c.el, '--tc-cd', fr.toFixed(2));
      }
      if (id === this.selectedSpell && this.btn?.cast?.el) {
        setVar(this.btn.cast.el, '--tc-cast-cd', fr.toFixed(2));
      }
    }
  }

  // ---------------------------------------------------------------- layout: spells + broom buttons
  /** Safe-area insets (px) from the .tc-safe probe; 0 where the host has no CSS env (headless). */
  _safeInsets() {
    const z = { t: 0, r: 0, b: 0, l: 0 };
    try {
      const gcs = globalThis.getComputedStyle, node = this.ui?.safe;
      if (typeof gcs !== 'function' || !node) return z;
      const cs = gcs(node);
      const n = (v) => {
        const x = parseFloat(v);
        return Number.isFinite(x) && x > 0 ? x : 0;
      };
      return { t: n(cs.paddingTop), r: n(cs.paddingRight), b: n(cs.paddingBottom), l: n(cs.paddingLeft) };
    } catch {
      return z;
    }
  }

  /**
   * Place the new mobile controls around the existing pad (the player can move / resize it):
   *   - the spell selector box: a horizontal strip at the bottom, between the stick rest and the pad,
   *     or centred at the very bottom when that space is small (portrait);
   *   - CAST, BROOM, UP and DOWN: free spots in the right thumb zone that touch none of the pad
   *     tiles, FLASK, the stick rest ring, the spell box, the top HUD / LOCK / pause row or the
   *     on-screen prompt strip. UP / DOWN keep their reserved spots while hidden, so flight does not
   *     move CAST or BROOM under the thumb. All positions sit inside the safe area.
   */
  /** The floating LAB launcher (?lab) at the bottom centre, if it is on screen: the new controls
   *  must not sit under it. */
  _labBadgeRect() {
    try {
      const d = globalThis.document;
      if (typeof d?.querySelector !== 'function') return null;
      const n = d.querySelector('.lab-badge:not(.lab-hidden)');
      if (!n || n.classList?.contains('lab-hidden')) return null;
      const r = n.getBoundingClientRect?.();
      if (!r || !(r.width > 0 && r.height > 0)) return null;
      if (![r.left, r.top, r.right, r.bottom].every(Number.isFinite)) return null;
      return [r.left, r.top, r.right, r.bottom];
    } catch {
      return null;
    }
  }

  _extraLayout() {
    const u = this.ui, G = this.padGeo;
    if (!u?.spellBox || !G?.box) return;
    const w = fin(globalThis.innerWidth, 1), h = fin(globalThis.innerHeight, 1);
    const safe = this._safeInsets();
    const minX = safe.l + 4, maxX = w - safe.r - 4, minY = safe.t + 4, maxY = h - safe.b - 4;
    const topHud = safe.t + 60; // the HUD's top row + LOCK / pause / minimap
    const k = fin(G.k, 1);
    // smaller screens shrink the new controls a little so all of them still fit (480 x 270: 0.69)
    const fit = w > h ? Math.min(1, w / 568, h / 390) : Math.min(1, w / 360);
    const bs = Math.max(0.68, Math.min(1.15, k * fit));
    const gap = 4;
    const { px, py, w: pw, h: ph } = G.box;
    const padL = w - px - pw, padR = w - px, padT = h - py - ph, padB = h - py;
    const S = this.stick, stickR = S.ox + RING_R + 10;
    const stickC = { x: S.ox, y: S.oy, r: RING_R + 6 }; // the floating stick ring at rest
    const obst = [];
    const add = (l, t, r, b) => {
      if ([l, t, r, b].every(Number.isFinite) && r > l && b > t) obst.push([l, t, r, b]);
    };
    const hits = (x, y, ww, hh, m = 4) => {
      const l = x - m, t = y - m, r = x + ww + m, b = y + hh + m;
      if (obst.some((o) => r > o[0] && l < o[2] && b > o[1] && t < o[3])) return true;
      const nx = Math.max(x, Math.min(stickC.x, x + ww));
      const ny = Math.max(y, Math.min(stickC.y, y + hh));
      return Math.hypot(nx - stickC.x, ny - stickC.y) < stickC.r + m;
    };
    add(padL, padT, padR, padB);
    const f = CONFIG.touch.pad.flask;
    if (f) {
      const fr = w - (px + f.x * k), fb = h - (py + f.y * k);
      add(fr - f.w * k, fb - f.h * k, fr, fb);
    }
    add(0, 0, w, topHud); // the top HUD row (lock, pause, minimap, player rows)
    const badge = this._labBadgeRect();
    if (badge) add(badge[0], badge[1], badge[2], badge[3]);

    // ---- spell selector box: bottom edge (2 px up + safe area); prefer between the stick and pad
    const n = SPELL_UI.length;
    const wantCell = Math.round(46 * bs), cellH = Math.round(40 * bs), minCell = 24;
    const minW = minCell * n + gap * (n - 1);
    const boxW = (cw) => cw * n + gap * (n - 1);
    const bottomY = Math.max(minY, h - safe.b - 2 - cellH);
    let cellW = wantCell, bw = boxW(cellW), bx = minX, by = bottomY;
    const availA = padL - 8 - stickR;
    if (availA >= minW) {
      // between the stick rest and the pad, along the bottom: clear of the pad's vertical band
      cellW = Math.min(wantCell, Math.floor((availA - gap * (n - 1)) / n));
      bw = boxW(cellW);
      bx = stickR + (availA - bw) / 2;
      by = bottomY;
      bx = Math.max(minX, Math.min(maxX - bw, bx));
    } else {
      // centred at the very bottom (portrait); if blocked, sit just left of the pad, then scan the row
      const room = Math.max(0, maxX - minX);
      cellW = Math.min(wantCell, Math.max(minCell, Math.floor((room - gap * (n - 1)) / n)));
      bw = boxW(cellW);
      bx = Math.max(minX, minX + (room - bw) / 2);
      by = bottomY;
      if (hits(bx, by, bw, cellH, 1)) {
        const availC = padL - 8 - minX;
        if (availC >= minW) {
          cellW = Math.min(wantCell, Math.floor((availC - gap * (n - 1)) / n));
          bw = boxW(cellW);
          bx = Math.max(minX, padL - 8 - bw);
        }
        if (hits(bx, by, bw, cellH, 1)) {
          let best = null, bd = Infinity;
          const cx = (minX + maxX) / 2, cy = by + cellH / 2;
          for (const cw of [cellW, ...Array.from({ length: Math.max(0, cellW - minCell) }, (_, i) => cellW - 1 - i)]) {
            const ww = boxW(cw);
            for (let x = minX; x + ww <= maxX; x += 4) {
              if (hits(x, by, ww, cellH, 1)) continue;
              const d = Math.hypot(x + ww / 2 - cx, cy - (by + cellH / 2));
              if (d < bd) {
                bd = d;
                best = [cw, x, by];
              }
            }
            if (best) break;
          }
          if (best) {
            cellW = best[0];
            bw = boxW(cellW);
            bx = best[1];
            by = best[2];
          }
        }
      }
    }
    if (hits(bx, by, bw, cellH, 1)) {
      // the bottom row is blocked (e.g. the floating LAB badge at ?lab): try rows above it, then
      // a row scan shrinking the cells down to minCell so the strip stays on screen
      const rows = [];
      if (badge) rows.push(Math.max(minY, badge[1] - 6 - cellH));
      for (let y = bottomY - cellH - 8; y >= Math.max(minY, topHud); y -= cellH + 8) rows.push(y);
      const availC = padL - 8 - minX;
      let found = false;
      for (const y of rows) {
        if (y + cellH > maxY + 0.01) continue;
        const cands = [];
        if (availA >= minW) {
          const c = Math.min(wantCell, Math.floor((availA - gap * (n - 1)) / n));
          const ww = boxW(c);
          cands.push([c, Math.max(minX, Math.min(maxX - ww, stickR + (availA - ww) / 2))]);
        }
        const room = Math.max(0, maxX - minX);
        const cc = Math.min(wantCell, Math.max(minCell, Math.floor((room - gap * (n - 1)) / n)));
        const wwc = boxW(cc);
        cands.push([cc, Math.max(minX, Math.min(maxX - wwc, minX + (room - wwc) / 2))]);
        if (availC >= minW) {
          const cl = Math.min(wantCell, Math.floor((availC - gap * (n - 1)) / n));
          const wwl = boxW(cl);
          cands.push([cl, Math.max(minX, padL - 8 - wwl)]);
        }
        for (const [c, x] of cands) {
          const ww = boxW(c);
          if (x < minX || x + ww > maxX + 0.01) continue;
          if (hits(x, y, ww, cellH, 1)) continue;
          cellW = c;
          bw = ww;
          bx = x;
          by = y;
          found = true;
          break;
        }
        if (found) break;
        let best = null, bd = Infinity;
        const cx = (minX + maxX) / 2;
        for (let c = wantCell; c >= minCell; c--) {
          const ww = boxW(c);
          if (ww > maxX - minX) continue;
          for (let x = minX; x + ww <= maxX + 0.01; x += 4) {
            if (hits(x, y, ww, cellH, 1)) continue;
            const d = Math.abs(x + ww / 2 - cx);
            if (d < bd) {
              bd = d;
              best = [c, x];
            }
          }
          if (best) break;
        }
        if (best) {
          cellW = best[0];
          bw = boxW(cellW);
          bx = best[1];
          by = y;
          found = true;
          break;
        }
      }
    }
    const sb = u.spellBox;
    sb.style.left = `${bx.toFixed(1)}px`;
    sb.style.top = `${by.toFixed(1)}px`;
    sb.style.width = `${bw.toFixed(1)}px`;
    sb.style.height = `${cellH.toFixed(1)}px`;
    add(bx, by, bx + bw, by + cellH);
    // the tappable HUD prompt sits above the spell box; reserve its strip so no button hides under it
    const promptLift = h - by + 6;
    setVar(this.game.hud?.root, '--tc-prompt-bottom', `${promptLift.toFixed(1)}px`);
    const pw0 = Math.min(360, Math.max(120, (maxX - minX) * 0.7));
    const pcx = (minX + maxX) / 2;
    add(pcx - pw0 / 2, by - 6 - 32, pcx + pw0 / 2, by - 6);

    // ---- CAST, BROOM, UP, DOWN: free spots near the pad, inside the safe area
    const BW = Math.round(58 * bs), BH = Math.round(50 * bs);
    const placed = {};
    const anchor = [Math.max(minX, padL - 40), Math.min(maxY, padT - 40)];
    const prefs = (kind) => {
      const g = 10, lx = padL - g - BW;
      const R = padR - BW;
      const list = [];
      if (kind === 'ascend') list.push([R, padT - 8 - BH * 2 - 6]);
      else if (kind === 'descend') list.push([R, padT - 8 - BH]);
      list.push(
        [lx, padB - 16 - BH],
        [lx, padT + Math.max(0, (ph - BH) / 2)],
        [R, padT - g - BH],
        [padL + 4, padT - g - BH],
        [lx, Math.max(minY, padT + 4)],
        [lx, padB - 16 - BH * 2 - 6],
      );
      return list;
    };
    const put = (id, kind) => {
      const rec = this.btn?.[id];
      if (!rec) return;
      let spot = null;
      for (const [x, y] of prefs(kind)) {
        if (x >= minX && x + BW <= maxX && y >= Math.max(minY, topHud) && y + BH <= maxY && !hits(x, y, BW, BH, 4)) {
          spot = [x, y];
          break;
        }
      }
      if (!spot) {
        let best = null, bd = Infinity;
        const yStart = Math.max(minY, topHud);
        for (let y = yStart; y + BH <= maxY; y += 4) {
          for (let x = minX; x + BW <= maxX; x += 4) {
            if (hits(x, y, BW, BH, 4)) continue;
            const d = Math.hypot(x + BW / 2 - anchor[0], y + BH / 2 - anchor[1]);
            if (d < bd) {
              bd = d;
              best = [x, y];
            }
          }
        }
        spot = best;
      }
      if (!spot) return;
      const [x, y] = spot;
      rec.el.style.left = `${x.toFixed(1)}px`;
      rec.el.style.top = `${y.toFixed(1)}px`;
      rec.el.style.width = `${BW}px`;
      rec.el.style.height = `${BH}px`;
      add(x, y, x + BW, y + BH);
      placed[id] = [x, y, BW, BH];
    };
    put('ascend', 'ascend');
    put('descend', 'descend');
    put('cast', 'cast');
    put('stance', 'stance');
    put('dragon', 'dragon');
    put('broom', 'broom');
    // Contextual Dragon flight arc anchored inside the right-thumb zone
    const dSize = Math.round(58 * bs);
    const dBig = Math.round(74 * bs);
    const dRight = maxX - 16;
    const dBottom = maxY - 18;
    const placeDragon = (id, x, y, sz = dSize) => {
      const rec = this.btn?.[id];
      if (!rec) return;
      rec.el.style.left = `${Math.max(minX, Math.min(maxX - sz, x)).toFixed(1)}px`;
      rec.el.style.top = `${Math.max(minY, Math.min(maxY - sz, y)).toFixed(1)}px`;
      rec.el.style.width = `${sz}px`;
      rec.el.style.height = `${sz}px`;
    };
    placeDragon('dBreath', dRight - dBig, dBottom - dBig, dBig);
    placeDragon('dAscend', dRight - dSize, dBottom - dBig - dSize - 10, dSize);
    placeDragon('dDescend', dRight - dBig - dSize - 12, dBottom - dSize, dSize);
    placeDragon('dBoost', dRight - dBig - dSize - 8, dBottom - dBig - dSize * 0.72, dSize);
    placeDragon('dLand', dRight - dSize, dBottom - dBig - dSize * 2 - 20, Math.round(52 * bs));
    this.extraGeo = { box: [bx, by, bx + bw, by + cellH], buttons: placed };
  }

  // ---------------------------------------------------------------- window pointers
  /** Controls accept presses: active, landscape, in play, not hidden by the model viewer. */
  _live() {
    return this.active && this._shown === true;
  }

  _canvas() {
    return this.game.renderer?.domElement ?? globalThis.document?.getElementById?.('game') ?? null;
  }

  _onDown(e) {
    if (e?.pointerType !== 'touch') return;
    if (!this.active) {
      if (this.forced === false) return;
      this.setActive(true); // first touch on a device that did not report a coarse pointer
    }
    if (e.target !== this._canvas()) return; // controls / menus / Lab handle their own
    e.preventDefault?.();
    const st = this.game.state;
    if (TAP_DISMISS.has(st)) {
      // "press any key": the tap is a click on the game canvas
      this.taps.set(e.pointerId, 'Mouse0');
      this.game.input?.setVirtual?.('Mouse0', true);
    } else if (PLAY.has(st)) {
      const px = fin(e.clientX), py = fin(e.clientY);
      this.pinch.set(e.pointerId, { x: px, y: py });
      this.pinchD0 = 0;
      if (this.pinch.size === 1) {
        this.lookId = e.pointerId;
        this.lookLastX = px;
        this.lookLastY = py;
      } else {
        this.lookId = null;
        this.game.cameraRig?.releaseLookPan?.();
      }
    }
  }

  _onMove(e) {
    const p = this.pinch.get(e?.pointerId);
    if (!p) return;
    const x = fin(e.clientX, p.x);
    const y = fin(e.clientY, p.y);
    p.x = x;
    p.y = y;
    const rig = this.game.cameraRig;
    if (this.pinch.size === 1 && e.pointerId === this.lookId && rig?.nudgeLookPan) {
      const dx = x - this.lookLastX;
      const dy = y - this.lookLastY;
      this.lookLastX = x;
      this.lookLastY = y;
      // Smooth drag-to-peek panning on open canvas space (scaled by distance)
      const scale = Math.max(0.014, (fin(rig.distance, 24) / 860));
      rig.nudgeLookPan(-dx * scale, -dy * scale);
      return;
    }
    if (this.pinch.size !== 2) return;
    const [a, b] = this.pinch.values();
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (!rig || !(d > 0)) return;
    if (!this.pinchD0) {
      this.pinchD0 = d;
      this.pinchZ0 = fin(rig.targetDistance, CONFIG.camera.distance);
      return;
    }
    // fingers apart = closer; the distance scales with the pinch ratio, clamped by the rig
    const want = this.pinchZ0 * (this.pinchD0 / Math.max(24, d));
    rig.zoom((want - rig.targetDistance) / 2.5);
  }

  _onUp(e) {
    const id = e?.pointerId;
    if (id === this.lookId) {
      this.lookId = null;
      this.game.cameraRig?.releaseLookPan?.();
    }
    if (this.pinch.delete(id)) this.pinchD0 = 0;
    this._tapUp(e);
  }

  _promptDown(e) {
    if (!this.active) return;
    e.preventDefault?.();
    // the prompt's action chip ("[@interact] Rest at bonfire") is the action the tap presses
    const m = /\[@([A-Za-z]+)\]/.exec(String(this.game.hud?.promptText ?? ''));
    if (!m) return;
    const code = `@${m[1]}`;
    this.taps.set(e.pointerId, code);
    this.game.input?.setVirtual?.(code, true);
  }

  _tapUp(e) {
    const code = this.taps.get(e?.pointerId);
    if (code === undefined) return;
    this.taps.delete(e.pointerId);
    for (const c of this.taps.values()) if (c === code) return; // another finger still holds it
    this.game.input?.setVirtual?.(code, false);
  }

  // ---------------------------------------------------------------- release
  /** Buttons + stick up (with their release edges). */
  _releaseControls() {
    for (const b of this.buttons) this._releaseButton(b);
    this.padHeld.clear();
    if (this.stick.id !== null || this.stick.sprint) this._stickRelease();
    for (const code of [...this.holds.keys()]) this.game.input?.setVirtual?.(code, false);
    this.holds.clear();
    this.pinch.clear();
    this.pinchD0 = 0;
    this.lookId = null;
    this.game.cameraRig?.releaseLookPan?.();
  }

  _releaseAll() {
    this._releaseControls();
    this.taps.clear();
    this.game.input?.releaseVirtual?.();
  }

  // ---------------------------------------------------------------- errors
  _guard(label, fn, e) {
    try {
      fn(e);
    } catch (err) {
      this._report(label, err);
    }
  }

  _try(fn, label) {
    try {
      return fn();
    } catch (err) {
      this._report(label, err);
      return undefined;
    }
  }

  _report(label, err) {
    if (++this._errors > 5) return;
    console.error(`[touch] ${label} failed`, err);
  }
}
