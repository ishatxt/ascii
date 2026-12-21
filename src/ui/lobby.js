// Native AVADRA Multiplayer Lobby, Staging Room, Chat Bar, Owl Post Letter Popup & PvP Scoreboard.
// Uses safe DOM builders (el/textContent) exclusively — zero innerHTML with user-supplied text.
import { button, el } from './dom.js';
import { CLASS_TAG, NAME_MAX, PROFILE_CLASSES } from '../net/profile.js';
import { getDefaultServerUrl } from '../net/client.js';

const REALMS = [
  { id: 'i++', name: 'I++' },
  { id: 'field', name: 'Field' },
  { id: 'cinderwood', name: 'Cinderwood' },
  { id: 'ashfall', name: 'Ashfall' },
  { id: 'starless', name: 'Starless' },
];

const CLASSES = PROFILE_CLASSES;

export class LobbyUi {
  constructor(game, parent) {
    this.game = game;
    this.root = el('div', 'ab-mp-wrap', null, parent);
    this.on = false; // true when modal lobby is open
    this.inMatch = false;
    this.chatOpen = false;
    this.boardOpen = false;
    this.tab = 'create'; // create | join | public | staging
    this.serverOpen = false;
    this.copyFlash = '';
    this.localSpeech = '';
    this.localSpeechT = 0;
    this.selectedRecipient = ''; // '' = broadcast
    this._createState = {
      level: game.level?.id && REALMS.some((r) => r.id === game.level.id) ? game.level.id : 'i++',
      mode: 'pvp',
      maxPlayers: 6,
      isPublic: true,
      password: '',
    };
    this._joinState = { code: '', password: '' };
    this._chatFadeT = 0;
    this._pendingNameInput = null;

    this._buildModal();
    this._buildInGameHud();
    this._bindKeys();
    this.mp?.onProfileChange?.(() => {
      if (this.on && document.activeElement !== this._pendingNameInput) this.render();
    });
  }

  get mp() {
    return this.game.mp;
  }

  // ------------------------------------------------------------------ public API
  openLobby(initialTab = 'create', prefillCode = '') {
    this.on = true;
    this.tab = this.mp?.inRoom ? 'staging' : initialTab;
    if (prefillCode) this._joinState.code = String(prefillCode).toUpperCase().slice(0, 4);
    this.modal.classList.add('on');
    this._syncInputLock();
    this.mp?.connect?.();
    if (this.tab === 'public') this.mp?.requestPublicRooms?.();
    this.render();
  }

  closeLobby() {
    this.on = false;
    this.modal.classList.remove('on');
    this._syncInputLock();
  }

  showStaging() {
    this.on = true;
    this.tab = 'staging';
    this.modal.classList.add('on');
    this._syncInputLock();
    this.render();
  }

  setInMatch(on) {
    this.inMatch = Boolean(on);
    this.inGame.classList.toggle('on', this.inMatch);
    if (!this.inMatch) {
      this.chatOpen = false;
      this.boardOpen = false;
      this.chatBox.classList.remove('open');
      this.board.classList.remove('on');
      this.letterBox.textContent = '';
      this.respawnEl.classList.remove('on');
    }
    this._syncInputLock();
    this.renderScoreboard();
  }

  openChat(prefillRecipient = null) {
    if (!this.inMatch) return;
    this.chatOpen = true;
    this._chatFadeT = 6;
    if (prefillRecipient !== null) this.selectedRecipient = prefillRecipient;
    this.chatBox.classList.add('open');
    this.chatBox.classList.remove('idle');
    this.renderChat();
    this._syncInputLock();
    setTimeout(() => this.chatInput.focus(), 0);
  }

  closeChat() {
    this.chatOpen = false;
    this.chatBox.classList.remove('open');
    this.chatInput.blur();
    this._chatFadeT = 4;
    this._syncInputLock();
  }

