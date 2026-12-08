import { clamp } from '../core/math.js';

// Pilot — drive the level's duelist with the keyboard, from the Lab (dev only, main.js).
//
// The Ashfall Courtyard's enemy is the Ash Disciple, a `Duelist`: his body, his clips and his
// footwork all live in `entities/enemies/duelist` + `ashDisciple`. Opening the Lab (F1 / `
// / ?lab) hands that same body over instead of drawing a second creature: his AI goes off, the hero
// steps out of the shot (his body hidden, his update skipped in main.js), the camera follows the
// boss, and WASD walks him at a brisk pace (Shift runs). Closing the Lab gives him back to his
// brain. Nothing in the fight reads this module; a boss that is not a walkable body (the wyrm) is
// simply refused.

const SPEED = 13; // m/s: fast on purpose (his own sprint is 8.6)
const RUN = 21; // m/s with sprint held
const TURN = 22; // rad/s
const MAX = 45; // m/s: never more, whatever the slider says

export class Pilot {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.speed = SPEED; // the live pace (the Lab's PILOT slider)
    this._hero = null; // the hero's drawn state, put back on release
    this._ai = null; // his AI flag, put back on release
  }

  /** The boss, when he is a body we can walk (a duelist; the wyrm is not). */
  get target() {
    const d = this.game.dragon;
    return d && typeof d.moveBy === 'function' && typeof d.groundVelSet === 'function' ? d : null;
  }

  get can() {
    return !!this.target;
  }

  toggle() {
    return this.setActive(!this.active);
  }

  /** Hand the boss over (on) or back to his brain (off). Returns true while he is in hand. */
  setActive(on) {
    on = !!on;
    if (on === this.active) return this.active;
    const d = this.target, g = this.game;
    if (on) {
      if (!d || d.mode === 'dying' || d.mode === 'dead') return false;
      this.active = true;
      this._ai = d.brain?.aiEnabled ?? null;
      d.debug?.setAI?.(false);
      // the hero steps out: his body and his keys are the boss's now
      const p = g.player;
      this._hero = p?.object3d ? p.object3d.visible : null;
      if (p?.object3d) p.object3d.visible = false;
      return true;
    }
    this.active = false;
    if (d && this._ai !== null) d.debug?.setAI?.(this._ai);
    d?.groundVelSet?.(0, 0);
    if (this._hero !== null && this.game.player?.object3d) this.game.player.object3d.visible = this._hero;
    this._hero = null;
    this._ai = null;
    return false;
  }

  update(dt) {
    const d = this.target;
    if (!this.active || !d) return;
    if (!(dt > 0)) return;
    const g = this.game;
    // (the Lab's Loop can switch his AI back on; the keys still own him)
    if (d.brain?.aiEnabled) d.debug?.setAI?.(false);
    // (out of the seat / the sleep: the fight is on, without its intro; the flow first, so the HUD,
    //  the music and the arena agree)
    if (d.mode === 'sleep' || d.mode === 'intro') this._wake(d);
    if (d.mode === 'dying' || d.mode === 'dead' || d.mode === 'broken') {
      d.groundVelSet?.(0, 0);
      return;
    }

    const m = g.input?.moveAxis?.() ?? null;
    const ix = Number.isFinite(m?.x) ? m.x : 0;
    const iy = Number.isFinite(m?.y) ? m.y : 0;
    const len = Math.hypot(ix, iy);
    const run = !!g.input?.act?.('sprint');
    const speed = clamp(this.speed * (run ? RUN / SPEED : 1), 0, MAX);

    const x0 = d.position.x, z0 = d.position.z;
    if (len > 1e-3) {
      // the game's frame (core/cameraRig: a fixed yaw looking north): W = north = −Z
      const vx = (ix / len) * speed, vz = (-iy / len) * speed;
      const want = Math.atan2(vx, vz);
      let da = want - d.yaw;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      d.yaw += clamp(da, -TURN * dt, TURN * dt);
      d.object3d.rotation.y = d.yaw;
      d.moveBy(vx * dt, vz * dt); // his own movement: the world's stones, pillars and his bound
    }
    // the step he actually took (a wall or his bound may have stopped him): the animator's gait
    d.groundVelSet((d.position.x - x0) / dt, (d.position.z - z0) / dt);
  }

  /** Put him on his feet: the flow into the fight (its intro skipped), or the actor's own start. */
  _wake(d) {
    const g = this.game;
    try {
      if (g.state !== 'boss') g.flow?.debug?.toState?.('boss');
    } catch {
      /* no flow debug API: the actor's own start below */
    }
    if (d.mode === 'sleep' || d.mode === 'intro') d.debug?.startFight?.();
  }
}
