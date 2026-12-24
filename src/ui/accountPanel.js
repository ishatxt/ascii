// Native AVADRA Account / Player Profile & Preferences modal.
// Uses safe DOM builders (el/textContent) exclusively and persists to localStorage.
import { CONFIG } from '../core/config.js';
import { button, el } from './dom.js';
import {
  CLASS_TAG,
  NAME_MAX,
  PROFILE_CLASSES,
  loadShowNameTag,
  saveShowNameTag,
  validateProfileName,
} from '../net/profile.js';

const QUALITY_LABELS = ['POTATO', 'LOW', 'MID', 'HIGH', 'ULTRA', 'MAX'];

export class AccountPanel {
  constructor(game, parent) {
    this.game = game;
    this.on = false;
    this.msg = '';
    this.msgKind = ''; // '' | 'ok' | 'err'
    this._draftName = game.mp?.playerName ?? 'Wanderer';
    this._draftClass = game.mp?.charClass ?? 'wizard';
    this._draftShowTag = loadShowNameTag();
    this._draftQuality = Number.isInteger(game.settings?.quality) ? game.settings.quality : CONFIG.defaultQuality;
    this._draftMuted = Boolean(game.audio?.muted);

    if (game.settings && game.settings.showNameTag === undefined) {
      game.settings.showNameTag = this._draftShowTag;
    }

    this.root = el('div', 'ab-acct-backdrop', null, parent);
    this.root.addEventListener('mousedown', (e) => {
      if (e.target === this.root) this.close();
    });

    this.panel = el('div', 'ab-acct-modal ab-panel', null, this.root);
    this.panel.addEventListener('click', (e) => e.stopPropagation());
    this.panel.addEventListener('mousedown', (e) => e.stopPropagation());

    // Header bar
    const top = el('div', 'ab-acct-top', null, this.panel);
    const titleGroup = el('div', 'ab-acct-title-group', null, top);
    const titleLine = el('div', 'ab-acct-title-line', null, titleGroup);
    el('span', 'ab-acct-title', 'ACCOUNT', titleLine);
    this.tagEl = el('span', 'ab-acct-chip', '', titleLine);
    el('div', 'ab-acct-sub', 'Identity, class & display preferences', titleGroup);

    const closeBtn = button(top, 'ab-acct-close', () => this.close());
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close account settings');
    closeBtn.textContent = '×';

    this.form = el('form', 'ab-acct-form', null, this.panel);
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.save();
    });

    // Username section (clean full-width input, no random button)
    const nameField = el('label', 'ab-acct-section', null, this.form);
    const nameHead = el('div', 'ab-acct-label-row', null, nameField);
    el('span', 'lbl', 'USERNAME', nameHead);
    this.countEl = el('span', 'ab-acct-count', '', nameHead);

    this.nameInput = el('input', 'ab-acct-input', null, nameField);
    this.nameInput.type = 'text';
    this.nameInput.maxLength = NAME_MAX;
    this.nameInput.autocomplete = 'nickname';
    this.nameInput.spellcheck = false;
    this.nameInput.placeholder = 'Enter your username';
    this.nameInput.setAttribute('aria-label', 'Username');
    this.nameInput.addEventListener('input', () => {
      this._draftName = this.nameInput.value;
      this.msg = '';
      this.msgKind = '';
      this._syncView();
    });
    this.nameInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') this.close();
    });
    el('span', 'ab-acct-hint', '2–18 characters · Shown above your character and in multiplayer rooms', nameField);

    // Class / Appearance section
    const clsField = el('div', 'ab-acct-section', null, this.form);
    el('span', 'lbl', 'CLASS / APPEARANCE', clsField);
    this.classGrid = el('div', 'ab-acct-classes', null, clsField);
    this.classButtons = new Map();
    for (const c of PROFILE_CLASSES) {
      const b = button(this.classGrid, 'ab-acct-cls-btn', () => {
        this._draftClass = c.id;
        this.msg = '';
        this.msgKind = '';
        this._syncView();
      });
      b.type = 'button';
      const head = el('div', 'head', null, b);
      el('span', 'name', c.name.toUpperCase(), head);
      el('span', 'tag', c.tag, head);
      el('div', 'desc', c.desc, b);
      this.classButtons.set(c.id, b);
    }

    // Preferences section (Quality, Sound, Name Tag)
    const prefs = el('div', 'ab-acct-section', null, this.form);
    el('span', 'lbl', 'PREFERENCES', prefs);
    const prefBox = el('div', 'ab-acct-prefs', null, prefs);

    // Graphics Quality row
    const qRow = el('div', 'ab-acct-pref-row', null, prefBox);
    el('span', 'k', 'Graphics Quality', qRow);
    const qSeg = el('div', 'ab-acct-seg', null, qRow);
    this.qualityButtons = [];
    const qCount = Math.min(CONFIG.quality.length, QUALITY_LABELS.length);
    for (let i = 0; i < qCount; i++) {
      const b = button(qSeg, 'ab-acct-seg-btn', () => {
        this._draftQuality = i;
        if (typeof this.game.setQuality === 'function') {
          try { this.game.setQuality(i); } catch { /* ignore */ }
        } else if (this.game.settings) {
          this.game.settings.quality = i;
          try { this.game.applyQuality?.(); } catch { /* ignore */ }
        }
        this._syncView();
      });
      b.type = 'button';
      b.textContent = QUALITY_LABELS[i];
      this.qualityButtons.push(b);
    }

    // Sound row
    const sRow = el('div', 'ab-acct-pref-row', null, prefBox);
    el('span', 'k', 'Audio', sRow);
    const sSeg = el('div', 'ab-acct-seg', null, sRow);
    this.soundOnBtn = button(sSeg, 'ab-acct-seg-btn', () => {
      this._draftMuted = false;
      if (this.game.audio?.muted) {
        try { this.game.audio.toggleMute?.(); } catch { /* ignore */ }
      }
      this._syncView();
    });
    this.soundOnBtn.type = 'button';
    this.soundOnBtn.textContent = 'ON';
    this.soundOffBtn = button(sSeg, 'ab-acct-seg-btn', () => {
      this._draftMuted = true;
      if (this.game.audio && !this.game.audio.muted) {
        try { this.game.audio.toggleMute?.(); } catch { /* ignore */ }
      }
      this._syncView();
    });
    this.soundOffBtn.type = 'button';
    this.soundOffBtn.textContent = 'MUTED';

    // Overhead Name Tag row
    const tRow = el('div', 'ab-acct-pref-row', null, prefBox);
    el('span', 'k', 'Overhead Name Tag', tRow);
    const tSeg = el('div', 'ab-acct-seg', null, tRow);
    this.tagOnBtn = button(tSeg, 'ab-acct-seg-btn', () => {
      this._draftShowTag = true;
      saveShowNameTag(true);
      if (this.game.settings) this.game.settings.showNameTag = true;
      this._syncView();
    });
    this.tagOnBtn.type = 'button';
    this.tagOnBtn.textContent = 'SHOW';
    this.tagOffBtn = button(tSeg, 'ab-acct-seg-btn', () => {
      this._draftShowTag = false;
      saveShowNameTag(false);
      if (this.game.settings) this.game.settings.showNameTag = false;
      this._syncView();
    });
    this.tagOffBtn.type = 'button';
    this.tagOffBtn.textContent = 'HIDE';

    // Footer: compact preview/status on left, Cancel + Save on right
    const foot = el('div', 'ab-acct-foot', null, this.form);
    this.statusEl = el('div', 'ab-acct-status', '', foot);

    const acts = el('div', 'ab-acct-acts', null, foot);
    const cancelBtn = button(acts, 'ab-acct-btn', () => this.close());
    cancelBtn.type = 'button';
    cancelBtn.textContent = 'CANCEL';

    const saveBtn = el('button', 'ab-acct-btn primary', 'SAVE CHANGES', acts);
    saveBtn.type = 'submit';

    this._unsub = game.mp?.onProfileChange?.(() => {
      if (!this.on) return;
      this._syncView();
    });

    this._bindKeys();
  }

  open() {
    this._draftName = this.game.mp?.playerName ?? this.game.player?.name ?? 'Wanderer';
    this._draftClass = this.game.mp?.charClass ?? this.game.heroLook ?? 'wizard';
    this._draftShowTag = this.game.settings?.showNameTag !== undefined
      ? Boolean(this.game.settings.showNameTag)
      : loadShowNameTag();
    this._draftQuality = Number.isInteger(this.game.settings?.quality)
      ? this.game.settings.quality
      : CONFIG.defaultQuality;
    this._draftMuted = Boolean(this.game.audio?.muted);
    this.msg = '';
    this.msgKind = '';
    this.nameInput.value = this._draftName;
    this.on = true;
    this.root.classList.add('on');
    this.game.hud?.pauseUi?.root?.classList.add('acct');
    this._syncInputLock();
    this._syncView();
    setTimeout(() => {
      if (this.on) {
        this.nameInput.focus();
        this.nameInput.select?.();
      }
    }, 0);
  }

  close() {
    if (!this.on) return;
    this.on = false;
    this.root.classList.remove('on');
    this.game.hud?.pauseUi?.root?.classList.remove('acct');
    this.nameInput.blur();
    this._syncInputLock();
  }

  save() {
    const check = validateProfileName(this._draftName);
    if (!check.ok) {
      this.msg = check.error;
      this.msgKind = 'err';
      this._syncView();
      this.nameInput.focus();
      return false;
    }
    this._draftName = check.name;
    this.nameInput.value = check.name;
    this.game.mp?.setPlayerName?.(check.name);
    this.game.mp?.setClass?.(this._draftClass);
    saveShowNameTag(this._draftShowTag);
    if (this.game.settings) this.game.settings.showNameTag = this._draftShowTag;
    if (this.game.player) this.game.player.name = check.name;
    this.msg = 'Saved';
    this.msgKind = 'ok';
    this._syncView();
    this.game.hud?.lobbyUi?.render?.();
    this.game.hud?.pauseUi?.refresh?.();
    return true;
  }

  _syncView() {
    const clean = this._draftName.trim() || 'Wanderer';
    const tag = CLASS_TAG[this._draftClass] ?? 'WND';
    this.tagEl.textContent = tag;
    this.countEl.textContent = `${this._draftName.trim().length} / ${NAME_MAX}`;

    for (const [id, b] of this.classButtons) {
      b.classList.toggle('on', id === this._draftClass);
      b.setAttribute('aria-pressed', id === this._draftClass ? 'true' : 'false');
    }
    this.qualityButtons.forEach((b, i) => {
      b.classList.toggle('on', i === this._draftQuality);
      b.setAttribute('aria-pressed', i === this._draftQuality ? 'true' : 'false');
    });
    this.soundOnBtn.classList.toggle('on', !this._draftMuted);
    this.soundOffBtn.classList.toggle('on', this._draftMuted);
    this.tagOnBtn.classList.toggle('on', this._draftShowTag);
    this.tagOffBtn.classList.toggle('on', !this._draftShowTag);

    if (this.msg) {
      this.statusEl.textContent = this.msg;
      this.statusEl.className = `ab-acct-status ${this.msgKind}`;
    } else {
      this.statusEl.textContent = `${tag} · ${clean}`;
      this.statusEl.className = 'ab-acct-status preview';
    }
  }

  _syncInputLock() {
    const blocked = this.on || Boolean(this.game.hud?.lobbyUi?.on) || Boolean(this.game.hud?.lobbyUi?.chatOpen);
    if (this.game.input) {
      this.game.input.enabled = !blocked;
    }
  }

  _bindKeys() {
    addEventListener('keydown', (e) => {
      if (this.on && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      }
    });
  }
}
