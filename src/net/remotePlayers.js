// Remote players, synced spells, horses, owls, nameplates and duel PvP (ADR-142).
//
// Each peer gets a REAL AVADRA hero rig (buildHero + the look's tint) driven by HeroAnimator through
// a small pilot proxy, plus a DOM nameplate/HP bar projected above the head. Snapshots are
// interpolated with exponential smoothing (dead-reckoning between 18 Hz packets). All per-peer
// objects are disposed on leave. Remote effects are glyph/fire-field only (house style) and their
// particle counts drop when the frame rate is low or several casts land together.

import * as THREE from 'three';
import { buildHero, tintHero, installLean, PLAYER_SCALE } from '../entities/player/model.js';
import { HERO_LOOKS } from '../entities/player/gear/looks.js';
import { HeroAnimator } from '../entities/player/anim.js';
import { LIGHT, HEAVY } from '../entities/player/combat.js';
import { MagicalHorse } from '../entities/horse/horse.js';
import { OwlCompanion } from '../entities/owl.js';
import { WAND_CASTS, SPELLS } from '../entities/player/spells.js';
import { ScreenProjector } from '../ui/project.js';
import { el } from '../ui/dom.js';
import { EMOTES } from './protocol.js';

const REMOTE_STATES = new Set(['idle', 'run', 'sprint', 'block', 'charge', 'roll', 'dead', 'knockdown', 'stagger', 'heal', 'cast', 'attack', 'ride', 'fly']);
const MOBILE_OWL_CAP = 4;
const _v = new THREE.Vector3();

export class RemotePlayers {
  constructor(game, session) {
    this.game = game;
    this.session = session;
    this.group = new THREE.Group();
    this.group.name = 'remotePlayers';
    game.scene?.add(this.group);
    this.list = new Map(); // peerId → remote record
    this.projectiles = [];
    this.activeCasts = 0;
    this.proj = new ScreenProjector(game);
    this.layer = el('div', 'ab-mp-tags', null, game.hud?.root ?? document.getElementById('ui') ?? document.body);
    this._offs = [];
    this._bindEvents();
    this._bindSession();
  }

  _bindSession() {
    const s = this.session;
    if (!s?.on) return;
    this._offs.push(s.on('snapshot', ({ id, snapshot }) => this.upsert(id, snapshot)));
    this._offs.push(s.on('roster', (roster) => this._syncRoster(roster)));
    this._offs.push(s.on('peerLeave', (id) => this.remove(id)));
    this._offs.push(s.on('disconnected', () => this.clear()));
    this._offs.push(s.on('event', (e) => {
      if (e.kind === 'spellCast') this._onSpellCast(e.from, e.data);
      else if (e.kind === 'meleeSwing') this._onMelee(e.from, e.data);
      else if (e.kind === 'respawn') {
        const r = this.list.get(e.from);
        if (r) r.target.set(e.data.x, 0, e.data.z);
        this._burst(e.data.x, 1.0, e.data.z, 8, [0.7, 0.8, 1.4]);
      }
    }));
    this._offs.push(s.on('emote', ({ id, emoteId }) => this._onEmote(id, emoteId)));
    this._offs.push(s.on('bossState', (b) => this._syncBoss(b)));
  }

  _bindEvents() {
    const ev = this.game.events;
    if (!ev?.on) return;
    const remember = (name, fn) => {
      const off = ev.on(name, (d) => {
        try { fn(d && typeof d === 'object' ? d : {}); } catch (err) { console.error(`[mp] ${name}`, err); }
      });
      if (typeof off === 'function') this._offs.push(off);
    };
    remember('player:cast', (d) => this._sendCast(d.spell ?? d.name));
    remember('player:attack', (d) => this._sendMelee(d));
    remember('player:wand', (d) => {
      // the wand event fires at release; the cast event already announced the cast animation
      this._duelSpellHit(d.cast, null, d.hits);
    });
    remember('player:spell', (d) => {
      const def = this.game.spells?.def?.(d.spell);
      if (def?.damage) this._duelSpellHit(d.spell, null);
      this._sendBossHitFromLocal(def, d.spell);
    });
    remember('player:hitDragon', (d) => {
      if (!this.session?.connected || this.session.isHost || this.session.mode !== 'raid') return;
      // client-side melee/plunge contact is reported to the host for authority
      if (d?.damage > 0) this.session.sendBossHit?.(d.damage, d.kind || 'melee', d.part || 'body');
    });
  }

