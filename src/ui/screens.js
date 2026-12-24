import { CONFIG } from '../core/config.js';
import { CLASS_TAG } from '../net/profile.js';
import { GAME_VERSION } from './changelog.js';
import { button, controlsGrid, el, fillKeyText, tellLegend, touchGrid } from './dom.js';
import { OPACITY_PRESETS } from './recording.js';
import {
  makeArcaneCrest,
  makeCornerEmblem,
  makeHeaderFiligree,
  makeMenuPointer,
  makeTitleFiligree,
} from './svgArt.js';

// Hollow Knight–inspired Title Screen, Realm Select, tabbed Glassmorphic Pause/Options Drawer,
// Help Panel, and Victory Record. Preserves all DOM class & property invariants used by tests.

const SPORE_LIGHT = 18;
const SPORE_DARK = 10;

const REALM_DESCS = {
  'i++': 'Vast moonlit vale of cypress ridges, mirror waters & Ashvael',
  field: 'Open sunlit meadow for free combat & spellwork',
  cinderwood: 'Ash-choked forest hollow where the Cinder Wyrm sleeps',
  ash: 'Blighted sanctuary watched by the Ash Disciple',
  ashfall: 'Blighted sanctuary watched by the Ash Disciple',
  starless: 'Abyssal arena beneath an eclipsed sky',
  trainingRoom: 'Quiet stone hall for parries, dodges & drills',
};

function appendSvg(parent, svg) {
  if (parent && svg && typeof parent.appendChild === 'function') parent.appendChild(svg);
  return svg;
}

