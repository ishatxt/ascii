# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versioning: [SemVer](https://semver.org/) (0.x = pre-alpha, anything may change).

## [Unreleased]
- **Multiplayer: P2P realms, Wizard Duels, boss raids and the ASCII lobby** (2026-12-19, ADR-142). *Added:* serverless WebRTC multiplayer behind a transport adapter (`src/net/transport.js`, Trystero loaded on demand) with a backward-compatible wire protocol (`src/net/protocol.js`) and room lifecycle (`src/net/session.js`): 4-letter room codes without O/0/I, invite links (`?room=K7M2&level=i++`), URL auto-join, optional passwords, 2–8 players, public quick-drop-in `AVADRA-OPEN-1`, host election and graceful host fallback, late-joiner world sync and 18 Hz snapshot relay. *Added:* the dark-arcane ASCII lobby (`src/ui/lobby.js`) with a MULTIPLAYER entry beside Solo, Create Realm (maps `i++`, `field`, `cinderwood`, `ashfall`, `starless`; modes Co-op, Wizard Duels, Boss Raid; max players, password, copy invite), Join by Code with clear portal/full/password feedback, and Public Realm; the staging panel has a persisted player name, Wizard/Witch/Knight/Grim class badges, live roster with host crown and ready state, host map/mode controls and ENTER REALM. *Added:* remote articulated hero rigs in `src/net/remotePlayers.js` with smoothed interpolation and dead-reckoning, floating ASCII nameplates and HP bars that fade with distance, replayed wand casts, Arcane Waves, wards, blue-fire circles, melee swings and hit sparks, duel PvP hit detection, respawns and score, synced horses and 3D owls (remote owl cap on mobile), host-synced day–night clock and lightning storm cues on `i++`, host-authoritative boss state and `bossHit` relay on boss maps, throttled particles when FPS dips or many players cast, and complete peer cleanup. *Added:* compact auto-fading chat feed and quick emotes (Bow, Raise Wand, Challenge Duel, Follow Me) with a floating glyph above the speaker. *Unchanged:* Solo mode imports no transport, opens no room and sends no packets; all existing maps, combat, timings and glyphs are untouched.
- **Free-cast wand spellcasting, the owl companion and the horse overhaul** (2026-12-19, ADR-141). *Added:* Wizard and Witch now fight with pure free-cast wand spellcasting and no cooldowns: the light attack is a three-step combo (right-to-left Arcane Bolt, twin Glyph Shard volley, wider thrust Arcane Pulse / Piercing Bolt with micro-recoil), and the heavy attack is a two-beat Arcane Wave / Eldritch Blast that gusts the grass, lights trees and stones, staggers and hits hard. Casts cancel cleanly into dodge and movement, and the existing spell slots (Protective Circle, Grim Summoning, bolt, Lumos, broom) are free-cast with the same sweeps. *Added:* a modular ASCII owl companion (`src/entities/owl.js`) with articulated head tracking, ear tufts, curved beak, glowing golden-amber eyes, layered plumage, two-segment wings, fanned tail and tucked talons; it soars and banks alongside the running or riding hero, perches on nearby standing stones or lanterns or hovers near the shoulder when the hero stops, and startles upward shedding drifting feather glyphs on lightning or a heavy spell, with unused letter-carrying hooks for future messages. *Changed:* Wizard / Witch idle, walk, run, strafe, cast and riding poses are rebuilt as a poised spellcaster with a faint ambient wand-tip glow; Knight, Grim, the vampire and sword-wielding enemies and bosses keep every sword mesh, swing, hitbox and stance. *Changed:* the horse now steers a full 360 degrees on keyboard and the mobile analog stick, with smooth acceleration, braking, reversing, tight slow turns and wide gallop arcs; trot and gallop speeds are much higher, hoof dust and grass gusts trail the ride, the camera pulls back and widens its view and follow lag at full gallop, and the rider sits the saddle through the stride; the horse slides around trees, stones, arches and boulders through the colliders instead of passing through them. *Unchanged:* all non-caster combat, boss timings and maps.
- **i++: living day–night cycle, wildlife and trails** (2026-12-18, ADR-140). *Added:* the whole `i++` world now shares one continuous looping day–night clock (Morning 0.00–0.25, Afternoon 0.25–0.55, Evening 0.55–0.75, Night 0.75–1.00) that smoothly blends ambient light, moon colour and direction, fog colour and range, biome tint and the scene background; dynamic god-rays slant through the trees and over the pond in morning gold, afternoon light, evening amber and faint silver moonlight; the water mirrors the current sky, nearby lanterns, standing stones and the player's glow, with koi glints drifting under the Great Morning Pond; butterflies and pollen fill morning and afternoon, fireflies and wisps take over the evening and night, and a pooled flock of silhouette birds (`^` `v`) bursts from nearby trees on night lightning or a heavy spell; stepping out of water leaves wet footprints, the hero and horse bend and flatten a grass trail, Spell #1 stamps a fading blue-ash ember ring wherever it erupts, and nearby enemies catch lingering blue embers and flinch. *Changed:* the ruins keep their stormy identity and the sanctuary its autumn calm, with time of day transforming both; lanterns and rune pools glow strongest at dusk and night; the `i++` arrival text now describes the cycle. *Unchanged:* every other map, hitboxes, colliders, combat timings, damage and the shared fire pipeline; the grass trail and standing-stone reflection hooks are inert on other maps.
- **Sweeping cast animation for the Protective Circle** (2026-12-18). *Changed:* spell 1 now has its own cinematic cast. The wizard plants and coils for a wind-up, draws the wand back with a bent elbow, then turns a full 360° in a sweeping arc while the wand tip traces the circle; the blue fire ignites along the arc the wand has swept and closes as the turn completes. He finishes in a poised hold with a warding off-hand, a slight breath and recoil, then returns cleanly to his stance. *Unchanged:* cast time, release timing, cooldown, circle radius, burn and damage; other spells, melee swings, stances and bosses keep their own animations.
- **Blue fire for the Protective Circle** (2026-12-18). *Changed:* spell 1's Protective Circle now burns in a dedicated rich blue fire kind: deep azure rim, vivid blue body and icy-blue core (never white), stronger dark backing and cell fill, blue ember bed and inner rings inside the circle, and brighter blue rising tongues around the rim. *Unchanged:* cast time, cooldown, damage cut, contact burn and circle radius; other spells, bosses and levels keep their fires.
- **Mobile spell casting and broom flight** (2026-12-18). *Added:* mobile touch controls for the wizard's spell book and broom. A horizontal spell selector box at the bottom of the screen shows the available spells (WARD, GRIM, BOLT, LUMOS, BROOM) with the active spell highlighted, live cooldown countdowns and a cooldown bar; tapping a cell selects that spell. A dedicated **CAST** button on the right thumb side casts the selected spell through the same virtual action (`@spell1` to `@spell5`) and aim logic as the keyboard; it dims while flying unless the Lab "Cast on broom" cheat is on. A dedicated **BROOM** button appears whenever the broom is allowed and toggles mount and land through the same `@mount` action as V; while flying it shows **LAND**, the stick steers and moves the broom, and **UP** / **DOWN** buttons appear for ascend and descend (mapped to Space / Shift actions, with the stick rim no longer sinking the broom). The spell box and buttons stay clear of the pad, FLASK, stick ring, top HUD, prompt strip and the floating LAB badge, and scale with safe-area padding across phone sizes and orientations. *Changed:* the touch prompt now sits above the spell box; one shared hold map keeps overlapping actions safe on release; held controls release cleanly when flight starts or ends; desktop HUD and keyboard/mouse bindings are unchanged.
- **i++: the Long Pilgrimage — a 500 m four-act open world** (2026-12-17). *Added:* the `i++` map (`?level=i++`) is now a ~500 m open-world pilgrimage (245 m radius, 540 m ground) in four seamless acts. **Act I** The Howling Hollow & Sunken Arcane Basin: spawn beside the storm bonfire in freezing indigo fog, slanting rain, creeping mist, cyan-violet arcane spores and double-flash lightning that gusts the grass, beside the ringed Arcane Mirror Pool and its spirit wisps. **Act II** Ruined Cloister (stepped sunken altar, mossy court flagstones, broken arches), the West Secret Spur's 10.8 m cracked obsidian Weeping Monolith ringed by fallen megaliths, and the East Secret Spur's Lantern Graveyard & Cursed Bog with tilted gravestones, teal lanterns and a scenic ridge loop north. **Act III** monumental Twin Shadow Gates and the gorge, with a smooth three-stage sky (Midnight Storm to Silver-Violet Twilight Mist to Crisp Golden Morning) updating ambient, moon colour and direction, fog colour and range, and the scene background; rain and lightning fade out past the Dawn Brook stepping stones. **Act IV** Whispering Amber Woods (gold, burnt-orange and crimson autumn oaks, silver birches, drifting leaves) and the Sunlit Autumn Sanctuary: warm stone archway, open shrine pavilion, and the 17 m crystal-clear Great Morning Pond with turquoise-emerald shallows, deep azure core, golden sun sparkles, floating autumn leaves and sunlit mist. *Changed:* the `i++` world is split into modules under `src/world/riverWorld/` (layout, foliage, architecture, water, ambience) with a 756 m main trail plus west and east spurs (~1.2 km total); 27 lantern posts and 10 glowing landmarks share a fixed 5-slot streamed point-light pool under the 8-light shader cap; grass is concentrated along trails, clearings and the sanctuary meadow and kept bare in water, flagstones and the altar court; the ground plane expands to 1200 x 1200 m; an opt-in biome tint (0 on every other map) warms grass and soil in the morning. *Performance:* the whole static world merges into three meshes (trees and timber, carved stone, carved trail slabs) plus four water discs, with pooled particles that expire. *Unchanged:* all other maps are untouched.
Seventy pieces of work since 0.4.0:
- **New map: i++ (the living river and waterfall)** (2026-12-17, ADR-136). *Added:* **i++**, a separate exploration map (`?level=i++`, also `i`, `river` or `i%2B%2B`) with a living ASCII river that rises in a pool under a mossy rock cleft in the north-west wall and winds south through the western clearing, plus a layered waterfall with a cliff-top source, side trickles, foam, pool, mist, spray droplets, wet/mossy stones, bank pebbles and floating leaves. *Changed:* the river adapts its width to the room between objects and flows faster in narrow runs and slower in wide reaches; grass is cleared inside the water and thinned and shortened on its banks. The new map is picked on the title screen and in the Lab. The existing maps (Cinderwood, Ashfall, the Obsidian Throne and the Verdant Field) are unchanged and have no water; the river adds no colliders, and the waterfall's cool bounce light and fine glyphs stay in the house style. *Performance:* one surface mesh, one waterfall mesh, one prop-art cleft mesh and a small cliff-top stream; all animation is shader phase + delta-time pooled particles, with low-quality particle scaling.
- **Outfits renamed: Grim, Vampire and Witch** (2026-12-17). *Changed:* the Hermit outfit is now the **Grim** and carries the spectral blue **scythe** from `hermit.js`; the King is now the **Vampire** and the Queen is now the **Witch**. The Lab's OUTFIT row shows the new names and `?heroLook=grim|vampire|witch` selects them.
- **Avada Kedavra – Thunder Strike (LMB + RMB)** (2026-12-17). *Added:* press **LMB + RMB** together (the
  same frame, or within a blink of each other) to cast **Avada Kedavra – Thunder Strike**. The wizard lifts his
  wand overhead as green energy gathers around it, then thrusts it forward and fires a long, jagged green
  magical lightning beam. On impact the beam bursts into a storm of green sparks and motes, rings the ground
  and shakes the screen while thunder rolls. Single **LMB**, **RMB** (heavy / hold-charge) and **MMB** (block /
  parry) keep their normal attacks. *Fixed:* spell cooldown slots now cover every spell in the book (including
  off-hotbar ones), and Grim Summoning's missing update/cleanup hookup was repaired.
- **Grim Summoning on spell 2 / Digit 2** (2026-12-14, completed 2026-12-17). *Added:* pressing **2** summons **4 Grims**
  in the full hermit Grim Reaper look from `hermit.js` — hooded reapers in deep black with the
  ground-flowing dress, floor-sweeping cloak and spectral blue scythes. They appear on the ground
  around the nearest enemy (or around the caster), strike a **coordinated 7-hit combo** in lockstep,
  then **teleport far away in a puff of dark glyphs and disappear** together. The cast has its own
  animation: step back slightly, plant the feet shoulder-width apart, raise the wand arm, pull the
  wand back near shoulder level, then thrust it sharply toward the target. *Changed:* spell 2 now
  summons Grims instead of the Destructive Spell (the destruct spell definition remains for direct
  use). *Events:* `player:grim {count, spell, name}` announced on cast.
