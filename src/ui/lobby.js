// Atmospheric ASCII multiplayer lobby + in-realm chat/emote overlay (ADR-142).
//
// No framework, no default browser widgets: every control is a styled monospace button or a dark
// bordered input, matching the title/pause screens. Network work happens only after a button is
// pressed (Solo never connects).

import { el, button, flashClass } from './dom.js';
import {
  LOBBY_LEVELS, LOBBY_CLASSES, MODES, EMOTES,
  PUBLIC_ROOM, makeRoomCode, normalizeRoomCode, inviteUrl,
} from '../net/session.js';

const NAME_KEY = 'avadra.mp.name';
const DEFAULT_NAME = 'Moonlit Wanderer';
const MODE_INFO = {
  coop: { label: 'CO-OP EXPLORATION', desc: 'Friendly fire off. Shared world and discovery.' },
  duel: { label: 'WIZARD DUELS (PvP)', desc: 'Friendly fire on. Duels, wins and bonfire respawns.' },
  raid: { label: 'BOSS RAID', desc: 'Host-authoritative co-op boss fight.' },
};
const CLASS_INFO = {
  wizard: { label: 'Wizard', kind: 'SPELLCASTER', glyph: '*', desc: 'Free-cast wand bolts and Arcane Wave.' },
  witch: { label: 'Witch', kind: 'SPELLCASTER', glyph: '+', desc: 'Free-cast wand bolts and Arcane Wave.' },
  knight: { label: 'Knight', kind: 'SWORD-FIGHTER', glyph: '=', desc: 'Armoured blade combos and guard.' },
  grim: { label: 'Grim', kind: 'SWORD-FIGHTER', glyph: 'x', desc: 'Reaper scythe sweeps and guard.' },
};
const CLASS_ORDER = ['wizard', 'witch', 'knight', 'grim'];

export class Lobby {
  /** @param {object} game @param {HTMLElement} parent @param {object} [opts] */
  constructor(game, parent, opts = {}) {
    this.game = game;
    this.session = opts.session ?? game.net ?? null;
    this.open_ = false;
    this.tab = 'create';
    this.busy = false;
    this.stage = false;
    this.dismissed = false;
    this.draft = {
      levelId: LOBBY_LEVELS.some((l) => l.id === game.level?.id) ? game.level.id : 'i++',
      mode: 'coop',
      maxUsers: 4,
      password: '',
      code: makeRoomCode(),
    };
    this.chatOpen = false;
    this.chatLines = [];
    this.chatIdle = 0;
    this.name = this._loadName();

    this.root = el('div', 'ab-lobby', null, parent);
    this.root.dataset.tab = this.tab;
    this._build();
    this._buildOverlay(parent);
    this._bindSession();
    this._bindKeys();
    this._paint();
  }

  _loadName() {
    try {
      const saved = globalThis.localStorage?.getItem?.(NAME_KEY);
      if (saved && String(saved).trim()) return String(saved).trim().slice(0, 20);
    } catch { /* private mode */ }
    return DEFAULT_NAME;
  }

  _saveName() {
    try { globalThis.localStorage?.setItem?.(NAME_KEY, this.name); } catch { /* ignore */ }
  }