export class TitleScreen {
  constructor(parent, visible, stage = null, news = null, onMultiplayer = null, account = null, callbacks = {}) {
    this.root = el('div', 'ab-title', null, parent);
    this.stage = stage;
    this.callbacks = callbacks || {};
    this.subView = 'main'; // 'main' | 'realms'
    this.focusIdx = 0;
    this.visible = true;
    this.goneT = 0;
    this.t = 0;

    // 1. Atmospheric misty light shafts + vignette + drifting luminous spores & void-ash specks
    const atmo = el('div', 'ab-hk-atmo', null, this.root);
    el('div', 'ab-hk-shafts', null, atmo);
    el('div', 'ab-hk-vignette', null, atmo);
    const particles = el('div', 'ab-hk-particles', null, atmo);
    const setCss = (node, k, v) => {
      if (typeof node?.style?.setProperty === 'function') node.style.setProperty(k, v);
      else if (node?.style) node.style[k] = v;
    };
    for (let i = 0; i < SPORE_LIGHT; i++) {
      const sp = el('span', 'ab-hk-spore light', null, particles);
      const sz = 2 + (i % 3) * 1.3;
      sp.style.width = `${sz}px`;
      sp.style.height = `${sz}px`;
      sp.style.left = `${(i * 5.7 + 3) % 94}%`;
      setCss(sp, '--d', `${10 + (i % 6) * 2.5}s`);
      setCss(sp, '--dl', `${-(i * 1.1)}s`);
      setCss(sp, '--dx', `${(i % 2 === 0 ? 1 : -1) * (14 + (i % 4) * 10)}px`);
      setCss(sp, '--op', String(0.2 + (i % 4) * 0.14));
    }
    for (let i = 0; i < SPORE_DARK; i++) {
      const sp = el('span', 'ab-hk-spore dark', null, particles);
      const sz = 3 + (i % 3) * 1.6;
      sp.style.width = `${sz}px`;
      sp.style.height = `${sz}px`;
      sp.style.left = `${(i * 9.3 + 7) % 92}%`;
      setCss(sp, '--d', `${12 + (i % 5) * 2.8}s`);
      setCss(sp, '--dl', `${-(i * 1.4)}s`);
      setCss(sp, '--dx', `${(i % 2 === 0 ? -1 : 1) * (12 + (i % 3) * 12)}px`);
    }

    // 2. Top corner minimalist utility chips (Account & What's New)
    this.accountButton = null;
    if (account) {
      const row = el('div', 'ab-stage ab-account-row', null, this.root);
      const b = button(row, 'ab-account-btn ab-hk-corner-btn', (e) => {
        e?.stopPropagation?.();
        account.open();
      });
      b.setAttribute('aria-label', 'Account and username settings');
      this.accountTag = el('span', 'ab-account-tag', '', b);
      this.accountName = el('span', 'ab-account-name', '', b);
      this.accountButton = b;
      const syncAcct = () => {
        const tag = CLASS_TAG[account.getClass?.()] ?? 'WND';
        const nm = account.getName?.() || 'Wanderer';
        this.accountTag.textContent = tag;
        this.accountName.textContent = nm;
      };
      account.onChange?.(syncAcct);
      syncAcct();
    }

    this.newsButton = null;
    if (news) {
      const row = el('div', 'ab-stage ab-news-row', null, this.root);
      const b = button(row, 'ab-news-btn ab-hk-corner-btn', (e) => {
        e?.stopPropagation?.();
        news.open();
      });
      el('span', '', "WHAT'S NEW", b);
      this.newsBadge = el('span', 'ab-news-badge', '', b);
      this.newsButton = b;
      this._news = news;
      const sync = () => setBadge(this.newsBadge, news.unseenCount(), (n) => `${n} NEW`);
      news.onChange(sync);
      sync();
    }

    // 3. Sculpted Centered Lockup (AVADRA wordmark + symmetrical SVG filigree + arcane crest)
    const inner = el('div', 'ab-title-inner ab-hk-center', null, this.root);
    const lockup = el('div', 'ab-hk-lockup', null, inner);
    appendSvg(lockup, makeArcaneCrest());
    appendSvg(lockup, makeTitleFiligree('top'));
    this.logo = el('h1', 'ab-logo ab-hk-wordmark', 'AVADRA', lockup);
    appendSvg(lockup, makeTitleFiligree('bottom'));

    const curLevel = stage?.levels?.find((l) => l.id === stage?.current);
    el('div', 'ab-title-sub ab-hk-subtitle', curLevel ? `${curLevel.name}` : 'Duskmere Vale', inner);

    // 4. Minimalist centered vertical menu stack with flanking luminous selection pointers
    this.menuWrap = el('nav', 'ab-hk-menu', null, inner);
    this.menuWrap.setAttribute('aria-label', 'Main menu');
    this.menuItems = [];
    this.mpButton = null;

    const addMenuItem = (label, onClick, extraClass = '') => {
      const row = el('div', `ab-hk-menu-row ${extraClass}`, null, this.menuWrap);
      const btn = button(row, 'ab-hk-menu-btn', (e) => {
        e?.stopPropagation?.();
        onClick();
      });
      btn.type = 'button';
      appendSvg(btn, makeMenuPointer('left'));
      el('span', 'ab-hk-menu-lbl', label, btn);
      appendSvg(btn, makeMenuPointer('right'));
      const idx = this.menuItems.length;
      btn.addEventListener('pointerenter', () => this._setFocus(idx));
      btn.addEventListener('focus', () => this._setFocus(idx));
      this.menuItems.push({ btn, row, onClick, label });
      return btn;
    };

    this.startButton = addMenuItem('START GAME', () => {
      this.callbacks.onStart?.();
    }, 'primary');

    if (typeof onMultiplayer === 'function') {
      this.mpButton = addMenuItem('MULTIPLAYER', () => onMultiplayer());
    }

    if (stage?.levels?.length > 1) {
      this.realmsButton = addMenuItem('REALMS', () => this.openRealms());
    }

    this.optionsButton = addMenuItem('OPTIONS', () => {
      this.callbacks.onOptions?.();
    });

    this._setFocus(0);

    // 5. Realm Select inline filigree drawer (keeps stageButtons accessible for gamepad/tests)
    this.stageButtons = [];
    this.realmsDrawer = el('div', 'ab-hk-realms', null, inner);
    this.realmsDrawer.setAttribute('aria-hidden', 'true');
    if (stage?.levels?.length > 1) {
      const rHead = el('div', 'ab-hk-subhead', null, this.realmsDrawer);
      el('div', 'ab-hk-subtitle-sm', 'SELECT REALM', rHead);
      appendSvg(rHead, makeHeaderFiligree());
      const grid = el('div', 'ab-stage ab-hk-realm-grid', null, this.realmsDrawer);
      for (const L of stage.levels) {
        const b = button(grid, `ab-hk-realm-card${L.id === stage.current ? ' on' : ''}`, (e) => {
          e?.stopPropagation?.();
          if (L.id !== stage.current) {
            this.closeRealms();
            stage.pick?.(L.id);
          } else {
            this.closeRealms();
            this.callbacks.onStart?.();
          }
        });
        b.dataset.level = L.id;
        const nameRow = el('div', 'nm', null, b);
        el('span', '', String(L.name).toUpperCase(), nameRow);
        if (L.id === stage.current) el('span', 'cur', 'CURRENT', nameRow);
        el('div', 'ds', REALM_DESCS[L.id] || 'Enter this realm', b);
        this.stageButtons.push(b);
      }
      const backBtn = button(this.realmsDrawer, 'ab-hk-back-btn', (e) => {
        e?.stopPropagation?.();
        this.closeRealms();
      });
      backBtn.textContent = '‹ RETURN';
    }

    // 6. Quiet corner branding & version mark
    const leftMeta = el('div', 'ab-hk-corner-left', null, this.root);
    appendSvg(leftMeta, makeCornerEmblem());
    el('span', 'ab-hk-ver', `v${GAME_VERSION}`, leftMeta);
    el('div', 'ab-credit ab-hk-corner-right', 'ishatxt', this.root);

    this._bindKeys();

    if (!visible) {
      this.visible = false;
      this.root.classList.add('off', 'gone');
    }
  }

