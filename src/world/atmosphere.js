import { range } from '../core/rng.js';
import { TAU } from '../core/math.js';

// Living night: the bonfire (its flames are heat in the fire field, its embers small glyphs; and its
// light), fireflies drifting at the forest edge,
// leaves falling from the canopy near the camera; skyGlow(k): the sky over the clearing burning
// orange (Armageddon, ADR-053) by warming the shared ambient and fog colours. A set with `ash: true`
// (the Ashfall courtyard) has ash flakes falling everywhere and a few drifting embers instead of the
// fireflies, mist and leaves.
// (subtle: at the phone's close LOW camera the fog fills most of the frame, and a stronger fog tint
// washed the whole view brown)
const GLOW_AMBIENT = [0.085, 0.027, 0.006]; // added to U.uAmbient at full glow
const GLOW_FOG = [0.011, 0.0032, 0.0007]; // added to U.uFogColor
export class Atmosphere {
  constructor(game, forest) {
    this.game = game;
    this.forest = forest;
    this.ash = !!forest.ash;
    // a set's own weather (`ambience: { setup(game), update(dt, game) }`): it replaces the fireflies,
    // mist and leaves (and the ash); the bonfire's flames stay
    this.ambience = forest.ambience && typeof forest.ambience.update === 'function' ? forest.ambience : null;
    try {
      this.ambience?.setup?.(game);
    } catch (err) {
      console.error('[atmosphere] ambience.setup', err);
      this.ambience = null;
    }
    this.bonfire = forest.bonfire;
    this.bonfireLit = true;
    this.glow = 0; // the sky glow shown (eases toward the asked one)
    this._glowWant = 0;
    this._glowHold = 0; // s the last skyGlow() call still holds
    this._amb0 = null; // the ambient / fog colours without the glow
    this._fog0 = null;
    this.fireAcc = 0;
    this.smokeAcc = 0;
    // the bonfire's blobs of heat and smoke (reused: no per-spawn object)
    this._blob = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0.7, size: 0.8, sizeEnd: 0.3, heat: 0.32, heatEnd: 0, drag: 1.2, gravity: 1, kind: 'fire' };
    this._smoke = { x: 0, y: 2.0, z: 0, vx: 0, vy: 0.7, vz: 0, life: 2, size: 0.8, sizeEnd: 2.2, heat: 0.3, heatEnd: 0, drag: 0.3, gravity: 0, kind: 'smoke' };
    this.emberAcc = 0;
    this.leafAcc = 0;
    this.ashAcc = 0;
    this.t = 0;
    this.light = game.lights.add({
      x: this.bonfire.x, y: 1.1, z: this.bonfire.z,
      color: [1.0, 0.46, 0.14], intensity: 2.4, radius: 9.5, flicker: 0.55,
    });
    // subtle warm amber rim light following the hero in Dense JS mode (0 intensity in Classic)
    this.heroRim = game.lights.add({
      x: 0, y: 1.6, z: 0,
      color: [1.0, 0.52, 0.14], intensity: 0, radius: 6.2, flicker: 0.18,
    });
    this.fireflies = Array.from({ length: 70 }, (_, i) => {
      const a = Math.random() * TAU;
      const r = range(Math.random, 22, 46);
      return {
        x: Math.cos(a) * r, z: Math.sin(a) * r, y: range(Math.random, 0.5, 2.8),
        p: Math.random() * 100, s: range(Math.random, 0.4, 1.0), i,
      };
    });
  }

  /**
   * The sky over the clearing glows orange by k (0..1). Call every frame while it should show; it eases
   * in and out (~0.4 s) and lets go 0.2 s after the last call.
   */
  skyGlow(k) {
    const v = Number(k);
    this._glowWant = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
    this._glowHold = 0.2;
  }

  _updateGlow(dt) {
    const U = this.game.U;
    if (!U?.uAmbient?.value || !U?.uFogColor?.value) return;
    if (this._glowHold > 0) this._glowHold -= dt;
    else this._glowWant = 0;
    if (this.glow <= 0 && this._glowWant <= 0) return;
    if (!this._amb0) {
      this._amb0 = U.uAmbient.value.clone();
      this._fog0 = U.uFogColor.value.clone();
    }
    this.glow += (this._glowWant - this.glow) * (1 - Math.exp(-dt * 2.5));
    if (this.glow < 0.002 && this._glowWant <= 0) this.glow = 0;
    const g = this.glow, a = this._amb0, f = this._fog0;
    U.uAmbient.value.setRGB(a.r + GLOW_AMBIENT[0] * g, a.g + GLOW_AMBIENT[1] * g, a.b + GLOW_AMBIENT[2] * g);
    U.uFogColor.value.setRGB(f.r + GLOW_FOG[0] * g, f.g + GLOW_FOG[1] * g, f.b + GLOW_FOG[2] * g);
    if (g === 0) {
      this._amb0 = this._fog0 = null; // (back to whatever the colours are now)
    }
  }

  update(dt) {
    this.t += dt;
    this._updateGlow(dt);
    const fxA = this.game.fx.add;
    const fxB = this.game.fx.alpha;
    const bf = this.bonfire;
    const dense = (this.game.U?.uDenseMode?.value ?? 0) > 0.5;
    // keep the warm amber hero accent light tracking the player in Dense JS mode
    if (this.heroRim) {
      const pp = this.game.player?.position;
      if (dense && pp && this.game.state !== 'title') {
        this.heroRim.x = pp.x;
        this.heroRim.y = (pp.y ?? 0) + 1.55;
        this.heroRim.z = pp.z;
        this.heroRim.intensity = 1.15;
      } else {
        this.heroRim.intensity = 0;
      }
    }

    if (this.bonfireLit) {
      // the flames: heat in the fire field (render/fireField.js). Small cool blobs born over the
      // logs that climb and shrink; they overlap at the foot (a yellow heart) and thin out into
      // red tongues above it
      const fire = this.game.fx.fire;
      this.fireAcc += dt * 26;
      while (this.fireAcc >= 1) {
        this.fireAcc -= 1;
        if (!fire) continue;
        const a = Math.random() * TAU, r = Math.random() * 0.3;
        const b = this._blob;
        b.x = bf.x + Math.cos(a) * r; b.y = 0.5 + Math.random() * 0.25; b.z = bf.z + Math.sin(a) * r;
        b.vx = (Math.random() - 0.5) * 0.3; b.vy = 1.1 + Math.random() * 1.2; b.vz = (Math.random() - 0.5) * 0.3;
        b.life = 0.5 + Math.random() * 0.45;
        b.size = 0.7 + Math.random() * 0.3;
        fire.spawn(b);
      }
      this.smokeAcc += dt * 1.6;
      while (this.smokeAcc >= 1) {
        this.smokeAcc -= 1;
        const s = this._smoke;
        s.x = bf.x + (Math.random() - 0.5) * 0.3; s.z = bf.z + (Math.random() - 0.5) * 0.3;
        s.vx = 0.25 + Math.random() * 0.25; s.vz = (Math.random() - 0.5) * 0.3;
        s.life = 1.6 + Math.random() * 1.2;
        fire?.spawn(s);
      }
      this.emberAcc += dt * 7;
      while (this.emberAcc >= 1) {
        this.emberAcc -= 1;
        fxA.spawn({
          x: bf.x + (Math.random() - 0.5) * 0.4, y: 0.6, z: bf.z + (Math.random() - 0.5) * 0.4,
          vx: (Math.random() - 0.5) * 0.9, vy: 1.6 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 0.9,
          life: 1.4 + Math.random() * 1.6, size: 0.14, sizeEnd: 0.05,
          glyph: ".·'", color: [2.8, 0.9, 0.2], colorEnd: [0.6, 0.08, 0.01],
          alpha: 1, alphaEnd: 0, drag: 0.4, flicker: 0.6,
        });
      }
    }

    if (this.ambience) {
      this.ambience.update(dt, this.game);
      return;
    }
    if (this.ash) {
      this._ashFall(dt, fxA, fxB);
      return;
    }

    // fireflies / cool spore motes: re-emitted each frame at their wandering positions
    for (const f of this.fireflies) {
      const t = this.t * f.s + f.p;
      f.x += Math.sin(t * 0.7) * dt * 0.6;
      f.z += Math.cos(t * 0.53 + 1.3) * dt * 0.6;
      f.y = Math.max(0.3, f.y + Math.sin(t * 1.3) * dt * 0.35);
      const blink = Math.max(0, Math.sin(t * 1.9)) ** 3;
      if (blink < 0.05) continue;
      fxA.spawn({
        x: f.x, y: f.y, z: f.z, life: dt * 1.5 + 0.001, size: dense ? 0.16 : 0.2, glyph: dense ? '·.' : '·',
        color: dense ? [0.55 * blink, 1.55 * blink, 2.35 * blink] : [1.6 * blink, 2.4 * blink, 0.6 * blink],
        alpha: 1, alphaEnd: 1,
      });
    }

    // low mist: faint, wide tilde / stippled glyph banks drifting along the forest edge
    const focus = this.game.U.uFocus.value;
    this.mistAcc = (this.mistAcc ?? 0) + dt * (dense ? 5.2 : 3.2);
    while (this.mistAcc >= 1) {
      this.mistAcc -= 1;
      const a = Math.random() * TAU, r = range(Math.random, dense ? 14 : 24, 44);
      const x = focus.x + Math.cos(a) * r * (dense ? 0.75 : 1), z = focus.z + Math.sin(a) * r * (dense ? 0.75 : 1);
      if (Math.abs(x - focus.x) > 34 || Math.abs(z - focus.z) > 26) continue;
      // low alpha so overlapping strokes build soft banks
      fxB.spawn({
        x, y: range(Math.random, 0.25, 1.15), z,
        vx: 0.35 + Math.random() * 0.25, vy: 0, vz: (Math.random() - 0.5) * 0.15,
        life: 9 + Math.random() * 5, size: range(Math.random, 2.2, 4.4), sizeEnd: 5.0,
        glyph: dense ? '~-:.' : '~-', color: dense ? [0.16, 0.28, 0.36] : [0.2, 0.24, 0.3], alpha: dense ? 0.085 : 0.07, alphaEnd: 0,
        rot: (Math.random() - 0.5) * 0.15,
      });
    }

    // leaves drifting down near the camera focus, under the canopy ring
    this.leafAcc += dt * 2.2;
    while (this.leafAcc >= 1) {
      this.leafAcc -= 1;
      const a = Math.random() * TAU, r = range(Math.random, 26, 40);
      const x = focus.x + Math.cos(a) * r * 0.6, z = focus.z + Math.sin(a) * r * 0.5;
      if (Math.hypot(x, z) < 27) continue;
      fxB.spawn({
        x, y: range(Math.random, 5, 8), z,
        vx: 0.6 + Math.random() * 0.6, vy: -0.7, vz: (Math.random() - 0.5) * 0.4,
        life: 7, size: 0.28, glyph: ",`'~",
        color: [0.16, 0.26, 0.14], colorEnd: [0.1, 0.14, 0.08],
        alpha: 0.9, alphaEnd: 0.0, spin: (Math.random() - 0.5) * 4, drag: 0.2,
      });
    }
  }

  /** Ash falling round the camera focus: slow grey flakes that sway as they sink, and now and then a
   *  dim ember drifting with them (the sect still smoulders). */
  _ashFall(dt, fxA, fxB) {
    const focus = this.game.U.uFocus.value;
    this.ashAcc += dt * 26;
    while (this.ashAcc >= 1) {
      this.ashAcc -= 1;
      const x = focus.x + (Math.random() - 0.5) * 46, z = focus.z + (Math.random() - 0.5) * 34 - 4;
      const pale = Math.random();
      fxB.spawn({
        x, y: range(Math.random, 4, 9), z,
        vx: 0.25 + Math.random() * 0.35, vy: -0.55 - Math.random() * 0.35, vz: (Math.random() - 0.5) * 0.3,
        life: 9 + Math.random() * 4, size: 0.12 + pale * 0.1, glyph: ".,'`",
        color: [0.3 + pale * 0.12, 0.29 + pale * 0.11, 0.28 + pale * 0.1], colorEnd: [0.16, 0.15, 0.15],
        alpha: 0.85, alphaEnd: 0, spin: (Math.random() - 0.5) * 3, drag: 0.15,
      });
    }
    this.leafAcc += dt * 1.6;
    while (this.leafAcc >= 1) {
      this.leafAcc -= 1;
      const x = focus.x + (Math.random() - 0.5) * 40, z = focus.z + (Math.random() - 0.5) * 30 - 4;
      fxA.spawn({
        x, y: range(Math.random, 0.5, 4), z,
        vx: 0.3 + Math.random() * 0.3, vy: 0.15 + Math.random() * 0.25, vz: (Math.random() - 0.5) * 0.3,
        life: 3 + Math.random() * 3, size: 0.1, sizeEnd: 0.04, glyph: ".'",
        color: [1.6, 0.5, 0.1], colorEnd: [0.4, 0.06, 0.01], alpha: 1, alphaEnd: 0, drag: 0.3, flicker: 0.5,
      });
    }
  }

  setBonfireLit(lit) {
    this.bonfireLit = lit;
    this.light.intensity = lit ? 2.4 : 0;
  }
}
