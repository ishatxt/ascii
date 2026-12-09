# Implementation status — audit, phase 1A, 1B, 1C and 1D

Living document: what this repository is, what is proven to work, what is risky, and what changed in
the first step toward the wizard RPG. Written after a read-only audit of the whole tree, then updated
with phase 1A (the flat grass field).

Owner's direction: evolve the existing browser 3D ASCII game into a desktop-browser **wizard fantasy
RPG**, keeping the ASCII renderer, its visual identity, the camera and the working gameplay systems.
Phase 1A is the ground only: a simple, flat, walkable grass test scene. No wizard, weapons or spells yet.

---

## 1. Snapshot (measured on this checkout)

| | |
|---|---|
| Runtime dependency | `three@0.180.0` (WebGL2) |
| Dev dependency | `esbuild@0.28.2` |
| Node / npm | v22.22.2 / 10.9.7 |
| Source | `src/` 86,448 JS lines, 4.6 MB, ~130 modules |
| Tests | 17,994 lines (`tests/`), headless sims + static checks |
| Docs | 16,771 lines; 118 ADRs before this change (ADR-123 added) |
| Assets | 15 MB, recorded music only (`assets/audio/music/*.mp3`) |
| Minified JS bundle | 2,761,882 bytes ≈ 2.63 MiB (esbuild, `src/main.js`, measured to `/tmp`) |
| Dev server | `npm run dev` → HTTP 200 on `http://localhost:5173` |
| Local git | branch `master`, one commit `1%`; no `.github/` here (the upstream PR/CI workflow in `CLAUDE.md` cannot be run from this copy) |

The game itself: a wuxia boss rush with three levels, each its own page load (`?level=`):
Cinderwood Hollow (the Cinder Wyrm), the Ashfall Courtyard (the Ash Disciple) and the Obsidian Throne
(the Starless Lord). As of phase 1A the default level is the Grass Field (see §7).

## 2. Repository map

```
index.html              canvas, import map (three), Google Fonts, Vercel analytics
src/main.js             boot, the `game` context, frame loop, dev aids (__game, __tick, __telemetry)
src/style.css           page shell / DOM overlay base
src/core                config, input, bindings (actions + remap), cameraRig, timestep, events, math, rng
src/render              glyph atlases, shaderLib, materials, pipeline, particles, fire field, lights,
                        rigidBatch, shedDigits, wyrmGlyphs
src/world               world (assembly + destruction API), ground, grass, forest, courtyard,
                        throneHall, trainingRoom, field (phase 1A), landmarks, colliders, scorch,
                        atmosphere, fire, scars, destructibles, breakTuning
src/combat              rules (tells, defence windows, posture), clashFx, cutFx
src/entities/player     player, combat (attack tables), anim (4.7k), flurry, fx, stances, swings,
                        spells (1C), flight (1D: the ridden broom), teleport (1D: charges),
                        gear/ (looks + equipment slots), heroParts (generated)
src/entities/dragon     dragon, ai, attacks, fire/bullet/terrain attacks, rig, model, heads, fx, hazards
src/entities/enemies    duelist/ (shared human-boss engine), ashDisciple/, starlessLord/
src/levels              registry + field / cinderwood / ashfall / starless data modules
src/game                flow (title → explore → bossIntro → boss → dead | victory), grade, stats, telemetry
src/ui                  HUD, hudStyle, screens, glyphBar, blockText, minimap, tells, callouts, feed,
                        nameTags, project, touch, gamepad, remap, changelog(+panel)
src/audio               audio engine, sfx, music, tracks, ambience, dsp, voice, fire
src/dev                 Lab (1.5k), hitbox overlay, model viewer, training, timing trainer
tests/                  run.mjs (8 tasks), integration/{integ,duel,lord,world}.mjs + shim, glyphcheck,
                        changelogcheck
docs/                   ARCHITECTURE (contracts), STYLE, COMBAT, ROADMAP, DECISIONS (ADR-001..123),
                        DEVLOG
```

## 3. Runtime

### 3.1 Boot (`src/main.js`)