  toggleScoreboard(force = null) {
    if (!this.inMatch) return;
    this.boardOpen = force === null ? !this.boardOpen : Boolean(force);
    this.board.classList.toggle('on', this.boardOpen);
    this.renderScoreboard();
  }

  setLocalSpeech(text, dur = 4.2) {
    this.localSpeech = String(text ?? '').slice(0, 72);
    this.localSpeechT = dur;
  }

  showOwlLetter(entry) {
    this.letterBox.textContent = '';
    const card = el('div', 'ab-owl-letter ab-panel', null, this.letterBox);
    const head = el('div', 'ab-owl-head', null, card);
    el('span', 'seal', '◆ OWL POST', head);
    el('span', 'dist', `${entry.dist ?? 0} m`, head);
    el('div', 'ab-owl-from', `From ${entry.fromName ?? 'Wanderer'}`, card);
    el('div', 'ab-owl-body', String(entry.text ?? ''), card);
    const actions = el('div', 'ab-owl-actions', null, card);
    button(actions, 'ab-mp-btn accent', () => {
      card.remove();
      this.mp?.owlChat?.dismissLetter?.(entry.id);
      this.openChat(entry.fromId);
    }).textContent = 'REPLY BY OWL';
    button(actions, 'ab-mp-btn', () => {
      card.remove();
      this.mp?.owlChat?.dismissLetter?.(entry.id);
    }).textContent = 'DISMISS';

    // Auto-clear after 18s if untouched.
    setTimeout(() => {
      if (card.isConnected) {
        card.remove();
        this.mp?.owlChat?.dismissLetter?.(entry.id);
      }
    }, 18000);
  }

  update(dt) {
    if (this.localSpeechT > 0) {
      this.localSpeechT = Math.max(0, this.localSpeechT - dt);
      if (this.localSpeechT === 0) this.localSpeech = '';
    }
    if (!this.inMatch) return;

    // Auto-fade chat log when idle.
    if (!this.chatOpen && this._chatFadeT > 0) {
      this._chatFadeT -= dt;
      if (this._chatFadeT <= 0) this.chatBox.classList.add('idle');
    }

    // Update PvP respawn countdown overlay.
    const rt = this.mp?.respawnTimer ?? 0;
    if (rt > 0 && this.mp?.isPvp) {
      this.respawnEl.classList.add('on');
      this.respawnEl.textContent = `DEFEATED · RESPAWNING IN ${Math.ceil(rt)}...`;
    } else {
      this.respawnEl.classList.remove('on');
    }
  }

