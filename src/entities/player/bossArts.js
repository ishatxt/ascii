import * as THREE from 'three';
import { clamp } from '../../core/math.js';

// THE BOSSES' ARTS (the wizard learns what his two enemies do). Twelve techniques, two schools,
// one page each — six on the hotbar at a time (Z switches school, 6 7 8 9 0 - cast):
//
//   ASH (the Ash Disciple's jian)          VOID (the Starless Lord's spells)
//   1 Ash Crescent     a fan of sword qi   1 Void Bolt        lightning down a line
//   2 Lotus Sweep      a low spinning ring 2 Void Pull        the Void drags them in
//   3 Piercing Ash     a perilous thrust   3 Push of the Void a cone of force
//   4 Heaven-Splitting Fall  a slam        4 Wheeling Blade   the blade thrown out and home
//   5 Black Tide       the charged cleave  5 Starless Sky     strikes called from above
//   6 Three Tolls      rings of sound      6 Starless Night   three waves of the Void
//
// Each art is data (ARTS): castTime / castAt / cooldown like SPELLS, and what it does (`kind`). The
// effects live here and are run by the spellbook (spells.js `fire` / `update`): everything visible
// goes through the house style — heat in the fire field (game.fx.fire), glyph particles for sparks,
// prop-art nothing (no new geometry). Damage goes through the spellbook's own two paths
// (`_damage` for the field's targets, `_damageBoss` for the body in game.dragon: the boss's takeHit,
// so part multipliers, posture and the hurt flash are a blade's), and the world is told
// (`world.impact` / `world.ignite`) as a blow of the hero's is.

const TAU = Math.PI * 2;
const _v = new THREE.Vector3();
const rr = (a, b) => a + (b - a) * rnd();
let seed = 0x3c1d7a51;
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

/** The twelve arts, by id. `mark` is the HUD's letter, `kind` what fireArt does. */
export const ARTS = Object.freeze({
  // ---------------------------------------------------------------- the Ash Disciple's sword
  ashCrescent: {
    id: 'ashCrescent', school: 'ash', name: 'Ash Crescent', mark: 'C', kind: 'crescent',
    castTime: 0.7, castAt: 0.42, cooldown: 5, moveScale: 0.6,
    count: 3, spread: 0.34, speed: 15, range: 16, damage: 14, poise: 8, heavy: false, radius: 0.95,
  },
  lotusSweep: {
    id: 'lotusSweep', school: 'ash', name: 'Lotus Sweep', mark: 'L', kind: 'ring',
    castTime: 0.6, castAt: 0.32, cooldown: 7, moveScale: 0.4,
    radius: 3.2, damage: 24, poise: 26, heavy: true, knock: 2.2,
  },
  piercingAsh: {
    id: 'piercingAsh', school: 'ash', name: 'Piercing Ash', mark: 'P', kind: 'thrust',
    castTime: 0.75, castAt: 0.42, cooldown: 8, moveScale: 0.35,
    range: 6.2, width: 1.0, damage: 30, poise: 26, heavy: true, lunge: 3.4, knock: 2.6,
  },
  heavenFall: {
    id: 'heavenFall', school: 'ash', name: 'Heaven-Splitting Fall', mark: 'F', kind: 'slam',
    castTime: 1.05, castAt: 0.55, cooldown: 11, moveScale: 0.4,
    range: 13, radius: 2.8, damage: 32, poise: 34, heavy: true, falloff: 0.4, burn: 2.2, knock: 3,
  },
  blackTide: {
    id: 'blackTide', school: 'ash', name: 'Black Tide', mark: 'T', kind: 'cleave',
    castTime: 1.5, castAt: 0.95, cooldown: 14, moveScale: 0.3,
    range: 6.0, ang: 1.05, damage: 38, poise: 40, heavy: true, knock: 3.6,
  },
  threeTolls: {
    id: 'threeTolls', school: 'ash', name: 'Three Tolls', mark: '3', kind: 'tolls',
    castTime: 0.95, castAt: 0.45, cooldown: 10, moveScale: 0.45,
    waves: 3, gap: 0.34, speed: 9, max: 9, width: 0.9, damage: 14, poise: 12, heavy: false, knock: 1.2,
  },
  // ---------------------------------------------------------------- the Starless Lord's Void
  voidBolt: {
    id: 'voidBolt', school: 'starless', name: 'Void Bolt', mark: 'B', kind: 'bolt',
    castTime: 0.55, castAt: 0.3, cooldown: 3, moveScale: 0.55,
    range: 18, width: 1.1, damage: 24, poise: 14, heavy: false, knock: 1.2,
  },
  voidPull: {
    id: 'voidPull', school: 'starless', name: 'Void Pull', mark: 'P', kind: 'pull',
    castTime: 0.8, castAt: 0.45, cooldown: 9, moveScale: 0.4,
    radius: 11, damage: 8, poise: 20, heavy: false, drag: 4.5, knock: 0,
  },
  forcePush: {
    id: 'forcePush', school: 'starless', name: 'Push of the Void', mark: 'W', kind: 'push',
    castTime: 0.7, castAt: 0.38, cooldown: 8, moveScale: 0.4,
    range: 5.4, ang: 1.0, damage: 12, poise: 22, heavy: false, knock: 4.2, shove: 2.4,
  },
  wheelingBlade: {
    id: 'wheelingBlade', school: 'starless', name: 'Wheeling Blade', mark: 'G', kind: 'wheel',
    castTime: 0.7, castAt: 0.35, cooldown: 9, moveScale: 0.4,
    range: 12, radius: 1.5, damage: 26, poise: 18, heavy: false, knock: 1.6, out: 0.5, back: 0.45,
  },
  starlessSky: {
    id: 'starlessSky', school: 'starless', name: 'Starless Sky', mark: 'S', kind: 'sky',
    castTime: 0.85, castAt: 0.42, cooldown: 8, moveScale: 0.45,
    count: 3, gap: 0.3, range: 16, radius: 1.7, spread: 2.6, damage: 18, poise: 16, heavy: false, knock: 1.4,
  },
  starlessNight: {
    id: 'starlessNight', school: 'starless', name: 'Starless Night', mark: 'N', kind: 'night',
    castTime: 1.45, castAt: 0.9, cooldown: 16, moveScale: 0.3,
    waves: 3, gap: 0.45, speed: 10, max: 12, width: 1.1, damage: 22, poise: 28, heavy: true, knock: 2.4,
  },
});

