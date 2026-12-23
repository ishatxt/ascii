import { DEFENSE, GUARD, POSTURE } from '../combat/rules.js';
import { ART_SCHOOLS } from '../entities/player/bossArts.js';
import { getBreathingStyle } from '../entities/player/breathing.js';
import { GlyphBar, GlyphPosture } from './glyphBar.js';
import { Banner } from './banner.js';
import { Callouts } from './callouts.js';
import { el, actionChip, fillKeyText, flashClass, num, relabelChips, safeDt, setChipSource } from './dom.js';
import { CombatFeed } from './feed.js';
import { injectHudStyle } from './hudStyle.js';
import { LogPanel } from './logPanel.js';
import { Minimap } from './minimap.js';
import { NameTags } from './nameTags.js';
import { ScreenProjector } from './project.js';
import { ChangelogPanel } from './changelogPanel.js';
import { RemapPanel } from './remap.js';
import { HelpPanel, PauseMenu, StatsPanel, TitleScreen } from './screens.js';
import { TellEdges } from './tells.js';
import { LobbyUi } from './lobby.js';
import { AccountPanel } from './accountPanel.js';
import { QuestsPanel } from './questsPanel.js';
import { Inspector } from './inspector.js';
import { RecordingPrefs } from './recording.js';
import { DevPanel } from './devPanel.js';
import { isDevFeatureOn, subscribeDevState } from '../core/devState.js';
import { makeTouchIcon } from './svgArt.js';

// HUD (ADR-098): an ASCII overlay drawn straight on the game, with no panels in play: the player's
// rows (HP, guard, crit, streak, flasks) and the boss's name and bars are text meters
// (ui/glyphBar.js), the big words are block letters (ui/blockText.js), the minimap a small faint
// disc; plus the tabbed log (desktop), name tags and the boss bar
// (HP + posture), screen-edge cues (red flash on a dodge-only tell's timing cue, cyan Ghostep pulse;
// the tells themselves are shown in the world, never as HUD text), call-outs (PARRY, GHOSTEP,
// GUARD BROKEN, damage numbers), the streak of perfect dodges (a row of pips under the HP bar, the
// flurry's cut counter over its target and the banner that names it), banners, title and pause
// screens. Pure DOM under #ui;
// update(realDt) only writes to the DOM when a shown value changes. Screen-grade uniforms are
// driven by GameFlow (src/game/grade.js).

const DMG_FADE = 1.6; // seconds after the last hit before the boss damage counter fades
const GHOST_DEDUPE = 0.4; // s: 'player:perfectDodge' + 'player:ghostep' for the same blink
// a flurry's name by its blows (player:flurryEnd; one blow has none: it is just its art)
const FLURRY_NAMES = ['', '', 'TWIN FLASH', 'TRIPLE FLASH', 'FOURFOLD FLASH', 'FIVEFOLD FLASH', 'SIXFOLD FLASH', 'SEVENFOLD FLASH'];

