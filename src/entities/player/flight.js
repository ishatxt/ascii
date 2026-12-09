import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../../core/math.js';

// The wizard's broom flight (phase 1D). The broom is the one the Broom Summoning spell called
// (`spells.js`): this module only rides it. It is player state 'fly' (player.js): flight writes the
// hero's position, so no walking, attacking, blocking or casting happens on the broom. (The Lab's
// `player.debug.castWhileFlying` is the one exception: the spells and arts are read in the air and
// fire from the saddle, clocked by player._tickFlyCast — the ride itself is unchanged.)
//
//   idle → mount → takeoff → cruise → land → idle
//
//   mount    he rises onto the broom (0.5 s, no control)
//   takeoff  the broom lifts to its cruise height (0.6 s)
//   cruise   free flight: the stick's direction is taken in the CAMERA's frame (the fixed camera's
//            yaw, pitch dropped), accelerated with exponential damping, so the same input is the
//            same distance whatever the frame rate; Space climbs, Shift sinks, V lands
//   land     it settles to the ground (no control), then he steps off and the broom waits beside him
//
// Obstacles: below `clearance` the ground's collision circles push the broom out (and kill the part
// of the velocity into them); above it they are flown over. The aria's circular bound is replaced
// while airborne by the world's own extent (`bound`), so the broom may cross the whole meadow; the
// level itself stays loaded (this game builds a level per page load: there is nothing to stream, and
// flight never asks for a level or boss change — the flow holds encounters until he is on the
// ground, see game/flow.js).
//
// The camera is the game's own: it follows `player.position` (main.js updateCameraFocus) and the
// existing rig's distance / zoom / keep-in-view are untouched. No new camera mode.
//
// Everything visible is the broom the spell built (prop art, FLAG.ART_PROP) and the hero's existing
// rig, now seated on it (anim.js `ride`: the sit pose, the lean into speed / climb / turns and the
// cruise float; this module places the broom under those hips). The only new effect is the takeoff /
// landing's heat in the fire field. No new glyph style.

export const FLIGHT = Object.freeze({
  mountRange: 3.2, // m: he must stand this close to the broom to mount it
  mountTime: 0.5, // s: rising onto the broom
  takeoffTime: 0.6, // s: lifting to the cruise height
  takeoffY: 2.4, // m: the feet's height when the flight hands over control
  moveStartY: 0.85, // m: the broom's lowest hover (mount / landing hand-over)
  cruiseSpeed: 15, // m/s at full stick
  accel: 3.4, // 1/s: the horizontal velocity's damping onto the wanted one
  brake: 5.5, // 1/s: the same with no input (it coasts to a stop)
  turn: 9, // 1/s: how fast he turns to face the way he flies
  climb: 6.5, // m/s
  descend: 8, // m/s
  maxY: 34, // m: the highest the broom may fly
  clearance: 2.4, // m: below this the ground's obstacles push; above it they are flown over
  bound: 76, // m: the airborne circle (the ground / grass extent; the walking bound is smaller)
  radius: 0.5, // m: the broom's body for the ground's collision circles
  landFall: 0.72, // the landing sinks at this share of `descend`
  bankMax: 0.42, // rad
  pitchMax: 0.3, // rad: nose down when sinking, up when climbing
  groundEps: 0.02,
});

// the broom's drawn height over the flight root, where the seated pose's hands grip it (anim.js
// `ride`); the seated hips are a few centimetres above it
const RIDE_H = 0.16;

const LOCO = new Set(['idle', 'run', 'sprint']);

export class BroomFlight {
  constructor(player) {
    this.player = player;
    this.game = player.game;
    this.phase = 'idle'; // idle | mount | takeoff | cruise | land
    this.t = 0;
    this.phaseT = 0;
    this.vel = new THREE.Vector3();
    this.want = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._fwd = new THREE.Vector3(0, 0, -1);
    this._right = new THREE.Vector3(1, 0, 0);
    this._up = new THREE.Vector3(0, 1, 0);
    this.bank = 0;
    this.pitch = 0;
    this.prevYaw = player.yaw;
    this.landRequested = false;
  }

  /** Riding (the player is in state 'fly'). */
  get active() {
    return this.player.state === 'fly';
  }

  /** Off the ground: the flow uses this to hold encounters until he lands. */
  get airborne() {
    return this.active && this.player.position.y > FLIGHT.groundEps + 0.05;
  }