  _bindKeys() {
    if (typeof addEventListener !== 'function') return;
    addEventListener('keydown', (e) => {
      if (!this.visible) return;
      if (this.callbacks.isModalOpen?.()) return;
      const tag = globalThis.document?.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (this.subView === 'realms') {
        if (e.code === 'Escape' || e.code === 'Backspace') {
          e.preventDefault();
          this.closeRealms();
        }
        return;
      }

      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        this._setFocus((this.focusIdx - 1 + this.menuItems.length) % this.menuItems.length);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        this._setFocus((this.focusIdx + 1) % this.menuItems.length);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.menuItems[this.focusIdx]?.onClick?.();
      }
    });
  }

  _setFocus(idx) {
    if (!this.menuItems.length) return;
    this.focusIdx = ((idx % this.menuItems.length) + this.menuItems.length) % this.menuItems.length;
    for (let i = 0; i < this.menuItems.length; i++) {
      const active = i === this.focusIdx;
      this.menuItems[i].row.classList.toggle('is-active', active);
      this.menuItems[i].btn.classList.toggle('is-active', active);
    }
  }

  openRealms() {
    this.subView = 'realms';
    this.root.classList.add('view-realms');
    this.realmsDrawer.setAttribute('aria-hidden', 'false');
  }

  closeRealms() {
    this.subView = 'main';
    this.root.classList.remove('view-realms');
    this.realmsDrawer.setAttribute('aria-hidden', 'true');
  }

  blocksDismiss() {
    // Title screen uses explicit menu navigation (Start / Multiplayer / Realms / Options).
    return this.visible;
  }

  show() {
    this.visible = true;
    this.goneT = 0;
    this.closeRealms();
    this.root.classList.remove('gone');
    void this.root.offsetWidth;
    this.root.classList.remove('off');
    this._setFocus(0);
  }

  hide() {
    if (!this.visible) return;
    this.visible = false;
    this.closeRealms();
    this.root.classList.add('off');
    this.goneT = 1.2;
  }

  update(dt) {
    if (this.goneT > 0) {
      this.goneT -= dt;
      if (this.goneT <= 0) this.root.classList.add('gone');
    }
    if (this.visible) this.t += dt;
  }
}

const QUIT_CONFIRM = 3; // s: QUIT TO TITLE's second press must come within this
const TABS = [
  { id: 'game', label: 'Game' },
  { id: 'controls', label: 'Controls' },
  { id: 'visuals', label: 'Visuals' },
  { id: 'recording', label: 'Recording' },
];

