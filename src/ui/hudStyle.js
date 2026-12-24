import { TELL_STYLE } from '../combat/rules.js';

// HUD stylesheet, injected from JS so the module owns its look (style.css stays foundation-only).
// An ASCII overlay (ADR-098): monospace text drawn straight on the game. In play nothing has a
// panel: the meters are rows of characters (ui/glyphBar.js), the big words block letters
// (ui/blockText.js). Menus and the desktop log keep thin 1px borders and translucent dark panels.
// Tell colours come from TELL_STYLE (src/combat/rules.js) so HUD, FX and the Lab agree.

/** '#rrggbb' -> 'rgba(r, g, b, a)'. */
function rgba(hex, a) {
  const h = String(hex).replace('#', '');
  const full = h.length === 3 ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2] : h;
  const n = parseInt(full, 16) || 0;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
const BLUE = TELL_STYLE.blue.css;
const RED = TELL_STYLE.red.css;
const FLARE_BLUE = TELL_STYLE.blue.css; // the blue flare's edge (a parry moment, ADR-118)
const WHITE = TELL_STYLE.normal.css;
const CYAN = '#7ff6ff';
// text drawn on the game with no panel behind it: a dark halo keeps it readable over lit ground
const SHADOW = '0 0 3px #000, 0 1px 2px #000';