  // ------------------------------------------------------------------ build DOM
  _buildModal() {
    this.modal = el('div', 'ab-mp-backdrop', null, this.root);
    this.modal.addEventListener('mousedown', (e) => {
      if (e.target === this.modal) this.closeLobby();
    });
    this.panel = el('div', 'ab-mp-modal ab-panel', null, this.modal);
    this.panel.addEventListener('click', (e) => e.stopPropagation());
    this.panel.addEventListener('mousedown', (e) => e.stopPropagation());

    const top = el('div', 'ab-mp-top', null, this.panel);
    const titleWrap = el('div', 'ab-mp-title-wrap', null, top);
    el('span', 'ab-mp-title', 'MULTIPLAYER', titleWrap);
    this.statusEl = el('span', 'ab-mp-status', 'OFFLINE', titleWrap);
    const acctBtn = button(titleWrap, 'ab-mp-acct-chip', () => {
      this._flushNameInput();
      this.game.hud?.accountUi?.open?.();
    });
    acctBtn.type = 'button';
    acctBtn.textContent = 'ACCOUNT';
    const closeBtn = button(top, 'ab-mp-close', () => this.closeLobby());
    closeBtn.setAttribute('aria-label', 'Close multiplayer lobby');
    closeBtn.textContent = '×';

    this.tabsEl = el('div', 'ab-mp-tabs', null, this.panel);
    this.bodyEl = el('div', 'ab-mp-body', null, this.panel);
    this.errEl = el('div', 'ab-mp-err', '', this.panel);

    const foot = el('div', 'ab-mp-foot', null, this.panel);
    const srvToggle = button(foot, 'ab-mp-srv-toggle', () => {
      this.serverOpen = !this.serverOpen;
      this.serverRow.classList.toggle('on', this.serverOpen);
    });
    srvToggle.textContent = 'SERVER ADDRESS';
    this.serverRow = el('div', 'ab-mp-srv-row', null, foot);
    this.serverInput = el('input', 'ab-mp-input', null, this.serverRow);
    this.serverInput.type = 'text';
    this.serverInput.placeholder = getDefaultServerUrl();
    this.serverInput.spellcheck = false;
    button(this.serverRow, 'ab-mp-btn', () => {
      this.mp?.client?.resetServerUrl?.();
      this.serverInput.value = this.mp?.client?.url || getDefaultServerUrl();
      this._setError('');
      this.mp?.connect?.();
    }).textContent = 'DEFAULT';
    button(this.serverRow, 'ab-mp-btn accent', () => {
      const ok = this.mp?.client?.setServerUrl(this.serverInput.value);
      if (!ok) {
        this._setError(this.mp?.client?.error || 'Use a valid ws:// or wss:// URL.');
      } else {
        this._setError('');
        this.mp?.connect?.();
      }
    }).textContent = 'CONNECT';
  }

