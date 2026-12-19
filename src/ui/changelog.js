// The in-game changelog (WHAT'S NEW: title screen and pause menu; ui/changelogPanel.js; ADR-115).
// Content is data: one release per version, newest first; each entry is a short, player-facing
// version of a CHANGELOG.md entry. `npm test` (tests/changelogcheck.mjs) checks that every headline
// in CHANGELOG.md → [Unreleased] has an entry here with the same title, so a session that adds a
// CHANGELOG entry adds one here too. Notes are plain text: no markup, no ADR numbers, no URLs.

/** The version the game calls itself (package.json `version`). */
export const GAME_VERSION = '0.4.0';

/**
 * Releases, newest first. `version`: null for the work since the last release (it ships to the
 * site as it lands). Entries: { date 'YYYY-MM-DD', title, notes: [string] }.
 */
export const RELEASES = [
  {
    version: null,
    label: 'LATEST',
    summary: 'Everything since 0.4.0. It reaches the site as each piece lands.',
    entries: [
      {
        date: '2026-12-19',
        title: 'Multiplayer: P2P realms, Wizard Duels, boss raids and the ASCII lobby',
        notes: [
          'A new MULTIPLAYER entry beside Solo opens a dark-arcane ASCII lobby with three paths: create a realm, join by a 4-letter room code, or drop into the public i++ realm.',
          'Create a realm on i++, the field, cinderwood, ashfall or starless in Co-op, Wizard Duels or Boss Raid mode, with 2 to 8 players, an optional password and a one-tap invite link.',
          'Pick Wizard, Witch, Knight or Grim in the staging room, see everyone as they connect and ready up; the host chooses the map and mode and enters the realm, and late joiners drop straight into the live world.',
          'Other players appear as full articulated heroes of their chosen class with floating names, HP bars, smooth movement, real wands, swords, spells, wards, horses and owls synced for everyone.',
          'Wizard Duels turn on PvP hits, flinches, duel scores and bonfire respawns; Boss Raids let the host run the boss while everyone’s attacks land through boss hits.',
          'On i++ the day–night clock and lightning stay in sync with the host, and all maps keep the same world and weather for everyone.',
          'A compact auto-fading chat feed and quick emotes (Bow, Raise Wand, Challenge Duel, Follow Me) sit at the bottom of the screen.',
          'Solo mode is unchanged and never touches the network. Multiplayer uses serverless WebRTC; a strict firewall may still need a relay.',
        ],
      },
      {
        date: '2026-12-19',
        title: 'Free-cast wand spellcasting, the owl companion and the horse overhaul',
        notes: [
          'The Wizard and Witch now fight with pure wand magic: flick the light attack for a three-step combo of Arcane Bolts, twin Glyph Shards and a piercing pulse, or use the heavy two-beat Arcane Wave that bends the grass and staggers foes.',
          'Wand casts have no cooldowns, cancel freely into a dodge or movement, and the existing spell slots are free to cast as well.',
          'The Wizard and Witch have a new poised caster stance, fluid walk and run wand aim, smooth cast transitions and a faint glow at the wand tip.',
          'An ASCII owl companion now soars beside you, banks into turns, perches on nearby stones and lanterns when you stop, and bursts up shedding feathers when spells or lightning crack.',
          'The horse turns freely with the keyboard or touch stick, accelerates, brakes and reverses smoothly, and runs much faster at trot and gallop with dust, grass gusts and a wider camera at speed.',
          'The horse now slides around trees, stones, arches and boulders instead of passing through them, and the rider sits naturally through the stride.',
          'Knight, Grim and every sword enemy keep their existing blades, swings and stances.',
        ],
      },
      {
        date: '2026-12-18',
        title: 'i++: living day–night cycle, wildlife and trails',
        notes: [
          'The i++ pilgrimage now runs through a full looping day: fresh morning mist, bright afternoon, amber-rose evening and deep indigo night, with the sky, fog and light blending smoothly all the way round.',
          'Long golden god-rays slant through the trees and over the pond, changing colour with the hour and fading to faint moonlight at night.',
          'The pools and the Great Morning Pond mirror the current sky, lanterns, standing stones and the hero, with koi glints drifting under the pond surface.',
          'Butterflies and pollen drift through morning and afternoon, fireflies and wisps glow at dusk and night, and silhouette birds burst from nearby trees on night lightning or a heavy spell.',
          'Stepping out of water leaves wet footprints, walking or riding bends a grass trail, Spell 1 leaves a fading blue-ash ring, and enemies near the ring catch blue embers and flinch.',
          'The other maps, combat and colliders are unchanged.',
        ],
      },
      {
        date: '2026-12-18',
        title: 'Sweeping cast animation for the Protective Circle',
        notes: [
          'Casting the Protective Circle now has its own cinematic move: a planted wind-up, then a full-body sweeping turn that draws the blue ring with the wand.',
          'The blue fire lights up along the path the wand has swept and closes the circle as the turn finishes.',
          'The wizard ends in a commanding hold with the free hand raised, then eases back into his normal stance.',
          'Cast time, release timing and every spell effect are unchanged, and other spells keep their own casts.',
        ],
      },
      {
        date: '2026-12-18',
        title: 'Blue fire for the Protective Circle',
        notes: [
          'Spell 1, the Protective Circle, now burns in a deep, vivid blue instead of a thin pale glow.',
          'The ring, the flame wall and the new blue fire inside the circle keep crisp glyph edges over a dark backing.',
          'Spell timing, damage and the size of the circle are unchanged, and other spells keep their own colours.',
        ],
      },
      {
        date: '2026-12-18',
        title: 'Mobile spell casting and broom flight',
        notes: [
          'On phones and touch screens, a spell box now sits at the bottom of the screen with the wizard spells in a row: WARD, GRIM, BOLT, LUMOS and BROOM.',
          'Tap a spell to select it; the active spell lights up, and spells that are cooling down show a countdown and a bar.',
          'A dedicated CAST button on the right thumb side casts the selected spell with the same aim and rules as the keyboard.',
          'A dedicated BROOM button mounts and lands the broom wherever the broom is allowed on PC; while flying, the joystick steers and moves the broom and two extra buttons appear to climb and sink.',
          'All new buttons avoid the existing pad, flask, joystick, HUD and prompts, including in landscape and with safe-area notches.',
        ],
      },
      {
        date: '2026-12-17',
        title: 'i++: the Long Pilgrimage — a 500 m four-act open world',
        notes: [
          'The i++ map is now a long open-world pilgrimage about 500 metres across, one continuous walk through four acts.',
          'Act I: wake beside the storm bonfire in the Howling Hollow under freezing rain, creeping mist, drifting arcane spores and double lightning flashes, and find the glowing Arcane Mirror Pool ringed by tall standing stones.',
          'Act II: explore the Ruined Cloister and its sunken altar, take the west spur to the towering cracked Weeping Monolith, and follow the east spur through the Lantern Graveyard and Cursed Bog.',
          'Act III: pass through the monumental Twin Shadow Gates and watch the storm fade to silver-violet mist as you cross the stepping stones of the Dawn Brook.',
          'Act IV: arrive in the Whispering Amber Woods and the sunlit autumn sanctuary, with gold, orange and crimson oaks, white silver birches, drifting leaves, golden sun-motes and the clear Great Morning Pond.',
          'Lanterns line every trail, the pond sparkles in warm sunlight, and the grass and soil turn fresh green and gold as morning comes.',
        ],
      },
      {
        date: '2026-12-17',
        title: 'New map: i++ (the living river and waterfall)',
        notes: [
          'A new separate map called i++ is here, with a river winding south through the western clearing and a tall waterfall dropping into a pool beneath a mossy rock cleft.',
          'Pick i++ on the title screen, in the Lab, or with level=i++ in the address. It is its own map: Cinderwood and the other maps are unchanged and have no water.',
          'The water is drawn in fine dark glyphs with bright moving ripples, foam around stones and at the fall, mist, spray and a few leaves drifting downstream.',
          'Walk right through the shallow river: it never blocks your path, and the grass thins and shortens naturally along its banks.',
          'The waterfall has layered falling water, side trickles, wet stones and a cool moonlit glow visible from the clearing.',
        ],
      },
      {
        date: '2026-12-17',
        title: 'Outfits renamed: Grim, Vampire and Witch',
        notes: [
          'The Hermit outfit is now the Grim, and it carries the spectral blue scythe.',
          'The King is now the Vampire, and the Queen is now the Witch.',
          'Pick them in the Lab’s OUTFIT row or with heroLook=grim, vampire or witch in the address.',
        ],
      },
      {
        date: '2026-12-17',
        title: 'Avada Kedavra – Thunder Strike (LMB + RMB)',
        notes: [
          'Press LMB and RMB together, on the same frame or almost at once, to cast Avada Kedavra – Thunder Strike.',
          'The wizard raises his wand overhead while green energy gathers around it, then thrusts it forward and fires a long jagged green lightning beam.',
          'The beam bursts on impact in a storm of green sparks and motes, rings the ground, shakes the screen and rolls with thunder.',
          'LMB alone, RMB alone (heavy and hold-charge) and MMB (block and parry) keep their usual attacks.',
          'Spell cooldowns now cover every spell in the book, and Grim Summoning cleans up properly.',
        ],
      },
      {
        date: '2026-12-14',
        title: 'Grim Summoning on spell 2 / Digit 2',
        notes: [
          'Press 2 to summon four hooded Grims in the full hermit look, spectral blue scythes and all: they appear on the ground around the nearest enemy (or around you), strike a coordinated seven-hit combo together, then teleport away in dark smoke and vanish.',
          'The cast has its own animation: step back slightly, plant your feet shoulder-width apart, raise the wand, pull it back near the shoulder and thrust sharply toward the target.',
        ],
      },
      {
        date: '2026-12-14',
        title: 'Auto-play: the Lab bot fights beside you',
        notes: [
          'Turn on Auto-play in the Lab’s PLAYER row, or add auto to the address, and the bot answers the wyrm for you: a perfect parry of every parryable blow with the quick counter cut, and a perfect dodge of every red or black one.',
          'Between blows it closes to reach, circles, drinks in a safe gap and cuts in the openings.',
          'It adds to your play instead of taking it over: you can still move, attack, teleport, cast, block and swap. With no stick input the bot moves for you.',
          'The Lab remembers the switch across a reload, like the other cheats.',
        ],
      },
      {
        date: '2026-12-11',
        title: 'Five heroes to choose from: the wizard, knight, hermit, king and queen',
        notes: [
          'The outfit options are now five: the Wizard (the hero as he is), the Knight in dark plates and a pale capelet, the Hermit in a hood and tattered cloak, the King in a long moonlit robe and crown, and the Queen, a new woman in a violet gown with long hair and a gold circlet.',
          'Switch them in the Lab’s OUTFIT row or with heroLook in the address, and the choice stays through a reload.',
          'The Swallow outfit and the shaded-face twins are gone, so the list is only these five.',
        ],
      },
      {
        date: '2026-12-11',
        title: 'Two more graphics settings: ULTRA and MAX',
        notes: [
          'F2 now cycles five quality presets: LOW, MEDIUM, HIGH, then the new ULTRA and MAX for a strong desktop.',
          'ULTRA draws 350,000 grass blades at 2.5x resolution with 4096-pixel shadows; MAX draws 500,000 at 3x resolution with 8192-pixel shadows.',
          'The resolution cap rises to 3x so the top two settings are not held back. Phones still start on LOW.',
        ],
      },
      {
        date: '2026-12-09',
        title: 'A magical horse waits in the Verdant Field',
        notes: [
          'One magical horse stands in the meadow, east of the bonfire. Walk up and press E to mount; press E again to step down.',
          'W and S ride forward and back, A and D turn, Shift gallops and Space brakes. A short press of W walks and holding it eases into a trot.',
          'Q calls the Starlight Dash: a short forward burst with a cold trail of starlight, ready again after a few seconds, and only from the saddle.',
          'The wizard sits the horse in a new riding pose and leans with the gait and into turns. A hit, a death, a rest or a reset puts him down beside it.',
          'It is drawn in the dragon’s lettering and exists only in the field; the boss levels are untouched.',
        ],
      },
      {
        date: '2026-12-09',
        title: 'The Protective Circle stands up round you',
        notes: [
          'The wizard’s ward now reads as a shell around him: a double ring at his feet and a dome of violet heat rising to about two and a half metres, with a faint crown where it closes.',
          'It follows him when he walks and shimmers as it burns; its numbers are unchanged — eight seconds, 45 % less damage, sixteen second cooldown.',
        ],
      },
      {
        date: '2026-12-09',
        title: 'The Lab cheats harder — endless blinks, flasks and casts',
        notes: [
          'Dev only: three more switches in the Lab’s PLAYER row, and the game is exactly as before with them off.',
          'Inf. teleports: a blink spends no charge, so you can teleport as often as you like. Inf. flasks keeps the flask full.',
          'Free casts: no spell and no boss art ever starts a cooldown.',
          'Cast on broom: cast the spells and the arts while riding the broom, and the broom keeps flying instead of landing.',
          'The cheats are remembered: a page reload comes up with the ones you left on still on, and turning them off in the panel is remembered too.',
        ],
      },
      {
        date: '2026-12-09',
        title: "The wizard takes the bosses' arts — twelve techniques",
        notes: [
          'The wizard can now cast the two bosses’ own skills. Z switches the school in hand; 6 7 8 9 0 and - cast its six arts.',
          'The Ash Disciple’s: Ash Crescent, Lotus Sweep, Piercing Ash, Heaven-Splitting Fall, Black Tide and Three Tolls — sword qi, spins, the perilous thrust, the slam, the charged cleave and the tolling rings.',
          'The Starless Lord’s: Void Bolt, Void Pull, Push of the Void, Wheeling Blade, Starless Sky and Starless Night — the Void’s lightning, the pull, the shove, the thrown blade, the strikes from above and the great waves.',
          'They cast like the spells, cool down on their own, and hurt a boss through its own body rules; the world breaks where they land.',
          'The HUD’s second strip shows the school and its six slots, and the Lab can cast every one.',
        ],
      },
      {
        date: '2026-12-09',
        title: 'The spells bite bosses — the blast and the bolt',
        notes: [
          'The Destructive Spell and the Attack Spell now hurt a boss too, including one you spawn in the Verdant Field from the Lab.',
          'Each hit lands on the part it touches and counts toward posture like a sword blow, with the same flash; a duelist’s raised guard does not turn a spell.',
          'A blast on the ground cannot reach a wyrm in flight: strike him once he is down.',
        ],
      },
      {
        date: '2026-12-08',
        title: 'Any boss, on demand — the Lab spawns one in the Verdant Field',
        notes: [
          'Open the Lab with F1 on the Verdant Field and use SPAWN BOSS to put any of the three fighters in the meadow, a few steps ahead of you.',
          'The fight starts at once with their real body and moves; picking another boss replaces the one there, and Clear leaves the field quiet.',
        ],
      },
      {
        date: '2026-12-08',
        title: 'Take the Ash Disciple for a walk — F1 drives the boss',
        notes: [
          'Open the Lab with F1 on a level with a duelist and the keyboard is his: WASD walks the Ash Disciple, Shift runs, and the camera follows him.',
          'Close the Lab and he goes back to his own mind; the fight plays exactly as before.',
          'A PILOT row in the Lab sets how fast he walks.',
        ],
      },
      {
        date: '2026-12-08',
        title: 'The wizard sits his broom — and a blink reads at both ends',
        notes: [
          'The wizard now rides the broom seated: hips on the shaft, knees astride it, feet tucked under the sides and both hands on the handle, instead of standing on it.',
          'In flight he leans into the speed, tips back as he climbs, dips forward as he dives, rolls into turns and floats a little while cruising.',
          'A teleport now leaves a short cold ghost of the pose he leaves behind, and he gathers back out of a glimmer where he lands, with a wisp of light at each end.',
        ],
      },
      {
        date: '2026-12-07',
        title: 'The broom takes you flying — and the wizard learns to teleport',
        notes: [
          'Call the broom with 5, walk up to it and press V to mount. WASD flies, Space climbs, Shift sinks, and V lands and lets you step off.',
          'The broom banks into turns, is stopped by trees and stones when it is low and flies over them when it is high, and can cross the whole meadow.',
          'There is only ever one broom, and no boss wakes up while you are in the air.',
          'Teleport with T: four charges, one back every 30 seconds. It checks where you are going first, so a bad blink costs nothing.',
          'The TP row on the HUD shows the four charges as diamonds and the wait for the next one.',
        ],
      },
      {
        date: '2026-12-07',
        title: 'The game is AVADRA',
        notes: [
          'The game has a new name: AVADRA. The title screen, the page tab and everything inside the game say it.',
          'Settings saved under the old name are not carried over: keybinds, the Lab setup and the read marks on this list start fresh once. Nothing about how the game plays changed.',
        ],
      },
      {
        date: '2026-12-07',
        title: 'The wizard learns five spells — and carries a wand and a staff',
        notes: [
          'The hero is a storm-wizard now: wide-brimmed hat, beard and a long midnight robe. He faces where he walks.',
          'Two tools, one key apart: an ash wand and an ironwood staff. Press X to swap them.',
          'Five spells on 1–5. 1: a protective circle that cuts damage for 8 seconds. 2: Grim Summoning — four reapers rise from the ground, strike a seven-hit combo together, then teleport away. 3: a violet bolt. 4: Lumos, a light on the wand tip. 5: call a broom that flies in and waits beside you (it does not fly you).',
          'Wicker dummies stand on the field to practice on. The HUD shows each spell key, its cooldown and when it is active.',
        ],
      },
      {
        date: '2026-12-04',
        title: 'A flat grass field to build the wizard on',
        notes: [
          'The game opens on the Grass Field now: a flat, open meadow under the moon, grass to the fog in every direction, with the bonfire for rest and respawn and nothing else to bump into.',
          'It is the testing ground for the wizard work that follows: open space to walk, measure and, soon, cast in. The three boss fights are still one click away on the title screen.',
        ],
      },
      {
        date: '2026-11-16',
        title: 'The Ash Disciple and the Starless Lord fight harder, in arenas that break',
        notes: [
          'Both human bosses give far fewer pauses and chain their moves by where you stand, busier in every phase. Each hit hurts as much as before, and two attacks that need different answers never land at the same moment.',
          'Shen Hui has a third phase: he vanishes into ash and strikes from another side. Sixteen new moves, and from phase 2 his cuts leave lines of fire on the stones. Step off them: fire drains your guard, never your health.',
          'The Starless Lord casts inside his strings and has nineteen new moves. In his last form strikes keep falling from the sky, and Starless Night sends three waves across the whole crater.',
          'Both arenas break: floors crack and shatter, statues come down, and both bosses throw the floor at you. Thrown pieces show no mark on the ground: answer the flash on the flying piece.',
        ],
      },
      {
        date: '2026-11-16',
        title: 'The wyrm burns in phase 3, the forest breaks, the letters follow the zoom',
        notes: [
          'In its third phase the Cinder Wyrm sets itself on fire: wing tips, claws and tail burn, and fast moves leave arcs and ribbons of flame. Its attacks hurt as much as before, and its burning footprints do not hurt at all.',
          'Every tree in Cinderwood can break now, and wears down first: leaves burst off, the crown thins, it leans, it falls. The wyrm tears into the tree wall with wind and stray fire. The great skeleton and the Cinder Tree come apart too.',
          'Zooming out on a desktop keeps the detail: the small letters shrink with the picture instead of getting scarce.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'The Cinder Wyrm fights harder, with its whole body',
        notes: [
          'The wyrm gives far fewer pauses and chains its attacks: claws, jaws, wings, tail, fire and flight in one flow, busier in every phase. Each hit hurts as much as before.',
          'New attacks: wing sweeps and slams, tail whips and slams, a bite that ends in fire, flying combos of up to four attacks, and fire that crawls along the ground. The blue homing wisps are gone.',
          'Thrown trees and boulders come twice as fast with no mark on the ground: roll at the red flash. The whole clearing now breaks, and the wreckage stays.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'Red, blue and black flashes: dodge, parry, and a charged blow',
        notes: [
          'A red flash across the screen is now the only sign of an attack you must dodge: no red glow, no red ring on the floor. Dodge at the flash and the hero answers with his flurry.',
          'A blue flash marks a blow to parry. Parry it and the boss\'s combo ends and the hero counters by himself.',
          'Every boss has a black charged attack: darkness gathers on the weapon, then a black flash. Dodge it. Blocking it costs no health but empties the whole guard meter.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'Dark music for every level and every boss phase',
        notes: [
          'Each level has its own dark music while you explore, and every boss phase has its own track that takes over when the phase changes: three for the Cinder Wyrm, two for the Ash Disciple, four for the Starless Lord.',
          'A short victory fanfare and a game-over theme. All 14 tracks are free (CC0) recordings from OpenGameArt, picked by ear.',
          'Sound effects are unchanged. The old synthesised music still plays while a track loads.',
        ],
      },
      {
        date: '2026-11-15',
        title: "What's new in the menu; the phone camera stays back",
        notes: [
          "WHAT'S NEW on the title screen and in the pause menu lists every version and what changed. A badge counts what you have not read yet.",
          'Phones: a duel\'s slow-motion moments (parry, blade lock, counter, execution) no longer pull the camera in to the knees. They come in as far as on a computer, for the phone\'s closer camera.',
          'iPhone: a quick double tap (mashing ATTACK, LOCK twice) zoomed the whole page in and it stayed stuck. Double taps are blocked now, and a page that gets zoomed anyway snaps back.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'A heavy attack, and five heavies to choose from',
        notes: [
          'A HEAVY button (right click, R2, a fourth tile on the phone): on its own a dashing two-handed thrust.',
          "After the first to fourth light of the combo it is that point's own heavy: a rising cut that staggers, a spinning sweep, a guard-breaking falling cut, a bigger slam.",
          'Hold HEAVY to charge the cleave, so a light attack comes out the instant you press it. Block moved to the middle click, lock-on to Tab.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'The hero stands like a swordsman',
        notes: [
          'Exploring, he stands at ease: a hand on his belt, the blade carried down his arm.',
          "Locked on or in a boss fight, he holds a fencer's guard with the point on the enemy, and keeps it while he moves.",
          'He breathes, shifts his weight and looks around.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'Fire, spells and effects made of the same small letters',
        notes: [
          'All fire is one body of small digits: a white-hot heart, an orange body, red tongues and grey smoke.',
          "The duelists' lightning, crescents and Void spells are drawn the same way. The Lord's spells are white and violet now.",
          'One set of timing cues for every boss: a white cross to parry, an eight-point star for a heavy blow, a red blaze to dodge.',
          'The landmarks are rebuilt and moved to where the fight\'s camera looks.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'The Ash Disciple uses the courtyard',
        notes: [
          'Severed Pillar: he cuts through the pillar you stand under. Leave the red strip.',
          'Flying Lantern: he kicks a stone lantern at you. Parry it or leave the ring.',
          'Three Tolls: three rings of sound from the bell. Parry them in rhythm, roll through, or run in.',
          'Swallow\'s Return: he leaps onto a pillar and dives at you from another side.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'The Cinder Wyrm uses the ground',
        notes: [
          'Uproot and hurl: it tears out a tree or boulder and throws it. Get out of the glow.',
          'Tail bat: a boulder skims along a glowing line. Parry, block, step aside or take cover.',
          'Firebrand (phase 2): it throws a burning tree that sets the grass alight.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'The Starless Lord uses the crater',
        notes: [
          'Void Hurl: a hanging stone or a shard is thrown at a ringed spot. The ring gives you time to run out of it.',
          'Glass Rain (forms 3 and 4): three throws in a row.',
          'Crown Fall (forms 2 to 4): stand by something tall and he pulls it down on you.',
          'Stagger him in the windup and the stone drops.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'The Obsidian Throne is open',
        notes: [
          "The Lord's level is now the crater where he fell: cracked black plates, glass shards, stones hanging in the air and a broken crown of slabs.",
          'No walls stand between the camera and the duel. He wakes when you step onto the floor.',
          'The shards and slabs break and are cover.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'The death screen names what killed you',
        notes: [
          'Under YOU DIED: the move that dealt the last blow, and which moves hit you and how often.',
          'The victory record shows what struck you most.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'The world breaks',
        notes: [
          'Trees, stones, boulders, pillars and lanterns chip, break and fall, by your blows and the bosses\'.',
          'Fell a piece onto a boss to hurt it badly. Under one a boss fells, take the red blow or roll out.',
          'Anything tall is cover against bullets, crescents, thrown stones and the Void, until it breaks.',
          'Fire burns where it lands for a few seconds, then leaves ash. It never spreads.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'You can see yourself behind the dragon',
        notes: [
          'When the wyrm, a tree or a pillar covers the hero, he shows through it as a cyan ghost of his own outline.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'The same fight at any frame rate',
        notes: [
          'On a slow device the timing windows are as fair as on a fast one, and the game no longer runs in slow motion under 20 fps.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'The riskier the answer, the more it pays',
        notes: [
          'The flurry now answers a perfect dodge of a red blow only. White and heavy dodges still build your streak.',
          'Flash counter: attack at the last instant before a duelist\'s blow and cut straight through it.',
          'A perfect parry deals more posture and makes your next light cut fast and critical.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'The flurry reads against the human bosses, and every blink leaves an ASCII afterimage',
        notes: [
          'Each flash cut against a duelist winds up, runs past his side and ends in a finish you can see.',
          'Every blink leaves your outline behind in cold blue digits that fall apart.',
        ],
      },
      {
        date: '2026-11-15',
        title: "The boss's bar at the top; QUIT TO TITLE",
        notes: [
          "The boss's name, HP and posture sit at the top centre.",
          'The pause menu has QUIT TO TITLE (press it twice).',
        ],
      },
      {
        date: '2026-11-15',
        title: 'Background objects drawn like the dragon, and landmarks',
        notes: [
          'Pillars, stones, lanterns, the throne, bones and the bonfire are made of the wyrm\'s small digits.',
          'Each level has big set pieces: an elder wyrm\'s skeleton, colossal stone swordsmen, a sect gate and more.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'Training mode and a lab stage',
        notes: [
          'F4 opens Training: every situation worth practising, one click each, with the game playing your side.',
          'A training room stage: a dark dojo with a measuring grid.',
        ],
      },
      {
        date: '2026-11-14',
        title: 'An ASCII HUD',
        notes: [
          'HP, guard and the boss\'s bars are rows of characters drawn on the game.',
          'YOU DIED, victory and area names are block letters like the title logo.',
          'The minimap is a small faint disc.',
        ],
      },
      {
        date: '2026-11-14',
        title: 'Phone controls you can hold, and a guard meter',
        notes: [
          'ATTACK, BLOCK and DODGE are three tiles that touch: slide your thumb between them. Move and size them in the pause menu.',
          'A guard meter: a blocked blow costs guard, not HP. Run it dry and your guard is knocked open.',
          'Play upright: holding the phone in portrait works.',
        ],
      },
      {
        date: '2026-11-15',
        title: 'Weight on the flurry; one streak; the riposte; bosses with a streak of their own',
        notes: [
          'Flash cuts land with a freeze, the boss reels and the last blow staggers a duelist.',
          'Parries count in your streak. Parry the last blow of a string for a riposte.',
          'Duelists keep a streak too and answer with their own flurry. Parry or block it all to break them.',
        ],
      },
      {
        date: '2026-11-14',
        title: 'The Cinder Wyrm in large, readable letters',
        notes: ['The wyrm was printed in large bold symbols for a day. The next entry replaced it.'],
      },
      {
        date: '2026-11-14',
        title: 'The Cinder Wyrm in finer, steadier letters',
        notes: ['The wyrm is drawn in fine, calm digits that travel with its body instead of sliding under a fixed grid.'],
      },
      {
        date: '2026-11-14',
        title: 'The free hand in sword fingers; weight and footwork; a cut that lands; outfits to pick from',
        notes: [
          'The free hand forms sword fingers and moves against each cut.',
          'The body carries the cuts, the feet plant and pivot, and a landed edge bites before it tears through.',
          'A landed cut shows a slash line, sparks and a camera kick.',
        ],
      },
      {
        date: '2026-11-14',
        title: 'The streak and the flurry',
        notes: [
          'Perfect dodges in a row build a streak. Each one is answered with that many flash cuts and an art.',
          'Arts against the wyrm: Skyfall, Severing Line, Heaven Splitter. Against a duelist: Passing Cut, Falling Leaf, Rising Moon.',
        ],
      },
      {
        date: '2026-11-14',
        title: 'The Starless Lord in black plate, and how he moves',
        notes: [
          'He wears a hooded black harness with a slit of red light, and glides instead of running.',
          'New moves, among them three spells: the Crushing Dark, the Rift and the Dark Star.',
        ],
      },
      {
        date: '2026-11-14',
        title: 'Hit reactions and the death, made natural',
        notes: ['The hero falls the way a blow drives him, buckles at the knees and lies naturally.'],
      },
      {
        date: '2026-11-14',
        title: 'Steel on steel',
        notes: [
          'Parries show the two blades crossed, with sparks.',
          'A duelist guards and deflects your strikes. A guard press or dodge cancels any swing.',
          'Blade lock, and the trade clash: swing as he swings and the cuts meet.',
          'The camera eases closer within a duelist\'s reach.',
        ],
      },
      {
        date: '2026-11-14',
        title: 'A faster chain, a new finisher, swings that flow home',
        notes: [
          'A hit about every 0.32 s, and a new leaping two-handed finisher.',
          'After each cut the blade eases home instead of snapping back. A finer sword trail.',
        ],
      },
      {
        date: '2026-11-13',
        title: 'Wuxia-flow swings, a dashing cleave, a deeper guard, a narrower cloak, a new sword arc',
        notes: [
          'Every swing is a whole-body cut with several looks per hit.',
          'The charged attack is a dashing diagonal cleave. The guard is a deeper, side-on stance.',
        ],
      },
      {
        date: '2026-11-13',
        title: 'The Starless Lord, a third level',
        notes: [
          'The Obsidian Throne: a dark lord with a blade of red light, in four forms with four health bars.',
          'Empty a bar or break his posture, then strike the DEATHBLOW. Between strings he works the Void.',
        ],
      },
      {
        date: '2026-11-13',
        title: 'Controller support',
        notes: ['Play with an Xbox, PlayStation or any standard gamepad, with rumble and on-screen pad hints.'],
      },
      {
        date: '2026-11-13',
        title: 'Remappable controls',
        notes: ['Pause → CONTROLS: rebind any action on the keyboard, mouse or controller.'],
      },
      {
        date: '2026-11-12',
        title: "The hero at Shen Hui's size, a trimmed cloak",
        notes: ['The hero is drawn a little smaller and his cloak is trimmed, so his back and arms show.'],
      },
      {
        date: '2026-11-12',
        title: 'The Ash Disciple, a second level',
        notes: [
          'The Ashfall Courtyard and Shen Hui, a fast swordsman with a long jian.',
          'Perfect deflects, blade locks and the mikiri, each in slow motion.',
          'Pick a level on the title screen.',
        ],
      },
      {
        date: '2026-11-12',
        title: 'Attack variants, hair that reads, a fuller cloak',
        notes: ['Every hit of the chain has two or three looks, so the combo does not repeat.'],
      },
      {
        date: '2026-11-11',
        title: 'Breath-born bullets, perfect-parry returns, Armageddon, heat-glow warnings',
        notes: [
          'Bullets pour from the wyrm\'s jaws. A perfect parry sends one back.',
          'Armageddon: a sky full of meteors. Ground warnings glow with heat.',
        ],
      },
      {
        date: '2026-11-12',
        title: 'Two hands, a raised guard, idle life, gold hair',
        notes: ['Two-handed swings, a raised guard, and idle moves when you stand still.'],
      },
      {
        date: '2026-11-11',
        title: 'A hooded cloak, arms that bend, fewer draw calls',
        notes: ['A hooded, tattered cloak, a sword arm that bends, and a lighter load for phones.'],
      },
      {
        date: '2026-11-11',
        title: 'Hands, a longer combo and equipment slots',
        notes: ['Real hands on the grip and a five-hit chain with a sprint slash and a roll cut.'],
      },
      {
        date: '2026-11-09',
        title: 'The hero filled out',
        notes: ['Broader chest and shoulders, and the sword held where you can see it.'],
      },
      {
        date: '2026-11-09',
        title: 'Bullet hell and the moonlit sword',
        notes: ['The wyrm throws spirals and swarms of fire bullets you can deflect. The sword glows blue-white.'],
      },
      {
        date: '2026-11-09',
        title: 'Blender-built hero parts',
        notes: ['Hair, collar, cape and blade sculpted in Blender.'],
      },
      {
        date: '2026-11-09',
        title: 'Single-figure reference, round 2',
        notes: ['A new stance, a fine dot-matrix look and a fuller coat.'],
      },
      {
        date: '2026-11-09',
        title: 'The lean reference match',
        notes: ['A lean swordsman with spiky hair, a flared collar and split coat tails.'],
      },
      {
        date: '2026-11-09',
        title: 'The epic wyrm fight',
        notes: ['A longer, harder battle in three phases, with combos to parry blow by blow, fire spells and short flights.'],
      },
      {
        date: '2026-11-08',
        title: 'The reference match',
        notes: ['The wyrm and the hero look like the reference images and move better.'],
      },
    ],
  },
  {
    version: '0.4.0',
    date: '2026-11-02',
    summary: 'Classic ASCII art, and the game is playable on phones.',
    entries: [
      {
        date: '2026-11-02',
        title: 'Touch controls',
        notes: [
          'A floating stick, ATTACK, BLOCK, DODGE, FLASK, LOCK and pause on phones.',
          'Auto-aim at the boss, pinch zoom, and a closer phone camera.',
        ],
      },
      {
        date: '2026-11-02',
        title: 'The hero shows his details',
        notes: ['The hero is drawn bigger in finer letters, so he reads at the game camera.'],
      },
      {
        date: '2026-11-02',
        title: 'A fine ASCII-art grid',
        notes: ['The hero and the wyrm print through a fine grid of letters coloured per cell.'],
      },
    ],
  },
  {
    version: '0.3.0',
    date: '2026-11-01',
    summary: 'A look pass from the concept sheets.',
    entries: [
      {
        date: '2026-11-01',
        title: 'A four-legged drake',
        notes: ['The wyrm became a bigger, four-legged drake with sail wings and a molten underside.'],
      },
      {
        date: '2026-11-01',
        title: 'The Shadow Swordsman',
        notes: ['The hero became a black-coated swordsman with a big sword and new poses.'],
      },
      {
        date: '2026-11-01',
        title: 'New moves and clearer tells',
        notes: [
          'An overhead slam and a lunging thrust.',
          'Attack tells are read from the boss itself: a red glow to dodge, a white glint to parry.',
        ],
      },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-11-01',
    summary: 'Combat and presentation.',
    entries: [
      {
        date: '2026-11-01',
        title: 'Block, parry and the perfect dodge',
        notes: [
          'Hold to block, tap just before impact to parry, and a perfect dodge blinks you behind the boss.',
          'A posture meter: break it for big critical hits. A charged heavy attack.',
        ],
      },
      {
        date: '2026-11-01',
        title: 'Every attack tells you how to answer it',
        notes: ['White for a normal blow, blue to parry, red to dodge.'],
      },
      {
        date: '2026-11-01',
        title: 'A gentler start',
        notes: ['More HP, five flasks and no stamina bar.'],
      },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-11-01',
    summary: 'The first playable fight: the Cinder Wyrm.',
    entries: [
      {
        date: '2026-11-01',
        title: 'The Cinder Wyrm',
        notes: [
          'A moonlit forest drawn in ASCII, with grass, stones, bones and a bonfire.',
          'A knight with a light combo, a heavy attack, a roll and flasks against a wyvern in two phases.',
          'Procedural sound and music.',
        ],
      },
    ],
  },
];

/** A stable id for an entry: its date and title (not its release, so cutting a version keeps it read). */
export function entryId(entry) {
  return `${entry?.date ?? ''}|${entry?.title ?? ''}`;
}