/** The two schools, in the order Z cycles them; each lists its six arts in hotbar order. */
export const ART_SCHOOLS = Object.freeze({
  ash: { id: 'ash', name: 'Ash Disciple', short: 'ASH', arts: ['ashCrescent', 'lotusSweep', 'piercingAsh', 'heavenFall', 'blackTide', 'threeTolls'] },
  starless: { id: 'starless', name: 'Starless Lord', short: 'VOID', arts: ['voidBolt', 'voidPull', 'forcePush', 'wheelingBlade', 'starlessSky', 'starlessNight'] },
});
export const SCHOOL_ORDER = Object.freeze(['ash', 'starless']);

/** The art a school's hotbar slot i holds (null past its six). */
export function artIn(school, i) {
  const s = ART_SCHOOLS[school];
  const id = s?.arts?.[i];
  return id && ARTS[id] ? id : null;
}

// ---------------------------------------------------------------- what a body is
/** Everything an art can hurt right now: the field's wicker targets, and the hurt spheres of the boss
 *  in play (the level's own or a Lab spawn; spells.js `_boss`). */
function bodies(sb) {
  const out = [];
  for (const T of sb.targets ?? []) if (!T.dead) out.push({ x: T.x, y: 1.1, z: T.z, r: 0.55, T });
  const boss = sb._boss?.();
  if (boss) {
    for (const h of boss.hurtSpheres) {
      if (!h || !(h.r > 0) || !Number.isFinite(h.x + h.y + h.z)) continue;
      out.push({ x: h.x, y: h.y, z: h.z, r: h.r, boss, h });
    }
  }
  return out;
}

/** One body takes an art's blow: the spellbook's own damage paths (targets, the boss's takeHit). */
function hurt(sb, e, def, cx, cz, dmg = def.damage) {
  const reach = Math.max(0.01, def.radius ?? def.width ?? 1);
  const k = def.falloff ? 1 - def.falloff * clamp(Math.hypot(e.x - cx, e.z - cz) / reach, 0, 1) : 1;
  if (e.T) {
    sb._damage(e.T, dmg * k, e.x, e.z, def.id);
    if (def.knock) e.T.leanV += def.knock;
    return dmg * k;
  }
  const dealt = sb._damageBoss(e.boss, e.h, dmg * k, e.x, e.z, def.id) ?? 0;
  return dealt;
}