  _sendCast(spellId) {
    const s = this.session;
    if (!s?.connected || !spellId) return;
    const p = this.game.player;
    if (!p) return;
    const yaw = p.yaw ?? 0;
    const origin = gamePos(p);
    s.sendEvent('spellCast', {
      spellId,
      origin: [origin.x, 1.2, origin.z],
      dir: [Math.sin(yaw), 0, Math.cos(yaw)],
      yaw,
      comboStep: p._wandCombo ?? 0,
    });
  }

  _sendMelee(d) {
    const s = this.session;
    if (!s?.connected) return;
    const p = this.game.player;
    s.sendEvent('meleeSwing', { kind: d.kind ?? 'light', combo: d.combo ?? 0, yaw: p?.yaw ?? 0 });
    if (s.mode === 'duel') this._duelMeleeHit(d);
  }

  _sendBossHitFromLocal(def, spellId) {
    const s = this.session;
    if (!s?.connected || s.isHost || s.mode !== 'raid') return;
    if (!def?.damage || !this.game.dragon) return;
    // Bolt / destructive / avada land on the local copy too; report the contact to the host.
    s.sendBossHit?.(def.damage, spellId, 'body');
  }

  _syncRoster(roster) {
    const live = new Set();
    for (const r of roster) {
      if (!r.id || r.id === this.session.localId) continue;
      live.add(r.id);
      const rec = this.list.get(r.id);
      if (rec) {
        rec.name = r.name;
        rec.charClass = r.charClass;
        rec.host = !!r.host;
        this._paintTag(rec);
      } else if (this.session.snapshots?.has(r.id)) {
        this.upsert(r.id, this.session.snapshots.get(r.id));
      }
    }
    for (const id of [...this.list.keys()]) if (!live.has(id)) this.remove(id);
  }

  _makeAvatar(id, charClass, snapshot) {
    const g = this.game;
    const L = HERO_LOOKS[charClass] ?? HERO_LOOKS.wizard;
    const rig = buildHero(g.U, L.loadout);
    tintHero(rig.materials, L.tint);
    const root = rig.root;
    root.name = `remote-${id}`;
    const pos = root.position;
    pos.set(snapshot.x, snapshot.y, snapshot.z);
    root.rotation.y = snapshot.yaw;
    const vel = { x: snapshot.vx, z: snapshot.vz };
    const pilot = {
      game: g,
      position: pos,
      yaw: snapshot.yaw,
      state: 'idle',
      stateT: 0,
      animT: 0,
      castId: null,
      look: charClass,
      atk: { def: null, pending: false, t: 0, relT: 0, hitAt: 0 },
      groundVel: vel,
      kb: { x: 0, z: 0 },
      chargeK: 0,
      releaseK: 0,
      recoil: 0,
      lockOn: false,
      guardHold: 0,
      updraft: 0,
      drawScale: PLAYER_SCALE,
      enterN: 0,
    };
    const anim = new HeroAnimator(rig, pilot, null, { freeHand: true });
    const lean = installLean(root, PLAYER_SCALE);
    this.group.add(root);

    // DOM nameplate + thin HP bar
    const node = el('div', 'ab-mp-tag', null, this.layer);
    const name = el('span', 'ab-mp-name', '', node);
    const bar = el('span', 'ab-mp-bar', null, node);
    const fill = el('i', 'ab-mp-fill', null, bar);
    const emote = el('span', 'ab-mp-emote', '', node);
    const tag = { node, name, fill, emote };

    const rec = {
      id, charClass, rig, root, pos, pilot, anim, lean, tag,
      vel,
      target: new THREE.Vector3(snapshot.x, snapshot.y, snapshot.z),
      yawTarget: snapshot.yaw,
      snapshot,
      name: id.slice(0, 6), host: false,
      castT: 0, meleeT: 0, emoteT: 0,
      horse: null, horseOn: false,
      owl: null, owlOn: false, owlTarget: new THREE.Vector3(snapshot.owlX, snapshot.owlY, snapshot.owlZ),
      projectiles: [],
    };
    this._paintTag(rec);
    this.list.set(id, rec);
    this._applyState(rec, snapshot);
    return rec;
  }

