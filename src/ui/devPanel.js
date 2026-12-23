import { el } from './dom.js';
import {
  devState,
  subscribeDevState,
  setDevFlag,
  verifyDevPassphrase,
  changeDevPassphrase,
  lockDevMode,
  getLockoutRemainingMs,
} from '../core/devState.js';
import { POIS } from '../world/riverWorld/terrain.js';

// Password-protected Developer Vault (`F9` on PC / 5x tap version number in Options on Mobile).
// Strictly separates experimental, expanded, and archived systems from the sturdy Normal Game.

const CSS = `
.ab-dev-backdrop {
  position: fixed;
  inset: 0;
  z-index: 95;
  background: rgba(2, 5, 8, 0.72);
  display: none;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  font-family: var(--ab-mono, 'JetBrains Mono', Consolas, monospace);
}
.ab-dev-backdrop.on { display: flex; }

.ab-dev-lock, .ab-dev-panel {
  background: rgba(6, 10, 12, 0.94);
  border: 1px solid rgba(207, 214, 230, 0.24);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.72), inset 0 0 0 1px rgba(46, 204, 143, 0.08);
  color: #cfd6e6;
  font-size: 11px;
  line-height: 1.4;
}
.ab-dev-lock {
  width: min(360px, 92vw);
  padding: 18px 20px;
}
.ab-dev-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 10px;
  margin-bottom: 12px;
  border-bottom: 1px solid rgba(207, 214, 230, 0.14);
}
.ab-dev-title {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.16em;
  color: #e8ecf5;
}
.ab-dev-sub {
  font-size: 10px;
  color: #6ee7b7;
  letter-spacing: 0.1em;
}
.ab-dev-x {
  background: transparent;
  border: 1px solid rgba(207, 214, 230, 0.22);
  color: #cfd6e6;
  padding: 3px 8px;
  font: inherit;
  cursor: pointer;
}
.ab-dev-x:hover { border-color: #d8b86a; color: #fff; }
.ab-dev-input {
  width: 100%;
  background: rgba(0, 0, 0, 0.55);
  border: 1px solid rgba(207, 214, 230, 0.28);
  color: #f8fafc;
  padding: 9px 10px;
  font: inherit;
  letter-spacing: 0.1em;
  margin: 8px 0 10px;
  outline: none;
}
.ab-dev-input:focus { border-color: #d8b86a; }
.ab-dev-err {
  min-height: 16px;
  font-size: 10px;
  color: #f87171;
  margin-bottom: 8px;
}
.ab-dev-err.ok { color: #6ee7b7; }
.ab-dev-btn {
  width: 100%;
  min-height: 36px;
  background: rgba(207, 214, 230, 0.06);
  border: 1px solid rgba(207, 214, 230, 0.24);
  color: #e8ecf5;
  padding: 7px 10px;
  font: inherit;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ab-dev-btn:hover { border-color: #d8b86a; background: rgba(216, 184, 106, 0.10); }
.ab-dev-btn.on {
  border-color: rgba(110, 231, 183, 0.65);
  background: rgba(16, 185, 129, 0.12);
  color: #ecfdf5;
}
.ab-dev-btn.primary {
  border-color: #d8b86a;
  background: rgba(216, 184, 106, 0.16);
  color: #fff6dc;
  justify-content: center;
  font-weight: 700;
}
.ab-dev-btn.danger {
  border-color: rgba(248, 113, 113, 0.55);
  background: rgba(185, 28, 28, 0.16);
  color: #fee2e2;
  justify-content: center;
  font-weight: 700;
}
.ab-dev-btn .dot {
  font-size: 10px;
  color: #94a3b8;
}
.ab-dev-btn.on .dot { color: #6ee7b7; }

.ab-dev-panel {
  width: min(560px, 95vw);
  max-height: min(86vh, 720px);
  display: flex;
  flex-direction: column;
  padding: 14px 16px;
}
.ab-dev-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
  margin-bottom: 12px;
}
.ab-dev-tab {
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(207, 214, 230, 0.14);
  border-bottom: 2px solid transparent;
  color: #94a3b8;
  padding: 8px 4px;
  font: inherit;
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;
}
.ab-dev-tab.on {
  color: #fff6dc;
  border-color: rgba(207, 214, 230, 0.25);
  border-bottom-color: #d8b86a;
  background: rgba(216, 184, 106, 0.08);
}
.ab-dev-body {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 4px;
}
.ab-dev-pane { display: none; flex-direction: column; gap: 8px; }
.ab-dev-pane.on { display: flex; }
.ab-dev-sec {
  font-size: 10px;
  letter-spacing: 0.14em;
  color: #d8b86a;
  text-transform: uppercase;
  margin-top: 6px;
  padding-bottom: 3px;
  border-bottom: 1px solid rgba(216, 184, 106, 0.22);
}
.ab-dev-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
@media (max-width: 520px) {
  .ab-dev-tabs { grid-template-columns: repeat(2, 1fr); }
  .ab-dev-grid { grid-template-columns: 1fr; }
}
.ab-dev-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 10px;
  color: #cbd5e1;
}
.ab-dev-slider {
  width: 100%;
  accent-color: #6ee7b7;
}
.ab-dev-stats {
  position: fixed;
  left: 12px;
  bottom: 12px;
  z-index: 60;
  background: rgba(6, 10, 12, 0.84);
  border: 1px solid rgba(110, 231, 183, 0.35);
  color: #a7f3d0;
  padding: 6px 10px;
  font: 10px/1.4 var(--ab-mono, monospace);
  white-space: pre;
  pointer-events: none;
  display: none;
}
.ab-dev-stats.on { display: block; }
`;