const CSS = `
.ab-root {
  --ab-ink: #cfd6e6;
  --ab-dim: #7d879c;
  --ab-faint: #4f586b;
  --ab-ember: #ff8a3d;
  --ab-blood: #b3261e;
  --ab-gold: #d8b86a;
  --ab-line: rgba(207, 214, 230, 0.18);
  --ab-panel: rgba(6, 9, 14, 0.72);
  --ab-mono: 'JetBrains Mono', 'Cascadia Mono', Consolas, 'Courier New', monospace;
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  font-family: var(--ab-mono);
  font-size: 11px;
  line-height: 1.35;
  color: var(--ab-ink);
  letter-spacing: 0.02em;
  -webkit-font-smoothing: antialiased;
}
.ab-root * { box-sizing: border-box; }
.ab-panel {
  background: var(--ab-panel);
  border: 1px solid var(--ab-line);
}
.ab-play { transition: opacity 0.9s ease; }
.ab-root[data-state='title'] .ab-play { opacity: 0; }
.ab-root[data-state='dead'] .ab-play { opacity: 0.28; }

.ab-key {
  display: inline-block;
  min-width: 15px;
  padding: 0 4px;
  margin: 0 1px;
  border: 1px solid rgba(207, 214, 230, 0.38);
  border-radius: 2px;
  background: rgba(207, 214, 230, 0.05);
  color: #e8ecf5;
  font-size: 10px;
  line-height: 13px;
  text-align: center;
  letter-spacing: 0;
}

/* ---------- text meters (ui/glyphBar.js): a run of fill, the piece just lost, the empty rest ---------- */
.ab-gbar {
  display: inline-block;
  position: relative;
  flex: none;
  white-space: pre;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0;
  text-shadow: ${SHADOW};
}
.ab-gbar .e { color: rgba(150, 160, 182, 0.72); font-weight: 400; }
/* a meter's ends: [ and ] (not the posture, which grows from its middle) */
.ab-gbar:not(.post)::before { content: '['; color: #8f99ad; font-weight: 400; }
.ab-gbar:not(.post)::after { content: ']'; color: #8f99ad; font-weight: 400; }
.ab-gbar .tick { position: absolute; top: 0; font-style: normal; transform: translateX(-50%); color: #fff2e0; }
.ab-gbar.hp .f { color: #e8584a; text-shadow: 0 0 7px rgba(232, 88, 74, 0.45), ${SHADOW}; }
.ab-gbar.hp .c { color: #ffe1cf; }
.ab-gbar.hp.low .f { animation: ab-pulse 0.9s ease-in-out infinite; }
.ab-gbar.guard .f { color: #dfe7f5; }
.ab-gbar.guard .c { color: #ffc078; }
.ab-gbar.guard.low .f { color: #ff9a5a; }
.ab-gbar.guard.open { animation: ab-guard-open 0.6s ease-out; }
@keyframes ab-guard-open { 20% { filter: brightness(2.2) drop-shadow(0 0 6px #ff6a3d); } }
.ab-gbar.crit .f { color: ${CYAN}; text-shadow: 0 0 7px ${rgba(CYAN, 0.8)}, ${SHADOW}; }
.ab-gbar.boss .f { color: #d8463a; text-shadow: 0 0 8px rgba(216, 70, 58, 0.5), ${SHADOW}; }
.ab-gbar.boss .c { color: #f0d29a; }
.ab-boss.p2 .ab-gbar.boss .f { color: #ff9a45; text-shadow: 0 0 9px rgba(255, 138, 61, 0.6), ${SHADOW}; }
.ab-boss.p3 .ab-gbar.boss .f { color: #fff0c4; text-shadow: 0 0 10px rgba(255, 210, 140, 0.75), ${SHADOW}; }
.ab-gbar.post { font-size: 0.82em; }
.ab-gbar.post .f { color: #e9cc7a; }
.ab-gbar.post .e { color: rgba(216, 184, 106, 0.3); }
.ab-gbar.post.hot .f { text-shadow: 0 0 7px rgba(255, 196, 90, 0.8), ${SHADOW}; }
.ab-gbar.post.hit .f { color: #fff6dc; }
.ab-gbar.post.break { animation: ab-post-break 0.7s ease-out; }
.ab-boss.broken .ab-gbar.post .f { animation: ab-pulse 0.5s ease-in-out infinite; }
@keyframes ab-pulse { 50% { filter: brightness(1.55); } }
@keyframes ab-post-break { 0%, 100% { filter: none; } 25% { filter: brightness(2.4) drop-shadow(0 0 8px rgba(255, 196, 90, 0.9)); } }

/* ---------- the player's rows (top-left): no panel, text on the game ---------- */
.ab-pf {
  position: absolute;
  left: 14px;
  top: 12px;
  font-size: 13px;
  text-shadow: ${SHADOW};
  z-index: 2;
}
.ab-row { display: flex; align-items: center; gap: 1ch; line-height: 1.3; }
.ab-row .lbl { width: 2ch; font-weight: 700; color: #aab3c6; }
.ab-row .val { width: 9ch; white-space: nowrap; color: var(--ab-ink); font-variant-numeric: tabular-nums; }
.ab-pf-foot { display: flex; align-items: center; gap: 3ch; margin-top: 2px; }
.ab-pips { display: inline-block; letter-spacing: 0.14em; font-size: 0.85em; }
.ab-pips .full { color: var(--ab-gold); text-shadow: 0 0 6px rgba(216, 184, 106, 0.45); }
.ab-pips .empty { color: #4a5263; }
.ab-pips.flash { animation: ab-shake 0.4s ease-out; }
@keyframes ab-shake {
  20% { transform: translateX(-2px); color: #ff8a3d; }
  40% { transform: translateX(2px); }
  60% { transform: translateX(-1px); }
}
.ab-lock {
  letter-spacing: 0.14em;
  color: var(--ab-ember);
  opacity: 0;
  transition: opacity 0.18s;
}
.ab-lock.on { opacity: 1; }
/* crit window (after a Ghostep): a hidden row that lights up cyan */
.ab-crit { opacity: 0; transition: opacity 0.12s; }
.ab-crit.on { opacity: 1; }
.ab-crit .clbl { font-weight: 700; letter-spacing: 0.12em; color: ${CYAN}; white-space: nowrap; }
.ab-crit.on .clbl { animation: ab-crit-glow 0.5s ease-in-out infinite alternate; }
@keyframes ab-crit-glow {
  from { text-shadow: 0 0 3px ${rgba(CYAN, 0.5)}; }
  to { text-shadow: 0 0 9px ${rgba(CYAN, 1)}, 0 0 2px #fff; }
}
/* the streak of perfect dodges: a pip for every blow the next flurry strikes, the count beside them */
.ab-streak { opacity: 0; transition: opacity 0.2s; }
.ab-streak.on { opacity: 1; }
.ab-streak .slbl { font-weight: 700; letter-spacing: 0.12em; color: #cfe9ff; white-space: nowrap; }
.ab-streak .spips { flex: none; font-size: 0.85em; letter-spacing: 0.2em; white-space: nowrap; }
.ab-streak .spips .full { color: ${CYAN}; text-shadow: 0 0 6px ${rgba(CYAN, 0.9)}; }
.ab-streak .spips .empty { color: #3d4658; }
.ab-streak.hot .spips .full { color: #ffe09a; text-shadow: 0 0 7px rgba(255, 196, 90, 0.95); }
.ab-streak .sval {
  width: 30px;
  text-align: right;
  font-size: 12px;
  font-weight: 800;
  font-style: italic;
  color: #fff;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 0 8px ${rgba(CYAN, 0.95)};
  transform-origin: 100% 50%;
}
.ab-streak.up .sval { animation: ab-streak-up 0.4s cubic-bezier(0.2, 1.4, 0.4, 1); }
.ab-streak.up .spips .full { animation: ab-crit-glow 0.4s ease-out; }
.ab-streak.lost { animation: ab-streak-lost 0.7s ease-out; }
@keyframes ab-streak-up {
  0% { transform: scale(2.2); color: #fff; }
  100% { transform: scale(1); }
}
@keyframes ab-streak-lost {
  0% { opacity: 1; filter: grayscale(1) brightness(1.5); transform: translateX(-3px); }
  15% { transform: translateX(3px); }
  30% { transform: translateX(-2px); }
  100% { opacity: 0; filter: grayscale(1); transform: none; }
}

/* the wizard's spell strip (phase 1C): key chips and each spell's ready / cooling / active mark */
.ab-spells { display: none; gap: 1ch; }
.ab-spells.on { display: flex; }
.ab-spell { display: inline-flex; align-items: center; gap: 0.15ch; font-size: 0.85em; }
.ab-spell .ab-key { font-size: 0.85em; }
.ab-spell .mark { width: 1.2ch; text-align: center; font-weight: 800; color: ${CYAN}; text-shadow: 0 0 6px ${rgba(CYAN, 0.55)}; }
.ab-spell.cd .mark { color: #6a7386; text-shadow: none; }
.ab-spell.active .mark { color: var(--ab-gold); text-shadow: 0 0 8px rgba(216, 184, 106, 0.8); }
.ab-spell.casting .mark { animation: ab-crit-glow 0.4s ease-in-out infinite alternate; }

/* the teleport (phase 1D): four pips and the run to the next charge */
.ab-tp { display: none; gap: 1ch; align-items: center; }
.ab-tp.on { display: flex; }
.ab-tp .tp-pips { letter-spacing: 0.16em; font-size: 0.8em; color: ${CYAN}; text-shadow: 0 0 5px ${rgba(CYAN, 0.5)}; }
.ab-tp .tp-bar { font-size: 0.8em; color: #7d8798; letter-spacing: 0.02em; font-variant-numeric: tabular-nums; }
.ab-tp.go .tp-pips { animation: ab-crit-glow 0.3s ease-out; }
.ab-tp.fail { animation: ab-shake 0.35s ease-out; }
.ab-tp.fail .tp-pips { color: #d0574e; text-shadow: 0 0 6px rgba(208, 87, 78, 0.55); }

/* ---------- minimap (top-right) ---------- */
.ab-map {
  position: absolute;
  right: 12px;
  top: 12px;
  text-align: center;
  opacity: 0.6;
  z-index: 2;
}
.ab-map-zone, .ab-map-line:not(.fps) { display: none; }
.ab-map canvas { display: block; width: 72px; height: 72px; margin: 0 auto; }
.ab-map-line { font-size: 9px; color: var(--ab-dim); margin-top: 2px; font-variant-numeric: tabular-nums; }
.ab-map-line.fps { color: #9fd18b; display: none; }
.ab-map-line.fps.on { display: block; }

/* ---------- log (bottom-left) ---------- */
.ab-log {
  position: absolute;
  left: 14px;
  bottom: 14px;
  width: 330px;
  padding-bottom: 6px;
  z-index: 2;
}
.ab-tabs { display: flex; border-bottom: 1px solid var(--ab-line); pointer-events: auto; }
.ab-root[data-state='title'] .ab-tabs { pointer-events: none; }
.ab-tab {
  padding: 3px 9px;
  font-size: 10px;
  color: var(--ab-dim);
  cursor: pointer;
  border-right: 1px solid var(--ab-line);
}
.ab-tab:hover { color: var(--ab-ink); }
.ab-tab.on { color: #eef1f8; background: rgba(207, 214, 230, 0.07); }
.ab-lines {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  min-height: 118px;
  padding: 5px 9px 0;
}
.ab-ln {
  font-size: 11px;
  line-height: 15px;
  padding: 0.5px 0;
  word-break: break-word;
  animation: ab-in 0.25s ease-out, ab-age 1.4s ease 12s forwards;
}
.ab-ln .ts { color: var(--ab-faint); margin-right: 6px; }
.ab-ln .cnt { color: var(--ab-dim); margin-left: 6px; }
.ab-ln.ch-system { color: var(--ab-dim); }
.ab-ln.ch-combat { color: var(--ab-ink); }
.ab-ln.ch-combat b { color: #f4d7a6; font-weight: 700; }
.ab-ln.ch-warn { color: var(--ab-ember); }
.ab-ln.ch-warn b { font-weight: 700; }
.ab-ln.ch-lore { color: var(--ab-gold); }
@keyframes ab-in { from { opacity: 0; transform: translateX(-6px); } }
@keyframes ab-age { to { opacity: 0.32; } }

/* ---------- boss bar (bottom-centre) ---------- */
/* the boss's rows: top centre (between the player's rows and the minimap) */
.ab-boss {
  position: absolute;
  left: 50%;
  top: 14px;
  font-size: clamp(10px, 1.15vw, 15px);
  text-align: center;
  white-space: nowrap;
  transform: translateX(-50%);
  opacity: 0;
  transition: opacity 1.1s ease;
  z-index: 3;
}
.ab-boss.on { opacity: 1; }
.ab-boss-head { display: flex; justify-content: center; align-items: flex-end; gap: 2ch; margin-bottom: 1px; }
.ab-boss-name {
  font-weight: 700;
  font-size: 0.86em;
  letter-spacing: 0.3em;
  color: #ebe3d3;
  text-shadow: 0 1px 2px #000, 0 0 10px rgba(0, 0, 0, 0.9);
  white-space: nowrap;
}
.ab-boss-lives { display: inline-flex; gap: 7px; margin: 0 auto 3px 14px; align-self: center; }
.ab-boss-lives .life {
  width: 7px; height: 7px; transform: rotate(45deg);
  background: #ff3b2f; box-shadow: 0 0 7px rgba(255, 70, 50, 0.8);
  transition: background 0.4s, box-shadow 0.4s;
}
.ab-boss-lives .life.gone { background: transparent; box-shadow: inset 0 0 0 1px rgba(207, 214, 230, 0.3); }
/* a foe's streak of guards: pips after his name; lit and pulsing once his flurry may come */
.ab-boss-streak {
  margin: 0 0 3px 12px;
  align-self: center;
  font-size: 9px;
  letter-spacing: 0.22em;
  color: #d98c78;
  opacity: 0;
  transition: opacity 0.2s;
}
.ab-boss-streak.on { opacity: 0.9; }
.ab-boss-streak.ready { color: #ff5a44; text-shadow: 0 0 8px rgba(255, 74, 58, 0.95); animation: ab-foe-streak 0.45s ease-in-out infinite alternate; }
@keyframes ab-foe-streak {
  from { opacity: 0.65; }
  to { opacity: 1; }
}
/* the flurry's screen cut: a line of light thrown across the whole frame, gone in a fifth of a second */
.ab-slash {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 170vmax;
  height: 2px;
  margin: -1px 0 0 -85vmax;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0), #ffffff 28%, #e6f8ff 50%, #ffffff 72%, rgba(255, 255, 255, 0));
  box-shadow: 0 0 12px 2px ${rgba(CYAN, 0.7)};
  opacity: 0;
  pointer-events: none;
  z-index: 3;
  transform: rotate(var(--a, 0deg)) scaleX(0);
}
.ab-slash.big { height: 5px; margin-top: -2px; box-shadow: 0 0 26px 6px ${rgba(CYAN, 0.85)}; }
.ab-slash.go { animation: ab-slash 0.2s cubic-bezier(0.1, 0.9, 0.2, 1); }
.ab-slash.big.go { animation-duration: 0.3s; }
@keyframes ab-slash {
  0% { opacity: 0.85; transform: rotate(var(--a, 0deg)) scaleX(0.04); }
  30% { opacity: 0.85; transform: rotate(var(--a, 0deg)) scaleX(1); }
  100% { opacity: 0; transform: rotate(var(--a, 0deg)) scaleX(1) scaleY(0.15); }
}
.ab-boss-dmg {
  font-size: 0.86em;
  color: #f4e8d0;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 2px #000, 0 0 8px rgba(0, 0, 0, 0.9);
  opacity: 0;
  transition: opacity 0.5s ease;
}
.ab-boss-dmg.on { opacity: 1; transition: opacity 0.06s; }
.ab-boss.p2 .ab-boss-name { color: #ffd2a4; }
/* posture: a run of '=' under the HP meter that grows from its middle toward a break */
.ab-boss-post { position: relative; display: flex; justify-content: center; margin-top: 1px; }
.ab-broken {
  position: absolute;
  left: 50%;
  top: 100%;
  margin-top: 3px;
  transform: translateX(-50%);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.4em;
  padding-left: 0.4em;
  color: #ffe09a;
  text-shadow: 0 0 8px rgba(255, 200, 90, 0.9), 0 1px 2px #000;
  opacity: 0;
  transition: opacity 0.15s;
}
.ab-boss.broken .ab-broken { opacity: 1; animation: ab-pulse 0.5s ease-in-out infinite; }

/* ---------- interaction prompt ---------- */
.ab-prompt {
  position: absolute;
  left: 50%;
  bottom: 94px;
  transform: translateX(-50%);
  padding: 5px 14px;
  font-size: 12px;
  white-space: nowrap;
  opacity: 0;
  transition: opacity 0.25s ease;
  z-index: 3;
}
.ab-prompt.on { opacity: 1; }
/* victory: the boss bar is gone and the record panel sits below centre, so drop "[R] Fight again" */
.ab-root[data-state='victory'] .ab-prompt { bottom: 40px; }

/* ---------- world-anchored name tags ---------- */
.ab-tags { position: absolute; inset: 0; overflow: hidden; z-index: 1; }
.ab-tag { position: absolute; left: 0; top: 0; visibility: hidden; will-change: transform; }
.ab-tag.on { visibility: visible; }
.ab-tag > span {
  display: block;
  transform: translate(-50%, -100%);
  font-size: 11px;
  white-space: nowrap;
  color: #f4f6fb;
  text-shadow: 0 0 2px #000, 0 1px 2px #000, 0 0 7px rgba(0, 0, 0, 0.9);
}
.ab-tag.foe > span { color: #ffd6c8; }

/* ---------- screen-edge cues: red (dodge-only timing flash) / cyan (Ghostep) ---------- */
.ab-edges { position: absolute; inset: 0; z-index: 1; pointer-events: none; }
.ab-edge { position: absolute; opacity: 0; will-change: opacity; }
.ab-edge.l { left: 0; top: 0; bottom: 0; width: 16vw; background: linear-gradient(90deg, ${rgba(RED, 0.55)}, ${rgba(RED, 0)}); }
.ab-edge.r { right: 0; top: 0; bottom: 0; width: 16vw; background: linear-gradient(270deg, ${rgba(RED, 0.55)}, ${rgba(RED, 0)}); }
.ab-edge.t { left: 0; right: 0; top: 0; height: 16vh; background: linear-gradient(180deg, ${rgba(RED, 0.5)}, ${rgba(RED, 0)}); }
.ab-edge.b { left: 0; right: 0; bottom: 0; height: 16vh; background: linear-gradient(0deg, ${rgba(RED, 0.5)}, ${rgba(RED, 0)}); }
/* the flare's other colours (ADR-118): blue = a parry moment, black = a charged blow (the edges go dark, wider) */
.ab-edges.blue .ab-edge.l { background: linear-gradient(90deg, ${rgba(FLARE_BLUE, 0.55)}, ${rgba(FLARE_BLUE, 0)}); }
.ab-edges.blue .ab-edge.r { background: linear-gradient(270deg, ${rgba(FLARE_BLUE, 0.55)}, ${rgba(FLARE_BLUE, 0)}); }
.ab-edges.blue .ab-edge.t { background: linear-gradient(180deg, ${rgba(FLARE_BLUE, 0.5)}, ${rgba(FLARE_BLUE, 0)}); }
.ab-edges.blue .ab-edge.b { background: linear-gradient(0deg, ${rgba(FLARE_BLUE, 0.5)}, ${rgba(FLARE_BLUE, 0)}); }
.ab-edges.black .ab-edge.l { width: 30vw; background: linear-gradient(90deg, rgba(0, 0, 0, 0.92), rgba(0, 0, 0, 0)); }
.ab-edges.black .ab-edge.r { width: 30vw; background: linear-gradient(270deg, rgba(0, 0, 0, 0.92), rgba(0, 0, 0, 0)); }
.ab-edges.black .ab-edge.t { height: 30vh; background: linear-gradient(180deg, rgba(0, 0, 0, 0.92), rgba(0, 0, 0, 0)); }
.ab-edges.black .ab-edge.b { height: 30vh; background: linear-gradient(0deg, rgba(0, 0, 0, 0.92), rgba(0, 0, 0, 0)); }
.ab-edge-cool {
  position: absolute;
  inset: 0;
  opacity: 0;
  box-shadow: inset 0 0 18vh ${rgba(CYAN, 0.45)};
  background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0) 55%, ${rgba('#2a6f8a', 0.25)});
  will-change: opacity;
}

/* ---------- call-outs over the player + damage numbers ---------- */
.ab-calls { position: absolute; inset: 0; overflow: hidden; z-index: 2; }
.ab-call, .ab-num {
  position: absolute;
  left: 0;
  top: 0;
  visibility: hidden;
  transform-origin: 0 0;
  will-change: transform, opacity;
}
.ab-call.on, .ab-num.on { visibility: visible; }
.ab-call > .t, .ab-num > .t {
  position: relative;
  display: block;
  transform: translate(-50%, -100%);
  white-space: nowrap;
  font-weight: 800;
  text-shadow: 0 0 2px #000, 0 1px 2px #000;
}
.ab-call > .t { font-size: clamp(14px, 1.15vw, 19px); letter-spacing: 0.24em; padding-left: 0.24em; }
.ab-call > .streak {
  position: absolute;
  left: -70px;
  width: 140px;
  top: -11px;
  height: 2px;
  transform: scaleX(0);
  background: linear-gradient(90deg, ${rgba(CYAN, 0)}, ${rgba(CYAN, 0.95)} 45%, #ffffff 50%, ${rgba(CYAN, 0.95)} 55%, ${rgba(CYAN, 0)});
  box-shadow: 0 0 8px ${rgba(CYAN, 0.9)};
}
.ab-call.k-parry > .t { color: #fff6e6; text-shadow: 0 0 10px rgba(255, 226, 170, 0.95), 0 0 2px #000, 0 1px 2px #000; }
.ab-call.k-return > .t { color: #ffd98a; font-size: clamp(16px, 1.3vw, 22px); text-shadow: 0 0 12px rgba(255, 196, 90, 1), 0 0 24px rgba(255, 150, 40, 0.6), 0 0 2px #000; }
.ab-call.k-danger > .t { color: #ffd6c8; font-size: clamp(15px, 1.2vw, 20px); text-shadow: 0 0 12px rgba(255, 96, 40, 1), 0 0 24px rgba(255, 60, 20, 0.6), 0 0 2px #000; }
.ab-call.k-deflect > .t { color: #e8f4ff; font-size: clamp(16px, 1.3vw, 22px); text-shadow: 0 0 12px ${rgba(BLUE, 1)}, 0 0 24px ${rgba(BLUE, 0.6)}, 0 0 2px #000; }
.ab-call.k-ghostep > .t { color: ${CYAN}; font-size: clamp(16px, 1.3vw, 22px); font-style: italic; text-shadow: 0 0 12px ${rgba(CYAN, 1)}, -8px 0 10px ${rgba(CYAN, 0.45)}, 0 0 2px #000; }
.ab-call.k-gbreak > .t { color: #ff6a55; text-shadow: 0 0 10px ${rgba(RED, 0.95)}, 0 0 2px #000, 0 1px 2px #000; }
.ab-call.k-block > .t { color: #b9c3d8; font-size: 11px; font-weight: 700; letter-spacing: 0.3em; }
.ab-num > .t { font-size: 12px; color: #f2e9d8; font-variant-numeric: tabular-nums; }
.ab-num.k-heavy > .t { font-size: 14px; color: #ffd08a; }
.ab-num.k-crit > .t { font-size: clamp(15px, 1.2vw, 19px); color: ${CYAN}; text-shadow: 0 0 9px ${rgba(CYAN, 0.95)}, 0 0 2px #000, 0 1px 2px #000; }
/* a flurry's cut counter over its target */
.ab-num.k-count > .t {
  font-size: clamp(22px, 2vw, 34px);
  font-style: italic;
  letter-spacing: 0.04em;
  color: #fff;
  text-shadow: 0 0 12px ${rgba(CYAN, 1)}, 0 0 26px ${rgba(CYAN, 0.6)}, 0 0 2px #000, 0 1px 3px #000;
}

/* ---------- small mid-screen banner (POSTURE BROKEN) ---------- */
.ab-mini {
  position: absolute;
  left: 50%;
  top: 34%;
  display: flex;
  flex-direction: column;
  align-items: center;
  transform: translateX(-50%);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  z-index: 4;
}
.ab-mini.on { visibility: visible; }
.ab-mini .txt {
  display: flex;
  align-items: center;
  gap: 14px;
  font-weight: 700;
  font-size: clamp(15px, 1.4vw, 23px);
  letter-spacing: 0.32em;
  padding-left: 0.32em;
  color: #ffe09a;
  white-space: nowrap;
  text-shadow: 0 0 14px rgba(255, 196, 90, 0.75), 0 1px 3px #000;
}
.ab-mini .txt::before,
.ab-mini .txt::after { content: ''; width: 70px; height: 1px; background: linear-gradient(90deg, rgba(255, 224, 154, 0), rgba(255, 224, 154, 0.85)); }
.ab-mini .txt::after { background: linear-gradient(270deg, rgba(255, 224, 154, 0), rgba(255, 224, 154, 0.85)); }
.ab-mini .sub { margin-top: 4px; font-size: 10px; letter-spacing: 0.3em; color: #d7c08a; text-shadow: 0 1px 2px #000; }
.ab-reticle > span {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin: -10px 0 0 -10px;
  font-size: 15px;
  line-height: 1;
  color: #ffd2a8;
  text-shadow: 0 0 4px rgba(255, 138, 61, 0.7), 0 0 2px #000;
  /* centred by the negative margin; the base tag translate must not leak into the spin keyframes */
  transform: none;
  animation: ab-spin 5s linear infinite;
}
/* (its opacity is written by ui/nameTags.js: shown faintly when the lock is taken, then gone) */
.ab-reticle { opacity: 0; }
@keyframes ab-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

/* ---------- centre banners ---------- */
.ab-banner {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  opacity: 0;
  visibility: hidden;
  z-index: 5;
}
.ab-banner .band {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 160px;
  transform: translateY(-50%);
  background: linear-gradient(180deg, rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.74) 30%, rgba(0, 0, 0, 0.74) 70%, rgba(0, 0, 0, 0));
}
.ab-banner .txt {
  position: relative;
  display: flex;
  align-items: center;
  gap: 22px;
  white-space: nowrap;
  will-change: transform;
}
/* the big words are block letters built from characters (ui/blockText.js; ui/banner.js sizes them
   to the screen); the plain text stays in the DOM, unseen */
.ab-banner .txt .t { display: none; }
.ab-banner .blk {
  margin: 0;
  font-family: 'Cascadia Mono', Consolas, Menlo, 'DejaVu Sans Mono', 'Liberation Mono', monospace;
  font-weight: 400;
  line-height: 1.04;
  letter-spacing: 0;
  white-space: pre;
}
.ab-banner .sub {
  position: absolute;
  left: 0;
  right: 0;
  text-align: center;
  top: 50%;
  margin-top: 54px;
  font-size: 12px;
  letter-spacing: 0.32em;
  color: #b9b2a6;
  white-space: nowrap;
}
.ab-banner .sub.blink { animation: ab-blink 1.8s ease-in-out infinite; }
/* the death screen's recap: the killing move, then what struck him; small lines under the hint */
.ab-banner .recap {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  margin-top: 88px;
  display: none;
  text-align: center;
  font-family: 'Cascadia Mono', Consolas, Menlo, 'DejaVu Sans Mono', 'Liberation Mono', monospace;
  font-size: 11px;
  line-height: 17px;
  letter-spacing: 0.08em;
  color: #8f897e;
  white-space: nowrap;
  text-shadow: 0 0 6px #000, 0 0 2px #000;
}
.ab-banner .recap.on { display: block; }
.ab-banner .recap .first { color: #d9a39d; letter-spacing: 0.22em; margin-bottom: 5px; }
.ab-banner.k-death .txt {
  color: #b3261e;
  text-shadow: 0 0 26px rgba(130, 10, 6, 0.55);
}
.ab-banner.k-victory .txt {
  color: var(--ab-gold);
  text-shadow: 0 0 22px rgba(216, 184, 106, 0.35);
}
.ab-banner.k-bonfire .txt {
  color: #ffc27a;
  text-shadow: 0 0 20px rgba(255, 138, 61, 0.5);
}
/* a phase call comes in the middle of a fight: small, and above the fighters, not on them */
.ab-banner.k-phase { top: 21%; }
.ab-banner.k-phase .band { display: none; }
.ab-banner.k-phase .txt {
  color: var(--ab-ember);
  text-shadow: 0 0 12px rgba(255, 90, 20, 0.6);
}
.ab-banner.k-area { top: 27%; }
.ab-banner.k-area .band { display: none; }
.ab-banner.k-area .txt {
  color: #ece5d6;
  text-shadow: 0 0 10px rgba(0, 0, 0, 0.9), 0 1px 2px #000;
}
.ab-banner.k-area .sub { margin-top: 26px; font-size: 11px; color: #9a9384; }

/* ---------- victory record ---------- */
.ab-stats {
  position: absolute;
  left: 50%;
  top: calc(50% + 84px);
  width: 300px;
  padding: 9px 14px 10px;
  transform: translateX(-50%);
  opacity: 0;
  transition: opacity 1.2s ease;
  z-index: 6;
}
.ab-stats.on { opacity: 1; }
.ab-stats-title { text-align: center; font-size: 10px; letter-spacing: 0.3em; color: var(--ab-gold); margin-bottom: 6px; }
.ab-stats .row { display: flex; justify-content: space-between; font-size: 11px; line-height: 17px; }
.ab-stats .row .k { color: var(--ab-dim); }
.ab-stats .row .v { color: #eef1f8; font-variant-numeric: tabular-nums; }

/* ---------- help + hint ---------- */
.ab-help {
  position: absolute;
  right: 14px;
  top: 262px;
  width: 252px;
  padding: 8px 12px 10px;
  opacity: 0;
  transform: translateX(10px);
  transition: opacity 0.2s ease, transform 0.2s ease;
  z-index: 10; /* above the title overlay and the pause dimmer (H works on every screen) */
}
.ab-help.on { opacity: 1; transform: none; }
.ab-help-title { display: flex; justify-content: space-between; font-size: 10px; letter-spacing: 0.2em; color: var(--ab-dim); margin-bottom: 7px; }
.ab-hint { position: absolute; right: 14px; bottom: 12px; font-size: 10px; color: var(--ab-faint); z-index: 2; }
.ab-hint .ab-key { color: var(--ab-dim); border-color: rgba(207, 214, 230, 0.2); }
.ab-ctrls { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; text-align: left; font-size: 10.5px; }
.ab-ctrls .k { text-align: right; white-space: nowrap; }
.ab-ctrls .a { color: var(--ab-dim); line-height: 15px; }
.ab-help-sub { margin: 9px 0 3px; font-size: 10px; letter-spacing: 0.2em; color: var(--ab-dim); }
.ab-legend { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px 14px; margin-top: 8px; font-size: 10.5px; color: var(--ab-dim); }
.ab-help .ab-legend { justify-content: flex-start; margin-top: 2px; }
.ab-legend .it { white-space: nowrap; }
.ab-legend b { font-weight: 800; }
.ab-legend .n b { color: #ffffff; text-shadow: 0 0 5px ${rgba(WHITE, 0.9)}, 0 0 10px ${rgba(WHITE, 0.5)}; }
.ab-legend .r b { color: ${RED}; text-shadow: 0 0 6px ${rgba(RED, 0.8)}; }
.ab-legend.title { margin-top: 12px; font-size: 11px; text-shadow: 0 1px 2px #000; }
.ab-legend .hint { color: ${CYAN}; opacity: 0.8; }

/* ---------- title ---------- */
.ab-title {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding-top: 15vh;
  background:
    radial-gradient(ellipse 72% 58% at 50% 58%, rgba(3, 5, 9, 0.2), rgba(3, 5, 9, 0.84) 82%),
    linear-gradient(180deg, rgba(3, 5, 9, 0.5), rgba(3, 5, 9, 0) 28%, rgba(3, 5, 9, 0) 58%, rgba(3, 5, 9, 0.88));
  transition: opacity 1.1s ease;
  z-index: 8;
}
.ab-title.off { opacity: 0; }
.ab-title.gone { display: none; }
.ab-logo {
  margin: 0;
  font-family: 'Cascadia Mono', Consolas, Menlo, 'DejaVu Sans Mono', 'Liberation Mono', monospace;
  font-size: clamp(11px, 1.55vw, 24px);
  line-height: 1.04;
  letter-spacing: 0;
  white-space: pre;
  background: linear-gradient(180deg, #f6f1e7 0%, #ddd6c6 38%, #ff9a4a 74%, #a3231a 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 0 16px rgba(255, 120, 40, 0.28));
}
.ab-title-rule {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 14px;
  color: var(--ab-ember);
  font-size: 10px;
}
.ab-title-rule::before,
.ab-title-rule::after { content: ''; width: 120px; height: 1px; background: linear-gradient(90deg, rgba(207, 214, 230, 0), rgba(207, 214, 230, 0.45)); }
.ab-title-rule::after { background: linear-gradient(270deg, rgba(207, 214, 230, 0), rgba(207, 214, 230, 0.45)); }
.ab-title-sub { margin-top: 12px; font-size: 12px; letter-spacing: 0.28em; color: #d9dfec; text-shadow: 0 1px 3px #000; }
/* the stage picker (levels/index.js): the current stage lit, another one reloads into it */
.ab-stage { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 16px; pointer-events: auto; }
.ab-stage .ab-btn { display: inline-flex; justify-content: center; width: auto; min-height: 0; margin: 0; font-size: 10.5px; letter-spacing: 0.16em; padding: 6px 12px; color: var(--ab-dim); border-color: rgba(207, 214, 230, 0.18); }
.ab-stage .ab-btn.on { color: #f2e7d2; border-color: var(--ab-ember); text-shadow: 0 0 8px rgba(255, 138, 61, 0.45); cursor: default; }
.ab-press {
  margin-top: 34px;
  font-size: 12px;
  letter-spacing: 0.42em;
  padding-left: 0.42em;
  color: #f2e7d2;
  text-shadow: 0 0 10px rgba(255, 138, 61, 0.4);
  animation: ab-blink 1.8s ease-in-out infinite;
}
.ab-title-ctrl {
  margin-top: 26px;
  max-width: min(780px, 92vw);
  text-align: center;
  font-size: 10.5px;
  line-height: 22px;
  color: var(--ab-dim);
  text-shadow: 0 1px 2px #000;
}
.ab-title-ctrl .item { white-space: nowrap; margin: 0 7px; }
.ab-credit {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 14px;
  text-align: center;
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--ab-faint);
}
@keyframes ab-blink { 0%, 100% { opacity: 0.25; } 50% { opacity: 1; } }

/* ---------- pause ---------- */
.ab-pause {
  position: absolute;
  inset: 0;
  display: none;
  align-items: center;
  justify-content: center;
  background: rgba(2, 3, 6, 0.58);
  z-index: 9;
}
.ab-pause.on { display: flex; }
.ab-pause-panel { width: 360px; padding: 18px 22px 16px; text-align: center; pointer-events: auto; }
.ab-pause-title {
  font-weight: 700;
  font-size: 19px;
  letter-spacing: 0.5em;
  padding-left: 0.5em;
  color: #ebe3d3;
  margin-bottom: 14px;
}
.ab-btn {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  margin: 6px 0;
  padding: 7px 10px;
  font: inherit;
  font-size: 11px;
  letter-spacing: 0.16em;
  color: var(--ab-ink);
  background: rgba(207, 214, 230, 0.04);
  border: 1px solid var(--ab-line);
  cursor: pointer;
  pointer-events: auto;
  outline: none;
}
.ab-btn:hover { color: #fff; border-color: rgba(255, 138, 61, 0.6); background: rgba(255, 138, 61, 0.08); }
.ab-btn.primary { color: #fff; }
/* QUIT TO TITLE asks once more before it leaves the fight */
.ab-btn.confirm { color: #fff; border-color: var(--ab-ember); background: rgba(255, 138, 61, 0.12); }
.ab-btn.confirm .v { color: var(--ab-ember); }
.ab-btn .v { color: var(--ab-gold); }
.ab-sep { height: 1px; margin: 14px 0 12px; background: var(--ab-line); }

/* ---------- gamepad in use (src/ui/gamepad.js adds html.avadra-pad) ---------- */
html:not(.avadra-pad) .pad-only { display: none !important; }
html.avadra-pad .kb-only, html.avadra-pad .tp-only { display: none !important; }
.ab-touch:not(.ab-pad) .ab-nontouch { display: none !important; }
.ab-btn.pad-focus { color: #fff; border-color: var(--ab-ember); background: rgba(255, 138, 61, 0.12); box-shadow: 0 0 0 1px rgba(255, 138, 61, 0.35); }
.ab-stage .ab-btn.pad-focus { color: #f2e7d2; border-color: var(--ab-ember); }

/* ---------- the CONTROLS (remap) panel: src/ui/remap.js ---------- */
.ab-pause.remap .ab-pause-panel { display: none; }
.ab-remap { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; background: rgba(2, 3, 6, 0.58); z-index: 10; }
.ab-remap.on { display: flex; }
.ab-remap-panel { width: 400px; max-height: calc(100% - 24px); overflow-y: auto; padding: 18px 22px 14px; text-align: center; pointer-events: auto; }
.ab-remap-tabs { display: flex; gap: 8px; margin-bottom: 8px; }
.ab-remap-tabs .ab-btn { justify-content: center; margin: 0; color: var(--ab-dim); }
.ab-remap-tabs .ab-btn.on { color: #fff; border-color: var(--ab-ember); }
.ab-remap-list .ab-btn { margin: 3px 0; padding: 5px 10px; font-size: 10.5px; }
.ab-remap-list .ab-btn .n { color: var(--ab-dim); }
.ab-remap-list .ab-btn .v { color: var(--ab-gold); letter-spacing: 0.08em; }
.ab-remap-list .ab-btn.wait { border-color: var(--ab-ember); background: rgba(255, 138, 61, 0.1); }
.ab-remap-list .ab-btn.wait .v { color: #fff; animation: ab-blink 1.2s ease-in-out infinite; }
.ab-remap-hint { margin: 8px 0 4px; min-height: 14px; font-size: 10px; color: var(--ab-faint); letter-spacing: 0.06em; }
.ab-remap-hint.warn { color: var(--ab-ember); }
.ab-remap-foot { display: flex; gap: 8px; }
.ab-remap-foot .ab-btn { justify-content: center; margin: 4px 0 0; }
.ab-remap-foot .ab-btn.dim { opacity: 0.45; }

/* ---------- WHAT'S NEW: src/ui/changelogPanel.js (title + pause menu) ---------- */
.ab-pause.news .ab-pause-panel { display: none; }
.ab-news { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; background: rgba(2, 3, 6, 0.72); z-index: 45; pointer-events: auto; } /* over the touch controls' pause peek (z 40) */
.ab-news.on { display: flex; }
.ab-news-panel { width: min(560px, calc(100% - 24px)); max-height: calc(100% - 24px); display: flex; flex-direction: column; padding: 16px 20px 12px; pointer-events: auto; background: rgba(6, 9, 14, 0.9); }
.ab-news-head { text-align: center; }
.ab-news-head .ab-pause-title { margin-bottom: 2px; }
.ab-news-ver { font-size: 10px; letter-spacing: 0.2em; color: var(--ab-faint); margin-bottom: 10px; }
.ab-news-list { scrollbar-width: thin; scrollbar-color: rgba(207, 214, 230, 0.25) transparent; flex: 1 1 auto; min-height: 0; overflow-y: auto; text-align: left; padding-right: 6px; touch-action: pan-y; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
.ab-news-rel { margin-bottom: 14px; }
.ab-news-relhead { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid var(--ab-line); padding-bottom: 3px; margin-bottom: 6px; }
.ab-news-relhead .v { color: var(--ab-ember); font-weight: 700; letter-spacing: 0.22em; }
.ab-news-relhead .d { color: var(--ab-faint); font-size: 10px; letter-spacing: 0.1em; }
.ab-news-sum { color: var(--ab-dim); font-size: 10.5px; margin-bottom: 8px; }
.ab-news-entry { margin: 0 0 9px; padding-left: 8px; border-left: 1px solid rgba(207, 214, 230, 0.1); }
.ab-news-entry.unseen { border-left-color: var(--ab-ember); }
.ab-news-title { display: flex; gap: 8px; align-items: baseline; color: #ebe3d3; font-size: 11px; letter-spacing: 0.04em; }
.ab-news-title .n { flex: 1 1 auto; }
.ab-news-title .d { color: var(--ab-faint); font-size: 10px; white-space: nowrap; }
.ab-news-title .new { display: none; color: #0b0d12; background: var(--ab-ember); font-size: 9px; font-weight: 700; letter-spacing: 0.12em; padding: 0 4px; }
.ab-news-entry.unseen .ab-news-title .new { display: inline-block; }
.ab-news-notes { margin: 3px 0 0; padding: 0; list-style: none; color: var(--ab-dim); font-size: 10.5px; line-height: 1.45; }
.ab-news-notes li { position: relative; padding-left: 12px; }
.ab-news-notes li::before { content: '-'; position: absolute; left: 0; color: var(--ab-faint); }
.ab-news-foot { display: flex; margin-top: 8px; }
.ab-news-foot .ab-btn { justify-content: center; margin: 0; }
/* the title's WHAT'S NEW button and the badges that count the unread entries */
.ab-news-row { position: absolute; top: 14px; right: 16px; margin: 0; } /* a corner: the title's column stays as it was */
.ab-touch .ab-news-row { top: max(8px, env(safe-area-inset-top)); right: max(10px, env(safe-area-inset-right)); }
.ab-touch .ab-news-row .ab-btn { min-height: 32px; }
.ab-news-btn { gap: 8px; }
.ab-news-badge { display: none; color: #0b0d12; background: var(--ab-ember); font-size: 9px; font-weight: 700; letter-spacing: 0.12em; padding: 0 5px; }
.ab-news-badge.on { display: inline-block; animation: ab-blink 1.8s ease-in-out infinite; }
.ab-btn.has-new .v { color: var(--ab-ember); }

/* ---------- touch devices (src/ui/touch.js adds .ab-touch; desktop never gets it) ---------- */
.ab-root:not(.ab-touch) .tp-only { display: none !important; }
.ab-touch .kb-only { display: none !important; }
.ab-touch .ab-log, .ab-touch .ab-help { display: none; }
/* the interaction prompt is a tap target ("[E] Rest" → TAP › Rest at bonfire) */
.ab-touch .ab-prompt { bottom: var(--tc-prompt-bottom, 46px); z-index: 7; padding: 9px 16px; border-color: rgba(255, 138, 61, 0.55); }
.ab-touch .ab-prompt.on { pointer-events: auto; touch-action: none; }
.ab-touch .ab-prompt .ab-key { display: none; }
.ab-touch .ab-prompt::before { content: 'TAP \\203A  '; color: var(--ab-ember); letter-spacing: 0.14em; }
.ab-touch .ab-pause-panel { max-height: calc(100% - 16px); overflow-y: auto; touch-action: pan-y; overscroll-behavior: contain; }
.ab-touch .ab-btn { min-height: 38px; }
/* phones in landscape (~360-430 px tall): scale the panels down, keep the thumbs' corners free */
@media (max-height: 560px) {
  .ab-touch { font-size: 10px; }
  .ab-touch .ab-pf { left: 8px; top: 6px; font-size: 10px; }
  .ab-touch .ab-boss { top: 6px; font-size: 10px; }
  .ab-touch .ab-banner .band { height: 112px; }
  .ab-touch .ab-banner .sub { margin-top: 40px; font-size: 10px; }
  .ab-touch .ab-banner.k-area { top: 22%; }
  .ab-touch .ab-banner.k-area .sub { margin-top: 20px; }
  .ab-touch .ab-banner.k-victory { top: 24%; }
  .ab-touch .ab-stats { top: calc(24% + 44px); padding: 6px 12px 7px; }
  .ab-touch .ab-stats .row { line-height: 15px; font-size: 10px; }
  .ab-touch[data-state='victory'] .ab-prompt { bottom: 10px; }
  .ab-touch .ab-mini { top: 22%; }
  .ab-touch .ab-title { padding-top: 0; }
  .ab-touch .ab-logo { font-size: clamp(8px, 1.45vw, 15px); }
  .ab-touch .ab-title-rule { margin-top: 8px; }
  .ab-touch .ab-title-sub { margin-top: 6px; font-size: 10px; }
  .ab-touch .ab-press { margin-top: 16px; }
  .ab-touch .ab-title-ctrl { margin-top: 10px; font-size: 9.5px; line-height: 17px; }
  .ab-touch .ab-legend.title { margin-top: 6px; font-size: 9.5px; }
  .ab-touch .ab-credit { bottom: 5px; font-size: 9px; }
  /* above the floating LAB toggle (bottom centre, 36 px) when the Lab is in the page */
  .ab-touch .ab-pause { align-items: flex-start; padding-top: 6px; }
  .ab-touch .ab-pause-panel { width: min(420px, 92vw); max-height: calc(100% - 54px); padding: 10px 16px 12px; }
  .ab-touch .ab-pause-title { font-size: 16px; margin-bottom: 6px; }
  .ab-touch .ab-btn { margin: 5px 0; padding: 0 10px; }
  .ab-touch .ab-sep { margin: 9px 0 8px; }
  .ab-touch .ab-ctrls { font-size: 10px; }
}
/* phones, either way up: the minimap is smaller and fainter still */
@media (max-height: 560px), (max-width: 560px) {
  .ab-touch .ab-map { right: 6px; top: 6px; opacity: 0.5; }
  .ab-touch .ab-map canvas { width: 40px; height: 40px; }
  .ab-touch .ab-map-line.fps { font-size: 8px; margin-top: 1px; }
}
/* a phone held upright (~360-430 px wide): the frame and the boss bar at the top, the prompt and
   the banners above the thumbs, the menus as wide as the screen */
@media (max-width: 560px) and (orientation: portrait) {
  .ab-touch { font-size: 10px; }
  .ab-touch .ab-pf { left: 6px; top: 6px; font-size: 10px; }
  .ab-touch .ab-boss { top: 78px; font-size: 10px; }
  .ab-touch .ab-boss-name { letter-spacing: 0.16em; }
  .ab-touch .ab-prompt { bottom: 47%; }
  .ab-touch .ab-banner .band { height: 112px; }
  .ab-touch .ab-banner .sub { margin-top: 40px; font-size: 10px; }
  .ab-touch .ab-banner.k-area { top: 24%; }
  .ab-touch .ab-banner.k-area .sub { margin-top: 20px; }
  .ab-touch .ab-banner.k-victory { top: 18%; }
  .ab-touch .ab-banner .sub { white-space: normal; padding: 0 14px; line-height: 1.5; }
  .ab-touch .ab-stats { top: calc(18% + 44px); padding: 6px 12px 7px; max-width: 92vw; }
  .ab-touch .ab-stats .row { line-height: 15px; font-size: 10px; }
  .ab-touch .ab-mini { top: 24%; }
  .ab-touch .ab-logo { font-size: clamp(5px, 2.5vw, 12px); }
  .ab-touch .ab-title-sub { font-size: 10px; }
  .ab-touch .ab-title-ctrl { font-size: 9.5px; line-height: 17px; max-width: 94vw; }
  .ab-touch .ab-legend.title { font-size: 9.5px; max-width: 94vw; }
  .ab-touch .ab-credit { bottom: 5px; font-size: 9px; }
  /* the menu keeps to the upper part: the pad shows below it while PAD POSITION / PAD SIZE are stepped */
  .ab-touch .ab-pause { align-items: flex-start; padding-top: 50px; }
  .ab-touch .ab-pause-panel { width: 94vw; max-height: 50%; padding: 10px 14px 12px; }
  .ab-touch .ab-pause-title { font-size: 16px; margin-bottom: 6px; }
  .ab-touch .ab-btn { margin: 5px 0; padding: 0 10px; }
  .ab-touch .ab-ctrls { font-size: 10px; }
}

/* ---------- Account / Player Profile: src/ui/accountPanel.js ---------- */
.ab-pause.acct .ab-pause-panel { display: none; }
.ab-account-row { position: absolute; top: 14px; left: 16px; margin: 0; }
.ab-touch .ab-account-row { top: max(8px, env(safe-area-inset-top)); left: max(10px, env(safe-area-inset-left)); }
.ab-touch .ab-account-row .ab-btn { min-height: 32px; }
.ab-account-btn { gap: 8px; }
.ab-account-tag { color: var(--ab-ember); font-weight: 700; letter-spacing: 0.14em; }
.ab-account-name { color: #f2e7d2; letter-spacing: 0.08em; }

.ab-acct-backdrop {
  position: fixed; inset: 0; z-index: 65; display: none;
  align-items: center; justify-content: center;
  background: rgba(4, 6, 11, 0.78); backdrop-filter: blur(4px);
  pointer-events: auto; font-family: var(--ab-mono);
  padding: 16px; box-sizing: border-box;
}
.ab-acct-backdrop.on { display: flex; }
.ab-acct-modal {
  width: min(520px, 100%); max-height: calc(100vh - 32px); overflow-y: auto;
  padding: 20px 22px 18px;
  border: 1px solid rgba(207, 214, 230, 0.22);
  background: rgba(9, 12, 18, 0.96);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
  color: var(--ab-ink);
  display: flex; flex-direction: column; gap: 16px;
  box-sizing: border-box;
}
.ab-acct-top {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
  padding-bottom: 12px; border-bottom: 1px solid rgba(255, 255, 255, 0.09);
}
.ab-acct-title-group { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.ab-acct-title-line { display: flex; align-items: center; gap: 10px; }
.ab-acct-title { font-size: 15px; font-weight: 700; letter-spacing: 0.28em; color: #f2e7d2; }
.ab-acct-sub { font-size: 10.5px; color: var(--ab-dim); letter-spacing: 0.04em; }
.ab-acct-chip {
  font-size: 9.5px; font-weight: 700; letter-spacing: 0.14em;
  color: var(--ab-ember); border: 1px solid rgba(255, 138, 61, 0.45);
  background: rgba(255, 138, 61, 0.08); padding: 2px 6px; line-height: 1.2;
}
.ab-acct-close,
.ab-acct-modal .ab-btn.ab-acct-close {
  flex: 0 0 30px; width: 30px; height: 30px; min-height: 0; margin: 0; padding: 0;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 18px; line-height: 1; color: var(--ab-dim);
  border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(255, 255, 255, 0.03);
  cursor: pointer;
}
.ab-acct-close:hover { color: #fff; border-color: rgba(255, 138, 61, 0.65); background: rgba(255, 138, 61, 0.12); }

.ab-acct-form { display: flex; flex-direction: column; gap: 16px; }
.ab-acct-section { display: flex; flex-direction: column; gap: 7px; }
.ab-acct-section .lbl { font-size: 10px; font-weight: 700; letter-spacing: 0.18em; color: var(--ab-dim); }
.ab-acct-label-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.ab-acct-count { font-size: 10px; color: var(--ab-faint); letter-spacing: 0.08em; font-variant-numeric: tabular-nums; }
.ab-acct-input {
  width: 100%; height: 38px; box-sizing: border-box;
  padding: 0 12px; font-family: var(--ab-mono); font-size: 13px; letter-spacing: 0.04em;
  color: #f4f6fb; background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(207, 214, 230, 0.24); outline: none;
  transition: border-color 0.15s ease, background 0.15s ease;
}
.ab-acct-input::placeholder { color: var(--ab-faint); }
.ab-acct-input:focus { border-color: #7ff6ff; background: rgba(127, 246, 255, 0.05); }
.ab-acct-hint { font-size: 10px; color: var(--ab-faint); letter-spacing: 0.03em; }

.ab-acct-classes { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.ab-acct-cls-btn,
.ab-acct-modal .ab-btn.ab-acct-cls-btn {
  display: flex; flex-direction: column; align-items: flex-start; justify-content: flex-start; gap: 4px;
  width: 100%; min-height: 0; margin: 0; padding: 10px 12px; text-align: left;
  border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.025);
  color: var(--ab-ink); cursor: pointer; font-family: var(--ab-mono);
  transition: border-color 0.15s ease, background 0.15s ease;
}
.ab-acct-cls-btn:hover { border-color: rgba(255, 138, 61, 0.45); background: rgba(255, 255, 255, 0.05); }
.ab-acct-cls-btn.on { border-color: var(--ab-ember); background: rgba(255, 138, 61, 0.11); }
.ab-acct-cls-btn .head { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 11px; font-weight: 700; letter-spacing: 0.14em; color: #f2e7d2; }
.ab-acct-cls-btn .tag { font-size: 9.5px; color: var(--ab-ember); letter-spacing: 0.12em; }
.ab-acct-cls-btn .desc { font-size: 10px; color: var(--ab-dim); line-height: 1.35; letter-spacing: 0.01em; }

.ab-acct-prefs {
  display: flex; flex-direction: column;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.02);
}
.ab-acct-pref-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 9px 12px; border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}
.ab-acct-pref-row:last-child { border-bottom: none; }
.ab-acct-pref-row .k { font-size: 11px; color: #d8dde8; letter-spacing: 0.04em; white-space: nowrap; }
.ab-acct-seg { display: inline-flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
.ab-acct-seg-btn,
.ab-acct-modal .ab-btn.ab-acct-seg-btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: auto; min-height: 0; margin: 0; padding: 4px 8px;
  font-size: 9.5px; font-weight: 700; letter-spacing: 0.12em; line-height: 1.2;
  color: var(--ab-dim); background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.14); cursor: pointer; white-space: nowrap;
}
.ab-acct-seg-btn:hover { color: #fff; border-color: rgba(255, 255, 255, 0.35); background: rgba(255, 255, 255, 0.07); }
.ab-acct-seg-btn.on { color: #fff; border-color: #7ff6ff; background: rgba(127, 246, 255, 0.12); }

.ab-acct-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding-top: 12px; border-top: 1px solid rgba(255, 255, 255, 0.09);
  flex-wrap: wrap;
}
.ab-acct-status { font-size: 11px; letter-spacing: 0.08em; min-height: 16px; color: var(--ab-dim); }
.ab-acct-status.preview { color: var(--ab-dim); }
.ab-acct-status.ok { color: #7ff6ff; }
.ab-acct-status.err { color: #ff7a70; }
.ab-acct-acts { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.ab-acct-btn,
.ab-acct-modal .ab-btn.ab-acct-btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: auto; min-height: 0; margin: 0; padding: 8px 14px;
  font-family: var(--ab-mono); font-size: 11px; font-weight: 700; letter-spacing: 0.14em;
  color: var(--ab-ink); background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.22); cursor: pointer; white-space: nowrap;
}
.ab-acct-btn:hover { color: #fff; background: rgba(255, 255, 255, 0.08); border-color: rgba(255, 255, 255, 0.42); }
.ab-acct-btn.primary {
  color: #061016; background: #7ff6ff; border-color: #7ff6ff;
}
.ab-acct-btn.primary:hover { background: #a8f9ff; border-color: #a8f9ff; color: #040b10; }

/* ================================================================ Multiplayer Lobby, Chat, Owl Post & Scoreboard */
.ab-mp-entry { margin-top: 8px; }
.ab-mp-entry-btn { letter-spacing: 0.2em; border-color: rgba(127,246,255,0.45) !important; color: #7ff6ff !important; }
.ab-mp-entry-btn:hover { background: rgba(127,246,255,0.12) !important; }

.ab-mp-backdrop {
  position: fixed; inset: 0; z-index: 60; display: none;
  align-items: center; justify-content: center;
  background: rgba(4,6,11,0.78); backdrop-filter: blur(4px);
  pointer-events: auto; font-family: var(--ab-mono);
  padding: 16px; box-sizing: border-box;
}
.ab-mp-backdrop.on { display: flex; }

.ab-mp-modal {
  width: min(620px, 100%); max-height: calc(100vh - 32px); overflow-y: auto;
  padding: 18px 22px; border: 1px solid rgba(207,214,230,0.22);
  background: rgba(9,12,18,0.96); box-shadow: 0 24px 64px rgba(0,0,0,0.65);
  color: var(--ab-ink); display: flex; flex-direction: column; gap: 14px;
  box-sizing: border-box;
}
/* Override global .ab-btn full-width rule inside all multiplayer controls */
.ab-mp-wrap .ab-btn {
  width: auto; min-height: 0; margin: 0; display: inline-flex; justify-content: center; align-items: center; white-space: nowrap;
}
.ab-mp-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; border-bottom: 1px solid rgba(255,255,255,0.09); padding-bottom: 10px; }
.ab-mp-title-wrap { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-width: 0; }
.ab-mp-title { font-size: 14px; font-weight: 700; letter-spacing: 0.26em; color: #f2e7d2; }
.ab-mp-status { font-size: 9.5px; font-weight: 700; letter-spacing: 0.14em; color: var(--ab-dim); border: 1px solid rgba(255,255,255,0.14); padding: 2px 7px; white-space: nowrap; }
.ab-mp-status.ok { color: #7ff6ff; border-color: rgba(127,246,255,0.45); background: rgba(127,246,255,0.07); }
.ab-mp-status.bad { color: #ff6b63; border-color: rgba(255,107,99,0.45); }
.ab-mp-acct-chip {
  font-size: 9.5px; font-weight: 700; padding: 3px 8px; letter-spacing: 0.12em;
  color: var(--ab-ember); border: 1px solid rgba(255,138,61,0.4); background: rgba(255,138,61,0.06);
}
.ab-mp-close,
.ab-mp-wrap .ab-btn.ab-mp-close {
  flex: 0 0 30px; width: 30px; height: 30px; padding: 0; font-size: 18px; line-height: 1;
  color: var(--ab-dim); border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.03);
}
.ab-mp-close:hover { color: #fff; border-color: rgba(255,138,61,0.65); background: rgba(255,138,61,0.12); }

.ab-mp-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
.ab-mp-tabs .ab-btn { font-size: 10.5px; letter-spacing: 0.14em; padding: 5px 12px; }
.ab-mp-tabs .ab-btn.on { border-color: #7ff6ff; color: #7ff6ff; background: rgba(127,246,255,0.09); }

.ab-mp-body { display: flex; flex-direction: column; gap: 12px; }
.ab-mp-id-row, .ab-mp-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.ab-mp-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.ab-mp-field .lbl, .ab-mp-list-bar .lbl, .ab-mp-stage-code .lbl {
  font-size: 9.5px; font-weight: 700; letter-spacing: 0.18em; color: var(--ab-dim);
}
.ab-mp-input {
  background: rgba(255,255,255,0.045); border: 1px solid rgba(207,214,230,0.22);
  color: #f4f6fb; font-family: var(--ab-mono); font-size: 12.5px;
  padding: 7px 10px; outline: none; width: 100%; box-sizing: border-box;
}
.ab-mp-input:focus { border-color: #7ff6ff; background: rgba(127,246,255,0.05); }
.ab-mp-input.code { letter-spacing: 0.28em; text-transform: uppercase; font-size: 14px; }

.ab-mp-picks { display: flex; flex-wrap: wrap; gap: 5px; }
.ab-mp-picks .ab-btn { font-size: 10px; padding: 4px 9px; letter-spacing: 0.12em; }
.ab-mp-picks .ab-btn.on { border-color: var(--ab-ember); color: var(--ab-ember); background: rgba(255,138,61,0.1); }

.ab-mp-btn {
  padding: 6px 12px; font-size: 11px; letter-spacing: 0.14em;
  border: 1px solid rgba(255,255,255,0.2); background: rgba(255,255,255,0.03);
  color: var(--ab-ink); cursor: pointer; font-family: var(--ab-mono);
}
.ab-mp-btn:hover { background: rgba(255,255,255,0.08); }
.ab-mp-btn.accent { border-color: #7ff6ff; color: #7ff6ff; background: rgba(127,246,255,0.09); }
.ab-mp-btn.accent:hover { background: rgba(127,246,255,0.18); }
.ab-mp-btn.on { border-color: var(--ab-gold); color: var(--ab-gold); }
.ab-mp-btn.lg { padding: 8px 18px; font-size: 11.5px; font-weight: 700; letter-spacing: 0.16em; }
.ab-mp-actions { display: flex; justify-content: flex-end; gap: 8px; padding-top: 4px; }

.ab-mp-err { display: none; font-size: 11px; color: #ff7a70; border: 1px solid rgba(255,122,112,0.4); padding: 6px 10px; background: rgba(179,38,30,0.16); }
.ab-mp-err.on { display: block; }

.ab-mp-list-bar { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.ab-mp-room-list { display: flex; flex-direction: column; gap: 6px; max-height: 220px; overflow-y: auto; }
.ab-mp-room-row {
  display: grid; grid-template-columns: 54px 1fr auto auto auto; gap: 8px; align-items: center;
  padding: 7px 10px; border: 1px solid rgba(255,255,255,0.1); background: rgba(255,255,255,0.025);
  font-size: 11px;
}
.ab-mp-room-row .code { color: var(--ab-gold); letter-spacing: 0.18em; font-weight: bold; }
.ab-mp-room-row .meta, .ab-mp-room-row .cnt { color: var(--ab-dim); font-size: 10px; }
.ab-mp-empty { color: var(--ab-dim); font-size: 11px; padding: 14px 4px; text-align: center; }

.ab-mp-stage-head {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 10px 12px; border: 1px solid rgba(216,184,106,0.35); background: rgba(216,184,106,0.06);
}
.ab-mp-stage-code { display: flex; flex-direction: column; gap: 2px; }
.ab-mp-stage-code .big-code { font-size: 20px; font-weight: 700; letter-spacing: 0.28em; color: var(--ab-gold); }
.ab-mp-stage-head .meta { font-size: 11px; color: var(--ab-dim); letter-spacing: 0.14em; }

.ab-mp-roster { display: flex; flex-direction: column; gap: 4px; }
.ab-mp-roster-row {
  display: grid; grid-template-columns: 44px 1fr auto 52px; gap: 8px; align-items: center;
  padding: 6px 10px; border: 1px solid rgba(255,255,255,0.08); font-size: 11px;
}
.ab-mp-roster-row.me { border-color: rgba(127,246,255,0.35); background: rgba(127,246,255,0.05); }
.ab-mp-roster-row .cls { font-size: 9.5px; color: var(--ab-ember); letter-spacing: 0.12em; }
.ab-mp-roster-row .rdy { font-size: 9.5px; color: #7ff6ff; letter-spacing: 0.12em; }
.ab-mp-roster-row .ping { font-size: 10px; color: var(--ab-dim); text-align: right; }

.ab-mp-foot { border-top: 1px solid rgba(255,255,255,0.08); padding-top: 8px; display: flex; flex-direction: column; gap: 8px; }
.ab-mp-srv-toggle { align-self: flex-start; font-size: 9.5px; padding: 3px 8px; color: var(--ab-dim); border-color: rgba(255,255,255,0.12); }
.ab-mp-srv-row { display: none; gap: 6px; align-items: center; }
.ab-mp-srv-row.on { display: flex; }

/* In-game MP HUD */
.ab-mp-ingame { display: none; pointer-events: none; position: fixed; inset: 0; z-index: 35; font-family: var(--ab-mono); }
.ab-mp-ingame.on { display: block; }

.ab-mp-strip {
  position: fixed; top: 10px; right: 14px; display: flex; gap: 6px; align-items: center;
  pointer-events: auto;
}
.ab-mp-code-chip {
  font-size: 10px; letter-spacing: 0.16em; color: var(--ab-gold);
  border: 1px solid rgba(216,184,106,0.35); background: rgba(10,13,20,0.72); padding: 4px 8px;
}
.ab-mp-chip-btn {
  padding: 4px 8px; font-size: 9.5px; letter-spacing: 0.12em;
  border: 1px solid rgba(255,255,255,0.18); background: rgba(10,13,20,0.72); color: var(--ab-ink);
}
.ab-mp-chip-btn.warn { color: #ff8c82; border-color: rgba(255,140,130,0.35); }

.ab-mp-respawn {
  display: none; position: fixed; top: 22%; left: 50%; transform: translateX(-50%);
  padding: 8px 18px; letter-spacing: 0.22em; font-size: 12px; color: #ff8a3d;
  border: 1px solid rgba(255,138,61,0.5); background: rgba(10,13,20,0.88);
}
.ab-mp-respawn.on { display: block; }

.ab-mp-board {
  display: none; position: fixed; top: 18%; left: 50%; transform: translateX(-50%);
  width: min(440px, 92vw); padding: 12px 14px;
  border: 1px solid var(--ab-line); background: rgba(10,13,20,0.92); color: var(--ab-ink);
}
.ab-mp-board.on { display: block; }
.ab-mp-board-title { font-size: 11px; letter-spacing: 0.2em; color: var(--ab-gold); margin-bottom: 8px; }
.ab-mp-sb-row {
  display: grid; grid-template-columns: 1fr 44px 36px 36px 46px; gap: 6px;
  padding: 4px 6px; font-size: 11px; border-bottom: 1px solid rgba(255,255,255,0.05);
}
.ab-mp-sb-row.head { font-size: 9.5px; color: var(--ab-dim); letter-spacing: 0.14em; }
.ab-mp-sb-row.me { color: #7ff6ff; }
.ab-mp-sb-row .cls { color: var(--ab-ember); font-size: 10px; }

/* Chat bar */
.ab-mp-chat {
  position: fixed; left: 12px; bottom: 14px; width: min(370px, 88vw);
  display: flex; flex-direction: column; gap: 5px;
  transition: opacity 0.45s ease; pointer-events: none;
}
.ab-mp-chat.idle { opacity: 0.28; }
.ab-mp-chat.open { opacity: 1; pointer-events: auto; }
.ab-mp-chat-log { display: flex; flex-direction: column; gap: 2px; font-size: 11px; text-shadow: 0 1px 2px #000; max-height: 110px; overflow-y: auto; }
.ab-mp-chat-line { color: var(--ab-ink); line-height: 1.35; }
.ab-mp-chat-line .who { color: #7ff6ff; }
.ab-mp-chat-line.owl .who, .ab-mp-chat-line.owl-out .who { color: var(--ab-gold); }
.ab-mp-chat-line .dist { color: var(--ab-dim); font-size: 10px; }
.ab-mp-chat-to { display: none; gap: 4px; flex-wrap: wrap; }
.ab-mp-chat.open .ab-mp-chat-to { display: flex; }
.ab-mp-chat-to .ab-btn { font-size: 9.5px; padding: 2px 6px; }
.ab-mp-chat-to .ab-btn.on { border-color: var(--ab-gold); color: var(--ab-gold); }
.ab-mp-chat-form { display: none; gap: 6px; }
.ab-mp-chat.open .ab-mp-chat-form { display: flex; }

/* Owl Post parchment letter notification */
.ab-owl-stack {
  position: fixed; top: 54px; right: 14px; width: min(300px, 88vw);
  display: flex; flex-direction: column; gap: 8px; pointer-events: auto;
}
.ab-owl-letter {
  padding: 10px 12px; border: 1px solid rgba(216,184,106,0.58);
  background: rgba(24,18,12,0.93); color: #efe4c8;
  box-shadow: 0 6px 20px rgba(0,0,0,0.55);
}
.ab-owl-head { display: flex; justify-content: space-between; font-size: 9.5px; letter-spacing: 0.16em; margin-bottom: 4px; }
.ab-owl-head .seal { color: #ff8a3d; }
.ab-owl-head .dist { color: var(--ab-gold); }
.ab-owl-from { font-size: 11px; color: var(--ab-gold); margin-bottom: 5px; }
.ab-owl-body { font-size: 11.5px; line-height: 1.45; color: #f6eed8; white-space: pre-wrap; margin-bottom: 8px; }
.ab-owl-actions { display: flex; gap: 6px; justify-content: flex-end; }

/* Remote player tags + HP bar + speech */
.ab-tag-remote { display: flex; flex-direction: column; align-items: center; gap: 2px; color: #7ff6ff; }
.ab-tag-remote.dead { opacity: 0.35; }
.ab-tag-hp { width: 46px; height: 3px; background: rgba(255,255,255,0.16); overflow: hidden; }
.ab-tag-hp .fill { height: 100%; background: #ff8a3d; transition: width 0.12s linear; }
.ab-tag-speech {
  display: none; font-size: 10px; max-width: 190px; padding: 2px 6px;
  border: 1px solid rgba(127,246,255,0.3); background: rgba(10,13,20,0.86);
  color: var(--ab-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.ab-tag-speech.on { display: block; }

@media (max-width: 600px) {
  .ab-acct-classes, .ab-mp-id-row, .ab-mp-grid2 { grid-template-columns: 1fr; }
  .ab-acct-pref-row { flex-direction: column; align-items: flex-start; gap: 7px; }
  .ab-acct-seg { justify-content: flex-start; }
  .ab-mp-room-row { grid-template-columns: 48px 1fr auto; }
  .ab-mp-room-row .meta { display: none; }
  .ab-mp-strip { top: 6px; right: 6px; gap: 4px; }
  .ab-mp-chip-btn { font-size: 8.5px; padding: 2px 5px; }
}

/* ---------- Dense JS hairline HUD, Quest Rail, Corner Chips & 3D Glyph Inspector ---------- */
.ab-pf-head, .ab-map-n, .ab-map-players, .ab-quests { display: none; }
.ab-map-head, .ab-map-foot { display: flex; justify-content: space-between; align-items: center; }

.ab-chips {
  position: absolute;
  right: 14px;
  bottom: 12px;
  display: flex;
  gap: 5px;
  pointer-events: auto;
  z-index: 6;
}
.ab-chip {
  padding: 3px 7px;
  font-family: var(--ab-mono);
  font-size: 9.5px;
  letter-spacing: 0.12em;
  border: 1px solid rgba(207, 214, 230, 0.24);
  background: rgba(4, 6, 10, 0.86);
  color: #aeb8cc;
  cursor: pointer;
}
.ab-chip:hover { color: #eef2fa; border-color: rgba(207, 214, 230, 0.56); }
.ab-chip.on { color: #e8ecf5; border-color: rgba(255, 138, 61, 0.55); }

/* Dense JS mode: hairline #04060a panels matching reference dark-fantasy glyph RPG UI */
.ab-root[data-render='dense'] .ab-pf {
  left: 12px;
  top: 10px;
  padding: 7px 9px 6px;
  background: rgba(4, 6, 10, 0.90);
  border: 1px solid rgba(207, 214, 230, 0.30);
  font-size: 11px;
  text-shadow: none;
  min-width: 210px;
}
.ab-root[data-render='dense'] .ab-pf-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 4px;
  padding-bottom: 3px;
  border-bottom: 1px solid rgba(207, 214, 230, 0.14);
}
.ab-root[data-render='dense'] .ab-pf-head .nm {
  color: #f0f4fb;
  font-weight: 700;
  font-size: 11px;
  letter-spacing: 0.04em;
}
.ab-root[data-render='dense'] .ab-pf-head .cl {
  color: #ff9c54;
  font-size: 9px;
  letter-spacing: 0.14em;
}
.ab-root[data-render='dense'] .ab-row .lbl { font-size: 9.5px; color: #8c96ab; }
.ab-root[data-render='dense'] .ab-row .val { font-size: 10px; color: #e4eaf5; }
.ab-root[data-render='dense'] .ab-gbar:not(.post)::before,
.ab-root[data-render='dense'] .ab-gbar:not(.post)::after { content: ''; }
.ab-root[data-render='dense'] .ab-pf-foot { margin-top: 3px; font-size: 10px; }

/* Square hairline minimap (top-right) */
.ab-root[data-render='dense'] .ab-map {
  right: 12px;
  top: 10px;
  width: 174px;
  padding: 0;
  background: rgba(4, 6, 10, 0.92);
  border: 1px solid rgba(207, 214, 230, 0.34);
  opacity: 1;
}
.ab-root[data-render='dense'] .ab-map-head {
  padding: 3px 6px;
  border-bottom: 1px solid rgba(207, 214, 230, 0.18);
  font-size: 10px;
  color: #e6ecf6;
}
.ab-root[data-render='dense'] .ab-map-zone { display: block; font-size: 10px; letter-spacing: 0.04em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ab-root[data-render='dense'] .ab-map-n { display: block; font-size: 9.5px; font-weight: 700; color: #f2f5fb; }
.ab-root[data-render='dense'] .ab-map canvas { width: 172px; height: 152px; margin: 0; }
.ab-root[data-render='dense'] .ab-map-foot {
  padding: 2px 6px 3px;
  border-top: 1px solid rgba(207, 214, 230, 0.18);
  font-size: 9px;
  color: #9ba6bc;
}
.ab-root[data-render='dense'] .ab-map-line:not(.fps) { display: block; margin: 0; font-size: 9px; color: #9ba6bc; }
.ab-root[data-render='dense'] .ab-map-players { display: block; font-size: 9px; color: #cfd6e6; font-variant-numeric: tabular-nums; }
.ab-root[data-render='dense'] .ab-map-line.fps { position: absolute; left: 0; top: 100%; margin-top: 2px; font-size: 8.5px; }

/* Hairline QUESTS rail directly under the square minimap */
.ab-root[data-render='dense'] .ab-quests {
  display: block;
  position: absolute;
  right: 12px;
  top: 204px;
  width: 174px;
  background: rgba(4, 6, 10, 0.90);
  border: 1px solid rgba(207, 214, 230, 0.30);
  font-size: 9.5px;
  line-height: 1.35;
  z-index: 2;
}
.ab-quests-head {
  display: flex;
  justify-content: space-between;
  padding: 3px 6px;
  border-bottom: 1px solid rgba(207, 214, 230, 0.18);
  color: #e6ecf6;
  font-weight: 700;
  letter-spacing: 0.12em;
  font-size: 9px;
}
.ab-quests-head .cnt { color: #7ff6ff; font-weight: 400; letter-spacing: 0.04em; }
.ab-quests-body { padding: 5px 6px 6px; display: flex; flex-direction: column; gap: 6px; }
.ab-q-ttl { color: #dfe5f2; font-weight: 700; font-size: 9.5px; margin-bottom: 1px; }
.ab-q-item { display: flex; gap: 5px; color: #b9c3d8; font-size: 9px; }
.ab-q-item .mk { width: 8px; flex: none; text-align: center; color: #7c879e; }
.ab-q-item.done { color: #6f7a90; }
.ab-q-item.done .mk { color: #9fd18b; }

/* Hairline bottom-left tabbed chat/log */
.ab-root[data-render='dense'] .ab-log {
  left: 12px;
  bottom: 10px;
  width: min(330px, 44vw);
  background: rgba(4, 6, 10, 0.90);
  border: 1px solid rgba(207, 214, 230, 0.30);
  padding: 0;
}
.ab-root[data-render='dense'] .ab-tabs {
  display: flex;
  border-bottom: 1px solid rgba(207, 214, 230, 0.18);
  gap: 0;
  padding: 0;
}
.ab-root[data-render='dense'] .ab-tab {
  padding: 2px 8px;
  font-size: 9.5px;
  border-right: 1px solid rgba(207, 214, 230, 0.14);
  color: #8b95ab;
}
.ab-root[data-render='dense'] .ab-tab.on {
  color: #f0f4fb;
  background: rgba(207, 214, 230, 0.08);
  border-bottom: none;
}
.ab-root[data-render='dense'] .ab-lines { padding: 4px 7px 5px; font-size: 9.5px; }
.ab-root[data-render='dense'] .ab-ln { animation: none; opacity: 1; color: #cfd6e6; }
.ab-root[data-render='dense'] .ab-ln.ch-system { color: #b8c2d4; }
.ab-root[data-render='dense'] .ab-ln .ts { color: #6f7a8c; }

/* Dense JS boss bar polish */
.ab-root[data-render='dense'] .ab-boss { top: 10px; }
.ab-root[data-render='dense'] .ab-boss-name { font-size: 11px; letter-spacing: 0.16em; }
.ab-root[data-render='dense'] .ab-hint { right: 12px; bottom: 38px; font-size: 9px; opacity: 0.65; }

/* ---------- Toggleable Hairline Inventory [I] & Craft 3D Glyph Turntable [K] ---------- */
.ab-insp-overlay {
  display: none;
  position: absolute;
  inset: 0;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 20px;
  pointer-events: none;
  z-index: 28;
}
.ab-insp-overlay.on { display: flex; }
.ab-insp-card {
  display: none;
  flex-direction: column;
  pointer-events: auto;
  background: rgba(4, 6, 10, 0.95);
  border: 1px solid rgba(207, 214, 230, 0.36);
  color: #e4eaf5;
  font-family: var(--ab-mono);
  font-size: 10.5px;
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.72);
  max-height: calc(100vh - 40px);
  overflow: hidden;
}
.ab-insp-card.on { display: flex; }
.ab-insp-inv { width: min(372px, 92vw); }
.ab-insp-craft { width: min(520px, 94vw); }

.ab-insp-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 5px 8px;
  border-bottom: 1px solid rgba(207, 214, 230, 0.24);
  background: rgba(12, 16, 24, 0.9);
}
.ab-insp-head .ttl { font-weight: 700; font-size: 10.5px; letter-spacing: 0.1em; color: #f4f7fc; }
.ab-insp-close {
  border: 1px solid rgba(207, 214, 230, 0.28);
  background: #05070b;
  color: #cfd6e6;
  font-family: var(--ab-mono);
  font-size: 9.5px;
  padding: 1px 6px;
  cursor: pointer;
}
.ab-insp-close:hover { border-color: #ff8a3d; color: #ff8a3d; }

.ab-insp-equip {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 4px;
  padding: 8px;
  border-bottom: 1px solid rgba(207, 214, 230, 0.16);
}
.ab-eq-slot {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 54px;
  border: 1px solid rgba(207, 214, 230, 0.2);
  background: #030407;
  color: #b7c2d6;
  font-family: var(--ab-mono);
  cursor: pointer;
  padding: 3px;
}
.ab-eq-slot:hover { border-color: rgba(255, 138, 61, 0.7); color: #fff; }
.ab-eq-slot .ico { margin: 0; font-size: 9px; line-height: 1.05; color: #cfd6e6; }
.ab-eq-slot .nm { font-size: 8px; color: #7e899f; margin-top: 2px; text-transform: lowercase; }

.ab-insp-stats {
  padding: 6px 8px;
  white-space: pre-line;
  font-size: 9.5px;
  line-height: 1.45;
  color: #cfd6e6;
  border-bottom: 1px solid rgba(207, 214, 230, 0.16);
}
.ab-insp-mode {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 5px 8px;
  border-bottom: 1px solid rgba(207, 214, 230, 0.16);
}
.ab-insp-mode .lbl { font-size: 9.5px; color: #8b95ab; }
.ab-insp-chip {
  border: 1px solid rgba(207, 214, 230, 0.34);
  background: #05070b;
  color: #f0f4fb;
  font-family: var(--ab-mono);
  font-size: 9px;
  padding: 2px 7px;
  cursor: pointer;
  letter-spacing: 0.08em;
}
.ab-insp-chip:hover { border-color: #ff8a3d; color: #ff8a3d; }

.ab-insp-bagbar, .ab-insp-slots {
  display: flex;
  flex-wrap: wrap;
  gap: 0;
  border-bottom: 1px solid rgba(207, 214, 230, 0.18);
}
.ab-insp-tab {
  border: none;
  border-right: 1px solid rgba(207, 214, 230, 0.16);
  background: transparent;
  color: #8b95ab;
  font-family: var(--ab-mono);
  font-size: 9.5px;
  padding: 4px 9px;
  cursor: pointer;
}
.ab-insp-tab:hover { color: #eef2fa; }
.ab-insp-tab.on { color: #f6f8fd; background: rgba(207, 214, 230, 0.11); }

.ab-insp-bag {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
  padding: 7px 8px;
  max-height: 185px;
  overflow-y: auto;
}
.ab-bag-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 6px 3px;
  border: 1px solid rgba(207, 214, 230, 0.16);
  background: #030407;
  color: #c7d1e2;
  font-family: var(--ab-mono);
  cursor: pointer;
}
.ab-bag-cell:hover { border-color: rgba(207, 214, 230, 0.45); }
.ab-bag-cell.on { border-color: #ff8a3d; color: #fff; background: rgba(255, 138, 61, 0.08); }
.ab-bag-cell .bi { font-size: 13px; line-height: 1.1; }
.ab-bag-cell .bl { font-size: 8.5px; color: #8c96ab; margin-top: 2px; }

.ab-insp-strip { padding: 5px 8px; border-bottom: 1px solid rgba(207, 214, 230, 0.16); }
.ab-insp-cap { font-size: 8.5px; color: #8892a8; margin-bottom: 4px; letter-spacing: 0.06em; }
.ab-insp-runes { display: flex; flex-wrap: wrap; gap: 3px; }
.ab-rune-btn {
  width: 24px;
  height: 22px;
  border: 1px solid rgba(207, 214, 230, 0.22);
  background: #040609;
  font-family: var(--ab-mono);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  padding: 0;
}
.ab-rune-btn:hover { border-color: #f4f7fc; background: rgba(255, 255, 255, 0.06); }

.ab-insp-metals { display: flex; flex-wrap: wrap; gap: 3px; }
.ab-metal-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border: 1px solid rgba(207, 214, 230, 0.18);
  background: #030407;
  color: #cfd6e6;
  font-family: var(--ab-mono);
  font-size: 8.5px;
  padding: 2px 5px;
  cursor: pointer;
}
.ab-metal-btn:hover { border-color: rgba(207, 214, 230, 0.48); }
.ab-metal-btn.on { border-color: #f4f7fc; background: rgba(207, 214, 230, 0.14); color: #fff; }
.ab-metal-btn .mg { font-weight: 700; }

.ab-insp-stage { display: flex; min-height: 280px; border-bottom: 1px solid rgba(207, 214, 230, 0.18); }
.ab-insp-cv {
  display: block;
  width: min(360px, 64vw);
  height: 300px;
  background: #030407;
  cursor: grab;
  flex: 1 1 auto;
}
.ab-insp-cv:active { cursor: grabbing; }
.ab-insp-ench {
  width: 148px;
  flex: none;
  padding: 8px;
  border-left: 1px solid rgba(207, 214, 230, 0.18);
  background: #04060a;
}
.ab-ench-boxes { display: flex; gap: 5px; margin-bottom: 8px; }
.ab-ench-box {
  width: 30px;
  height: 30px;
  border: 1px dashed rgba(207, 214, 230, 0.34);
  background: #020305;
  color: #6b768c;
  font-family: var(--ab-mono);
  font-size: 14px;
  cursor: pointer;
}
.ab-ench-box.fill { border-style: solid; border-color: rgba(207, 214, 230, 0.56); font-weight: 700; }
.ab-ench-meta { white-space: pre-line; font-size: 9px; line-height: 1.5; color: #b5c0d6; }

.ab-insp-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 8px;
  font-size: 8.5px;
  color: #7d879c;
  background: rgba(8, 10, 15, 0.92);
}

/* Mobile responsiveness: hide bulky quest rail on narrow touch screens, keep inspector scrollable */
@media (max-width: 720px) {
  .ab-root[data-render='dense'] .ab-quests { display: none; }
  .ab-root[data-render='dense'] .ab-map { width: 108px; }
  .ab-root[data-render='dense'] .ab-map canvas { width: 106px; height: 92px; }
  .ab-insp-overlay { flex-direction: column; overflow-y: auto; justify-content: flex-start; padding-top: 40px; }
  .ab-insp-stage { flex-direction: column; }
  .ab-insp-cv { width: 100%; height: 220px; }
  .ab-insp-ench { width: 100%; border-left: none; border-top: 1px solid rgba(207, 214, 230, 0.18); }
}
.ab-touch .ab-quests, .ab-touch .ab-chips { display: none; }

/* ---------- Duskmere Vale monochrome hairline portrait, buff pill & collapsible log ---------- */
.ab-root[data-render='dense'] .ab-pf {
  background: rgba(5, 6, 7, 0.88);
  border: 1px solid #3a4042;
  padding: 6px 8px;
}
.ab-pf-wrap { display: flex; align-items: center; gap: 8px; }
.ab-pf-art {
  margin: 0;
  padding: 3px 5px;
  font-family: var(--ab-mono);
  font-size: 9px;
  line-height: 1.05;
  color: #dbe3ec;
  background: #030406;
  border: 1px solid #2b3033;
  display: none;
}
.ab-root[data-render='dense'] .ab-pf-art { display: block; }
.ab-pf-main { display: flex; flex-direction: column; gap: 1px; }
.ab-pf-meta { display: none; font-size: 9.5px; color: #8c96a8; letter-spacing: 0.04em; }
.ab-root[data-render='dense'] .ab-pf-meta { display: block; }
.ab-buff-pill {
  display: none;
  margin-top: 5px;
  padding: 2px 6px;
  font-size: 9.5px;
  color: #f4d38c;
  background: rgba(24, 18, 8, 0.9);
  border: 1px solid rgba(224, 168, 72, 0.52);
  letter-spacing: 0.02em;
}
.ab-buff-pill.on { display: block; }
.ab-tab-min {
  margin-left: auto;
  border: none;
  border-left: 1px solid #2f3437;
  background: transparent;
  color: #9aa4b6;
  font-family: var(--ab-mono);
  font-size: 11px;
  padding: 0 7px;
  cursor: pointer;
}
.ab-tab-min:hover { color: #fff; }
.ab-log.collapsed .ab-lines { display: none; }

/* ================================================================
   Hollow Knight–Inspired Ethereal Dark-Fantasy UI Overhaul
   Luminous ivory serif typography, symmetrical SVG filigree,
   obsidian-emerald glassmorphism, spores & Clean Recording Mode
   ================================================================ */

/* ---- Title Screen ---- */
.ab-title {
  padding-top: 0 !important;
  background:
    radial-gradient(ellipse 68% 56% at 50% 42%, rgba(16, 42, 34, 0.24) 0%, rgba(4, 8, 7, 0.72) 64%, rgba(3, 6, 5, 0.94) 100%),
    linear-gradient(180deg, rgba(4, 8, 7, 0.62) 0%, rgba(4, 8, 7, 0.14) 30%, rgba(4, 8, 7, 0.28) 65%, rgba(3, 6, 5, 0.92) 100%) !important;
  transition: opacity 0.85s cubic-bezier(0.22, 1, 0.36, 1) !important;
}
.ab-hk-atmo {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}
.ab-hk-shafts {
  position: absolute;
  inset: -12% 0 0;
  background:
    linear-gradient(106deg, transparent 18%, rgba(212, 236, 224, 0.045) 26%, transparent 35%),
    linear-gradient(94deg, transparent 44%, rgba(244, 240, 224, 0.055) 50%, transparent 57%),
    linear-gradient(80deg, transparent 64%, rgba(176, 224, 206, 0.04) 72%, transparent 80%);
  opacity: 0.92;
}
.ab-hk-vignette {
  position: absolute;
  inset: 0;
  box-shadow: inset 0 0 140px rgba(2, 5, 4, 0.92);
}
.ab-hk-particles {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.ab-hk-spore {
  position: absolute;
  bottom: -14px;
  border-radius: 50%;
  will-change: transform, opacity;
  animation: ab-hk-rise var(--d, 11s) linear var(--dl, 0s) infinite;
}
.ab-hk-spore.light {
  background: radial-gradient(circle, rgba(248, 245, 232, 0.92), rgba(188, 230, 214, 0.22) 60%, transparent 100%);
  box-shadow: 0 0 6px rgba(220, 244, 232, 0.35);
}
.ab-hk-spore.dark {
  background: rgba(6, 12, 10, 0.85);
  border: 1px solid rgba(200, 220, 212, 0.14);
}
@keyframes ab-hk-rise {
  0% { transform: translate3d(0, 0, 0) scale(0.75); opacity: 0; }
  18% { opacity: var(--op, 0.45); }
  82% { opacity: var(--op, 0.45); }
  100% { transform: translate3d(var(--dx, 18px), -108vh, 0) scale(1.08); opacity: 0; }
}

.ab-hk-center {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: min(640px, 92vw);
  text-align: center;
}
.ab-hk-lockup {
  display: flex;
  flex-direction: column;
  align-items: center;
  color: #f3efe4;
  transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.35s ease;
}
.ab-hk-crest {
  width: 68px;
  height: 68px;
  margin-bottom: -10px;
  color: #f1ede2;
  filter: drop-shadow(0 0 14px rgba(196, 238, 222, 0.28));
  animation: ab-hk-crest-pulse 4.4s ease-in-out infinite;
}
@keyframes ab-hk-crest-pulse {
  0%, 100% { opacity: 0.78; transform: scale(0.97); }
  50% { opacity: 1; transform: scale(1.04); }
}
.ab-hk-filigree {
  width: min(460px, 84vw);
  height: auto;
  color: rgba(242, 238, 226, 0.88);
  filter: drop-shadow(0 0 8px rgba(210, 236, 224, 0.22));
}
.ab-hk-filigree-top { margin-bottom: 2px; }
.ab-hk-filigree-bottom { margin-top: 4px; }
.ab-logo.ab-hk-wordmark {
  margin: 0 !important;
  font-family: var(--serif, 'Cinzel', Georgia, serif) !important;
  font-size: clamp(38px, 6.2vw, 72px) !important;
  font-weight: 500 !important;
  line-height: 1.02 !important;
  letter-spacing: 0.34em !important;
  padding-left: 0.34em;
  background: linear-gradient(180deg, #ffffff 0%, #f3efe4 56%, #d9d3c2 100%) !important;
  -webkit-background-clip: text !important;
  background-clip: text !important;
  color: transparent !important;
  filter: drop-shadow(0 2px 24px rgba(220, 240, 232, 0.32)) drop-shadow(0 2px 6px rgba(0, 0, 0, 0.85)) !important;
  white-space: nowrap !important;
}
.ab-title-sub.ab-hk-subtitle {
  margin-top: 10px !important;
  font-family: var(--serif-body, 'Cormorant Garamond', Georgia, serif) !important;
  font-size: 15px !important;
  font-style: italic;
  letter-spacing: 0.22em !important;
  padding-left: 0.22em;
  color: rgba(212, 224, 218, 0.78) !important;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.9) !important;
}

/* Centered vertical menu stack with flanking luminous pointers */
.ab-hk-menu {
  margin-top: 30px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  pointer-events: auto;
  transition: opacity 0.25s ease, transform 0.3s ease;
}
.ab-title.view-realms .ab-hk-menu {
  display: none;
}
.ab-hk-menu-row {
  display: flex;
  justify-content: center;
}
.ab-hk-menu-btn,
.ab-title .ab-btn.ab-hk-menu-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  width: auto;
  min-width: 248px;
  min-height: 44px;
  margin: 0;
  padding: 8px 18px;
  background: transparent;
  border: none;
  color: rgba(232, 228, 216, 0.7);
  font-family: var(--serif, 'Cinzel', Georgia, serif);
  font-size: 15px;
  font-weight: 500;
  letter-spacing: 0.28em;
  padding-left: calc(18px + 0.14em);
  cursor: pointer;
  pointer-events: auto;
  transition: color 0.22s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), text-shadow 0.22s ease;
  outline: none;
}
.ab-hk-menu-btn:focus-visible {
  color: #ffffff;
  text-shadow: 0 0 16px rgba(236, 248, 242, 0.75);
}
.ab-hk-menu-btn.is-active,
.ab-hk-menu-btn:hover {
  color: #ffffff;
  transform: scale(1.04);
  text-shadow: 0 0 18px rgba(226, 246, 236, 0.65), 0 1px 4px rgba(0, 0, 0, 0.9);
}
.ab-hk-menu-row.primary .ab-hk-menu-btn {
  font-size: 16px;
  color: rgba(248, 244, 234, 0.92);
}
.ab-hk-ptr {
  width: 30px;
  height: 12px;
  color: #f4f1e6;
  opacity: 0;
  transform: translateX(0);
  transition: opacity 0.22s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  filter: drop-shadow(0 0 8px rgba(220, 244, 234, 0.7));
}
.ab-hk-ptr-left { transform: translateX(-10px); }
.ab-hk-ptr-right { transform: translateX(10px); }
.ab-hk-menu-btn.is-active .ab-hk-ptr,
.ab-hk-menu-btn:hover .ab-hk-ptr {
  opacity: 1;
  transform: translateX(0);
}

/* Realms sub-view drawer */
.ab-hk-realms {
  display: none;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  margin-top: 20px;
  width: min(600px, 92vw);
  pointer-events: auto;
}
.ab-title.view-realms .ab-hk-realms {
  display: flex;
}
.ab-hk-subhead {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  color: #efeae0;
}
.ab-hk-subtitle-sm {
  font-family: var(--serif, 'Cinzel', Georgia, serif);
  font-size: 14px;
  letter-spacing: 0.3em;
  padding-left: 0.3em;
}
.ab-hk-divider {
  width: min(300px, 78vw);
  height: auto;
  color: rgba(238, 234, 222, 0.78);
}
.ab-stage.ab-hk-realm-grid {
  display: grid !important;
  grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
  gap: 8px !important;
  width: 100%;
  margin-top: 4px !important;
}
.ab-title .ab-btn.ab-hk-realm-card {
  display: flex !important;
  flex-direction: column !important;
  align-items: flex-start !important;
  justify-content: flex-start !important;
  gap: 4px;
  padding: 10px 12px !important;
  min-height: 60px !important;
  width: 100% !important;
  text-align: left;
  background: rgba(6, 14, 12, 0.72) !important;
  border: 1px solid rgba(226, 222, 208, 0.2) !important;
  backdrop-filter: blur(8px);
  color: #e8e4d8 !important;
  transition: border-color 0.18s ease, background 0.18s ease;
}
.ab-title .ab-btn.ab-hk-realm-card:hover {
  border-color: rgba(216, 184, 106, 0.72) !important;
  background: rgba(14, 28, 24, 0.85) !important;
}
.ab-title .ab-btn.ab-hk-realm-card.on {
  border-color: rgba(242, 238, 224, 0.68) !important;
  background: rgba(20, 40, 34, 0.78) !important;
  cursor: pointer !important;
}
.ab-hk-realm-card .nm {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-family: var(--serif, 'Cinzel', Georgia, serif);
  font-size: 11.5px;
  letter-spacing: 0.16em;
  color: #f6f3ea;
}
.ab-hk-realm-card .cur {
  font-family: var(--mono);
  font-size: 8.5px;
  letter-spacing: 0.16em;
  color: var(--ab-gold);
}
.ab-hk-realm-card .ds {
  font-family: var(--serif-body, 'Cormorant Garamond', Georgia, serif);
  font-size: 13px;
  line-height: 1.25;
  color: rgba(206, 218, 212, 0.76);
  letter-spacing: 0.01em;
}
.ab-title .ab-btn.ab-hk-back-btn {
  width: auto;
  min-height: 40px;
  padding: 6px 18px;
  margin-top: 2px;
  justify-content: center;
  font-family: var(--serif, 'Cinzel', Georgia, serif);
  font-size: 11.5px;
  letter-spacing: 0.24em;
  background: transparent;
  border: 1px solid rgba(232, 228, 216, 0.24);
  color: rgba(238, 234, 222, 0.8);
}
.ab-title .ab-btn.ab-hk-back-btn:hover {
  border-color: rgba(244, 240, 228, 0.7);
  color: #fff;
}

/* Title screen corners */
.ab-title .ab-btn.ab-hk-corner-btn {
  background: rgba(6, 14, 12, 0.42);
  border: 1px solid rgba(224, 220, 206, 0.18);
  color: rgba(226, 224, 212, 0.82);
  backdrop-filter: blur(6px);
  min-height: 32px;
  padding: 4px 10px;
  font-size: 9.5px;
  letter-spacing: 0.18em;
}
.ab-title .ab-btn.ab-hk-corner-btn:hover {
  border-color: rgba(242, 238, 224, 0.55);
  color: #fff;
  background: rgba(14, 28, 24, 0.68);
}
.ab-hk-corner-left {
  position: absolute;
  left: max(16px, env(safe-area-inset-left));
  bottom: max(14px, env(safe-area-inset-bottom));
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: rgba(214, 222, 218, 0.62);
  z-index: 2;
}
.ab-hk-corner-ico {
  width: 18px;
  height: 18px;
  color: rgba(232, 228, 214, 0.75);
}
.ab-hk-ver {
  font-family: var(--mono);
  font-size: 10px;
  letter-spacing: 0.14em;
  font-variant-numeric: tabular-nums;
}
.ab-credit.ab-hk-corner-right {
  left: auto !important;
  right: max(18px, env(safe-area-inset-right)) !important;
  bottom: max(14px, env(safe-area-inset-bottom)) !important;
  text-align: right !important;
  font-family: var(--serif, 'Cinzel', Georgia, serif);
  font-size: 10.5px;
  letter-spacing: 0.24em;
  color: rgba(214, 222, 218, 0.55);
  z-index: 2;
}

/* ---- Glassmorphic Obsidian-Emerald Pause / Options Drawer ---- */
.ab-pause {
  background: rgba(3, 8, 7, 0.64) !important;
  backdrop-filter: blur(6px);
  z-index: 22 !important;
}
.ab-pause-panel.ab-hk-drawer {
  width: min(440px, 94vw) !important;
  max-height: min(86vh, calc(100% - 24px));
  overflow-y: auto;
  padding: 20px 22px 18px !important;
  background:
    linear-gradient(180deg, rgba(10, 22, 19, 0.92) 0%, rgba(5, 11, 10, 0.96) 100%) !important;
  border: 1px solid rgba(232, 228, 214, 0.22) !important;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.72), inset 0 0 0 1px rgba(140, 200, 180, 0.06);
  scrollbar-width: thin;
  scrollbar-color: rgba(226, 222, 208, 0.22) transparent;
}
.ab-hk-drawer-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
}
.ab-hk-drawer-head .ab-pause-title {
  margin-bottom: 0 !important;
  font-family: var(--serif, 'Cinzel', Georgia, serif) !important;
  font-size: 20px !important;
  font-weight: 500 !important;
  letter-spacing: 0.4em !important;
  padding-left: 0.4em !important;
  color: #f4f1e6 !important;
  text-shadow: 0 0 18px rgba(220, 244, 234, 0.24);
}
.ab-hk-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
  margin-bottom: 14px;
  padding-bottom: 10px;
  border-bottom: 1px solid rgba(226, 222, 208, 0.14);
}
.ab-hk-tab {
  min-height: 36px;
  padding: 6px 4px;
  background: transparent;
  border: 1px solid rgba(226, 222, 208, 0.1);
  color: rgba(204, 214, 210, 0.68);
  font-family: var(--serif, 'Cinzel', Georgia, serif);
  font-size: 10.5px;
  letter-spacing: 0.12em;
  cursor: pointer;
  transition: color 0.16s ease, border-color 0.16s ease, background 0.16s ease;
}
.ab-hk-tab:hover {
  color: #f4f1e6;
  border-color: rgba(226, 222, 208, 0.34);
}
.ab-hk-tab.on {
  color: #ffffff;
  background: rgba(168, 224, 204, 0.1);
  border-color: rgba(232, 228, 214, 0.58);
}
.ab-hk-pane { display: none; flex-direction: column; gap: 2px; }
.ab-hk-pane.on { display: flex; }
.ab-hk-drawer .ab-btn {
  min-height: 40px;
  margin: 3px 0;
  padding: 8px 12px;
  background: rgba(220, 234, 228, 0.03);
  border-color: rgba(226, 222, 208, 0.14);
  color: #e6e3d8;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.ab-hk-drawer .ab-btn:hover,
.ab-hk-drawer .ab-btn:focus-visible {
  background: rgba(180, 228, 210, 0.09);
  border-color: rgba(216, 184, 106, 0.6);
  color: #ffffff;
}
.ab-hk-drawer .ab-btn.primary {
  border-color: rgba(242, 238, 224, 0.42);
  background: rgba(210, 238, 226, 0.08);
}
.ab-hk-drawer .ab-btn .v {
  color: var(--ab-gold);
  font-variant-numeric: tabular-nums;
}
.ab-hk-note {
  font-family: var(--serif-body, 'Cormorant Garamond', Georgia, serif);
  font-size: 14px;
  line-height: 1.35;
  color: rgba(206, 218, 212, 0.8);
  text-align: left;
  margin-bottom: 8px;
}
.ab-hk-note.sm {
  font-size: 13px;
  color: rgba(182, 198, 192, 0.68);
  margin-top: 8px;
  margin-bottom: 0;
}
.ab-hk-slider-block {
  border: 1px solid rgba(226, 222, 208, 0.16);
  background: rgba(2, 6, 5, 0.46);
  padding: 10px 12px;
  margin-bottom: 6px;
}
.ab-hk-slider-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 10.5px;
  letter-spacing: 0.16em;
  color: #e6e3d8;
  margin-bottom: 8px;
}
.ab-hk-slider-head .v {
  color: #9ce6cf;
  font-variant-numeric: tabular-nums;
}
.ab-hk-slider {
  width: 100%;
  accent-color: #d8b86a;
  height: 24px;
  cursor: pointer;
}
.ab-hk-presets {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
  margin-top: 6px;
}
.ab-hk-preset {
  min-height: 34px;
  padding: 4px 6px;
  background: rgba(226, 222, 208, 0.04);
  border: 1px solid rgba(226, 222, 208, 0.16);
  color: rgba(226, 222, 208, 0.78);
  font-family: var(--mono);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.ab-hk-preset:hover {
  border-color: rgba(242, 238, 224, 0.5);
  color: #fff;
}
.ab-hk-preset.on {
  border-color: var(--ab-gold);
  background: rgba(216, 184, 106, 0.16);
  color: #fff7dc;
}

/* ---- Direct Graphics Quality Selector & Max FPS Booster (Options -> Visuals) ---- */
.ab-gfx-block {
  border: 1px solid rgba(226, 222, 208, 0.16);
  background: rgba(2, 6, 5, 0.5);
  padding: 10px 12px;
  margin-bottom: 6px;
}
.ab-gfx-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 10.5px;
  letter-spacing: 0.16em;
  color: #e6e3d8;
  margin-bottom: 8px;
}
.ab-gfx-head .v {
  color: var(--ab-gold);
  font-variant-numeric: tabular-nums;
}
.ab-gfx-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 5px;
}
.ab-gfx-btn {
  min-height: 36px;
  padding: 6px 4px;
  background: rgba(226, 222, 208, 0.04);
  border: 1px solid rgba(226, 222, 208, 0.16);
  color: rgba(226, 222, 208, 0.8);
  font-family: var(--mono);
  font-size: 10.5px;
  letter-spacing: 0.1em;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}
.ab-gfx-btn:hover {
  border-color: rgba(242, 238, 224, 0.55);
  color: #ffffff;
}
.ab-gfx-btn.on {
  border-color: var(--ab-gold);
  background: rgba(216, 184, 106, 0.18);
  color: #fff7dc;
  box-shadow: inset 0 0 12px rgba(216, 184, 106, 0.14);
}
.ab-gfx-btn[data-preset='potato'].on {
  border-color: #9ce6cf;
  background: rgba(112, 204, 174, 0.16);
  color: #e6fff6;
}
.ab-gfx-spec {
  margin-top: 8px;
  font-size: 9.5px;
  letter-spacing: 0.08em;
  color: rgba(182, 204, 196, 0.72);
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.ab-gfx-boost {
  align-items: center !important;
  gap: 10px;
}
.ab-gfx-boost-label {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  text-align: left;
}
.ab-gfx-sub {
  font-size: 9.5px;
  letter-spacing: 0.04em;
  color: rgba(186, 202, 196, 0.65);
  font-weight: 400;
}
.ab-gfx-boost.on {
  border-color: rgba(112, 224, 182, 0.72) !important;
  background: rgba(68, 172, 136, 0.16) !important;
}
.ab-gfx-boost.on .v {
  color: #9ce6cf !important;
}

/* ---- Clean Recording Quick-Toggle, Toast & Safe Exit Zone ---- */
.ab-rec-quick {
  position: absolute;
  right: 14px;
  bottom: 12px;
  width: 30px;
  height: 30px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(5, 11, 10, 0.42);
  border: 1px solid rgba(226, 222, 208, 0.2);
  color: rgba(226, 222, 208, 0.6);
  cursor: pointer;
  pointer-events: auto;
  z-index: 6;
  transition: opacity 0.2s ease, color 0.2s ease, border-color 0.2s ease;
}
.ab-rec-quick:hover {
  color: #fff;
  border-color: rgba(242, 238, 224, 0.6);
  background: rgba(12, 26, 22, 0.72);
}
.ab-rec-ico { width: 15px; height: 15px; }
.ab-touch .ab-rec-quick {
  right: auto;
  left: 50%;
  top: max(6px, env(safe-area-inset-top));
  bottom: auto;
  transform: translateX(-50%);
  width: 30px;
  height: 26px;
  opacity: 0.45;
}
.ab-rec-toast {
  position: fixed;
  left: 50%;
  top: max(18px, env(safe-area-inset-top));
  transform: translate(-50%, -10px);
  padding: 8px 16px;
  background: rgba(5, 12, 10, 0.9);
  border: 1px solid rgba(232, 228, 214, 0.34);
  color: #f4f1e6;
  font-family: var(--serif-body, 'Cormorant Garamond', Georgia, serif);
  font-size: 14px;
  letter-spacing: 0.06em;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  z-index: 110;
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.ab-rec-toast.on {
  opacity: 1;
  transform: translate(-50%, 0);
}
.ab-rec-restore {
  position: fixed;
  left: 50%;
  top: 0;
  transform: translateX(-50%);
  width: 180px;
  height: 48px;
  z-index: 105;
  pointer-events: none;
  display: none;
}
.ab-rec-restore.on {
  display: block;
  pointer-events: auto;
}

/* Hide all HUD elements cleanly in Clean Recording Mode */
.ab-root.ab-recording-clean .ab-pf,
.ab-root.ab-recording-clean .ab-map,
.ab-root.ab-recording-clean .ab-quests,
.ab-root.ab-recording-clean .ab-log,
.ab-root.ab-recording-clean .ab-chips,
.ab-root.ab-recording-clean .ab-hint,
.ab-root.ab-recording-clean .ab-boss,
.ab-root.ab-recording-clean .ab-prompt,
.ab-root.ab-recording-clean .ab-rec-quick,
.ab-root.ab-recording-clean .ab-mp-strip,
.ab-root.ab-recording-clean .ab-mp-chat {
  opacity: 0 !important;
  pointer-events: none !important;
}

/* Low-profile keybind hints & ornate vitals frame polish */
.ab-root[data-render='dense'] .ab-hint {
  right: 52px !important;
  bottom: 16px !important;
  opacity: 0.48;
  transition: opacity 0.25s ease;
}
.ab-root[data-render='dense'] .ab-hint:hover { opacity: 0.9; }
.ab-root[data-render='dense'] .ab-pf {
  background: rgba(4, 10, 9, 0.78) !important;
  border: 1px solid rgba(226, 222, 208, 0.22) !important;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
}
.ab-root[data-render='dense'] .ab-pf-head .nm {
  font-family: var(--serif, 'Cinzel', Georgia, serif);
  letter-spacing: 0.08em;
  color: #f4f1e6;
}
.ab-root[data-render='dense'] .ab-gbar.hp .f {
  color: #e65f4c;
  text-shadow: 0 0 8px rgba(230, 95, 76, 0.5);
}
.ab-root[data-render='dense'] .ab-gbar.hp .c {
  color: #fff6e8;
}
.ab-root[data-render='dense'] .ab-tp .tp-pips {
  color: #82e8d4;
}

/* Responsive landscape phone polish for Title & Drawer */
@media (max-height: 520px) {
  .ab-hk-crest { width: 42px; height: 42px; margin-bottom: -6px; }
  .ab-hk-filigree { width: min(320px, 68vw); }
  .ab-logo.ab-hk-wordmark { font-size: clamp(28px, 6vw, 44px) !important; }
  .ab-title-sub.ab-hk-subtitle { font-size: 12px !important; margin-top: 4px !important; }
  .ab-hk-menu { margin-top: 10px; gap: 2px; }
  .ab-hk-menu-btn, .ab-title .ab-btn.ab-hk-menu-btn { min-height: 36px; font-size: 13px; padding: 4px 14px; }
  .ab-pause-panel.ab-hk-drawer { max-height: calc(100% - 14px); padding: 12px 16px !important; }
  .ab-hk-tabs { margin-bottom: 8px; padding-bottom: 6px; }
  .ab-hk-tab { min-height: 30px; font-size: 9.5px; }
}
@media (prefers-reduced-motion: reduce) {
  .ab-hk-spore, .ab-hk-crest { animation: none !important; }
  .ab-hk-menu-btn, .ab-hk-ptr, .ab-title, .ab-rec-toast { transition: none !important; }
}

/* Title screen: keep corners clean (no faint minimap behind WHAT'S NEW) */
.ab-root[data-state='title'] .ab-map {
  opacity: 0 !important;
  pointer-events: none !important;
}
.ab-title.view-realms .ab-title-sub.ab-hk-subtitle {
  display: none !important;
}

/* Mobile touch (high specificity over Dense JS): clean unobstructed viewport */
.ab-root.ab-touch[data-render='dense'] .ab-quests,
.ab-root.ab-touch[data-render='dense'] .ab-chips,
.ab-root.ab-touch[data-render='dense'] .ab-hint {
  display: none !important;
}
.ab-root.ab-touch[data-render='dense'] .ab-map {
  right: max(8px, env(safe-area-inset-right)) !important;
  top: max(6px, env(safe-area-inset-top)) !important;
  width: 68px !important;
  opacity: 0.72 !important;
  background: rgba(4, 10, 9, 0.72) !important;
}
.ab-root.ab-touch[data-render='dense'] .ab-map-head,
.ab-root.ab-touch[data-render='dense'] .ab-map-foot {
  display: none !important;
}
.ab-root.ab-touch[data-render='dense'] .ab-map canvas {
  width: 66px !important;
  height: 58px !important;
}
.ab-root.ab-touch[data-render='dense'] .ab-pf {
  left: max(8px, env(safe-area-inset-left)) !important;
  top: max(6px, env(safe-area-inset-top)) !important;
  padding: 5px 8px !important;
  font-size: 10px !important;
}
.ab-root.ab-touch[data-render='dense'] .ab-pf-art,
.ab-root.ab-touch[data-render='dense'] .ab-spells,
.ab-root.ab-touch[data-render='dense'] .ab-tp {
  display: none !important;
}
.ab-root.ab-touch[data-render='dense'] .ab-row .val {
  font-size: 9.5px !important;
}

/* Breathing Style indicator & Form pips (inherits Ghost Mode hiding via .ab-pf) */
.ab-stance {
  --ab-stance: #46c8ff;
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 5px;
  padding: 2px 6px;
  border-top: 1px solid rgba(232, 228, 214, 0.14);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 9.5px;
  letter-spacing: 0.12em;
  color: var(--ab-stance);
}
.ab-stance.pulse {
  animation: ab-stance-pulse 0.28s ease-out;
}
@keyframes ab-stance-pulse {
  0% { filter: brightness(1.85); transform: translateX(2px); }
  100% { filter: brightness(1); transform: translateX(0); }
}
.ab-stance-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 13px;
  height: 13px;
  color: var(--ab-stance);
}
.ab-stance-svg {
  width: 13px;
  height: 13px;
  display: block;
}
.ab-stance-lbl {
  font-weight: 600;
  color: rgba(242, 238, 226, 0.92);
}
.ab-stance-pips {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: auto;
}
.ab-stance-pip {
  padding: 0 4px;
  font-size: 9px;
  line-height: 1.35;
  border: 1px solid rgba(232, 228, 214, 0.2);
  color: rgba(232, 228, 214, 0.42);
  transition: color 0.12s ease, border-color 0.12s ease, background 0.12s ease, transform 0.12s ease;
}
.ab-stance-pip.on {
  color: #061012;
  background: var(--ab-stance);
  border-color: var(--ab-stance);
  box-shadow: 0 0 8px color-mix(in srgb, var(--ab-stance) 55%, transparent);
}
.ab-stance-pip.pop {
  transform: scale(1.16);
}
.ab-stance-key {
  font-size: 8.5px;
  color: rgba(232, 228, 214, 0.46);
}
.ab-root.ab-touch .ab-stance-key {
  display: none;
}
`;

export function injectHudStyle() {
  if (document.getElementById('ab-hud-style')) return;
  const style = document.createElement('style');
  style.id = 'ab-hud-style';
  style.textContent = CSS;
  document.head.appendChild(style);
}
