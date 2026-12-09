import { clamp } from '../../core/math.js';
import { FLIGHT } from './flight.js';

// The wizard's teleport (phase 1D). Four charges, one restored every 30 s, so an empty pool is full
// again in two minutes. A teleport is validated before it is paid for: a destination that is not a
// finite point, is out of range, outside the world, inside a stone / stump / the boss, or (on the
// ground) through nothing it could stand on, fails and costs no charge.
//
// Charges run on GAME time (the caller passes the simulation step): pausing, a hidden tab and a
// delayed frame never hand out charges faster than the game runs. A step longer than 0.1 s is
// clamped like the rest of the game's per-frame code (core/timestep.js cuts real frames anyway), so
// a stalled task cannot skip a charge.
//
// Save / load: this build has no save system yet (IMPLEMENTATION_STATUS.md §5). `serialize()` and
// `restore()` are the hooks a save will use, and they are tested; a fresh page load (the only way
// this game changes region) starts with the pool full.
//
// The blink is drawn in the house style: a small, cold ASCII afterimage where he stood
// (player/fx.js `teleportBlink`), the fire field's void-in / steel-out heats, glyph sparks and a
// short light at each end; the arrival also resolves him out of the cold `uDissolve` the Ghostep
// uses (player.js `ghostFx`). No new glyph style or shader.

export const TELEPORT = Object.freeze({
  max: 4,
  regenTime: 30, // s per charge (4 x 30 = the two minutes from empty to full)
  range: 24, // m: the farthest point to teleport to
  minStep: 1.2, // m: closer than this is not a teleport
  radius: 0.45, // m: the hero's body, for the destination's collision check
  windup: 0, // s: the blink is instant (the effect is drawn after the move)
});

export class Teleport {
  constructor(game, player = game.player) {
    this.game = game;
    this.player = player;
    this.max = TELEPORT.max;
    this.charges = TELEPORT.max;
    this.regen = 0; // s toward the next charge
    this.time = 0;
    this.uses = 0;
    this.lastFail = null;
    this._dest = { x: 0, z: 0 };
  }

  /** 0..1: how far the next charge is (1 when the pool is full). */
  get progress() {
    return this.charges >= this.max ? 1 : clamp(this.regen / TELEPORT.regenTime, 0, 1);
  }

  get ready() {
    return this.charges > 0;
  }

  /** Seconds until the next charge (Infinity when full). */
  get cooldown() {
    return this.charges >= this.max ? Infinity : Math.max(0, TELEPORT.regenTime - this.regen);
  }

  update(dt) {
    // a paused game passes dt 0; a tab-away or a delayed frame is one clamped step at most
    const d = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.time += d;
    if (this.charges >= this.max) {
      this.regen = 0;
      return;
    }
    this.regen += d;
    while (this.regen >= TELEPORT.regenTime && this.charges < this.max) {
      this.regen -= TELEPORT.regenTime;
      this.charges++;
      this.game.events?.emit?.('player:teleportCharge', { charges: this.charges });
    }
    if (this.charges >= this.max) this.regen = 0;
  }

  /** The aim point: the mouse / pad / touch aim on the ground, else a step ahead along the facing. */
  destination(out = this._dest) {
    const p = this.player.position, g = this.game;
    let x = Number.isFinite(g.mouseGround?.x) ? g.mouseGround.x : NaN;
    let z = Number.isFinite(g.mouseGround?.z) ? g.mouseGround.z : NaN;
    if (!Number.isFinite(x + z)) {
      x = p.x + Math.sin(this.player.yaw) * TELEPORT.range * 0.5;
      z = p.z + Math.cos(this.player.yaw) * TELEPORT.range * 0.5;
    }
    // a lock-on aims at the boss; the range clamp below keeps the point on this side of it
    let dx = x - p.x, dz = z - p.z;
    const len = Math.hypot(dx, dz);
    if (len > TELEPORT.range) {
      x = p.x + (dx / len) * TELEPORT.range;
      z = p.z + (dz / len) * TELEPORT.range;
    }
    out.x = x;
    out.z = z;
    return out;
  }