  /** The one broom the spell owns (null before it is called or after a reset). */
  broom() {
    return this.game.spells?.broom ?? null;
  }

  /** Is the broom beside him, close enough to mount? (the HUD's prompt, the action's check) */
  canMount() {
    const p = this.player, b = this.broom();
    if (!b?.arrived || p.state === 'fly') return false;
    const d = Math.hypot(b.group.position.x - p.position.x, b.group.position.z - p.position.z);
    return d <= FLIGHT.mountRange;
  }

  /** V while on foot: onto the broom (never a second broom, never from mid-air). */
  requestMount() {
    const p = this.player, g = this.game;
    if (p.state === 'fly') return this.requestLand();
    if (!p.alive || !LOCO.has(p.state)) return false;
    if (g.state !== 'explore' && g.state !== 'boss') return false;
    const b = this.broom();
    if (!b?.arrived) {
      this._emit('mountFail', { reason: 'noBroom' });
      return false;
    }
    const d = Math.hypot(b.group.position.x - p.position.x, b.group.position.z - p.position.z);
    if (!(d <= FLIGHT.mountRange)) {
      this._emit('mountFail', { reason: 'tooFar' });
      return false;
    }
    // never duplicate: the spell's broom mesh is the one ridden (a second call while it exists fails
    // in spells.js before it reaches here)
    this.phase = 'mount';
    this.t = this.phaseT = 0;
    this.landRequested = false;
    this.vel.set(0, 0, 0);
    p.position.y = Math.max(0, p.position.y);
    // the seated riding pose (anim.js `ride`; it reads this flight's lean / bank / speed)
    p._enter('fly', 'ride', 0.25);
    p.buf.action = null;
    p.buf.spell = null;
    p._setLock?.(false);
    p.groundVel.x = p.groundVel.z = 0;
    this.prevYaw = p.yaw;
    this._emit('mounted', { x: +p.position.x.toFixed(2), z: +p.position.z.toFixed(2) });
    return true;
  }

  /** V while riding: down and off. */
  requestLand() {
    if (!this.active || this.phase === 'land') return false;
    this.landRequested = true;
    return true;
  }

  /** A hit, a death, a rest, a reset: he is put down at once (never left standing in the air). */
  cancel(reason = 'cancel') {
    if (this.phase === 'idle' && this.player.state !== 'fly') return false;
    this._landNow(reason);
    return true;
  }

  tick(dt) {
    dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    const p = this.player.position;
    const b = this.broom();
    if (!b) {
      // the broom was cleared under him (a reset / a level change): he comes down where he is
      this._landNow('noBroom');
      return;
    }
    this.t += dt;
    this.phaseT += dt;
    switch (this.phase) {
      case 'mount': {
        const k = clamp(this.phaseT / FLIGHT.mountTime, 0, 1);
        p.y = FLIGHT.moveStartY * (k * k * (3 - 2 * k));
        this.vel.set(0, 0, 0);
        if (k >= 1) this._setPhase('takeoff', 'mounted');
        break;
      }
      case 'takeoff': {
        const k = clamp(this.phaseT / FLIGHT.takeoffTime, 0, 1);
        const u = k * k * (3 - 2 * k);
        p.y = FLIGHT.moveStartY + (FLIGHT.takeoffY - FLIGHT.moveStartY) * u;
        this.vel.set(0, 0, 0);
        if (k >= 1) this._setPhase('cruise', 'flying');
        break;
      }
      case 'cruise':
        this._cruise(dt);
        break;
      case 'land':
        this._land(dt);
        break;
      default:
        break;
    }
    if (!Number.isFinite(p.x + p.y + p.z)) {
      // never a NaN position: put him back on the ground at the spawn
      p.set(this.game.CONFIG?.world?.playerSpawn?.x ?? 0, 0, this.game.CONFIG?.world?.playerSpawn?.z ?? 0);
      this._landNow('nonFinite');
      return;
    }
    this._placeBroom();
  }