/** Every body inside a circle (x, z, r) takes it. */
function circle(sb, def, x, z, r, hit = null) {
  let n = 0;
  for (const e of bodies(sb)) {
    const key = e.T ?? e.h;
    if (hit?.has(key)) continue;
    if (Math.hypot(e.x - x, e.z - z) > r + e.r) continue;
    if (hit) hit.add(key);
    if (hurt(sb, e, def, x, z) > 0) n++;
  }
  return n;
}

/** Every body inside the sector r / ang in front of `yaw` takes it. */
function cone(sb, def, yaw) {
  const p = sb.player.position, half = (def.ang ?? 1) / 2;
  let n = 0;
  for (const e of bodies(sb)) {
    const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
    if (d > def.range + e.r) continue;
    const a = Math.atan2(Math.sin(Math.atan2(dx, dz) - yaw), Math.cos(Math.atan2(dx, dz) - yaw));
    if (Math.abs(a) > half) continue;
    if (hurt(sb, e, def, p.x, p.z) > 0) n++;
    if (def.shove && e.T) {
      const l = d || 1;
      e.T.x += (dx / l) * def.shove;
      e.T.z += (dz / l) * def.shove;
      e.T.group.position.x = e.T.x;
      e.T.group.position.z = e.T.z;
    }
  }
  return n;
}

/** Every body along the ground segment (sx, sz) → (ex, ez), within `w`, takes it once (hit: the set of
 *  bodies already struck, for a projectile that carries on). */
function line(sb, def, sx, sz, ex, ez, w, hit = null) {
  const dx = ex - sx, dz = ez - sz, l2 = dx * dx + dz * dz;
  let n = 0;
  for (const e of bodies(sb)) {
    const key = e.T ?? e.h;
    if (hit?.has(key)) continue;
    const u = l2 > 1e-8 ? clamp(((e.x - sx) * dx + (e.z - sz) * dz) / l2, 0, 1) : 0;
    const cx = sx + dx * u, cz = sz + dz * u;
    if (Math.hypot(cx - e.x, cz - e.z) > w + e.r) continue;
    if (hit) hit.add(key);
    if (hurt(sb, e, def, cx, cz) > 0) n++;
  }
  return n;
}

// ---------------------------------------------------------------- drawing helpers (house style)
function spark(sb, x, y, z, n, color) {
  sb._spark(x, y, z, n, color);
}
function mote(sb, x, y, z, color) {
  sb._mote(x, y, z, color);
}
function glow(sb, x, y, z, color, intensity, radius, life) {
  sb._light(x, y, z, color, intensity, radius, life);
}
function heat(sb, x, y, z, vx, vy, vz, life, size, hot, kind, drag = 1.4) {
  sb.game.fx?.fire?.spawn?.({ x, y, z, vx, vy, vz, life, size, sizeEnd: size * 0.3, heat: hot, heatEnd: 0.12, kind, drag });
}

/** A stroke of fire from a to b (a lightning line, a crescent's edge): small letters in the fire
 *  field, so it prints like everything that burns. */
function stroke(sb, ax, ay, az, bx, by, bz, kind, hot = 1.2, step = 0.42) {
  const len = Math.hypot(bx - ax, by - ay, bz - az);
  const n = Math.max(1, Math.round(len / step));
  for (let i = 0; i <= n; i++) {
    const u = i / n, j = i === 0 || i === n ? 0 : 0.14;
    heat(sb, ax + (bx - ax) * u + rr(-j, j), ay + (by - ay) * u + rr(-j, j), az + (bz - az) * u + rr(-j, j), 0, rr(0, 0.4), 0, rr(0.16, 0.3), rr(0.26, 0.42), hot, kind, 2);
  }
}