function injectStyle() {
  const doc = globalThis.document;
  if (!doc || doc.getElementById('ab-dev-style')) return;
  const st = doc.createElement('style');
  st.id = 'ab-dev-style';
  st.textContent = CSS;
  doc.head?.appendChild?.(st);
}

const TABS = [
  { id: 'realms', label: 'DEV REALMS' },
  { id: 'features', label: 'DEV FEATURES' },
  { id: 'archive', label: 'ARCHIVE & WIP' },
  { id: 'player', label: 'PLAYER & RESET' },
];

const IPP_ZONES = [
  { label: 'Sanctuary', x: POIS.sanctuary.x, z: POIS.sanctuary.z },
  { label: 'Emerald Jungle', x: POIS.emeraldJungle.x, z: POIS.emeraldJungle.z },
  { label: 'Grand Waterfall', x: POIS.grandWaterfall.x + 12, z: POIS.grandWaterfall.z + 12 },
  { label: 'Hidden Grotto', x: POIS.hiddenGrotto.x, z: POIS.hiddenGrotto.z },
  { label: 'Stone Arch', x: POIS.stoneArch.x, z: POIS.stoneArch.z + 12 },
  { label: 'Mirror Lake', x: POIS.mirrorLake.x, z: POIS.mirrorLake.z + 24 },
  { label: 'Mountain Overlook', x: POIS.mountainOverlook.x, z: POIS.mountainOverlook.z },
  { label: "Dragon's Roost", x: POIS.dragonPeak.x, z: POIS.dragonPeak.z },
];

export class DevPanel {
  constructor(game, parent) {
    this.game = game;
    this.parent = parent;
    this.on = false;
    this.tab = 'realms';
    this._statsTimer = 0;
    this._fpsAcc = 0;
    this._fpsFrames = 0;
    this._lastFps = 60;
    this._controls = new Map();
    this._built = false;

    injectStyle();
    this.backdrop = el('div', 'ab-dev-backdrop', null, parent);
    this.backdrop.addEventListener('mousedown', (e) => {
      if (e.target === this.backdrop) this.close();
    });

    this.statsEl = el('div', 'ab-dev-stats', '', parent);
    this._buildLockCard();
    this._buildVaultPanel();
    this._bindKeys();
    subscribeDevState(() => this._sync());
    this._sync();
  }