export class Hud {
  constructor(game) {
    this.game = game;
    injectHudStyle();
    // key chips ("[@dodge]") read the bindings and the device in use (ui/dom.js); relabel on a remap
    setChipSource({ bindings: game.input?.bindings ?? null, padActive: () => !!game.gamepad?.active, layout: () => game.gamepad?.layout ?? 'xbox' });
    game.input?.bindings?.onChange?.(() => relabelChips());
    const host = document.getElementById('ui') ?? document.body;
    this.root = el('div', 'ab-root', null, host);
    this.root.dataset.state = game.state || 'title';
    this.root.dataset.render = game.settings?.renderPreset === 'classic' ? 'classic' : 'dense';
    this._warned = 0;
    this.proj = new ScreenProjector(game);

    this.tells = new TellEdges(game, this.root, this.proj);
    this._buildPlayerFrame();
    this.map = new Minimap(game, this.root);
    this.quests = new QuestsPanel(game, this.root);
    this.logPanel = new LogPanel(game, this.root);
    this._buildCornerChips();
    this.inspector = new Inspector(game, this.root);
    this._buildBossBar();
    this.promptEl = el('div', 'ab-prompt ab-panel', null, this.root);
    this._prompt = null;
    this.tags = new NameTags(game, this.root);
    this.calls = new Callouts(game, this.root, this.proj);
    // the flurry's screen cuts: a line of light across the whole frame on every cut, two crossing
    // on the last blow
    this.slashes = [el('div', 'ab-slash', null, this.root), el('div', 'ab-slash', null, this.root)];
    this.bannerUi = new Banner(this.root);
    this.statsUi = new StatsPanel(this.root);
    this.help = new HelpPanel(this.root);
    const hint = el('div', 'ab-hint ab-play ab-nontouch', null, this.root);
    fillKeyText(hint, '[@help] help  [@pause] pause');
    // the stage picker: game.levels / game.pickLevel (main.js; levels/index.js)
    const stage = Array.isArray(game.levels) ? { levels: game.levels, current: game.level?.id, pick: (id) => game.pickLevel?.(id) } : null;
    // WHAT'S NEW (ui/changelogPanel.js): opened from the title and the pause menu, both show its badge
    this.newsUi = new ChangelogPanel(game, this.root);
    this.lobbyUi = new LobbyUi(game, this.root);
    this.accountUi = new AccountPanel(game, this.root);
    const account = {
      open: () => this.accountUi.open(),
      getName: () => game.mp?.playerName || game.player?.name || 'Wanderer',
      getClass: () => game.mp?.charClass || game.heroLook || 'wizard',
      onChange: (fn) => game.mp?.onProfileChange?.(fn),
    };
    this.recording = new RecordingPrefs(game, this.root);
    this.devUi = new DevPanel(game, this.root);
    this.titleUi = new TitleScreen(
      this.root,
      (game.state || 'title') === 'title',
      stage,
      this.newsUi,
      () => this.lobbyUi.openLobby('create'),
      account,
      {
        onStart: () => game.flow?._startGame?.(),
        onOptions: () => this.pauseUi.openOptions('controls'),
        isModalOpen: () =>
          Boolean(this.pauseUi?.on || this.newsUi?.on || this.accountUi?.on || this.lobbyUi?.on || this.remapUi?.on || this.devUi?.on),
      },
    );
    this.pauseUi = new PauseMenu(game, this.root, this.newsUi);
    this.remapUi = new RemapPanel(game, this.root);
    this.feed = new CombatFeed(game, this);
    this._syncDevVisibility();
    this._unsubDev = subscribeDevState(() => this._syncDevVisibility());
    this._ghostAt = -10;

    const ev = game.events;
    const on = (name, fn) => ev?.on(name, (d) => fn(d && typeof d === 'object' ? d : {}));
    on('state', (e) => {
      this.root.dataset.state = e.to ?? game.state ?? '';
      if (e.to === 'title' || e.to === 'dead' || (e.to === 'explore' && e.from !== 'paused')) this.calls.clear();
    });
    on('game:retry', () => this.calls.clear());
    on('dragon:phase2', () => {
      if (this.bossOn) this.bossEl.classList.add('p2');
    });
    on('player:noFlask', () => flashClass(this.pipsEl));
    // free-cast wand spells: the spell strip answers every cast
    on('player:wand', () => flashClass(this.spellRow, 'go'));
    on('player:wandWave', () => flashClass(this.spellRow, 'go'));
    // the teleport: a charge spent / a failed blink / a charge restored (phase 1D)
    on('player:teleport', () => flashClass(this.tpRow, 'go'));
    on('player:teleportCharge', () => flashClass(this.tpRow, 'go'));
    on('player:teleportFail', (d) => {
      if (d.reason === 'empty' || d.reason === 'blocked' || d.reason === 'outOfBounds') flashClass(this.tpRow, 'fail');
    });

    // posture
    on('dragon:posture', (d) => {
      const max = num(d.max, 0);
      if (max > 0) this.postBar.set(num(d.posture, 0) / max);
    });
    on('dragon:postureBreak', () => {
      this.brokenT = POSTURE.breakTime;
      flashClass(this.postBar.root, 'break');
      this.calls.banner('POSTURE BROKEN', `critical hits ×${POSTURE.breakCritMult}`);
    });

    // call-outs + damage numbers
    on('player:parry', (d) => this.calls.call(d.light && d.perfect ? 'ret' : d.tell === 'blue' ? 'deflect' : 'parry'));
    // a returned bullet landing on the wyrm: its damage at the head, like a heavy hit's number
    on('dragon:returned', (d) => this.calls.number(d.damage, d, { heavy: true }));
    on('player:block', () => this.calls.call('block'));
    on('player:guardBreak', () => this.calls.call('gbreak'));
    on('player:guardOpen', () => {
      this.calls.call('gopen');
      flashClass(this.guardBar.root, 'open');
    });
    on('player:perfectDodge', (d) => this._ghostep(d.streak));
    on('player:ghostep', () => this._ghostep(this.game.player?.streak));
    // the flurry: a count over the target for every cut that lands, and its name once the last has
    on('player:flurry', (d) => {
      if (d.art === 'riposte') this.calls.riposte(d.strikes);
    });
    // a foe's streak of guards (a duelist): pips beside his name; lit when his flurry may come
    on('dragon:streak', (d) => {
      const n = Math.max(0, Math.min(DEFENSE.foeStreak.max, Math.round(num(d.count))));
      this.bossStreak.textContent = '◆'.repeat(n);
      this.bossStreak.classList.toggle('on', n > 0);
      this.bossStreak.classList.toggle('ready', n >= DEFENSE.foeStreak.min);
    });
    on('player:flurryHit', (d) => {
      const last = !!d.last, n = Math.round(num(d.n));
      if (num(d.of) >= 2 || last) {
        const A = this.slashes[0], a = ((n * 67) % 150) - 75;
        A.style.setProperty?.('--a', `${a}deg`);
        A.classList.toggle('big', last);
        flashClass(A, 'go');
        if (last && num(d.of) >= 2) {
          const B = this.slashes[1];
          B.style.setProperty?.('--a', `${a + 62}deg`);
          B.classList.add('big');
          flashClass(B, 'go');
        }
      }
    });
    on('player:flurryHit', (d) => {
      if (num(d.of) >= 2) this.calls.count(d.n, this.game.player?.flurry?.T);
    });
    on('player:flurryEnd', (d) => {
      const n = Math.round(num(d.strikes));
      if (n >= 2) this.calls.banner(FLURRY_NAMES[n] ?? `${n}-FOLD FLASH`, `${d.label ? `${d.label} · ` : ''}${Math.round(num(d.damage))} damage`);
    });
    on('player:streak', (d) => {
      if (num(d.lost) >= 2) flashClass(this.streakRow, 'lost');
    });
    on('player:hitDragon', (d) => this.calls.number(d.damage, d.point, { crit: !!d.crit, heavy: !!d.heavy }));

    this._steps = [
      (dt) => this._updatePlayer(dt),
      (dt) => this._updateBoss(dt),
      (dt) => this.tags.update(dt),
      (dt) => this.tells.update(dt),
      (dt) => this.calls.update(dt),
      (dt) => this.map.update(dt),
      (dt) => this.quests.update(dt),
      (dt) => this.inspector.update(dt),
      (dt) => this.devUi?.update?.(dt),
      (dt) => this.bannerUi.update(dt),
      (dt) => this.titleUi.update(dt),
      (dt) => this.lobbyUi.update(dt),
      () => this.pauseUi.refresh(),
      (dt) => this.feed.flush(dt),
    ];
  }