// ---------------------------------------------------------------- the arts
/** An art's release (spellbook `fire`). */
export function fireArt(sb, def) {
  const p = sb.player.position, yaw = sb.player.yaw;
  switch (def.kind) {
    case 'crescent': castCrescent(sb, def); break;
    case 'ring': castRing(sb, def); break;
    case 'thrust': castThrust(sb, def, yaw); break;
    case 'slam': castSlam(sb, def); break;
    case 'cleave': castCleave(sb, def, yaw); break;
    case 'tolls': castTolls(sb, def); break;
    case 'bolt': castVoidBolt(sb, def); break;
    case 'pull': castPull(sb, def); break;
    case 'push': castPush(sb, def, yaw); break;
    case 'wheel': castWheel(sb, def); break;
    case 'sky': castSky(sb, def); break;
    case 'night': castNight(sb, def); break;
    default: break;
  }
  sb.game.shake?.(def.heavy ? 0.32 : 0.14);
  sb.game.punch?.(def.heavy ? 2.0 : 1.0);
  return true;
}

/** Ash Crescent: `count` crescents of sword qi thrown along the aim, in a fan. */
function castCrescent(sb, def) {
  const p = sb.player.position, a = sb._aimPoint(def.range);
  const base = Math.atan2(a.x - p.x, a.z - p.z);
  const t = sb.tip(new THREE.Vector3());
  const n = Math.max(1, def.count);
  for (let i = 0; i < n; i++) {
    const ang = base + (i - (n - 1) / 2) * def.spread;
    sb.arts.push({
      kind: 'crescent', def, x: t.x, y: Math.max(0.55, t.y), z: t.z,
      vx: Math.sin(ang) * def.speed, vz: Math.cos(ang) * def.speed, ang,
      life: def.range / def.speed, t: 0, hit: new Set(),
    });
  }
  stroke(sb, t.x, t.y, t.z, t.x + Math.sin(base) * 0.8, t.y, t.z + Math.cos(base) * 0.8, 'steel', 1.1, 0.3);
  spark(sb, t.x, t.y, t.z, 6, [1.3, 1.5, 2.4]);
}

/** Lotus Sweep: a low spinning cut all the way round him. */
function castRing(sb, def) {
  const p = sb.player.position;
  const n = circle(sb, def, p.x, p.z, def.radius);
  sb._ring(p.x, p.z, 0.9, 'steel', 1.2, 26);
  sb._ring(p.x, p.z, def.radius * 0.72, 'steel', 0.9, 28);
  sb._ring(p.x, p.z, def.radius, 'fire', 0.8, 36);
  glow(sb, p.x, 0.8, p.z, [0.85, 0.9, 1.25], 3.0, def.radius + 2.5, 0.32);
  spark(sb, p.x, 0.55, p.z, 12, [1.2, 1.3, 1.9]);
  sb.game.world?.impact?.(p.x, p.z, def.radius * 0.7, 1.1, { kind: 'blunt', by: 'player' });
  if (!n) sb.game.shake?.(0.1);
}

/** Piercing Ash: a perilous thrust down a long line, with a lunge after it. */
function castThrust(sb, def, yaw) {
  const p = sb.player.position;
  const ex = p.x + Math.sin(yaw) * def.range, ez = p.z + Math.cos(yaw) * def.range;
  const n = line(sb, def, p.x, p.z, ex, ez, def.width);
  stroke(sb, p.x, 1.0, p.z, ex, 1.0, ez, 'steel', 1.5, 0.5);
  spark(sb, ex, 1.0, ez, 10, [1.4, 1.5, 2.2]);
  sb.game.world?.impact?.(ex, ez, def.width * 1.4, 1.2, { kind: 'thrust', by: 'player' });
  // the lunge: he carries himself along the thrust (stopped by the world like a walk)
  const to = { x: p.x + Math.sin(yaw) * def.lunge, z: p.z + Math.cos(yaw) * def.lunge };
  sb.game.world?.resolve?.(to, sb.player.radius ?? 0.45, sb.game.CONFIG?.world?.playerBound ?? Infinity);
  if (Number.isFinite(to.x + to.z)) { p.x = to.x; p.z = to.z; }
  sb._ring(p.x, p.z, 0.6, 'steel', 1.0, 14);
  if (!n) sb.game.shake?.(0.1);
}

/** Heaven-Splitting Fall: the slam comes down on the aim a beat later (a ring of fire where it lands). */
function castSlam(sb, def) {
  const a = sb._aimPoint(def.range);
  sb.arts.push({ kind: 'slam', def, x: a.x, z: a.z, t: 0.42 });
  sb._ring(a.x, a.z, def.radius, 'fire', 0.75, 44);
  sb._ring(a.x, a.z, def.radius * 0.55, 'steel', 1.0, 22);
  glow(sb, a.x, 2.2, a.z, [1.5, 0.5, 0.14], 3.4, 9, 0.55);
  for (let i = 0; i < 14; i++) {
    const ang = rnd() * TAU, r = Math.sqrt(rnd()) * def.radius;
    mote(sb, a.x + Math.cos(ang) * r, rr(0.6, 2.4), a.z + Math.sin(ang) * r, [2.0, 0.95, 0.3]);
  }
}