`loadFonts()` (2.5 s cap, system monospace fallback) → level from `?level=` → `applyLevel()` merges
`level.world` into `CONFIG.world` **before** any module reads it → renderer, glyph atlas, scenes,
camera, `Pipeline` → the `game` context (clocks, `fx` pools, hitstop/shake/punch/kick, events, input,
cameraRig, lights, settings) → `World` → `AudioEngine` → `Player` → `level.createBoss(game)` into
`game.dragon` / `game.boss` → `Hud` → gamepad → touch → `GameFlow` → `Lab`.

Construction order is a contract: a constructor must not dereference modules built later.

### 3.2 Frame

1. wheel zoom, mouse ray to the ground plane, gamepad/touch aim.
2. `runFrame`: 1–6 simulation steps (≤ 20.8 ms each, ADR-103). Each step: clocks → lab → flow →
   player → boss → world → lights → fx (alpha, add, fire, shed). Input edges are consumed after the
   first step.
3. lab post-update → camera rig (follow, zoom, shake, punch, keep-in-view, mobile profiles) → view
   override (Lab model viewer) → shared uniforms → HUD → audio.
4. `pipeline.render()` → `lab.postRender()`.

Every simulation module is called through `safe(name, fn)`: an error is logged (first 3 times) and the
frame keeps running. Dev aids: `__game`, `__tick(dt, frames)`, `__telemetry()`, `__inspect(x,y,w,h)`,
the Lab (`?lab`, F1).

### 3.3 Render (`src/render/pipeline.js`)

`updateShadowCamera` → matrices once → rigid bone sync → moon shadow map (plain + rigid batched) →
world into `sceneRT` → "hero seen through cover" pass → fire field (heat → flame texture) → ASCII
screen-grid pass → FX particles → bloom (4 blurs) → final grade (ACES, vignette, hurt/desat/warm) →
`updateZoomArt` (the zoom ladder). There is no skybox: the scene's background is the fog colour.

## 4. Systems traced — reusable

- **ASCII renderer and art paths** — world atlas (128 glyphs), screen-grid ramps, carved glyph
  floors, prop art (`FLAG.ART_PROP`), creature art (`FLAG.ART`), the fire field, glyph particles.
  Contract: `docs/STYLE.md`. Enforced by `tests/glyphcheck.mjs`.
- **Camera rig** — damped follow, user zoom (wheel/pinch), cinematic overrides, keep-in-view, mobile
  and portrait profiles, zoom ladder.
- **Input** — named actions (`core/bindings.js`) with rebinding, mouse, gamepad, touch virtual
  sources; UI chips follow remaps; one API for all devices.
- **Timestep, events, `game` context** — documented in `docs/ARCHITECTURE.md`.
- **Collision** — static circles on XZ + a circular arena bound (`world/colliders.js`), ground clamp
  at y = 0 in the player.
- **Combat rules** — tell types (`normal` / `blue` / `red`), block / parry / perfect dodge windows,
  guard meter, posture, hitstop; numbers in `combat/rules.js` and the actors' tuning modules.
- **Data-driven attacks** — player attack tables (`player/combat.js`), dragon attacks, duelist move
  kits; good place to hang spells later.
- **Duelist engine** — shared humanoid boss brain/director/ledger; reusable for regular enemies.
- **Flow, HUD, minimap, name tags, banners, audio, Lab, headless test harness.**

## 5. Risks / unfinished (for the wizard RPG)

1. **No persistence of progress** — only settings, keybinds, telemetry and changelog flags use
   `localStorage`. No save/load, inventory, rewards or quests (fixed rewards are roadmap-only).
2. **One boss, one page load** — `game.dragon === game.boss`; switching level reloads the page. No
   hub, area streaming or multi-enemy encounters.
3. **Boss-centric naming** — `GameFlow` consumes `dragon:*` events for every boss (the human duelists
   included). Mobs/NPCs will multiply this coupling; an actor-agnostic adapter is needed.
4. **Projectiles are dragon-owned** — `dragon/bullets.js`, `hazards.js`, `terrain.js` take the dragon.
   A player spell cannot reuse them without extracting a shared projectile/hazard subsystem.
5. **Melee-centric hero** — parry, perfect dodge, flurry, plunge, lock-on, 5-hit chain; no resource
   meter or cast states. Casting touches `player.js`, `combat.js`, `anim.js`, HUD, audio and tests.
