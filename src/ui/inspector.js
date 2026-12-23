import { CONFIG } from '../core/config.js';
import { isDevFeatureOn, subscribeDevState } from '../core/devState.js';
import { el, num } from './dom.js';

// Toggleable hairline Inventory / Gear [I] & Craft / Look 3D curved-glyph turntable [K] modal.
// Uses a zero-dependency software z-buffered 2D canvas rendering procedural armor meshes in
// directional curved ASCII glyphs (S 8 3 ( ) c o _ / \ | # % .).

const METALS = [
  { id: 'forged', label: 'as forged', glyph: '', color: '#d8dee9', hi: '#ffffff', lo: '#384152', desc: 'Tempered dusk iron' },
  { id: 'iron', label: 'Iron', glyph: '#%:', color: '#b4bcc8', hi: '#eff3f8', lo: '#2d333d', desc: '+18 armor' },
  { id: 'steel', label: 'Steel', glyph: '@%.', color: '#cbd5e1', hi: '#ffffff', lo: '#334155', desc: '+28 armor, +4% parry' },
  { id: 'bronze', label: 'Bronze', glyph: '&o,', color: '#d69e63', hi: '#ffe4ba', lo: '#4b2f16', desc: '+16 armor, +8% fire res' },
  { id: 'silver', label: 'Silver', glyph: '$s.', color: '#dce6f2', hi: '#ffffff', lo: '#465466', desc: '+20 armor, +6% ward' },
  { id: 'gold', label: 'Gold', glyph: '0o.', color: '#e8c468', hi: '#fff4c2', lo: '#574011', desc: '+14% resolve' },
  { id: 'moonsteel', label: 'Moonsteel', glyph: 'O*.', color: '#9ed2f5', hi: '#e8f7ff', lo: '#1d364d', desc: '+22% moon edge' },
  { id: 'nightglass', label: 'Nightglass', glyph: 'N/`', color: '#8f9ce8', hi: '#dce2ff', lo: '#1b1d3d', desc: '+15% crit dmg' },
  { id: 'bloodiron', label: 'Bloodiron', glyph: '88:', color: '#c45b5b', hi: '#ffadad', lo: '#3b1212', desc: '+12% bleed' },
  { id: 'ossite', label: 'Ossite', glyph: '=-.', color: '#cfc8b8', hi: '#f7f2e8', lo: '#3c372f', desc: '+20 posture' },
  { id: 'emberstone', label: 'Emberstone', glyph: '+*.', color: '#f28b3b', hi: '#ffe3a8', lo: '#4f1e09', desc: '+16% flame' },
  { id: 'dragonscale', label: 'Dragonscale', glyph: 'VA>', color: '#709e86', hi: '#d6f5e3', lo: '#13261d', desc: '+40 armor, +20% fire res' },
];

const RUNES = [
  { id: 'ash', ch: '+', name: 'Ash', col: '#ff8a3d', stat: '+10 flame' },
  { id: 'peak', ch: '^', name: 'Crest', col: '#e8c468', stat: '+8% poise' },
  { id: 'star', ch: '*', name: 'Star', col: '#7ff6ff', stat: '+6% crit' },
  { id: 'bolt', ch: 'z', name: 'Spark', col: '#b29bff', stat: '+5% speed' },
  { id: 'tide', ch: '~', name: 'Tide', col: '#5dc2f5', stat: '+10 ward' },
  { id: 'edge', ch: '>', name: 'Edge', col: '#ff7066', stat: '+12 dmg' },
  { id: 'cut', ch: '/', name: 'Slash', col: '#9ee884', stat: '+8% bleed' },
  { id: 'bind', ch: 'x', name: 'Bind', col: '#c084fc', stat: '+12 guard' },
  { id: 'vale', ch: 'v', name: 'Vale', col: '#6ee7b7', stat: '+15 HP' },
  { id: 'ring', ch: 'o', name: 'Hollow', col: '#e2e8f0', stat: '+1 flask' },
  { id: 'sigil', ch: '§', name: 'Sigil', col: '#fbbf24', stat: '+12% art' },
  { id: 'cross', ch: '†', name: 'Oath', col: '#f87171', stat: '+10% parry' },
];