- **Auto-play: the Lab bot fights beside you** (2026-12-14). *Added:* **Auto-play** in the Lab's
  **PLAYER** row (also `?auto=1`): the bot reads the wyrm's real impact cues and answers each blow
  at the last moment — a **perfect parry** of every parryable one (with the counter cut that
  follows), a **perfect dodge** of every red / black one — then closes to reach, circles, drinks in
  a safe gap and cuts in the openings. *Changed:* it **adds** to your play instead of taking it
  over: movement, attacks, teleport, spells, block, swap and the rest are read as usual, so you can
  steer and fight while the bot covers the defence (with no stick input it moves for you). The
  Lab remembers the toggle across a reload, like the other cheats.
- **Five heroes to choose from: the wizard, knight, hermit, king and queen** (2026-12-11, ADR-132).
  *Changed:* the outfit options are exactly five now — the **Wizard** (the hero as he is), the
  **Knight** in dark lamellar plates with a moon-silver capelet, the **Hermit** in the wanderer's
  hood and tattered cloak, the **King** in the long moonlit robe and crown, and the **Queen**, a new
  woman in a violet gown with long hair and a gold circlet. *Removed:* the Swallow outfit and the
  shaded-face twins of the older looks, so the Lab's OUTFIT row and `?heroLook=` list only these
  five. All five can be worn in any level and keep their colours through a rebuild.
- **Two more graphics settings: ULTRA and MAX** (2026-12-11). *Added:* **F2** now cycles five
  quality presets (and `?quality=` accepts them): **ULTRA** (350,000 grass blades, 2.5x resolution,
  4096 shadows) and **MAX** (500,000 blades, 3x resolution, 8192 shadows) above HIGH, for a strong
  desktop. *Changed:* the resolution cap rises from 2x to 3x so the top presets are not clamped.
  Phones still start on LOW.
- **A magical horse waits in the Verdant Field** (2026-12-09, ADR-131). *Added:* one magical horse in
  the meadow, east of the bonfire — walk up and press **E** to mount, **W / S** to ride forward and
  back, **A / D** to turn, **Shift** to gallop and **Space** to brake; a short press of W walks and
  holding it eases into a trot, and **E** steps down. **Q** calls the **Starlight Dash**: a short
  forward burst with a cold trail of starlight on a few seconds' cooldown, refused on foot. *Changed:*
  the hero **sits** the horse in a new riding pose, leaning with the gait and into turns; a hit, a
  death, a rest or a reset sets him down beside it. The horse is drawn in the dragon's ASCII look and
  lives only in the field — the boss arenas are untouched.
- **The Protective Circle stands up round you** (2026-12-09). *Changed:* the wizard's 8 s ward is a
  shell now, not a line on the floor: a denser double ring at his feet and a dome of violet heat on
  it, rising to ~2.5 m with a faint crown where it closes, redrawn ten times a second so it follows
  him as he walks and shimmers as it burns. Still pure fire-field heat in the house style (no mesh,
  no new glyph style); the numbers are untouched — 8 s, 45 % less damage, 16 s cooldown.
- **The Lab cheats harder — endless blinks, flasks and casts** (2026-12-09). *Added:* three more
  switches in the Lab's **PLAYER** row, dev only (the game itself is untouched with them off):
  **Inf. teleports** — a blink spends no charge, aim and blink as often as you like; **Free casts** —
  no spell or art ever starts a cooldown; **Cast on broom** — the spells and the bosses' arts may be
  cast in the saddle, and the broom keeps flying through the cast instead of putting you down.
  *Changed:* the closed panel's badge lists whichever of them is on, and the READOUT's cheats line
  names them (`inf tp`, `free casts`, `cast on broom`). Infinite flasks stays as it was. *Changed:*
  the cheats are **remembered**: god mode, infinite flasks, infinite teleports, free casts and cast
  on broom survive a reload (the Lab's `avadra.lab.v1` storage, put back on `player.debug` when the
  Lab is built), so a refreshed page comes up still cheating — turn them off in the panel to stop.