/** Black Tide: the charged cleave, a wide long sector in front of him. */
function castCleave(sb, def, yaw) {
  const p = sb.player.position;
  const n = cone(sb, def, yaw);
  for (let i = 0; i < 30; i++) {
    const ang = yaw + (i / 29 - 0.5) * def.ang;
    const r = def.range * rr(0.55, 0.95);
    heat(sb, p.x + Math.sin(ang) * r, rr(0.35, 1.7), p.z + Math.cos(ang) * r, Math.sin(ang) * 1.4, rr(0.4, 1.6), Math.cos(ang) * 1.4, rr(0.4, 0.8), rr(0.7, 1.3), rr(1.1, 2.0), 'steel', 1.5);
  }
  sb._ring(p.x, p.z, 1.0, 'steel', 1.3, 24);
  sb._ring(p.x, p.z, def.range * 0.7, 'void', 1.1, 30);
  glow(sb, p.x, 1.3, p.z, [1.5, 0.5, 0.2], 4.2, 9, 0.5);
  sb.game.world?.impact?.(p.x + Math.sin(yaw) * 2.4, p.z + Math.cos(yaw) * 2.4, 2.4, 2.0, { kind: 'cut', by: 'player' });
  if (!n) sb.game.shake?.(0.12);
}

/** Three Tolls: three rings of sound run out from him, a beat apart. */
function castTolls(sb, def) {
  const p = sb.player.position;
  for (let i = 0; i < def.waves; i++) {
    sb.arts.push({
      kind: 'wave', def, x: p.x, z: p.z, t: i * def.gap, r: 0.6, max: def.max,
      speed: def.speed, width: def.width, dmg: def.damage * (i === def.waves - 1 ? 1.3 : 1), hit: new Set(),
    });
  }
  sb._ring(p.x, p.z, 0.8, 'steel', 1.2, 20);
  glow(sb, p.x, 1.0, p.z, [0.95, 0.95, 1.15], 2.6, 6, 0.4);
  sb.game.punch?.(1.6);
}

/** Void Bolt: the Lord's line of Void lightning down the aim. */
function castVoidBolt(sb, def) {
  const p = sb.player.position, a = sb._aimPoint(def.range);
  const len = Math.min(def.range, Math.hypot(a.x - p.x, a.z - p.z) || def.range);
  const ang = Math.atan2(a.x - p.x, a.z - p.z);
  const ex = p.x + Math.sin(ang) * len, ez = p.z + Math.cos(ang) * len;
  const n = line(sb, def, p.x, p.z, ex, ez, def.width);
  stroke(sb, p.x, 1.25, p.z, ex, 1.1, ez, 'void', 1.8, 0.35);
  stroke(sb, p.x, 1.3, p.z, ex, 1.15, ez, 'steel', 1.2, 0.6);
  spark(sb, ex, 1.1, ez, 14, [1.5, 1.4, 2.6]);
  glow(sb, ex, 1.1, ez, [0.75, 0.6, 1.6], 3.4, 6, 0.42);
  sb.game.world?.impact?.(ex, ez, def.width, 1.3, { kind: 'bolt', by: 'player' });
  sb.game.world?.scorch?.ground?.(ex, ez, 0.9);
  if (!n) sb._spark(ex, 1.0, ez, 8, [1.1, 1.2, 2.0]);
}