  _paintTag(rec) {
    const t = rec.tag;
    t.name.textContent = `${rec.host ? '♛ ' : ''}${rec.name}`;
    const snap = rec.snapshot;
    const hp = snap ? Math.max(0, Math.min(1, (snap.hp ?? 1) / Math.max(1, snap.maxHp ?? 1))) : 1;
    t.fill.style.width = `${(hp * 100).toFixed(0)}%`;
  }

  upsert(id, snapshot) {
    if (!id || id === this.session.localId || !snapshot) return null;
    let rec = this.list.get(id);
    if (!rec) {
      const roster = this.session.roster?.get(id);
      rec = this._makeAvatar(id, roster?.charClass ?? snapshot.charClass, snapshot);
      if (roster) { rec.name = roster.name; rec.host = !!roster.host; this._paintTag(rec); }
      return rec;
    }
    rec.snapshot = snapshot;
    // dead-reckoning target: extrapolate briefly by velocity (clamped), then smooth to it
    const lead = 0.05;
    rec.target.set(snapshot.x + snapshot.vx * lead, snapshot.y, snapshot.z + snapshot.vz * lead);
    rec.yawTarget = snapshot.yaw;
    rec.vel.x = snapshot.vx;
    rec.vel.z = snapshot.vz;
    this._applyState(rec, snapshot);
    this._paintTag(rec);
    return rec;
  }

  _applyState(rec, snap) {
    const p = rec.pilot;
    let st = snap.anim;
    if (!REMOTE_STATES.has(st)) st = 'idle';
    if (st === 'ride') st = 'horseRide';
    if (st === 'fly') st = 'ride';
    if (rec.castT > 0) st = 'cast';
    else if (rec.meleeT > 0) st = 'attack';
    if (p.state !== st) {
      p.state = st;
      p.stateT = 0;
      if (st === 'dead') rec.anim.play('dead', 0.12);
      else if (st === 'cast') rec.anim.play('cast', 0.1);
      else if (st === 'attack') rec.anim.play('attack', 0.08);
      else if (st === 'horseRide') rec.anim.play('horseRide', 0.12);
      else if (st === 'ride') rec.anim.play('ride', 0.12);
      else rec.anim.play('loco', 0.14);
    }
    // keep the cast def readable by castPose
    p.look = snap.charClass;
  }

  /** A remote spell begins: cast pose + effect replay. */
  _onSpellCast(from, d) {
    const rec = this.list.get(from);
    if (!rec) return;
    const spellId = d.spellId;
    const def = (this.game.spells?.def?.(spellId)) ?? WAND_CASTS[spellId] ?? SPELLS[spellId] ?? null;
    rec.castT = Math.max(0.25, Number(def?.castTime) || 0.4);
    rec.pilot.castId = spellId;
    rec.pilot.state = 'cast';
    rec.pilot.stateT = 0;
    rec.pilot.enterN = (rec.pilot.enterN ?? 0) + 1;
    rec.anim.play('cast', 0.08);
    this._playSpell(from, spellId, d);
  }

  _onMelee(from, d) {
    const rec = this.list.get(from);
    if (!rec) return;
    const combo = Math.max(0, Math.min(4, Number(d.combo) || 0));
    const def = d.kind === 'heavy' ? HEAVY[Math.min(HEAVY.length - 1, combo)] : LIGHT[Math.min(LIGHT.length - 1, combo)];
    rec.pilot.state = 'attack';
    rec.pilot.stateT = 0;
    rec.pilot.atk = { def, pending: false, t: 0, relT: 0, hitAt: 0 };
    rec.anim.play('attack', 0.06);
    rec.meleeT = Math.max(0.3, (def?.windup ?? 0.15) + (def?.active ?? 0.15) + (def?.recover ?? 0.2));
    // a quick white arc of sparks in front of the remote blade
    const x = rec.target.x + Math.sin(d.yaw || rec.yawTarget) * 1.6;
    const z = rec.target.z + Math.cos(d.yaw || rec.yawTarget) * 1.6;
    this._burst(x, 1.15, z, 5 * this._fxScale(), [0.85, 0.9, 1.15]);
  }

  _onEmote(id, emoteId) {
    const def = EMOTES.find((e) => e.id === emoteId) ?? EMOTES[0];
    if (id === this.session.localId) {
      const p = this.game.player?.position;
      if (p) this._floatGlyph(def.glyph, p.x, 2.3, p.z);
      return;
    }
    const rec = this.list.get(id);
    if (!rec) return;
    rec.emoteT = 1.5;
    rec.tag.emote.textContent = `${def.glyph} ${def.label}`;
    rec.tag.node.classList.add('emote');
    this._floatGlyph(def.glyph, rec.target.x, 2.35, rec.target.z);
  }