  _buildInGameHud() {
    this.inGame = el('div', 'ab-mp-ingame', null, this.root);

    // Compact top-right MP strip (scoreboard + leave + room code).
    const strip = el('div', 'ab-mp-strip', null, this.inGame);
    this.stripCode = el('span', 'ab-mp-code-chip', '', strip);
    button(strip, 'ab-mp-chip-btn', () => this.toggleScoreboard()).textContent = 'TAB · SCORE';
    button(strip, 'ab-mp-chip-btn', () => this.openChat()).textContent = 'ENTER · CHAT';
    button(strip, 'ab-mp-chip-btn warn', () => this.mp?.leaveRoom?.()).textContent = 'LEAVE';

    // Respawn countdown banner.
    this.respawnEl = el('div', 'ab-mp-respawn ab-panel', '', this.inGame);

    // Owl Post incoming parchment notification stack.
    this.letterBox = el('div', 'ab-owl-stack', null, this.inGame);

    // Toggleable PvP Scoreboard.
    this.board = el('div', 'ab-mp-board ab-panel', null, this.inGame);

    // Chat box (bottom-left, auto-fades when idle).
    this.chatBox = el('div', 'ab-mp-chat idle', null, this.inGame);
    this.chatLog = el('div', 'ab-mp-chat-log', null, this.chatBox);
    this.chatRecipients = el('div', 'ab-mp-chat-to', null, this.chatBox);
    const form = el('form', 'ab-mp-chat-form', null, this.chatBox);
    this.chatInput = el('input', 'ab-mp-input', null, form);
    this.chatInput.type = 'text';
    this.chatInput.maxLength = 180;
    this.chatInput.placeholder = 'Message nearby or dispatch Owl Post...';
    const sendBtn = el('button', 'ab-mp-btn accent', 'SEND', form);
    sendBtn.type = 'submit';
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this._submitChat();
    });
    this.chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') this.closeChat();
    });
  }

  _submitChat() {
    const raw = this.chatInput.value.trim();
    if (!raw) {
      this.closeChat();
      return;
    }
    let toId = this.selectedRecipient || null;
    let text = raw;
    // Support @Name targeting.
    if (raw.startsWith('@') && this.mp) {
      const sp = raw.indexOf(' ');
      if (sp > 1) {
        const needle = raw.slice(1, sp).toLowerCase();
        for (const p of this.mp.players.values()) {
          if (p.id !== this.mp.youId && p.name.toLowerCase().startsWith(needle)) {
            toId = p.id;
            text = raw.slice(sp + 1).trim();
            break;
          }
        }
      }
    }
    if (text) this.mp?.owlChat?.sendMessage(text, toId);
    this.chatInput.value = '';
    this.closeChat();
  }

  // ------------------------------------------------------------------ rendering
  render() {
    const client = this.mp?.client;
    if (client) {
      const st = client.status;
      const rtt = client.connected && client.rtt > 0 ? ` · ${client.rtt}ms` : '';
      this.statusEl.textContent =
        st === 'open' ? `ONLINE${rtt}` :
        st === 'connecting' ? 'CONNECTING...' :
        st === 'reconnecting' ? 'RECONNECTING...' :
        st === 'error' ? 'ERROR' : 'OFFLINE';
      this.statusEl.className = `ab-mp-status ${st === 'open' ? 'ok' : st === 'error' ? 'bad' : ''}`;
      if (document.activeElement !== this.serverInput) {
        this.serverInput.value = client.url;
      }
    }

    this._setError(this.mp?.lastError || '');

    if (this.mp?.inRoom) this.tab = 'staging';
    this.tabsEl.textContent = '';
    if (this.tab !== 'staging') {
      const defs = [
        ['create', 'CREATE ROOM'],
        ['join', 'JOIN ROOM'],
        ['public', 'PUBLIC REALMS'],
      ];
      for (const [id, label] of defs) {
        const b = button(this.tabsEl, this.tab === id ? 'on' : '', () => {
          this.tab = id;
          if (id === 'public') this.mp?.requestPublicRooms?.();
          this.render();
        });
        b.textContent = label;
      }
    }

    this.bodyEl.textContent = '';
    if (this.tab === 'staging' && this.mp?.room) this._renderStaging();
    else if (this.tab === 'join') this._renderJoin();
    else if (this.tab === 'public') this._renderPublic();
    else this._renderCreate();

    if (this.inMatch) {
      this.stripCode.textContent = `${this.mp?.room?.code ?? ''} · ${(this.mp?.room?.mode ?? 'pvp').toUpperCase()}`;
      this.renderScoreboard();
      this.renderChat();
    }
  }

  _flushNameInput() {
    if (!this._pendingNameInput) return;
    const raw = this._pendingNameInput.value;
    if (raw.trim()) this.mp?.setPlayerName(raw);
  }

  _renderIdentityRow(parent) {
    const row = el('div', 'ab-mp-id-row', null, parent);
    const nameWrap = el('label', 'ab-mp-field', null, row);
    el('span', 'lbl', 'USERNAME', nameWrap);
    const input = el('input', 'ab-mp-input', null, nameWrap);
    input.type = 'text';
    input.maxLength = NAME_MAX;
    input.value = this.mp?.playerName ?? 'Wanderer';
    this._pendingNameInput = input;
    input.addEventListener('change', () => this.mp?.setPlayerName(input.value));
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        this.mp?.setPlayerName(input.value);
        input.blur();
      }
    });

    const clsWrap = el('div', 'ab-mp-field', null, row);
    el('span', 'lbl', 'CLASS', clsWrap);
    const pick = el('div', 'ab-mp-picks', null, clsWrap);
    for (const c of CLASSES) {
      const b = button(pick, this.mp?.charClass === c.id ? 'on' : '', () => {
        this._flushNameInput();
        this.mp?.setClass(c.id);
        this.render();
      });
      b.textContent = c.name.toUpperCase();
    }
  }

  _renderCreate() {
    this._renderIdentityRow(this.bodyEl);
    const S = this._createState;

    const realmField = el('div', 'ab-mp-field', null, this.bodyEl);
    el('span', 'lbl', 'REALM', realmField);
    const realmRow = el('div', 'ab-mp-picks', null, realmField);
    for (const r of REALMS) {
      const b = button(realmRow, S.level === r.id ? 'on' : '', () => {
        S.level = r.id;
        this.render();
      });
      b.textContent = r.name.toUpperCase();
    }

    const opts = el('div', 'ab-mp-grid2', null, this.bodyEl);
    const modeF = el('div', 'ab-mp-field', null, opts);
    el('span', 'lbl', 'MODE', modeF);
    const modeRow = el('div', 'ab-mp-picks', null, modeF);
    for (const m of ['pvp', 'coop']) {
      const b = button(modeRow, S.mode === m ? 'on' : '', () => {
        S.mode = m;
        this.render();
      });
      b.textContent = m === 'pvp' ? 'PVP DUEL' : 'CO-OP';
    }

    const capF = el('div', 'ab-mp-field', null, opts);
    el('span', 'lbl', `MAX PLAYERS (${S.maxPlayers})`, capF);
    const capRow = el('div', 'ab-mp-picks', null, capF);
    for (const n of [2, 4, 6, 8]) {
      const b = button(capRow, S.maxPlayers === n ? 'on' : '', () => {
        S.maxPlayers = n;
        this.render();
      });
      b.textContent = String(n);
    }

    const visRow = el('div', 'ab-mp-grid2', null, this.bodyEl);
    const pubF = el('div', 'ab-mp-field', null, visRow);
    el('span', 'lbl', 'VISIBILITY', pubF);
    const pubPicks = el('div', 'ab-mp-picks', null, pubF);
    button(pubPicks, S.isPublic ? 'on' : '', () => { S.isPublic = true; this.render(); }).textContent = 'PUBLIC';
    button(pubPicks, !S.isPublic ? 'on' : '', () => { S.isPublic = false; this.render(); }).textContent = 'PRIVATE';

    const pwF = el('label', 'ab-mp-field', null, visRow);
    el('span', 'lbl', 'PASSWORD (OPTIONAL)', pwF);
    const pw = el('input', 'ab-mp-input', null, pwF);
    pw.type = 'password';
    pw.maxLength = 32;
    pw.placeholder = 'None';
    pw.value = S.password;
    pw.addEventListener('input', () => { S.password = pw.value; });
    pw.addEventListener('keydown', (e) => e.stopPropagation());

    const act = el('div', 'ab-mp-actions', null, this.bodyEl);
    button(act, 'ab-mp-btn accent lg', () => {
      this._flushNameInput();
      this.mp?.createRoom({ ...S });
    }).textContent = 'CREATE REALM';
  }

  _renderJoin() {
    this._renderIdentityRow(this.bodyEl);
    const S = this._joinState;
    const grid = el('div', 'ab-mp-grid2', null, this.bodyEl);

    const submitJoin = () => {
      this._flushNameInput();
      if (S.code.length < 4) {
        this._setError('Enter a 4-character room code.');
        return;
      }
      this.mp?.joinRoom(S.code, S.password);
    };

    const codeF = el('label', 'ab-mp-field', null, grid);
    el('span', 'lbl', 'ROOM CODE', codeF);
    const code = el('input', 'ab-mp-input code', null, codeF);
    code.type = 'text';
    code.maxLength = 4;
    code.placeholder = 'K7M2';
    code.value = S.code;
    code.addEventListener('input', () => {
      S.code = code.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      code.value = S.code;
    });
    code.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') submitJoin();
    });

    const pwF = el('label', 'ab-mp-field', null, grid);
    el('span', 'lbl', 'PASSWORD (IF LOCKED)', pwF);
    const pw = el('input', 'ab-mp-input', null, pwF);
    pw.type = 'password';
    pw.maxLength = 32;
    pw.placeholder = 'Optional';
    pw.value = S.password;
    pw.addEventListener('input', () => { S.password = pw.value; });
    pw.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') submitJoin();
    });

    const act = el('div', 'ab-mp-actions', null, this.bodyEl);
    button(act, 'ab-mp-btn accent lg', submitJoin).textContent = 'JOIN REALM';
  }

  _renderPublic() {
    const bar = el('div', 'ab-mp-list-bar', null, this.bodyEl);
    el('span', 'lbl', 'ACTIVE PUBLIC REALMS', bar);
    button(bar, 'ab-mp-btn', () => this.mp?.requestPublicRooms?.()).textContent = 'REFRESH';

    const list = el('div', 'ab-mp-room-list', null, this.bodyEl);
    const rooms = this.mp?.publicRooms ?? [];
    if (!rooms.length) {
      el('div', 'ab-mp-empty', 'No public realms open yet. Create one to begin.', list);
      return;
    }
    for (const r of rooms) {
      const row = el('div', 'ab-mp-room-row', null, list);
      el('span', 'code', r.code, row);
      el('span', 'host', `${r.hostName}${r.hasPassword ? ' [LOCK]' : ''}`, row);
      el('span', 'meta', `${String(r.level).toUpperCase()} · ${String(r.mode).toUpperCase()}`, row);
      el('span', 'cnt', `${r.count}/${r.maxPlayers}`, row);
      button(row, 'ab-mp-btn accent', () => {
        if (r.hasPassword) {
          this.tab = 'join';
          this._joinState.code = r.code;
          this.render();
        } else {
          this.mp?.joinRoom(r.code, '');
        }
      }).textContent = r.started ? 'DROP IN' : 'JOIN';
    }
  }

  _renderStaging() {
    const room = this.mp.room;
    const head = el('div', 'ab-mp-stage-head', null, this.bodyEl);
    const codeWrap = el('div', 'ab-mp-stage-code', null, head);
    el('span', 'lbl', 'REALM CODE', codeWrap);
    el('span', 'big-code', room.code, codeWrap);
    el('span', 'meta', `${String(room.level).toUpperCase()} · ${String(room.mode).toUpperCase()}`, head);
    const copyBtn = button(head, 'ab-mp-btn', async () => {
      const url = this.mp.getInviteUrl();
      try {
        await navigator.clipboard.writeText(url);
        this.copyFlash = 'COPIED';
      } catch {
        this.copyFlash = room.code;
      }
      this.render();
      setTimeout(() => { this.copyFlash = ''; if (this.on) this.render(); }, 1800);
    });
    copyBtn.textContent = this.copyFlash || 'COPY INVITE';

    this._renderIdentityRow(this.bodyEl);

    const roster = el('div', 'ab-mp-roster', null, this.bodyEl);
    for (const p of this.mp.players.values()) {
      const row = el('div', `ab-mp-roster-row ${p.id === this.mp.youId ? 'me' : ''}`, null, roster);
      el('span', 'cls', CLASS_TAG[p.charClass] ?? 'WND', row);
      el('span', 'name', `${p.isHost ? '★ ' : ''}${p.name}`, row);
      el('span', 'rdy', p.ready ? '[READY]' : 'WAITING', row);
      el('span', 'ping', p.ping > 0 ? `${p.ping}ms` : '—', row);
    }

    const act = el('div', 'ab-mp-actions', null, this.bodyEl);
    button(act, 'ab-mp-btn', () => this.mp?.leaveRoom?.()).textContent = 'LEAVE';
    if (this.mp.isHost) {
      button(act, 'ab-mp-btn accent lg', () => this.mp?.startMatch?.()).textContent = 'ENTER REALM';
    } else {
      const self = this.mp.players.get(this.mp.youId);
      const rdy = Boolean(self?.ready);
      button(act, `ab-mp-btn ${rdy ? 'on' : 'accent'}`, () => this.mp?.setReady(!rdy)).textContent = rdy ? 'UNREADY' : 'READY';
    }
  }

  renderScoreboard() {
    this.board.textContent = '';
    if (!this.inMatch || !this.mp?.room) return;
    el('div', 'ab-mp-board-title', `REALM ${this.mp.room.code} · ${this.mp.room.mode.toUpperCase()}`, this.board);
    const list = [...this.mp.players.values()].sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0));
    const head = el('div', 'ab-mp-sb-row head', null, this.board);
    el('span', '', 'PLAYER', head);
    el('span', '', 'CLS', head);
    el('span', '', 'K', head);
    el('span', '', 'D', head);
    el('span', '', 'PING', head);
    for (const p of list) {
      const r = el('div', `ab-mp-sb-row ${p.id === this.mp.youId ? 'me' : ''}`, null, this.board);
      el('span', 'name', `${p.isHost ? '★ ' : ''}${p.name}`, r);
      el('span', 'cls', CLASS_TAG[p.charClass] ?? 'WND', r);
      el('span', '', String(p.kills ?? 0), r);
      el('span', '', String(p.deaths ?? 0), r);
      el('span', '', p.ping > 0 ? `${p.ping}` : '—', r);
    }
  }

  renderChat() {
    this.chatLog.textContent = '';
    const msgs = this.mp?.owlChat?.messages ?? [];
    for (const m of msgs.slice(-6)) {
      const line = el('div', `ab-mp-chat-line ${m.kind}`, null, this.chatLog);
      const tag = m.kind === 'owl' ? '◆ ' : m.kind === 'owl-out' ? '↗ ' : '';
      el('span', 'who', `${tag}${m.fromName}`, line);
      if (m.kind === 'owl-out') el('span', 'dist', ` → ${m.toName} (${m.dist}m)`, line);
      line.appendChild(document.createTextNode(`: ${m.text}`));
    }
    this.chatLog.scrollTop = this.chatLog.scrollHeight;
    if (msgs.length) this._chatFadeT = 6;

    // Recipient pills when >2 players.
    this.chatRecipients.textContent = '';
    const peers = [...(this.mp?.players?.values() ?? [])].filter((p) => p.id !== this.mp?.youId);
    if (peers.length > 1) {
      button(this.chatRecipients, this.selectedRecipient === '' ? 'on' : '', () => {
        this.selectedRecipient = '';
        this.renderChat();
      }).textContent = 'ALL';
      for (const p of peers) {
        const d = Math.round(Math.hypot((this.game.player?.position?.x ?? 0) - (p.x ?? 0), (this.game.player?.position?.z ?? 0) - (p.z ?? 0)));
        const far = d >= (this.mp?.owlChat?.threshold ?? 28);
        const b = button(this.chatRecipients, this.selectedRecipient === p.id ? 'on' : '', () => {
          this.selectedRecipient = p.id;
          this.renderChat();
        });
        b.textContent = `${far ? '◆ ' : ''}${p.name} (${d}m)`;
      }
    }
  }

  _setError(msg) {
    this.errEl.textContent = msg || '';
    this.errEl.classList.toggle('on', Boolean(msg));
  }

  _syncInputLock() {
    const blocked = this.on || this.chatOpen || Boolean(this.game.hud?.accountUi?.on);
    if (this.game.input) {
      this.game.input.enabled = !blocked;
    }
  }

  _bindKeys() {
    addEventListener('keydown', (e) => {
      if (this.game.hud?.accountUi?.on) return;
      if (!this.inMatch) {
        if (this.on && e.key === 'Escape') this.closeLobby();
        return;
      }
      const typing = document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA';
      if (typing) return;
      if (e.key === 'Tab') {
        e.preventDefault();
        this.toggleScoreboard();
      } else if (e.key === 'Enter' && !this.on && !this.chatOpen) {
        e.preventDefault();
        this.openChat();
      } else if (e.key === 'Escape' && this.chatOpen) {
        this.closeChat();
      } else if (e.key === 'Escape' && this.boardOpen) {
        this.toggleScoreboard(false);
      }
    });
  }
}