6. **Arena assumptions** — circular bounds and circle colliders; open areas/interiors need more.
7. **Content is hand-coded JS** — level sets are 25–1000-line modules, no editor.
8. **Strict, test-enforced art contract** — new visible things must use the existing glyph paths.
9. **Performance headroom is narrow** — ~690k triangles/frame (grass ~600k), DPR up to 2 at HIGH.
   LOW/MEDIUM presets and mobile scaling exist; more actors/props need batching and quality tiers.
10. **Hero/animator cost** — 4.7k-line procedural animator, 213 KB generated `heroParts.js`; weapons
    read `DIM`. New outfits/weapons/races are expensive without a tooling pass.
11. **Local copy is a snapshot** — no CI metadata or history here (see §1).
12. **Timing contracts** — hitstop, `timeScale`, `fxDt`, one-frame input edges.

## 6. Baseline measurements

- Dev server: `npm run dev` → HTTP 200.
- Bundle: 2.63 MiB minified JS (+ CSS/HTML inline; 15 MB assets copied beside it).
- `npm test`: **ALL PASSED** on the pre-change tree (8 tasks, including the three `integ` shards, the
  duelist and Lord suites, the world suite, glyph check and changelog check).
- Browser: measured with `chrome-headless-shell` + SwiftShader (software rendering). Numbers are
  recorded in §8; they are **not** representative of a GPU and are not used as a frame-rate target.

## 7. Phase 1A — the flat grass field (what changed)

Goal: the active scene is a simple, flat, walkable grass testing environment, with the ASCII identity
and the existing systems intact; no wizard, weapons or spells.

- **`src/world/field.js` (new)** — `createField(U, colliders)` returns the set shape `world.js` reads
  (`world.js` builds the flat ground and the grass itself, as for every level). The set adds one
  prop, the bonfire (`forest.js buildBonfire`, prop art path), plus `grass: { replace: true, density }`
  and a night `sky`. No trees, stones, ruins, landmarks, breakables (`[]`), nest (`null`) or weather
  particles (an empty `ambience`).
- **`src/levels/field.js` (new)** — the level definition: id `field`, aliases `grass`, `meadow`,
  `test`; name "Verdant Field"; `createBoss: () => null`; flow lines.
- **`src/levels/index.js`** — imports the field, `LEVELS = [FIELD, CINDERWOOD, ASHFALL, STARLESS]`,
  `DEFAULT_LEVEL = FIELD`. The three fights are unchanged and load by `?level=`; the title screen's
  stage picker lists all four.
- **`src/world/world.js`** — optional `grass.replace`: a set's own density map instead of the forest
  meadow's radial thinning (the meadow is Cinderwood's layout and leaves a visible edge in an open
  field). Existing sets are unaffected (flag absent).
- **`src/main.js`** — the per-step boss update is guarded (`game.dragon?.update?.(dt)`): a level with
  no boss is now valid. Every other consumer already read the boss slot with `?.`.
- **Tests** — the level registry scenario (`tests/integration/duel.mjs`) now asserts the field as the
  default and `levelUrl('field', ...)` as the parameter-dropping default; the other level assertions
  are unchanged.
- **Docs/history** — ADR-123, ARCHITECTURE levels section, ROADMAP M5, DEVLOG, CHANGELOG and the
  in-game WHAT'S NEW entry.

Design notes:
- The ground is the same carved glyph soil as every level (one plane, y = 0), so collision is exactly
  flat and reliable: the player clamps to the ground unless a move lifts him.
- Grass density: full to 62 m, eased out by 72 m, gone under the fog (38–76 m), so the meadow has no
  visible edge. A trodden ring clears the bonfire.
- Sky: the renderer has no skybox; the background is the fog colour. The field sets a deep blue night,
  a stronger moon and further fog so the open space reads.
- Ambience is empty on purpose (no canopy leaves, no forest-edge mist or fireflies); the bonfire's
  flames and embers still run through `world/atmosphere.js`.
- Bounds: `playerBound` 58 (a circle, like every arena); the ground plane is 240 × 240 and the grass
  covers ±75 m, so the player never reaches an edge.

## 7B. Phase 1B — the wizard (what changed)

Goal: the playable character becomes an animated wizard with a robe and hat, idle / walk / run and
smooth turning on the flat field; still no weapon or spells.