  _fxScale() {
    const fps = this.game.fps ?? 60;
    const many = this.activeCasts >= 4;
    if (many || (fps > 0 && fps < 45)) return 0.35;
    return 1;
  }

  _spawnFire(o, n) {
    const fx = this.game.fx?.fire;
    if (!fx?.spawn) return;
    for (let i = 0; i < n; i++) {
      fx.spawn({
        x: o.x + (Math.random() - 0.5) * (o.spread ?? 0.5),
        y: o.y + (Math.random() - 0.5) * (o.spread ?? 0.5),
        z: o.z + (Math.random() - 0.5) * (o.spread ?? 0.5),
        vx: (o.vx ?? 0) + (Math.random() - 0.5) * 0.8,
        vy: (o.vy ?? 0.3) + Math.random() * 0.6,
        vz: (o.vz ?? 0) + (Math.random() - 0.5) * 0.8,
        life: o.life ?? 0.35, size: o.size ?? 0.45, sizeEnd: 0.08,
        heat: o.heat ?? 1.4, heatEnd: 0.1, kind: o.kind ?? 'steel', drag: 2, gravity: 0.4,
      });
    }
  }

  _burst(x, y, z, n, color = [1.2, 1.8, 2.4]) {
    const fx = this.game.fx?.add;
    if (!fx?.spawn) return;
    for (let i = 0; i < n; i++) {
      fx.spawn({
        x, y, z,
        vx: (Math.random() - 0.5) * 3.2, vy: 0.4 + Math.random() * 1.8, vz: (Math.random() - 0.5) * 3.2,
        life: 0.3 + Math.random() * 0.25, size: 0.11, sizeEnd: 0.01,
        glyph: ["'", '^', '*', '+'][i % 4], color, alpha: 0.9, alphaEnd: 0, drag: 2, gravity: 1.2,
      });
    }
  }

  _floatGlyph(glyph, x, y, z) {
    const fx = this.game.fx?.add;
    if (!fx?.spawn) return;
    fx.spawn({
      x, y, z, vx: 0, vy: 0.65, vz: 0, life: 1.25, size: 0.22, sizeEnd: 0.12,
      glyph: glyph || '^', color: [1.55, 1.15, 0.5], alpha: 1, alphaEnd: 0, drag: 0.4, gravity: 0, flicker: 0.2,
    });
  }