  _syncDevVisibility() {
    if (this.craftChip) {
      this.craftChip.style.display = isDevFeatureOn('enableCraft') ? '' : 'none';
    }
    if (this.stanceRow) {
      this.stanceRow.style.display = isDevFeatureOn('enableBreathingStyles') ? '' : 'none';
    }
  }

  _buildCornerChips() {
    const bar = el('div', 'ab-chips ab-play ab-nontouch', null, this.root);
    const inv = el('button', 'ab-chip', '[I] GEAR', bar);
    inv.type = 'button';
    inv.addEventListener('click', () => this.inspector?.toggleInventory?.());
    const craft = el('button', 'ab-chip', '[K] CRAFT', bar);
    craft.type = 'button';
    craft.addEventListener('click', () => this.inspector?.toggleCraft?.());
    this.craftChip = craft;
    this.renderChip = el('button', 'ab-chip', '', bar);
    this.renderChip.type = 'button';
    this.renderChip.addEventListener('click', () => this.game.toggleRenderPreset?.());
    this._syncRenderChip();

    // Subtle top-corner Clean Recording / Ghost quick-toggle (PC & tablet/mobile)
    this.recToggleBtn = el('button', 'ab-rec-quick ab-play', '', this.root);
    this.recToggleBtn.type = 'button';
    this.recToggleBtn.title = 'Toggle Clean Recording Mode (Esc / H to exit)';
    this.recToggleBtn.setAttribute('aria-label', 'Toggle Clean Recording Mode');
    const eye = makeTouchIcon('cam', 'ab-rec-ico');
    if (eye) this.recToggleBtn.appendChild(eye);
    this.recToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.recording?.toggleCleanRecording();
    });
  }

  _syncRenderChip() {
    if (!this.renderChip) return;
    const dense = this.game.settings?.renderPreset !== 'classic';
    this.renderChip.textContent = dense ? '[F4] DENSE JS' : '[F4] CLASSIC';
    this.renderChip.classList.toggle('on', dense);
  }

  setRenderPreset(mode) {
    const m = mode === 'classic' ? 'classic' : 'dense';
    this.root.dataset.render = m;
    this._syncRenderChip();
    this.map?.rebake?.();
    this.pauseUi?.refresh?.();
    this.inspector?.sync?.();
  }

  // ---------------------------------------------------------------- build
  _buildPlayerFrame() {
    // The player's rows (ADR-098): no panel, no name plate; every meter is a row of characters
    // (ui/glyphBar.js) drawn straight on the game.
    const pf = el('div', 'ab-pf ab-play', null, this.root);
    const pfWrap = el('div', 'ab-pf-wrap', null, pf);
    this.pfArt = el('pre', 'ab-pf-art', ' ∩ \n/║\\\n/ \\', pfWrap);
    const pfMain = el('div', 'ab-pf-main', null, pfWrap);
    this.pfHead = el('div', 'ab-pf-head', null, pfMain);
    this.pfName = el('span', 'nm', String(this.game.mp?.playerName || this.game.player?.name || 'Wanderer'), this.pfHead);
    this.pfCls = el('span', 'cl', String(this.game.heroLook || 'wizard').toUpperCase(), this.pfHead);
    const hpRow = el('div', 'ab-row', null, pfMain);
    el('span', 'lbl', 'HP', hpRow);
    this.hpBar = new GlyphBar(hpRow, 'hp', { cells: 18, hold: 0.6, drain: 2.4, rise: 6 });
    this.hpVal = el('span', 'val', '', hpRow);
    this.pfMeta = el('div', 'ab-pf-meta', 'LV 15 · 687g', pfMain);
    this.buffEl = el('div', 'ab-buff-pill', '', pf);
    this._buffTxt = '';
    // Breathing Style badge + live Form pips (I · II · III); hidden automatically in Ghost Mode via .ab-pf
    this.stanceRow = el('div', 'ab-stance', null, pf);
    this.stanceIco = el('span', 'ab-stance-ico', null, this.stanceRow);
    this.stanceLbl = el('span', 'ab-stance-lbl', 'BLUE-FLAME', this.stanceRow);
    this.stancePipsWrap = el('span', 'ab-stance-pips', null, this.stanceRow);
    this.stancePips = ['I', 'II', 'III'].map((r) => el('span', 'ab-stance-pip', r, this.stancePipsWrap));
    el('span', 'ab-stance-key', '[Q]', this.stanceRow);
    this._stanceId = '';
    this._stanceForm = -1;

    // the guard meter (GUARD, ADR-095): steel '=' under the HP row; no number, it only has to be glanced at
    const gdRow = el('div', 'ab-row ab-guard', null, pf);
    el('span', 'lbl', 'GD', gdRow);
    this.guardBar = new GlyphBar(gdRow, 'guard', { cells: 24, hold: 0.25, drain: 5, rise: 30, full: '=', lost: '-' });
    this._gLow = null;

    // crit window cue (after a Ghostep): a glowing cyan label + a run of '>' that shrinks to nothing
    this.critRow = el('div', 'ab-row ab-crit', null, pf);
    el('span', 'clbl', `CRIT ×${DEFENSE.ghostep.critMult}`, this.critRow);
    this.critBar = new GlyphBar(this.critRow, 'crit', { cells: 16, full: '>', lost: '>' });

    // the streak of perfect dodges (DEFENSE.flurry): a pip for every blow the next one is answered
    // with; past the most a flurry strikes, only the count climbs
    this.streakRow = el('div', 'ab-row ab-streak', null, pf);
    el('span', 'slbl', 'STREAK', this.streakRow);
    const sp = el('span', 'spips', null, this.streakRow);
    this.streakFull = el('span', 'full', '', sp);
    this.streakEmpty = el('span', 'empty', '', sp);
    this.streakVal = el('span', 'sval', '', this.streakRow);
    this._streak = 0;

    // the wizard's spells (phase 1C): key chips and each spell's state (ready / cooling / active);
    // shown only while a wand or staff is in hand (gear/wizard.js WIZARD_TOOLS)
    this.spellRow = el('div', 'ab-row ab-spells', null, pf);
    el('span', 'lbl', 'SP', this.spellRow);
    this.spellCells = [];
    for (let i = 0; i < 5; i++) {
      const cell = el('span', 'ab-spell', null, this.spellRow);
      actionChip(cell, `spell${i + 1}`);
      this.spellCells.push({ cell, mark: el('span', 'mark', '', cell), txt: null });
    }
    this._spellsOn = null;
    this._spellTxt = [];

    // the bosses' arts (bossArts.js): the school in hand and its six slots, the same chips
    this.artRow = el('div', 'ab-row ab-spells', null, pf);
    this.artLbl = el('span', 'lbl', 'ASH', this.artRow);
    this.artCells = [];
    for (let i = 0; i < 6; i++) {
      const cell = el('span', 'ab-spell', null, this.artRow);
      actionChip(cell, `art${i + 1}`);
      this.artCells.push({ cell, mark: el('span', 'mark', '', cell), txt: null });
    }
    this._artSchool = null;

    // the teleport (phase 1D): four charges, and the progress to the next one
    this.tpRow = el('div', 'ab-row ab-tp', null, pf);
    el('span', 'lbl', 'TP', this.tpRow);
    this.tpPips = el('span', 'tp-pips', '', this.tpRow);
    this.tpBar = el('span', 'tp-bar', '', this.tpRow);
    this._tpOn = null;
    this._tpPips = '';
    this._tpBar = '';

    const foot = el('div', 'ab-pf-foot', null, pf);
    const fl = el('span', '', null, foot);
    this.pipsEl = el('span', 'ab-pips', null, fl);
    this.pipFull = el('span', 'full', '', this.pipsEl);
    this.pipEmpty = el('span', 'empty', '', this.pipsEl);
    fillKeyText(el('span', 'ab-nontouch', null, fl), ' [@flask]'); // (a phone has the FLASK button)
    this.lockEl = el('span', 'ab-lock', '◎ LOCKED ON', foot);

    this._hp = null;
    this._fl = null;
    this._lock = null;
    this._low = null;
    this._critOn = false;
    this._critW = -1;
    this.critMax = DEFENSE.ghostep.critWindow;
  }

  _buildBossBar() {
    this.bossEl = el('div', 'ab-boss', null, this.root);
    const head = el('div', 'ab-boss-head', null, this.bossEl);
    this.bossName = el('span', 'ab-boss-name', '', head);
    // a boss with several bars (dragon.lives = { total, left }: the Starless Lord's blade forms): one
    // pip per bar, the spent ones hollow
    this.lifeEls = [];
    this._lives = -1;
    const lives = this.game?.dragon?.lives;
    if (lives && lives.total > 1) {
      const row = el('span', 'ab-boss-lives', null, head);
      for (let i = 0; i < lives.total; i++) this.lifeEls.push(el('i', 'life', null, row));
    }
    this.bossStreak = el('span', 'ab-boss-streak', '', head);
    this.bossDmg = el('span', 'ab-boss-dmg', '', head);
    this.bossBar = new GlyphBar(el('div', 'ab-boss-bar', null, this.bossEl), 'boss', { cells: 48, hold: 0.6, drain: 1.8, rise: 2.2 });
    // the phase gates (dragon.phaseAt, e.g. 66 % / 33 %): a '|' over the bar where the next phase starts
    const marks = this.game?.dragon?.phaseAt;
    for (const f of Array.isArray(marks) ? marks.slice(1) : []) {
      if (f > 0 && f < 1) this.bossBar.mark(f);
    }
    const post = el('div', 'ab-boss-post', null, this.bossEl);
    this.postBar = new GlyphPosture(post, { cells: 32 });
    this.brokenEl = el('span', 'ab-broken', 'BROKEN', post);
    this.bossOn = false;
    this.bossHpLast = 0;
    this.dmgAcc = 0;
    this.dmgT = 0;
    this.brokenT = 0;
    this._broken = false;
    this._dmgShown = false;
    this._p2 = false;
  }

  // ---------------------------------------------------------------- contract API
  log(text, channel = 'system') {
    try {
      this.logPanel.add(text, channel);
    } catch (err) {
      this._warn(err);
    }
  }

  showBossBar(name) {
    const d = this.game.dragon;
    this.bossName.textContent = String(name || d?.name || 'VAELGRIM, THE CINDER WYRM').toUpperCase();
    const max = Math.max(1, num(d?.maxHp, 1));
    const hp = num(d?.hp, max);
    // fill in from empty, souls-style
    this.bossBar.snap(0);
    this.bossBar.set(hp / max);
    const pmax = num(d?.maxPosture, 0);
    this.postBar.snap(pmax > 0 ? num(d?.posture, 0) / pmax : 0);
    this.brokenT = 0;
    this.bossHpLast = hp;
    this.dmgAcc = 0;
    this.dmgT = 0;
    this._setDmgShown(false);
    this._p2 = d?.phase >= 2;
    this._p3 = d?.phase >= 3;
    this.bossEl.classList.toggle('p2', this._p2);
    this.bossEl.classList.toggle('p3', this._p3);
    this.bossOn = true;
    this.bossEl.classList.add('on');
  }

  hideBossBar() {
    this.bossOn = false;
    this.bossEl.classList.remove('on');
    this._setDmgShown(false);
    this.brokenT = 0;
  }

  banner(text, kind = 'area', opts = {}) {
    this.bannerUi.show(text, kind, opts || {});
  }

  /** Blinking sub-line under the current banner (null clears). */
  bannerHint(text) {
    this.bannerUi.hint(text);
  }

  /** Small lines under the banner's hint (the death screen's recap); null clears them. */
  bannerRecap(lines) {
    this.bannerUi.recap(lines);
  }

  clearBanner(instant = false) {
    this.bannerUi.clear(instant);
  }

  /** The prompt shown now (raw text with "[@interact]" key tokens), or null. Touch controls make it tappable. */
  get promptText() {
    return this._prompt;
  }

  prompt(text) {
    const t = text ? String(text) : null;
    if (t === this._prompt) return;
    this._prompt = t;
    if (t) fillKeyText(this.promptEl, t); // "[@interact]" shows the bound key / pad button
    this.promptEl.classList.toggle('on', !!t);
  }

  showTitle() {
    this.titleUi.show();
  }

  hideTitle() {
    this.titleUi.hide();
  }

  showPause(on) {
    if (!on) {
      this.remapUi.close();
      this.newsUi.close();
    }
    this.pauseUi.show(on);
  }

  toggleHelp(force) {
    return this.help.toggle(force);
  }

  /** Victory record rows [[label, value], ...]; null hides. */
  showStats(rows) {
    this.statsUi.show(rows);
  }

  // ---------------------------------------------------------------- per frame
  update(realDt) {
    const dt = safeDt(realDt);
    // each widget is isolated so one failing piece never stalls the rest of the HUD
    for (const step of this._steps) {
      try {
        step(dt);
      } catch (err) {
        this._warn(err);
      }
    }
  }

  _ghostep(streak) {
    const now = num(this.game.realTime);
    if (now - this._ghostAt < GHOST_DEDUPE) return;
    this._ghostAt = now;
    this.calls.ghostep(streak);
    this.tells.ghost(0.6);
  }

  _updatePlayer(dt) {
    const p = this.game.player;
    if (p) {
      const nm = String(this.game.mp?.playerName || p.name || 'Wanderer');
      if (nm !== this._pfName) { this._pfName = nm; this.pfName.textContent = nm; }
      const cl = String(this.game.heroLook || 'wizard').toUpperCase();
      if (cl !== this._pfCls) { this._pfCls = cl; this.pfCls.textContent = cl; }
      const maxHp = Math.max(1, num(p.maxHp, 1));
      const hp = Math.max(0, num(p.hp, maxHp));
      this.hpBar.set(hp / maxHp);
      const hpKey = Math.ceil(hp) * 100000 + Math.round(maxHp);
      if (hpKey !== this._hp) {
        this._hp = hpKey;
        this.hpVal.textContent = `${Math.ceil(hp)} / ${Math.round(maxHp)}`;
      }
      const low = hp > 0 && hp / maxHp < 0.25;
      if (low !== this._low) {
        this._low = low;
        this.hpBar.root.classList.toggle('low', low);
      }
      const buff = String(this.game.activeBuff || '');
      if (buff !== this._buffTxt) {
        this._buffTxt = buff;
        this.buffEl.textContent = buff;
        this.buffEl.classList.toggle('on', buff.length > 0);
      }

      // the guard meter
      const gMax = Math.max(1, num(p.maxGuard, GUARD.max));
      const gd = Math.min(1, Math.max(0, num(p.guard, gMax) / gMax));
      this.guardBar.set(gd);
      const gLow = gd < GUARD.low;
      if (gLow !== this._gLow) {
        this._gLow = gLow;
        this.guardBar.root.classList.toggle('low', gLow);
      }

      const maxF = Math.max(0, Math.min(9, Math.round(num(p.maxFlasks, 0))));
      const f = Math.max(0, Math.min(maxF, Math.round(num(p.flasks, 0))));
      const flKey = f * 16 + maxF;
      if (flKey !== this._fl) {
        this._fl = flKey;
        this.pipFull.textContent = '◆'.repeat(f);
        this.pipEmpty.textContent = '◇'.repeat(maxF - f);
      }

      const lock = !!p.lockOn;
      if (lock !== this._lock) {
        this._lock = lock;
        this.lockEl.classList.toggle('on', lock);
      }

      // the streak of perfect dodges
      const st = Math.max(0, Math.round(num(p.streak, 0)));
      if (st !== this._streak) {
        const up = st > this._streak;
        this._streak = st;
        const max = DEFENSE.flurry.max, f2 = Math.min(st, max);
        this.streakRow.classList.toggle('on', st > 0);
        this.streakRow.classList.toggle('hot', st >= max);
        if (st > 0) {
          this.streakFull.textContent = '◆'.repeat(f2);
          this.streakEmpty.textContent = '◇'.repeat(max - f2);
          this.streakVal.textContent = `×${st}`;
          if (up) flashClass(this.streakRow, 'up');
        }
      }

      // crit window: the bar shrinks from the window length (or the longest seen) to zero
      const ct = Math.max(0, num(p.critTimer, 0));
      const critOn = ct > 0 && p.alive !== false;
      if (critOn !== this._critOn) {
        this._critOn = critOn;
        this.critRow.classList.toggle('on', critOn);
        if (critOn) this.critMax = DEFENSE.ghostep.critWindow;
      }
      if (critOn) {
        this.critMax = Math.max(this.critMax, ct);
        const w = Math.min(1, ct / Math.max(0.05, this.critMax));
        if (Math.abs(w - this._critW) > 0.004) {
          this._critW = w;
          this.critBar.snap(w);
        }
      }
      // Breathing Style badge & live Form combo pip (I · II · III); hidden when locked in Normal Mode
      if (this.stanceRow && isDevFeatureOn('enableBreathingStyles')) {
        const stInfo = getBreathingStyle(p.stanceId);
        const sId = stInfo.id;
        const form = Math.max(0, Math.min(3, Math.round(num(p.castForm, 0))));
        if (sId !== this._stanceId) {
          const changed = this._stanceId !== '';
          this._stanceId = sId;
          this.stanceRow.dataset.stance = sId;
          this.stanceRow.style.setProperty('--ab-stance', stInfo.hex);
          this.stanceIco.textContent = '';
          this.stanceIco.appendChild(makeTouchIcon(stInfo.icon, 'ab-stance-svg'));
          this.stanceLbl.textContent = stInfo.short;
          if (changed) flashClass(this.stanceRow, 'pulse');
        }
        if (form !== this._stanceForm) {
          this._stanceForm = form;
          for (let i = 0; i < this.stancePips.length; i++) {
            const on = form === i + 1;
            const pip = this.stancePips[i];
            pip.classList.toggle('on', on);
            if (on) flashClass(pip, 'pop');
          }
        }
      }
      // Show clean flight hint while riding or contextual mount prompt beside perched drake
      const dmFlightHint = p.state === 'dragonRide' ? 'Space Climb · C/Ctrl Land · Shift Boost · LMB Flame · G Dismount' : null;
      const dmPrompt = dmFlightHint ?? p.dragonMount?.promptText?.();
      if (dmPrompt && (dmFlightHint || !this._prompt || this._dmPromptShown)) {
        if (this._prompt !== dmPrompt) {
          this._dmPromptShown = true;
          this._dmPromptText = dmPrompt;
          this.prompt(dmPrompt);
        }
      } else if (!dmPrompt && this._dmPromptShown && this._prompt === this._dmPromptText) {
        this._dmPromptShown = false;
        this._dmPromptText = null;
        this.prompt(null);
      }
    }
    this.hpBar.update(dt);
    this.guardBar.update(dt);
    this._updateSpells();
    this._updateTeleport();
  }

  /** The teleport's pips and the run to the next charge (phase 1D): ◆ for a charge, ◇ for a spent
   *  one, and an 8-cell bar of the 30 s the next one takes (full at four). */
  _updateTeleport() {
    const tp = this.game.teleport;
    const st = this.game.state;
    const on = !!tp && (st === 'explore' || st === 'boss' || st === 'bossIntro' || st === 'paused');
    if (on !== this._tpOn) {
      this._tpOn = on;
      this.tpRow.classList.toggle('on', on);
    }
    if (!on) return;
    const max = Math.max(1, Math.round(num(tp.max, 4)));
    const n = Math.max(0, Math.min(max, Math.round(num(tp.charges, 0))));
    const pips = '◆'.repeat(n) + '◇'.repeat(max - n);
    if (pips !== this._tpPips) {
      this._tpPips = pips;
      this.tpPips.textContent = pips;
    }
    const cells = 8;
    const prog = Math.max(0, Math.min(1, num(tp.progress, 1)));
    const fill = n >= max ? cells : Math.floor(prog * cells);
    const bar = `[${'#'.repeat(fill)}${'.'.repeat(cells - fill)}]`;
    if (bar !== this._tpBar) {
      this._tpBar = bar;
      this.tpBar.textContent = bar;
    }
  }

  /** The wizard's spell strip: each key chip, the spell's mark (W D A L B), a cooldown count, and an
   *  active mark for the ward / Lumos (phase 1C). Only while a wand / staff is in hand. */
  _updateSpells() {
    const p = this.game.player, sp = this.game.spells;
    const w = p?.rig?.loadout?.weapon;
    const on = !!sp?.order && (w === 'wizard.wand' || w === 'wizard.staff');
    if (on !== this._spellsOn) {
      this._spellsOn = on;
      this.spellRow.classList.toggle('on', on);
      this.artRow.classList.toggle('on', on);
    }
    if (!on) return;
    const G = { ward: 'W', grim: 'G', bolt: 'A', lumos: 'L', broom: 'B' };
    const cast = p.state === 'cast' ? p.castId : null;
    for (let i = 0; i < this.spellCells.length; i++) {
      const id = sp.order[i];
      if (!id) continue;
      const c = this.spellCells[i];
      const cd = Math.max(0, num(sp.cd?.[id], 0));
      const active = (id === 'ward' && sp.ward?.t > 0) || (id === 'lumos' && sp.lumos?.on);
      const txt = cd > 0 ? String(Math.ceil(cd)) : G[id] ?? '?';
      if (txt !== c.txt) {
        c.txt = txt;
        c.mark.textContent = txt;
      }
      c.cell.classList.toggle('cd', cd > 0);
      c.cell.classList.toggle('active', !!active);
      c.cell.classList.toggle('casting', cast === id);
    }
    // the bosses' arts: which school (Z), each slot's mark, its cooldown count
    this._updateArts(p, sp, cast);
  }

  /** The six art chips of the school in hand (bossArts.js school / artAt / artCd). */
  _updateArts(p, sp, cast) {
    const school = ART_SCHOOLS[sp.school] ?? ART_SCHOOLS.ash;
    if (school.short !== this._artSchool) {
      this._artSchool = school.short;
      this.artLbl.textContent = school.short;
    }
    for (let i = 0; i < this.artCells.length; i++) {
      const id = sp.artAt?.(i) ?? null;
      const d = id ? sp.def?.(id) : null;
      const c = this.artCells[i];
      const cd = Math.max(0, num(sp.artCd?.[id], 0));
      const txt = !d ? '·' : cd > 0 ? String(Math.ceil(cd)) : d.mark ?? '?';
      if (txt !== c.txt) {
        c.txt = txt;
        c.mark.textContent = txt;
      }
      c.cell.classList.toggle('cd', cd > 0);
      c.cell.classList.toggle('casting', cast === id);
    }
  }

  _updateBoss(dt) {
    const d = this.game.dragon;
    if (this.bossOn && d) {
      const max = Math.max(1, num(d.maxHp, 1));
      const hp = Math.max(0, num(d.hp, max));
      // the damage counter sums consecutive HP losses (authoritative, independent of events)
      if (hp < this.bossHpLast - 0.01) {
        if (this.dmgT <= 0) this.dmgAcc = 0;
        this.dmgAcc += this.bossHpLast - hp;
        this.dmgT = DMG_FADE;
        this.bossDmg.textContent = String(Math.round(this.dmgAcc));
        this._setDmgShown(true);
      }
      this.bossHpLast = hp;
      this.bossBar.set(hp / max);
      if (this.lifeEls.length) {
        const left = num(d.lives?.left, this.lifeEls.length);
        if (left !== this._lives) {
          // a bar refilled for the next form is a new bar, not healing: no slow rise
          if (this._lives >= 0 && left < this._lives) this.bossBar.snap(hp / max);
          this._lives = left;
          this.lifeEls.forEach((e, i) => e.classList.toggle('gone', i >= left));
        }
      }
      // posture is polled too (authoritative); 'dragon:posture' only makes rises instant
      const pmax = num(d.maxPosture, 0);
      if (pmax > 0 && Number.isFinite(d.posture)) this.postBar.set(d.posture / pmax);
      const p2 = d.phase >= 2, p3 = d.phase >= 3;
      if (p2 !== this._p2) {
        this._p2 = p2;
        this.bossEl.classList.toggle('p2', p2);
      }
      if (p3 !== this._p3) {
        this._p3 = p3;
        this.bossEl.classList.toggle('p3', p3);
      }
    }
    if (this.dmgT > 0) {
      this.dmgT -= dt;
      if (this.dmgT <= 0) this._setDmgShown(false);
    }
    // BROKEN while the dragon says so; the event timer covers a dragon without the flag
    if (this.brokenT > 0) this.brokenT -= dt;
    const broken = this.bossOn && (typeof d?.broken === 'boolean' ? d.broken || this.brokenT > POSTURE.breakTime - 0.3 : this.brokenT > 0);
    if (broken !== this._broken) {
      this._broken = broken;
      this.bossEl.classList.toggle('broken', broken);
    }
    this.bossBar.update(dt);
    this.postBar.update(dt);
  }

  _setDmgShown(on) {
    if (on === this._dmgShown) return;
    this._dmgShown = on;
    this.bossDmg.classList.toggle('on', on);
  }

  _warn(err) {
    if (this._warned >= 5) return;
    this._warned++;
    console.error(`[hud] update failed${this._warned === 5 ? ' (further errors suppressed)' : ''}`, err);
  }
}