- **`src/entities/player/gear/wizard.js` (new)** — four items on the existing gear slots:
  `wizard.hat` (pointed crown, swept brim, band, buckle, beard and locks), `wizard.robe` (body, V
  collar, rope belt), `wizard.sleeves` (bell sleeves, cuffs, hands) and `wizard.skirt` (six long
  panels, pale hem). `WIZARD_LOADOUT` and `WIZARD_TINT`.
- **`src/entities/player/gear/looks.js`** — `HERO_LOOKS.wizard` is `DEFAULT_LOOK`; the older outfits
  stay behind `?heroLook=` / the Lab's OUTFIT row.
- **`src/entities/player/player.js`** — walking now faces the movement direction; standing still
  still turns toward the cursor, and a lock-on still wins. Attacks commit their own aim yaw.
- **Hem fix** — the robe panels were shortened by 0.13 m (hems now ~0.33–0.46 m) so the roll / death
  route keeps them above the grass in the LOOKS test.
- **`src/main.js`** — `?quality=low|medium|high|0..2` start override (`qualityFromSearch`) for weak
  machines and repeatable software-rendered browser checks.

Look: the wizard reuses the Moonlit Robe's proven builders (shells, limbs, sheet panels), so the
animator's coat / leg / ground rules already hold. Colours are the look's own tint; no shared part ink
is written.

## 7C. Phase 1C — wand, staff and the five spells (what changed)

Goal: a visible wand and a switchable staff, a spell framework, and five working spells with cast
animations, cooldowns, effects, test targets and a cleanup pass. No broom flight and no RPG systems.

- **Weapons (`gear/wizard.js`)** — `wizard.wand` (ash rod, leather grip, silver ferrule, violet
  shard; 5 meshes) and `wizard.staff` (ironwood stave, violet grip, silver bands, a moonstone in a
  knot of claws; 9 meshes). Both are weapon-slot items on the same `sword` joint as the longsword, so
  the animator poses them in idle / walk / run / cast with no new rig. Their visible length stays
  inside the animator's 0.93 m ground clamp. `WIZARD_LOADOUT.weapon = 'wizard.wand'`;
  `WIZARD_TOOLS = ['wizard.wand', 'wizard.staff']`.
- **Bindings (`core/bindings.js`)** — `swap` on **X**; `spell1`–`spell5` on **1**–**5**. All are
  remappable through the existing remap panel; `KeyQ` was left free for the REMAP test.
- **Cast state (`player.js` + `anim.js`)** — new `cast` state: a cast id and a fired flag, movement
  at the spell's `moveScale` (no lock or jerk), aim yaw easing, a dodge (roll) possibly cancelling
  it, the effect fired at the spell's `castAt`, and the state ending at `castTime`. `POSES.cast` is
  in `WALK_KEYS`, so the legs keep walking while the weapon arm rises and thrusts at the release.
  `_startCast` throws nothing when a spell is on cooldown; it emits `player:spellFail`.
- **`src/entities/player/spells.js` (new)** — the data (`SPELLS`, `SPELL_ORDER`), the cooldowns, the
  effects, the field's test targets and the broom:
  1. **Protective Circle** — a violet ring for 8 s; incoming damage is cut 45 % (`player._takeHit`
     reads `spells.ward`). 16 s cooldown.
  2. **Destructive Spell** — a targeted blast at the aim point (22 m, 3.4 m radius, 55 damage with
     falloff): fire field, glyph sparks, a light, screen shake / punch; the world answers with
     `world.impact` + `world.ignite`. 7 s cooldown.
  3. **Attack Spell** — a violet bolt thrown at the cursor's ground point, 26 m/s, 16 damage; it
     collides with test targets and bursts. 1.2 s cooldown.
  4. **Lumos** — toggles a point light at the crystal (it rides the wand tip) plus a small stream of
     steel heat and motes; emits `player:lumos {on}` and the HUD marks it active. 1 s cooldown.
  5. **Broom Summoning** — a prop-art broom flies in from the meadow, lands beside the hero and then
     follows at a walk distance, bobbing. No flight. 18 s cooldown.
- **Art path** — the wicker test targets and the broom are `carve`d prop art (`FLAG.ART_PROP`,
  `createPropArtMaterial`); every burning / striking effect is heat in `game.fx.fire`; sparks and
  motes are glyph particles. No new glyph style, mesh shading or font.