  _cruise(dt) {
    const p = this.player.position, I = this.player.intent, inp = this.game.input;
    // the stick in the CAMERA's frame: its yaw with the pitch dropped (the camera style is fixed,
    // but the movement stays true if the rig ever turns). W = away from the camera.
    const cam = this.game.camera;
    if (cam?.getWorldDirection) cam.getWorldDirection(this._fwd);
    this._fwd.y = 0;
    if (this._fwd.lengthSq() < 1e-6) this._fwd.set(0, 0, -1);
    this._fwd.normalize();
    this._right.crossVectors(this._fwd, this._up);
    if (this._right.lengthSq() < 1e-6) this._right.set(1, 0, 0);
    this._right.normalize();
    const ix = clamp(Number.isFinite(I?.x) ? I.x : 0, -1, 1);
    const iz = clamp(Number.isFinite(I?.z) ? I.z : 0, -1, 1);
    this._dir.copy(this._right).multiplyScalar(ix).addScaledVector(this._fwd, -iz);
    const len = Math.min(1, this._dir.length());
    if (len > 1e-4) this._dir.multiplyScalar(1 / Math.max(1e-4, this._dir.length()));
    else this._dir.set(0, 0, 0);
    this.want.copy(this._dir).multiplyScalar(FLIGHT.cruiseSpeed * len);
    const lambda = len > 0.01 ? FLIGHT.accel : FLIGHT.brake;
    this.vel.x = damp(this.vel.x, this.want.x, lambda, dt);
    this.vel.z = damp(this.vel.z, this.want.z, lambda, dt);

    // Space climbs, Shift sinks (both already remappable actions); no key holds the altitude
    const up = inp?.act?.('dodge') ? 1 : 0;
    const down = inp?.act?.('sprint') ? 1 : 0;
    const vy = up ? FLIGHT.climb : down ? -FLIGHT.descend : 0;
    this.vel.y = damp(this.vel.y, vy, 6, dt);

    p.x += this.vel.x * dt;
    p.z += this.vel.z * dt;
    p.y += this.vel.y * dt;

    // the airborne bound: the whole world, not the walking arena
    const max = this._bound() - FLIGHT.radius;
    const r = Math.hypot(p.x, p.z);
    if (r > max && r > 1e-6) {
      p.x *= max / r;
      p.z *= max / r;
    }
    p.y = clamp(p.y, FLIGHT.moveStartY, FLIGHT.maxY);

    // obstacles below the clearance: push out, and drop the velocity's part into them (a slide
    // along the trunk or the stone rather than a stop dead)
    if (p.y < FLIGHT.clearance) {
      const n = this._resolve(p);
      if (n) {
        const vn = this.vel.x * n.x + this.vel.z * n.z;
        if (vn < 0) {
          this.vel.x -= n.x * vn;
          this.vel.z -= n.z * vn;
        }
      }
    }

    // facing and bank: he turns to the way he flies, the broom leans into the turn
    if (len > 0.05 && (this.vel.x * this.vel.x + this.vel.z * this.vel.z) > 0.25) {
      const want = Math.atan2(this.vel.x, this.vel.z);
      const k = 1 - Math.exp(-FLIGHT.turn * dt);
      this.player.yaw += wrapAngle(want - this.player.yaw) * k;
    }
    const dyaw = wrapAngle(this.player.yaw - this.prevYaw) / Math.max(dt, 1e-3);
    this.prevYaw = this.player.yaw;
    this.bank = damp(this.bank, clamp(-dyaw * 0.06, -FLIGHT.bankMax, FLIGHT.bankMax), 6, dt);
    this.pitch = damp(this.pitch, clamp(-this.vel.y / FLIGHT.climb, -1, 1) * FLIGHT.pitchMax, 5, dt);

    // sinking onto the ground is a landing
    if (down && p.y <= FLIGHT.moveStartY + 0.02) this._setPhase('land', 'landing');
    else if (this.landRequested) this._setPhase('land', 'landing');
  }

  _land(dt) {
    const p = this.player.position;
    const air = Math.hypot(this.vel.x, this.vel.z) > 0.2;
    const lambda = air ? FLIGHT.brake : 8;
    this.vel.x = damp(this.vel.x, 0, lambda, dt);
    this.vel.z = damp(this.vel.z, 0, lambda, dt);
    this.vel.y = 0;
    p.x += this.vel.x * dt;
    p.z += this.vel.z * dt;
    if (p.y < FLIGHT.clearance) this._resolve(p);
    p.y = Math.max(0, p.y - FLIGHT.descend * FLIGHT.landFall * dt);
    this.bank = damp(this.bank, 0, 6, dt);
    this.pitch = damp(this.pitch, 0, 6, dt);
    if (p.y <= FLIGHT.groundEps) this._finishLand();
  }