/** Void Pull: everything within reach is dragged toward him by the Void. */
function castPull(sb, def) {
  const p = sb.player.position, r = def.radius;
  for (const T of sb.targets ?? []) {
    if (T.dead) continue;
    const dx = T.x - p.x, dz = T.z - p.z, d = Math.hypot(dx, dz);
    if (d > r || d < 0.8) continue;
    const k = Math.min(def.drag, d - 0.9);
    T.x -= (dx / d) * k;
    T.z -= (dz / d) * k;
    T.group.position.x = T.x;
    T.group.position.z = T.z;
    T.leanV += 1.4;
  }
  circle(sb, def, p.x, p.z, r);
  // the Void draws in: motes race toward him from the ring's edge
  for (let i = 0; i < 40; i++) {
    const ang = rnd() * TAU, rad = rr(0.4, 1) * r;
    const x = p.x + Math.cos(ang) * rad, z = p.z + Math.sin(ang) * rad;
    heat(sb, x, rr(0.3, 2.6), z, ((p.x - x) / rad) * 5, rr(-0.4, 0.8), ((p.z - z) / rad) * 5, rr(0.25, 0.5), 0.5, 0.9, 'void', 0.6);
  }
  sb._ring(p.x, p.z, r, 'void', 0.9, 48);
  sb._ring(p.x, p.z, 1.2, 'void', 1.4, 26);
  glow(sb, p.x, 1.2, p.z, [0.7, 0.55, 1.5], 4.0, 8, 0.45);
  sb.game.shake?.(0.16);
}

/** Push of the Void: a cone of force that throws them off their feet. */
function castPush(sb, def, yaw) {
  const p = sb.player.position;
  const n = cone(sb, def, yaw);
  for (let i = 0; i < 26; i++) {
    const ang = yaw + (i / 25 - 0.5) * def.ang;
    const r = def.range * rr(0.35, 1);
    heat(sb, p.x + Math.sin(ang) * r, rr(0.4, 2.0), p.z + Math.cos(ang) * r, Math.sin(ang) * 3.2, rr(0.2, 1.4), Math.cos(ang) * 3.2, rr(0.25, 0.5), 0.6, 1.5, 'void', 1.2);
  }
  sb._ring(p.x, p.z, def.range * 0.55, 'void', 1.2, 30);
  glow(sb, p.x, 1.2, p.z, [0.7, 0.6, 1.5], 3.0, 7, 0.4);
  sb.game.world?.impact?.(p.x + Math.sin(yaw) * 2.2, p.z + Math.cos(yaw) * 2.2, 1.6, 1.4, { kind: 'blast', by: 'player' });
  if (!n) sb.game.shake?.(0.1);
}

/** Wheeling Blade: the staff's own blade thrown out, round the aim and home to his hand. */
function castWheel(sb, def) {
  const p = sb.player.position, a = sb._aimPoint(def.range);
  const t = sb.tip(new THREE.Vector3());
  sb.arts.push({
    kind: 'wheel', def, x: t.x, y: t.y, z: t.z, sx: t.x, sz: t.z, ax: a.x, az: a.z,
    t: 0, spin: 0, hit: new Set(), dx: Math.sin(sb.player.yaw), dz: Math.cos(sb.player.yaw),
  });
  spark(sb, t.x, t.y, t.z, 8, [1.4, 1.3, 2.4]);
  glow(sb, t.x, t.y, t.z, [0.8, 0.7, 1.6], 2.2, 5, 0.25);
}

/** Starless Sky: three strikes called down round the aim, a beat apart. */
function castSky(sb, def) {
  const a = sb._aimPoint(def.range);
  for (let i = 0; i < def.count; i++) {
    const ang = rnd() * TAU, r = Math.sqrt(rnd()) * def.spread;
    sb.arts.push({
      kind: 'strike', def, x: a.x + Math.cos(ang) * r, z: a.z + Math.sin(ang) * r,
      t: 0.34 + i * def.gap, radius: def.radius, hit: new Set(),
    });
  }
  sb._ring(a.x, a.z, def.radius, 'void', 0.8, 32);
  for (let i = 0; i < 16; i++) {
    const ang = rnd() * TAU, r = Math.sqrt(rnd()) * def.spread;
    mote(sb, a.x + Math.cos(ang) * r, rr(2.4, 5.5), a.z + Math.sin(ang) * r, [1.3, 1.2, 2.4]);
  }
}

/** Starless Night: three waves of the Void run out from him across the ground. */
function castNight(sb, def) {
  const p = sb.player.position;
  for (let i = 0; i < def.waves; i++) {
    sb.arts.push({
      kind: 'wave', def, x: p.x, z: p.z, t: i * def.gap, r: 0.8, max: def.max,
      speed: def.speed, width: def.width, dmg: def.damage, hit: new Set(),
    });
  }
  sb._blast(p.x, p.z, 2.2);
  sb._ring(p.x, p.z, 1.4, 'void', 1.6, 30);
  glow(sb, p.x, 1.6, p.z, [0.6, 0.5, 1.5], 6.0, 14, 0.9);
  sb.game.shake?.(0.45);
  sb.game.world?.impact?.(p.x, p.z, 2.6, 2.2, { kind: 'blast', by: 'player' });
  sb.game.world?.forest?.ambience?.flare?.(1);
}