- **HUD (`ui/hud.js`, `ui/hudStyle.js`)** — a `SP` strip under the player rows, shown only while a
  wand / staff is in hand: remappable key chips, each spell's mark (W / D / A / L / B), a cooldown
  count, and an active mark for the ward and Lumos.
- **Lab (`dev/lab.js`)** — a SPELLS section: cast each spell, swap the wand / staff, spawn targets,
  clear the spell system.
- **World/flow** — `main.js` constructs `game.spells` after the player and updates it after him;
  `flow._resetWorld` calls `spells.clear()` (targets, broom, light, bolts, ward).
- **Targets** — three wicker dummies on the field, spell-system-owned temporary props (not level
  `breakables`): 70 HP, lean and shed glyphs when hit, sink and respawn after 6 s. They exist only on
  the field's `explore` state and are removed by `clear()`.
- **Events (ARCHITECTURE catalogue)** — `player:cast`, `player:spell`, `player:spellFail`,
  `player:spellHit`, `player:ward`, `player:lumos`, `player:broom`, `player:weapon`.
- **Tests** — new `tests/integration/integ.mjs` scenario `spells`: wand → staff → wand, targets,
  ward timer + 45 % damage cut, destructive hit + cooldown, bolt flight + hit, Lumos on/off, broom
  arrival and stand-off distance, particle draw, `clear()`, clean frames.
- **Docs/history** — ADR-124 (the wizard), ARCHITECTURE event catalogue, this file, DEVLOG,
  CHANGELOG / WHAT'S NEW and ROADMAP.

### Controls (today)

| Action | Keyboard / mouse | Pad |
| --- | --- | --- |
| move / sprint | WASD / Shift | LS / LS-click |
| aim | mouse | RS |
| light / heavy attack | LMB / RMB tap | R1 / R2 |
| block / parry | hold RMB | hold R2 |
| dodge / roll | Space | B |
| drink flask | F | Y |
| lock-on | Tab | R3 |
| wand / staff | **X** | — |
| spells 1–5 | **1 2 3 4 5** | — |
| broom: mount / land | **V** | — |
| teleport | **T** | — |
| pause / help / Lab | Esc / H / F1 | — |

### Performance notes

- The wizard rig with the wand: 86 meshes, ~17 k triangles, 16 materials, 16 batches, 6 cloth panels;
  the staff adds a handful of meshes. Both stay far below the LOOKS budgets (≤ 127 meshes, ≤ 27 000
  triangles, ≤ 21 materials / draws).