  _finishLand() {
    const p = this.player.position;
    p.y = 0;
    // a landing on a stone / stump is pushed clear: it must never end inside one
    this._resolve(p, this.game.CONFIG?.world?.playerBound ?? Infinity);
    this.vel.set(0, 0, 0);
    this.phase = 'idle';
    this.phaseT = 0;
    this.bank = this.pitch = 0;
    this.landRequested = false;
    this.player.groundVel.x = this.player.groundVel.z = 0;
    if (this.player.state === 'fly') this.player._toLoco(0.18);
    this._emit('dismounted', { x: +p.x.toFixed(2), z: +p.z.toFixed(2) });
  }

  _landNow(reason) {
    const p = this.player.position;
    const wasFly = this.player.state === 'fly';
    p.y = 0;
    this._resolve(p, this.game.CONFIG?.world?.playerBound ?? Infinity);
    if (!Number.isFinite(p.x + p.y + p.z)) {
      p.set(this.game.CONFIG?.world?.playerSpawn?.x ?? 0, 0, this.game.CONFIG?.world?.playerSpawn?.z ?? 0);
    }
    this.vel.set(0, 0, 0);
    this.phase = 'idle';
    this.phaseT = 0;
    this.bank = this.pitch = 0;
    this.landRequested = false;
    this.player.groundVel.x = this.player.groundVel.z = 0;
    if (wasFly) this.player._toLoco(0.12);
    this._emit('landed', { reason, x: +p.x.toFixed(2), z: +p.z.toFixed(2) });
  }

  _setPhase(phase, state) {
    this.phase = phase;
    this.phaseT = 0;
    if (state) this._emit(state);
  }

  /** Push the hero's circle out of the ground's static circles. Returns the push's direction. */
  _resolve(pos, bound = Infinity) {
    const w = this.game.world;
    if (typeof w?.resolve !== 'function') return null;
    const ox = pos.x, oz = pos.z;
    w.resolve(pos, FLIGHT.radius, bound);
    const dx = pos.x - ox, dz = pos.z - oz;
    const d = Math.hypot(dx, dz);
    if (!(d > 1e-6)) return null;
    return { x: dx / d, z: dz / d, d };
  }

  _bound() {
    // a level may name its own airborne circle (`flightBound`); otherwise the world's ground extent
    const B = this.game.level?.flightBound;
    return Number.isFinite(B) ? clamp(B, 10, FLIGHT.bound) : FLIGHT.bound;
  }

  /** The broom under the seated rider: the shaft through his hips (the handle's grip ahead, the
   *  bristles trailing 0.7 m behind), nose dipping / rising, banking.
   *
   *  At RIDE_H the shaft is drawn where the pose's hands are. The hero is drawn through the
   *  camera-lean shear (model.js installLean: his top is shifted by k·height away from the camera so
   *  the figure reads upright), so his seated hips sit at a SCREEN height of ~0.20 m, not at their
   *  world height. The broom is a plain world object: give it the same shear at its own height and it
   *  sits under the hands in the picture as well as in world space (the broom is visual only; the
   *  flight moves `player.position`). RIDE_H is the pose's hand height (anim.js `ride`). */
  _placeBroom() {
    const b = this.broom();
    if (!b?.group) return;
    const p = this.player.position, yaw = this.player.yaw, L = this.player.lean;
    const k = L?.on ? L.k : 0;
    const h = RIDE_H;
    const x = p.x - Math.sin(yaw) * 0.7 + k * (L?.dx || 0) * h;
    const y = Math.max(0, p.y) + h;
    const z = p.z - Math.cos(yaw) * 0.7 + k * (L?.dz || 0) * h;
    b.group.position.set(x, y, z);
    b.group.rotation.y = yaw;
    b.group.rotation.x = Math.PI / 2 + this.pitch;
    b.group.rotation.z = this.bank;
    // the waiting broom resumes from here when he steps off (spells.js _updateBroom), not from
    // wherever it was last left on the ground
    b.to.x = x;
    b.to.z = z;
    b.arrived = true;
    b.group.visible = true;
  }

  _emit(state, extra) {
    if (this.game.events?.emit) this.game.events.emit('player:broom', { state, ...extra });
  }
}