// ---------------------------------------------------------------- per frame
/** Step every art still in the air (spellbook `update`). */
export function updateArts(sb, dt) {
  const L = sb.arts;
  if (!L || !L.length) return;
  dt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  for (let i = L.length - 1; i >= 0; i--) {
    const a = L[i], def = a.def;
    try {
      if (a.kind === 'crescent') stepCrescent(sb, a, dt);
      else if (a.kind === 'slam') stepSlam(sb, a, dt);
      else if (a.kind === 'wave') stepWave(sb, a, dt);
      else if (a.kind === 'strike') stepStrike(sb, a, dt);
      else if (a.kind === 'wheel') stepWheel(sb, a, dt);
    } catch (err) {
      console.error(`[arts] ${def?.id ?? a.kind} failed`, err);
      L.splice(i, 1);
      continue;
    }
    if (a.gone) L.splice(i, 1);
  }
}

function stepCrescent(sb, a, dt) {
  const dx = a.vx * dt, dz = a.vz * dt;
  const sx = a.x, sz = a.z;
  a.x += dx;
  a.z += dz;
  a.life -= dt;
  line(sb, a.def, sx, sz, a.x, a.z, a.def.radius * 0.6, a.hit);
  // the crescent's own edge (two small strokes either side of its path)
  const px = Math.cos(a.ang), pz = -Math.sin(a.ang);
  for (const side of [-1, 1]) {
    heat(sb, a.x + px * side * 0.62, a.y, a.z + pz * side * 0.62, dx * 4, rr(0, 0.3), dz * 4, 0.22, 0.62, 1.35, 'steel', 1.6);
  }
  if (rnd() < 0.4) mote(sb, a.x, a.y + rr(-0.2, 0.3), a.z, [1.4, 1.5, 2.3]);
  if (a.life <= 0) {
    spark(sb, a.x, a.y, a.z, 6, [1.2, 1.3, 1.9]);
    a.gone = true;
  }
}

function stepSlam(sb, a, dt) {
  a.t -= dt;
  if (a.t > 0) return;
  const n = circle(sb, a.def, a.x, a.z, a.def.radius);
  sb._blast(a.x, a.z, a.def.radius);
  sb._ring(a.x, a.z, a.def.radius * 1.15, 'fire', 1.4, 44);
  glow(sb, a.x, 1.4, a.z, [1.6, 0.55, 0.14], 5.5, 11, 0.8);
  spark(sb, a.x, 1.1, a.z, 18, [1.9, 1.0, 0.35]);
  sb.game.world?.impact?.(a.x, a.z, a.def.radius, 1.8, { kind: 'blast', by: 'player' });
  sb.game.world?.ignite?.(a.x, a.z, a.def.radius * (a.def.burn ?? 0.7), 0.85);
  sb.game.shake?.(0.4);
  if (!n) sb.game.shake?.(0.12);
  a.gone = true;
}

function stepWave(sb, a, dt) {
  if (a.t > 0) {
    a.t -= dt;
    if (a.t > 0) return;
    sb.game.punch?.(1.2);
  }
  const prev = a.r;
  a.r += a.speed * dt;
  if (a.r > a.max + 1) {
    a.gone = true;
    return;
  }
  for (const e of bodies(sb)) {
    const key = e.T ?? e.h;
    if (a.hit.has(key)) continue;
    const d = Math.hypot(e.x - a.x, e.z - a.z);
    if (d + e.r < prev || d - e.r > a.r) continue;
    a.hit.add(key);
    hurt(sb, e, a.def, a.x, a.z, a.dmg);
  }
  // the front, drawn where it runs (a line of heat with a seam on its leading edge)
  const n = Math.min(120, Math.max(16, Math.round((TAU * a.r) / 0.6)));
  const kind = a.def.school === 'starless' ? 'void' : 'steel';
  for (let i = 0; i < n; i += 2) {
    const ang = (i / n) * TAU;
    heat(sb, a.x + Math.cos(ang) * a.r, 0.16, a.z + Math.sin(ang) * a.r, 0, rr(0.2, 1.1), 0, rr(0.16, 0.3), 0.5, 1.0, kind, 1.8);
  }
  if (rnd() < 0.5) {
    const ang = rnd() * TAU;
    mote(sb, a.x + Math.cos(ang) * a.r, rr(0.2, 1.2), a.z + Math.sin(ang) * a.r, kind === 'void' ? [1.2, 1.1, 2.4] : [1.4, 1.4, 1.9]);
  }
}