  // ---------------------------------------------------------------- DOM
  _build() {
    const root = this.root;
    const panel = el('div', 'ab-lobby-panel ab-panel', null, root);
    const head = el('div', 'ab-lobby-head', null, panel);
    const title = el('div', 'ab-lobby-title', null, head);
    el('span', 'mark', '◆', title);
    el('span', 't', 'MULTIPLAYER', title);
    el('span', 'mark', '◆', title);
    this.closeBtn = button(head, 'ab-lobby-x', () => this.close());
    this.closeBtn.textContent = 'ESC';

    this.hub = el('div', 'ab-lobby-hub', null, panel);
    this.tabsEl = el('div', 'ab-lobby-tabs', null, this.hub);
    this.tabButtons = new Map();
    for (const [id, label] of [['create', 'CREATE REALM'], ['join', 'JOIN BY CODE'], ['public', 'PUBLIC REALM']]) {
      const b = button(this.tabsEl, id === this.tab ? 'on' : '', () => {
        this.tab = id;
        this._paint();
      });
      b.dataset.tab = id;
      el('span', '', label, b);
      this.tabButtons.set(id, b);
    }
    this.tabBody = el('div', 'ab-lobby-body', null, this.hub);

    // create tab
    this.createPane = el('div', 'ab-lobby-pane', null, this.tabBody);
    el('div', 'ab-lobby-label', 'REALM / MAP', this.createPane);
    this.levelRow = el('div', 'ab-lobby-pills', null, this.createPane);
    this.levelButtons = new Map();
    for (const L of LOBBY_LEVELS) {
      const b = button(this.levelRow, '', () => {
        this.draft.levelId = L.id;
        this._paint();
      });
      b.dataset.level = L.id;
      b.textContent = L.name.toUpperCase();
      this.levelButtons.set(L.id, b);
    }
    el('div', 'ab-lobby-label', 'MODE', this.createPane);
    this.modeRow = el('div', 'ab-lobby-pills', null, this.createPane);
    this.modeButtons = new Map();
    for (const m of MODES) {
      const b = button(this.modeRow, '', () => {
        this.draft.mode = m;
        this._paint();
      });
      b.dataset.mode = m;
      b.textContent = MODE_INFO[m].label;
      this.modeButtons.set(m, b);
    }
    this.modeDesc = el('div', 'ab-lobby-desc', '', this.createPane);
    const row = el('div', 'ab-lobby-row', null, this.createPane);
    const maxWrap = el('div', 'ab-lobby-col', null, row);
    el('div', 'ab-lobby-label', 'MAX PLAYERS', maxWrap);
    this.maxRow = el('div', 'ab-lobby-pills small', null, maxWrap);
    this.maxButtons = new Map();
    for (let n = 2; n <= 8; n++) {
      const b = button(this.maxRow, '', () => { this.draft.maxUsers = n; this._paint(); });
      b.dataset.max = String(n);
      b.textContent = String(n);
      this.maxButtons.set(n, b);
    }
    const pwWrap = el('div', 'ab-lobby-col', null, row);
    el('div', 'ab-lobby-label', 'ROOM PASSWORD (OPTIONAL)', pwWrap);
    this.createPassword = el('input', 'ab-lobby-input', null, pwWrap);
    this.createPassword.type = 'password';
    this.createPassword.maxLength = 32;
    this.createPassword.placeholder = 'leave empty for open';
    this.createPassword.autocomplete = 'off';
    this.createPassword.addEventListener('input', () => { this.draft.password = String(this.createPassword.value || ''); });

    this.createBtn = button(this.createPane, 'primary ab-lobby-go', () => this._create());
    this.createBtn.textContent = 'OPEN REALM';

    // join tab
    this.joinPane = el('div', 'ab-lobby-pane', null, this.tabBody);
    el('div', 'ab-lobby-label', '4-LETTER ROOM CODE', this.joinPane);
    this.joinCode = el('input', 'ab-lobby-input code', null, this.joinPane);
    this.joinCode.type = 'text';
    this.joinCode.maxLength = 4;
    this.joinCode.autocomplete = 'off';
    this.joinCode.spellcheck = false;
    this.joinCode.placeholder = 'K7M2';
    this.joinCode.addEventListener('input', () => {
      const clean = normalizeRoomCode(this.joinCode.value).slice(0, 4);
      if (clean !== this.joinCode.value) this.joinCode.value = clean;
    });
    el('div', 'ab-lobby-label', 'PASSWORD (IF LOCKED)', this.joinPane);
    this.joinPassword = el('input', 'ab-lobby-input', null, this.joinPane);
    this.joinPassword.type = 'password';
    this.joinPassword.maxLength = 32;
    this.joinPassword.autocomplete = 'off';
    this.joinPassword.placeholder = 'optional';
    this.joinBtn = button(this.joinPane, 'primary ab-lobby-go', () => this._join());
    this.joinBtn.textContent = 'JOIN REALM';
    el('div', 'ab-lobby-desc', 'Paste an invite link or type the 4 letters your host shared. Confusing letters O / 0 and I / 1 are never used in codes.', this.joinPane);

    // public tab
    this.publicPane = el('div', 'ab-lobby-pane', null, this.tabBody);
    el('div', 'ab-lobby-label', 'OPEN PORTAL', this.publicPane);
    el('div', 'ab-lobby-desc', `Drop into the shared ${PUBLIC_ROOM} realm on i++ Pilgrimage. Meet other wanderers and explore together. No code, no password.`, this.publicPane);
    this.publicBtn = button(this.publicPane, 'primary ab-lobby-go', () => this._public());
    this.publicBtn.textContent = 'JOIN PUBLIC i++ REALM';

    this.statusEl = el('div', 'ab-lobby-status', '', panel);

    // staging panel
    this.stagePane = el('div', 'ab-lobby-stage', null, panel);
    const stHead = el('div', 'ab-lobby-stage-head', null, this.stagePane);
    this.codeLabel = el('div', 'ab-lobby-code', '', stHead);
    this.copyBtn = button(stHead, 'ab-lobby-copy', () => this._copyInvite());
    this.copyBtn.textContent = 'COPY INVITE LINK';
    this.roomMeta = el('div', 'ab-lobby-meta', '', this.stagePane);

    const nameRow = el('div', 'ab-lobby-row', null, this.stagePane);
    const nameCol = el('div', 'ab-lobby-col', null, nameRow);
    el('div', 'ab-lobby-label', 'YOUR NAME', nameCol);
    this.nameInput = el('input', 'ab-lobby-input', null, nameCol);
    this.nameInput.type = 'text';
    this.nameInput.maxLength = 20;
    this.nameInput.autocomplete = 'off';
    this.nameInput.value = this.name;
    this.nameInput.addEventListener('input', () => {
      this.name = String(this.nameInput.value || '').slice(0, 20);
      this.session?.setName?.(this.name);
      this._saveName();
      this._paintRoster();
    });

    el('div', 'ab-lobby-label', 'CLASS', this.stagePane);
    this.classRow = el('div', 'ab-lobby-classes', null, this.stagePane);
    this.classButtons = new Map();
    for (const id of CLASS_ORDER) {
      const info = CLASS_INFO[id];
      const b = button(this.classRow, `ab-lobby-class ${id}`, () => {
        this.session?.setClass?.(id);
        this._paint();
      });
      b.dataset.class = id;
      const g = el('span', 'glyph', info.glyph, b);
      g.setAttribute('aria-hidden', 'true');
      el('span', 'name', info.label.toUpperCase(), b);
      el('span', 'kind', info.kind, b);
      this.classButtons.set(id, b);
    }
    this.classDesc = el('div', 'ab-lobby-desc', '', this.stagePane);

    const rosterHead = el('div', 'ab-lobby-rosterhead', null, this.stagePane);
    el('span', '', 'WANDERERS', rosterHead);
    this.rosterCount = el('span', 'count', '', rosterHead);
    this.rosterEl = el('div', 'ab-lobby-roster', null, this.stagePane);

    this.hostCtrl = el('div', 'ab-lobby-host', null, this.stagePane);
    el('div', 'ab-lobby-label', 'HOST CONTROLS', this.hostCtrl);
    this.stageLevelRow = el('div', 'ab-lobby-pills', null, this.hostCtrl);
    this.stageLevelButtons = new Map();
    for (const L of LOBBY_LEVELS) {
      const b = button(this.stageLevelRow, '', () => {
        this.session?.setRoomSettings?.({ levelId: L.id });
        this._paint();
      });
      b.dataset.level = L.id;
      b.textContent = L.name.toUpperCase();
      this.stageLevelButtons.set(L.id, b);
    }
    this.stageModeRow = el('div', 'ab-lobby-pills', null, this.hostCtrl);
    this.stageModeButtons = new Map();
    for (const m of MODES) {
      const b = button(this.stageModeRow, '', () => {
        this.session?.setRoomSettings?.({ mode: m });
        this._paint();
      });
      b.dataset.mode = m;
      b.textContent = MODE_INFO[m].label;
      this.stageModeButtons.set(m, b);
    }
    this.stageWarn = el('div', 'ab-lobby-desc', 'Late arrivals drop straight into the live realm.', this.hostCtrl);

    const foot = el('div', 'ab-lobby-foot', null, this.stagePane);
    this.readyBtn = button(foot, '', () => {
      const cur = !!this.session?.profile?.ready;
      this.session?.setReady?.(!cur);
      this._paint();
    });
    this.readyBtn.textContent = '[ READY ]';
    this.leaveBtn = button(foot, '', () => this._leave());
    this.leaveBtn.textContent = 'LEAVE';
    this.startBtn = button(foot, 'primary ab-lobby-start', () => this._start());
    this.startBtn.textContent = 'ENTER REALM';
  }