const SLOTS = [
  { id: 'helm', label: 'Helm', title: 'Bloody Mail Coif', icon: '∩\n▓' },
  { id: 'shoulders', label: 'Shoulders', title: 'Ash-Forged Pauldron', icon: '╭╮\n╰╯' },
  { id: 'chest', label: 'Chest', title: 'Duskmail Cuirass', icon: '╔╗\n╚╝' },
  { id: 'weapon', label: 'Weapon', title: 'Cinder Greatsword', icon: ' /\n/ ' },
  { id: 'look', label: 'Look', title: 'Hero Silhouette', icon: '☼\n▓' },
];

const EQUIP_GRID = [
  { id: 'weapon', label: 'weapon', glyph: '  /\n /\n/  ' },
  { id: 'gloves', label: 'gloves', glyph: 'm m' },
  { id: 'helm', label: 'helm', glyph: '∩∩\n[=]' },
  { id: 'amulet', label: 'amulet', glyph: '◇' },
  { id: 'shield', label: 'shield', glyph: '╔═╗\n╚═╝' },
  { id: 'chest', label: 'chest', glyph: '╔═╗\n║#║\n╚═╝' },
  { id: 'ring', label: 'ring', glyph: '○' },
  { id: 'shoulders', label: 'shoulders', glyph: '╭─╮' },
  { id: 'legs', label: 'legs', glyph: '║ ║\n║ ║' },
  { id: 'boots', label: 'boots', glyph: 'L L' },
];

const BAG_CATS = ['All', 'Weapons', 'Armor', 'Looks'];

function pickCurvedGlyph(nx, ny, nz, lum, mode) {
  if (lum < 0.08) return '';
  if (mode === 'robe') {
    if (lum > 0.72) return 'W';
    if (lum > 0.5) return 'M';
    if (lum > 0.3) return 'm';
    return ':';
  }
  if (mode === 'fire') {
    if (lum > 0.8) return 'W';
    if (lum > 0.55) return '#';
    if (lum > 0.32) return '*';
    return '+';
  }
  if (mode === 'blade') {
    if (lum > 0.75) return '/';
    if (lum > 0.45) return '#';
    if (lum > 0.22) return '*';
    return ':';
  }
  // Curved mail / plate directionals matching Screenshot 8 (S 8 3 ( ) c o _)
  if (ny < -0.58) return '_';
  if (ny > 0.72) return lum > 0.55 ? '8' : 'o';
  if (Math.abs(nx) > 0.62) return nx > 0 ? ')' : '(';
  if (nx > 0.32) return lum > 0.52 ? '3' : 'c';
  if (nx < -0.32) return lum > 0.52 ? 'S' : 'o';
  if (Math.abs(ny) > 0.42) return lum > 0.5 ? '8' : 'S';
  if (lum > 0.82) return '8';
  if (lum > 0.62) return 'S';
  if (lum > 0.42) return '3';
  if (lum > 0.25) return 'o';
  return 'c';
}