- **The wizard takes the bosses' arts — twelve techniques** (2026-12-09, ADR-130). *Added:* the two
  bosses' own skills, castable by the wizard: twelve arts in two schools, six on the hotbar at a time.
  **Z** switches the school and **6 7 8 9 0 -** cast its slots. The **Ash Disciple**'s: **Ash
  Crescent** (a fan of three crescents of sword qi), **Lotus Sweep** (a low cut all the way round),
  **Piercing Ash** (a perilous thrust that carries him in), **Heaven-Splitting Fall** (a slam that
  falls on the aim with a burning ring), **Black Tide** (the charged cleave) and **Three Tolls**
  (three rings of sound running out). The **Starless Lord**'s: **Void Bolt** (lightning down a line),
  **Void Pull** (the Void drags them in), **Push of the Void** (a cone of force), **Wheeling Blade**
  (the staff's blade thrown out and home again), **Starless Sky** (strikes called from above) and
  **Starless Night** (three waves of the Void). *Changed:* an art is a cast like a spell — the same
  pose, its own cooldown, a second HUD strip naming the school — and it hurts the field's targets and
  a boss through the same two paths (the boss's own `takeHit`), while the world breaks under its
  blow. The Lab's SPELLS section casts every art too.
- **The spells bite bosses — the blast and the bolt** (2026-12-09). *Fixed:* the wizard's
  **Destructive Spell** and **Attack Spell** now hurt the boss too, including one spawned in the
  Verdant Field from the Lab: the blast takes the body nearest its centre (its damage falls off with
  distance as against the dummies) and the bolt is spent on the body it strikes. *Changed:* a spell
  hit lands through the boss's own hit rules — the part it touches (head, body, leg), posture and
  the hurt flash are a sword blow's — and a duelist's raised guard does not turn it. A blast on the
  ground cannot reach a wyrm in flight.
- **Any boss, on demand — the Lab spawns one in the Verdant Field** (2026-12-08). *Added:* open the
  Lab (**F1**) on the Verdant Field and its **SPAWN BOSS** row puts any of the three fighters in the
  meadow nine steps ahead of you — the Cinder Wyrm, the Ash Disciple or the Starless Lord — and the
  fight starts at once, with their real body, AI and moves. Pick another and he replaces the first;
  **Clear** leaves the field quiet again. Dev only.
- **Take the Ash Disciple for a walk — F1 drives the boss** (2026-12-08, ADR-128). *Added:* open
  the Lab (**F1**) on a duelist's level and the keyboard is his: **WASD** walks the Ash Disciple at a
  brisk pace, **Shift** runs, the camera follows him and the hero steps out of the shot; close the
  Lab and he goes back to his own mind, with the fight exactly as before. A **PILOT** row in the Lab
  sets the pace. *Removed:* the first regular-enemy pass on the Grass Field (the Hollow Warden and
  its F3 panel), which read as a black blob on screen.
- **The wizard sits his broom — and a blink reads at both ends** (2026-12-08, ADR-127). *Changed:*
  the rider now **sits** on the broom (hips on the shaft, knees astride it, feet tucked under the
  sides, both hands on the handle) instead of standing on it, and the flight moves him: he leans
  into speed, tips back on a climb, dips into a dive, rolls into turns and floats a little while
  cruising. *Changed:* a teleport now leaves a short cold ghost of the pose he leaves behind and
  gathers him back out of a glimmer where he lands, with a wisp of light at each end. Flight physics,
  the camera, the HUD and the charges are unchanged.
- **The broom takes you flying — and the wizard learns to teleport** (2026-12-07, ADR-126). *Added:*
  the summoned broom can now be **ridden**: press **V** beside it to mount, **WASD** to fly (in the
  camera's frame), **Space** to climb, **Shift** to sink and **V** to land and step off. It has mount,
  take-off, cruise and landing states, banks into turns, is stopped by trees and stones low down and
  flies over them high up, and it may cross the whole meadow — the walking arena's bound does not
  apply in the air. There is still exactly one broom (a second call fails while it exists), and it
  lands at a spot clear of the ground. A rider is not attacked into a boss fight's trigger: an
  encounter starts once he is on the ground. *Added:* **teleport** on **T**: four charges, one
  restored every 30 s (two minutes from empty to full), aimed at the cursor. The destination is
  checked before the charge is spent — out of range, out of the world, inside a stone or the boss,
  or a blink shorter than 1.2 m fails and costs nothing. A `TP` row on the HUD shows four pips and
  the run to the next charge. Charges run on game time, so pausing or a hidden tab hands out none.
- **The game is AVADRA** (2026-12-07, ADR-125). *Changed:* the game is called **AVADRA** everywhere:
  the title screen's block-letter logo, the page title, the WHAT'S NEW panel, the docs and the online
  address. The internal names moved with it (the test environment switches, the saved-settings keys,
  the touch and pad classes, the npm package and the repo). *Note:* settings saved under the old name
  — keybinds, Lab state, the telemetry tallies and the WHAT'S NEW read marks — are not carried over;
  they start fresh once. Nothing about how the game plays changed.
- **The wizard learns five spells — and carries a wand and a staff** (2026-12-07, ADR-124). *Added:* the
  playable hero is a storm-wizard with a wide-brimmed hat, a beard, a midnight robe and long panels,
  and he faces where he walks. Two magical tools hang in his hand: an ash **wand** and an ironwood
  **staff**, one key apart. Five spells are bound to 1–5: **Protective Circle** (a violet ring for 8 s
  that cuts incoming damage 45 %), **Destructive Spell** (a targeted blast that sets the grass alight
  and cracks the ground), **Attack Spell** (a violet bolt aimed at the cursor), **Lumos** (a light at
  the wand tip that toggles) and **Broom Summoning** (a straw broom flies in and waits beside him).
  Wicker practice dummies stand on the field to test the spells on. The HUD shows each spell's key,
  cooldown and active state; the Lab can cast them. *Changed:* the field's hero is a wizard by default
  (the older outfits remain behind `?heroLook=`).
- **A flat grass field to build the wizard on** (2026-12-04, ADR-123). *Added:* the game now opens
  on the Grass Field, a flat, open meadow under the same moonlit night: grass to the fog in every
  direction, the bonfire for rest and respawn, and nothing else — no trees, stones, ruins, story or
  boss. It is the testing ground for the wizard RPG work that follows (movement, then spells). The
  three fights are one stage-picker click away and load exactly as before. *Changed:* the level list
  now has four entries and the Grass Field is the default (`?level=field`, `?level=grass`); the
  world's grass can take a set's own density map instead of the forest clearing's radial thinning
  (`grass.replace`, world/field.js). The game runs without a boss: the flow explores, and every
  system that reads the boss slot already tolerated an empty one.
- **The Ash Disciple and the Starless Lord fight harder, in arenas that break** (2026-11-16, ADR-122). *Changed:* both human bosses give far fewer pauses and
  their moves flow into each other, at the same damage per hit: against a hero who only defends,
  Shen Hui gives about 78 / 92 / 99 tells a minute by phase (60 / 76 before, in two
  phases) and the Starless Lord 83 / 91 / 98 / 109 by form (71 / 80 / 75 / 85). A move now follows the last
  one by where you are standing, and starts while he would have been walking back to his guard;
  your own openings (after a parried last blow, a stagger, a break) are as long as before. Two
  attacks that need different answers never land within a third of a second of each other: a blow
  waits at its cock, or a strike comes late, instead (the Lord had about three such overlaps a
  minute before). Thrown pieces (the kicked lantern, Void Hurl, Glass Rain) show no mark on the
  ground: the flash on the flying piece is the cue. A white or blue blow out of the Lord's blink
  can be guarded from any side. *Added:* **Shen Hui has a third phase**, from 36 % health: ash on
  the wind. He vanishes into ash between blows and strikes from another side, leaves afterimages,
  has an eleven-blow flurry and a storm of sword qi. Sixteen new moves across his phases: strings
  with a glide, a kick or a spin that travels, a feint from the other side, a nine-blow string that
  catches a hero who steps back, and in phase 2 cuts that leave lines of fire on the stones (step
  off them: a held guard holds for about a second and a half, then opens; it never costs health).
  **The Starless Lord casts inside his strings:** bolts between cuts, a pull into the string, the
  off blade thrown as a wheel and caught, stones that orbit him and fire in the string's pauses,
  blink strings, and in his last form strikes of the Starless Sky that keep falling in ones and twos
  and Starless Night, three waves across the whole crater. Nineteen new moves across his forms.
  Both bosses use the floor: flagstones levered up and kicked, plates torn up in a line, a ring of
  plates lifted and dropped. **Both arenas break:** the paving and the crater's plates crack and
  shatter under heavy blows, the courtyard's two colossi can be cut down (onto either fighter), and
  the wreckage stays for the rest of the fight. Effects with bodies: the Kindling, ground shocks,
  sword qi, the Dark Star, each form's ignition. The bosses' bodies show the fight: Shen Hui's hem
  smoulders in phase 2 and he loses his hat in phase 3; the Lord's cape tears form by form and his
  faceplate splits in the last. The Lab has a LOOKS section. *Fixed:* the Lord's flurry was always
  four blows whatever its count; one bite of the wyrm (Furnace Maw) was cued up to a tenth of a
  second early on one side. Every look is the owner's pick from rendered options; `?looks=old`
  shows the effects and floors as they were, and each switch (`?qi=`, `?star=`, `?ashLook=` and the
  others in docs/STYLE.md) shows a look that was turned down.
- **The wyrm burns in phase 3, the forest breaks, the letters follow the zoom** (2026-11-16, ADR-120).
  *Added:* in its third phase the Cinder Wyrm sets itself on fire. The phase 3 roar ends with fire
  running out along its wings, legs and tail; from then on its wing tips, claws and tail burn, and
  the flames trail behind fast moves: a wing sweep leaves an arc of fire, a tail whip a ribbon. Trees
  it passes can catch. Its footprints smoulder with small flames that do not hurt; its attacks, their
  damage and their cues are unchanged, and the fire dims round every flash. Every tree of Cinderwood
  can now break, out to the edge of the forest (664 breakable things instead of 183), and a tree
  wears down in stages: leaves burst off, the crown thins, it leans, it falls and leaves a log and a
  stump. The Elder Wyrm's skeleton comes apart bone by bone, the Cinder Tree bough by bough, and the
  bone nest breaks; broken bones leave heaps. The bonfire stays. The wyrm reaches the tree wall from
  inside the clearing: its roars, shock rings, wing beats, take-offs and landings send wind that
  strips the wall's crowns, and fire that misses the hero carries on into the trees; after a full
  fight about two fifths of the wall's front rows are worn, felled or burnt. Trees of the wall fall
  outward, away from the fight. A sound for a tree wearing down. *Changed:* when you zoom out on a
  desktop, the small letters of the wyrm, the stones and the trees get smaller with the picture, so
  things keep their detail at the furthest zoom (they lost about a third of their letters before).
  Nothing changes at the default zoom or on a phone. The owner's pick of three options each for the
  zoom and for the fire (b for both); `?zoomArt=a|c` and `?ablaze=off|a|c` show the others. Three
  new heads for the wyrm were built and shown (a predator skull, an Eastern loong, a horned demon);
  the owner passed on them for now, so the head is unchanged and they wait behind `?wyrmFace=`.
- **The Cinder Wyrm fights harder, with its whole body** (2026-11-15, ADR-119). *Changed:* the wyrm
  gives far fewer pauses and its attacks flow into each other: about 34 tells a minute in phase 1,
  59 in phase 2 and 78 in phase 3 (26, 42 and 45 before), with the same damage per hit. It now picks
  from a mix of claws, jaws, wings, tail, fire, flight and terrain, meets a hero who rolls behind it
  with its tail, and drops small fire of its own from phase 2. The fire breath comes from a braced
  stance and is redrawn as a widening torrent; the shock rings are rolling fronts of fire and dust
  that slow and tear instead of thin circles; the apocalypse has columns of fire, a burning sky and
  meteors with bodies. Thrown trees and boulders take about 1.5 s instead of 3, are torn out with the
  whole body, and show no landing mark: the red flash on the flying piece is the cue. *Added:* six
  attack types (wing sweep, wing slam, tail whip, tail slam, a bite that ends in fire, a burning claw
  rake) in seven new combos, the longest nine hits in phase 3; three flying combos of two, three and
  four attacks in one flight; Cinder spit, Ember rain and Fire lanes; more flame rings and a second
  flame wall in later phases. The whole clearing breaks: 183 objects instead of 80, the wyrm fells
  trees by charging, sweeping its tail, landing and flying low, wreckage stays on the ground for the
  rest of the fight, and fire spreads from tree to tree. *Removed:* the blue homing wisps, and the
  spinning in the Scouring breath (now fire that crawls along the ground in tongues) and the Ember
  torrent. The shock ring, the fire breath and the apocalypse are the owner's pick of three looks
  each (a for all three); `?ring=`, `?breath=` and `?apoc=` (b or c) show the two turned down.
- **Red, blue and black flashes: dodge, parry, and a charged blow** (2026-11-15, ADR-118). *Changed:*
  a boss's dodge-only attack no longer glows red while it winds up and no longer draws a red ring on
  the floor. Its only sign is **a red flash**: a wide streak of light through the weapon, across the
  screen, at the moment to dodge. Dodge in time and the hero answers with his flurry, as before.
  Things that land away from the boss (meteors, sky bolts, a falling pillar, thrown stones) keep
  their mark on the ground. *Added:* **a blue flash** marks a blow to parry. Parry it and the boss's
  combo ends there and the hero counters by himself: the streak's flash cuts, the last a counter
  blow (64 damage). Twelve existing heavy blows are parry moments now (the wyrm's bite, Falling Ash,
  Falling Star and others). **A black charged attack** for every boss: darkness gathers on the
  weapon for about a second and a half, then a black flash and a long cleave (the wyrm: Black maw;
  Shen Hui: Black Tide; the Starless Lord: Nightfall). Dodge it. Block or parry it and it deals no
  damage, but the whole guard meter is gone and the guard is knocked open. New moves: Shen Hui's
  Severing Wind (parry) and Twin Embers (dodge, dodge), the Lord's Severance and Red Meridian.
  *Fixed:* about one perfect dodge in four of a duelist's red blow was answered with no blow at all
  (the riposte's entry had got into the list of finishing arts). `?flare=star` and `?flare=lance`
  show two other looks for the flash; `?flare=blaze` the old red burst.
- **Dark music for every level and every boss phase** (2026-11-15, ADR-117). *Changed:* the music is
  no longer synthesised. Each level has its own dark exploring track, and every boss phase has its
  own track that takes over when the phase changes: the Cinder Wyrm's three phases, the Ash
  Disciple's two and the Starless Lord's four forms, plus a short victory fanfare and a game-over
  theme. All 14 tracks are CC0 from OpenGameArt, picked by ear on an audition page (credits in
  `assets/audio/CREDITS.md`). The synthesised music remains the fallback while a track loads, and
  with `?music=synth`; the Lab's VIEW section can switch between the two. Sound effects are
  unchanged.
- **What's new in the menu; the phone camera stays back** (2026-11-15, ADR-116). *Added:* **WHAT'S
  NEW**, a button in the title screen's top-right corner and an item in the pause menu: every
  version and what changed in it, newest first, in short notes. A badge counts the entries you have
  not read yet ("3 NEW"); they are tagged NEW in the list, and closing it marks them read (this
  browser remembers). *Fixed:* on a phone, a duel's slow-motion moments (perfect deflect, blade lock,
  counter, mikiri, execution) took the camera in to about 9 m, knees only: their zoom is now scaled
  for the phone's closer camera like every other camera move (about 12.6 m). On an iPhone, a quick
  double tap (mashing ATTACK, LOCK twice) zoomed the whole page in about 2x and it stayed stuck
  (pinching back out is blocked in play): double taps are now blocked everywhere in the game, and a
  page that gets zoomed anyway is put back at once. `?camdebug` shows a one-line readout (page zoom,
  camera distance, canvas size) for a report from a phone. *Changed:* the title's credit line reads "prototype v0.4.0"; the docs and the
  code no longer name the game that first inspired the look.
- **A heavy attack, and five heavies to choose from** (2026-11-15, ADR-115). *Added:* a HEAVY button (right
  click, R2, and a fourth tile on the phone). Pressed on its own it is a dashing two-handed thrust;
  pressed after the first, second, third or fourth light of the combo it is that point's own heavy:
  a rising cut that staggers a duelist, a full spinning sweep, a falling cut that breaks through a
  raised guard, and a bigger slam. *Changed:* holding HEAVY charges the dashing cleave (it was
  holding attack), so a light attack now comes out the instant you press it. Block / parry moved to
  the middle click and lock-on to Tab; saved key bindings start over on the new defaults. The phone
  pad is a 2 x 2 square: BLOCK and HEAVY on top, DODGE and ATTACK below.
- **The hero stands like a swordsman** (2026-11-15, ADR-114). *Changed:* when he is not attacking he no
  longer holds the sword out sideways with both hands hanging. Exploring, he stands at ease: one
  hand on his belt, the blade carried down the line of his arm. Locked on, or anywhere in a boss
  fight, he takes a fencer's guard with the point on the enemy, and keeps it up while he moves
  (only a sprint trails the blade). He breathes, shifts his weight and looks around, and the
  blade's point drifts: five times more movement than before, so it shows at the game camera. The
  idle actions (the stretch, the twirl, ...) now play only at ease. *Fixed:* the sword wrist was
  bent 27°; it is about 6° now. The Lab's PLAYER section can hold either stance (`stance`).
- **Fire, spells and effects made of the same small letters** (2026-11-15, ADR-113). *Changed:* fire
  is no longer loose glowing symbols. Every fire of the Cinder Wyrm (the breath, fireballs and their
  blasts, meteors, eruptions, the flame ring and wall, the burning pass, the nova, ember bullets, the
  Scouring breath), the bonfire, the crater's vents, burning grass and burning trees is now one body of
  small digits: a white-hot heart, an orange body, red tongues that climb and tear off, grey smoke.
  The Ash Disciple's and the Starless Lord's effects are drawn the same way: lightning is a jagged
  path of bright strokes in a violet sheath, crescents and blade trails are arcs of strokes, the
  Void burns violet. The Lord's spells are white and violet now instead of red; his blade is still
  red. *Changed:* one set of timing cues for all three bosses: a white cross for a blow you can
  parry, a larger eight-point star with a ring for a heavy one, a ragged red blaze for one you must
  dodge. Ground warnings are as before. *Added:* letters beside a flame boil in the heat; the dying
  wyrm comes apart letter by letter; a cut knocks a few of its digits loose; the glow of a breath
  rises from its belly to its maw before the fire comes. *Changed:* the landmarks are rebuilt to
  read at a glance and stand where the fight's camera looks: the sect gate is beyond the east
  pillars (it was to the north), the stone swordsmen stand in the pillar ring, the cauldron on the
  paving, the elder wyrm's skeleton along Cinderwood's east rim. *Not changed:* the hero's own effects, and the wyrm's blue and red wisps.
- **The Ash Disciple uses the courtyard** (2026-11-15, ADR-111). *Added:* four moves on the pieces of
  the Ashfall Courtyard. **Severed Pillar:** he is suddenly behind the pillar you stand under and cuts
  it through; it falls on you along a strip marked in red (walk out of it, or roll as it lands).
  **Flying Lantern:** he kicks a stone lantern at you; a pale ring shows where it comes down and it
  glints before it lands: parry it and it bursts on your blade, or leave the ring. **Three Tolls:** he
  leaps to the fallen bell and strikes it three times; each blow sends a ring of sound across the
  courtyard: parry the three in rhythm or roll through them, or run in, since close to the bell they
  pass you by and his back is open. **Swallow's Return:** when you press him he leaps back onto a
  pillar and dives off it at you from another side (parry the dive, or step aside). He only does these
  with a piece in reach, and each lantern and pillar is used up for the fight. *Dev:* a TERRAIN
  category in Training stages each one.
- **The Cinder Wyrm uses the ground** (2026-11-15, ADR-110). *Added:* three moves that take what
  stands in the clearing. **Uproot and hurl**: it bites into the nearest tree or boulder, tears it
  out and throws it; the ground glows where it will land and follows you until the throw (red:
  be out of the glow or roll through it). **Tail bat**: its back to a boulder, one lash of the
  tail, and the boulder skims the ground at you along a glowing line (blue: parry it and you cut
  it out of the air, or take it on the guard, step off the line, or stand behind a tree or a
  standing stone, which stops it). **Firebrand** (from phase 2): a tree in its jaws, lit with a
  breath and thrown burning; its wreck burns on for 3.4 s and the grass round it catches. The
  wyrm only does these with a piece in reach, and what it throws is gone until the fight resets.
  *Dev:* the three are in the Lab's ABILITIES and Training's BOSS MOVES.
- **The Starless Lord uses the crater** (2026-11-15, ADR-109). *Added:* three moves on the pieces of
  his level. **Void Hurl** (every form): a stone that hung in the air, or a shard torn out of the
  floor, comes to hang beside him and is thrown at you; the place it lands is ringed in red as it
  leaves his grip, with time to run out of it, and glints just before. **Glass Rain** (forms 3 and 4): three at once, one after another.
  **Crown Fall** (forms 2 to 4): when you stand beside something tall, he wrenches it down on you; the
  strip it falls on is marked. All three are red: run out of the ring or the strip, keep moving, or roll. The stones in the air
  drift slowly while they wait. Stagger
  him in the windup and the stone drops. He only does them while there is a piece for them, and every
  piece stands again when the fight resets. Torn Stone now leaves the floor cracked where it tore.
  *Dev:* a TERRAIN category in Training for him.
- **The Obsidian Throne is open** (2026-11-15, ADR-112). *Changed:* the Starless Lord's level is no
  longer a walled hall. It is the crater where he fell: a round floor of cracked black plates round
  the red seal, the star itself split open behind his seat, shards of its glass standing in the
  floor, stones hanging in the air, a broken crown of slabs round the rim (low to the south, tall
  behind him), and the forest outside thrown flat with every trunk pointing away. There are no
  walls: nothing tall stands between the camera and the duel, and you can walk out between the
  slabs (he keeps to the floor, a circle of 13.6 m round the seal). He wakes when you step over the
  south lip onto the floor. The shards and the rim's slabs can be chipped, broken and felled and are
  cover; the stones in the air only chip. *Fixed:* a duelist's flurry against a hero at the edge of
  his floor: its blows came from spots he could not stand on and missed. *Removed:* the hall's walls,
  door, pillars, braziers, stone wardens and great swords.
- **The death screen names what killed you** (2026-11-15, ADR-108): under YOU DIED, small lines say
  which move dealt the last blow ("SLAIN BY LOTUS SWEEP") and which moves struck you in that
  attempt, with how many of their blows landed ("Swallow Flicks 3 of 3 blows landed"). The victory
  record gains "Struck most by". *Added:* the game now keeps a table of what every boss move did
  to you (blows seen, landed, blocked, parried, dodged, damage, deaths), added up over every
  attempt in this browser; `__telemetry()` in the console prints it for the level, the deadliest
  move first. Nothing leaves your machine.
- **The world breaks** (2026-11-15, ADR-107). *Added:* trees, standing stones, boulders, pillars and
  lanterns can be chipped, broken and felled, by every boss and by the hero; each blow leaves a mark
  as big as it was hard. A tall piece falls the way it was struck: under one a boss felled you take a
  red blow (its landing strip is marked, roll or step out); one you fell onto a boss hurts it badly
  and never hurts you. Anything 1.1 m or taller is cover: it stops the wyrm's bullets, a duelist's
  crescents and torn stones, and takes the Void's bolt, pull or grip in your place, until it breaks.
  Fire burns where it lands: grass under the wyrm's breath, fireballs, meteors, lava pillars, the
  burning pass and the dive catches, burns about 4 seconds (5 HP every half second if you stand in
  it), then is ash for the rest of the fight; a tree that catches burns about 7 seconds and falls to
  embers. Fire never spreads. The wyrm walks through trees. Everything stands again when the fight
  resets. *Changed:* Cinderwood has 7 dead trees, 4 young pines and 6 boulders inside the clearing.
  A broken piece comes apart into the characters it is drawn in. *Dev:* a WORLD section in the Lab
  (Burn ahead, Fell on me, Blast ahead, Restore).
- **You can see yourself behind the dragon** (2026-11-15, ADR-106). *Fixed:* the hero vanished
  whenever the Cinder Wyrm stood between him and the camera: north of its body, under a wing,
  behind it while it rears, under it while it flies low. *Added:* the parts of him that are
  covered now print through whatever covers them as a cyan ghost of his own line art (the colour
  of his blade), so you can follow where he is and what he is doing. It shows only where he is
  covered and only while he is; in the open he looks as before. It works through trees, pillars,
  standing stones and landmarks too. Duels are unchanged: a human boss in front of you is not
  drawn over. `?noseen` in the address turns it off (for comparing).
- **The same fight at any frame rate** (2026-11-15, ADR-103): the game used to simulate each drawn
  frame in one step of its real length, so on a machine at 30 frames a second a perfect parry's
  0.08 s window was looked at only two or three times, and under 20 frames a second the game ran in
  slow motion. *Changed:* a slow frame is now simulated in several short steps (two at 30 frames a
  second, up to six), each about a sixtieth of a second: the step every automated test of the
  combat runs. At 50 frames a second and above nothing changes. The game runs slow only under 10.
- **The riskier the answer, the more it pays** (2026-11-15, ADR-102): measured with bots, a player
  who only perfect-dodged beat every boss fastest and never had to learn a string. *Changed:* the
  flurry (and the plunge) now answer a perfect dodge of a **red** blow only. A perfect dodge of a
  white or heavy blow still dodges, counts in your streak and slows time where you stand, but his
  string goes on: build the streak on white blows, cash it on a red one or with a parried last
  blow. *Added:* the **flash counter**: attack at the last instant before a duelist's blow lands
  and your cut goes through his and through him (70 damage, he reels, the crit window opens); a
  moment too late and his blow lands. *Added:* a **perfect parry** now deals half again the
  posture and makes your next light cut twice as fast and a crit. *Fixed:* a blow of a boss's own
  flurry that fell short of you settled nothing, so blocking all of it did not always break him.
- **The flurry reads against the human bosses, and every blink leaves an ASCII afterimage**
  (2026-11-15, ADR-101). *Changed:* against Shen Hui and the Starless Lord each flash cut now shows
  the hero wound up for a moment, runs past the boss's side instead of through him, and slows into a
  finish you can see; the hanging cuts and flares are sized to a man; the camera no longer lurches.
  *Fixed:* the boss was thrown 0.3 m by every cut (he seemed to jump about), kept his own attack's
  pose while he was cut, and after the last blow stumbled back into the hero. *Added:* every blink
  (the Ghostep, the plunge, each cut of a flurry) leaves the hero behind as he stood, printed in
  rows of cold blue digits that fall apart from the feet up, while some of them fly to where he
  reappears.
- **The boss's bar at the top; QUIT TO TITLE** (2026-11-15): the boss's name, HP and posture moved
  from the bottom of the screen to the top centre. The pause menu has **QUIT TO TITLE** (press it
  twice: the first press asks), and RESUME is laid out like the other items.
- **Background objects drawn like the dragon, and landmarks** (2026-11-15, ADR-100): pillars, walls,
  standing stones, boulders, lanterns, the throne and its dais, bones, braziers, the bonfire and the
  fallen bell are now made of the wyrm's small digits: a dark body, brighter digits where light
  catches, an outline of stroke characters, no blank spots. *Fixed:* wall and pillar faces turned
  sideways printed solid bars instead of characters. *Added:* big set pieces in each level: the
  skeleton of an elder wyrm along Cinderwood's north rim and a great burned tree on its west; two
  colossal stone swordsmen, the sect's gate and an incense cauldron round the Ashfall Courtyard; two
  hooded wardens beside the Obsidian Throne and six great swords in its aisles. Floors, the hero,
  the human bosses and the trees look as before.
- **Training mode and a lab stage** (2026-11-15, ADR-099): press **F4** (or open the Lab and click
  TRAINING, or load with `?training`) for a fighting-game training menu: every situation worth
  seeing, by category, one click each: perfect dodges at every streak, each art, parries and
  ripostes, the blade lock, the trade clash, the mikiri, a boss's own flurry parried, blocked or
  let through, the chain, the cleave, the execution, getting hit, his phases, and every move he has
  answered the way you choose. The game plays your side for you, on the real timing windows, and
  says whether the situation showed what it should. Speed, loop and replay. Add `?stage=lab` (or
  the STAGE buttons) to fight any boss in a **training room**: a dark dojo with a cyan measuring
  grid and rings marked at 3, 6, 9 and 12 m. *Changed:* the Ash Disciple's streak flurry is called Scattering Ash.
- **An ASCII HUD** (2026-11-14, ADR-098): the overlay is now made of characters like the rest of
  the game.
  - **Meters are text.** HP, guard, the crit window, the boss's HP and its posture are rows of
    characters (`HP [################........] 104 / 160`), drawn straight on the game with no
    panel behind them. The piece you just lost shows pale for a moment before it drains.
  - **Big words are block letters.** YOU DIED, the victory line, area names and phase calls are
    built from characters in the style of the AVADRA title logo, and stack word by word on a narrow
    screen. The serif font is gone from the HUD.
  - *Removed:* the name / "Lv 12" / class lines of the player frame (they were decoration).
  - **The minimap barely exists:** a small faint disc (72 px on desktop, 40 px on phones) with no
    frame, title or coordinates.
- **Phone controls you can hold, and a guard meter** (2026-11-14, ADR-095, ADR-096):
  - **The right thumb's pad.** ATTACK, BLOCK and DODGE are now three large tiles that touch each
    other, moved up and in from the corner. Slide your thumb from one onto another without lifting:
    the first lets go and the second presses. A touch that lands a little off still counts for the
    nearest tile. In the pause menu, PAD POSITION (low / mid / high) and PAD SIZE (small / medium /
    large) move and size the cluster while you watch it; the choice is remembered. FLASK sits above
    DODGE, LOCK moved up beside pause.
  - **The guard meter.** A steel bar under your HP (and a gauge on the BLOCK tile). *Changed:* a
    blocked blow now costs guard instead of HP (it used to let 20 % or 50 % of the damage through).
    If the meter runs out on a blocked blow, that blow is still blocked but your guard is knocked
    open for half a second (GUARD DOWN). It refills by itself in under two seconds whatever you are
    doing, every parry gives a large piece back at once, and every hit you land gives a little.
    Fire breath and bullets met on the guard chip HP as before and do not touch the meter.
  - **The lock-on marker** is a small, dim diamond that shows when you lock on and fades away
    within three seconds.
  - **Play upright** (ADR-097). Holding the phone in portrait no longer asks you to rotate it: the
    game plays on with the stick lower left, the pad lower right, your frame and the boss bar on
    top, and a wider view so the fight still fits the narrow screen.
  - **Controls that stay out of the way.** The stick and the buttons lost their dark panels: faint
    outlines and glyphs with the fight showing through them, lighting up only under your thumb.
  - **A minimap the size of a coin** on phones: a small see-through disc in the corner, without its
    frame, title and coordinates.
- **Weight on the flurry; one streak; the riposte; bosses with a streak of their own** (2026-11-15,
  ADR-094): the teleport cuts now **land**: you freeze on each contact, the boss reels under every
  cut before time holds him again, the ground cracks under him, and the last blow hits with speed
  lines across the screen, a dark blink and a flash, and staggers a duelist. **Parries, deflects
  and clashes count in the same streak** as perfect dodges, and parrying the **last blow** of a
  string is answered with a **riposte**: as many flash cuts as your streak counts, after which you
  are back where you parried. **Duelists keep a streak too**: every strike of yours their guard
  turns adds a pip to their bar, and from three they may answer with a flurry of that many blows
  (Scattering Ash, Starless Storm), each from another side of you. Your guard meets them from any
  side: **parry or block every blow and their posture breaks**.
- **The Cinder Wyrm in large, readable letters** (2026-11-14, ADR-092): the wyrm is printed in bold
  symbols four times the area of the old thin digits (8x13 px at 720p, the owner's pick of three
  sizes), about 25 characters across its body: you can read every one. Its letter grid now travels
  with it, so the body no longer slides under a fixed grid when the camera moves. *Changed:* the fine
  scale outlines of the thin-digit look are gone at the game camera.
- **The Cinder Wyrm in finer, steadier letters** (2026-11-14 – 15, ADR-092, ADR-093): the wyrm's
  digits are one size up at 720p (5x8 px cells, the owner's pick of three sizes) with the calm
  charcoal tone that shows every scale, and they now travel with it: the body no longer slides under
  a fixed grid of letters when the camera moves. (For a day it was printed in large bright symbols;
  that read as "way too flashy" and is gone.)
- **The free hand in sword fingers; weight and footwork; a cut that lands; outfits to pick from**
  (2026-11-14, ADR-086 – ADR-090): the hero's free hand has a wrist now and forms **sword fingers**
  (two fingers out, the others folded under the thumb). It gathers at the sword wrist and is thrown
  opposite each cut instead of hanging stiff off the forearm, and it no longer pops off the grip or
  locks the elbow straight on two-handed blows. The body carries the cuts: a light's step pushes off
  and brakes on the planted foot, the hips lead the cut, the thrusts and falling cuts sink into
  deeper stances, and on a landed hit the edge **bites** (the blade holds where it struck through the
  freeze, then tears on through). Planted feet pivot instead of skating, and the whirl hops round its
  turn. A landed cut is drawn where the blade meets the body, with a slash line along the cut, sparks
  thrown the way the blade travels, a flare and a glint on the steel, the camera kicked along the cut
  and a new cut sound; the struck duelist shudders through the freeze. The white star that hid both
  fighters on a hit is gone.
  His arms open now: a cut and a thrust reach out with the elbow nearly straight instead of every
  swing being made with the same crooked arm; on the run the elbows stay in beside the ribs, the free
  arm swings from the elbow, and the arms keep swinging when he strafes. The guard breathes and
  rides his steps instead of standing rigid, and a swing's arms come home softly instead of
  stopping dead. The charged blade stands out
  to his right, clear of his hood (it crossed his face). The sword hand's fist is a closed hand with
  finger grooves (up close it was a stack of discs), on the bosses too.
  Kept for later use (today's look and sword are the default): three outfits, `?heroLook=robe`,
  `swallow` or `warden` (`-shade` puts the face in shadow), and three swords, `?sword=sheet`,
  `ribbon` or `crescent`; both are rows in the Lab.
  *Fixed:* rebuilding the hero's gear wiped a boss's own part colours (the Starless Lord's red line).
- **The streak and the flurry** (2026-11-14, ADR-091): perfect dodges in a row are a **streak**
  (pips under your HP bar, "GHOSTEP ×N" over your head), and it lasts until a blow hurts you. Every
  perfect dodge is answered with as many blows as the streak counts, seven at most: **flash cuts**
  first (you vanish, cross the boss along a new line every time and are gone again, each cut
  leaving a line of light hanging on him) and then one of six **arts**, on which every hanging cut
  bursts at once. Against the wyrm: Skyfall (the plunge, as it was), Severing Line (one level cut
  across the head whose hit lands a beat later) and Heaven Splitter (a falling cleave through the
  head to the ground). Against a duelist: Passing Cut, Falling Leaf and Rising Moon (a rising cut
  and a somersault over him); all three leave you at his back. The art changes every time. While
  you cut, the world stands nearly still and you move in real time. Each cut rings a tone higher
  than the last, a counter runs over the boss, and a banner names the flurry (TWIN FLASH …
  SEVENFOLD FLASH) with its damage. A flash cut deals 28, the last blow 90 on the wyrm and 60 on a
  duelist. *Changed:* a perfect dodge of a duelist now deals damage by itself; the first perfect
  dodge against the wyrm is the plunge one time in three. Lab: PLAYER → flurry x1 … x7 and an art
  picker.
- **The Starless Lord in black plate, and how he moves** (2026-11-14, ADR-084, ADR-085): he wears a
  harness of his own now: a deep hood over a faceplate with a slit of red light (the owner's pick of
  three heads), a cuirass with a ring of red light on the breastbone, a plate yoke and pauldrons,
  plate arms and legs, hip plates over a war-skirt and a cape to his ankles, and he stands a head
  taller. Each form has a new guard. He no longer runs: out
  of reach he glides over the floor with his cape streaming. His strings walk forward on alternating
  feet, his spins leave the floor, he cartwheels over your guard and backflips away throwing red
  crescents, and each form ends its strings with a flourish (your opening). Six new moves, among them
  three spells: the **Crushing Dark** (red: talons of the Void close on you; caught, you are thrown
  down and crushed), **The Rift** (fissures of red light race along the floor: parry yours or step
  between them) and the **Dark Star** (it follows you over a violet ring, then bursts). Lightning, the
  push, the pull, the thrown stones, the storm, the blink and the ignitions are redrawn.
  *Fixed:* he sat on the throne only in name (he stood on its seat in his guard until woken), and
  Shen Hui stood where he should kneel: both wait in their own pose now.
- **Hit reactions and the death, made natural** (2026-11-14, ADR-083): a blow from behind now
  knocks him forward onto his hands (he used to spin round in one frame to fall on his back) and a
  flinch folds him the way the blow drives him. He no longer falls like a board: the knees buckle,
  the arms fling, he lies with a knee up. Killed while knocked down he dies where he lies (he used
  to stand up first to kneel and fall again). The death's collapse no longer sinks his knees into
  the ground, and the corpse lies sprawled with its cloak flat instead of a sheet standing in the
  air. Getting hit in the middle of a swing no longer teleports the blade. Timings and i-frames
  are unchanged.
- **Steel on steel** (2026-11-14, ADR-079 – ADR-082; both duelists):
  - **Parries where the blades meet.** A parried blow is now shown stopped on your guard, your blade
    snapped to the side and height it came from, the two edges crossed, and it is that picture the
    freeze holds while the sparks keep flying: thin streaks thrown the way the blade was going, a
    cross of light on the edges, falling embers. The white glare that used to cover both fighters is
    gone. The freeze is short inside a string (a seven-cut exchange keeps its rhythm) and long only
    on the blow that ends it; the camera punches in on every clash; a deflected blade rebounds.
  - **A guard you can read.** The boss raises his blade across his body as you swing at him. A
    strike he holds: dull steel sparks, a dry clack, GUARDED, and your chain goes on (it wears his
    posture). A strike he beats away: an orange burst, a harsh clang, DEFLECTED in red, your blade
    thrown back, and his Riposte is coming. He also breaks off the late half of his recoveries to
    guard, and sometimes steps out of a charged cleave or the finisher.
  - **Cancel anything.** A guard press or a dodge now ends your swing at any point: its windup, the
    cut itself, the recovery. Bounced off a deflect, guard or roll at once.
  - **Blade lock.** The two step in, the blades cross between you, sparks grind at the crossing and
    every press shoves him back a little.
  - **A closer camera in a duel:** within a duelist's reach it eases 6 m closer.
  - **Trade clash** (ADR-082). Swing as he swings and the two cuts meet: CLASH, neither of you is
    hurt, both blades are thrown back. His string goes on, so guard or dodge the blow that follows
    (two in a row cannot be traded). A fully charged cleave is not thrown back: it beats his blow
    aside and lands.
  - Added: `combat/clashFx.js`, `enemies/duelist/guard.js`, `game.fxDt`, `game.punch` /
    `cameraRig.punch`, `player:bounced`, `dragon:guard {deflect}`, the sounds `guard` and
    `deflected`, the DEFLECTED call-out, the test scenario CLASH (`duel.mjs`); for the trade clash
    `RESULT.CLASHED`, `combat:clash`, the sound `trade`, the CLASH call-out, the scenario TRADE.
- **A faster chain, a new finisher, swings that flow home** (2026-11-14, ADR-075, ADR-076): the
  attack chain is quicker: a hit every ~0.32 s when you mash (it was 0.42 s), each cut over in 0.12
  s. The light hits deal 30 / 32 / 36 / 30 again (the ×1.4 that paid for the slow chain is gone),
  so the damage per second is about what it was. The **finisher** is new: he gathers at the hip,
  leaps as the blade sweeps up his right side, and brings it down two-handed in one diagonal into
  the ground, landing folded over the planted blade; mashing no longer cuts that landing off, and
  the blow deals 66 (was 58). After every cut the blade now carries on round and eases home (it
  used to stop dead for a moment and then snap back as fast as it had cut). The whirl drops into
  its turn and his head stays on the target through it. For tuning: the Lab (`?lab`, the LAB
  button) has an **atk** slider that runs the hero's swings at ×0.6 to ×1.6 of this pace.
  The **4th hit** (the poke) now drives upward: level, it looked from the game camera as if he
  planted the sword in the ground at his feet. The **sword trail** is finer (ADR-077): one thin
  unbroken line just past the blade's point, white-hot and cooling to indigo as it tapers away,
  with a faint veil inside it, instead of a wide band a metre past the steel.
  **Anatomy** (ADR-078): the charge is now a guard he can actually hold, the grip out in front of
  the right shoulder with the sword elbow lifted and the wrist square to the blade (the hands were
  jammed against the shoulder, the forearm in one line with the sword). The body now has joint
  limits everywhere: elbows and knees never fold flat, the sword never bends back along the
  forearm, a hand never passes through the chest.
- **Wuxia-flow swings, a dashing cleave, a deeper guard, a narrower cloak, a new sword arc**
  (2026-11-13, ADR-071 – ADR-074): the hero's attack chain is new. Every swing is now a one-handed cut driven by the whole
  body: the hips turn through it, the sword arm opens to full reach as the blade crosses his front,
  and he walks through the chain, the lead foot changing with every hit. Each hit has two or three
  looks (falling, flat and rising cuts; rising, flat and falling backhands; a whirl, a rising
  whirl and a crouching low sweep; a long lunge and a rising thrust), picked at random, and two
  hits in a row are never in the same plane. The chain is slower and each hit heavier: a hit every
  ~0.42 s instead of 0.25 s, each light dealing ×1.4, so you can see the swings; the crit window
  after a perfect dodge is 2.2 s (was 1.6). The **charged attack** is no longer a poke: he holds
  the sword upright beside his head in both hands, bursts forward and carves one big diagonal
  through the target as the dash arrives, with a longer freeze on the hit, a wide crescent that
  hangs in the air and a low finish he holds; same damage and reach as before. The **guard** is a
  deeper, side-on stance with the hands before the chest and the blade slanted across his whole
  body, so it reads from behind as well as from the front. The **cloak** is a narrow cape down the
  middle of his back: his arms, waist and legs show beside it. The **sword** is 12 % shorter.
  Every cut is a **diagonal** now (none straight up and down: the finisher comes down from over
  the right shoulder) and the blade whips through after the hand. The **sword arc** is one bright
  line along the point's path with a faint veil of streaks inside it, instead of a glowing band;
  it tapers with the cut and hangs in the air for a moment.
- **The Starless Lord, a third level** (2026-11-13, ADR-068 – ADR-070; `?level=starless`, or pick
  The Obsidian Throne on the title screen): a black hall lit red, and on its throne a dark lord from
  the stars with a blade of red light. He fights in four forms, each with its own health bar: one
  blade, twin blades, the two joined into a long staff, and a cross-hilted blade wreathed in the
  Void. Empty a bar (or break his posture) and he drops to one knee: strike then for the DEATHBLOW
  that ends the form. He is faster than Shen Hui and gets faster with each form, somersaults and
  leaps into his cuts, and works the Void in between: lightning you can deflect (a perfect parry
  sends it back at him), a wall of force to cut or roll through, a pull that drags you onto his
  blade, a thrown blade that comes back, stones torn out of the floor, lightning called down on
  marked ground, and in the last form he vanishes and is behind you.
- **Controller support** (2026-11-13, ADR-066): play with a gamepad (Xbox, PlayStation or any
  "standard" pad in the browser). Left stick moves (analog), right stick aims (let go and attacks
  aim at the boss), RB / RT attack (hold to charge), LB / LT block (tap to parry), A dodges, B or
  L3 sprints, X drinks a flask, Y rests at the bonfire / fights again, R3 locks on, Menu pauses,
  View shows the controls, the D-pad zooms. Any button starts from the title (the D-pad picks a
  stage); the pause menu is walked with the D-pad and A, B resumes. The on-screen hints switch to
  pad buttons (PlayStation symbols on a PlayStation pad) while the pad is in use and back on the
  first key or click. Rumble on hits, guards, parries and perfect dodges. Unplugging the pad
  mid-fight pauses the game.
- **Remappable controls** (2026-11-13, ADR-067): pause → CONTROLS. Rebind any action on the keyboard
  and mouse (move, attack, block, dodge, sprint, flask, lock-on, rest, help, mute) and on the
  controller (attack, block, dodge, sprint, flask, lock-on, rest, help, zoom): pick an action, press
  the new key, mouse button or pad button. A key already in use swaps over. Works from the keyboard
  and mouse or entirely from the pad, with a reset per tab, and is remembered in this browser.
  Every key shown on screen (prompts, hints, the title, the controls lists) follows your bindings.
  Esc / the pad's Menu always pause and cannot be remapped.
- **The hero at Shen Hui's size, a trimmed cloak** (2026-11-12, ADR-064, ADR-065): the hero is drawn
  10 % smaller, so in a fight he reads about the same size as Shen Hui (he was the nearer of the two
  to the camera and looked a size bigger); his reach and hitboxes are unchanged. His cloak is the
  same cloak trimmed about 30 % narrower and 15 % shorter, and the coat tails under it are a little
  shorter, so his back, arms and legs show from behind.
- **The Ash Disciple, a second level** (2026-11-12, ADR-058 – ADR-063): a new boss and a new place,
  loaded on their own with `?level=ash` or from the stage picker on the title screen (and the Lab's
  LEVEL row). The Ashfall Courtyard: a ruined sword sect under falling ash, a bonfire at the foot of a
  path, broken steps and a gate, a paved courtyard ringed by broken pillars. In it kneels the Ash
  Disciple, Shen Hui, a grey-robed swordsman in a small straw hat with a long slender jian held in
  the classic jian guard, the sword-finger raised over his head. He fights at Phantom Blade Zero
  boss speed, whips his whole body into every cut, steps in so his blows always reach, sprints down a
  hero who runs, punishes a flask, and often flows from one move straight into the next,
  with moves of his own (thrusts, flicks, spins, overhead chops, a feint that never glints, a low
  sweep, a gliding cut, sword qi thrown along the ground, a seven-cut Rain of Ashes, and in his second
  phase a flurry of thrusts, a ten-cut Hundred Petals, a burning whirl and a great leap). He guards and
  turns aside strikes into his front and counters after a few, and a broken guard ends in an
  execution. **Sekiro / Phantom Blade Zero moments:** parry every cut of a long string and he reels
  (PERFECT DEFLECT); parry an overhead blow perfectly and the blades lock: mash attack to win
  (BREAKTHROUGH) or be shoved back; roll into his perilous red thrust to step on his blade (MIKIRI);
  each plays in slow motion with the camera pulled in. The game's direction is now a wuxia skill
  boss rush with fixed rewards; his reward comes next.
  - Added: `src/levels/` (level registry), `world/courtyard.js`, `entities/enemies/ashDisciple/`,
    `ui/bossName.js`, `tests/integration/duel.mjs` (in `npm test`), `docs/specs/ash-disciple.md`;
    the `dragon:guard` event and a GUARDED call-out; the execution thrust against a broken duelist;
    the blade lock (`player.startBladeLock`, `player:lock`), the mikiri (`player:mikiri`), the full
    deflect (`dragon:deflected`), `flow.cinematic` + `cameraRig.cine` (`game:cinematic`, a gong).
    Impact: a parry freezes the frame and throws a shockwave ring, a white flash and a heavier clang (a
    perfect one adds a short slow motion); a blow that lands on either fighter freezes it too, and his
    body jolts back from yours; his blade leaves a sweep trail.
  - Changed: `HeroAnimator` takes an optional per-instance pose table; flow banners and lore, the
    minimap zone, the combat log and the name tag come from the level and the boss's name; audio
    gives a duelist no creature voice; grass can be thinned and greyed by a level, the atmosphere can
    fall ash; the hero's parry flash sits in front of his guard (it sat at the blade's pre-parry point,
    often by the hip, and its light blew the floor out).
- **Attack variants, hair that reads, a fuller cloak** (2026-11-12, ADR-055 to ADR-057): every hit
  of the left-click chain has two or three different looks (a draw cut, a leaping cut, a level or
  falling backhand, a rising whirl, a skipping cross-cut, a low rising stab, a leaping slam), picked
  at random so the combo doesn't repeat, and every swing turns the hips first and shifts the weight
  through the cut. Same damage and timing. The hood now hides his face in shadow with gold strands
  falling out of it, and the cloak stands off his back so he has depth from the side.
- **Breath-born bullets, perfect-parry returns, Armageddon, heat-glow warnings** (2026-11-11,
  ADR-050, ADR-051, ADR-052, ADR-053): every bullet now leaves the wyrm's jaws along the way its
  head points (a sweeping stream of embers, coughed cones, a breath that scours the ground in
  tongues of fire), and the patterns are much harder. A perfectly timed parry sends an ember or a
  wisp back as a shot that hurts the dragon. A new set-piece, Armageddon, replaces the Meteor rain:
  the wyrm rears up and fires a salvo into the sky, which answers with waves of meteors over the
  whole clearing and one great meteor at the end. Ground warnings are now the ground heating up
  instead of red rings with `!` marks.
- **Two hands, a raised guard, idle life, gold hair** (2026-11-12, ADR-046 to ADR-049): the hero
  swings with both hands, blocks with the sword raised across his body, and when you stop for a few
  seconds he looks around, stretches, inspects or twirls his sword, rests it on his shoulder or leans
  on it. His hood is rounder and pushed back, with gold hair showing and a warmer face. Charging no
  longer drives the sword through the cloak, and the cloak hangs as it did before.
- **A hooded cloak, arms that bend, fewer draw calls** (2026-11-11, ADR-043, ADR-044, ADR-045): the hero
  wears a pointed hood and a huge tattered cloak, like the reference image; the old coat-and-pauldron
  outfit is still there as a loadout. His sword arm no longer swings as one straight stick: the
  elbow stays bent, the arm cocks back before a cut and opens through it, and the blade trails the
  hand and whips through. The hero and the wyrm are each drawn in a few batches instead of hundreds of
  small parts: about 56 draw calls a frame in the fight on the phone preset instead of about 509.
  That is aimed at the slowdown on phones and has not been measured on one yet; add `?nobatch` to
  the URL to compare.
- **Hands, a longer combo and equipment slots** (2026-11-11, ADR-041, ADR-042): the hero has real
  hands (a gauntlet fist closed round the grip, a left hand with fingers), holds the sword low at his
  side like the reference image, and is slim in profile. Left-click now chains five different hits
  (falling cut, rising backhand, whirl, stab, slam), with a sprint slash and a roll cut. His outfit
  and weapon are items in eight equipment slots that can be swapped while the game runs.
- **The hero filled out** (2026-11-09, ADR-040): he was "a bit too lanky". Broader chest and
  shoulders, thicker arms and legs, a slightly bigger head and hands. He stands in a shoulder-width
  stance with the sword held out to his right side, where it shows from the game camera, instead of
  pointing ahead behind his own body.
- **Bullet hell and the moonlit sword** (2026-11-09): the wyrm throws spirals, fans and homing swarms
  of small fire bullets that you deflect back at it one by one (or block, roll through, or cut out
  of the air), plus red orbs and a turning wheel of fire walls that you must dodge. Two more combos,
  less waiting between attacks, each hit a little lighter. The hero's sword is shorter (1.25 m),
  glows blue-white, and no longer runs through the front of his coat.
- **Blender-built hero parts** (2026-11-09, partial): the hero's hair, collar, lapels, sword blade,
  cape and pauldron are sculpted by a headless Blender script and shipped as packed geometry. He has
  a rounder hair mop, a winged collar, one wide torn cape off the armoured shoulder and a narrower
  jagged blade. Closer to the single-figure reference, still not a match (face, coat, armour detail).
- **Single-figure reference, round 2** (2026-11-09, partial): the hero stands in the single-figure
  image's stance with the sword in a low diagonal across his front, is drawn as a fine dot matrix
  instead of small letters, and wears a fuller pleated coat and a four-ribbon torn cape. It is closer
  to the reference but not yet a match (coat, cape, hair, face, legs and sword are still to do).
- **The lean reference match** (2026-11-09): the hero matches the owner's six-view ASCII turnaround
  and single-figure image, from the back and rear three-quarter views as much as the front: a lean
  swordsman with spiky pointed hair, a flared collar, a shaped back, a spiked shoulder stack, two
  coat tails split by a vent instead of a skirt, and the sword hanging at his right side. The Lab's
  model viewer gained every reference angle at once, a turntable and a solid (no-ASCII) render.
- **The epic wyrm fight** (2026-11-09): a longer, harder battle in three phases, with combos you
  parry blow by blow, fire spells, short flights, and a perfect dodge that drives the hero's blade
  into the wyrm's head. The hero is broad-shouldered, and his sword no longer shows through his body.
- **The reference match** (2026-11-08, PR #4): the wyrm and the hero look like the owner's two
  reference images (a red-black ASCII dragon and the "Shadow Swordsman" line art) and move better.
  That work left gameplay as it was (attack timings, hitboxes, damage and parry windows).

### Added
- **Swing clips** (ADR-071, `player/swings.js`): the hero's swings as key poses over each attack's
  windup, active frames and recovery (the sword hand, the blade's direction, the free hand, hips and
  chest), played by `swingPose` with splines through the keys. 13 clips: three looks each for hits
  1–3, two for hit 4, the sprint slash, the roll cut; plus the cleave. Each clip has a `line`, and
  the animator never follows a swing with another along the same line.
- **The dashing cleave** (ADR-072, `CLEAVE`): the charged attack's release. Event kind `cleave` on
  `player:attack` / `player:hitDragon`; `fx.cleaveImpact` (a ring and a fan of streaks), a crescent
  that hangs twice as long, a 0.15–0.2 s freeze on the hit.
- Pose channel `offAt`: with `twoHand`, how far up the blade the off hand sits (a palm braced on the
  flat). Built for the guard options; not used by the guard that was kept.
- **The Obsidian Throne** (`?level=starless`, ADR-069, ADR-070): the throne hall set
  (`world/throneHall.js`), the Starless Lord (`enemies/starlessLord/`: 31 moves across four forms, eight
  Void spells, four stances), four health bars with pips on the boss bar, the DEATHBLOW call-out,
  `dragon:phase4`, a Phase 4 button in the Lab, `tests/integration/lord.mjs` in `npm test`.
- **Sets with their own night and weather** (ADR-070): a level's set may return `sky` and `ambience`.
- **Perfect parry → return** (ADR-051): RMB ≤ 0.08 s before a bullet lands returns an ember (30 HP,
  14 posture) or a wisp (70 HP, 30 posture) to the wyrm's head; RETURN call-out, gold burst, a
  brighter clang; `player:parry.perfect`, `dragon:parried.perfect`, `dragon:returned`. At most 120 HP
  of returns per pattern.
- **Armageddon** (ADR-053, key `meteorRain`): rear-up, a salvo of 12 / 16 bolts into the sky, the sky
  glowing orange, 3 x 8 / 4 x 10 meteors in waves over the whole clearing (an even spread, safe
  ground kept round you), burning craters in phase 3, a great meteor to finish.
  `hazards.barrage`, `placeWave`, `leadInto`; `world.atmosphere.skyGlow`; `dragon:hazard` stages
  `launch` and `sky`; `dragon.bodyWarn`.
- **Scouring breath** (key `fireWheel`): tongues of fire run out of a breath on the ground and are
  swept round by the wyrm's turn (pausing once, reversing).
- **Light chain of five** (ADR-041): falling cut → rising backhand → whirl → stab → slam (was sweep,
  backhand, slam). **Sprint slash** (LMB while sprinting) and **roll cut** (LMB out of a forward
  roll); both count as hit 1.
- **Equipment slots** (ADR-042): `player/gear/` items in head / chest / shoulders / arms / legs /
  waist / back / weapon; `player.equip(slot, id | null)`, `player.setLoadout(loadout)`,
  `player.loadout`. Today's look is the default loadout; an undersuit covers empty body slots.
- **Hands:** a fist round the sword grip in every pose and a left hand with fingers and a thumb.
- **Bullets** (ADR-039): orange **embers** and blue homing **wisps** can be parried (the bullet flies
  back to the wyrm's head and adds posture), blocked, rolled through or cut with a swing; red
  **orbs** are dodge-only. Every bullet glints and pings 0.35 s before it lands, one parry answers
  a clump, and a pattern can only hit you a few times.
- **Four bullet patterns:** **Ember storm** (spiral arms round the wyrm; orb rings from phase 2,
  counter-rotating arms in phase 3), **Cinder fan** (wing-beat volleys; a red orb wave from phase
  2), **Wisp swarm** (phase 2+, homing) and **Fire wheel** (phase 2+, turning walls of fire to roll
  through). All four are in the Lab.
- **Two combos:** **Storm flurry** (five hits to parry in rhythm) and **Cinder flurry** (phase 2+;
  its last slam scatters four embers that drop on you one by one).
- **Fire effects:** burning wakes behind the claws, a fire and dust burst under a slam, a sparking
  shower on a parried blow.
- `npm test` → **BULLETS** scenario; `Player.isSwinging()`; `dragon.bullets`.
- **`npm run hero-parts`** (ADR-037): rebuilds `src/entities/player/heroParts.js` from
  `scripts/blender/hero_parts.py` in a headless Blender (needs Blender 4.2+; the generated file is
  committed, so playing, testing and deploying need no Blender).
- **Lab model viewer, look-dev tools:** the reference sheet's angles (3/4 and rear 3/4 on the hero's
  right, both sides), a **Spin** turntable, a live **Sheet** of ten tiles (six reference angles, the
  left side, and the gameplay camera on his back, front and right side at ×2), and the hero looks
  **ASCII / Solid / Source / Lines**: Solid draws the bare geometry plain-lit without the ASCII pass,
  so a shape problem can be told from a renderer one. Console: `__game.lab.modelView({ target:
  'hero', dark: true, sheet: true, look: 'solid' })`.
- **A three-phase wyrm fight:** the wyrm changes at 66 % and 33 % of its health with a roar that
  clears the field; phase 3 burns white-hot and opens with the Inferno nova. The boss bar shows where
  the phases begin.
- **Combo strings** you can parry blow by blow (Sekiro style): the claw combo, the rending flurry,
  the hesitant maw (a held bite that baits an early parry), the wing buffet, the tail lash, the
  pounce and a 6–7-hit frenzy. Each parry deflects the blow and the combo goes on; parry the last
  one to stagger the wyrm. Red blows inside a combo must be dodged. A "DEFLECT ×N" counter and a
  clang that climbs with every deflect.
- **The plunge:** a perfect dodge near the wyrm puts you above its head for a reverse-grip stab; you
  ride the head down, backflip off to a landing you can see, and get the crit window. When the wyrm
  is posture-broken, attack near its head for an **EXECUTION**.
- **Flying attacks:** the burning pass (a low pass breathing fire, leaving a burning strip), the sky
  dive (it climbs, tracks you and crashes down) and the hover barrage (fireballs from the air).
  Perfect-dodge its fire from the air and you plunge onto the flying wyrm: it crashes out of the sky.
- **Fire spells:** meteor rain (meteors keep falling while the wyrm fights on), fire eruptions (lava
  pillars toward you; in phase 3 they chase you), a flame ring, a flame wall and the Inferno nova
  (flee its blast or perfect-dodge it). Every one warns with a red ring on the ground.
- **Lab:** a Phase 3 button; every new ability can be triggered.
- **Tests:** scenarios for the strings, the deflect chain, the plunge, the wyrm's plunge reaction,
  hit timing, the fire attacks and the hero's build, plus an opt-in difficulty probe bot.
- **Hero moves:** the roll ends in a sliding kneel with dust, torn grass and sparks off the dragging
  blade; the charged thrust dashes in two real steps; the charge's updraft lifts the coat and hair;
  light 1 cocks the blade over the shoulder; finishes hold for a beat.
- **Wyrm life:** breathing sails, weight shifts, a wing rouse and a stalking stance while it waits;
  wings that turn toward you when you circle it; a death that falls with weight (it rears, buckles,
  thuds onto its side, the head slaps down last and the wings crumple).

### Changed
- **`npm test` runs its suites side by side** (2026-11-15): `tests/run.mjs` starts the four
  integration suites and the two static checks as separate processes, with `integ` in five parts
  (its TIMING scenario in three), and prints each task's output whole and a summary of times. The
  same checks run. `integ.mjs` takes a comma list of scenarios, `AVADRA_SKIP` and `AVADRA_TM_SHARD`.
  CI cancels a PR's superseded run.
- **The sword arc** (ADR-074): `PlayerFx.trail` draws an edge line, a faint veil and motes, gated
  by how far the blade turned in the frame (was 4–5 rows of bright strokes under `A` / `8` letters
  with a `+` halftone, drawn for any blade movement); `arcGlint` once a swing.
- **Diagonal cuts** (ADR-071): every clip's blade stays under ~45° of elevation and crosses his
  front near chest height, and hangs back behind the hand until mid-cut; the slam takes `tilt`.
- **The light chain is one-handed** (ADR-071; it was two hands on every swing, ADR-046): the hips
  lead each cut, the sword arm opens to full reach across his front, the free hand moves against it.
  Hit 4 is a long lunge (was a two-handed stab); the low sweep replaces hit 3's cross-cut. Reach and
  lunges are unchanged.
- **The chain's pace** (ADR-071): lights 0.16 / 0.18 / 0.26 s of windup / active / recovery (were
  0.14 / 0.11 / 0.22), the next light after 30 % of the recovery (`chain`), damage 42 / 45 / 50 / 42
  (were 30 / 32 / 36 / 30) and posture ×1.4; `DEFENSE.ghostep.critWindow` 1.6 → 2.2 s.
- **Footwork** (ADR-071): `lungeFeet` steps whichever foot is behind, so the lead foot alternates
  down a chain; `_elbow` limits how fast an elbow swings round its shoulder → hand line (all clips).
- **The sword is 12 % shorter** (ADR-073): `DIM.drawnTip` 0.93, `steelTip` 1.04; the hit segment is
  unchanged.
- **The charge stance** (ADR-072): both hands beside the right ear, the blade standing nearly upright
  beside his head (was both hands at the right hip, the blade out to his side).
- **The guard is the cross ward** (ADR-073): sunk and side-on, the hands before the chest, the blade
  ~38° up across the whole body (was upright, the blade ~50° up).
- **The cloak is a narrow cape** (ADR-073): five sheets (was seven): three down the middle of his
  back, 0.24 m at the hem, and the drapes on the arms.
- `thrustStats` is `chargeStats(holdT, def)`; `THRUST` is only the execution's lunge now; dashing
  heavies carry `dash: true`. On-screen control hints say "cleave".
- **One duelist engine** (ADR-068): `enemies/duelist/` (`Duelist`, `DuelBrain`, `createDuelPoses`,
  `makeRealise`, `DuelFx`); the Ash Disciple is a kit on it and plays exactly as before.
- **Bullets are breathed** (ADR-050): every bullet spawns at the wyrm's mouth along its head's aim
  (`spit()`); Ember storm → Ember torrent (a swept stream, orbs at the extremes, a P3 pirouette),
  Cinder fan → Cinder burst (coughed cones, P3 double taps, a P3 chain into a torrent), a denser
  Wisp swarm. "Hard": ~1.6–2x the bullets, ~20 % faster, shorter cooldowns, higher hit caps; a
  parry's clump pop 2.2 → 1.5 m; bullet damage unchanged.
- **Ground warnings** (ADR-052): every hazard and red area attack heats the ground it will hit
  (a glyph glow and scorch heat, its edge only in the last 0.35 s) instead of red dot rings, `!`
  marks and chevrons; the roar's shock ring is fire orange.
- **Idle sword hold** (ADR-041): the blade hangs ~52° below level at his right side with the edge
  down, the arm relaxed by the ribs (was ~43°, flat up).
- **Side profile** (ADR-041): the cape's outer sheets spread to his right, not behind him; the
  front coat panels hang nearly straight.
- `model.js` is split: geometry builders in `heroGeo.js`, measurements in `heroDims.js`, the outfit
  in `gear/wanderer.js`.
- **Hero build** (ADR-040): chest 0.34 → 0.39 m, waist 0.23 → 0.27 m, shoulder joints ±0.16 → ±0.178,
  upper arms, forearms, thighs and boots ~20 % thicker, head ×1.08, hands ×1.12; collar, pauldron,
  lapels, coat panels and cape fitted to it (hero parts rebuilt). Gameplay sizes unchanged.
- **Idle stance and sword hold** (ADR-040): the blade points out to his right and down (~43°) from a
  bent arm; narrower stance; the cape hangs a little closer.
- **The sword** is 1.25 m (was 1.64 m) and lit blue with white-blue edges (was dark steel with cyan
  seams). Its reach in combat is unchanged (ADR-038).
- **The idle** holds the sword in a low ready at his right side instead of across his front.
- **Pace and damage:** the wyrm waits less between attacks (idle gaps 1.0–1.7 / 0.7–1.2 / 0.35–0.7
  s per phase), and every blow it lands deals 85 % of its listed damage (`TUNING.damageScale`;
  bullets and the fire wheel list final damage).
- **Fire look:** the breath is a dim orange stream with a yellow vein instead of a white bar; the
  fireball's flash no longer hides its blast.
- `player:parry` carries `light`, `dragon:parried` and the bullet tells carry `bullet` (contract
  v0.6, ARCHITECTURE.md).
- **The hero, Blender-built parts** (partial; ADR-037):
  - hair: a rounder mop of layered locks; collar: taller, winged, with a turned rim
  - cape: four wide torn sheets with holes and a clawed hem behind the right shoulder (was: ribbons)
  - pauldron: a cap and a pointed lame with bevelled edges and short blades (was: a dome with needles)
  - sword: a narrower blade with a dark faceted core between barbed cyan edges
  - darker cloth and cape lining, brighter skin, both eyes visible, fewer shirt buttons, plain arms,
    wider and more flared coat panels
- **The hero, single-figure reference round 2** (partial; ADR-036):
  - idle: weight on the left leg, the right leg out, the sword arm at the right hip and the blade in
    a low diagonal across his front, head bowed along it (was: the blade hung at his right side)
  - shading: a 3x3 dot-matrix micro-font in square cells, cel-stepped light, dimmer non-glowing ink
    lines, a per-part silhouette colour (dotted lavender round cloth, white round armour)
  - coat: six wider, longer panels with drawn fold lines; cape: four torn ribbons from under the
    pauldron replace the two sleeve streamers
- **The hero, after the owner's six-view turnaround and single-figure image** (lean reference match):
  - a lean anime swordsman: a V from the shoulders (0.46 m across) to a narrow belted waist, slim
    arms and long legs (the broad build's 0.50 m chest is gone)
  - spiky hair of distinct, asymmetric pointed locks: crown spikes, layered back locks hanging
    toward the nape with their points lifting, nape flicks, a jagged fringe over the eyes
  - a flared stand collar with a turned-over rim, rising to points beside the jaw in front
  - a shaped upper back: a yoke whose seams dip to a four-point star, a centre seam, the baldric
    from the right shoulder to the left hip, two belts
  - a stack of spiked plates on the right shoulder and down the upper arm; banded calves
  - the coat: two tails split by a vent from just under the belts, each flaring to a ragged hem that
    slopes down to its outer point, narrow side panels and two front panels; the legs show between
    them from every side (the closed A-line skirt is gone)
  - the sword after the single-figure image: broad at the guard, one long taper to a sharp point,
    hooked barbs at the base, lightning notches, a guard swept up round a violet four-point star gem
  - the idle hangs the sword at his right side, angled out and down, so it reads from behind
  - at the game camera the blade is a crisp cyan line with a tight glow (its halo used to cover his
    body), the armour is less glaring and the lavender coat tails read against the black coat
- **A longer, harder fight:** the wyrm has 4500 HP (was 1500) and hits harder (most blows 15–24,
  heavy ones 26–40, the nova 70; you have 160 HP); its posture meter is larger; each phase is faster,
  with shorter pauses. It favours its combos and fire attacks, and a new phase's abilities arrive one
  by one.
- **Parrying in rhythm:** a parry no longer ends a combo, only its last blow; right after a deflect
  the next tap counts at once, so you can keep the guard up between blows (mashing still fails).
- **Perfect dodges** against the wyrm no longer teleport you behind it: you plunge onto its head,
  or (out of range, or against a fire hazard) time slows and your hits crit where you dodged.
- **The hero is broad-shouldered:** a deeper chest, thicker arms and legs, bigger boots, on the same
  skeleton (his reach is unchanged).
- **The camera** keeps the hero and a flying or rearing wyrm on screen, panning and pulling back a
  little.
- The red warning rings use bigger dots, so they read at the game camera.
- **The wyrm looks like the reference dragon:**
  - thin pixel digits on black instead of bold letters (finer letters on screens under 900 px tall)
  - a charcoal scaled hide, molten cracks glowing on the undersides, an orange-lit chest and throat
  - crimson torn sails with glowing bones and embers, fuller and readable from every side
  - a bigger, fierce head held low with the jaws open, eagle feet, heavier legs and tail, a crest,
    frills and a saw tail
- **The hero looks like the line-art reference:**
  - bright ink outlines that follow every curve over dim, dense letters
  - at the game camera a dark figure with a cool rim and a crisp cyan blade, cut out of the grass
  - a longer blade (gem to point ~70 % of his height)
  - a coat that drapes with folds and a lavender torn hem, kite greaves, a spiky pauldron, fuller
    hair, and his face shows
- **Hero motion:** the portrait's wide idle with the blade low; feet stay planted while moving and
  turning; the blade swings round his body instead of through his legs; the slam's windup reads from
  behind; slash trails are one smooth crescent; a snappier turn, hair that blows back in a sprint,
  and a flask swig you can see from behind.
- **Wyrm motion:** feet stay planted through turns, the tail sweep and the roar; the bite eases into
  its strike; a parry throws the head back on an arc; the tail is carried in the painting's arch.

### Fixed
- The charge pose's arms: the sword elbow stuck out level and the free arm folded across the belly.
- Tests: the Armageddon timing check assumed a standing hero is hit on a blast's first frame; a blow
  chained within 0.3 s of another now may land inside the blast's 0.12 s.
- The blade's tip streak stops at the point (its far end still reached past it).
- No blade halo or gem glow when no weapon is equipped.
- A light attack's recovery no longer swings the blade home behind his head.
- The blade's tip streak no longer floats off the point (most visible in rolls).
- Bullets (PR #9 review): the phase-2 Cinder fan (8 embers) opened with the hero in a gap, so its
  opening flash came about a second before anything landed; the first fan now has an ember dead on
  him at every count. A homing wisp that missed after its cue could come round and hit without a
  second cue; it announces every pass now (or fizzles). A wisp swarm roared at a hero 25–30 m away
  flashed when the wyrm finished the move, up to 0.7 s before the first wisp landed; the flash now
  waits for the lead wisp.
- The front coat panels no longer hang through the sword when the hero stands idle.
- Hero: returning from the light combo's finish to the idle, the blade cut through the sword arm's
  shoulder for a frame (a near half-turn now goes round the front).
- The hero's sword no longer shows through his back or legs, and his coat rarely passes through the
  blade any more (it drapes over it or hangs inside it).
- Wyrm: wings and limbs flipping round in one frame, feet sliding or floating, the stomp's paws
  landing before the slam, toes under the ground when lying down, the tail folding over itself.
- The wyrm's tail sweep can no longer land before its red warning flash.
- Hero: feet skating, the blade whipping through the legs and the ground, the blade spinning round
  him between light 1 and light 2, the front foot skidding in the thrust, guard taps shuffling the
  feet, the blade's glow sitting short of its point.

### Removed
- The leaping cut straight down the middle (a rising slash takes its place); the arc's letter rim
  and halftone lattice.
- The lunging thrust as the charged attack (it stays as the execution against a broken duelist).
- The old swing model: `slashH`, `stabPose`, light 1's windup loop, `FLOW`, the `h` and `stab` kinds.
- The cloak's wing over his left side and the sheet behind the sword shoulder.
- The Meteor rain (replaced by Armageddon under the same key); the old spiral storm, wing fans and
  evenly spaced fire wheel; the red ground rings, `!` marks, closing inner rings and `>` chevrons.
- The blink behind the wyrm on a perfect dodge (enemies without a head to stab keep it).
- The blade's depth pull, which drew the sword in front of the hero's body.
- The red crack "worms" over the wyrm's back and the dash outlines along its wings and tail.
- Dead code in the ASCII pass (the generic `artCell` letter path and `uArtCount`).

## [0.4.0] - 2026-11-02
The hero and the wyrm are drawn as classic ASCII art (the owner's reference images). The game is
playable on phones.

### Added
- **Touch controls**, shown on phones (or with `?touch`):
  - a floating ASCII stick (push to the rim to sprint)
  - ATTACK (tap = combo, hold = charged thrust), BLOCK (hold = block, tap = parry), DODGE, FLASK,
    LOCK and pause
  - auto-aim at the dragon, pinch zoom, tap prompts and "tap to begin"
  - landscape only, with a rotate overlay
  - a closer phone camera (20 m), LOW quality and a compact HUD
- **Lab show/hide on touch:** a floating `LAB` / `× LAB` toggle and a 36 px close button. The
  compact panel scrolls inside itself on small screens. VIEW → Touch UI tests the layer on desktop.

### Changed
- **The hero shows his details in game** (owner: "isn't showing the details like in your preview
  pictures"). He went from ~9 to ~25 letter rows at the desktop camera (~5 → ~15 on a phone):
  - drawn 1.2x bigger and leaned away from the camera, feet planted, so he stands up on screen
    instead of being seen from above (visual only: hits, hurt box and the dragon's aim unchanged)
  - his own finer letters: a 3x5 pixel font in 4x6 px cells, with the reference's 1 px gaps
  - shading like the reference: a fixed key light, dim letters toward the silhouette, black gaps
    between overlapping parts at the game camera too
  - phones upscale the 1x render crisply (pixelated) instead of blurring the letters
- The hero's ASCII art follows the owner's reference more closely: steadier, brighter letters and
  black gaps at part boundaries instead of 'random text'. White letters no longer bloom.
- The hero and the wyrm render through a fine screen-space ASCII-art grid:
  - letters `. : ; i r s X 2 3 5 h A H S G M 9 # & B @` picked by brightness and coloured per cell
    (white scales, orange lava, red wings, cyan blade, violet gem), on black
  - letters are ~2/3 the size of the world grid's (owner's choice), so the hero still gets rows at
    the game camera
  - red tells, hit flashes and the death dissolve carry through, because they are colour in the
    source

## [0.3.0] - 2026-11-01
Look pass from the owner's v0.2 review and concept sheets.

### Added
- Lab **model viewer** (`lab.modelView`): Front / 3-4 / Side / Back / Game views on a dark
  backdrop, for comparing the hero and wyrm against the concept sheets.
- `docs/art/hero.md` and `docs/art/dragon.md`: builder specs measured from the owner's sheets.
- Surface-glyph material options:
  - `levels`: per-cell glyph variants per light level
  - `levelInk`
  - `glowAxis` / `inkAxis`: object-space underside glow and alt ink
  - `crack: 'voronoi'` fissures
  - `seamAxis`
- Hero moveset from the owner's combat sheet: the 3rd light hit is a two-handed **overhead slam**
  (blue crystal shards). Hold-and-release LMB is a **lunging thrust** (2.2–3.6 m travel). Light
  sweeps leave cyan arc trails.
- Player reach band + step-in assist, so every attack connects with the much bigger wyrm from the
  front (new REACH test scenario).
- Lab **Showroom** button (VIEW): fight on, AI off, god mode, hero 7 m in front of the wyrm,
  camera zoomed in — for reviewing the hero, the wyrm and the grass up close. "Camera default" resets.

### Changed
- **The wyrm is a four-legged drake** (owner's choice), rebuilt from the Obsidian Drake spec:
  - columnar forelegs and digitigrade hind legs on a deep barrel chest
  - separate wings resting half-raised like sails
  - a short thick S-neck
  - a hide of mixed blocky glyphs with a molten underside
  - round red membrane glyphs with white bone lines

  A new quadruped gait. Every ability is re-authored for four legs with the same names, tells,
  windups, timings and damage. Art-director score vs the sheet: 2 → 6 / 10.
- Hero matched more closely to the Shadow Swordsman sheet:
  - one tapered torso with a small head and a fringed mop
  - a tall stand collar
  - an open A-line coat with ~22 tatters
  - belts, the stepped right pauldron, armoured boots
  - a bright 'A'-glyph field like the sheet's ASCII panel, with no neon outline

  Glyphs shrink in close-ups and grow at the game camera. Score: 2.5 → 4.5 / 10.
- Hero rebuilt after the owner's "Shadow Swordsman" sheet:
  - messy violet-sheen hair and a high collar
  - long black coat with torn purple tails
  - spiked pauldron, gauntlets, straps and armoured boots
  - a big sword (1.34 m) with a violet gem and icy cyan edges
  - new idle / walk / sprint / dodge / attack poses
  - reads as a bright glyph figure on the dark ground
- Wyrm restyled after the owner's "Obsidian Drake" sheet:
  - silver chevron scales on obsidian, with a molten orange throat, belly and inner legs
  - deep-red ragged wings with lava veins
  - swept horns, a frill, and spikes along the spine and tail
  - an upright S-neck and glowing maw
- Wyrm 1.5× bigger (`SCALE` 1.875). Arena bound, bite floor, swipe reach and FX are re-measured.
  The boss camera adds at most 5 m of zoom, so the hero stays readable.
- Stones, boulders and flagstones are drawn as crisp carved glyphs fixed to the stone
  (`createCarvedGlyphMaterial`), with cracks and moss. Flagstones are half-sunk with grass growing
  over their edges. Trees are unchanged.
- Grass is the v0.1 world-anchored glyph-stroke field again (no shimmer when the camera moves),
  about 20 % darker with slower, smaller wind so the ground stays calm and the characters pop.
- Hero and wyrm render as crisp glyphs printed on the body (sized to stay legible, drawn larger
  inside each cell, sharp edges) over near-black gaps, instead of the blurry v0.2 screen grid.
- The hero's black coat gets a thin moonlit outline and brighter silver / blade accents.
- Attack tells are visual only (see COMBAT.md): dodge-only attacks make the wyrm glow and flash red
  (plus red ground danger zones for area attacks); parryable attacks are read from the wind-up and
  marked by a brief white glint at the timing moment.

### Fixed
- The tail sweep could land up to 0.2 s before its timing flash for a hero right behind the wyrm.
- The wing membrane allocated ~100 KB per frame (`Math.hypot` boxing).
- The two fallen standing stones' colliders sat off their bodies (walk-through half, blocked
  empty ground).

### Removed
- PARRY / DODGE text marks, ◆ / ! icons, closing rings and off-screen arrows over the enemy, and the
  tell tips in the log.
- The ASCII-pass grass path (`GRASS` class, meadow texture).

## [0.2.0] - 2026-11-01
Combat & presentation pass.

### Added
- Phantom-Blade-Zero-style combat: hold RMB to block, tap RMB just before impact to parry, perfect
  dodge (≤ 0.2 s before impact) → **Ghostep** (blink behind, ×0.3 slow-mo, 1.6 s crit window).
- Attack tells on every dragon attack: white (normal), blue ◆ PARRY, red ! DODGE (unblockable,
  unparryable) with world-anchored marks, off-screen arrows, red screen-edge pulse, a timing flash
  0.35 s before impact, in-world glyph flashes, ground rings for red AoEs and matching audio cues.
- Boss posture meter (gold bar): parries and hits fill it; a posture break opens ×2.2 crits.
- Charged heavy attack (hold LMB, release) with a charge hum and blade glow.
- Roar ring ability (phase-2 transition shock wave, also triggerable in the Lab).
- **Lab** debug mode (`?lab`, F1 or backquote): trigger any ability (keys 1–9), loop abilities,
  phase 2 / stagger / posture break / kill / reset, HP slider, flow state jumps, god mode, infinite
  flasks, time scale and frame stepping, AI toggle, hitbox overlay, teleport, parry/dodge timing
  trainer.
- Shared combat rules module (`src/combat/rules.js`) and contracts for future enemies.
- Branch protection on `main` (PR + green `test-and-build` required), Vercel `ignoreCommand` for
  docs-only commits.
- Headless tests for parry, block, red tells / Ghostep, the Lab and event-contract payloads.

### Changed
- Hero is now an anime-style black-coat swordsman (long coat panels, spiky hair, glowing blade).
- Everything visible renders through one screen-space ASCII grid: procedural ASCII grass meadow,
  stones with outline glyphs, creatures drawn with directional scale / strand / plate glyphs.
- Dragon is 25 % bigger; attack ranges, hitboxes and FX scale with it.
- Approachable balance: player HP 160, 5 flasks, gentler dragon damage and opening cooldowns.
- AI only picks attacks from ranges where they can actually land; charge and fireball timing flashes
  re-time against a moving player.

### Fixed
- Impact freezes no longer swallow a Ghostep slow-mo.
- Phase 2 can no longer be skipped by burst damage (phase gate).

### Removed
- Stamina (and the stamina bar).
- Instanced 3D grass (replaced by the ASCII meadow).

## [0.1.0] - 2026-11-01
First playable vertical slice: *The Cinder Wyrm*.

### Added
- Rendering foundation: glyph atlases, shared shader library (moonlight, pooled fire lights, moon
  shadow map, radial fog, scorch map), screen-space ASCII grid pass for props (stone / leaf ramps),
  surface-glyph material for creatures, glyph particles (additive HDR + alpha), bloom + ACES grade.
- World: glyph-stroke grass (~260k instances) with wind, trample pushers, wing gusts and burn;
  procedural forest ring (oaks, pines, dead trees), broken standing-stone circle, flagstones, bone
  pile with a giant ribcage, bonfire, fireflies, falling leaves, low mist.
- Player knight: procedural model and animation, light combo, heavy attack, roll with i-frames,
  sprint, flasks, lock-on, stamina.
- Wyvern boss *Vaelgrim, the Cinder Wyrm*: procedural rig (IK legs, spring tail, folding membrane
  wings), sleep → wake intro, bite / wing-claw swipe / tail sweep / stomp / fire breath / fireball
  volley / charge, phase 2 at 50% (molten seams, faster, leap slam), stagger, death dissolve.
- HUD: player frame, boss bar, tabbed log, minimap, name tags, lock-on
  reticle, banners (YOU DIED, WYRM VANQUISHED), title, pause, help.
- Game flow: title → explore → boss intro → boss → death/retry or victory; bonfire rest.
- Procedural audio: ambience, SFX for every combat event, boss music with phase-2 layer.
- Single-file build (`npm run build`), dev server, headless integration tests.