  _buildOverlay(parent) {
    // In-realm chat feed + quick emotes (hidden until the session connects)
    this.overlay = el('div', 'ab-mp-overlay', null, parent);
    this.emoteBar = el('div', 'ab-mp-emotes', null, this.overlay);
    for (const e of EMOTES) {
      const b = button(this.emoteBar, 'ab-mp-emote-btn', () => this.session?.sendEmote?.(e.id));
      b.dataset.emote = e.id;
      b.textContent = `${e.glyph} ${e.label}`;
    }
    this.chatToggle = button(this.overlay, 'ab-mp-chat-toggle', () => this._toggleChat(true));
    this.chatToggle.textContent = 'CHAT [Enter]';
    this.feedEl = el('div', 'ab-mp-feed', null, this.overlay);
    this.chatForm = el('div', 'ab-mp-chat', null, this.overlay);
    this.chatInput = el('input', 'ab-mp-chat-input', null, this.chatForm);
    this.chatInput.type = 'text';
    this.chatInput.maxLength = 120;
    this.chatInput.placeholder = 'say something…';
    this.chatInput.autocomplete = 'off';
    this.chatSend = button(this.chatForm, 'ab-mp-chat-send', () => this._sendChat());
    this.chatSend.textContent = 'SEND';
    this.chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault?.(); this._sendChat(); }
      else if (e.key === 'Escape') { e.preventDefault?.(); this._toggleChat(false); }
    });
  }

  _bindKeys() {
    if (typeof globalThis.addEventListener !== 'function') return;
    this._keyFn = (e) => {
      const s = this.session;
      if (!s?.connected) return;
      const tag = String(e.target?.tagName ?? '').toUpperCase();
      const typing = tag === 'INPUT' || tag === 'TEXTAREA';
      if (e.key === 'Escape' && this.open_) { this.close(); return; }
      if (e.key === 'Escape' && this.chatOpen) { this._toggleChat(false); return; }
      if (e.key === 'Enter' && !typing && s.status === 'playing') {
        e.preventDefault?.();
        this._toggleChat(true);
      }
    };
    addEventListener('keydown', this._keyFn);
  }

  _bindSession() {
    const s = this.session;
    if (!s?.on) return;
    s.on('status', (st) => {
      this._paintStatus(st);
      if (st.status === 'lobby' || st.status === 'connecting') {
        if (s.connected) {
          // URL auto-join can land here while the lobby is still closed on the title screen
          if (!this.open_ && !this.dismissed && st.status === 'lobby') this.open();
          this._showStage();
        }
      }
      if (st.status === 'error') {
        this.busy = false;
        this._paint();
      }
    });
    s.on('room', () => { if (s.connected && this.open_) this._showStage(); this._paint(); });
    s.on('roster', () => this._paintRoster());
    s.on('chat', (m) => this._pushChat(m));
    s.on('duel', (d) => {
      const who = d.localLost ? 'defeated' : 'victory';
      this._pushSystem(`Duel ${who}${d.localLost ? '' : ''} — wins ${d.wins} · losses ${d.losses}`);
    });
    s.on('disconnected', () => {
      this.stage = false;
      this.overlay.classList.remove('on');
      this.root.classList.remove('on');
      this.busy = false;
      this._paint();
    });
  }

  _paintStatus(st) {
    if (!this.statusEl) return;
    const hint = st.hint ?? st.error ?? '';
    this.statusEl.textContent = hint;
    this.statusEl.classList.toggle('err', st.status === 'error');
    if (st.status === 'error') this.busy = false;
    if (st.status === 'playing') this.overlay.classList.add('on');
  }

  _showStage() {
    this.stage = true;
    this.root.classList.add('stage');
    this._paint();
  }

  _paint() {
    const s = this.session;
    const connected = !!s?.connected;
    const tab = this.tab;
    this.root.dataset.tab = tab;
    this.root.classList.toggle('stage', this.stage && connected);
    this.hub.style.display = this.stage && connected ? 'none' : '';
    this.stagePane.style.display = this.stage && connected ? '' : 'none';
    for (const [id, b] of this.tabButtons ?? []) b.classList.toggle('on', id === tab);
    if (this.createPane) this.createPane.style.display = tab === 'create' ? '' : 'none';
    if (this.joinPane) this.joinPane.style.display = tab === 'join' ? '' : 'none';
    if (this.publicPane) this.publicPane.style.display = tab === 'public' ? '' : 'none';
    for (const [id, b] of this.levelButtons) b.classList.toggle('on', id === this.draft.levelId);
    for (const [id, b] of this.modeButtons) b.classList.toggle('on', id === this.draft.mode);
    for (const [n, b] of this.maxButtons) b.classList.toggle('on', n === this.draft.maxUsers);
    if (this.modeDesc) this.modeDesc.textContent = MODE_INFO[this.draft.mode]?.desc ?? '';
    this.createBtn.disabled = !!this.busy;
    this.joinBtn.disabled = !!this.busy;
    this.publicBtn.disabled = !!this.busy;
    this.createBtn.textContent = this.busy && this.pendingAction === 'create' ? 'SUMMONING PORTAL…' : 'OPEN REALM';
    this.joinBtn.textContent = this.busy && this.pendingAction === 'join' ? 'SUMMONING PORTAL…' : 'JOIN REALM';
    this.publicBtn.textContent = this.busy && this.pendingAction === 'public' ? 'SUMMONING PORTAL…' : 'JOIN PUBLIC i++ REALM';
    if (!connected || !this.stage) return;
    const code = s.roomCode ?? this.draft.code;
    this.codeLabel.textContent = `ROOM ${code}`;
    const everyone = s._rosterArray ? s._rosterArray() : [...(s.roster?.values?.() ?? [])];
    const info = (s.levelId ?? 'i++');
    const mode = s.mode ?? 'coop';
    this.roomMeta.textContent = `${LOBBY_LEVELS.find((l) => l.id === info)?.name ?? info} · ${MODE_INFO[mode]?.label ?? mode} · ${everyone.length}/${s.maxUsers ?? 4} · ${s.locked ? 'LOCKED' : 'OPEN'}`;
    for (const [id, b] of this.stageLevelButtons) {
      b.classList.toggle('on', id === info);
      b.disabled = !s.isHost;
    }
    for (const [id, b] of this.stageModeButtons) {
      b.classList.toggle('on', id === mode);
      b.disabled = !s.isHost;
    }
    for (const [id, b] of this.classButtons) b.classList.toggle('on', s.profile?.charClass === id);
    const cls = s.profile?.charClass ?? 'wizard';
    this.classDesc.textContent = CLASS_INFO[cls]?.desc ?? '';
    this.hostCtrl.style.display = s.isHost ? '' : 'none';
    this.startBtn.style.display = s.isHost ? '' : 'none';
    this.readyBtn.style.display = s.isHost ? 'none' : '';
    this.readyBtn.textContent = s.profile?.ready ? '[ READY ✓ ]' : '[ READY ]';
    this.startBtn.disabled = !s.isHost;
    this._paintRoster();
  }

  _paintRoster() {
    if (!this.rosterEl) return;
    const s = this.session;
    if (!s) return;
    const roster = s._rosterArray ? s._rosterArray() : [...(s.roster?.values?.() ?? [])];
    this.rosterEl.textContent = '';
    this.rosterCount.textContent = `${roster.length}/${s.maxUsers ?? 4}`;
    const sorted = roster.slice().sort((a, b) => (Number(b.host) - Number(a.host)) || String(a.name).localeCompare(String(b.name)));
    for (const r of sorted) {
      const row = el('div', `ab-lobby-player${r.host ? ' host' : ''}${r.connected === false ? ' off' : ''}`, null, this.rosterEl);
      el('span', 'dot', '●', row);
      el('span', 'crown', r.host ? '♛' : ' ', row);
      el('span', 'pname', r.name || 'Wanderer', row);
      el('span', `pclass ${r.charClass}`, (CLASS_INFO[r.charClass]?.label ?? r.charClass).toUpperCase(), row);
      el('span', `pready${r.ready ? ' on' : ''}`, r.ready ? '[READY]' : '[WAITING]', row);
    }
    if (!roster.length) el('div', 'ab-lobby-empty', 'No wanderers yet…', this.rosterEl);
  }

  // ---------------------------------------------------------------- actions
  async _create() {
    const s = this.session;
    if (!s || this.busy) return;
    this.busy = true;
    this.pendingAction = 'create';
    s._pendingHint = 'Summoning portal…';
    this._paint();
    try {
      const code = normalizeRoomCode(this.draft.code) || makeRoomCode();
      await s.createRealm({
        levelId: this.draft.levelId, mode: this.draft.mode, maxUsers: this.draft.maxUsers,
        password: this.draft.password, code,
      });
      // reserve the code across host reloads, and keep a fresh one next time
      this.draft.code = makeRoomCode();
    } catch (err) {
      s._pendingHint = err?.message || 'The portal would not open';
      s._setStatus?.('error', s._pendingHint);
    } finally {
      this.busy = false;
      this.pendingAction = null;
      this._paint();
    }
  }

  async _join() {
    const s = this.session;
    if (!s || this.busy) return;
    const code = normalizeRoomCode(this.joinCode?.value);
    if (!code) {
      this._setLocalError('Enter a 4-letter room code');
      return;
    }
    this.busy = true;
    this.pendingAction = 'join';
    s._pendingHint = 'Summoning portal…';
    this._paintStatus({ status: 'connecting', hint: s._pendingHint });
    this._paint();
    try {
      await s.joinRealm({ code, password: String(this.joinPassword?.value || ''), name: this.name });
    } catch (err) {
      const msg = err?.message === 'bad room code' ? 'Enter a 4-letter room code' : (err?.message || 'Could not join');
      this._setLocalError(msg);
      s._pendingHint = msg;
    } finally {
      this.busy = false;
      this.pendingAction = null;
      this._paint();
    }
  }

  async _public() {
    const s = this.session;
    if (!s || this.busy) return;
    this.busy = true;
    this.pendingAction = 'public';
    s._pendingHint = 'Summoning portal…';
    this._paintStatus({ status: 'connecting', hint: s._pendingHint });
    this._paint();
    try {
      await s.joinPublic({ name: this.name, charClass: s.profile?.charClass });
      // the first tab in the public realm opens it and launches; others sync from the host
      setTimeout(() => {
        if (!s.connected || s.roomCode !== PUBLIC_ROOM) return;
        if (s.isHost && !s.started) {
          s.setRoomSettings?.({ levelId: 'i++', mode: 'coop', maxUsers: 8 });
          s.startRealm?.();
        }
      }, 650);
    } catch (err) {
      this._setLocalError(err?.message || 'Could not join the public realm');
    } finally {
      this.busy = false;
      this.pendingAction = null;
      this._paint();
    }
  }

  _setLocalError(msg) {
    this.statusEl.textContent = msg;
    this.statusEl.classList.add('err');
    this.busy = false;
    this._paint();
    this.statusEl.textContent = msg;
    this.statusEl.classList.add('err');
  }

  _start() {
    const s = this.session;
    if (!s?.isHost) return;
    s.setName?.(this.name);
    s._saveResume?.({
      role: 'host', code: s.roomCode, password: s.roomPassword,
      levelId: s.levelId, mode: s.mode, maxUsers: s.maxUsers,
    });
    // room settings may have changed while staging
    s.setRoomSettings?.({ levelId: s.levelId, mode: s.mode, maxUsers: s.maxUsers });
    s.startRealm?.();
  }

  async _leave() {
    const s = this.session;
    this.stage = false;
    this.overlay.classList.remove('on');
    this.root.classList.remove('on');
    this._paint();
    if (s?.connected) await s.disconnect?.();
    s?.setStatus?.('idle');
    s && (s.status = 'idle');
    this._paint();
  }

  async _copyInvite() {
    const s = this.session;
    if (!s?.roomCode) return;
    const url = inviteUrl(s.roomCode, s.levelId, globalThis.location?.href);
    try {
      await globalThis.navigator?.clipboard?.writeText?.(url);
      this.copyBtn.textContent = 'LINK COPIED ✓';
    } catch {
      // clipboard unavailable (headless / insecure): show the link in the status line
      this.statusEl.textContent = url;
      this.copyBtn.textContent = 'INVITE LINK BELOW';
    }
    setTimeout(() => { if (this.copyBtn) this.copyBtn.textContent = 'COPY INVITE LINK'; }, 1600);
  }

  // ---------------------------------------------------------------- lobby open/close
  open(force = true) {
    this.open_ = force;
    if (this.open_) { this.dismissed = false; this.overlay?.classList.remove('on'); }
    this.root.classList.toggle('on', this.open_);
    if (this.open_) {
      this.game.input && (this.game.input.enabled = false);
      this._paint();
    } else if (this.session?.status !== 'lobby' && this.session?.status !== 'connecting') {
      this.game.input && (this.game.input.enabled = true);
    }
    return this.open_;
  }

  close() {
    if (!this.open_) return;
    this.dismissed = true;
    this.open(false);
    this.game.input && (this.game.input.enabled = true);
    if (this.game.state === 'title') this.game.hud?.titleUi?.show?.();
  }

  // ---------------------------------------------------------------- chat/emotes
  _toggleChat(open) {
    this.chatOpen = !!open;
    this.overlay.classList.toggle('chat', this.chatOpen);
    if (this.chatOpen) {
      this.chatInput?.focus?.();
      this.chatIdle = 0;
    } else {
      this.chatInput?.blur?.();
    }
  }

  _sendChat() {
    const text = String(this.chatInput?.value ?? '').trim();
    if (!text) { this._toggleChat(false); return; }
    this.session?.sendChat?.(text);
    this.chatInput.value = '';
    this._toggleChat(false);
  }

  _pushChat(m) {
    const line = `${m.name}: ${m.text}`;
    this.chatLines.push(line);
    if (this.chatLines.length > 6) this.chatLines.shift();
    this._paintFeed();
    this.chatIdle = 0;
    this.feedEl?.classList.add('show');
    flashClass(this.feedEl, 'flash');
  }

  _pushSystem(text) {
    this.chatLines.push(`— ${text}`);
    if (this.chatLines.length > 6) this.chatLines.shift();
    this._paintFeed();
    this.chatIdle = 0;
    this.feedEl?.classList.add('show');
  }

  _paintFeed() {
    if (!this.feedEl) return;
    this.feedEl.textContent = '';
    for (const line of this.chatLines) {
      const row = el('div', 'ab-mp-line', null, this.feedEl);
      row.textContent = line;
    }
  }

  update(dt) {
    if (!this.session?.connected) return;
    this.chatIdle += Number.isFinite(dt) ? dt : 0;
    if (!this.chatOpen && this.chatIdle > 7) this.feedEl?.classList.remove('show');
  }

  destroy() {
    if (this._keyFn && typeof globalThis.removeEventListener === 'function') removeEventListener('keydown', this._keyFn);
    this.root?.remove?.();
    this.overlay?.remove?.();
  }
}

export { CLASS_INFO, MODE_INFO, DEFAULT_NAME };