function hexToRgb(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

// Parametric 3D point cloud generator for the turntable slots (normal + position + material tag).
function buildPreviewCloud(slotId) {
  const pts = [];
  const push = (x, y, z, nx, ny, nz, tag = 'metal') => {
    const l = Math.hypot(nx, ny, nz) || 1;
    pts.push([x, y, z, nx / l, ny / l, nz / l, tag]);
  };

  if (slotId === 'helm') {
    // Dense mail coif hood + broad flaring aventail cape (matches Screenshot 8 silhouette)
    for (let i = 0; i <= 52; i++) {
      const v = i / 52;
      const y = 0.90 - v * 1.72;
      let r;
      if (v < 0.28) r = 0.11 + Math.sin((v / 0.28) * (Math.PI * 0.5)) * 0.38;
      else if (v < 0.56) r = 0.49 + (v - 0.28) * 0.16;
      else r = 0.535 + Math.pow((v - 0.56) / 0.44, 1.32) * 0.65;
      const rings = Math.max(20, Math.round(r * 86));
      for (let j = 0; j < rings; j++) {
        const a = (j / rings) * Math.PI * 2;
        if (v > 0.22 && v < 0.58 && Math.cos(a) > 0.56 && Math.abs(Math.sin(a)) < 0.52) continue;
        const flare = v > 0.56 ? 1 + 0.11 * Math.cos(a * 2) : 1;
        const px = Math.sin(a) * r * flare;
        const pz = Math.cos(a) * r * 0.94;
        const ny = v < 0.28 ? 0.65 - v : v > 0.56 ? 0.20 : 0.0;
        const rib = 0.024 * Math.sin(v * 76);
        push(px + Math.sin(a) * rib, y, pz + Math.cos(a) * rib, Math.sin(a), ny, Math.cos(a), 'metal');
      }
    }
    return pts;
  }

  if (slotId === 'shoulders') {
    for (const side of [-1, 1]) {
      for (let i = 0; i <= 16; i++) {
        const v = i / 16;
        const phi = v * Math.PI * 0.62;
        for (let j = 0; j < 26; j++) {
          const th = (j / 26) * Math.PI * 2;
          const rx = 0.44, ry = 0.42, rz = 0.48;
          const x = side * 0.54 + Math.sin(phi) * Math.cos(th) * rx;
          const y = 0.22 + Math.cos(phi) * ry - v * 0.42;
          const z = Math.sin(phi) * Math.sin(th) * rz;
          push(x, y, z, Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th), 'metal');
        }
      }
    }
    return pts;
  }

  if (slotId === 'chest') {
    for (let i = 0; i <= 26; i++) {
      const v = i / 26;
      const y = 0.85 - v * 1.65;
      const w = v < 0.42 ? 0.64 - v * 0.22 : 0.55 + (v - 0.42) * 0.14;
      const d = 0.36 + 0.07 * Math.sin(v * Math.PI);
      const count = 42;
      for (let j = 0; j < count; j++) {
        const a = (j / count) * Math.PI * 2;
        const ridge = 0.04 * Math.pow(Math.max(0, Math.cos(a)), 3) * (1 - Math.abs(v - 0.36) * 2.2);
        const x = Math.sin(a) * w;
        const z = Math.cos(a) * d + ridge;
        push(x, y, z, Math.sin(a) * 0.85, 0.12 * (0.5 - v), Math.cos(a), 'metal');
      }
    }
    return pts;
  }

  if (slotId === 'weapon') {
    // Broad greatsword blade, crossguard, wrapped hilt, pommel
    for (let i = 0; i <= 42; i++) {
      const v = i / 42;
      const y = 1.05 - v * 1.95;
      if (v < 0.72) {
        const t = v / 0.72;
        const bw = t < 0.12 ? (t / 0.12) * 0.11 : 0.11 + (1 - t) * 0.04;
        for (let k = -4; k <= 4; k++) {
          const x = (k / 4) * bw;
          const z = (1 - Math.abs(k) / 4) * 0.055;
          push(x, y, z, k * 0.25, 0.08, 1, 'blade');
          push(x, y, -z, k * 0.25, 0.08, -1, 'blade');
        }
      } else if (v < 0.77) {
        for (let k = -10; k <= 10; k++) {
          push(k * 0.046, y, 0.05, 0, 0.3, 1, 'metal');
          push(k * 0.046, y, -0.05, 0, -0.3, -1, 'metal');
        }
      } else if (v < 0.94) {
        for (let j = 0; j < 10; j++) {
          const a = (j / 10) * Math.PI * 2;
          push(Math.sin(a) * 0.05, y, Math.cos(a) * 0.05, Math.sin(a), 0, Math.cos(a), 'metal');
        }
      } else {
        for (let j = 0; j < 12; j++) {
          const a = (j / 12) * Math.PI * 2;
          push(Math.sin(a) * 0.09, y, Math.cos(a) * 0.09, Math.sin(a), -0.4, Math.cos(a), 'blade');
        }
      }
    }
    return pts;
  }

  // 'look': Full hero silhouette with blazing orange crown, iron chestplate, indigo robe, ember sword (Screenshot 1)
  for (let i = 0; i < 84; i++) {
    const a = (i / 84) * Math.PI * 2;
    const wave = 0.045 * Math.sin(a * 9);
    const rx = 0.25 + wave, ry = 0.28 + Math.max(0, Math.sin(a)) * 0.09;
    push(Math.cos(a) * rx, 0.78 + Math.sin(a) * ry, 0.0, Math.cos(a), Math.sin(a), 0.35, 'fire');
    push(Math.cos(a) * (rx * 0.84), 0.78 + Math.sin(a) * (ry * 0.84), 0.05, Math.cos(a), Math.sin(a), 0.65, 'fire');
    if (i % 3 === 0 && Math.sin(a) > -0.1) {
      push(Math.cos(a) * (rx * 1.15), 0.82 + Math.sin(a) * (ry * 1.15), 0.0, Math.cos(a), Math.sin(a), 0.2, 'fire');
    }
  }
  // Head
  for (let i = 0; i <= 18; i++) {
    const phi = (i / 18) * Math.PI;
    for (let j = 0; j < 28; j++) {
      const th = (j / 28) * Math.PI * 2;
      const r = 0.14;
      push(Math.sin(phi) * Math.cos(th) * r, 0.73 + Math.cos(phi) * 0.17, Math.sin(phi) * Math.sin(th) * r, Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th), 'metal');
    }
  }
  // Torso plate + pauldrons
  for (let i = 0; i <= 26; i++) {
    const v = i / 26;
    const y = 0.54 - v * 0.56;
    const w = 0.30 - v * 0.09;
    for (let j = 0; j < 44; j++) {
      const a = (j / 44) * Math.PI * 2;
      push(Math.sin(a) * w, y, Math.cos(a) * 0.18, Math.sin(a), 0.15, Math.cos(a), 'metal');
    }
  }
  // Arms (slight outward flare so silhouette separates cleanly from torso)
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 22; i++) {
      const v = i / 22;
      const y = 0.44 - v * 0.58;
      const x = side * (0.34 + v * 0.12);
      for (let j = 0; j < 14; j++) {
        const a = (j / 14) * Math.PI * 2;
        push(x + Math.cos(a) * 0.068, y, Math.sin(a) * 0.068, Math.cos(a), 0, Math.sin(a), 'metal');
      }
    }
  }
  // Indigo flowing robe
  for (let i = 0; i <= 28; i++) {
    const v = i / 28;
    const y = 0.0 - v * 0.88;
    const w = 0.25 + v * 0.17;
    const d = 0.18 + v * 0.07;
    for (let j = 0; j < 44; j++) {
      const a = (j / 44) * Math.PI * 2;
      const fold = 0.03 * Math.sin(a * 6 + v * 2);
      push(Math.sin(a) * (w + fold), y, Math.cos(a) * (d + fold), Math.sin(a), -0.1, Math.cos(a), 'robe');
    }
  }
  // Ember greatsword tilted at left hand
  for (let i = 0; i <= 42; i++) {
    const v = i / 42;
    const sx = -0.42 - v * 0.58;
    const sy = -0.14 - v * 0.24;
    push(sx, sy, 0.12, -0.3, 0.8, 0.5, 'fire');
    push(sx, sy + 0.025, 0.10, 0, 1, 0.3, 'blade');
    push(sx, sy - 0.02, 0.11, 0, -0.5, 0.6, 'fire');
  }
  return pts;
}