export class PauseMenu {
  constructor(game, parent, news = null) {
    this.game = game;
    this.root = el('div', 'ab-pause', null, parent);
    this.fromTitle = false;
    this.tab = 'game';
    this.on = false;
    this._q = null;
    this._boost = null;
    this._fpsOn = null;
    this._r = null;
    this._m = null;
    this._acct = null;
    this._pp = null;
    this._ps = null;
    this._f = null;
    this.quitArmed = 0;

    const panel = el('div', 'ab-pause-panel ab-panel ab-hk-drawer', null, this.root);
    this.panel = panel;

    // Symmetrical filigree header
    const head = el('div', 'ab-hk-drawer-head', null, panel);
    this.titleEl = el('div', 'ab-pause-title', 'PAUSED', head);
    appendSvg(head, makeHeaderFiligree());

    // Instant segmented tab bar: Game | Controls | Visuals | Recording
    this.tabBar = el('div', 'ab-hk-tabs', null, panel);
    this.tabBtns = {};
    for (const T of TABS) {
      const b = button(this.tabBar, 'ab-hk-tab', () => this.setTab(T.id));
      b.type = 'button';
      b.textContent = T.label;
      this.tabBtns[T.id] = b;
    }

    // Tab bodies
    const body = el('div', 'ab-hk-tab-body', null, panel);
    this.tabPanes = {};
    for (const T of TABS) {
      this.tabPanes[T.id] = el('div', 'ab-hk-pane', null, body);
    }

    // ---------------- GAME TAB ----------------
    const gPane = this.tabPanes.game;
    const resume = button(gPane, 'primary', () => {
      if (this.fromTitle) this.show(false);
      else game.flow?.resume?.();
    });
    this.resumeBtn = resume;
    this.resumeLabel = el('span', '', 'RESUME', resume);
    fillKeyText(el('span', 'v', null, resume), '[@pause]');

    this.btnAccount = button(gPane, '', () => game.hud?.accountUi?.open?.());
    el('span', '', 'ACCOUNT', this.btnAccount);
    this.accountVal = el('span', 'v', '', this.btnAccount);

    this.btnNews = null;
    if (news) {
      this.btnNews = button(gPane, '', () => news.open());
      el('span', '', "WHAT'S NEW", this.btnNews);
      this.newsVal = el('span', 'v', '›', this.btnNews);
      const sync = () => {
        const n = news.unseenCount();
        this.newsVal.textContent = n > 0 ? `${n} NEW ›` : '›';
        this.btnNews.classList.toggle('has-new', n > 0);
      };
      news.onChange(sync);
      sync();
    }

    this.btnMute = button(gPane, '', () => game.flow?.toggleMute?.());
    fillKeyText(el('span', '', null, this.btnMute), 'SOUND [@mute]', 'kb');
    this.muteVal = el('span', 'v', '', this.btnMute);

    const doc = globalThis.document;
    if (doc?.fullscreenEnabled && typeof doc.documentElement?.requestFullscreen === 'function') {
      this.btnFull = button(gPane, '', () => toggleFullscreen());
      el('span', '', 'FULLSCREEN', this.btnFull);
      this.fullVal = el('span', 'v', '', this.btnFull);
    }

    this.btnQuit = button(gPane, 'ab-quit-row', () => this._quit());
    el('span', '', 'QUIT TO TITLE', this.btnQuit);
    this.quitVal = el('span', 'v', '›', this.btnQuit);

    // ---------------- CONTROLS TAB ----------------
    const cPane = this.tabPanes.controls;
    this.btnControls = button(cPane, 'ab-nontouch', () => game.hud?.remapUi?.open?.());
    el('span', '', 'KEYBINDINGS', this.btnControls);
    el('span', 'v', 'REMAP ›', this.btnControls);

    this.btnStickMode = button(cPane, '', () => {
      const rec = this.game.hud?.recording;
      if (!rec) return;
      rec.setStickMode(rec.stickMode === 'floating' ? 'fixed' : 'floating');
      this.refresh();
    });
    el('span', '', 'THUMBSTICK MODE', this.btnStickMode);
    this.stickModeVal = el('span', 'v', 'FLOATING', this.btnStickMode);

    this.btnPadPos = button(cPane, '', () => {
      game.touch?.cyclePad?.('pos');
      this.refresh();
    });
    el('span', '', 'PAD POSITION', this.btnPadPos);
    this.padPosVal = el('span', 'v', '', this.btnPadPos);

    this.btnPadSize = button(cPane, '', () => {
      game.touch?.cyclePad?.('size');
      this.refresh();
    });
    el('span', '', 'CONTROL SIZE', this.btnPadSize);
    this.padSizeVal = el('span', 'v', '', this.btnPadSize);

    this.btnHaptics = button(cPane, '', () => {
      const rec = this.game.hud?.recording;
      if (!rec) return;
      rec.setHaptics(!rec.haptics);
      this.refresh();
    });
    el('span', '', 'HAPTIC PULSE', this.btnHaptics);
    this.hapticsVal = el('span', 'v', 'ON', this.btnHaptics);

    el('div', 'ab-sep', null, cPane);
    controlsGrid(cPane, 'kb').classList.add('kb-only');
    touchGrid(cPane).classList.add('tp-only');
    controlsGrid(cPane, 'pad').classList.add('pad-only');

    // ---------------- VISUALS TAB ----------------
    const vPane = this.tabPanes.visuals;
    const gfxBlock = el('div', 'ab-gfx-block', null, vPane);
    const gfxHead = el('div', 'ab-gfx-head', null, gfxBlock);
    el('span', '', 'GRAPHICS PRESET', gfxHead);
    this.qualityVal = el('span', 'v', '', gfxHead);

    const gfxGrid = el('div', 'ab-gfx-grid', null, gfxBlock);
    this.qualityBtns = CONFIG.quality.map((preset, i) => {
      const b = button(gfxGrid, 'ab-gfx-btn', () => {
        if (typeof game.setQuality === 'function') game.setQuality(i);
        else if (game.settings) {
          game.settings.quality = i;
          game.applyQuality?.();
        }
        this.refresh();
      });
      b.type = 'button';
      b.textContent = preset.name;
      b.dataset.preset = preset.name.toLowerCase();
      return b;
    });
    this.qualitySpecEl = el('div', 'ab-gfx-spec', '', gfxBlock);
    // Keep btnQuality valid for legacy references / gamepad array
    this.btnQuality = this.qualityBtns[0] ?? null;

    this.btnFpsBoost = button(vPane, 'ab-gfx-boost', () => {
      if (typeof game.toggleFpsBoost === 'function') game.toggleFpsBoost();
      else if (game.settings) {
        game.settings.fpsBoost = !game.settings.fpsBoost;
        game.applyQuality?.();
      }
      this.refresh();
    });
    const boostTitle = el('span', 'ab-gfx-boost-label', null, this.btnFpsBoost);
    el('span', '', 'MAX FPS BOOSTER', boostTitle);
    el('span', 'ab-gfx-sub', 'Cuts shadows, bloom, reflections & caps DPR to 0.75x + 18K grass', boostTitle);
    this.fpsBoostVal = el('span', 'v', 'OFF', this.btnFpsBoost);

    this.btnShowFps = button(vPane, '', () => {
      if (game.settings) game.settings.showFps = !game.settings.showFps;
      this.refresh();
    });
    el('span', '', 'FPS COUNTER', this.btnShowFps);
    this.showFpsVal = el('span', 'v', 'OFF', this.btnShowFps);

    this.btnShading = button(vPane, '', () => {
      game.toggleRenderPreset?.();
      this.refresh();
    });
    el('span', '', 'SHADING', this.btnShading);
    this.shadingVal = el('span', 'v', '', this.btnShading);

    el('div', 'ab-sep', null, vPane);
    tellLegend(vPane);

    // ---------------- RECORDING / GHOST TAB ----------------
    const rPane = this.tabPanes.recording;
    el('div', 'ab-hk-note', 'Fade mobile buttons down to 0% for clean recordings while keeping 100% of touch hitboxes live.', rPane);

    const opBlock = el('div', 'ab-hk-slider-block', null, rPane);
    const opHead = el('div', 'ab-hk-slider-head', null, opBlock);
    el('span', '', 'CONTROL OPACITY', opHead);
    this.opacityPctEl = el('span', 'v', '100%', opHead);
    this.opacitySlider = el('input', 'ab-hk-slider', null, opBlock);
    this.opacitySlider.type = 'range';
    this.opacitySlider.min = '0';
    this.opacitySlider.max = '100';
    this.opacitySlider.step = '5';
    this.opacitySlider.value = '100';
    this.opacitySlider.setAttribute('aria-label', 'Touch control opacity percentage');
    this.opacitySlider.addEventListener('input', () => {
      const v = Number(this.opacitySlider.value) / 100;
      this.game.hud?.recording?.setControlOpacity(v, { toast: false });
      this._syncRecording();
    });
    this.opacitySlider.addEventListener('change', () => {
      const v = Number(this.opacitySlider.value) / 100;
      this.game.hud?.recording?.setControlOpacity(v, { toast: true });
      this._syncRecording();
    });

    const presetRow = el('div', 'ab-hk-presets', null, opBlock);
    this.presetBtns = OPACITY_PRESETS.map((p) => {
      const b = button(presetRow, 'ab-hk-preset', () => {
        this.game.hud?.recording?.setControlOpacity(p.v, { toast: true });
        this._syncRecording();
      });
      b.type = 'button';
      b.textContent = `${p.label}`;
      b.title = p.name;
      return { def: p, btn: b };
    });

    this.btnRecClean = button(rPane, '', () => {
      const rec = this.game.hud?.recording;
      if (!rec) return;
      const on = rec.toggleCleanRecording();
      this._syncRecording();
      if (on && !this.fromTitle) this.game.flow?.resume?.();
      else if (on && this.fromTitle) this.show(false);
    });
    el('span', '', 'CLEAN RECORDING MODE', this.btnRecClean);
    this.recCleanVal = el('span', 'v', 'OFF', this.btnRecClean);

    this.btnHideHud = button(rPane, '', () => {
      const rec = this.game.hud?.recording;
      if (!rec) return;
      rec.setHideAllHud(!rec.hideAllHud);
      this._syncRecording();
    });
    el('span', '', 'HIDE ALL HUD AT 0%', this.btnHideHud);
    this.hideHudVal = el('span', 'v', 'OFF', this.btnHideHud);

    this.btnGhostPulse = button(rPane, '', () => {
      const rec = this.game.hud?.recording;
      if (!rec) return;
      rec.setGhostPulse(!rec.ghostPulse);
      this._syncRecording();
    });
    el('span', '', 'SUBTLE GHOST PULSE', this.btnGhostPulse);
    this.ghostPulseVal = el('span', 'v', 'OFF', this.btnGhostPulse);

    el('div', 'ab-hk-note sm', 'Safe Exit: Double-tap the top center of the screen (mobile) or press Esc / H (PC) to restore UI.', rPane);

    // Keep PauseMenu.buttons[0] === resume (critical invariant for tests & gamepad!)
    this.buttons = [
      resume,
      this.btnQuality,
      this.btnFpsBoost,
      this.btnShowFps,
      this.btnShading,
      this.btnMute,
      this.btnControls,
      this.btnFull,
      this.btnPadPos,
      this.btnPadSize,
      this.btnAccount,
      this.btnNews,
      this.btnQuit,
    ].filter(Boolean);

    // Quiet version mark in drawer footer (tap 5x within 2.5s on mobile/PC to open Dev Vault gate)
    let devTaps = 0;
    let devTapAt = 0;
    const verBtn = el('button', 'ab-hk-ver-tap', `v${GAME_VERSION}`, panel);
    verBtn.type = 'button';
    verBtn.style.cssText = 'align-self:flex-end;margin-top:6px;background:transparent;border:0;color:rgba(207,214,230,0.34);font:10px/1 monospace;letter-spacing:0.1em;cursor:pointer;padding:4px 2px;';
    verBtn.addEventListener('click', () => {
      const now = Date.now();
      if (now - devTapAt > 2500) devTaps = 0;
      devTapAt = now;
      devTaps += 1;
      if (devTaps >= 5) {
        devTaps = 0;
        game.hud?.devUi?.open?.();
      }
    });

    // Click outside drawer closes when opened from Title
    this.root.addEventListener('mousedown', (e) => {
      if (e.target === this.root && this.fromTitle) this.show(false);
    });

    this.setTab('game');
  }

