import { el, num } from './dom.js';

// Compact hairline QUESTS rail directly under the square minimap (visible in Dense JS mode).
// Derives live progress checkmarks from the active stage, bonfire, player, boss, and multiplayer state.

export class QuestsPanel {
  constructor(game, parent) {
    this.game = game;
    this.root = el('div', 'ab-quests ab-play', null, parent);
    const head = el('div', 'ab-quests-head', null, this.root);
    el('span', 'ttl', 'QUESTS', head);
    this.countEl = el('span', 'cnt', '', head);
    this.body = el('div', 'ab-quests-body', null, this.root);
    this.acc = 1;
    this._sig = '';
  }

  _buildGroups() {
    const g = this.game;
    const id = String(g.level?.id ?? 'field').toLowerCase();
    const st = String(g.state ?? 'explore');
    const boss = g.dragon;
    const awake = !!boss && boss.state && boss.state !== 'sleeping';
    const bossDead = st === 'victory' || boss?.state === 'dead';
    const p = g.player;
    if (p?.position && !this._spawn) {
      this._spawn = { x: num(p.position.x), z: num(p.position.z) };
    }
    const moved = !!p?.position && !!this._spawn && Math.hypot(num(p.position.x) - this._spawn.x, num(p.position.z) - this._spawn.z) > 3;
    const rested = num(g.flow?.stats?.flasksUsed, 0) > 0 || num(g.flow?.restCooldown, 0) > 0;
    const hitOnce = num(g.flow?.stats?.hits, 0) > 0;
    const parried = num(g.flow?.stats?.parries, 0) > 0;
    const dodged = num(g.flow?.stats?.dodges, 0) > 0;
    const mpCount = g.mp?.active ? (g.mp.players?.size || 1) : 1;

    if (id === 'field') {
      return [
        {
          title: 'The Quiet Meadow',
          items: [
            [moved, 'Walk the hollow grass'],
            [rested || dodged, 'Test dodge & bonfire rest'],
            [!!g.hud?.inspector?._seenCraft, 'Inspect armor forge [K]'],
          ],
        },
        {
          title: 'Pilgrim Gear',
          items: [
            [!!g.hud?.inspector?._seenInv, 'Open satchel & gear [I]'],
            [parried || hitOnce, 'Practice blade or spell'],
            ...(mpCount > 1 ? [[true, `Party bound (${mpCount})`]] : [[false, 'Optional: Co-op lobby']]),
          ],
        },
      ];
    }

    if (id === 'i++' || id === 'iplusplus') {
      const px = num(p?.position?.x), pz = num(p?.position?.z);
      const seen = (this._visited ??= new Set());
      const zones = g.world?.forest?.zones ?? [];
      for (const zn of zones) {
        if (Math.hypot(px - zn.x, pz - zn.z) < zn.r + 6) seen.add(zn.id);
      }
      const skelKills = num(g.world?.forest?.ambience?.skeletons?.killed, 0);
      return [
        {
          title: 'Bones of the Brave',
          items: [
            [seen.has('cypressRidge'), 'Ascend Cypress Ridge'],
            [seen.has('cryptIsle'), 'Reach Overgrown Crypt Isle'],
            [seen.has('watchtower') || !!g.activeBuff, 'Light Watchtower Hearth Brazier'],
            [skelKills >= 3 || bossDead, `Purge skeletal patrol (${skelKills}/3)`],
          ],
        },
        {
          title: 'The Moon in the Fog',
          items: [
            [seen.has('moonwell'), 'Find the Mirror Moonwell'],
            [seen.has('floodedSanctum'), 'Cross the Flooded Sanctum'],
            [awake || bossDead, 'Rouse Ashvael, The False Dawn'],
            [bossDead, 'Vanquish Ashvael'],
          ],
        },
      ];
    }

    const bossLabel = String(boss?.name ?? (id === 'ash' ? 'Ash Disciple' : id === 'starless' ? 'Starless Lord' : 'Cinder Wyrm'));
    return [
      {
        title: 'Bones of the Brave',
        items: [
          [moved, 'Leave the bonfire clearing'],
          [awake || bossDead, `Rouse ${bossLabel}`],
          [hitOnce || parried || bossDead, 'Draw first blood'],
        ],
      },
      {
        title: 'Ashen Oath',
        items: [
          [boss?.phase >= 2 || bossDead, 'Survive phase ignition'],
          [bossDead, `Vanquish ${bossLabel}`],
        ],
      },
    ];
  }

  update(dt) {
    this.acc += dt;
    if (this.acc < 0.35) return;
    this.acc = 0;

    const groups = this._buildGroups();
    let done = 0;
    let total = 0;
    let sig = '';
    for (const grp of groups) {
      sig += grp.title + '|';
      for (const [ok, text] of grp.items) {
        total++;
        if (ok) done++;
        sig += (ok ? '1' : '0') + text + ';';
      }
    }
    if (sig === this._sig) return;
    this._sig = sig;
    this.countEl.textContent = `${done}/${total}`;
    this.body.textContent = '';

    for (const grp of groups) {
      const box = el('div', 'ab-q-grp', null, this.body);
      el('div', 'ab-q-ttl', grp.title, box);
      for (const [ok, text] of grp.items) {
        const row = el('div', `ab-q-item${ok ? ' done' : ''}`, null, box);
        el('span', 'mk', ok ? '✓' : '·', row);
        el('span', 'tx', text, row);
      }
    }
  }
}