export class Inspector {
  constructor(game, parent) {
    this.game = game;
    this.root = el('div', 'ab-insp-overlay', null, parent);
    this.invOpen = false;
    this.craftOpen = false;
    this._seenInv = false;
    this._seenCraft = false;
    this.slot = 'look';
    this.metal = 'forged';
    this.socketed = [];
    this.bagCat = 'All';
    this.yaw = 0.38;
    this.pitch = 0.14;
    this.zoom = 1.0;
    this._dragging = false;
    this._lx = 0;
    this._ly = 0;
    this._cloudCache = new Map();
    this._drawAcc = 1;
    this._built = false;

    this._buildDom();
    this._bindKeys();
  }

  get open() {
    return this.invOpen || this.craftOpen;
  }

  _buildDom() {
    // ---- Inventory / Character panel [I] ----
    this.invEl = el('div', 'ab-insp-card ab-insp-inv', null, this.root);
    const invHead = el('div', 'ab-insp-head', null, this.invEl);
    this.invTitle = el('span', 'ttl', 'HERO · WANDERER', invHead);
    const invClose = el('button', 'ab-insp-close', 'close (I)', invHead);
    invClose.type = 'button';
    invClose.addEventListener('click', () => this.toggleInventory(false));

    // Equipment silhouette grid
    const eqWrap = el('div', 'ab-insp-equip', null, this.invEl);
    this.equipBtns = new Map();
    for (const slot of EQUIP_GRID) {
      const b = el('button', `ab-eq-slot slot-${slot.id}`, null, eqWrap);
      b.type = 'button';
      el('pre', 'ico', slot.glyph, b);
      el('span', 'nm', slot.label, b);
      b.addEventListener('click', () => {
        if (SLOTS.some((s) => s.id === slot.id)) {
          this.setSlot(slot.id);
          if (!this.craftOpen) this.toggleCraft(true);
        }
      });
      this.equipBtns.set(slot.id, b);
    }

    // Stats readout + shading preset toggle
    this.statsEl = el('div', 'ab-insp-stats', '', this.invEl);
    const modeRow = el('div', 'ab-insp-mode', null, this.invEl);
    el('span', 'lbl', 'Shading', modeRow);
    this.presetBtn = el('button', 'ab-insp-chip', 'DENSE JS [F4]', modeRow);
    this.presetBtn.type = 'button';
    this.presetBtn.addEventListener('click', () => {
      this.game.toggleRenderPreset?.();
      this.sync();
    });

    // Bag / Outfit selector
    const bagBar = el('div', 'ab-insp-bagbar', null, this.invEl);
    this.bagTabs = new Map();
    for (const cat of BAG_CATS) {
      const t = el('button', `ab-insp-tab${cat === this.bagCat ? ' on' : ''}`, cat, bagBar);
      t.type = 'button';
      t.addEventListener('click', () => {
        this.bagCat = cat;
        for (const [k, btn] of this.bagTabs) btn.classList.toggle('on', k === cat);
        this._renderBag();
      });
      this.bagTabs.set(cat, t);
    }
    this.bagGrid = el('div', 'ab-insp-bag', null, this.invEl);
    this._renderBag();

    // ---- Craft / 3D Curved-Glyph Turntable [K] ----
    this.craftEl = el('div', 'ab-insp-card ab-insp-craft', null, this.root);
    const cHead = el('div', 'ab-insp-head', null, this.craftEl);
    this.craftTitle = el('span', 'ttl', 'CRAFT · Look', cHead);
    const cClose = el('button', 'ab-insp-close', 'close (K)', cHead);
    cClose.type = 'button';
    cClose.addEventListener('click', () => this.toggleCraft(false));

    // Slot tabs
    const slotBar = el('div', 'ab-insp-slots', null, this.craftEl);
    this.slotBtns = new Map();
    for (const s of SLOTS) {
      const b = el('button', `ab-insp-tab${s.id === this.slot ? ' on' : ''}`, s.label, slotBar);
      b.type = 'button';
      b.addEventListener('click', () => this.setSlot(s.id));
      this.slotBtns.set(s.id, b);
    }

    // Rune row
    const runeWrap = el('div', 'ab-insp-strip', null, this.craftEl);
    el('div', 'ab-insp-cap', 'Runes · click to socket', runeWrap);
    const runeRow = el('div', 'ab-insp-runes', null, runeWrap);
    for (const r of RUNES) {
      const b = el('button', 'ab-rune-btn', r.ch, runeRow);
      b.type = 'button';
      b.title = `${r.name} (${r.stat})`;
      b.style.color = r.col;
      b.addEventListener('click', () => this._toggleRune(r));
    }

    // Metal swatch bar
    const metWrap = el('div', 'ab-insp-strip', null, this.craftEl);
    el('div', 'ab-insp-cap', 'Material of the armour', metWrap);
    const metRow = el('div', 'ab-insp-metals', null, metWrap);
    this.metalBtns = new Map();
    for (const m of METALS) {
      const b = el('button', `ab-metal-btn${m.id === this.metal ? ' on' : ''}`, null, metRow);
      b.type = 'button';
      if (m.glyph) {
        const g = el('span', 'mg', m.glyph, b);
        g.style.color = m.color;
      }
      el('span', 'ml', m.label, b);
      b.addEventListener('click', () => this.setMetal(m.id));
      this.metalBtns.set(m.id, b);
    }

    // Main viewport + Enchant slots
    const stage = el('div', 'ab-insp-stage', null, this.craftEl);
    this.canvas = el('canvas', 'ab-insp-cv', null, stage);
    this.canvas.width = 360;
    this.canvas.height = 380;
    this.ctx = this.canvas.getContext('2d');
    this.canvas.addEventListener('pointerdown', (e) => {
      this._dragging = true;
      this._lx = e.clientX;
      this._ly = e.clientY;
      this.canvas.setPointerCapture?.(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this._dragging) return;
      const dx = e.clientX - this._lx;
      const dy = e.clientY - this._ly;
      this._lx = e.clientX;
      this._ly = e.clientY;
      this.yaw += dx * 0.012;
      this.pitch = Math.max(-0.55, Math.min(0.65, this.pitch + dy * 0.008));
      this._draw();
    });
    const endDrag = () => { this._dragging = false; };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom = Math.max(0.68, Math.min(1.55, this.zoom - Math.sign(e.deltaY) * 0.08));
      this._draw();
    }, { passive: false });

    const side = el('div', 'ab-insp-ench', null, stage);
    el('div', 'ab-insp-cap', 'Enchant slots', side);
    this.enchSlots = el('div', 'ab-ench-boxes', null, side);
    this.enchMeta = el('div', 'ab-ench-meta', '', side);

    const foot = el('div', 'ab-insp-foot', 'drag · turn   wheel · zoom   [I] gear   [K] craft', this.craftEl);
    this.saveBtn = el('button', 'ab-insp-chip', 'save', foot);
    this.saveBtn.type = 'button';
    this.saveBtn.addEventListener('click', () => {
      this.game.hud?.log?.(`Forged ${this.slot} (${this.metal}, ${this.socketed.length}/2 runes).`, 'system');
    });

    this._built = true;
    this._renderEnchant();
    this.sync();
  }

  _bindKeys() {
    addEventListener('keydown', (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (this.game.state === 'title') return;
      if (e.code === 'KeyI' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        this.toggleInventory();
      } else if (e.code === 'KeyK' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (!isDevFeatureOn('enableCraft')) return;
        e.preventDefault();
        this.toggleCraft();
      }
    });
    subscribeDevState(() => {
      if (!isDevFeatureOn('enableCraft') && this.craftOpen) {
        this.craftOpen = false;
        this._syncOpen();
      }
    });
  }

  _toggleRune(r) {
    const idx = this.socketed.findIndex((x) => x.id === r.id);
    if (idx >= 0) this.socketed.splice(idx, 1);
    else if (this.socketed.length < 2) this.socketed.push(r);
    else this.socketed[1] = r;
    this._renderEnchant();
  }

  _renderEnchant() {
    this.enchSlots.textContent = '';
    for (let i = 0; i < 2; i++) {
      const r = this.socketed[i];
      const b = el('button', `ab-ench-box${r ? ' fill' : ''}`, r ? r.ch : '+', this.enchSlots);
      b.type = 'button';
      if (r) {
        b.style.color = r.col;
        b.title = `Remove ${r.name}`;
        b.addEventListener('click', () => {
          this.socketed.splice(i, 1);
          this._renderEnchant();
        });
      }
    }
    const met = METALS.find((m) => m.id === this.metal) ?? METALS[0];
    const lines = [
      `Metal: ${met.label}`,
      `Runes: ${this.socketed.length} / 2`,
      met.desc,
      ...this.socketed.map((r) => `${r.ch} ${r.name}: ${r.stat}`),
    ];
    this.enchMeta.textContent = lines.join('\n');
  }

  _renderBag() {
    if (!this.bagGrid) return;
    this.bagGrid.textContent = '';
    const looks = Array.isArray(this.game.heroLooks) ? this.game.heroLooks : [];
    const curLook = this.game.heroLook;

    const addCell = (ico, label, active, onClick) => {
      const b = el('button', `ab-bag-cell${active ? ' on' : ''}`, null, this.bagGrid);
      b.type = 'button';
      el('span', 'bi', ico, b);
      el('span', 'bl', label, b);
      b.addEventListener('click', onClick);
    };

    if (this.bagCat === 'All' || this.bagCat === 'Looks') {
      for (const lk of looks) {
        addCell('☼', lk.name, lk.id === curLook, () => {
          this.game.pickHeroLook?.(lk.id);
          this.setSlot('look');
          this.sync();
        });
      }
    }
    if (this.bagCat === 'All' || this.bagCat === 'Armor') {
      for (const s of SLOTS.filter((x) => x.id !== 'weapon' && x.id !== 'look')) {
        addCell(s.id === 'helm' ? '∩' : s.id === 'chest' ? '▓' : '╭', s.label, s.id === this.slot, () => {
          this.setSlot(s.id);
          if (!this.craftOpen) this.toggleCraft(true);
        });
      }
    }
    if (this.bagCat === 'All' || this.bagCat === 'Weapons') {
      addCell('/', 'Blade', this.slot === 'weapon', () => {
        this.setSlot('weapon');
        if (!this.craftOpen) this.toggleCraft(true);
      });
      for (const m of METALS.slice(1, 5)) {
        addCell(m.glyph[0], m.label, m.id === this.metal, () => {
          this.setMetal(m.id);
          if (!this.craftOpen) this.toggleCraft(true);
        });
      }
    }
  }

  setSlot(id) {
    this.slot = id;
    for (const [k, btn] of this.slotBtns) btn.classList.toggle('on', k === id);
    const meta = SLOTS.find((s) => s.id === id) ?? SLOTS[0];
    this.craftTitle.textContent = `CRAFT · ${meta.title}`;
    this._draw();
  }

  setMetal(id) {
    this.metal = id;
    for (const [k, btn] of this.metalBtns) btn.classList.toggle('on', k === id);
    this._renderEnchant();
    this._draw();
  }

  toggleInventory(force) {
    const next = typeof force === 'boolean' ? force : !this.invOpen;
    this.invOpen = next;
    if (next) this._seenInv = true;
    this._syncOpen();
  }

  toggleCraft(force) {
    const next = typeof force === 'boolean' ? force : !this.craftOpen;
    if (next && !isDevFeatureOn('enableCraft')) return;
    this.craftOpen = next;
    if (next) this._seenCraft = true;
    this._syncOpen();
  }

  close() {
    this.invOpen = false;
    this.craftOpen = false;
    this._syncOpen();
  }

  _syncOpen() {
    this.root.classList.toggle('on', this.open);
    this.invEl.classList.toggle('on', this.invOpen);
    this.craftEl.classList.toggle('on', this.craftOpen);
    this.sync();
    if (this.craftOpen) this._draw();
  }

  sync() {
    if (!this._built) return;
    const g = this.game;
    const p = g.player;
    const name = String(g.mp?.playerName || p?.name || 'Wanderer').toUpperCase();
    const look = String(g.heroLook || 'wizard').toUpperCase();
    this.invTitle.textContent = `${name} · ${look}`;
    const hp = Math.ceil(num(p?.hp, 100));
    const maxHp = Math.round(num(p?.maxHp, 100));
    const gd = Math.round(num(p?.guard, 100));
    const flasks = Math.round(num(p?.flasks, 0));
    const preset = g.settings?.renderPreset === 'classic' ? 'CLASSIC' : 'DENSE JS';
    this.statsEl.textContent =
      `HP ${hp}/${maxHp}   GD ${gd}   FLASKS ${flasks}   RUNES ${this.socketed.length}/2\n` +
      `LOOK ${look}   SHADING ${preset}   PLAYERS ${g.mp?.active ? (g.mp.players?.size || 1) : 1}`;
    if (this.presetBtn) {
      const cfg = CONFIG.renderPresets?.[g.settings?.renderPreset] ?? CONFIG.renderPresets?.dense;
      this.presetBtn.textContent = `${cfg?.name ?? preset} [F4]`;
    }
    this._renderBag();
  }

  update(dt) {
    if (!this.open) return;
    if (this.craftOpen) {
      if (!this._dragging) this.yaw += dt * 0.42;
      this._drawAcc += dt;
      if (this._drawAcc >= 1 / 24) {
        this._drawAcc = 0;
        this._draw();
      }
    }
  }

  _draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.fillStyle = '#030407';
    ctx.fillRect(0, 0, W, H);

    const met = METALS.find((m) => m.id === this.metal) ?? METALS[0];
    const baseRgb = hexToRgb(met.color);
    const hiRgb = hexToRgb(met.hi);
    const loRgb = hexToRgb(met.lo);

    if (!this._cloudCache.has(this.slot)) {
      this._cloudCache.set(this.slot, buildPreviewCloud(this.slot));
    }
    const cloud = this._cloudCache.get(this.slot);

    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);

    const cw = 5.5, ch = 8;
    const cols = Math.floor(W / cw);
    const rows = Math.floor(H / ch);
    const zbuf = new Float32Array(cols * rows);
    zbuf.fill(-99);
    const gbuf = new Array(cols * rows);
    const cbuf = new Array(cols * rows);

    const scale = Math.min(W, H) * 0.42 * this.zoom;
    const lx = 0.48, ly = 0.62, lz = 0.62;
    const lLen = Math.hypot(lx, ly, lz);

    for (let i = 0; i < cloud.length; i++) {
      const [x, y, z, nx, ny, nz, tag] = cloud[i];
      // Rotate Y then X
      const rx = x * cy + z * sy;
      const rz0 = -x * sy + z * cy;
      const ry = y * cp - rz0 * sp;
      const rz = y * sp + rz0 * cp;

      const persp = 3.2 / (3.2 - rz * 0.65);
      const px = W * 0.5 + rx * scale * persp;
      const py = H * 0.52 - ry * scale * persp;
      const col = Math.floor(px / cw);
      const row = Math.floor(py / ch);
      if (col < 0 || col >= cols || row < 0 || row >= rows) continue;
      const idx = row * cols + col;
      if (rz <= zbuf[idx]) continue;

      const rnx = nx * cy + nz * sy;
      const rnz0 = -nx * sy + nz * cy;
      const rny = ny * cp - rnz0 * sp;
      const rnz = ny * sp + rnz0 * cp;
      if (rnz < -0.28 && tag === 'metal') continue;

      zbuf[idx] = rz;
      const ndl = Math.max(0, (rnx * lx + rny * ly + rnz * lz) / lLen);
      const rim = Math.pow(Math.max(0, 1 - Math.abs(rnz)), 2.2) * 0.42;
      const lum = Math.min(1, 0.14 + ndl * 0.85 + rim);
      const chGlyph = pickCurvedGlyph(rnx, rny, rnz, lum, tag);
      if (!chGlyph) continue;
      gbuf[idx] = chGlyph;

      if (tag === 'fire') {
        const fc = mixRgb([255, 110, 20], [255, 240, 165], lum);
        cbuf[idx] = `rgb(${fc[0]},${fc[1]},${fc[2]})`;
      } else if (tag === 'robe') {
        const rc = mixRgb([24, 30, 82], [118, 134, 224], lum);
        cbuf[idx] = `rgb(${rc[0]},${rc[1]},${rc[2]})`;
      } else {
        const rgb = lum > 0.68 ? mixRgb(baseRgb, hiRgb, (lum - 0.68) / 0.32) : mixRgb(loRgb, baseRgb, lum / 0.68);
        cbuf[idx] = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
      }
    }

    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const chGlyph = gbuf[idx];
        if (!chGlyph) continue;
        ctx.fillStyle = cbuf[idx];
        ctx.fillText(chGlyph, c * cw + cw * 0.5, r * ch + ch * 0.52);
      }
    }
  }
}