function stepStrike(sb, a, dt) {
  a.t -= dt;
  // the mark gathers overhead
  if (rnd() < 0.4) heat(sb, a.x + rr(-0.5, 0.5), rr(2.0, 4.6), a.z + rr(-0.5, 0.5), 0, rr(-1.2, -0.2), 0, 0.22, 0.4, 0.9, 'void', 0.8);
  if (a.t > 0) return;
  stroke(sb, a.x, 5.4, a.z, a.x, 0.1, a.z, 'void', 2.0, 0.5);
  circle(sb, a.def, a.x, a.z, a.radius, a.hit);
  sb._ring(a.x, a.z, a.radius, 'void', 1.2, 30);
  spark(sb, a.x, 0.6, a.z, 12, [1.3, 1.2, 2.5]);
  glow(sb, a.x, 0.9, a.z, [0.8, 0.65, 1.6], 3.6, 6, 0.4);
  sb.game.world?.impact?.(a.x, a.z, a.radius, 1.2, { kind: 'bolt', by: 'player' });
  sb.game.shake?.(0.2);
  a.gone = true;
}

function stepWheel(sb, a, dt) {
  a.t += dt;
  a.spin += dt * 26;
  const out = a.def.out, back = a.def.back;
  const sx0 = a.x, sz0 = a.z;
  if (a.t <= out) {
    // out: an arc to the aim point
    const u = clamp(a.t / out, 0, 1), e = u * u * (3 - 2 * u);
    const mx = (a.sx + a.ax) / 2, mz = (a.sz + a.az) / 2;
    const ax = a.ax - a.sx, az = a.az - a.sz, l = Math.hypot(ax, az) || 1;
    const bow = 1.6;
    const cx = mx - (az / l) * bow, cz = mz + (ax / l) * bow;
    a.x = (1 - e) * (1 - e) * a.sx + 2 * e * (1 - e) * cx + e * e * a.ax;
    a.z = (1 - e) * (1 - e) * a.sz + 2 * e * (1 - e) * cz + e * e * a.az;
    a.y = 1.1 + Math.sin(Math.PI * u) * 1.2;
  } else if (a.t <= out + back) {
    // home to his hand
    const u = clamp((a.t - out) / back, 0, 1), e = u * u;
    const h = sb.tip(_v);
    a.x = a.ax + (h.x - a.ax) * e;
    a.z = a.az + (h.z - a.az) * e;
    a.y = 1.1 + (h.y - 1.1) * e;
    if (u > 0.9) a.gone = true;
  } else {
    a.gone = true;
  }
  const mx = a.x - sx0, mz = a.z - sz0, ml = Math.hypot(mx, mz);
  if (ml > 1e-4) { a.dx = mx / ml; a.dz = mz / ml; }
  line(sb, a.def, sx0, sz0, a.x, a.z, a.def.radius * 0.55, a.hit);
  // the wheel: strokes turning round the hub, a few embers shed
  const c = Math.cos(a.spin), sn = Math.sin(a.spin), R = 0.95;
  stroke(sb, a.x - c * R, a.y, a.z - sn * R, a.x + c * R, a.y, a.z + sn * R, 'steel', 1.5, 0.34);
  heat(sb, a.x, a.y, a.z, 0, 0, 0, 0.2, 0.34, 1.1, 'void', 0.4);
  if (rnd() < 0.5) mote(sb, a.x, a.y, a.z, [1.3, 1.2, 2.4]);
  if (a.t > 0.2 && Math.hypot(mx, mz) > 0.5 && rnd() < 0.4) {
    heat(sb, sx0, a.y, sz0, -a.dx * 2, rr(0, 0.4), -a.dz * 2, 0.24, 0.4, 1.0, 'steel', 1.4);
  }
}