- Spell effects are pooled: fire blobs and glyph particles reuse the existing `FireField` and
  `GlyphParticles` buffers; lights come from `LightPool`; the broom and the three dummies are each
  one built geometry + one prop material. Per frame the system only walks 3 targets, the live bolts
  and one broom; no per-frame allocation in the hot path (small vectors are created only at cast
  time, except the broom's damped position).
- Cleanup: `spells.clear()` removes every owned object and light; flow calls it on respawn / retry.

## 7D. Phase 1D — broom flight and teleport (what changed)

Goal: the summoned broom becomes rideable, and the wizard gains a four-charge teleport. Nothing else
is touched: no new dependencies, no renderer / camera / level-loading changes.

- **`src/entities/player/flight.js` (new)** — riding is player state `'fly'` with phases
  `idle → mount → takeoff → cruise → land`. `flight.tick(dt)` writes the hero's position; cruise
  takes the stick in the camera's frame (camera forward with pitch dropped) and eases velocity with
  exponential damping, so the same input covers the same ground at 30 and 60 fps. Space (the dodge
  action) climbs, Shift (sprint) sinks, V lands. Below `FLIGHT.clearance` 2.4 m the ground's static
  collision circles push the broom out and remove the velocity into them; above it they are flown
  over. The airborne bound is 76 m (the ground / grass extent) instead of the walking bound, so it
  flies across the whole meadow. The camera rig is untouched: it follows the raised `player.position`.
- **The rider** — a seated `ride` pose (anim.js) with the hips on the shaft, knees astride it, feet
  tucked under the sides and both hands on the handle. It reads the flight's velocity, bank and
  pitch: lean into speed, back on the climb, forward on the dive, roll into turns, a small cruise
  bob. `_placeBroom` puts the shaft at `RIDE_H` (0.16 m) over the flight root with the bristles
  trailing 0.7 m; the broom carries the camera-lean shear at its height so it sits under the hands
  on screen. The broom stays visual only; flight still writes `player.position`.
- **One broom** — `spells.fire('broom')` refuses while the broom exists (or while riding) without
  spending its cooldown; `_summonBroom` lands it at a spot clear of the collision circles and the
  bound (`_broomSpot`); `_updateBroom` yields placement to the rider. No duplicates, no summon
  inside a stone.
- **Safe while airborne** — there is no streaming (one level per page load); flight keeps the level
  loaded and never asks for a level change. `flow._explore` reads `player.airborne` and skips the
  boss wake trigger, the bonfire prompt and resting; a hit, a death, a rest or a flow reset lands
  him first (`flight.cancel`).
- **`src/entities/player/teleport.js` (new)** — four charges, +1 per 30 s of game time (empty → full
  in 120 s). Aim is `game.mouseGround`, clamped to 24 m. `invalidReason` rejects non-finite, closer
  than 1.2 m, farther than 24 m, outside the bound, inside a static circle or the boss's body;
  `use()` pays only after that passes, so a failed blink costs nothing. Effects are heat in the fire
  field (void in, steel out), glyph sparks and a light at each end; `PlayerFx.teleportBlink` leaves a
  small cold ASCII ghost of the pose he leaves (sampled before the jump) and gathers characters onto
  him at the arrival, where `ghostFx` resolves him out of the Ghostep's cold dissolve.
  `serialize()` / `restore()` are the save hooks.
- **Bindings** — new remappable actions `mount` (V) and `teleport` (T). **HUD** — a `TP` row with four
  ◆/◇ pips and an 8-cell run to the next charge; a flash on a spend, a refill and a refusal.
- **Docs/events** — ARCHITECTURE catalogue (`player:teleport`, `player:teleportFail`,
  `player:teleportCharge`, the `player:broom` ride states), ADR-126, ADR-127 (the seated ride pose
  and the blink's two ends), DEVLOG, CHANGELOG / WHAT'S NEW, ROADMAP.

### Edge cases (tested headlessly unless noted)

| Case | Behaviour |
| --- | --- |
| Pause | flow sets `timeScale` 0 → `dt` 0 → no charge is restored (the pause frame itself still ran) |
| Tab-away / hidden tab | rAF stops; on return `FRAME_MAX` (0.1 s) and the teleport's own 0.1 s clamp mean no burst of charges |
| Delayed / stalled frame | one 5 s tick adds at most 0.1 s of charge progress (tested) |
| Save / load | no save system exists yet; `serialize()` / `restore()` round-trip and corrupt-data fallback are tested |
| Region transition | a level change is a page reload, so a fresh `Teleport` starts with four charges (tested) |
| Landing | a landing on a stone is pushed clear by `world.resolve`; he never ends inside one |
| Mount without a broom / too far / mid-attack | refused with `player:broom` state `mountFail`; no state change |

### Controls (phase 1D adds)

| Action | Keyboard / mouse |
| --- | --- |
| mount / land the broom | **V** |
| climb / sink while riding | **Space** / **Shift** |
| teleport | **T** |

## 7E. Phase 1E — the Magical Horse (what changed)

Goal: one magical horse in the Verdant Field — approach, mount and dismount, walk / trot / gallop,
turn, brake, and a bounded Starlight Dash — reusing the existing systems and leaving the boss levels
untouched. Built in four stages.

- **`src/entities/horse/horse.js` (new)** — one `MagicalHorse` owned by the Player (`player.horse`),
  ticked from `player.update` before the input read. Riding is a new player state `'ride'`, modelled
  on the broom's `'fly'` (ADR-131): the horse writes the hero's position and yaw, `_integrate`
  early-returns, and the hero's combat bindings are not read. The horse runs
  `idle → mount (0.5 s) → ridden → dismount (0.38 s) → idle`.
- **The field only** — the spawn point is data: `FIELD.horse` {14, 8} → `FIELD_WORLD.horseSpawn`. A
  level with no spawn builds no horse, so the Cinder Wyrm, Ash Disciple and Starless Lord levels are
  unchanged. The point is nudged clear of the static circles and the bonfire and clamped inside
  `playerBound`.
- **Movement** — **W / S** forward / back, **A / D** turn, **Shift** gallop, **Space** brake,
  **E** mount / dismount. Speed is one target eased with exponential damping at any frame rate; a
  short W press walks and holding it eases into a trot. The body is one circle moved through
  `world.resolve` inside the walking bound, so stones / trunks stop it and it cannot leave the meadow.
- **Starlight Dash** — new remappable `dash` action (**Q**) on a 4.5 s cooldown, mounted only: a 0.4 s
  forward burst (20 m/s), collision-checked like the walk, with a cold trail of heat in the fire field,
  additive starlight motes, a light and a small shake. Refused on foot or while cooling; the HUD prompt
  shows the time left.
- **Riding pose** — `anim.js` `horseRide`: hips on the saddle (`HORSE.saddleY` 1.70), knees spread
  around the barrel, feet hung along the sides, both hands low on the reins. It reads the horse's
  speed and bank, so he leans into the gallop and into turns.
- **Interruptions** — a hit, a death, a bonfire rest, a flow reset or a boss encounter sets him down
  at a clear spot beside the horse (`horse.cancel`); mounting is refused outside `explore`, so a Lab
  boss spawned in the field is fought on foot. The flow no longer offers the bonfire rest to a rider.
- **Art** — `createSurfaceGlyphMaterial` + `FLAG.ART` with the wyrm's `wyrm` source (midnight coat,
  starlight mane / tail, cold emissive eyes); the dash and dust are fire-field heat and glyph
  particles. No new renderer, glyph set or style.
- **Events / docs** — `player:horse {state, reason?, speed?}` (mounted / ridden / dismounting /
  dismounted / trot / gallop / dash) in the ARCHITECTURE catalogue, with an audio consumer (mount /
  dismount blip, dash takeoff); the gait reuses `player:footstep` for hoofbeats. ADR-131, DEVLOG,
  CHANGELOG / WHAT'S NEW, ROADMAP.

### Stage status

| Stage | Scope | Status |
| --- | --- | --- |
| 1. Foundation | module, spawn data, level gate, art build, player ownership | **Done** |
| 2. Mounting / movement | `'ride'` state, mount / dismount, walk / trot / gallop, turn, brake, collision, pose, interruptions | **Done** |
| 3. Starlight Dash | new action, burst, cooldown, trail / motes / light, collision-safe | **Done** |
| 4. Polish / testing | prompts, events + audio, seeded noise, integration scenario, no hot-path allocation | **Done** |

### Controls (phase 1E adds, in the saddle only)

| Action | Keyboard / mouse |
| --- | --- |
| mount / dismount the horse | **E** |
| forward / back | **W** / **S** |
| turn left / right | **A** / **D** |
| gallop | **Shift** |
| brake | **Space** |
| Starlight Dash | **Q** |

## 8. Verification (phases 1A – 1E)

_Filled from the actual runs of 2026-12-07 (phase 1D)._

- `node tests/integration/integ.mjs . horse` — **ALL PASSED** (50 checks; phase 1E: spawn clear of the colliders
  and inside the bound, one horse in the scene, none on a boss level, the mount prompt, E mounts,
  saddle height + `horseRide`, Space / LMB do not fight from the saddle, W / Shift / coast / Space /
  S, both turns, the dash's distance and cooldown, a stone stop, the walking bound, E dismounts beside
  it, a reset returns the horse, no errors).
- `node tests/integration/integ.mjs . broomflight` — **ALL PASSED** (16 checks: one broom, second call
  refused, V mounts, takeoff → cruise, W north in the camera's frame 10.86 m / 1 s, 30 fps vs 60 fps
  10.86 vs 10.97 m, climb / sink, obstacle push at 1.5 m vs fly-over at 9 m, airborne bound 75.5 m,
  trigger held, land + dismount, same broom, no errors).
- `node tests/integration/integ.mjs . teleport` — **ALL PASSED** (22 checks: full pool, 8 m blink
  spends one, stone / too far / too close / out of bounds refused with no charge, HUD `◆◆◆◆` and
  `[########]`, empty refusal, 30 s → +1, 120 s → 4, pause gives none, a 5 s stalled frame adds
  0.1 s, serialize / restore and corrupt-save fallback, fresh region = 4).
- `node tests/integration/integ.mjs . spells` — **ALL PASSED** (the phase 1C suite still green after the
  broom-owner change).
- `node tests/integration/integ.mjs . remap` and `. asciihud` — **ALL PASSED** (the two new actions and
  the `TP` row did not disturb the controls panel or the HUD checks).
- `node tests/glyphcheck.mjs .` — ok (332 literals, 113 files, bad=0).
- `node tests/changelogcheck.mjs .` — ok (65 entries, 55 CHANGELOG headlines matched).
- `npm run build` — ok: `dist/index.html` 2740 KB + 14.1 MB assets.
- `npm test` (the whole suite) was started and had not finished when the session's time limit was
  reached on this 2-core container; its output is buffered per task, so no partial verdict is claimed.
  The two new scenarios and the four affected ones were run on their own (above) and pass.
- **Browser** (dev server, `chrome-headless-shell` 151 + SwiftShader, 480×270, `?quality=low&level=field`):
  boot 4.2 s, page load 1.9 s, 186 resources; teleport 4 → 3 charges, 6 m moved, HUD `◆◆◆◇` `/`
  `[........]`; broom arrived → mount → cruise (9.84 m in 0.45 s) → climb 2.4 → 4.67 m → land in
  `idle` at y = 0; one broom the whole time; no page exceptions. Console noise: the dev server's
  /_vercel/insights 404 and the headless AudioContext autoplay warning (no user gesture). Software
  renderer: 9.8 ms per rendered frame, ~35.6 MB JS heap — **not** a GPU frame-rate figure.

## 9. Recommended implementation order (wizard RPG)

1. ~~**Prove the ground** (1A)~~: flat field, movement, camera, no errors; a repeatable browser
   measurement.
2. ~~**Movement/feel pass** (1B)~~ on the open field: walk, sprint, dodge, camera distances; the
   existing controller kept.
3. ~~**Caster kit** (1C)~~: wand / staff, a cast state, five data-driven spells, the HUD strip.
4. ~~**Broom flight and teleport** (1D)~~: riding the summoned broom across the world; four-charge
   teleport with validation, HUD pips and game-time regen (ADR-126).
5. **A resource meter (mana), broom audio, pad bindings for the mounts**: the caster kit's missing feel;
   then the Lab's flight and teleport rows could join the spells section.
6. **Shared projectiles/hazards**: extract from `dragon/bullets|hazards|terrain` so player and enemies
   use one system.
7. **One regular enemy** (1E): **deferred** — the first pass (a data-only Hollow Warden with an F3
   panel) was rejected on sight and removed (ADR-128). The Lab's F1 pilot drives the Ash Disciple's
   own body instead. **Next here**: an enemy judged on screen before it is wired in; several actors,
   an actor list instead of the single boss slot, lock-on / melee against regular enemies, then NPCs
   and dialogue.
8. **Persistence and flow**: save/load (the teleport's `serialize` / `restore` hooks are ready), a
   hub, area transitions with real streaming, an actor-agnostic boss/encounter adapter.
9. **World data**: descriptors over the procedural set builders; colliders beyond circles (flight's
   `clearance` rule wants real obstacle heights).
10. **RPG layer**: fixed rewards, equipment, inventory/spellbook UI, quests; then the wizard's look
    and a performance/packaging pass.

## 10. Open issues / next

- The field has no boss on purpose; the flow explores. The Lab's boss tools are inert there.
- The minimap still draws the forest's southern path motif over the arena disc (cosmetic; the field's
  disc is empty otherwise).
- The recorded music falls back to Cinderwood's explore track on the field (no field track yet).
- No save/load exists: the teleport's charges are serialized but nothing persists them yet; a page
  reload or a level change starts the pool full (by design for a new region).
- Flight rides standing in the loco pose; there is no sit / lean pose, no broom sound and no gamepad
  binding for mount or teleport (keyboard V / T are remappable).
- The ground has no collider heights, so flight's obstacle rule is a flat 2.4 m clearance; a real
  height per collider would make low flight feel better.
- The Magical Horse (7E) is headless-tested only: its silhouette, scale and the saddle seam against
  the hero need the owner's on-screen check (`?level=field`). No pad binding for mount / dash yet; the
  hoofbeats reuse `player:footstep` rather than a dedicated clip, and the horse has no stable,
  hitching post or persistence.
- Open-world bounds/colliders, streaming, mobs and progression remain out of scope for phase 1.