  setTab(id) {
    if (!this.tabPanes[id]) id = 'game';
    this.tab = id;
    for (const T of TABS) {
      const active = T.id === id;
      this.tabBtns[T.id]?.classList.toggle('on', active);
      this.tabPanes[T.id]?.classList.toggle('on', active);
    }
    this.refresh();
  }

  openOptions(tab = 'controls') {
    this.fromTitle = true;
    this.setTab(tab);
    this.show(true, { fromTitle: true });
  }

  _quit() {
    const now = Number(globalThis.performance?.now?.() ?? Date.now()) / 1000;
    if (this.quitArmed > 0 && now - this.quitArmed <= QUIT_CONFIRM) {
      this._disarm();
      this.game.flow?.quitToTitle?.();
      return;
    }
    this.quitArmed = now;
    this.btnQuit.classList.add('confirm');
    this.quitVal.textContent = 'SURE? PRESS AGAIN';
  }

  _disarm() {
    this.quitArmed = 0;
    this.btnQuit.classList.remove('confirm');
    this.quitVal.textContent = '›';
  }

  show(on, opts = {}) {
    this.on = !!on;
    this.fromTitle = this.on ? Boolean(opts.fromTitle) : false;
    this._disarm();
    this.root.classList.toggle('on', this.on);
    this.root.classList.toggle('from-title', this.fromTitle);
    this.titleEl.textContent = this.fromTitle ? 'OPTIONS' : 'PAUSED';
    this.resumeLabel.textContent = this.fromTitle ? 'CLOSE' : 'RESUME';
    this.btnQuit.style.display = this.fromTitle ? 'none' : '';
    this.refresh();
  }