  _playSpell(from, spellId, d) {
    const rec = this.list.get(from);
    const ox = d.origin?.[0] ?? rec?.target.x ?? 0;
    const oz = d.origin?.[2] ?? rec?.target.z ?? 0;
    const dx = d.dir?.[0] ?? Math.sin(d.yaw ?? 0);
    const dz = d.dir?.[2] ?? Math.cos(d.yaw ?? 0);
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    this.activeCasts++;
    setTimeout(() => { this.activeCasts = Math.max(0, this.activeCasts - 1); }, 500);
    const k = this._fxScale();
    const wand = spellId?.startsWith?.('wand');
    if (spellId === 'wandWave') {
      const range = 9.5;
      const n = Math.max(6, Math.round(42 * k));
      for (let i = 0; i < n; i++) {
        const a = Math.atan2(ux, uz) + (Math.random() * 2 - 1) * 0.8;
        const r = 0.8 + Math.random() * range * 0.85;
        const col = [0.45, 0.8, 1.35];
        this._spawnFire({ x: ox + Math.sin(a) * r, y: 0.25 + Math.random() * 1.5, z: oz + Math.cos(a) * r, spread: 0.7, vx: Math.sin(a) * 2.4, vz: Math.cos(a) * 2.4, size: 0.55, life: 0.42, kind: i % 3 ? 'steel' : 'void' }, 1);
      }
      this.game.world?.gust?.(ox + ux * 2.6, oz + uz * 2.6, 2.4, 11);
      this._burst(ox + ux * 1.6, 1.2, oz + uz * 1.6, Math.round(16 * k), [0.7, 1.2, 1.8]);
      return;
    }
    if (wand) {
      const def = WAND_CASTS[spellId];
      const count = def?.count ?? 1;
      const speed = def?.speed ?? 32;
      const life = (def?.range ?? 26) / speed;
      for (let c = 0; c < count; c++) {
        const off = count > 1 ? (c - (count - 1) / 2) * (def?.spread ?? 0.13) : 0;
        const ca = Math.cos(off), sa = Math.sin(off);
        const vx = (ux * ca - uz * sa) * speed, vz = (ux * sa + uz * ca) * speed;
        this.projectiles.push({ x: ox + ux * 0.35, y: 1.15, z: oz + uz * 0.35, vx, vz, life, color: [0.5, 1.0, 1.6], trailT: 0, size: spellId === 'wandPulse' ? 0.65 : 0.4 });
      }
      this._burst(ox + ux * 0.4, 1.2, oz + uz * 0.4, Math.round((spellId === 'wandPulse' ? 9 : 5) * k), [0.65, 1.25, 1.8]);
      return;
    }
    switch (spellId) {
      case 'ward': {
        // blue-fire circle + blue-ash scorch
        const n = Math.max(10, Math.round(36 * k));
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          this._spawnFire({ x: ox + Math.cos(a) * 2.4, y: 0.15, z: oz + Math.sin(a) * 2.4, spread: 0.2, vy: 0.5, size: 0.42, life: 0.7, heat: 1.3, kind: 'void' }, 1);
        }
        this.game.world?.scorch?.burnCircle?.(ox, oz, 2.6, 0.55, 0.4);
        break;
      }
      case 'destruct': {
        const tx = ox + ux * 12, tz = oz + uz * 12;
        this._spawnFire({ x: tx, y: 0.6, z: tz, spread: 4.5, size: 0.8, life: 0.55, heat: 1.8, kind: 'fire' }, Math.max(8, Math.round(28 * k)));
        this.game.world?.impact?.(tx, tz, 3.2, 30, { kind: 'blast', by: 'world' });
        this._burst(tx, 1.0, tz, Math.round(18 * k), [1.5, 0.8, 0.35]);
        break;
      }
      case 'bolt': {
        this.projectiles.push({ x: ox, y: 1.2, z: oz, vx: ux * 26, vz: uz * 26, life: 30 / 26, color: [1.2, 0.5, 1.8], trailT: 0, size: 0.45 });
        break;
      }
      case 'avada': {
        const n = Math.max(8, Math.round(30 * k));
        for (let i = 0; i < n; i++) {
          const r = (i / n) * 28;
          this._spawnFire({ x: ox + ux * r, y: 1.2, z: oz + uz * r, spread: 0.5, size: 0.5, life: 0.35, heat: 1.7, kind: 'steel' }, 1);
        }
        this._burst(ox + ux * 26, 1.2, oz + uz * 26, Math.round(18 * k), [0.35, 1.8, 0.55]);
        break;
      }
      case 'grim': {
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          this._spawnFire({ x: ox + Math.cos(a) * 2.2, y: 0.8, z: oz + Math.sin(a) * 2.2, spread: 0.6, size: 0.55, life: 0.8, heat: 1.2, kind: 'void' }, Math.max(2, Math.round(6 * k)));
        }
        break;
      }
      case 'lumos': {
        this._burst(ox, 1.6, oz, Math.round(8 * k), [1.0, 1.0, 0.8]);
        break;
      }
      default:
        this._burst(ox, 1.2, oz, Math.round(6 * k));
        break;
    }
  }

  // ---------------------------------------------------------------- duel PvP
  _aimAndCheck(range, coneDot, hit) {
    const s = this.session;
    if (!s?.connected || s.mode !== 'duel') return;
    const p = this.game.player?.position;
    if (!p) return;
    const yaw = this.game.player.yaw ?? 0;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const rec of this.list.values()) {
      const x = rec.target.x, z = rec.target.z;
      const dx = x - p.x, dz = z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 0.05) continue;
      const dot = (dx * fx + dz * fz) / d;
      if (dot < coneDot) continue;
      hit(rec, d);
    }
  }

  _duelSpellHit(spellId, _from, hitsHint) {
    if (!spellId) return;
    const s = this.session;
    const def = this.game.spells?.def?.(spellId) ?? WAND_CASTS[spellId] ?? SPELLS[spellId];
    if (!def?.damage) return;
    const melee = spellId === 'wandWave';
    const range = melee ? (def.range ?? 9.5) : (def.range ?? 24);
    const cone = melee ? 0.55 : 0.72;
    let n = 0;
    this._aimAndCheck(range, cone, (rec) => {
      n++;
      s.sendEvent('hitConfirm', {
        targetId: rec.id, dmg: def.damage, spellId, knockback: def.poise ? Math.min(6, def.poise * 0.06) : 0,
      }, rec.id);
      this._burst(rec.target.x, 1.2, rec.target.z, 6, [1.4, 0.6, 0.4]);
    });
    return n;
  }

  _duelMeleeHit(d) {
    const def = d.kind === 'heavy' ? HEAVY[Math.min(HEAVY.length - 1, d.combo ?? 0)] : LIGHT[Math.min(LIGHT.length - 1, d.combo ?? 0)];
    const dmg = def?.damage ?? 18;
    const reach = (d.kind === 'heavy' ? 3.4 : 2.6);
    this._aimAndCheck(reach, 0.6, (rec) => {
      this.session.sendEvent('hitConfirm', { targetId: rec.id, dmg, spellId: 'melee', knockback: 1.5 }, rec.id);
      this._burst(rec.target.x, 1.2, rec.target.z, 5, [1.2, 0.9, 0.7]);
    });
  }

  // ---------------------------------------------------------------- synced horse / owl / boss
  _ensureHorse(rec) {
    if (rec.horse) return rec.horse;
    const g = this.game;
    const fakePlayer = {
      state: 'ride', alive: true, position: new THREE.Vector3(), yaw: 0,
      groundVel: { x: 0, z: 0 }, object3d: new THREE.Group(),
      _toLoco() {}, _enter() {}, _setLock() {}, restAtBonfire() {},
    };
    const fakeGame = {
      U: g.U, CONFIG: g.CONFIG, scene: null, world: g.world, cameraRig: null, fx: null, events: null, hud: null,
      level: { id: 'field' }, state: 'explore', player: fakePlayer,
      input: { actPressed: () => false, act: (n) => n === 'sprint', moveAxis: () => ({ x: 0, y: 0.8 }) },
    };
    const horse = new MagicalHorse(fakeGame, fakePlayer);
    if (!horse.enabled) { horse.group.visible = false; rec.horse = horse; return horse; }
    horse.group.visible = false;
    this.group.add(horse.group);
    rec.horse = horse;
    rec.horseFake = { game: fakeGame, player: fakePlayer };
    return horse;
  }

  _ensureOwl(rec) {
    if (rec.owl) return rec.owl;
    const g = this.game;
    if (!g.U || !g.scene) return null;
    const fakePlayer = { position: new THREE.Vector3(rec.target.x, 0, rec.target.z), yaw: 0, state: 'idle', horse: null, groundVel: { x: 0, z: 0 } };
    const fakeGame = { scene: g.scene, U: g.U, player: fakePlayer, events: null, fx: null, world: g.world };
    const owl = new OwlCompanion(fakeGame);
    if (owl.enabled) {
      // OwlCompanion already added its group to the scene; keep it there, controlled by the snapshot.
      owl.group.name = `remoteOwl-${rec.id}`;
    }
    rec.owl = owl;
    rec.owlFake = { game: fakeGame, player: fakePlayer };
    return owl;
  }

  _syncBoss(b) {
    // client copy of the host's boss: position, phase, hp and state follow the host packet
    const d = this.game.dragon;
    if (!d || this.session.isHost || !b) return;
    if (d.brain && typeof d.brain === 'object') d.brain.aiEnabled = false;
    d.hp = Math.max(0, Number(b.hp) || d.hp);
    d.maxHp = Math.max(1, Number(b.maxHp) || d.maxHp);
    d.phase = Math.max(1, Number(b.phase) || d.phase);
    if (d.position && Number.isFinite(b.x + b.z)) d.position.set(b.x, d.position.y ?? 0, b.z);
    if (d.state !== b.state && typeof d.state === 'string' && b.state) d.state = b.state;
  }

  // ---------------------------------------------------------------- per-frame update
  update(dt) {
    const s = this.session;
    if (!s?.connected) return;
    const d = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    if (d <= 0) return;
    const g = this.game;
    const mobile = !!g.touch?.active || (typeof innerWidth === 'number' && innerWidth <= 820);
    const range = 120;
    const cam = g.camera;
    let owlCount = 0;
    for (const rec of this.list.values()) {
      // exponential interpolation + dead reckoning
      const k = 1 - Math.exp(-14 * d);
      rec.pos.x += (rec.target.x - rec.pos.x) * k;
      rec.pos.y += (rec.target.y - rec.pos.y) * k;
      rec.pos.z += (rec.target.z - rec.pos.z) * k;
      const dy = Math.atan2(Math.sin(rec.yawTarget - rec.root.rotation.y), Math.cos(rec.yawTarget - rec.root.rotation.y));
      rec.root.rotation.y += dy * (1 - Math.exp(-12 * d));
      rec.pilot.yaw = rec.root.rotation.y;
      rec.pilot.position = rec.pos;
      rec.pilot.groundVel.x = rec.vel.x;
      rec.pilot.groundVel.z = rec.vel.z;
      if (rec.castT > 0) {
        rec.castT -= d;
        rec.pilot.stateT += d;
        rec.pilot.animT = rec.pilot.stateT;
        if (rec.castT <= 0) {
          rec.pilot.castId = null;
          rec.pilot.state = REMOTE_STATES.has(rec.snapshot?.anim) ? rec.snapshot.anim : 'idle';
          rec.anim.play('loco', 0.16);
          if (rec.pilot.state === 'sprint') rec.anim.play('loco', 0.16);
        }
      } else {
        rec.pilot.stateT += d;
        rec.pilot.animT = rec.pilot.stateT;
        if (rec.meleeT > 0) {
          rec.meleeT -= d;
          rec.pilot.atk.t += d;
          rec.pilot.animT = rec.pilot.atk.t;
          if (rec.meleeT <= 0) {
            rec.pilot.state = 'idle';
            rec.pilot.atk = { def: null, pending: false, t: 0, relT: 0, hitAt: 0 };
            rec.anim.play('loco', 0.14);
          }
        }
      }
      rec.lean.k = 1;
      rec.anim.update(d);

      // sync the remote horse (only while mounted in the snapshot)
      if (rec.snapshot?.mounted) {
        const horse = this._ensureHorse(rec);
        if (horse?.enabled) {
          const speed = Number(rec.snapshot.horseSpeed) || 0;
          // reuse the real horse's gait/dust rig by driving it with a synthetic forward stick
          const f = rec.horseFake;
          f.game.state = 'explore';
          f.player.state = 'ride';
          f.game.input.moveAxis = () => ({ x: 0, y: Math.abs(speed) > 0.2 ? Math.min(1, Math.max(0.55, Math.abs(speed) / 16.5)) : 0 });
          f.game.input.act = (n) => n === 'sprint' && Math.abs(speed) > 11;
          horse.mode = 'ridden';
          horse.group.visible = true;
          horse.group.position.set(rec.pos.x, 0, rec.pos.z);
          horse.yaw = rec.snapshot.horseYaw ?? rec.pilot.yaw;
          horse.speed = Math.abs(speed) > 0.05 ? speed : horse.speed * Math.exp(-4 * d);
          horse.update(d);
          // put it back on the interpolated snapshot position and orientation
          horse.group.position.set(rec.pos.x, 0, rec.pos.z);
          horse.group.rotation.y = rec.snapshot.horseYaw ?? rec.pilot.yaw;
          rec.pilot.state = 'horseRide';
        }
      } else if (rec.horse) {
        rec.horse.group.visible = false;
      }

      // synced owl: local to the remote player's snapshot tail position
      const dist = cam ? Math.hypot(rec.pos.x - (g.player?.position?.x ?? 0), rec.pos.z - (g.player?.position?.z ?? 0)) : 0;
      const wantOwl = !!rec.snapshot && (dist < 75);
      if (wantOwl) {
        const owl = this._ensureOwl(rec);
        if (owl?.enabled) {
          const cap = mobile ? MOBILE_OWL_CAP : 8;
          const show = owlCount < cap;
          owl.group.visible = show;
          if (show) {
            owlCount++;
            const f = rec.owlFake;
            const sx = Number.isFinite(rec.snapshot.owlX) ? rec.snapshot.owlX : rec.pos.x + 1.6;
            const sy = Number.isFinite(rec.snapshot.owlY) && rec.snapshot.owlY > 0.2 ? rec.snapshot.owlY : 3.2;
            const sz = Number.isFinite(rec.snapshot.owlZ) ? rec.snapshot.owlZ : rec.pos.z - 1.1;
            f.player.position.set(rec.pos.x, 0, rec.pos.z);
            f.player.yaw = rec.pilot.yaw;
            // steer the owl's target toward the snapshot's reported position, then update its rig
            owl.position.x += (sx - owl.position.x) * Math.min(1, 8 * d);
            owl.position.y += (sy - owl.position.y) * Math.min(1, 8 * d);
            owl.position.z += (sz - owl.position.z) * Math.min(1, 8 * d);
            owl.update(d);
            owl.position.x = sx; owl.position.y = sy; owl.position.z = sz;
            owl.group.position.copy(owl.position);
          }
        }
      } else if (rec.owl?.enabled) {
        rec.owl.group.visible = false;
      }

      // nameplate projection & distance fade
      this._updateTag(rec, dist, mobile);

      // emote fade
      if (rec.emoteT > 0) {
        rec.emoteT -= d;
        if (rec.emoteT <= 0) rec.tag.node.classList.remove('emote');
      }
    }

    // remote projectiles (glyph-fire trails, lightweight)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.x += pr.vx * d;
      pr.z += pr.vz * d;
      pr.life -= d;
      pr.trailT -= d;
      if (pr.trailT <= 0) {
        pr.trailT = 0.045;
        this._spawnFire({ x: pr.x, y: pr.y, z: pr.z, spread: 0.22, size: pr.size * (0.75 + Math.random() * 0.4), life: 0.24, heat: 1.35, kind: pr.color[2] > 1.6 ? 'void' : 'steel' }, 1);
      }
      if (pr.life <= 0) {
        this._burst(pr.x, pr.y, pr.z, Math.round(5 * this._fxScale()), pr.color);
        this.projectiles.splice(i, 1);
      }
    }
  }

  _updateTag(rec, dist, mobile) {
    const t = rec.tag;
    if (!t?.node) return;
    const cam = this.game.camera;
    if (!cam) { t.node.classList.remove('on'); return; }
    _v.set(rec.pos.x, rec.pos.y + 2.18, rec.pos.z).project(cam);
    const inFront = _v.z > -1 && _v.z < 1 && Math.abs(_v.x) < 1.15 && Math.abs(_v.y) < 1.2;
    const near = dist < 62;
    const on = inFront && near;
    t.node.classList.toggle('on', on);
    if (on) {
      const w = innerWidth || 1, h = innerHeight || 1;
      const x = (_v.x * 0.5 + 0.5) * w;
      const y = (0.5 - _v.y * 0.5) * h;
      t.node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      const fade = Math.max(0.2, Math.min(1, (62 - dist) / 18));
      t.node.style.opacity = fade.toFixed(2);
      if (mobile) t.node.classList.add('compact');
      else t.node.classList.remove('compact');
    }
  }

  remove(id) {
    const rec = this.list.get(id);
    if (!rec) return;
    this.list.delete(id);
    rec.tag?.node?.remove?.();
    this._disposeRig(rec.rig);
    this.group.remove(rec.root);
    if (rec.horse?.group) {
      this.group.remove(rec.horse.group);
      this._disposeObject(rec.horse.group);
    }
    if (rec.owl?.group) {
      if (rec.owl.group.parent) rec.owl.group.parent.remove(rec.owl.group);
      this._disposeObject(rec.owl.group);
    }
    for (const pr of this.projectiles) {
      if (Math.hypot(pr.x - rec.pos.x, pr.z - rec.pos.z) < 3) pr.life = 0;
    }
  }

  _disposeRig(rig) {
    if (!rig) return;
    this.group.remove(rig.root);
    this._disposeObject(rig.root);
  }

  _disposeObject(root) {
    if (!root?.traverse) return;
    const seen = new Set();
    root.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose?.();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m || seen.has(m)) continue;
          seen.add(m);
          m.dispose?.();
        }
      }
    });
  }

  clear() {
    for (const id of [...this.list.keys()]) this.remove(id);
    this.projectiles.length = 0;
    this.activeCasts = 0;
  }

  destroy() {
    this.clear();
    for (const off of this._offs) {
      try { off?.(); } catch { /* already gone */ }
    }
    this._offs.length = 0;
    this.layer?.remove?.();
    this.group.parent?.remove(this.group);
  }
}

function gamePos(p) {
  return p?.position ?? { x: 0, y: 0, z: 0 };
}
