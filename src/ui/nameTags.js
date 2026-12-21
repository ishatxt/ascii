import * as THREE from 'three';
import { el, num } from './dom.js';
import { bossNames } from './bossName.js';

// World-anchored overlays: small white name tags above the player and the (awake) dragon, plus the
// rotating lock-on reticle. Projected with the game camera each frame and moved with transforms only.

const AWAKE_HIDDEN = new Set(['sleeping', 'dying', 'dead']);
// The lock-on marker is a hint, not a fixture (owner, 2026-11-14: "subtle and slowly fades away"):
// taking the lock shows it faintly (`peak` opacity) for `hold` s, then it fades over `fade` s and
// stays gone until the lock is taken again. Real seconds.
export const LOCK_MARK = Object.freeze({ peak: 0.55, hold: 0.5, fade: 2.4 });

class Tag {
  constructor(layer, className, text) {
    this.node = el('div', className, null, layer);
    this.label = el('span', '', text, this.node);
    this.on = false;
    this.x = -1e4;
    this.y = -1e4;
  }
  show(on) {
    if (on === this.on) return;
    this.on = on;
    this.node.classList.toggle('on', on);
  }
  moveTo(x, y) {
    if (Math.abs(x - this.x) < 0.3 && Math.abs(y - this.y) < 0.3) return;
    this.x = x;
    this.y = y;
    this.node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  }
}

export class NameTags {
  constructor(game, parent) {
    this.game = game;
    this.layer = el('div', 'ab-tags ab-play', null, parent);
    this.player = new Tag(this.layer, 'ab-tag', String(game.player?.name || 'Wanderer'));
    this.dragon = new Tag(this.layer, 'ab-tag foe', bossNames(game.dragon?.name).short);
    this.reticle = new Tag(this.layer, 'ab-tag ab-reticle', '◇');
    this.remoteTags = new Map(); // id -> { tag, hpFill, speech }
    this.localSpeechEl = el('div', 'ab-tag-speech', '', this.player.node);
    this.v = new THREE.Vector3();
    this.pv = new THREE.Vector3();
    this.lock = new THREE.Vector3();
    this.lockT = Infinity; // s since the lock was taken
    this._locked = false;
    this._lockA = -1;
    this.w = window.innerWidth || 1;
    this.h = window.innerHeight || 1;
    addEventListener('resize', () => {
      this.w = window.innerWidth || 1;
      this.h = window.innerHeight || 1;
    });
  }

  /** Project world (x,y,z) into the tag; hides it when behind the camera or off-screen. */
  _place(tag, x, y, z) {
    const cam = this.game.camera;
    if (!cam || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return tag.show(false);
    const v = this.v.set(x, y, z).project(cam);
    if (!(v.z > -1 && v.z < 1) || v.x < -1.08 || v.x > 1.08 || v.y < -1.08 || v.y > 1.12) return tag.show(false);
    tag.moveTo((v.x * 0.5 + 0.5) * this.w, (0.5 - v.y * 0.5) * this.h);
    tag.show(true);
  }

  _updateRemotes(visible) {
    const mp = this.game.mp;
    if (!visible || !mp?.active || !mp.remotes) {
      if (this.remoteTags.size > 0) {
        for (const rt of this.remoteTags.values()) rt.tag.node.remove();
        this.remoteTags.clear();
      }
      return;
    }
    const seen = new Set();
    for (const rp of mp.remotes.values()) {
      seen.add(rp.id);
      let rt = this.remoteTags.get(rp.id);
      if (!rt) {
        const tag = new Tag(this.layer, 'ab-tag ab-tag-remote', rp.name);
        const bar = el('div', 'ab-tag-hp', null, tag.node);
        const fill = el('div', 'fill', null, bar);
        const speech = el('div', 'ab-tag-speech', '', tag.node);
        rt = { tag, bar, fill, speech, name: rp.name };
        this.remoteTags.set(rp.id, rt);
      }
      if (rt.name !== rp.name) {
        rt.name = rp.name;
        rt.tag.label.textContent = rp.name;
      }
      const pct = Math.max(0, Math.min(1, (rp.hp ?? 100) / Math.max(1, rp.maxHp ?? 100)));
      rt.fill.style.width = `${Math.round(pct * 100)}%`;
      rt.tag.node.classList.toggle('dead', !rp.alive);
      if (rp.speechText && rp.speechT > 0) {
        rt.speech.textContent = rp.speechText;
        rt.speech.classList.add('on');
      } else {
        rt.speech.classList.remove('on');
      }
      this._place(rt.tag, num(rp.x), num(rp.y) + (rp.mounted ? 3.55 : 2.25), num(rp.z));
    }
    for (const [id, rt] of this.remoteTags) {
      if (!seen.has(id)) {
        rt.tag.node.remove();
        this.remoteTags.delete(id);
      }
    }
  }

  update(dt) {
    const g = this.game;
    const st = g.state;
    const visible = st !== 'title';

    const p = g.player;
    if (visible && p?.position) {
      const liveName = String(g.mp?.playerName || p.name || 'Wanderer');
      const showTag = g.settings?.showNameTag !== false;
      const localSp = g.hud?.lobbyUi?.localSpeech ?? '';
      if (this.player.label.textContent !== liveName) this.player.label.textContent = liveName;
      this.player.label.style.display = showTag ? '' : 'none';
      // above the drawn head: the hero leans away from the camera (player.leanPoint)
      const v = this.pv.set(num(p.position.x), num(p.position.y) + 2.2, num(p.position.z)); // 0.35 m over the head
      if (typeof p.leanPoint === 'function') p.leanPoint(v);
      if (localSp) {
        this.localSpeechEl.textContent = localSp;
        this.localSpeechEl.classList.add('on');
      } else {
        this.localSpeechEl.classList.remove('on');
      }
      if (showTag || localSp) this._place(this.player, v.x, v.y, v.z);
      else this.player.show(false);
    } else this.player.show(false);

    this._updateRemotes(visible);

    const d = g.dragon;
    const awake = !!(d?.state && !AWAKE_HIDDEN.has(d.state));
    let lockOk = false;
    if (visible && d && (awake || p?.lockOn)) {
      if (typeof d.lockPoint === 'function') {
        try {
          d.lockPoint(this.lock);
          lockOk = Number.isFinite(this.lock.x) && Number.isFinite(this.lock.y) && Number.isFinite(this.lock.z);
        } catch {
          lockOk = false;
        }
      }
      if (!lockOk && d.position) {
        this.lock.copy(d.position);
        this.lock.y += 2;
        lockOk = true;
      }
    }

    if (visible && awake && lockOk) this._place(this.dragon, this.lock.x, this.lock.y + 2, this.lock.z);
    else this.dragon.show(false);

    const targetable = typeof d?.isTargetable === 'function' ? !!d.isTargetable() : awake;
    const locked = !!p?.lockOn;
    if (locked && !this._locked) this.lockT = 0;
    else if (locked) this.lockT += num(dt, 0);
    this._locked = locked;
    const M = LOCK_MARK;
    const a = locked ? M.peak * Math.min(1, Math.max(0, 1 - (this.lockT - M.hold) / M.fade)) : 0;
    if (visible && a > 0.004 && targetable && lockOk) {
      this._place(this.reticle, this.lock.x, this.lock.y, this.lock.z);
      if (Math.abs(a - this._lockA) > 0.008) {
        this._lockA = a;
        this.reticle.node.style.opacity = a.toFixed(3);
      }
    } else this.reticle.show(false);
  }
}