  _syncRecording() {
    const rec = this.game.hud?.recording;
    if (!rec) return;
    const pct = Math.round(rec.controlOpacity * 100);
    if (this.opacitySlider && Number(this.opacitySlider.value) !== pct) {
      this.opacitySlider.value = String(pct);
    }
    if (this.opacityPctEl) this.opacityPctEl.textContent = pct === 0 ? '0% (GHOST)' : `${pct}%`;
    for (const p of this.presetBtns) {
      p.btn.classList.toggle('on', Math.abs(rec.controlOpacity - p.def.v) < 0.03);
    }
    if (this.recCleanVal) this.recCleanVal.textContent = rec.recordingClean ? 'ON' : 'OFF';
    if (this.hideHudVal) this.hideHudVal.textContent = rec.hideAllHud ? 'ON' : 'OFF';
    if (this.ghostPulseVal) this.ghostPulseVal.textContent = rec.ghostPulse ? 'ON' : 'OFF';
    if (this.stickModeVal) this.stickModeVal.textContent = rec.stickMode === 'fixed' ? 'FIXED' : 'FLOATING';
    if (this.hapticsVal) this.hapticsVal.textContent = rec.haptics ? 'ON' : 'OFF';
  }

  refresh() {
    if (!this.on) return;
    if (this.quitArmed > 0 && Number(globalThis.performance?.now?.() ?? Date.now()) / 1000 - this.quitArmed > QUIT_CONFIRM) this._disarm();
    const q = this.game.settings?.quality;
    const boost = Boolean(this.game.settings?.fpsBoost);
    if (q !== this._q || boost !== this._boost) {
      this._q = q;
      this._boost = boost;
      const preset = CONFIG.quality[q];
      this.qualityVal.textContent = preset ? (boost ? `${preset.name} + BOOST` : preset.name) : '—';
      this.qualityBtns?.forEach((b, i) => {
        const active = i === q;
        b.classList.toggle('on', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (this.qualitySpecEl && preset) {
        const effDpr = boost ? Math.min(preset.dpr, 0.75) : preset.dpr;
        const effGrass = Math.round((boost ? Math.min(preset.grass, 18000) : preset.grass) / 1000);
        const effShadow = boost || preset.shadows === false ? 'NO SHADOWS' : `${preset.shadow}PX`;
        const effBloom = boost || preset.bloom === false ? 'NO BLOOM' : 'BLOOM';
        this.qualitySpecEl.textContent = `${effDpr}x RES · ${effGrass}K GRASS · ${effShadow} · ${effBloom}`;
      }
      if (this.btnFpsBoost) {
        this.btnFpsBoost.classList.toggle('on', boost);
        this.btnFpsBoost.setAttribute('aria-pressed', boost ? 'true' : 'false');
      }
      if (this.fpsBoostVal) this.fpsBoostVal.textContent = boost ? 'ON' : 'OFF';
    }
    const fpsOn = Boolean(this.game.settings?.showFps);
    if (fpsOn !== this._fpsOn) {
      this._fpsOn = fpsOn;
      if (this.showFpsVal) this.showFpsVal.textContent = fpsOn ? 'ON' : 'OFF';
    }
    const r = this.game.settings?.renderPreset ?? 'dense';
    if (r !== this._r) {
      this._r = r;
      this.shadingVal.textContent = CONFIG.renderPresets?.[r]?.name ?? String(r).toUpperCase();
    }
    const m = !!this.game.audio?.muted;
    if (m !== this._m) {
      this._m = m;
      this.muteVal.textContent = m ? 'MUTED' : 'ON';
    }
    const tc = this.game.touch, pp = tc?.padPos, ps = tc?.padSize;
    if (pp !== this._pp) {
      this._pp = pp;
      this.padPosVal.textContent = String(pp ?? 'mid').toUpperCase();
    }
    if (ps !== this._ps) {
      this._ps = ps;
      this.padSizeVal.textContent = { s: 'SMALL', m: 'MEDIUM', l: 'LARGE' }[ps] ?? 'MEDIUM';
    }
    const acct = String(this.game.mp?.playerName || this.game.player?.name || 'Wanderer');
    if (acct !== this._acct) {
      this._acct = acct;
      this.accountVal.textContent = `${acct} ›`;
    }
    if (this.fullVal) {
      const f = !!globalThis.document?.fullscreenElement;
      if (f !== this._f) {
        this._f = f;
        this.fullVal.textContent = f ? 'ON' : 'OFF';
      }
    }
    this._syncRecording();
  }
}

function setBadge(node, n, label) {
  if (!node) return;
  const on = Number.isFinite(n) && n > 0;
  node.textContent = on ? label(n) : '';
  node.classList.toggle('on', on);
}

function toggleFullscreen() {
  const doc = globalThis.document;
  if (!doc) return;
  if (doc.fullscreenElement) {
    doc.exitFullscreen?.()?.catch?.(() => {});
    return;
  }
  const p = doc.documentElement?.requestFullscreen?.({ navigationUI: 'hide' });
  p?.then?.(() => globalThis.screen?.orientation?.lock?.('landscape')?.catch?.(() => {}))?.catch?.(() => {});
}

export class HelpPanel {
  constructor(parent) {
    this.root = el('div', 'ab-help ab-panel', null, parent);
    const head = el('div', 'ab-help-title', null, this.root);
    el('span', '', 'CONTROLS', head);
    fillKeyText(el('span', '', null, head), '[@help] close');
    controlsGrid(this.root, 'kb').classList.add('kb-only');
    controlsGrid(this.root, 'pad').classList.add('pad-only');
    el('div', 'ab-help-sub', 'ATTACK TELLS', this.root);
    tellLegend(this.root);
    this.on = false;
  }

  toggle(force) {
    this.on = force === undefined ? !this.on : !!force;
    this.root.classList.toggle('on', this.on);
    return this.on;
  }
}

export class StatsPanel {
  constructor(parent) {
    this.root = el('div', 'ab-stats ab-panel', null, parent);
    el('div', 'ab-stats-title', 'RECORD', this.root);
    this.body = el('div', '', null, this.root);
  }

  show(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      this.root.classList.remove('on');
      return;
    }
    this.body.textContent = '';
    for (const row of rows) {
      if (!Array.isArray(row)) continue;
      const r = el('div', 'row', null, this.body);
      el('span', 'k', String(row[0] ?? ''), r);
      el('span', 'v', String(row[1] ?? ''), r);
    }
    this.root.classList.add('on');
  }
}