  /**
   * Why (x, z) is not a valid destination, or null. `airborne`: the broom keeps its altitude and
   * flies over the ground's circles, so they only matter low down.
   */
  invalidReason(x, z) {
    const p = this.player.position, g = this.game;
    if (!Number.isFinite(x + z)) return 'noTarget';
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < TELEPORT.minStep) return 'tooClose';
    if (d > TELEPORT.range + 1e-6) return 'tooFar';
    const flying = this.player.state === 'fly';
    const bound = flying ? FLIGHT.bound : g.CONFIG?.world?.playerBound ?? Infinity;
    if (Math.hypot(x, z) > bound - TELEPORT.radius) return 'outOfBounds';
    const low = !flying || p.y < FLIGHT.clearance;
    if (low) {
      const circles = g.world?.colliders?.circles;
      if (Array.isArray(circles)) {
        for (const c of circles) {
          if (!(c.r > 0)) continue;
          if (Math.hypot(x - c.x, z - c.z) < c.r + TELEPORT.radius) return 'blocked';
        }
      }
      const body = g.dragon?.bodyCircles;
      if (Array.isArray(body)) {
        for (const c of body) {
          if (!c || !(c.r > 0) || !Number.isFinite(c.x + c.z)) continue;
          if (Math.hypot(x - c.x, z - c.z) < c.r + TELEPORT.radius) return 'blocked';
        }
      }
    }
    return null;
  }

  /** Try a teleport to the aim point. False (and no charge spent) when it is not a valid one. */
  use() {
    const p = this.player.position;
    const dest = this.destination();
    const x = dest.x, z = dest.z;
    const fail = (reason) => {
      this.lastFail = { reason, x: Number.isFinite(x) ? x : p.x, z: Number.isFinite(z) ? z : p.z, t: this.time };
      this.game.events?.emit?.('player:teleportFail', {
        reason,
        x: Number.isFinite(x) ? x : p.x,
        z: Number.isFinite(z) ? z : p.z,
        charges: this.charges,
      });
      return false;
    };
    if (this.charges <= 0) return fail('empty');
    const why = this.invalidReason(x, z);
    if (why) return fail(why);

    // pay only now that the destination is proven (the Lab's "inf teleports" spends nothing)
    if (!this.player?.debug?.infiniteTeleports) this.charges--;
    this.uses++;
    const y = Number.isFinite(p.y) ? p.y : 0;
    const ox = p.x, oz = p.z;
    // the pose he is leaving, sampled before the move: the departure's ASCII ghost (fx.teleportBlink)
    const segs = this.player._ghostSegs;
    const nSegs = this.player.fx ? this.player._sampleGhost?.() ?? 0 : 0;

    this._vanish(ox, y, oz);
    p.set(x, y, z);
    if (this.player.state !== 'fly') p.y = 0;
    this.player.anim?.teleported?.();
    // the arrival's cold dissolve: uDissolve resolves him out of the light over ~0.15 s (player.js
    // _updateMaterials, the same reappear Ghostep uses)
    this.player.ghostFx = 1;
    this._arrive(x, p.y, z);
    this.player.fx?.teleportBlink?.(segs, nSegs, ox, y, oz, x, p.y, z);

    this.game.shake?.(0.16);
    this.game.punch?.(0.9);
    this.game.events?.emit?.('player:teleport', { x, z, charges: this.charges });
    return true;
  }

  /** Save hook (there is no save system yet: a future one calls these). */
  serialize() {
    return { charges: this.charges, regen: +this.regen.toFixed(3) };
  }

  /** Restore a save: unknown / NaN fields fall back to a full pool, never a broken one. */
  restore(data) {
    const n = Math.round(Number(data?.charges));
    const r = Number(data?.regen);
    this.charges = Number.isFinite(n) ? clamp(n, 0, this.max) : this.max;
    this.regen = this.charges >= this.max ? 0 : Number.isFinite(r) ? clamp(r, 0, TELEPORT.regenTime) : 0;
    return this;
  }

  /** A reset (a death, a new boss): the effects stop; the charges stay as they are. */
  clear() {
    this.lastFail = null;
  }

  // ------------------------------------------------------------------ the effects
  _vanish(x, y, z) {
    const fire = this.game.fx?.fire, add = this.game.fx?.add;
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2, r = 0.35 + (i % 3) * 0.18;
      fire?.spawn?.({
        x: x + Math.cos(a) * r, y: y + 0.2 + (i % 4) * 0.25, z: z + Math.sin(a) * r,
        vx: Math.cos(a) * 0.6, vy: 0.5 + (i % 5) * 0.12, vz: Math.sin(a) * 0.6,
        life: 0.32, size: 0.34, sizeEnd: 0.08, heat: 0.9, heatEnd: 0.12, kind: 'void', drag: 3,
      });
    }
    for (let i = 0; i < 10; i++) {
      add?.spawn?.({
        x, y: y + 0.9, z, vx: (i % 2 ? 1 : -1) * (0.4 + i * 0.05), vy: 0.3 + i * 0.06, vz: (i % 3 ? 0.5 : -0.5),
        life: 0.3, size: 0.14, sizeEnd: 0.02, glyph: '.*+', color: [1.5, 1.7, 2.6],
        alpha: 0.9, alphaEnd: 0, drag: 2.6, gravity: 0.4,
      });
    }
    this.game.lights?.add?.({ x, y: y + 1, z, color: [0.6, 0.7, 1.4], intensity: 2.6, radius: 6, life: 0.28, fade: 0.2 });
  }

  _arrive(x, y, z) {
    const fire = this.game.fx?.fire;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      fire?.spawn?.({
        x: x + Math.cos(a) * 0.3, y: y + 0.12, z: z + Math.sin(a) * 0.3,
        vx: Math.cos(a) * 1.4, vy: 0.2, vz: Math.sin(a) * 1.4,
        life: 0.3, size: 0.3, sizeEnd: 0.1, heat: 1.1, heatEnd: 0.15, kind: 'steel', drag: 2.6,
      });
    }
    // the arrival's brief glow: the cold light he steps out of (the departure had its own)
    this.game.lights?.add?.({ x, y: y + 1, z, color: [0.6, 0.75, 1.35], intensity: 2.4, radius: 6, life: 0.3, fade: 0.26 });
  }
}