  _buildLockCard() {
    this.lockCard = el('div', 'ab-dev-lock', null, this.backdrop);
    const head = el('div', 'ab-dev-head', null, this.lockCard);
    const left = el('div', '', null, head);
    el('div', 'ab-dev-title', 'DEV VAULT', left);
    el('div', 'ab-dev-sub', 'RESTRICTED ACCESS', left);
    const xBtn = el('button', 'ab-dev-x', '✕', head);
    xBtn.type = 'button';
    xBtn.addEventListener('click', () => this.close());

    el('div', '', 'Enter the Dev passphrase to unlock i++, Craft, Breathing Styles, Owl, Horse Mount, and archived sandbox tools.', this.lockCard);

    this.pwForm = el('form', '', null, this.lockCard);
    this.pwInput = el('input', 'ab-dev-input', null, this.pwForm);
    this.pwInput.type = 'password';
    this.pwInput.placeholder = 'Passphrase';
    this.pwInput.autocomplete = 'off';
    this.pwInput.setAttribute('aria-label', 'Developer Vault Passphrase');

    this.lockMsg = el('div', 'ab-dev-err', '', this.lockCard);
    const submit = el('button', 'ab-dev-btn primary', 'UNLOCK VAULT', this.pwForm);
    submit.type = 'submit';

    this.pwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = this.pwInput.value;
      this.pwInput.value = '';
      const res = await verifyDevPassphrase(val);
      if (res.ok) {
        this.lockMsg.textContent = '';
        this.lockMsg.classList.remove('ok');
        this.game.hud?.log?.('Dev Vault unlocked.', 'system');
        this._sync();
        this.setTab(this.tab);
      } else if (res.reason === 'lockout') {
        this.lockMsg.textContent = `Too many attempts. Try again in ${Math.ceil(res.waitMs / 1000)}s.`;
      } else if (res.reason === 'empty') {
        this.lockMsg.textContent = 'Enter a passphrase.';
      } else {
        this.lockMsg.textContent = res.waitMs > 0
          ? `Invalid passphrase. Cooldown ${Math.ceil(res.waitMs / 1000)}s.`
          : 'Invalid passphrase.';
      }
    });
  }

  _buildVaultPanel() {
    this.panel = el('div', 'ab-dev-panel', null, this.backdrop);
    const head = el('div', 'ab-dev-head', null, this.panel);
    const left = el('div', '', null, head);
    el('div', 'ab-dev-title', 'DEV VAULT', left);
    el('div', 'ab-dev-sub', 'UNLOCKED · SANDBOX CONTROL', left);
    const xBtn = el('button', 'ab-dev-x', 'CLOSE [F9]', head);
    xBtn.type = 'button';
    xBtn.addEventListener('click', () => this.close());

    const tabBar = el('div', 'ab-dev-tabs', null, this.panel);
    this.tabBtns = {};
    this.panes = {};
    const body = el('div', 'ab-dev-body', null, this.panel);

    for (const T of TABS) {
      const b = el('button', 'ab-dev-tab', T.label, tabBar);
      b.type = 'button';
      b.addEventListener('click', () => this.setTab(T.id));
      this.tabBtns[T.id] = b;
      this.panes[T.id] = el('div', 'ab-dev-pane', null, body);
    }

    this._buildRealmsTab(this.panes.realms);
    this._buildFeaturesTab(this.panes.features);
    this._buildArchiveTab(this.panes.archive);
    this._buildPlayerTab(this.panes.player);
    this._built = true;
  }

  _mkBtn(parent, label, onClick, cls = '') {
    const b = el('button', `ab-dev-btn ${cls}`.trim(), null, parent);
    b.type = 'button';
    el('span', '', label, b);
    b.addEventListener('click', onClick);
    return b;
  }

  _mkToggle(parent, key, label, onToggle) {
    const b = el('button', 'ab-dev-btn', null, parent);
    b.type = 'button';
    el('span', '', label, b);
    const dot = el('span', 'dot', 'OFF', b);
    b.addEventListener('click', () => {
      const next = !devState[key];
      setDevFlag(key, next);
      onToggle?.(next);
      this._sync();
    });
    this._controls.set(key, { btn: b, dot });
    return b;
  }

  _buildRealmsTab(pane) {
    el('div', 'ab-dev-sec', 'Expanded Dev Realm', pane);
    this._mkBtn(pane, 'Launch i++ (Duskmere Vale)', () => {
      this.game.pickLevel?.('i++');
    }, 'primary');

    el('div', 'ab-dev-sec', 'i++ Zone Teleports', pane);
    const zGrid = el('div', 'ab-dev-grid', null, pane);
    for (const z of IPP_ZONES) {
      this._mkBtn(zGrid, z.label, () => this._teleportTo(z.x, z.z, z.label));
    }

    el('div', 'ab-dev-sec', 'All Core Realms', pane);
    const rGrid = el('div', 'ab-dev-grid', null, pane);
    const allLevels = Array.isArray(this.game.allLevels) ? this.game.allLevels : (this.game.levels ?? []);
    for (const L of allLevels) {
      if (L.id === 'i++') continue;
      this._mkBtn(rGrid, L.name, () => this.game.pickLevel?.(L.id));
    }
    this._mkBtn(rGrid, 'Training Room', () => {
      const u = new URL(location.href);
      u.searchParams.set('level', 'cinderwood');
      u.searchParams.set('stage', 'lab');
      location.assign(u.toString());
    });
  }

  _buildFeaturesTab(pane) {
    el('div', 'ab-dev-sec', 'Toggleable Live Systems', pane);
    this._mkToggle(pane, 'enableCraft', 'Crafting & 3D Rune Inspector [K]');
    this._mkBtn(pane, 'Open Rune Inspector Now', () => {
      setDevFlag('enableCraft', true);
      this.close();
      this.game.hud?.inspector?.toggleCraft?.(true);
    });

    this._mkToggle(pane, 'enableBreathingStyles', 'Breathing Styles & Form Stances [Q]');
    this._mkToggle(pane, 'enableOwl', 'The Owl Companion & Owl Post', (on) => {
      this.game.owl?.setActive?.(on);
    });

    el('div', 'ab-dev-sec', 'Horse Mount (Dev Vault)', pane);
    this._mkToggle(pane, 'enableHorseMount', 'Enable Starlit Horse Mount [E]', (on) => {
      this.game.player?.horse?.setActive?.(on, { summon: on });
    });
    const hGrid = el('div', 'ab-dev-grid', null, pane);
    this._mkBtn(hGrid, 'Summon Horse Here', () => {
      setDevFlag('enableHorseMount', true);
      this.game.player?.horse?.setActive?.(true, { summon: true });
      this.game.hud?.log?.('Summoned Starlit Horse beside player.', 'system');
      this.close();
    });
    this._mkBtn(hGrid, 'Dismiss Horse', () => {
      setDevFlag('enableHorseMount', false);
      this.game.player?.horse?.setActive?.(false);
    });

    el('div', 'ab-dev-sec', 'Rideable Dragon Tuning (Default Public Mount [G])', pane);
    this._mkToggle(pane, 'enableDragonMount', 'Show Rideable Dragon [G]', (on) => {
      if (on) this.game.player?.dragonMount?.summonNearPlayer?.();
      else this.game.player?.dragonMount?.enable?.(false);
    });
    const dGrid = el('div', 'ab-dev-grid', null, pane);
    this._mkBtn(dGrid, 'Summon & Mount', () => {
      setDevFlag('enableDragonMount', true);
      this.game.player?.dragonMount?.toggleMount?.();
      this.close();
    });
    this._mkBtn(dGrid, 'Respawn at Clearing', () => {
      setDevFlag('enableDragonMount', true);
      this.game.player?.dragonMount?.spawnForLevel?.();
    });

    const scaleRow = el('div', 'ab-dev-row', null, pane);
    el('span', '', 'Dragon Scale (Dev Override)', scaleRow);
    this.scaleLbl = el('span', '', `${devState.dragonScale.toFixed(1)}×`, scaleRow);
    this.scaleSlider = el('input', 'ab-dev-slider', null, pane);
    this.scaleSlider.type = 'range';
    this.scaleSlider.min = '0.7';
    this.scaleSlider.max = '2.0';
    this.scaleSlider.step = '0.05';
    this.scaleSlider.value = String(devState.dragonScale);
    this.scaleSlider.addEventListener('input', () => {
      const v = Number(this.scaleSlider.value);
      setDevFlag('dragonScale', v);
      this.game.player?.dragonMount?.setScale?.(v);
      this.scaleLbl.textContent = `${v.toFixed(2)}×`;
    });
  }

  _buildArchiveTab(pane) {
    el('div', 'ab-dev-sec', 'Prototype & Archived Triggers', pane);
    this._mkToggle(pane, 'eclipseOverride', 'Solar Eclipse Override', (on) => {
      const a = this.game.world?.ambience;
      if (a?.setTimeOfDay) a.setTimeOfDay(on ? 0.88 : 0.14);
    });
    const aGrid = el('div', 'ab-dev-grid', null, pane);
    this._mkBtn(aGrid, 'Lightning Burst', () => {
      const p = this.game.player?.position ?? { x: 0, z: 0 };
      this.game.world?.ambience?.triggerLightning?.(p.x + 12, p.z - 8, this.game);
    });
    this._mkBtn(aGrid, 'Spell Clash Test', () => {
      const p = this.game.player?.position ?? { x: 0, z: 0 };
      this.game.fx?.add?.spawn?.(p.x, (this.game.world?.heightAt?.(p.x, p.z) ?? 0) + 1.6, p.z + 2, 0, 1.5, 0, 0.7, 0.9, 1.6, 0.9, 0.3, 1.0);
      this.game.shake?.(0.45);
      this.game.hud?.log?.('Archive: Spell Clash burst triggered.', 'system');
    });
    this._mkBtn(aGrid, 'Spawn Skeletal Patrol', () => {
      this.game.world?.ambience?.skeletons?.spawnWave?.(this.game.player?.position);
      this.game.hud?.log?.('Archive: Skeletal Patrol alert triggered.', 'system');
    });
    this._mkBtn(aGrid, 'Veyra NPC Spawn', () => {
      this.game.hud?.log?.('Archive: Veyra NPC placeholder beacon pinged near Sanctuary.', 'system');
      this._teleportTo(POIS.sanctuary.x + 5, POIS.sanctuary.z - 3, 'Veyra Beacon');
    });
    this._mkBtn(aGrid, 'Clear Scorch Marks', () => {
      this.game.world?.scorch?.reset?.();
      this.game.hud?.log?.('Scorch marks cleared.', 'system');
    });
    this._mkBtn(aGrid, 'Toggle Debug Stats', () => {
      setDevFlag('debugStats', !devState.debugStats);
      this._sync();
    });

    el('div', 'ab-dev-sec', 'Boss & AI Controls', pane);
    this._mkToggle(pane, 'bossAiPaused', 'Freeze Boss AI');
    const bGrid = el('div', 'ab-dev-grid', null, pane);
    this._mkBtn(bGrid, 'Reset Boss Fight', () => this.game.flow?.retry?.());
    this._mkBtn(bGrid, 'Defeat Active Boss', () => {
      const b = this.game.boss ?? this.game.dragon;
      if (b?.alive) b.takeDamage?.(1e7, { source: 'dev' });
    });

    el('div', 'ab-dev-sec', 'Fog & Atmosphere Override', pane);
    this._mkBtn(pane, 'Reset Fog to Biome Default', () => {
      setDevFlag('fogNear', null);
      setDevFlag('fogFar', null);
    });
    const fogRow = el('div', 'ab-dev-row', null, pane);
    el('span', '', 'Fog Far Distance', fogRow);
    this.fogLbl = el('span', '', 'Auto', fogRow);
    this.fogSlider = el('input', 'ab-dev-slider', null, pane);
    this.fogSlider.type = 'range';
    this.fogSlider.min = '30';
    this.fogSlider.max = '260';
    this.fogSlider.step = '5';
    this.fogSlider.value = '130';
    this.fogSlider.addEventListener('input', () => {
      const v = Number(this.fogSlider.value);
      setDevFlag('fogFar', v);
      if (this.game.U?.uFogFar) this.game.U.uFogFar.value = v;
      this.fogLbl.textContent = `${v} m`;
    });
  }

  _buildPlayerTab(pane) {
    el('div', 'ab-dev-sec', 'Player Cheats & Utilities', pane);
    this._mkToggle(pane, 'godMode', 'God Mode (Invulnerable)');
    this._mkToggle(pane, 'freeCam', 'Free-Cam / Noclip Toggle');
    const pGrid = el('div', 'ab-dev-grid', null, pane);
    this._mkBtn(pGrid, 'Full Heal & Flasks', () => {
      const p = this.game.player;
      if (!p) return;
      p.hp = p.maxHp ?? 100;
      p.guard = 100;
      p.flasks = p.maxFlasks ?? 5;
      this.game.hud?.log?.('Player fully restored.', 'system');
    });
    this._mkBtn(pGrid, 'Toggle Dense / Classic', () => {
      this.game.toggleRenderPreset?.();
    });

    const spdRow = el('div', 'ab-dev-row', null, pane);
    el('span', '', 'Speed Multiplier', spdRow);
    this.spdLbl = el('span', '', `${devState.speedMul.toFixed(1)}×`, spdRow);
    this.spdSlider = el('input', 'ab-dev-slider', null, pane);
    this.spdSlider.type = 'range';
    this.spdSlider.min = '0.5';
    this.spdSlider.max = '3.0';
    this.spdSlider.step = '0.1';
    this.spdSlider.value = String(devState.speedMul);
    this.spdSlider.addEventListener('input', () => {
      const v = Number(this.spdSlider.value);
      setDevFlag('speedMul', v);
      this.spdLbl.textContent = `${v.toFixed(1)}×`;
    });

    el('div', 'ab-dev-sec', 'Dev Vault Security', pane);
    this.newPwForm = el('form', '', null, pane);
    this.newPwInput = el('input', 'ab-dev-input', null, this.newPwForm);
    this.newPwInput.type = 'password';
    this.newPwInput.placeholder = 'New Dev passphrase (min 4 chars)';
    this.newPwInput.autocomplete = 'new-password';
    this.newPwMsg = el('div', 'ab-dev-err', '', this.newPwForm);
    const chBtn = el('button', 'ab-dev-btn', 'Update Passphrase (SHA-256)', this.newPwForm);
    chBtn.type = 'submit';
    this.newPwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = this.newPwInput.value;
      this.newPwInput.value = '';
      const r = await changeDevPassphrase(val);
      this.newPwMsg.classList.toggle('ok', r.ok);
      this.newPwMsg.textContent = r.ok ? 'Passphrase updated & hashed.' : 'Passphrase must be at least 4 characters.';
    });

    this._mkBtn(pane, 'Lock & Return to Normal Mode', () => {
      this.lockAndRestore();
    }, 'danger');
  }

  _teleportTo(x, z, label = '') {
    const p = this.game.player;
    if (!p?.position) return;
    p.position.x = x;
    p.position.z = z;
    if (p.dragonMount?.active) {
      p.dragonMount.position.x = x;
      p.dragonMount.position.z = z;
    }
    this.game.hud?.log?.(`Teleported to ${label || `${x}, ${z}`}.`, 'system');
  }

  lockAndRestore() {
    this.game.owl?.setActive?.(false);
    this.game.player?.horse?.setActive?.(false);
    this.game.hud?.inspector?.toggleCraft?.(false);
    lockDevMode();
    // Keep the Rideable Dragon active as the default public mount at sleek 1.0x scale
    this.game.player?.dragonMount?.setScale?.(1.0);
    this.game.player?.dragonMount?.enable?.(true);
    this.close();
    this.game.hud?.log?.('Dev Vault locked. Returned to Normal Mode.', 'system');
    // If currently inside Dev-only realm i++, return cleanly to default stable realm
    if (this.game.level?.id === 'i++') {
      this.game.pickLevel?.('field');
    }
  }

  _bindKeys() {
    if (typeof addEventListener !== 'function') return;
    addEventListener('keydown', (e) => {
      if (e.code === 'F9') {
        e.preventDefault();
        this.toggle();
      } else if (e.code === 'Escape' && this.on) {
        e.preventDefault();
        this.close();
      }
    });
  }

  setTab(id) {
    if (!this.panes[id]) id = 'realms';
    this.tab = id;
    for (const T of TABS) {
      this.tabBtns[T.id]?.classList.toggle('on', T.id === id);
      this.panes[T.id]?.classList.toggle('on', T.id === id);
    }
  }

  open() {
    this.on = true;
    this.backdrop.classList.add('on');
    this._sync();
    if (!devState.devUnlocked) {
      const waitMs = getLockoutRemainingMs();
      this.lockMsg.textContent = waitMs > 0 ? `Cooldown active (${Math.ceil(waitMs / 1000)}s).` : '';
      this.pwInput?.focus?.();
    }
  }

  close() {
    this.on = false;
    this.backdrop.classList.remove('on');
  }

  toggle() {
    if (this.on) this.close();
    else this.open();
  }

  _sync() {
    const unlocked = devState.devUnlocked;
    this.lockCard.style.display = unlocked ? 'none' : 'block';
    this.panel.style.display = unlocked ? 'flex' : 'none';
    for (const [key, { btn, dot }] of this._controls) {
      const on = Boolean(devState[key]);
      btn.classList.toggle('on', on);
      dot.textContent = on ? 'ON' : 'OFF';
    }
    if (this.scaleLbl) this.scaleLbl.textContent = `${devState.dragonScale.toFixed(2)}×`;
    if (this.spdLbl) this.spdLbl.textContent = `${devState.speedMul.toFixed(1)}×`;
    this.statsEl.classList.toggle('on', unlocked && devState.debugStats);
  }

  update(dt) {
    if (!devState.devUnlocked || !devState.debugStats) return;
    this._fpsAcc += dt;
    this._fpsFrames += 1;
    this._statsTimer += dt;
    if (this._statsTimer >= 0.25) {
      this._lastFps = Math.round(this._fpsFrames / Math.max(0.001, this._fpsAcc));
      this._fpsAcc = 0;
      this._fpsFrames = 0;
      this._statsTimer = 0;
      const p = this.game.player?.position ?? { x: 0, y: 0, z: 0 };
      const info = this.game.renderer?.info?.render ?? {};
      const biome = this.game.world?.biomeAt?.(p.x, p.z) ?? this.game.level?.id ?? '';
      this.statsEl.textContent = [
        `DEV STATS · ${this._lastFps} FPS · ${(dt * 1000).toFixed(1)} ms`,
        `pos ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)} · ${biome}`,
        `calls ${info.calls ?? 0} · tris ${info.triangles ?? 0}`,
      ].join('\n');
    }
  }
}
